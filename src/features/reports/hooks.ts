import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { reportsService } from './service';
import { useAuthStore } from '../auth/store';
import { useFeedbackStore } from '../feedback/store';
import { formatLocalDate } from '../../core/utils/dateUtils';
import { parseError } from '../../core/utils/errorUtils';
import { useBranchFilter } from '../branches/hooks/useBranchFilter';

export const useTrialBalance = (
  fromDate?: string,
  toDate?: string,
  options: { enabled?: boolean } = {}
) => {
  const { user } = useAuthStore();
  const { branchId } = useBranchFilter();
  const today = formatLocalDate();
  return useQuery({
    queryKey: ['trial_balance', user?.company_id, branchId, fromDate, toDate],
    queryFn: () =>
      user?.company_id
        ? // يمر عبر طبقة الخدمة (reportsService) بدلاً من استدعاء supabase مباشرة
          reportsService.getTrialBalance(
            user.company_id,
            fromDate || '2000-01-01',
            toDate || today,
            branchId
          )
        : Promise.resolve([]),
    enabled: options.enabled !== false && !!user?.company_id,
    staleTime: 30 * 1000, // 30 sec
  });
};

export const useProfitAndLoss = (
  fromDate?: string,
  toDate?: string,
  options: { enabled?: boolean } = {}
) => {
  const { user } = useAuthStore();
  const { branchId } = useBranchFilter();
  const today = formatLocalDate();
  return useQuery({
    queryKey: ['profit_loss', user?.company_id, branchId, fromDate, toDate],
    queryFn: () =>
      user?.company_id
        ? // ⚡ Server-side P&L عبر طبقة الخدمة — لا فلترة أكواد حسابات في الواجهة
          reportsService.getProfitAndLoss(
            user.company_id,
            fromDate || '2000-01-01',
            toDate || today,
            branchId
          )
        : Promise.resolve(null),
    enabled: options.enabled !== false && !!user?.company_id,
    staleTime: 30 * 1000, // 30 sec
  });
};

export const useDebtReport = (options: { enabled?: boolean } = {}): ReturnType<typeof useQuery<Awaited<ReturnType<typeof reportsService.getDebtReport>>>> => {
  const { user } = useAuthStore();
  const { branchId } = useBranchFilter();
  return useQuery({
    queryKey: ['debt_report', user?.company_id, branchId],
    queryFn: () =>
      user?.company_id
        ? reportsService.getDebtReport(user.company_id, branchId)
        : Promise.reject(new Error('Authentication required')),
    enabled: options.enabled !== false && !!user?.company_id,
    staleTime: 30 * 1000, // 30 sec
  });
};

export const useBalanceSheet = (options: { enabled?: boolean } = {}): ReturnType<typeof useQuery<Awaited<ReturnType<typeof reportsService.getBalanceSheet>> | null>> => {
  const { user } = useAuthStore();
  const { branchId } = useBranchFilter();
  return useQuery({
    queryKey: ['balance_sheet', user?.company_id, branchId],
    queryFn: () =>
      user?.company_id
        ? reportsService.getBalanceSheet(user.company_id, branchId)
        : Promise.resolve(null),
    enabled: options.enabled !== false && !!user?.company_id,
    staleTime: 30 * 1000, // 30 sec
  });
};

export const useCurrencyDiffs = (options: { enabled?: boolean } = {}) => {
  const { user } = useAuthStore();
  const { branchId } = useBranchFilter();
  return useQuery({
    queryKey: ['currency_diffs', user?.company_id, branchId],
    queryFn: () =>
      user?.company_id
        ? reportsService.getCurrencyDiffs(user.company_id, branchId)
        : Promise.resolve([]),
    enabled: options.enabled !== false && !!user?.company_id,
    staleTime: 30 * 1000, // 30 sec
  });
};

export const useRevalueForeignCurrency = () => {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const { showToast } = useFeedbackStore();

  return useMutation({
    mutationFn: async (params: {
      accountId: string;
      closingRate: number;
      operator: 'multiply' | 'divide';
      periodDate: string;
    }) => {
      if (user?.company_id === undefined || user.company_id === '') {
        throw new Error('جلسة العمل غير صالحة');
      }
      return reportsService.revalueForeignCurrency({
        companyId: user.company_id,
        accountId: params.accountId,
        closingRate: params.closingRate,
        operator: params.operator,
        periodDate: params.periodDate,
        createdBy: user.id,
      });
    },
    onSuccess: res => {
      void queryClient.invalidateQueries({ queryKey: ['currency_diffs'] });
      void queryClient.invalidateQueries({ queryKey: ['trial_balance'] });
      void queryClient.invalidateQueries({ queryKey: ['profit_loss'] });
      void queryClient.invalidateQueries({ queryKey: ['balance_sheet'] });
      void queryClient.invalidateQueries({ queryKey: ['cash_flow'] });
      void queryClient.invalidateQueries({ queryKey: ['journals'] });
      void queryClient.invalidateQueries({ queryKey: ['accounts'] });
      void queryClient.invalidateQueries({ queryKey: ['cashboxes'] });
      void queryClient.invalidateQueries({ queryKey: ['financials'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard_summary'] });
      if (res.journal_entry_id !== undefined && res.journal_entry_id !== '') {
        showToast('تم ترحيل قيد إعادة تقييم فروق العملة (4400 / 5800) بنجاح', 'success');
      } else {
        showToast(res.message ?? 'لا توجد فروق تقييم تتطلب قيداً محاسبياً', 'info');
      }
    },
    onError: error => {
      showToast(parseError(error).message, 'error');
    },
  });
};

export const useCashFlow = (options: { enabled?: boolean } = {}) => {
  const { user } = useAuthStore();
  const { branchId } = useBranchFilter();
  return useQuery({
    queryKey: ['cash_flow', user?.company_id, branchId],
    queryFn: () =>
      user?.company_id
        ? reportsService.getCashFlow(user.company_id, branchId)
        : Promise.resolve(null),
    enabled: options.enabled !== false && !!user?.company_id,
    // بيانات سيولة مالية حساسة — دقيقة واحدة فقط بدل 5 (تُحدَّث لحظيًا عبر Realtime أيضًا)
    staleTime: 60 * 1000, // 1 min
  });
};
