import { get, del, update } from 'idb-keyval';
import { logger } from '../utils/logger';

export interface PendingMutation {
  id: string;
  mutationKey: unknown[];
  variables: unknown;
  timestamp: number;
  retryCount: number;
  metadata?: {
    idempotencyKey?: string;
    version?: string | number;
    last_updated_at?: string;
  };
}

export interface DeadLetterMutation extends PendingMutation {
  archivedAt: string;
  reason: string;
}

const STORAGE_KEY = 'alzhra-pending-sync';
export const DEAD_LETTER_STORAGE_KEY = 'alzhra-sync-dead-letter';
export const SYNC_STORE_CHANGED_EVENT = 'alzhra-sync-store-changed';
export const SYNC_MANUAL_TRIGGER_EVENT = 'alzhra-sync-manual-trigger';

export interface SyncQueueSummary {
  pendingCount: number;
  deadLetterCount: number;
}

export interface SyncDiagnosticsSnapshot {
  exportedAt: string;
  pending: PendingMutation[];
  deadLetter: DeadLetterMutation[];
}

export type SyncChangeSource = 'enqueue' | 'processor' | 'retry' | 'user';

function notifySyncStoreChanged(source: SyncChangeSource = 'user'): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SYNC_STORE_CHANGED_EVENT, { detail: { source } }));
  }
}

export function requestManualSync(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SYNC_MANUAL_TRIGGER_EVENT));
  }
}

export const syncStore = {
  /**
   * Atomically enqueue a new mutation for background sync inside one IndexedDB update.
   *
   * Identical pending mutations (same `mutationKey` and same `variables`)
   * are de-duplicated atomically to avoid TOCTOU duplicates on rapid clicks.
   */
  async enqueue(mutation: Omit<PendingMutation, 'id' | 'timestamp' | 'retryCount'>) {
    const key = JSON.stringify(mutation.mutationKey);
    const variables = JSON.stringify(mutation.variables);
    const varsObj =
      mutation.variables !== null && typeof mutation.variables === 'object'
        ? (mutation.variables as Record<string, unknown>)
        : {};
    const rawIdemKey =
      typeof mutation.metadata?.idempotencyKey === 'string' &&
      mutation.metadata.idempotencyKey.trim() !== ''
        ? mutation.metadata.idempotencyKey.trim()
        : typeof varsObj.idempotency_key === 'string' && varsObj.idempotency_key.trim() !== ''
          ? varsObj.idempotency_key.trim()
          : typeof varsObj.idempotencyKey === 'string' && varsObj.idempotencyKey.trim() !== ''
            ? varsObj.idempotencyKey.trim()
            : undefined;
    const candidateId: string = crypto.randomUUID();
    let resolvedId: string = candidateId;
    let wasDuplicate = false;

    await update(STORAGE_KEY, (val: PendingMutation[] | undefined) => {
      const list = val ?? [];
      const duplicate = list.find(
        m =>
          (JSON.stringify(m.mutationKey) === key && JSON.stringify(m.variables) === variables) ||
          (rawIdemKey !== undefined &&
            JSON.stringify(m.mutationKey) === key &&
            m.metadata?.idempotencyKey === rawIdemKey)
      );
      if (duplicate) {
        resolvedId = duplicate.id;
        wasDuplicate = true;
        return list;
      }

      const idempotencyKey = rawIdemKey ?? candidateId;
      const newEntry: PendingMutation = {
        ...mutation,
        id: candidateId,
        timestamp: Date.now(),
        retryCount: 0,
        metadata: {
          ...(mutation.metadata ?? {}),
          idempotencyKey,
        },
      };
      return [...list, newEntry];
    });

    if (wasDuplicate as boolean) {
      logger.info('SyncStore', `Duplicate pending mutation skipped: ${resolvedId}`);
      return resolvedId;
    }

    notifySyncStoreChanged('enqueue');
    logger.info('SyncStore', `Enqueued mutation: ${resolvedId}`, { key: mutation.mutationKey });
    return resolvedId;
  },

  /**
   * Get all pending mutations
   */
  async getPending(): Promise<PendingMutation[]> {
    return (await get(STORAGE_KEY)) ?? [];
  },

  /**
   * Remove a mutation after successful sync
   */
  async dequeue(id: string) {
    await update(STORAGE_KEY, (val: PendingMutation[] | undefined) => {
      if (!val) return [];
      return val.filter(m => m.id !== id);
    });
    notifySyncStoreChanged('processor');
    logger.info('SyncStore', `Dequeued mutation: ${id}`);
  },

  /**
   * Update retry count for a mutation
   */
  async incrementRetry(id: string) {
    await update(STORAGE_KEY, (val: PendingMutation[] | undefined) => {
      if (!val) return [];
      return val.map(m => (m.id === id ? { ...m, retryCount: m.retryCount + 1 } : m));
    });
    notifySyncStoreChanged('processor');
  },

  /**
   * Archive a fatally failed or exhausted mutation into dead-letter storage
   * and remove it from the pending queue atomically.
   */
  async moveToDeadLetter(mutation: PendingMutation, reason: string) {
    const entry: DeadLetterMutation = {
      ...mutation,
      archivedAt: new Date().toISOString(),
      reason,
    };

    await update(DEAD_LETTER_STORAGE_KEY, (val: DeadLetterMutation[] | undefined) => {
      const list = val ?? [];
      const filtered = list.filter(item => item.id !== mutation.id);
      return [...filtered, entry].slice(-50);
    });

    await update(STORAGE_KEY, (val: PendingMutation[] | undefined) => {
      if (!val) return [];
      return val.filter(m => m.id !== mutation.id);
    });

    notifySyncStoreChanged('processor');
    logger.warn('SyncStore', `Moved mutation ${mutation.id} to dead-letter: ${reason}`);
  },

  async getDeadLetter(): Promise<DeadLetterMutation[]> {
    return (await get(DEAD_LETTER_STORAGE_KEY)) ?? [];
  },

  async retryDeadLetter(id: string): Promise<boolean> {
    const deadList = (await get<DeadLetterMutation[]>(DEAD_LETTER_STORAGE_KEY)) ?? [];
    const target = deadList.find(item => item.id === id);
    if (!target) return false;

    const { archivedAt: _archivedAt, reason: _reason, ...rest } = target;
    const restored: PendingMutation = {
      ...rest,
      retryCount: 0,
      timestamp: Date.now(),
    };

    // Write to pending queue FIRST so a crash between calls never loses the mutation.
    await update(STORAGE_KEY, (val: PendingMutation[] | undefined) => {
      const list = val ?? [];
      if (list.some(m => m.id === restored.id)) return list;
      return [...list, restored];
    });

    await update(DEAD_LETTER_STORAGE_KEY, (val: DeadLetterMutation[] | undefined) => {
      const list = val ?? [];
      return list.filter(item => item.id !== id);
    });

    notifySyncStoreChanged('retry');
    return true;
  },

  async removeDeadLetter(id: string): Promise<void> {
    await update(DEAD_LETTER_STORAGE_KEY, (val: DeadLetterMutation[] | undefined) => {
      if (!val) return [];
      return val.filter(item => item.id !== id);
    });
    notifySyncStoreChanged();
  },

  async getSummary(): Promise<SyncQueueSummary> {
    const [pending, deadLetter] = await Promise.all([
      this.getPending(),
      this.getDeadLetter(),
    ]);
    return {
      pendingCount: pending.length,
      deadLetterCount: deadLetter.length,
    };
  },

  async retryAllDeadLetter(): Promise<number> {
    const itemsToRestore = (await get<DeadLetterMutation[]>(DEAD_LETTER_STORAGE_KEY)) ?? [];
    if (itemsToRestore.length === 0) return 0;

    const now = Date.now();
    let restoredCount = 0;
    // Write to pending queue FIRST so a crash between calls never loses mutations.
    await update(STORAGE_KEY, (val: PendingMutation[] | undefined) => {
      const existing = val ?? [];
      const existingIds = new Set(existing.map(m => m.id));
      const restored: PendingMutation[] = itemsToRestore
        .filter(item => !existingIds.has(item.id))
        .map(({ archivedAt: _archivedAt, reason: _reason, ...rest }, idx) => ({
          ...rest,
          retryCount: 0,
          timestamp: now + idx,
        }));
      restoredCount = restored.length;
      return [...existing, ...restored];
    });

    await del(DEAD_LETTER_STORAGE_KEY);
    notifySyncStoreChanged('retry');
    return restoredCount;
  },

  async clearPending(): Promise<void> {
    await del(STORAGE_KEY);
    notifySyncStoreChanged('user');
  },

  async clearDeadLetter(): Promise<void> {
    await del(DEAD_LETTER_STORAGE_KEY);
    notifySyncStoreChanged();
  },

  async exportDiagnostics(): Promise<SyncDiagnosticsSnapshot> {
    const [pending, deadLetter] = await Promise.all([
      this.getPending(),
      this.getDeadLetter(),
    ]);
    return {
      exportedAt: new Date().toISOString(),
      pending,
      deadLetter,
    };
  },

  /**
   * Clear all pending mutations (dangerous!)
   */
  async clear() {
    await del(STORAGE_KEY);
    await del(DEAD_LETTER_STORAGE_KEY);
    notifySyncStoreChanged();
  },
};
