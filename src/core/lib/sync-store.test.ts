import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockDb = new Map<string, unknown>();

vi.mock('idb-keyval', () => ({
  get: vi.fn(async (key: string) => mockDb.get(key)),
  del: vi.fn(async (key: string) => {
    mockDb.delete(key);
  }),
  update: vi.fn(async (key: string, updater: (prev: unknown) => unknown) => {
    const next = updater(mockDb.get(key));
    mockDb.set(key, next);
    return next;
  }),
}));

vi.mock('../utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import {
  DEAD_LETTER_STORAGE_KEY,
  SYNC_MANUAL_TRIGGER_EVENT,
  SYNC_STORE_CHANGED_EVENT,
  requestManualSync,
  syncStore,
} from './sync-store';

describe('syncStore', () => {
  beforeEach(() => {
    mockDb.clear();
  });

  it('deduplicates identical payloads and matching idempotency keys on enqueue', async () => {
    const firstId = await syncStore.enqueue({
      mutationKey: ['sales', 'create'],
      variables: { amount: 150, idempotency_key: 'idem-1' },
    });
    const dupPayloadId = await syncStore.enqueue({
      mutationKey: ['sales', 'create'],
      variables: { amount: 150, idempotency_key: 'idem-1' },
    });
    const dupIdemId = await syncStore.enqueue({
      mutationKey: ['sales', 'create'],
      variables: { amount: 200, idempotency_key: 'idem-1' },
    });

    expect(dupPayloadId).toBe(firstId);
    expect(dupIdemId).toBe(firstId);
    const pending = await syncStore.getPending();
    expect(pending).toHaveLength(1);
    expect(pending[0]?.metadata?.idempotencyKey).toBe('idem-1');
  });

  it('moves failed mutations to dead-letter, reports summary, and retries single or all entries', async () => {
    await syncStore.enqueue({
      mutationKey: ['bonds', 'create'],
      variables: { amount: 500, idempotency_key: 'b-1' },
    });
    await syncStore.enqueue({
      mutationKey: ['expenses', 'create'],
      variables: { amount: 100, idempotency_key: 'e-1' },
    });

    const [first, second] = await syncStore.getPending();
    expect(first).toBeDefined();
    expect(second).toBeDefined();

    await syncStore.incrementRetry(first!.id);
    await syncStore.moveToDeadLetter(first!, '403 Forbidden');
    await syncStore.moveToDeadLetter(second!, '23505 Duplicate');

    expect(await syncStore.getSummary()).toEqual({
      pendingCount: 0,
      deadLetterCount: 2,
    });

    const restoredSingle = await syncStore.retryDeadLetter(first!.id);
    expect(restoredSingle).toBe(true);
    expect(await syncStore.getSummary()).toEqual({
      pendingCount: 1,
      deadLetterCount: 1,
    });
    expect((await syncStore.getPending())[0]?.retryCount).toBe(0);

    const restoredCount = await syncStore.retryAllDeadLetter();
    expect(restoredCount).toBe(1);
    expect(await syncStore.getSummary()).toEqual({
      pendingCount: 2,
      deadLetterCount: 0,
    });
  });

  it('removes single dead-letter entry, clears only dead-letter queue, and exports diagnostics', async () => {
    await syncStore.enqueue({
      mutationKey: ['parties', 'save'],
      variables: { name: 'العميل 1' },
    });
    await syncStore.enqueue({
      mutationKey: ['purchases', 'create'],
      variables: { total: 300 },
    });
    await syncStore.enqueue({
      mutationKey: ['purchases', 'payment'],
      variables: { amount: 50 },
    });

    const [keepPending, failA, failB] = await syncStore.getPending();
    await syncStore.moveToDeadLetter(failA!, 'Error A');
    await syncStore.moveToDeadLetter(failB!, 'Error B');

    const snapshot = await syncStore.exportDiagnostics();
    expect(snapshot.pending.map(p => p.id)).toEqual([keepPending!.id]);
    expect(snapshot.deadLetter).toHaveLength(2);
    expect(snapshot.exportedAt).toBeTruthy();

    await syncStore.removeDeadLetter(failA!.id);
    expect(await syncStore.getDeadLetter()).toHaveLength(1);

    await syncStore.clearDeadLetter();
    expect(mockDb.has(DEAD_LETTER_STORAGE_KEY)).toBe(false);
    expect(await syncStore.getPending()).toHaveLength(1);
  });

  it('dispatches change and manual sync trigger events', async () => {
    const changed = vi.fn();
    const manual = vi.fn();
    window.addEventListener(SYNC_STORE_CHANGED_EVENT, changed);
    window.addEventListener(SYNC_MANUAL_TRIGGER_EVENT, manual);

    await syncStore.enqueue({
      mutationKey: ['inventory', 'transfer'],
      variables: { qty: 3 },
    });
    requestManualSync();

    expect(changed).toHaveBeenCalledTimes(1);
    expect(manual).toHaveBeenCalledTimes(1);

    window.removeEventListener(SYNC_STORE_CHANGED_EVENT, changed);
    window.removeEventListener(SYNC_MANUAL_TRIGGER_EVENT, manual);
  });
});
