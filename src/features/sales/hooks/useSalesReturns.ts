// ============================================
// Sales Returns Hook
// Custom hooks for managing sales returns data
// ============================================

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../../lib/supabaseClient';
import { useAuthStore } from '../../auth/store';
import { useFeedbackStore } from '../../feedback/store';
import { invalidateByPreset } from '../../../lib/invalidation';
import type { Invoice, Party, InvoiceItem } from '../../../core/types/supabase-helpers';
import type { InvoiceStatus } from '../types';
import { toReturnPayloadItems } from '../../returns/utils/returnHelpers';
import type { Json } from '../../../core/database.types';
import { normalizeSearch } from '../../../core/utils';
import { useRef } from 'react';
import { createIdempotencyKey } from '../../../core/utils/idempotency';
import {
  isIdempotentReplay,
  REPLAY_NOTICE_MESSAGE,
} from '../../../core/utils/idempotentReplay';
import { fetchAllQueryPages, runOrderedRangeQuery } from '../../../core/utils/dataFetching';
import { formatLocalDate } from '../../../core/utils/dateUtils';
import { parseError } from '../../../core/utils/errorUtils';
import { useBranchFilter } from '../../branches/hooks/useBranchFilter';

export interface SalesReturn {
  id: string;
  invoice_number: string;
  issue_date: string;
  total_amount: number;
  total_document_amount?: number | null;
  subtotal_document_amount?: number | null;
  status: InvoiceStatus;
  notes?: string | null;
  currency_code?: string | null;
  exchange_rate?: number | null;
  reference_invoice_id?: string | null;
  reference_invoice?: { id?: string; invoice_number?: string | null } | null;
  /** سبب الإرجاع كما خُزِّن عند الإنشاء (كان يُرسَل في p_return_reason ولم يُقرأ) */
  return_reason?: string | null;
  party?: {
    id: string;
    name: string;
  } | null;
  invoice_items?: Array<{
    id: string;
    product_id: string;
    description: string;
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
  }>;
  created_at: string;
}

export type SalesReturnQueryResult = Pick<
  Invoice,
  | 'id'
  | 'invoice_number'
  | 'issue_date'
  | 'total_amount'
  | 'total_document_amount'
  | 'subtotal_document_amount'
  | 'status'
  | 'notes'
  | 'created_at'
  | 'reference_invoice_id'
  | 'return_reason'
  | 'currency_code'
  | 'exchange_rate'
> & {
  reference_invoice?: { id?: string; invoice_number?: string | null } | null;
  party: Pick<Party, 'id' | 'name'> | null;
  invoice_items: Array<
    Pick<InvoiceItem, 'id' | 'product_id' | 'description' | 'quantity' | 'unit_price' | 'total'> & {
      cost_price?: number | null;
      product?: {
        id?: string;
        name_ar?: string | null;
        sku?: string | null;
        part_number?: string | null;
        brand?: string | null;
      } | null;
    }
  >;
};

/*
interface SalesReturnsStats {
    returnCount: number;
    totalReturns: number;
    avgReturn: number;
    pendingCount: number;
}
*/

// Fetch all sales returns with optional filters
export const useSalesReturns = (filters?: {
  searchTerm?: string;
  status?: string | undefined;
  startDate?: string | undefined;
  endDate?: string | undefined;
}) => {
  const user = useAuthStore(s => s.user);
  const { branchId } = useBranchFilter();

  return useQuery({
    queryKey: ['sales-returns', user?.company_id, branchId, filters],
    queryFn: async () => {
      if (!user?.company_id) return [];
      const companyId = user.company_id;

      const { data, error } = await fetchAllQueryPages<SalesReturnQueryResult>(async (from, to) => {
        let query = supabase
          .from('invoices')
          .select(
            `
          id,
          invoice_number,
          issue_date,
          total_amount,
          total_document_amount,
          subtotal_document_amount,
          status,
          notes,
          currency_code,
          exchange_rate,
          party:party_id(id, name),
          invoice_items:invoice_items(
            id,
            product_id,
            description,
            quantity,
            unit_price,
            total,
            cost_price,
            product:products!fk_invoice_items_company_product(id, name_ar, sku, part_number, brand)
          ),
          reference_invoice_id,
          return_reason,
          created_at
        `
          )
          .eq('company_id', companyId)
          .in('type', ['sale_return', 'return_sale'])
          .not('status', 'in', '("void","cancelled")')
          .is('deleted_at', null);

        if (branchId) {
          query = query.eq('branch_id', branchId);
        }

        if (filters?.status) {
          query = query.eq('status', filters.status);
        }

        if (filters?.startDate) {
          query = query.gte('issue_date', filters.startDate);
        }

        if (filters?.endDate) {
          query = query.lte('issue_date', filters.endDate);
        }

        const ordered = query
          .order('issue_date', { ascending: false })
          .order('created_at', { ascending: false, nullsFirst: false });

        return await runOrderedRangeQuery<SalesReturnQueryResult>(ordered, from, to);
      });

      if (error) throw error;
      const typedData = (data as unknown as SalesReturnQueryResult[]) || [];

      // Decoupled reference invoice lookup to avoid PostgREST PGRST201 ambiguity
      // on dual self-referential FKs (fk_invoices_company_reference vs invoices_reference_invoice_id_fkey)
      const refIds = [
        ...new Set(
          typedData
            .map(r => r.reference_invoice_id)
            .filter((v): v is string => typeof v === 'string' && v.length > 0)
        ),
      ];
      let refMap: Record<string, string> = {};
      if (refIds.length > 0) {
        const { data: refRows } = await supabase
          .from('invoices')
          .select('id, invoice_number')
          .eq('company_id', companyId)
          .in('id', refIds);
        refMap = Object.fromEntries((refRows ?? []).map(r => [r.id, r.invoice_number ?? '']));
      }

      let returns = typedData.map(r => ({
        ...r,
        reference_invoice: r.reference_invoice_id
          ? { id: r.reference_invoice_id, invoice_number: refMap[r.reference_invoice_id] ?? null }
          : null,
      }));

      if (filters?.searchTerm) {
        const term = normalizeSearch(filters.searchTerm);
        if (term) {
          returns = returns.filter((r: SalesReturnQueryResult) => {
            const matchMain =
              normalizeSearch(r.invoice_number).includes(term) ||
              normalizeSearch(r.party?.name).includes(term) ||
              normalizeSearch(r.notes).includes(term) ||
              normalizeSearch(r.return_reason).includes(term) ||
              normalizeSearch(r.reference_invoice?.invoice_number).includes(term);
            const matchItems = (r.invoice_items ?? []).some(
              it =>
                normalizeSearch(it.product?.name_ar).includes(term) ||
                normalizeSearch(it.description).includes(term) ||
                normalizeSearch(it.product?.part_number).includes(term) ||
                normalizeSearch(it.product?.sku).includes(term)
            );
            return matchMain || matchItems;
          });
        }
      }

      return returns as SalesReturn[];
    },
    enabled: !!user?.company_id,
  });
};

// Fetch sales returns statistics
export const useSalesReturnsStats = () => {
  const { user } = useAuthStore();
  const { branchId } = useBranchFilter();

  return useQuery({
    queryKey: ['sales-returns-stats', user?.company_id, branchId],
    queryFn: async () => {
      if (!user?.company_id) {
        return { returnCount: 0, totalReturns: 0, avgReturn: 0, pendingCount: 0 };
      }

      const { data: returns, error } = await fetchAllQueryPages<{
        id: string;
        total_amount: number | null;
        status: string | null;
        currency_code: string | null;
        exchange_rate: number | null;
      }>(async (from, to) => {
        let query = supabase
          .from('invoices')
          .select('id, total_amount, status, currency_code, exchange_rate')
          .eq('company_id', user.company_id!)
          .in('type', ['sale_return', 'return_sale'])
          .neq('status', 'void')
          .neq('status', 'cancelled')
          .is('deleted_at', null);

        if (branchId) {
          query = query.eq('branch_id', branchId);
        }

        return await runOrderedRangeQuery(query.order('id', { ascending: true }), from, to, '');
      });

      if (error) throw error;
      const returnCount = returns.length;
      const totalReturns = returns.reduce(
        (sum: number, r: any) => sum + (Number(r.total_amount) || 0),
        0
      );
      const avgReturn = returnCount > 0 ? totalReturns / returnCount : 0;
      const pendingCount = returns.filter(
        (r: any) => r.status === 'draft' || r.status === 'pending'
      ).length;

      return {
        returnCount,
        totalReturns,
        avgReturn,
        pendingCount,
      };
    },
    enabled: !!user?.company_id,
  });
};

// Create a new sales return
export const useCreateSalesReturn = () => {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const { showToast } = useFeedbackStore();
  // مفتاح منع تكرار ثابت لكل نية مرتجع: يُجدَّد بعد كل نجاح فقط، فتشترك
  // إعادة المحاولة بعد انقطاع في المفتاح نفسه بدل إنشاء مرتجع ثانٍ.
  const returnIdemKeyRef = useRef<string>(createIdempotencyKey('sale_return'));

  return useMutation({
    mutationFn: async (data: {
      invoiceId: string;
      partyId?: string | null | undefined;
      paymentMethod?: string | undefined;
      items: any[];
      returnReason?: string | undefined;
      status?: string | undefined;
      notes?: string | undefined;
      issueDate?: string | undefined;
      currency?: string | undefined;
      exchangeRate?: number | undefined;
      idempotencyKey?: string | undefined;
    }) => {
      if (!user?.company_id || !user?.id) {
        throw new Error('جلسة العمل منتهية — يرجى تسجيل الدخول مجدداً');
      }

      const partyId =
        typeof data.partyId === 'string' && data.partyId.trim().length > 0
          ? data.partyId.trim()
          : null;
      const payloadItems = toReturnPayloadItems(data.items ?? []) as unknown as Json;
      const currency = data.currency ?? 'SAR';
      const exchangeRate = typeof data.exchangeRate === 'number' ? data.exchangeRate : 1;
      const issueDate = data.issueDate ?? formatLocalDate();

      const { data: result, error } = await supabase.rpc('process_sales_return', {
        p_invoice_id: data.invoiceId,
        p_party_id: partyId as unknown as string,
        p_payment_method: data.paymentMethod ?? 'cash',
        p_items: payloadItems,
        p_return_reason: data.returnReason ?? '',
        p_status: data.status ?? 'posted',
        p_notes: data.notes ?? '',
        p_issue_date: issueDate,
        p_currency_code: currency,
        p_exchange_rate: exchangeRate,
        p_company_id: user.company_id,
        p_user_id: user.id,
        p_idempotency_key: data.idempotencyKey || returnIdemKeyRef.current,
      });

      if (error) throw parseError(error);
      return result as { invoice_number?: string };
    },
    onSuccess: invoice => {
      invalidateByPreset(queryClient, 'saleReturn');
      if (isIdempotentReplay(invoice)) {
        showToast(REPLAY_NOTICE_MESSAGE, 'warning');
      } else {
        showToast(`تم إنشاء مرتجع المبيعات #${invoice.invoice_number} بنجاح`, 'success');
      }
      returnIdemKeyRef.current = createIdempotencyKey('sale_return');
    },
    onError: (error: unknown) => {
      showToast(parseError(error).message, 'error');
    },
  });
};

// Fetch sales invoices for return selection
export const useSalesInvoicesForReturn = (
  customerId?: string | null,
  options?: { enabled?: boolean }
) => {
  const { user } = useAuthStore();
  const { branchId } = useBranchFilter();
  const isEnabled = (options?.enabled ?? true) && !!user?.company_id;

  return useQuery({
    queryKey: ['sales-invoices-for-return', user?.company_id, branchId, customerId],
    queryFn: async () => {
      if (!user?.company_id) return [];

      let query = supabase
        .from('invoices')
        .select(
          `
          id,
          invoice_number,
          issue_date,
          total_amount,
          total_document_amount,
          subtotal_document_amount,
          currency_code,
          exchange_rate,
          payment_method,
          created_by,
          party:party_id(id, name),
          invoice_items(id, product_id, description, quantity, unit_price, total, cost_price, product:products!fk_invoice_items_company_product(id, name_ar, sku, part_number, brand))
        `
        )
        .eq('company_id', user.company_id)
        .eq('type', 'sale')
        .neq('status', 'void')
        .neq('status', 'cancelled')
        .is('deleted_at', null);

      if (branchId) {
        query = query.eq('branch_id', branchId);
      }

      if (customerId) {
        query = query.eq('party_id', customerId);
      }

      const { data, error } = await query
        .order('issue_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(150);

      if (error) throw error;
      const typedData = data as unknown as SalesReturnQueryResult[];

      return typedData || [];
    },
    enabled: isEnabled,
    staleTime: 1000 * 60 * 3,
  });
};
