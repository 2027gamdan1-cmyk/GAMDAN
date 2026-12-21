import { logger } from '../../../core/utils/logger';
import type { Json } from '../../../core/database.types';
import { toCountedQuantity } from '../utils/auditQuantity';
/**
 * InventoryPersistenceService — Three-layer session-isolated draft persistence:
 * 1. React State (immediate)
 * 2. sessionStorage (per-session key `inventory_session_draft_${sessionId}`, timestamp-merged!)
 * 3. Server drafts (`inventory_session_drafts`)
 *
 * Council Fix: All timers, throttles, statuses, and listeners are strictly scoped
 * by `sessionId` so multiple open audit tabs never cancel, throttle, or overwrite
 * each other's drafts. Every write merges by per-item `timestamp` so late async
 * completions can never clobber a keystroke typed moments earlier.
 */

const LEGACY_STORAGE_KEY = 'inventory_session_draft';
const SAVE_DEBOUNCE_MS = 500;
const SERVER_SAVE_THROTTLE_MS = 5000;

interface InventorySessionDraftItem {
  productId: string;
  countedQuantity: number | null;
  timestamp: number;
  synced: boolean;
}

interface InventorySessionDraft {
  sessionId: string;
  warehouseId?: string;
  items: InventorySessionDraftItem[];
  lastSavedAt: number;
  isDirty: boolean;
}

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

/** دمج قائمتي مسودة على مستوى الصنف وفق الأحدث (`timestamp`) حتى لا تطمس كتابة متأخرة ضغطة مفتاح أحدث. */
function mergeDraftItemLists(
  existing: InventorySessionDraftItem[],
  incoming: InventorySessionDraftItem[],
  preferIncomingOnTie = true
): InventorySessionDraftItem[] {
  const byId = new Map<string, InventorySessionDraftItem>();
  for (const item of existing) {
    if (!item.productId) continue;
    byId.set(item.productId, item);
  }
  for (const item of incoming) {
    if (!item.productId) continue;
    const prev = byId.get(item.productId);
    if (!prev) {
      byId.set(item.productId, item);
      continue;
    }
    const isNewer = preferIncomingOnTie
      ? item.timestamp >= prev.timestamp
      : item.timestamp > prev.timestamp;
    if (isNewer) {
      byId.set(item.productId, item);
    }
  }
  return Array.from(byId.values());
}

class InventoryPersistenceService {
  private debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private lastServerSaves = new Map<string, number>();
  private statuses = new Map<string, SaveStatus>();
  private globalListeners: Array<(status: SaveStatus) => void> = [];
  private sessionListeners = new Map<string, Array<(status: SaveStatus) => void>>();

  getStatus(sessionId?: string): SaveStatus {
    return this.statuses.get(sessionId ?? '') ?? 'idle';
  }

  get status(): SaveStatus {
    return this.getStatus('');
  }

  private setStatus(sessionId: string, status: SaveStatus) {
    this.statuses.set(sessionId, status);
    setTimeout(() => {
      const scoped = this.sessionListeners.get(sessionId);
      scoped?.forEach(listener => listener(status));
      this.globalListeners.forEach(listener => listener(status));
    }, 0);
  }

  subscribe(listener: (status: SaveStatus) => void, sessionId?: string) {
    if (sessionId) {
      const list = this.sessionListeners.get(sessionId) ?? [];
      list.push(listener);
      this.sessionListeners.set(sessionId, list);
      return () => {
        const cur = this.sessionListeners.get(sessionId) ?? [];
        this.sessionListeners.set(
          sessionId,
          cur.filter(l => l !== listener)
        );
      };
    }
    this.globalListeners.push(listener);
    return () => {
      this.globalListeners = this.globalListeners.filter(l => l !== listener);
    };
  }

  private getStorageKey(sessionId: string): string {
    return sessionId ? `inventory_session_draft_${sessionId}` : LEGACY_STORAGE_KEY;
  }

  private readLocalDraft(sessionId: string): InventorySessionDraft | null {
    try {
      const raw = sessionStorage.getItem(this.getStorageKey(sessionId));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as InventorySessionDraft;
      if (parsed.sessionId !== sessionId || !Array.isArray(parsed.items)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  private writeMergedLocalDraft(
    draft: InventorySessionDraft,
    options?: { markSynced?: boolean; preferIncomingOnTie?: boolean }
  ): InventorySessionDraft {
    const key = this.getStorageKey(draft.sessionId);
    const existing = this.readLocalDraft(draft.sessionId);
    const mergedItems = existing
      ? mergeDraftItemLists(existing.items, draft.items, options?.preferIncomingOnTie ?? true)
      : draft.items;

    const finalItems = options?.markSynced
      ? mergedItems.map(item => {
          const sent = draft.items.find(d => d.productId === item.productId);
          // لا نوسم الصنف كـ synced إذا عدّله المستخدم بعد لحظة الإرسال!
          return sent && item.timestamp <= sent.timestamp ? { ...item, synced: true } : item;
        })
      : mergedItems;

    const hasUnsynced = finalItems.some(item => !item.synced);
    const warehouseId = draft.warehouseId ?? existing?.warehouseId;
    const next: InventorySessionDraft = {
      sessionId: draft.sessionId,
      ...(warehouseId ? { warehouseId } : {}),
      items: finalItems,
      lastSavedAt: Date.now(),
      isDirty: options?.markSynced ? hasUnsynced : draft.isDirty || hasUnsynced,
    };
    sessionStorage.setItem(key, JSON.stringify(next));
    return next;
  }

  private clearTimer(sessionId: string) {
    const timer = this.debounceTimers.get(sessionId);
    if (timer) {
      clearTimeout(timer);
      this.debounceTimers.delete(sessionId);
    }
  }

  /**
   * Synchronous immediate save to sessionStorage (timestamp-merged).
   */
  saveLocalSync(draft: InventorySessionDraft) {
    this.clearTimer(draft.sessionId);
    try {
      this.writeMergedLocalDraft(draft);
      this.setStatus(draft.sessionId, 'saved');
    } catch (error) {
      logger.error(
        'inventoryPersistenceService',
        'Failed to save synchronously to sessionStorage:',
        error
      );
    }
  }

  /**
   * Synchronous per-item upsert into the session-scoped sessionStorage draft.
   * Always wins over any older pending debounced/network snapshot.
   */
  upsertLocalQuantitySync(
    sessionId: string,
    warehouseId: string | undefined,
    productId: string,
    countedQuantity: number | null
  ) {
    if (!sessionId || !productId) return;
    try {
      const now = Date.now();
      const draft: InventorySessionDraft = {
        sessionId,
        ...(warehouseId ? { warehouseId } : {}),
        items: [{ productId, countedQuantity, timestamp: now, synced: false }],
        lastSavedAt: now,
        isDirty: true,
      };
      this.writeMergedLocalDraft(draft, { preferIncomingOnTie: true });
    } catch (error) {
      logger.error('inventoryPersistenceService', 'Failed to upsert local quantity:', error);
    }
  }

  /**
   * Removes a single deleted product from the local session-scoped draft.
   */
  removeLocalItemSync(sessionId: string, productId: string) {
    if (!sessionId || !productId) return;
    try {
      const existing = this.readLocalDraft(sessionId);
      if (!existing) return;
      const next: InventorySessionDraft = {
        ...existing,
        items: existing.items.filter(item => item.productId !== productId),
        lastSavedAt: Date.now(),
      };
      sessionStorage.setItem(this.getStorageKey(sessionId), JSON.stringify(next));
    } catch (error) {
      logger.error('inventoryPersistenceService', 'Failed to remove local draft item:', error);
    }
  }

  /**
   * Debounced per-session save to sessionStorage (timestamp-merged so never clobbers newer keystrokes).
   */
  scheduleLocalSave(draft: InventorySessionDraft) {
    this.clearTimer(draft.sessionId);
    const timer = setTimeout(() => {
      this.debounceTimers.delete(draft.sessionId);
      try {
        this.writeMergedLocalDraft(draft, { preferIncomingOnTie: false });
        this.setStatus(draft.sessionId, 'saved');
      } catch (error) {
        logger.error('inventoryPersistenceService', 'Failed to save to sessionStorage:', error);
        this.setStatus(draft.sessionId, 'error');
      }
    }, SAVE_DEBOUNCE_MS);
    this.debounceTimers.set(draft.sessionId, timer);
  }

  /**
   * Server-side draft save (throttled per sessionId unless bypassThrottle = true).
   */
  async saveToServer(
    draft: InventorySessionDraft,
    options?: { bypassThrottle?: boolean }
  ): Promise<boolean> {
    if (!draft.sessionId) return false;
    const now = Date.now();
    const lastSave = this.lastServerSaves.get(draft.sessionId) ?? 0;
    if (
      !draft.isDirty ||
      (!options?.bypassThrottle && lastSave > 0 && now - lastSave < SERVER_SAVE_THROTTLE_MS)
    ) {
      return false;
    }

    this.setStatus(draft.sessionId, 'saving');

    try {
      const { supabase } = await import('../../../lib/supabaseClient');

      const { error } = await supabase.from('inventory_session_drafts').upsert(
        {
          session_id: draft.sessionId,
          warehouse_id: draft.warehouseId || null,
          items: draft.items as unknown as NonNullable<Json>,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'session_id' }
      );

      if (error) throw error;

      this.lastServerSaves.set(draft.sessionId, Date.now());
      // Merge instead of overwriting so keystrokes made while upsert was in-flight stay intact!
      this.writeMergedLocalDraft(draft, { markSynced: true, preferIncomingOnTie: false });
      this.setStatus(draft.sessionId, 'saved');
      return true;
    } catch (error) {
      logger.error('inventoryPersistenceService', 'Failed to save draft to server:', error);
      this.setStatus(draft.sessionId, 'error');
      return false;
    }
  }

  /**
   * Restore session from sessionStorage or server (timestamp-merged so never wipes live edits).
   */
  async restoreSession(sessionId: string): Promise<InventorySessionDraft | null> {
    if (!sessionId) return null;

    // 1. Try session-specific sessionStorage first
    const localDraft = this.readLocalDraft(sessionId);
    if (localDraft) {
      this.setStatus(sessionId, 'saved');
      return localDraft;
    }

    // Legacy single-key fallback (read-only)
    try {
      const legacyData = sessionStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacyData) {
        const parsed = JSON.parse(legacyData) as InventorySessionDraft;
        if (parsed.sessionId === sessionId) {
          this.setStatus(sessionId, 'saved');
          return parsed;
        }
      }
    } catch (error) {
      logger.error('inventoryPersistenceService', 'Failed to parse legacy sessionStorage:', error);
    }

    // 2. Try server draft
    try {
      const { supabase } = await import('../../../lib/supabaseClient');

      const { data, error } = await supabase
        .from('inventory_session_drafts')
        .select('*')
        .eq('session_id', sessionId)
        .maybeSingle();

      if (error || !data) return null;

      const serverTs = new Date(data.updated_at ?? new Date().toISOString()).getTime();
      const draft: InventorySessionDraft = {
        sessionId: data.session_id,
        ...(data.warehouse_id ? { warehouseId: data.warehouse_id } : {}),
        items: Array.isArray(data.items)
          ? data.items.map((raw: unknown) => {
              const item = raw as Record<string, unknown>;
              const rawQty = Object.prototype.hasOwnProperty.call(item, 'countedQuantity')
                ? item.countedQuantity
                : item.counted_quantity;
              return {
                productId: String(item.productId || item.product_id || item.id || ''),
                countedQuantity: toCountedQuantity(rawQty),
                timestamp: typeof item.timestamp === 'number' ? item.timestamp : serverTs,
                synced: typeof item.synced === 'boolean' ? item.synced : true,
              };
            })
          : [],
        lastSavedAt: serverTs,
        isDirty: false,
      };

      // Timestamp-merge into sessionStorage in case the user typed while awaiting server draft
      const merged = this.writeMergedLocalDraft(draft, { preferIncomingOnTie: false });
      this.setStatus(sessionId, 'saved');
      return merged;
    } catch (error) {
      logger.error('inventoryPersistenceService', 'Failed to restore from server:', error);
      return null;
    }
  }

  /**
   * Clear session data from all storage layers (strictly scoped to sessionId).
   */
  clearSession(sessionId?: string) {
    const keyId = sessionId ?? '';
    this.clearTimer(keyId);
    this.lastServerSaves.delete(keyId);

    try {
      if (sessionId) {
        sessionStorage.removeItem(this.getStorageKey(sessionId));
        const legacyRaw = sessionStorage.getItem(LEGACY_STORAGE_KEY);
        if (legacyRaw) {
          const legacyParsed = JSON.parse(legacyRaw) as { sessionId?: string };
          if (legacyParsed.sessionId === sessionId) {
            sessionStorage.removeItem(LEGACY_STORAGE_KEY);
          }
        }
      } else {
        sessionStorage.removeItem(LEGACY_STORAGE_KEY);
      }
    } catch (error) {
      logger.error('inventoryPersistenceService', 'Failed to clear session storage:', error);
    }

    this.setStatus(keyId, 'idle');

    if (sessionId) {
      void this.clearServerDraft(sessionId);
    }
  }

  async clearServerDraft(sessionId: string): Promise<void> {
    try {
      const { supabase } = await import('../../../lib/supabaseClient');
      await supabase.from('inventory_session_drafts').delete().eq('session_id', sessionId);
    } catch (error) {
      logger.error('inventoryPersistenceService', 'Failed to clear server draft:', error);
    }
  }

  /**
   * Force immediate save (for page unload / SPA unmount).
   * Timestamp-merges locally and bypasses the 5s server throttle.
   */
  async forceSave(draft: InventorySessionDraft): Promise<void> {
    this.clearTimer(draft.sessionId);
    try {
      this.writeMergedLocalDraft(draft);
    } catch (error) {
      logger.error('inventoryPersistenceService', 'Failed to force save:', error);
    }
    await this.saveToServer(draft, { bypassThrottle: true });
  }
}

export const inventoryPersistence = new InventoryPersistenceService();
export type { InventorySessionDraft, InventorySessionDraftItem, SaveStatus };
