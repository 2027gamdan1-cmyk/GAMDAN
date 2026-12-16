import { describe, it, expect, vi, beforeEach } from 'vitest';
import { invoicesApi } from './api/invoicesApi';
import { salesQuotationsApi } from './api/quotationsApi';
import { purchasesApi } from '../purchases/api';
import { isIdempotentReplay, REPLAY_NOTICE_MESSAGE } from '@/core/utils/idempotentReplay';

const { supabaseMock, broadcastMock, failoverMock } = vi.hoisted(() => ({
  supabaseMock: { rpc: vi.fn(), from: vi.fn() },
  broadcastMock: vi.fn(),
  failoverMock: vi.fn(() => false),
}));

vi.mock('@/lib/supabaseClient', () => ({ supabase: supabaseMock }));
vi.mock('@/features/branches/api', () => ({
  broadcastCrossBranchActivity: broadcastMock,
}));
vi.mock('@/core/offline/edgeClient', () => ({
  edgeClient: {
    enqueueSalesInvoice: vi.fn(),
    enqueueBond: vi.fn(),
    enqueueRequisition: vi.fn(),
  },
  shouldUseLocalFailover: failoverMock,
}));

/** معاملات أول استدعاء RPC بنوع آمن للفحص. */
const rpcParams = (): Record<string, unknown> =>
  supabaseMock.rpc.mock.calls[0]?.[1] as Record<string, unknown>;

describe('isIdempotentReplay', () => {
  it('detects every server replay flag variant', () => {
    expect(isIdempotentReplay({ idempotent_replay: true })).toBe(true);
    expect(isIdempotentReplay({ idempotent: true })).toBe(true);
    expect(isIdempotentReplay({ is_duplicate: true })).toBe(true);
  });

  it('rejects fresh results and non-objects', () => {
    expect(isIdempotentReplay({ id: 'x', is_duplicate: false })).toBe(false);
    expect(isIdempotentReplay(null)).toBe(false);
    expect(isIdempotentReplay('uuid-string')).toBe(false);
    expect(isIdempotentReplay(undefined)).toBe(false);
  });

  it('ships an Arabic notice message', () => {
    expect(REPLAY_NOTICE_MESSAGE).toContain('مسجّلة سابقاً');
  });
});

describe('invoicesApi.commitInvoiceRPC replay recovery', () => {
  const payload = {
    partyId: 'party-1',
    items: [{ productId: 'p1', quantity: 1, unitPrice: 10 }],
    paymentMethod: 'cash' as const,
    currency: 'SAR',
    exchangeRate: 1,
    paidAmount: 0,
    issueDate: '2026-12-16',
    idempotencyKey: 'sale_test_key_1',
  };

  const chainTo = (value: unknown) => {
    const chain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue(value),
    };
    supabaseMock.from.mockReturnValue(chain);
    return chain;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    failoverMock.mockReturnValue(false);
  });

  it('recovers the original invoice after an ambiguous commit error (57014)', async () => {
    supabaseMock.rpc.mockResolvedValue({
      data: null,
      error: { code: '57014', message: 'canceling statement due to statement timeout' },
    });
    chainTo({
      data: { id: 'inv-1', invoice_number: 'INV-9', total_amount: 10, status: 'posted' },
      error: null,
    });

    const res = await invoicesApi.commitInvoiceRPC('comp-1', 'user-1', payload);

    expect(res.id).toBe('inv-1');
    expect(res.invoice_number).toBe('INV-9');
    expect(res.idempotent_replay).toBe(true);
    expect(supabaseMock.from).toHaveBeenCalledWith('invoices');
  });

  it('does NOT look anything up on validation errors (nothing was written)', async () => {
    supabaseMock.rpc.mockResolvedValue({
      data: null,
      error: { code: 'P0001', message: 'يجب أن تحتوي الفاتورة على صنف واحد على الأقل' },
    });

    await expect(invoicesApi.commitInvoiceRPC('comp-1', 'user-1', payload as never)).rejects.toThrow();
    expect(supabaseMock.from).not.toHaveBeenCalled();
  });

  it('rethrows the original error when no committed invoice exists', async () => {
    supabaseMock.rpc.mockResolvedValue({
      data: null,
      error: { code: '57014', message: 'canceling statement due to statement timeout' },
    });
    chainTo({ data: null, error: null });

    await expect(invoicesApi.commitInvoiceRPC('comp-1', 'user-1', payload as never)).rejects.toThrow();
  });
});

describe('salesQuotationsApi.createQuotation idempotency key', () => {
  const dto = {
    partyId: null,
    issueDate: '2026-12-16',
    items: [{ productId: '', description: 'صنف', quantity: 1, unitPrice: 5 }],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    supabaseMock.rpc.mockResolvedValue({
      data: { id: 'q-1', quotation_number: 'Q-1', total_amount: 5 },
      error: null,
    });
  });

  it('reuses the caller-supplied intent key unchanged', async () => {
    await salesQuotationsApi.createQuotation('comp-1', 'user-1', {
      ...dto,
      idempotencyKey: 'quotation_intent_1',
    });
    expect(rpcParams().p_idempotency_key).toBe('quotation_intent_1');
  });

  it('generates a fallback key only for legacy callers', async () => {
    await salesQuotationsApi.createQuotation('comp-1', 'user-1', dto);
    const key = rpcParams().p_idempotency_key;
    expect(typeof key).toBe('string');
    expect(String(key)).not.toHaveLength(0);
  });
});

describe('purchasesApi.createPurchaseRPC replay handling', () => {
  const dto = {
    supplierId: 'sup-1',
    items: [{ productId: 'p1', quantity: 1, costPrice: 7, total: 7 }],
    paymentMethod: 'credit' as const,
    currency: 'SAR',
    idempotencyKey: 'pur_intent_1',
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('passes the stable key and suppresses broadcast on replay', async () => {
    supabaseMock.rpc.mockResolvedValue({
      data: { id: 'pi-1', invoice_number: 'PI-1', idempotent: true },
      error: null,
    });

    const res = await purchasesApi.createPurchaseRPC('comp-1', 'user-1', dto as never);

    expect(rpcParams().p_idempotency_key).toBe('pur_intent_1');
    expect(isIdempotentReplay(res)).toBe(true);
    expect(broadcastMock).not.toHaveBeenCalled();
  });

  it('broadcasts on a genuinely new invoice', async () => {
    supabaseMock.rpc.mockResolvedValue({
      data: { id: 'pi-2', invoice_number: 'PI-2', idempotent: false },
      error: null,
    });

    await purchasesApi.createPurchaseRPC('comp-1', 'user-1', dto as never);

    expect(broadcastMock).toHaveBeenCalledOnce();
  });
});
