import { expensesApi } from './api';
import type { Expense, ExpenseFormData, ExpenseCategorySummary, ExpenseStats } from './types';
import { isIdempotentReplay } from '@/core/utils/idempotentReplay';
import { messagingService } from '../notifications/messagingService';
import { toBaseCurrency } from '../../core/utils/currencyUtils';
import { parseError } from '../../core/utils/errorUtils';
import { formatLocalDate } from '../../core/utils/dateUtils';
import { logger } from '../../core/utils/logger';
import { supabase } from '../../lib/supabaseClient';

/** Converts an expense amount to base currency without throwing on bad rates. */
export const safeToBase = (expense: Expense): number => {
  try {
    return toBaseCurrency({
      amount: expense.amount,
      currency_code: expense.currency_code,
      exchange_rate: expense.exchange_rate,
    });
  } catch (err) {
    logger.warn('ExpenseService', 'Invalid exchange rate — expense amount treated as 0', {
      id: expense.id,
      currency_code: expense.currency_code,
      exchange_rate: expense.exchange_rate,
      error: err,
    });
    return 0;
  }
};

export const expensesService = {
  getExpensesList: async (
    companyId: string,
    branchId?: string | null,
    dateFrom?: string | null,
    dateTo?: string | null
  ): Promise<Expense[]> => {
    const { data, error } = await expensesApi.getExpensesRaw(companyId, branchId, dateFrom, dateTo);
    if (error) throw error;

    return (data || []).map(exp => ({
      ...exp,
      amount: Number(exp.amount ?? 0),
      exchange_rate: Number(exp.exchange_rate ?? 1),
      category_name:
        (exp.category_name as string) ||
        ((exp.expense_categories as Record<string, unknown> | null)?.name as string) ||
        'غير مصنف',
    })) as Expense[];
  },

  getExpenseCategories: async (companyId: string, branchId?: string | null) => {
    const { data, error } = await expensesApi.getExpenseCategories(companyId, branchId);
    if (error) throw error;
    return data || [];
  },

  /**
   * جلب رقم المصروف التالي من التسلسل الخادمي (get_next_sequence).
   * يمر عبر طبقة الخدمة بدلاً من استدعاء supabase مباشرة في الـ hooks.
   */
  getNextExpenseNumber: async (companyId: string): Promise<string> => {
    const { data, error } = await supabase.rpc('get_next_sequence', {
      p_company_id: companyId,
      p_sequence_name: 'expense',
    });
    if (error) {
      logger.warn('ExpenseService', 'Failed to fetch sequence:', error);
      return '';
    }
    return data;
  },

  createCategory: async (
    companyId: string,
    name: string,
    options?: {
      branchId?: string | null;
      categoryGroup?: 'rent' | 'payroll' | 'operating' | 'freight' | 'owner_draw';
      defaultAmount?: number | null;
      defaultCurrency?: string | null;
    }
  ) => {
    let accountId: string | null = null;
    if (options?.categoryGroup === 'rent') {
      // ربط أي مؤجر إيجار جديد تلقائياً بحساب مصروف الإيجارات (3211020003) لضمان دخوله في قائمة الدخل
      const { data: rentAcc } = await supabase
        .from('accounts')
        .select('id')
        .eq('company_id', companyId)
        .in('code', ['3211020003', '3211020011'])
        .eq('type', 'expense')
        .is('deleted_at', null)
        .order('code', { ascending: true })
        .limit(1)
        .maybeSingle();
      accountId = rentAcc?.id ?? null;
    }

    const { data, error } = await expensesApi.createExpenseCategory({
      company_id: companyId,
      name: name.trim(),
      branch_id: options?.categoryGroup === 'rent' ? (options.branchId ?? null) : null,
      category_group: options?.categoryGroup ?? 'operating',
      account_id: accountId,
      default_amount: options?.defaultAmount ?? null,
      default_currency: options?.defaultCurrency ?? null,
      is_system: false,
    });
    if (error) throw error;
    return data;
  },

  processNewExpense: async (formData: ExpenseFormData, companyId: string, userId: string) => {
    // استدعاء RPC الموحد الذي يقوم بإنشاء السجل والقيد المحاسبي معاً
    const { data: rpcData, error } = await expensesApi.createExpenseRPC(
      companyId,
      userId,
      formData
    );
    if (error) {
      // Log full error for dev debugging
      if (import.meta.env.DEV) {
        logger.error('ExpenseService', 'commit_expense_v2 error:', {
          code: error.code,
          message: error.message,
          details: error.details,
          hint: error.hint,
          sentPayload: { companyId, formData },
        });
      }
      throw parseError(error);
    }
    // Sanity-check: RPC returned falsy or error-shaped result
    if (!rpcData) {
      if (import.meta.env.DEV) {
        logger.warn('ExpenseService', 'commit_expense_v2 returned empty result');
      }
      // لا نُرسل إشعار نجاح إذا لم يُؤكِّد الخادم الإنشاء
      return { replay: false };
    }

    // إعادة إرسال ناجحة: الخادم أعاد المصروف الأصلي — لا إشعار مكرر
    if (isIdempotentReplay(rpcData)) {
      return { replay: true };
    }

    // 🔔 Fire-and-forget notification — فقط عند التأكد من نجاح الخادم
    messagingService.notify(companyId, 'expense', {
      voucherNumber: formData.voucher_number || '',
      category:
        ((formData as unknown as Record<string, unknown>).categoryName as string) || 'غير مصنف',
      amount: formData.amount || 0,
      currency: formData.currency_code || 'SAR',
      description: formData.description || '',
      date: formatLocalDate(),
    });

    return { replay: false };
  },

  deleteExpense: async (id: string): Promise<void> => {
    await expensesApi.deleteExpenseRecord(id);
  },

  // ⚡ Server-side stats via RPC — no frontend aggregation
  getStatsFromServer: async (
    companyId: string,
    branchId?: string | null,
    dateFrom?: string | null,
    dateTo?: string | null
  ): Promise<ExpenseStats> => {
    const { data, error } = await supabase.rpc('get_unified_expense_stats', {
      p_company_id: companyId,
      ...(branchId ? { p_branch_id: branchId } : {}),
      ...(dateFrom ? { p_date_from: dateFrom } : {}),
      ...(dateTo ? { p_date_to: dateTo } : {}),
    });
    if (error) throw error;
    const result = data as {
      totalExpenses?: number;
      paidExpenses?: number;
      pendingExpenses?: number;
      ownerDrawings?: number;
      categoriesCount?: number;
      totalExpensesYER?: number;
      totalExpensesSAR?: number;
    } | null;
    return {
      totalExpenses: result?.totalExpenses || 0,
      paidExpenses: result?.paidExpenses || 0,
      pendingExpenses: result?.pendingExpenses || 0,
      ownerDrawings: result?.ownerDrawings || 0,
      categoriesCount: result?.categoriesCount || 0,
      totalExpensesYER: result?.totalExpensesYER || 0,
      totalExpensesSAR: result?.totalExpensesSAR || 0,
    };
  },

  // Legacy: Used when expenses list is already loaded in memory
  calculateStats: (expenses: Expense[]): ExpenseStats => {
    // Exclude voided expenses from all stats — they are accounting reversals and
    // should not inflate totals, paid amounts, or category counts.
    const active = expenses.filter(e => e.status !== 'void');
    const operating = active.filter(e => e.category_group !== 'owner_draw');
    const drawings = active.filter(e => e.category_group === 'owner_draw');

    const totalExpenses = operating.reduce((sum, e) => sum + safeToBase(e), 0);
    const paidExpenses = operating
      .filter(e => e.status === 'paid' || e.status === 'posted')
      .reduce((sum, e) => sum + safeToBase(e), 0);
    const pendingExpenses = operating
      .filter(e => e.status === 'draft')
      .reduce((sum, e) => sum + safeToBase(e), 0);
    const ownerDrawings = drawings.reduce((sum, e) => sum + safeToBase(e), 0);
    const categoriesCount = new Set(operating.map(e => e.category_id)).size;

    const totalExpensesYER = operating
      .filter(e => (e.currency_code || '').toUpperCase() === 'YER')
      .reduce((sum, e) => sum + (e.amount || 0), 0);

    const totalExpensesSAR = operating
      .filter(e => (e.currency_code || '').toUpperCase() === 'SAR')
      .reduce((sum, e) => sum + (e.amount || 0), 0);

    return {
      totalExpenses,
      paidExpenses,
      pendingExpenses,
      ownerDrawings,
      categoriesCount,
      totalExpensesYER,
      totalExpensesSAR,
    };
  },

  getCategoryBreakdown: (expenses: Expense[]): ExpenseCategorySummary[] => {
    const map: Record<string, number> = {};
    const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];

    expenses
      .filter(exp => exp.status !== 'void')
      .forEach(exp => {
        const cat = exp.category_name || 'أخرى';
        const baseAmount = safeToBase(exp);
        map[cat] = (map[cat] || 0) + baseAmount;
      });

    return Object.entries(map).map(([name, value], index) => ({
      name,
      value,
      color: COLORS[index % COLORS.length],
    }));
  },
};
