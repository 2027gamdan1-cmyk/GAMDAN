import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { expensesService } from './service';
import { useAuthStore } from '../auth/store';
import { useFeedbackStore } from '../feedback/store';
import type { ExpenseFormData } from './types';
import { useMemo, useRef } from 'react';
import { createIdempotencyKey } from '../../core/utils/idempotency';
import { REPLAY_NOTICE_MESSAGE } from '../../core/utils/idempotentReplay';
import { assertPermission } from '../../core/hooks/usePermission';
import { invalidateByPreset } from '../../lib/invalidation';
import { useNetworkStatus } from '../../lib/hooks/useNetworkStatus';
import { syncStore } from '../../core/lib/sync-store';
import { useBranchFilter } from '../branches/hooks/useBranchFilter';
import { buildQueryScopeMeta, keepPreviousDataIfSameScope } from '../../core/lib/queryHelpers';

export const useNextExpenseNumber = () => {
  const { user } = useAuthStore();
  return useQuery({
    queryKey: ['next_expense_number', user?.company_id],
    queryFn: () =>
      user?.company_id
        ? expensesService.getNextExpenseNumber(user.company_id)
        : Promise.resolve('---'),
    enabled: !!user?.company_id,
    staleTime: 0,
  });
};

export const useExpenseCategories = () => {
  const { user } = useAuthStore();
  const companyId = user?.company_id;
  const { branchId } = useBranchFilter();

  return useQuery({
    queryKey: ['expense_categories', companyId, branchId],
    meta: buildQueryScopeMeta(companyId, branchId),
    queryFn: () =>
      companyId ? expensesService.getExpenseCategories(companyId, branchId) : Promise.resolve([]),
    enabled: !!companyId,
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    placeholderData: keepPreviousDataIfSameScope(companyId, branchId),
    select: data => (Array.isArray(data) ? data : []),
  });
};

export interface CreateExpenseCategoryInput {
  name: string;
  categoryGroup?: 'rent' | 'payroll' | 'operating' | 'freight' | 'owner_draw';
  defaultAmount?: number | null;
  defaultCurrency?: string | null;
}

export const useExpenseCategoryMutation = () => {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const { showToast } = useFeedbackStore();
  const { branchId } = useBranchFilter();

  return useMutation({
    mutationFn: async (input: string | CreateExpenseCategoryInput) => {
      if (!user?.company_id) throw new Error('Authentication required');
      if (typeof input === 'string') {
        return expensesService.createCategory(user.company_id, input);
      }
      return expensesService.createCategory(user.company_id, input.name, {
        branchId,
        ...(input.categoryGroup !== undefined ? { categoryGroup: input.categoryGroup } : {}),
        ...(input.defaultAmount !== undefined ? { defaultAmount: input.defaultAmount } : {}),
        ...(input.defaultCurrency !== undefined ? { defaultCurrency: input.defaultCurrency } : {}),
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['expense_categories'] });
      showToast('تمت إضافة التصنيف بنجاح', 'success');
    },
  });
};

export const useExpensesData = (searchTerm = '') => {
  const { user } = useAuthStore();
  const companyId = user?.company_id;
  const { branchId } = useBranchFilter();

  const query = useQuery({
    queryKey: ['expenses', companyId, branchId],
    meta: buildQueryScopeMeta(companyId, branchId),
    queryFn: () =>
      Boolean(companyId) ? expensesService.getExpensesList(companyId ?? '', branchId) : Promise.resolve([]),
    enabled: Boolean(companyId),
    staleTime: 60 * 1000,
    gcTime: 10 * 60 * 1000,
    placeholderData: keepPreviousDataIfSameScope(companyId, branchId),
  });

  const filteredExpenses = useMemo(() => {
    if (!query.data) return [];
    if (!searchTerm.trim()) return query.data;
    const term = searchTerm.toLowerCase().trim();
    return query.data.filter(e => {
      const haystack = [
        e.description ?? '',
        e.voucher_number ?? '',
        e.category_name ?? '',
        String(e.amount),
        e.currency_code,
        e.payment_method,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [query.data, searchTerm]);

  const serverStatsQuery = useQuery({
    queryKey: ['expenses_stats', companyId, branchId],
    meta: buildQueryScopeMeta(companyId, branchId),
    queryFn: () =>
      Boolean(companyId)
        ? expensesService.getStatsFromServer(companyId ?? '', branchId)
        : Promise.resolve(expensesService.calculateStats([])),
    enabled: Boolean(companyId),
    staleTime: 60 * 1000,
    gcTime: 10 * 60 * 1000,
    placeholderData: keepPreviousDataIfSameScope(companyId, branchId),
  });

  const stats = useMemo(() => {
    if (!searchTerm.trim() && serverStatsQuery.data) {
      return serverStatsQuery.data;
    }
    return expensesService.calculateStats(filteredExpenses);
  }, [searchTerm, serverStatsQuery.data, filteredExpenses]);

  return { ...query, expenses: filteredExpenses, stats };
};

export const useExpenseActions = () => {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const { showToast } = useFeedbackStore();
  const { isOnline } = useNetworkStatus();
  const { branchId } = useBranchFilter();
  // مفتاح منع تكرار ثابت لكل نية إرسال: يُولَّد مرة ويُجدَّد بعد كل نجاح،
  // فتشترك النقرة المزدوجة وإعادة المحاولة وطابور الأوفلاين في المفتاح نفسه
  // (قاعدة core/utils/idempotency).
  const expenseIdemKeyRef = useRef<string>(createIdempotencyKey('expense'));

  const create = useMutation({
    mutationFn: async (data: ExpenseFormData) => {
      if (user?.company_id === undefined || user.company_id === '' || user.id === '') {
        throw new Error('جلسة العمل منتهية');
      }
      await assertPermission('expenses:create', 'تسجيل مصروفات');
      const finalData = {
        ...data,
        branch_id: data.branch_id ?? branchId,
        idempotency_key:
          (data as ExpenseFormData & { idempotency_key?: string }).idempotency_key ??
          expenseIdemKeyRef.current,
      };
      return expensesService.processNewExpense(finalData, user.company_id, user.id);
    },
    onSuccess: (result) => {
      invalidateByPreset(queryClient, 'expense');
      if (result?.replay) {
        showToast(REPLAY_NOTICE_MESSAGE, 'warning');
      } else {
        showToast('تم تسجيل المصروف وترحيله بنجاح', 'success');
      }
      expenseIdemKeyRef.current = createIdempotencyKey('expense');
    },
    onError: (error: Error, variables) => {
      if (!isOnline || error.message.includes('Failed to fetch')) {
        void syncStore.enqueue({
          mutationKey: ['expenses', 'create'],
          variables: {
            ...variables,
            branch_id: variables.branch_id ?? branchId,
            idempotency_key:
              (variables as ExpenseFormData & { idempotency_key?: string }).idempotency_key ??
              expenseIdemKeyRef.current,
            company_id: user?.company_id,
            user_id: user?.id,
          },
        });
        showToast('تم حفظ المصروف محلياً (وضع عدم الاتصال). سيتم المزامنة تلقائياً.', 'info');
        return;
      }
      showToast(error.message, 'error', { error });
    },
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      await assertPermission('expenses:delete', 'حذف / إلغاء مصروف');
      return expensesService.deleteExpense(id);
    },
    onSuccess: () => {
      invalidateByPreset(queryClient, 'expense');
      showToast('تم إلغاء المصروف وإنشاء القيد العكسي بنجاح', 'success');
    },
    onError: (error: Error) => {
      showToast(error.message, 'error');
    },
  });

  return {
    createExpense: create.mutate,
    isCreating: create.isPending,
    error: create.error,
    deleteExpense: remove.mutate,
    isDeleting: remove.isPending,
  };
};
