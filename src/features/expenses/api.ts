import { supabase } from '../../lib/supabaseClient';
import type { Json } from '../../core/database.types';
import {
  fetchAllQueryPages,
  fetchAllRpcPages,
  runOrderedRangeQuery,
} from '../../core/utils/dataFetching';
import { parseError } from '../../core/utils/errorUtils';
import { parseNumberFlexible } from '../../core/utils/currencyUtils';
import { logger } from '../../core/utils/logger';
import type { ExpenseFormData } from './types';

// Typed interfaces for category create payload
interface CategoryInsert {
  company_id: string;
  name: string;
  branch_id?: string | null;
  category_group?: string;
  account_id?: string | null;
  default_amount?: number | null;
  default_currency?: string | null;
  description?: string | null;
  is_system?: boolean;
}

const hasNonEmptyString = (value?: string | null): value is string =>
  value !== undefined && value !== null && value !== '';

const fetchDirectExpensesFallback = async (
  companyId: string,
  branchId?: string | null,
  dateFrom?: string | null,
  dateTo?: string | null
): Promise<Array<Record<string, unknown>>> => {
  const { data: expData, error: expError } = await fetchAllQueryPages<Record<string, unknown>>(
    async (from, to) => {
      let fallbackQuery = supabase
        .from('expenses')
        .select(
          `
        id,
        category_id,
        voucher_number,
        description,
        amount,
        currency_code,
        exchange_rate,
        expense_date,
        status,
        payment_method,
        is_recurring,
        frequency,
        recurring_end_date,
        created_at,
        branch_id,
        party_id,
        is_chargeable_to_party,
        party_charge_direction,
        expense_categories!fk_expenses_company_category(name)
      `
        )
        .eq('company_id', companyId)
        .is('deleted_at', null)
        .neq('status', 'void')
        .order('expense_date', { ascending: false })
        .order('created_at', { ascending: false })
        .order('id', { ascending: true });

      if (hasNonEmptyString(branchId)) {
        fallbackQuery = fallbackQuery.eq('branch_id', branchId);
      }
      if (hasNonEmptyString(dateFrom)) {
        fallbackQuery = fallbackQuery.gte('expense_date', dateFrom);
      }
      if (hasNonEmptyString(dateTo)) {
        fallbackQuery = fallbackQuery.lte('expense_date', dateTo);
      }

      return await runOrderedRangeQuery<Record<string, unknown>>(fallbackQuery, from, to, '');
    }
  );

  if (expError !== null && expError !== undefined) throw parseError(expError);
  return expData;
};

export const expensesApi = {
  getExpenseCategories: async (companyId: string, branchId?: string | null) => {
    let query = supabase
      .from('expense_categories')
      .select(
        'id, company_id, name, description, color, account_id, branch_id, category_group, default_amount, default_currency, is_archived, is_system, created_at, updated_at, deleted_at'
      )
      .eq('company_id', companyId)
      .is('deleted_at', null)
      .eq('is_archived', false);

    if (hasNonEmptyString(branchId)) {
      query = query.or(`branch_id.is.null,branch_id.eq.${branchId}`);
    }

    const { data, error } = await query.order('name', { ascending: true }).limit(500);
    if (error !== null) throw parseError(error);
    return { data, error: null };
  },

  getExpensesRaw: async (
    companyId: string,
    branchId?: string | null,
    dateFrom?: string | null,
    dateTo?: string | null
  ): Promise<{ data: Array<Record<string, unknown>>; error: null }> => {
    // ⚡ استدعاء RPC الموحد والسريع لجلب كافة المصروفات التشغيلية والايجارات وسندات الصرف مع ترقيم الصفحات
    const { data: unifiedData, error: rpcError } = await fetchAllRpcPages(
      supabase,
      'get_unified_expenses',
      {
        p_company_id: companyId,
        ...(hasNonEmptyString(branchId) ? { p_branch_id: branchId } : {}),
        ...(hasNonEmptyString(dateFrom) ? { p_date_from: dateFrom } : {}),
        ...(hasNonEmptyString(dateTo) ? { p_date_to: dateTo } : {}),
      },
      ['expense_date', 'id']
    );

    if ((rpcError === null || rpcError === undefined) && Array.isArray(unifiedData)) {
      return { data: unifiedData, error: null };
    }

    if (rpcError !== null && rpcError !== undefined && import.meta.env.DEV) {
      logger.warn('ExpensesApi', 'get_unified_expenses error, attempting direct query:', rpcError);
    }

    const expData = await fetchDirectExpensesFallback(companyId, branchId, dateFrom, dateTo);
    return { data: expData, error: null };
  },

  // استخدام RPC الموحد v2 الذي يدعم الربط المباشر بالحسابات وتحسين الأداء ومنع التكرار
  createExpenseRPC: async (companyId: string, userId: string, data: ExpenseFormData) => {
    return await supabase.rpc('commit_expense_v2', {
      p_company_id: companyId,
      p_user_id: userId,
      p_data: {
        idempotency_key:
          (data as ExpenseFormData & { idempotency_key?: string }).idempotency_key ??
          crypto.randomUUID(),
        category_id: data.category_id || null,
        amount: parseNumberFlexible(data.amount),
        description: data.description.trim() || 'مصروف نثري',
        expense_date: data.expense_date,
        date: data.expense_date,
        payment_method: data.payment_method || 'cash',
        ...(hasNonEmptyString(data.voucher_number)
          ? { voucher_number: data.voucher_number.trim() }
          : {}),
        currency_code: data.currency_code || 'SAR',
        currency: data.currency_code || 'SAR',
        exchange_rate:
          data.exchange_rate !== undefined && data.exchange_rate > 0 ? data.exchange_rate : 1,
        confirm_large_sar: Boolean(data.confirm_large_sar),
        branch_id: hasNonEmptyString(data.branch_id) ? data.branch_id : null,
        ...(hasNonEmptyString(data.payment_account_id)
          ? { payment_account_id: data.payment_account_id }
          : {}),
        is_chargeable_to_party: Boolean(data.is_chargeable_to_party),
        party_id:
          Boolean(data.is_chargeable_to_party) && hasNonEmptyString(data.party_id)
            ? data.party_id
            : null,
        party_charge_direction:
          Boolean(data.is_chargeable_to_party)
            ? (data.party_charge_direction ?? 'debit_party')
            : null,
      } as unknown as Json,
    });
  },

  createExpenseCategory: async (categoryData: CategoryInsert) => {
    return await supabase
      .from('expense_categories')
      .insert({
        company_id: categoryData.company_id,
        name: categoryData.name,
        ...(categoryData.branch_id !== undefined ? { branch_id: categoryData.branch_id } : {}),
        ...(categoryData.category_group ? { category_group: categoryData.category_group } : {}),
        ...(categoryData.account_id ? { account_id: categoryData.account_id } : {}),
        ...(categoryData.default_amount !== undefined
          ? { default_amount: categoryData.default_amount }
          : {}),
        ...(categoryData.default_currency
          ? { default_currency: categoryData.default_currency }
          : {}),
        ...(categoryData.description ? { description: categoryData.description } : {}),
      })
      .select()
      .single();
  },

  deleteExpenseRecord: async (id: string) => {
    // Use the void_expense RPC: it voids the expense AND creates the reversal
    // journal entry atomically. There is deliberately NO soft-delete fallback —
    // voiding without reversing the journal would leave the ledger unbalanced.
    const { error: rpcError } = await supabase.rpc('void_expense', {
      p_expense_id: id,
    });

    if (rpcError) {
      throw parseError(rpcError);
    }
  },
};
