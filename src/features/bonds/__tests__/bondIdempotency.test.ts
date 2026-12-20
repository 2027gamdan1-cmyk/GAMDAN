import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BondFormData } from '../types';

const memoryStore = new Map<string, unknown>();

vi.mock('idb-keyval', () => ({
  get: vi.fn(async (key: string) => memoryStore.get(key)),
  set: vi.fn(async (key: string, value: unknown) => {
    memoryStore.set(key, value);
  }),
  update: vi.fn(async (key: string, updater: (val: unknown) => unknown) => {
    const next = updater(memoryStore.get(key));
    memoryStore.set(key, next);
  }),
}));

const createBondMock = vi.fn(async () => ({ id: 'bond-1', status: 'success' }));

vi.mock('../service', () => ({
  bondsService: {
    createBond: createBondMock,
  },
}));

import { buildBondRpcParams } from '../api';
import { processSyncMutation } from '../../../core/lib/sync-registry';
import { syncStore } from '../../../core/lib/sync-store';

const baseBond: BondFormData = {
  type: 'receipt',
  amount: 500,
  currency_code: 'SAR',
  exchange_rate: 1,
  date: '2026-12-20',
  payment_method: 'cash',
  cash_account_id: '11111111-1111-1111-1111-111111111111',
  counterparty_type: 'party',
  counterparty_id: '22222222-2222-2222-2222-222222222222',
  description: 'سند قبض اختبار',
};

describe('Bond idempotency & delayed sync replay protection', () => {
  beforeEach(() => {
    memoryStore.clear();
    createBondMock.mockClear();
  });

  it('preserves snake_case idempotency_key in buildBondRpcParams', () => {
    const params = buildBondRpcParams('company-1', 'user-1', {
      ...baseBond,
      idempotency_key: 'idem-snake-123',
    });

    expect(params.p_idempotency_key).toBe('idem-snake-123');
    expect(params.p_bond_type).toBe('receipt');
  });

  it('preserves camelCase idempotencyKey in buildBondRpcParams without regenerating a UUID', () => {
    const params = buildBondRpcParams('company-1', 'user-1', {
      ...baseBond,
      idempotencyKey: 'idem-camel-456',
    });

    expect(params.p_idempotency_key).toBe('idem-camel-456');
  });

  it('normalizes payment bond type to disbursement in buildBondRpcParams', () => {
    const params = buildBondRpcParams('company-1', 'user-1', {
      ...baseBond,
      type: 'payment',
      idempotency_key: 'idem-pay-789',
    });

    expect(params.p_bond_type).toBe('disbursement');
    expect(params.p_idempotency_key).toBe('idem-pay-789');
  });

  it('passes queued metadata.idempotencyKey as both idempotency_key and idempotencyKey during sync replay', async () => {
    await processSyncMutation(
      ['bonds', 'create'],
      {
        ...baseBond,
        company_id: 'company-1',
        user_id: 'user-1',
        branchId: 'branch-1',
      },
      { idempotencyKey: 'queued-stable-key-999' }
    );

    expect(createBondMock).toHaveBeenCalledTimes(1);
    expect(createBondMock).toHaveBeenCalledWith(
      'company-1',
      'user-1',
      expect.objectContaining({
        idempotency_key: 'queued-stable-key-999',
        idempotencyKey: 'queued-stable-key-999',
        branchId: 'branch-1',
      })
    );
  });

  it('deduplicates syncStore.enqueue by metadata.idempotencyKey even when variables differ in shape/order', async () => {
    const firstId = await syncStore.enqueue({
      mutationKey: ['bonds', 'create'],
      variables: {
        amount: 500,
        description: 'سند قبض اختبار',
        company_id: 'company-1',
      },
      metadata: { idempotencyKey: 'stable-bond-idem-001' },
    });

    const secondId = await syncStore.enqueue({
      mutationKey: ['bonds', 'create'],
      variables: {
        company_id: 'company-1',
        description: 'سند قبض اختبار',
        amount: 500,
        extraMeta: true,
      },
      metadata: { idempotencyKey: 'stable-bond-idem-001' },
    });

    const pending = await syncStore.getPending();
    expect(secondId).toBe(firstId);
    expect(pending).toHaveLength(1);
    expect(pending[0]?.metadata?.idempotencyKey).toBe('stable-bond-idem-001');
  });
});
