import { salesApi } from './api/index';
import type { CreateInvoiceDTO, InvoiceStatus, InvoiceType, MatchedInvoiceItem } from './types';
import { messagingService } from '../notifications/messagingService';
import { notificationService } from '../notifications/service';
import { formatLocalDate } from '../../core/utils/dateUtils';
import { convertFromBaseCurrency } from '../../core/utils/currencyUtils';
import { netUnitPrices } from '../../core/utils/invoiceDiscount';
import { validateSalePayload, assertValid } from '../../core/utils/validationUtils';
import { resolveStrictPaymentAccount, type RoutableAccount } from '../../core/utils/accountRouting';
import { logger } from '../../core/utils/logger';
import { accountsService } from '../accounting/services/accountsService';
import { supabase } from '../../lib/supabaseClient';

// Constants (These should eventually be migrated to an i18n translation file e.g., t('cash_customer'))
const CASH_CUSTOMER_LABEL = 'عميل نقدي';

/**
 * Convert a row amount to base currency, never throwing for display lists.
 * A corrupted exchange rate (<= 0 / non-finite) is logged and treated as 0 so
 * the sales log stays usable instead of crashing — while the underlying
 * `toBaseCurrency` utility still fails loudly for callers that need correctness.
 */
// Type for raw invoice data from Supabase
interface RawInvoice {
  id: string;
  invoice_number: string | null;
  party: { id?: string; name?: string; phone?: string } | null;
  party_id?: string | null;
  issue_date: string;
  created_at?: string;
  total_amount: number | null;
  total_document_amount?: number | null;
  status: string;
  return_status?: string | null;
  returned_amount?: number | null;
  type: string;
  payment_method: string | null;
  currency_code: string | null;
  exchange_rate: number | null;
  invoice_items: Array<{
    id: string;
    product_id?: string | null;
    description?: string | null;
    quantity: number;
    unit_price: number;
    total: number;
    cost_price?: number | null;
    product?: {
      id?: string;
      name_ar?: string | null;
      sku?: string | null;
      part_number?: string | null;
      brand?: string | null;
    } | null;
  }> | null;
  reference_invoice_id: string | null;
}

export const salesService = {
  fetchSalesLog: async (companyId: string, page = 0, branchId?: string | null, limit = 80) => {
    try {
      const data = await salesApi.getInvoices(companyId, page, limit, branchId);
      return (data || []).map((inv: unknown) => {
        const _inv = inv as RawInvoice;
        return {
          id: _inv.id,
          invoiceNumber: _inv.invoice_number,
          customerName: _inv.party?.name || CASH_CUSTOMER_LABEL,
          partyId: _inv.party?.id || _inv.party_id || null,
          partyPhone: _inv.party?.phone || null,
          date: formatLocalDate(_inv.issue_date),
          createdAt: _inv.created_at,
          // [CURRENCY] سجل المبيعات: total_amount مخزّن بالعملة الأساسية (SAR) مسبقاً، ونعرض بعملة الفاتورة مع المعادل الدقيق.
          total: (() => {
            const base = Number(_inv.total_amount) || 0;
            const doc = Number(_inv.total_document_amount) || 0;
            const foreign = (_inv.currency_code || 'SAR') !== 'SAR';
            if (!foreign) return base;
            if (doc > 0) return doc;
            const rate = Number(_inv.exchange_rate) || 1;
            if (rate <= 0 || rate === 1) return base;
            try {
              return convertFromBaseCurrency({
                amount: base,
                currencyCode: _inv.currency_code || 'SAR',
                exchangeRate: rate,
              });
            } catch {
              return base;
            }
          })(),
          baseTotal: Number(_inv.total_amount) || 0,
          status:
            _inv.return_status === 'full'
              ? 'returned'
              : _inv.return_status === 'partial'
                ? 'partially_returned'
                : _inv.status,
          type: _inv.type,
          paymentMethod: _inv.payment_method,
          currencyCode: _inv.currency_code || 'SAR',
          exchangeRate: Number(_inv.exchange_rate) || 1,
          itemCount: Array.isArray(_inv.invoice_items) ? _inv.invoice_items.length : 0,
          referenceInvoiceId: _inv.reference_invoice_id,
          matchedItems: (Array.isArray(_inv.invoice_items)
            ? _inv.invoice_items.map(item => ({
                id: item.id,
                product_id: item.product_id ?? null,
                product_name: item.product?.name_ar || item.description || 'صنف غير محدد',
                sku: item.product?.sku ?? null,
                part_number: item.product?.part_number ?? null,
                brand: item.product?.brand ?? null,
                quantity: Number(item.quantity) || 0,
                unit_price: Number(item.unit_price) || 0,
                total: Number(item.total) || 0,
                is_direct_match: false,
              }))
            : []) as MatchedInvoiceItem[],
        };
      });
    } catch (error) {
      logger.error('SalesService', 'Failed to fetch sales log', { companyId, error });
      throw error;
    }
  },

  searchSalesInvoices: async (
    companyId: string,
    params: {
      query?: string | undefined;
      dateFrom?: string | undefined;
      dateTo?: string | undefined;
      status?: string | undefined;
      paymentMethod?: string | undefined;
      branchId?: string | null | undefined;
      type?: string | undefined;
      page?: number | undefined;
      limit?: number | undefined;
    }
  ) => {
    try {
      const page = params.page ?? 0;
      const limit = params.limit ?? 80;
      const offset = page * limit;

      const rows = await salesApi.searchInvoicesAdvanced(companyId, {
        type: params.type ?? 'sale',
        query: params.query,
        dateFrom: params.dateFrom,
        dateTo: params.dateTo,
        status: params.status,
        paymentMethod: params.paymentMethod,
        branchId: params.branchId,
        limit,
        offset,
      });

      return rows.map(r => {
        const extra = r as {
          party_id?: string | null;
          created_at?: string | null;
          total_document_amount?: number | null;
        };
        return {
        id: r.id,
        invoiceNumber: r.invoice_number,
        customerName: r.party_name || CASH_CUSTOMER_LABEL,
        partyId: extra.party_id ?? null,
        partyPhone: r.party_phone,
        date: formatLocalDate(r.issue_date),
        createdAt: extra.created_at ?? r.issue_date,
        // [CURRENCY] total_amount مخزن بالعملة الأساسية (SAR) مسبقاً؛ نستخدم total_document_amount أولاً،
        // ثم مجموع أصناف الفاتورة بعملتها الأصلية (عند اكتمالها) لتجنب فروق التقريب (±0.20) عند القسمة على سعر الصرف
        total: (() => {
          const base = Number(r.total_amount) || 0;
          const doc = Number(extra.total_document_amount) || 0;
          const foreign = (r.currency_code || 'SAR') !== 'SAR';
          if (!foreign) return base;
          if (doc > 0) return doc;
          const items = Array.isArray(r.matched_items) ? r.matched_items : [];
          const count = Number(r.item_count) || 0;
          if (count > 0 && items.length >= count) {
            const exactItemsSum = items.reduce((s, it) => s + (Number(it.total) || 0), 0);
            if (exactItemsSum > 0) return Math.round(exactItemsSum * 100) / 100;
          }
          const rate = Number(r.exchange_rate) || 1;
          if (rate <= 0 || rate === 1) return base;
          try {
            return convertFromBaseCurrency({
              amount: base,
              currencyCode: r.currency_code || 'SAR',
              exchangeRate: rate,
            });
          } catch {
            return base;
          }
        })(),
        baseTotal: Number(r.total_amount) || 0,
        status: r.status as InvoiceStatus,
        type: r.type as InvoiceType,
        paymentMethod: r.payment_method,
        currencyCode: r.currency_code || 'SAR',
        exchangeRate: Number(r.exchange_rate) || 1,
        itemCount: Number(r.item_count) || 0,
        referenceInvoiceId: r.reference_invoice_id,
        matchedItems: Array.isArray(r.matched_items) ? r.matched_items : [],
        notes: r.notes,
        totalMatchingCount: Number(r.total_matching_count) || 0,
        };
      });
    } catch (error) {
      logger.error('SalesService', 'Failed to search sales invoices', { companyId, error });
      throw error;
    }
  },

  processNewSale: async (companyId: string, userId: string, payload: CreateInvoiceDTO) => {
    // H6: Validate items before sending to RPC
    assertValid(
      validateSalePayload({
        items: payload.items.map(i => ({
          productId: i.productId,
          quantity: i.quantity,
          unitPrice: i.unitPrice,
        })),
        paymentMethod: payload.paymentMethod,
        ...(payload.currency ? { currencyCode: payload.currency } : {}),
        ...(payload.exchangeRate !== undefined ? { exchangeRate: payload.exchangeRate } : {}),
      })
    );

    if (payload.type === 'sale_return') {
      return await salesApi.commitReturnRPC(companyId, userId, payload);
    }

    // Strict multi-currency and payment method resolution:
    // - Credit (آجل) without down payment: undefined -> debits AR (1100)
    // - Cash (نقداً) or Credit with down payment: resolved strictly to currency cashbox
    let finalTreasuryAccountId: string | undefined = undefined;
    const hasCashDeposit =
      payload.paymentMethod !== 'credit' || Boolean(payload.paidAmount && payload.paidAmount > 0);
    if (hasCashDeposit) {
      const accounts = await accountsService.getAccounts(companyId);
      finalTreasuryAccountId = resolveStrictPaymentAccount(
        accounts as unknown as RoutableAccount[],
        payload.paymentMethod !== 'credit' ? payload.paymentMethod || 'cash' : 'cash',
        payload.currency || 'SAR',
        payload.treasuryAccountId
      );
      // لا تُوجَّه عملية نقدية أو دفعة مقدمة بلا حساب مطابق بصمت
      if (!finalTreasuryAccountId && payload.paymentMethod !== 'credit') {
        throw new Error(
          'لم يُعثر على حساب صندوق/بنك مطابق لعملة الفاتورة — اختر الحساب يدوياً ثم أعد المحاولة'
        );
      }
    }

    // [AUDIT-FIX] توزيع خصم الفاتورة على أسعار الوحدات الصافية قبل الإرسال:
    // commit_sales_invoice_v2 لا يقبل discount إطلاقاً، فكان الخصم الذي يراه
    // المستخدم (إجمالي الخصم/الصافي) يُفقد كلياً ويُخزَّن إجمالي أعلى من المعروض.
    // بتوزيع الخصم تناسبياً على unit_price يطابق المبلغ المخزَّن إجمالي الواجهة.
    const netLines = netUnitPrices(
      payload.items.map(item => ({
        productId: item.productId,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      })),
      payload.discount
    );
    const netItems = payload.items.map((item, index) => ({
      ...item,
      unitPrice: netLines[index]?.unitPrice ?? item.unitPrice,
    }));

    const { treasuryAccountId: _omittedTreasuryAccountId, ...restPayload } = payload;
    const enhancedPayload = {
      ...restPayload,
      items: netItems,
      ...(finalTreasuryAccountId ? { treasuryAccountId: finalTreasuryAccountId } : {}),
    };
    const result = await salesApi.commitInvoiceRPC(companyId, userId, enhancedPayload);

    // 🔔 Fire-and-forget notification
    if (result) {
      const itemsTotal = netItems.reduce(
        (sum: number, it: { quantity: number; unitPrice: number }) =>
          sum + it.quantity * it.unitPrice,
        0
      );
      const typedResult = result;
      messagingService.notify(
        companyId,
        'sale',
        {
          invoiceNumber: typedResult.invoice_number || '',
          customerName: payload.customerName || CASH_CUSTOMER_LABEL, // [FIX] استخدام اسم العميل المُمرر
          amount: itemsTotal,
          currency: payload.currency || 'SAR',
          date: payload.issueDate || formatLocalDate(),
          paymentMethod: payload.paymentMethod || 'cash',
          itemCount: payload.items?.length || 0,
        },
        typedResult.id
      );

      // In-App Notification
      notificationService.notifySale(
        companyId,
        typedResult.invoice_number || '',
        payload.customerName,
        itemsTotal,
        payload.currency || 'SAR'
      );
    }

    return result;
  },

  // ⚡ Client-side stats computation via direct query
  // [FIX] Uses rolling 30-day window instead of current calendar month to prevent
  // stats showing all-zero when the month just started. Also filters voided invoices.
  getStats: async (
    companyId: string,
    branchId?: string | null,
    dateFrom?: string,
    dateTo?: string
  ) => {
    try {
      const { data, error } = await supabase.rpc('get_sales_stats_summary', {
        p_company_id: companyId,
        ...(branchId ? { p_branch_id: branchId } : {}),
        ...(dateFrom ? { p_date_from: dateFrom } : {}),
        ...(dateTo ? { p_date_to: dateTo } : {}),
      });
      if (error) throw error;

      const row = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
      const num = (k: string): number => Number(row[k]) || 0;
      const netSales = num('net_sales');
      const rawGrowth = row.monthly_growth;
      const monthlyGrowth =
        rawGrowth === null || rawGrowth === undefined || Number.isNaN(Number(rawGrowth))
          ? null
          : Number(rawGrowth);

      return {
        totalSales: netSales,
        grossSales: num('gross_sales'),
        netSales,
        invoiceCount: num('invoice_count'),
        returnCount: num('return_count'),
        totalReturns: num('total_returns'),
        totalDiscount: num('total_discount'),
        cashSales: num('cash_sales'),
        creditSales: num('credit_sales'),
        receiptBondsCollected: num('receipt_bonds_collected'),
        totalCollected: num('total_collected'),
        totalRemainingCredit: Math.max(0, num('total_remaining_credit')),
        avgSale: num('avg_sale'),
        monthlyGrowth,
      };
    } catch (error) {
      logger.error('SalesService', 'Failed to calculate stats', error);
      return {
        totalSales: 0,
        grossSales: 0,
        netSales: 0,
        invoiceCount: 0,
        returnCount: 0,
        totalReturns: 0,
        totalDiscount: 0,
        cashSales: 0,
        creditSales: 0,
        receiptBondsCollected: 0,
        totalCollected: 0,
        totalRemainingCredit: 0,
        avgSale: 0,
        monthlyGrowth: null as number | null,
      };
    }
  },
};
