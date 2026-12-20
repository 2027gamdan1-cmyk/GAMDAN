import { supabase } from '../../lib/supabaseClient';
import { parseError } from '../../core/utils/errorUtils';
import { createIdempotencyKey } from '../../core/utils/idempotency';
import { isIdempotentReplay } from '../../core/utils/idempotentReplay';
import type { CreatePurchaseDTO, SupplierPaymentData } from './types';
import type { Json } from '../../core/database.types';
import { treasuryApi } from '../accounting/api/treasuryApi';
import type { MatchedInvoiceItem, SearchInvoiceResultRow } from '@/core/types/invoiceSearch';
import { optArg } from '@/core/utils/rpcArgs';
import { broadcastCrossBranchActivity } from '@/features/branches/api';

type PurchaseItem = CreatePurchaseDTO['items'][number];
interface PurchaseItemPayload {
  product_id: string;
  quantity: number;
  unit_cost: number;
  discount: number;
  /** The create RPC (`commit_purchase_invoice`) reads `discount_amount`,
   *  while the return RPC (`commit_purchase_return`) reads `discount` — send
   *  both keys so the two functions each get the value they expect. */
  discount_amount: number;
  line_total: number;
  warehouse_id?: string;
}
interface PurchaseRpcParams {
  p_company_id: string;
  p_user_id: string;
  p_supplier_id: string;
  p_items: Json;
  p_currency: string;
  p_exchange_rate: number;
  p_payment_method: string;
  p_payment_account_id?: string;
  p_invoice_number?: string;
  p_issue_date?: string;
  p_due_date?: string;
  p_notes?: string;
  p_branch_id?: string;
  p_paid_amount?: number;
}
interface PurchaseReturnRpcParams {
  p_company_id: string;
  p_user_id: string;
  p_supplier_id: string;
  p_items: Json;
  p_currency: string;
  p_exchange_rate: number;
  p_notes: string;
  p_return_reason?: string;
  p_branch_id?: string;
  p_reference_invoice_id?: string;
  p_idempotency_key?: string;
  p_issue_date?: string;
  p_status?: string;
  p_payment_method?: string;
}

const hasText = (value: string | null | undefined): value is string =>
  value !== null && value !== undefined && value !== '';
const requireText = (value: string | null | undefined, field: string): string => {
  if (!hasText(value)) throw new Error(`${field} is required`);
  return value;
};
const asError = (error: unknown): Error => {
  if (error instanceof Error) return error;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return new Error(String((error as { message?: unknown }).message));
  }
  return new Error(String(error));
};

interface DuplicatePurchaseInvoiceCandidate {
  id: string;
  invoice_number: string | null;
  issue_date: string;
  total_amount: number | null;
  total_document_amount: number | null;
  currency_code: string | null;
  party: { name: string | null } | null;
}

const DUPLICATE_PURCHASE_SELECT =
  'id, invoice_number, issue_date, total_amount, total_document_amount, currency_code, party:party_id(name)';

const findDuplicateByInvoiceNumber = async (
  companyId: string,
  trimmedInvNum: string,
  branchId?: string | null
): Promise<{ reason: 'number'; invoice: DuplicatePurchaseInvoiceCandidate } | null> => {
  let query = supabase
    .from('invoices')
    .select(DUPLICATE_PURCHASE_SELECT)
    .eq('company_id', companyId)
    .eq('type', 'purchase')
    .eq('invoice_number', trimmedInvNum)
    .neq('status', 'void')
    .neq('status', 'cancelled')
    .is('deleted_at', null);
  if (hasText(branchId)) {
    query = query.eq('branch_id', branchId);
  }
  const { data: numMatches } = await query.limit(1);
  if (numMatches !== null && numMatches.length > 0) {
    return {
      reason: 'number',
      invoice: numMatches[0] as unknown as DuplicatePurchaseInvoiceCandidate,
    };
  }
  return null;
};

const findDuplicateBySupplierDateTotal = async (
  companyId: string,
  supplierId: string,
  issueDate: string,
  grandTotal: number,
  branchId?: string | null
): Promise<{ reason: 'supplier_date_total'; invoice: DuplicatePurchaseInvoiceCandidate } | null> => {
  let query = supabase
    .from('invoices')
    .select(DUPLICATE_PURCHASE_SELECT)
    .eq('company_id', companyId)
    .eq('type', 'purchase')
    .eq('party_id', supplierId)
    .eq('issue_date', issueDate)
    .neq('status', 'void')
    .neq('status', 'cancelled')
    .is('deleted_at', null);
  if (hasText(branchId)) {
    query = query.eq('branch_id', branchId);
  }
  const { data: sameDayMatches } = await query.limit(20);
  const candidates = (sameDayMatches ?? []) as unknown as DuplicatePurchaseInvoiceCandidate[];
  const matched = candidates.find(row => {
    const docAmt = row.total_document_amount ?? row.total_amount ?? 0;
    return Math.abs(docAmt - grandTotal) <= 0.05;
  });
  return matched !== undefined ? { reason: 'supplier_date_total', invoice: matched } : null;
};
const warehousePayload = (
  warehouseId: string | null | undefined
): Pick<PurchaseItemPayload, 'warehouse_id'> =>
  hasText(warehouseId) ? { warehouse_id: warehouseId } : {};

const itemPayload = (
  item: PurchaseItem & {
    product_id?: string;
    cost_price?: number;
    unit_price?: number;
    unit_cost?: number;
    warehouse_id?: string | null;
  }
): PurchaseItemPayload => {
  const discount = item.discount ?? 0;
  const productId = item.productId || item.product_id || '';
  const unitCost =
    item.costPrice ?? item.unit_cost ?? item.cost_price ?? item.unit_price ?? 0;
  const quantity = item.quantity ?? 0;
  const warehouseId = item.warehouseId || item.warehouse_id;
  return {
    product_id: productId,
    quantity,
    unit_cost: unitCost,
    discount,
    discount_amount: discount,
    line_total: Math.max(0, quantity * unitCost - discount),
    ...warehousePayload(warehouseId),
  };
};

const buildPurchaseParams = (
  companyId: string,
  userId: string,
  data: CreatePurchaseDTO
): PurchaseRpcParams => {
  const paymentAccountId = data.cashAccountId || data.bankAccountId;
  return {
    p_company_id: companyId,
    p_user_id: userId,
    p_supplier_id: requireText(data.supplierId, 'Supplier'),
    ...(hasText(data.invoiceNumber) ? { p_invoice_number: data.invoiceNumber } : {}),
    ...(hasText(data.issueDate) ? { p_issue_date: data.issueDate } : {}),
    ...(hasText(data.dueDate) ? { p_due_date: data.dueDate } : {}),
    p_items: data.items.map(itemPayload) as unknown as Json,
    ...(hasText(data.notes) ? { p_notes: data.notes } : {}),
    p_currency: data.currency ?? 'SAR',
    p_exchange_rate: (data.currency ?? 'SAR') === 'SAR' ? 1 : (data.exchangeRate ?? 1),
    p_payment_method: data.paymentMethod,
    ...(hasText(paymentAccountId) ? { p_payment_account_id: paymentAccountId } : {}),
    ...(hasText(data.branchId) ? { p_branch_id: data.branchId } : {}),
    p_paid_amount: Number(data.paidAmount) || 0,
  };
};

const resolveReturnIdempotencyKey = (data: CreatePurchaseDTO): string => {
  const keySource = data as CreatePurchaseDTO & {
    idempotencyKey?: string;
    idempotency_key?: string;
  };
  const camel = keySource.idempotencyKey?.trim() ?? '';
  if (camel !== '') return camel;
  const snake = keySource.idempotency_key?.trim() ?? '';
  if (snake !== '') return snake;
  return createIdempotencyKey('pret');
};

const buildReturnParams = (
  companyId: string,
  userId: string,
  data: CreatePurchaseDTO
): PurchaseReturnRpcParams => ({
  p_company_id: companyId,
  p_user_id: userId,
  p_supplier_id: requireText(data.supplierId, 'Supplier'),
  p_items: data.items.map(itemPayload) as unknown as Json,
  p_currency: data.currency ?? 'SAR',
  p_exchange_rate: (data.currency ?? 'SAR') === 'SAR' ? 1 : (data.exchangeRate ?? 1),
  p_notes: data.notes ?? '',
  p_idempotency_key: resolveReturnIdempotencyKey(data),
  ...(hasText(data.returnReason) ? { p_return_reason: data.returnReason } : {}),
  ...(hasText(data.branchId) ? { p_branch_id: data.branchId } : {}),
  ...(hasText(data.referenceInvoiceId) ? { p_reference_invoice_id: data.referenceInvoiceId } : {}),
  ...(hasText(data.issueDate) ? { p_issue_date: data.issueDate } : {}),
  ...(hasText(data.status) ? { p_status: data.status } : {}),
  ...(hasText(data.paymentMethod) ? { p_payment_method: data.paymentMethod } : {}),
});

export const purchasesApi = {
  getPurchases: async (companyId: string, branchId?: string | null, limit = 80) => {
    let query = supabase
      .from('invoices')
      .select(
        `
      id, invoice_number, issue_date, total_amount, total_document_amount, subtotal_document_amount, status, type, payment_method,
      currency_code, exchange_rate, notes, return_reason, reference_invoice_id, created_at,
      party:party_id(name, phone),
      invoice_items(
        id, product_id, cost_price, quantity, unit_price, total, description,
        product:products(id, name_ar, sku, part_number, brand)
      )
    `
      )
      .eq('company_id', companyId)
      .in('type', ['purchase', 'purchase_return'])
      .is('deleted_at', null);
    if (hasText(branchId)) query = query.eq('branch_id', branchId);
    return query
      .order('issue_date', { ascending: false })
      .order('created_at', { ascending: false, nullsFirst: false })
      .order('id', { ascending: false })
      .limit(limit);
  },

  getPurchaseReturnsOnly: async (companyId: string, branchId?: string | null, limit = 200) => {
    let query = supabase
      .from('invoices')
      .select(
        `
      id, invoice_number, issue_date, total_amount, total_document_amount, subtotal_document_amount, status, type, payment_method,
      currency_code, exchange_rate, notes, return_reason, reference_invoice_id, created_at,
      party:party_id(name, phone),
      invoice_items(
        id, product_id, cost_price, quantity, unit_price, total, description,
        product:products(id, name_ar, sku, part_number, brand)
      )
    `
      )
      .eq('company_id', companyId)
      .eq('type', 'purchase_return')
      .is('deleted_at', null);
    if (hasText(branchId)) query = query.eq('branch_id', branchId);
    return query
      .order('issue_date', { ascending: false })
      .order('created_at', { ascending: false, nullsFirst: false })
      .order('id', { ascending: false })
      .limit(limit);
  },

  searchPurchasesAdvanced: async (
    companyId: string,
    params: {
      type?: string | undefined;
      query?: string | undefined;
      dateFrom?: string | undefined;
      dateTo?: string | undefined;
      status?: string | undefined;
      paymentMethod?: string | undefined;
      branchId?: string | null | undefined;
      limit?: number | undefined;
      offset?: number | undefined;
    }
  ): Promise<SearchInvoiceResultRow[]> => {
    if (companyId === '') return [];
    const { data, error } = await supabase.rpc('search_invoices_advanced', {
      p_company_id: companyId,
      ...optArg('p_type', params.type),
      ...optArg('p_query', params.query?.trim() !== '' ? params.query?.trim() : null),
      ...optArg('p_date_from', params.dateFrom),
      ...optArg('p_date_to', params.dateTo),
      ...optArg('p_status', params.status),
      ...optArg('p_payment_method', params.paymentMethod),
      ...optArg('p_branch_id', params.branchId),
      p_limit: params.limit ?? 30,
      p_offset: params.offset ?? 0,
    });

    if (error) throw asError(parseError(error));
    // `matched_items` is a jsonb column on the RPC contract; the API layer
    // exposes it as the typed MatchedInvoiceItem[] the search views consume.
    return (data ?? []).map(row => ({
      ...row,
      matched_items: row.matched_items as unknown as MatchedInvoiceItem[],
    }));
  },

  getPurchaseDetails: async (purchaseId: string, companyId?: string | null) => {
    let query = supabase
      .from('invoices')
      .select(
        `
      *, party:party_id(*), invoice_items(*, product:products(id, name_ar, sku, part_number))
    `
      )
      .eq('id', purchaseId);

    if (companyId) {
      query = query.eq('company_id', companyId);
    }

    const { data, error } = await query.single();
    return { data, error };
  },

  updatePurchaseInvoice: async (payload: {
    invoiceId: string;
    partyId: string | null;
    items: Array<{
      productId: string;
      quantity: number;
      unitPrice: number;
      discount?: number | undefined;
      taxRate?: number | undefined;
      warehouseId?: string | undefined;
    }>;
    paymentMethod: 'cash' | 'credit';
    treasuryAccountId?: string | undefined;
    issueDate?: string | undefined;
    dueDate?: string | undefined;
    notes?: string | undefined;
    currency?: string | undefined;
    exchangeRate?: number | undefined;
    paidAmount?: number | undefined;
    branchId?: string | undefined;
  }) => {
    const rpcItems = payload.items.map(item => ({
      product_id: item.productId,
      quantity: item.quantity,
      unit_price: item.unitPrice,
      cost_price: item.unitPrice,
      discount_amount: item.discount ?? 0,
      tax_rate: item.taxRate ?? 0,
      ...(item.warehouseId ? { warehouse_id: item.warehouseId } : {}),
    }));

    const currencyCode = (payload.currency || 'SAR').toUpperCase().trim();
    const effectiveRate =
      currencyCode === 'SAR'
        ? 1
        : typeof payload.exchangeRate === 'number' &&
            Number.isFinite(payload.exchangeRate) &&
            payload.exchangeRate > 0
          ? payload.exchangeRate
          : (() => {
              throw new Error(`يجب إدخال سعر صرف صالح وموجب للعملة الأجنبية (${currencyCode})`);
            })();

    const { data, error } = await supabase.rpc('update_purchase_invoice_v2', {
      p_invoice_id: payload.invoiceId,
      p_party_id: (payload.partyId ?? null) as unknown as string,
      p_invoice_date: payload.issueDate || new Date().toISOString().slice(0, 10),
      ...(payload.dueDate ? { p_due_date: payload.dueDate } : {}),
      p_items: rpcItems,
      p_payment_type: payload.paymentMethod,
      ...(payload.notes ? { p_notes: payload.notes } : {}),
      p_currency_code: currencyCode,
      p_exchange_rate: effectiveRate,
      ...(payload.branchId ? { p_branch_id: payload.branchId } : {}),
      ...(payload.treasuryAccountId ? { p_payment_account_id: payload.treasuryAccountId } : {}),
      ...(payload.paidAmount != null ? { p_paid_amount: payload.paidAmount } : {}),
    });

    if (error) throw asError(parseError(error));
    return data;
  },

  createPurchaseRPC: async (companyId: string, userId: string, data: CreatePurchaseDTO) => {
    const { data: result, error } = await supabase.rpc('commit_purchase_invoice', {
      ...buildPurchaseParams(companyId, userId, data),
      p_idempotency_key: data.idempotencyKey || `pur_${Date.now()}_${crypto.randomUUID()}`,
    });
    if (error) throw asError(parseError(error));

    // إعادة إرسال ناجحة: الخادم أعاد الفاتورة الأصلية — لا بث «فاتورة جديدة» مكرر
    if (isIdempotentReplay(result)) {
      return result;
    }

    const invId =
      typeof result === 'string'
        ? result
        : typeof (result as Record<string, unknown> | null)?.id === 'string'
          ? ((result as Record<string, unknown>).id as string)
          : '';
    if (invId) {
      const totalAmount = data.items.reduce((sum, item) => sum + (item.total || 0), 0);
      void broadcastCrossBranchActivity(companyId, {
        id: invId,
        company_id: companyId,
        branch_id: data.branchId ?? null,
        type: 'purchase_created',
        title: 'فاتورة مشتريات جديدة',
        message: 'تم توريد فاتورة مشتريات جديدة',
        amount: totalAmount,
        currency_code: data.currency ?? 'SAR',
        link: '/purchases',
        created_by: userId,
      });
    }

    return result;
  },

  createPurchaseReturnRPC: async (companyId: string, userId: string, data: CreatePurchaseDTO) => {
    const { data: result, error } = await supabase.rpc('commit_purchase_return', {
      ...buildReturnParams(companyId, userId, data),
      p_idempotency_key: data.idempotencyKey || `pur_ret_${Date.now()}_${crypto.randomUUID()}`,
    });
    if (error) throw asError(parseError(error));
    return result;
  },

  /**
   * سند صرف لمورد — يمر عبر RPC المالي الذرّي create_financial_bond.
   *
   * ترتيب تحديد الحساب المالي:
   * 1) الحساب الذي اختاره المستخدم صراحةً من منتقي الخزينة (treasuryAccountId).
   * 2) احتياطياً: أول صندوق نشط مرتبط بحساب دفتري.
   *
   * [FIX] سابقاً كان البحث ثابتاً على رمز الحساب '1010' برسالة خطأ إنجليزية،
   * ما كان يفشل عند غيابه ويمنع الدفع البنكي أو من عملات أخرى.
   */
  createSupplierPayment: async (
    paymentData: SupplierPaymentData,
    companyId: string,
    userId: string
  ) => {
    if (!Number.isFinite(paymentData.amount) || paymentData.amount <= 0) {
      throw new Error('مبلغ السداد يجب أن يكون أكبر من صفر');
    }

    let treasuryAccountId = hasText(paymentData.treasuryAccountId)
      ? paymentData.treasuryAccountId
      : null;

    if (treasuryAccountId === null) {
      const { data: cashboxes, error: cashboxError } = await treasuryApi.getCashboxes(
        companyId,
        paymentData.branchId
      );
      if (cashboxError !== null) throw asError(parseError(cashboxError));
      const targetCurrency = (paymentData.currencyCode ?? 'SAR').trim().toUpperCase();
      const matchingBoxes = (cashboxes ?? []).filter(
        cb =>
          cb.account_id !== null &&
          cb.account_id !== '' &&
          (cb.currency_code ?? '').trim().toUpperCase() === targetCurrency
      );
      const linkedAccountId = matchingBoxes[0]?.account_id ?? null;
      if (linkedAccountId === null) {
        throw new Error(
          `لا يوجد صندوق نشط بعملة ${targetCurrency} مرتبط بحساب مالي — اختر الخزينة المناسبة يدوياً`
        );
      }
      treasuryAccountId = linkedAccountId;
    }

    const paymentKeySource = paymentData as SupplierPaymentData & {
      idempotencyKey?: string;
      idempotency_key?: string;
    };
    const resolvedPaymentKey =
      typeof paymentKeySource.idempotencyKey === 'string' && paymentKeySource.idempotencyKey.trim() !== ''
        ? paymentKeySource.idempotencyKey.trim()
        : typeof paymentKeySource.idempotency_key === 'string' && paymentKeySource.idempotency_key.trim() !== ''
          ? paymentKeySource.idempotency_key.trim()
          : createIdempotencyKey('sup_pay');

    const { data, error } = await supabase.rpc('create_financial_bond', {
      p_bond_type: 'disbursement',
      p_company_id: companyId,
      p_user_id: userId,
      p_amount: paymentData.amount,
      p_date: paymentData.date,
      p_cash_account_id: treasuryAccountId,
      p_counterparty_type: 'party',
      p_counterparty_id: paymentData.supplierId,
      p_description: paymentData.notes ?? '',
      p_payment_method: paymentData.method || 'cash',
      p_currency_code: paymentData.currencyCode ?? 'SAR',
      p_exchange_rate: paymentData.exchangeRate ?? 1,
      p_foreign_amount: paymentData.foreignAmount ?? paymentData.amount,
      p_idempotency_key: resolvedPaymentKey,
      ...(hasText(paymentData.branchId) ? { p_branch_id: paymentData.branchId } : {}),
    });
    // [FIX] سابقاً كان خطأ الـ RPC يعود كقيمة بدون رمي → نجاح وهمي في الواجهة
    if (error !== null) throw asError(parseError(error));
    return { data, error: null };
  },

  getPurchaseInvoicesForReturn: async (
    companyId: string,
    supplierId: string | null,
    branchId?: string | null
  ) => {
    let query = supabase
      .from('invoices')
      .select(
        `
      id, invoice_number, issue_date, total_amount, total_document_amount, subtotal_document_amount, status, type, payment_method,
      currency_code, exchange_rate, party:party_id(id, name),
      invoice_items(id, product_id, description, quantity, unit_price, total, cost_price, product:products(id, name_ar, sku, part_number, brand))
    `
      )
      .eq('company_id', companyId)
      .eq('type', 'purchase')
      .neq('status', 'void')
      .neq('status', 'cancelled')
      .is('deleted_at', null);
    if (hasText(branchId)) query = query.eq('branch_id', branchId);
    if (hasText(supplierId)) query = query.eq('party_id', supplierId);
    return query
      .order('issue_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(80);
  },

  findDuplicatePurchaseInvoice: async (
    companyId: string,
    params: {
      invoiceNumber?: string;
      supplierId?: string | null;
      issueDate?: string;
      grandTotal: number;
      branchId?: string | null;
    }
  ): Promise<{
    reason: 'number' | 'supplier_date_total';
    invoice: DuplicatePurchaseInvoiceCandidate;
  } | null> => {
    const trimmedInvNum = (params.invoiceNumber ?? '').trim();
    if (trimmedInvNum.length > 0) {
      const byNum = await findDuplicateByInvoiceNumber(companyId, trimmedInvNum, params.branchId);
      if (byNum !== null) return byNum;
    }

    if (hasText(params.supplierId) && hasText(params.issueDate) && params.grandTotal > 0) {
      return await findDuplicateBySupplierDateTotal(
        companyId,
        params.supplierId,
        params.issueDate,
        params.grandTotal,
        params.branchId
      );
    }

    return null;
  },

  deletePurchase: async (id: string) => {
    const { data, error } = await supabase.rpc('void_invoice', { p_invoice_id: id });
    if (error) throw asError(parseError(error));
    return { data, error: null };
  },
};
