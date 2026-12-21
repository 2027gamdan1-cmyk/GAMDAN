import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { playBondFx } from '@/ui/base/outcomeFx';
import { isIdempotentReplay, REPLAY_NOTICE_MESSAGE } from '@/core/utils/idempotentReplay';
import { bondsService } from './service';
import { useAuthStore } from '../auth/store';
import { useFeedbackStore } from '../feedback/store';
import type { Bond, BondType, BondFormData } from './types';
import { assertPermission } from '../../core/hooks/usePermission';
import { useBranchFilter } from '../branches/hooks/useBranchFilter';
import { invalidateFinancialQueries } from '../../core/utils/querySyncUtils';
import { invalidateByPreset } from '../../lib/invalidation';
import { parseError } from '../../core/utils/errorUtils';
import { syncStore } from '../../core/lib/sync-store';
import { buildQueryScopeMeta, keepPreviousDataIfSameScope } from '../../core/lib/queryHelpers';

const BONDS_PAGE_SIZE = 200;

export const useBonds = (type?: BondType, options?: { enabled?: boolean }) => {
  const { user } = useAuthStore();
  const { branchId } = useBranchFilter();
  const isEnabled = options?.enabled ?? true;

  const query = useInfiniteQuery({
    queryKey: ['bonds', user?.company_id, branchId, type],
    initialPageParam: 0,
    queryFn: ({ pageParam = 0 }) =>
      user?.company_id
        ? bondsService.fetchBondsPage(
            user.company_id,
            branchId,
            type,
            BONDS_PAGE_SIZE,
            pageParam * BONDS_PAGE_SIZE
          )
        : Promise.resolve({ items: [] as Bond[], totalCount: 0 }),
    getNextPageParam: (lastPage, allPages) => {
      const loaded = allPages.reduce((sum, p) => sum + p.items.length, 0);
      if (loaded < lastPage.totalCount && lastPage.items.length > 0) {
        return allPages.length;
      }
      return undefined;
    },
    enabled: Boolean(user?.company_id) && isEnabled,
    staleTime: 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });

  const flatData = query.data?.pages.flatMap(p => p.items) ?? [];
  const totalCount = query.data?.pages[0]?.totalCount ?? flatData.length;

  return {
    ...query,
    data: flatData,
    totalCount,
  };
};

export const useBondsAnalytics = (period?: 'today' | 'week' | 'month' | 'quarter' | 'year') => {
  const { user } = useAuthStore();
  const { branchId } = useBranchFilter();
  return useQuery({
    queryKey: ['bonds_analytics', user?.company_id, branchId, period],
    meta: buildQueryScopeMeta(user?.company_id, branchId),
    queryFn: () =>
      user?.company_id
        ? bondsService.getBondsStats(user.company_id, branchId, period)
        : Promise.resolve(null),
    enabled: Boolean(user?.company_id),
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    placeholderData: keepPreviousDataIfSameScope(user?.company_id, branchId),
  });
};

const bondSubmissionKeys = new WeakMap<object, string>();

function resolveStableBondKey(
  data: BondFormData & { idempotency_key?: string; idempotencyKey?: string }
): string {
  if (typeof data.idempotency_key === 'string' && data.idempotency_key.trim() !== '') {
    return data.idempotency_key.trim();
  }
  if (typeof data.idempotencyKey === 'string' && data.idempotencyKey.trim() !== '') {
    return data.idempotencyKey.trim();
  }
  const existing = bondSubmissionKeys.get(data);
  if (existing !== undefined) return existing;
  const created = crypto.randomUUID();
  bondSubmissionKeys.set(data, created);
  return created;
}

export const useBondMutation = () => {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const { showToast } = useFeedbackStore();
  const { branchId } = useBranchFilter();

  return useMutation({
    mutationFn: async (data: BondFormData) => {
      if (!user?.company_id || !user?.id) throw new Error('جلسة العمل منتهية');

      // فحص الصلاحية لإصدار السندات
      await assertPermission('accounting:create', 'إصدار سندات مالية');

      const stableKey = resolveStableBondKey(
        data as BondFormData & { idempotency_key?: string; idempotencyKey?: string }
      );

      return bondsService.createBond(user.company_id, user.id, {
        ...data,
        idempotency_key: stableKey,
        ...(typeof branchId === 'string' && branchId.length > 0 ? { branchId } : {}),
      });
    },
    onSuccess: (result, variables) => {
      void invalidateFinancialQueries(queryClient, user?.company_id, { bonds: true });
      invalidateByPreset(queryClient, 'bond');
      if (isIdempotentReplay(result)) {
        showToast(REPLAY_NOTICE_MESSAGE, 'warning');
        return;
      }
      const typeName =
        variables.type === 'receipt' ? 'قبض' : variables.type === 'transfer' ? 'تحويل' : 'صرف';
      showToast(`تم إصدار سند ال${typeName} وترحيله آلياً`, 'success');
      playBondFx(variables.type);
    },
    onError: (error: unknown, variables) => {
      const errObj = error as { code?: string; message?: string } | null | undefined;
      const errMsg = typeof errObj?.message === 'string' ? errObj.message : '';
      const isOffline =
        !navigator.onLine ||
        errObj?.code === 'NETWORK_ERROR' ||
        /Failed to fetch|Load failed|NetworkError|تعذر الاتصال بالخادم/i.test(errMsg);
      if (isOffline && user?.company_id !== undefined && user.company_id !== '' && user.id !== '') {
        const stableKey = resolveStableBondKey(
          variables as BondFormData & { idempotency_key?: string; idempotencyKey?: string }
        );
        void syncStore.enqueue({
          mutationKey: ['bonds', 'create'],
          variables: {
            ...variables,
            idempotency_key: stableKey,
            idempotencyKey: stableKey,
            ...(typeof branchId === 'string' && branchId.length > 0 ? { branchId } : {}),
            company_id: user.company_id,
            user_id: user.id,
          },
          metadata: { idempotencyKey: stableKey },
        });
        showToast('تم حفظ السند محلياً (وضع عدم الاتصال). ستتم المزامنة تلقائياً فور عودة الإنترنت.', 'info');
        return;
      }
      const appErr = parseError(error);
      showToast(appErr.message, 'error');
    },
  });
};

export const useDeleteBond = () => {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const { showToast } = useFeedbackStore();

  return useMutation({
    mutationFn: async (id: string) => {
      if (!user) throw new Error('يرجى تسجيل الدخول');

      await assertPermission('accounting:delete', 'حذف سند مالي');

      return bondsService.deleteBond(id);
    },
    onSuccess: () => {
      invalidateFinancialQueries(queryClient, user?.company_id, { bonds: true });
      invalidateByPreset(queryClient, 'bond');
      showToast('تم إلغاء السند وعكس القيود بنجاح', 'success');
    },
    onError: (error: unknown) => {
      const appErr = parseError(error);
      showToast(appErr.message || 'حدث خطأ غير متوقع', 'error');
    },
  });
};

export const useUnpaidPartyInvoices = (partyId?: string, partyType?: 'customer' | 'supplier') => {
  const { user } = useAuthStore();
  const { branchId } = useBranchFilter();

  return useQuery({
    queryKey: ['unpaid_invoices', user?.company_id, branchId, partyId, partyType],
    queryFn: () =>
      user?.company_id && partyId && partyType
        ? bondsService.getUnpaidPartyInvoices(user.company_id, partyId, partyType, branchId)
        : Promise.resolve([]),
    enabled: !!user?.company_id && !!partyId && !!partyType,
  });
};
