import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { isIdempotentReplay, REPLAY_NOTICE_MESSAGE } from '@/core/utils/idempotentReplay';
import { purchasesService, type PurchaseStatsFilters } from './service';
import { useAuthStore } from '../auth/store';
import { useFeedbackStore } from '../feedback/store';
import type { CreatePurchaseDTO, CreatePaymentDTO, PurchaseStats } from './types';
import { purchasesApi } from './api';
import { usePartySearch } from '../parties/hooks';
import { invalidateByPreset } from '../../lib/invalidation';
import { useNetworkStatus } from '../../lib/hooks/useNetworkStatus';
import { syncStore } from '../../core/lib/sync-store';
import { useBranchFilter } from '../branches/hooks/useBranchFilter';
import { useAnalyticsFilterStore } from '../../core/store/analyticsFilterStore';
import { buildQueryScopeMeta, keepPreviousDataIfSameScope } from '../../core/lib/queryHelpers';

type PurchaseList = Awaited<ReturnType<typeof purchasesService.getPurchases>>;
type PurchaseAnalytics = Awaited<ReturnType<typeof purchasesService.getAnalytics>>;

const getErrorMessage = (error: unknown, fallback: string): string => {
  if (error instanceof Error && error.message.trim() !== '') return error.message;
  return fallback;
};

export interface UsePurchasesOptions {
  searchTerm?: string | undefined;
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
  status?: string | undefined;
  paymentMethod?: string | undefined;
  type?: string | undefined;
  page?: number | undefined;
  limit?: number | undefined;
  enabled?: boolean | undefined;
}

const hasNonEmptyStr = (v?: string | null): boolean => v !== undefined && v !== null && v.trim() !== '';

const hasPurchaseSearchFilters = (options?: UsePurchasesOptions): boolean =>
  hasNonEmptyStr(options?.searchTerm) ||
  hasNonEmptyStr(options?.dateFrom) ||
  hasNonEmptyStr(options?.dateTo) ||
  hasNonEmptyStr(options?.status) ||
  hasNonEmptyStr(options?.paymentMethod);

const resolvePurchaseBranchId = (
  canSwitchBranches: boolean,
  customBranchId: string | null | undefined,
  globalBranchId: string | null,
  contextBranchId: string | null | undefined
): string | null | undefined => {
  if (!canSwitchBranches) return contextBranchId;
  if (customBranchId !== undefined) return customBranchId;
  return globalBranchId ?? contextBranchId;
};

// Fix: Enhanced usePurchases hook to support server-side historical search across items/products/dates
export const usePurchases = (options?: UsePurchasesOptions): UseQueryResult<PurchaseList> => {
  const { user } = useAuthStore();
  const companyId = user?.company_id;
  const { branchId } = useBranchFilter();
  const hasCompany = companyId !== undefined && companyId !== '';
  const isSearchMode = hasPurchaseSearchFilters(options);

  return useQuery<PurchaseList>({
    queryKey: ['purchases', companyId, branchId, options],
    meta: buildQueryScopeMeta(companyId, branchId),
    queryFn: async (): Promise<PurchaseList> => {
      if (!hasCompany) return [];
      const effectiveLimit = options?.limit ?? 100;
      if (isSearchMode) {
        return (await purchasesService.searchPurchases(companyId, {
          query: options?.searchTerm,
          dateFrom: options?.dateFrom,
          dateTo: options?.dateTo,
          status: options?.status,
          paymentMethod: options?.paymentMethod,
          type: options?.type,
          branchId,
          page: options?.page ?? 0,
          limit: effectiveLimit,
        })) as unknown as PurchaseList;
      }
      return purchasesService.getPurchases(companyId, branchId, effectiveLimit);
    },
    enabled: hasCompany && (options?.enabled ?? true),
    staleTime: isSearchMode ? 60 * 1000 : 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    placeholderData: keepPreviousDataIfSameScope(companyId, branchId),
  });
};

// Fix: Added missing usePurchaseStats hook for dashboard summary
export const usePurchaseStats = (
  customFilters?: PurchaseStatsFilters
): UseQueryResult<PurchaseStats | null> => {
  const { user } = useAuthStore();
  const companyId = user?.company_id;
  const { branchId: contextBranchId, canSwitchBranches } = useBranchFilter();

  const globalFilters = useAnalyticsFilterStore();
  const effectiveBranchId = resolvePurchaseBranchId(
    canSwitchBranches,
    customFilters?.branchId,
    globalFilters.branchId,
    contextBranchId
  );

  const filters: PurchaseStatsFilters = {
    branchId: effectiveBranchId,
    startDate: customFilters !== undefined ? (customFilters.startDate ?? null) : globalFilters.startDate,
    endDate: customFilters !== undefined ? (customFilters.endDate ?? null) : globalFilters.endDate,
    currency: customFilters?.currency ?? globalFilters.currency,
    paymentType: customFilters?.paymentType ?? globalFilters.paymentType,
  };

  const hasCompany = companyId !== undefined && companyId !== '';
  return useQuery({
    queryKey: ['purchase_stats', companyId, filters],
    meta: buildQueryScopeMeta(companyId, effectiveBranchId),
    queryFn: (): Promise<PurchaseStats | null> => {
      if (!hasCompany) return Promise.resolve(null);
      return purchasesService.getStats(companyId, filters);
    },
    enabled: hasCompany,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousDataIfSameScope(companyId, effectiveBranchId),
  });
};

// Fix: Added missing usePurchaseDetails hook for viewing a single invoice
export const usePurchaseDetails = (
  purchaseId: string | null
): UseQueryResult<Awaited<ReturnType<typeof purchasesApi.getPurchaseDetails>>['data'] | null> => {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const companyId = user?.company_id;

  return useQuery({
    queryKey: ['purchase_details', purchaseId],
    queryFn: async (): Promise<
      Awaited<ReturnType<typeof purchasesApi.getPurchaseDetails>>['data'] | null
    > => {
      if (purchaseId === null || purchaseId === '') return null;
      const { data, error } = await purchasesApi.getPurchaseDetails(purchaseId, companyId);
      if (error) throw error;
      return data; // Cast to unknown to bypass strict Supabase join types without losing safety
    },
    enabled: purchaseId !== null && purchaseId !== '',
    staleTime: 1000 * 60 * 5,
    placeholderData: previousData => {
      if (previousData) return previousData;
      if (purchaseId === null || purchaseId === '') return undefined;

      type PurchaseDetailsData = Awaited<ReturnType<typeof purchasesApi.getPurchaseDetails>>['data'];
      const allQueries = queryClient.getQueriesData<Array<Record<string, unknown>>>({
        queryKey: ['purchases'],
      });
      for (const [, list] of allQueries) {
        if (Array.isArray(list)) {
          const found = list.find(inv => inv.id === purchaseId);
          if (found !== undefined) {
            return {
              ...found,
              party: found.party ?? undefined,
              invoice_items: Array.isArray(found.invoice_items) ? found.invoice_items : [],
            } as unknown as PurchaseDetailsData;
          }
        }
      }
      return undefined;
    },
  });
};

const purchaseSubmissionKeys = new WeakMap<object, string>();
const supplierPaymentKeys = new WeakMap<object, string>();

function resolveStablePurchaseKey(
  data: CreatePurchaseDTO & { idempotencyKey?: string; idempotency_key?: string },
  companyId?: string
): string {
  if (typeof data.idempotencyKey === 'string' && data.idempotencyKey.trim() !== '') {
    return data.idempotencyKey.trim();
  }
  if (typeof data.idempotency_key === 'string' && data.idempotency_key.trim() !== '') {
    return data.idempotency_key.trim();
  }
  const existing = purchaseSubmissionKeys.get(data);
  if (existing !== undefined) return existing;
  const created = `purchase:${companyId ?? ''}:${data.supplierId ?? 'none'}:${data.invoiceNumber || 'auto'}:${crypto.randomUUID()}`;
  purchaseSubmissionKeys.set(data, created);
  return created;
}

function resolveStableSupplierPaymentKey(
  data: CreatePaymentDTO & { idempotencyKey?: string; idempotency_key?: string }
): string {
  if (typeof data.idempotencyKey === 'string' && data.idempotencyKey.trim() !== '') {
    return data.idempotencyKey.trim();
  }
  if (typeof data.idempotency_key === 'string' && data.idempotency_key.trim() !== '') {
    return data.idempotency_key.trim();
  }
  const existing = supplierPaymentKeys.get(data);
  if (existing !== undefined) return existing;
  const created = `sup_pay:${crypto.randomUUID()}`;
  supplierPaymentKeys.set(data, created);
  return created;
}

type PurchaseResult = Awaited<ReturnType<typeof purchasesService.processPurchase>>;

export const useCreatePurchase = (): UseMutationResult<
  PurchaseResult,
  Error,
  CreatePurchaseDTO
> => {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const { showToast } = useFeedbackStore();
  const { isOnline } = useNetworkStatus();
  const { branchId } = useBranchFilter();

  return useMutation<PurchaseResult, Error, CreatePurchaseDTO>({
    mutationFn: async (data: CreatePurchaseDTO): Promise<PurchaseResult> => {
      const companyId = user?.company_id;
      const userId = user?.id;
      if (companyId === undefined || companyId === '' || userId === undefined || userId === '')
        throw new Error('Authentication failed');

      const stableOpKey = resolveStablePurchaseKey(
        data as CreatePurchaseDTO & { idempotencyKey?: string; idempotency_key?: string },
        companyId
      );

      // نرسل الفاتورة بحالة 'posted' لتفعيل الـ Trigger المخزني والمحاسبي في SQL
      return purchasesService.processPurchase(
        {
          ...data,
          idempotencyKey: stableOpKey,
          branchId: data.branchId || branchId,
        } as CreatePurchaseDTO,
        companyId,
        userId
      );
    },
    onSuccess: (result): void => {
      invalidateByPreset(queryClient, 'purchase');
      if (isIdempotentReplay(result)) {
        showToast(REPLAY_NOTICE_MESSAGE, 'warning');
        return;
      }
      showToast(`تم توريد الفاتورة بنجاح وتحديث الأرصدة المخزنية والمالية`, 'success');
    },
    onError: (err: Error, variables): void => {
      const errCode = (err as { code?: string }).code;
      const errMsg = getErrorMessage(err, '');
      if (
        !isOnline ||
        errCode === 'NETWORK_ERROR' ||
        /Failed to fetch|Load failed|NetworkError|تعذر الاتصال بالخادم/i.test(errMsg)
      ) {
        const stableOpKey = resolveStablePurchaseKey(
          variables as CreatePurchaseDTO & { idempotencyKey?: string; idempotency_key?: string },
          user?.company_id
        );
        void syncStore
          .enqueue({
            mutationKey: ['purchases', 'create'],
            variables: {
              ...variables,
              idempotencyKey: stableOpKey,
              idempotency_key: stableOpKey,
              branchId: variables.branchId || branchId,
              company_id: user?.company_id,
              user_id: user?.id,
            },
            metadata: { idempotencyKey: stableOpKey },
          })
          .then(() => {
            showToast(
              'تم حفظ فاتورة المشتريات محلياً (وضع عدم الاتصال). سيتم المزامنة تلقائياً.',
              'info'
            );
          })
          .catch(() => {
            showToast('فشل حفظ فاتورة المشتريات محلياً في طابور عدم الاتصال', 'error');
          });
        return;
      }
      showToast(getErrorMessage(err, 'فشل توريد الفاتورة'), 'error');
    },
  });
};

// Fix: Added missing useCreatePayment hook for supplier payments
export const useCreatePayment = (): UseMutationResult<
  Awaited<ReturnType<typeof purchasesApi.createSupplierPayment>>,
  Error,
  CreatePaymentDTO
> => {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const { showToast } = useFeedbackStore();
  const { isOnline } = useNetworkStatus();
  const { branchId } = useBranchFilter();
  return useMutation({
    mutationFn: async (
      data: CreatePaymentDTO
    ): Promise<Awaited<ReturnType<typeof purchasesApi.createSupplierPayment>>> => {
      const companyId = user?.company_id;
      const userId = user?.id;
      if (companyId === undefined || companyId === '' || userId === undefined || userId === '')
        throw new Error('Authentication failed');
      const stableKey = resolveStableSupplierPaymentKey(
        data as CreatePaymentDTO & { idempotencyKey?: string; idempotency_key?: string }
      );
      return purchasesApi.createSupplierPayment(
        { ...data, idempotencyKey: stableKey, branchId: data.branchId || branchId } as CreatePaymentDTO,
        companyId,
        userId
      );
    },
    onSuccess: (result): void => {
      invalidateByPreset(queryClient, 'bond');
      invalidateByPreset(queryClient, 'purchase');
      if (isIdempotentReplay((result as { data?: unknown } | undefined)?.data ?? result)) {
        showToast(REPLAY_NOTICE_MESSAGE, 'warning');
        return;
      }
      showToast('تم تسجيل سند الصرف بنجاح', 'success');
    },
    onError: (err: Error, variables): void => {
      const errCode = (err as { code?: string }).code;
      const errMsg = getErrorMessage(err, '');
      if (
        !isOnline ||
        errCode === 'NETWORK_ERROR' ||
        /Failed to fetch|Load failed|NetworkError|تعذر الاتصال بالخادم/i.test(errMsg)
      ) {
        const stableKey = resolveStableSupplierPaymentKey(
          variables as CreatePaymentDTO & { idempotencyKey?: string; idempotency_key?: string }
        );
        void syncStore.enqueue({
          mutationKey: ['purchases', 'payment'],
          variables: {
            ...variables,
            idempotencyKey: stableKey,
            idempotency_key: stableKey,
            branchId: variables.branchId || branchId,
            company_id: user?.company_id,
            user_id: user?.id,
          },
          metadata: { idempotencyKey: stableKey },
        });
        showToast('تم حفظ السند محلياً (وضع عدم الاتصال). سيتم المزامنة تلقائياً.', 'info');
        return;
      }
      showToast(getErrorMessage(err, 'فشل تسجيل السند'), 'error');
    },
  });
};

// Fix: Added missing usePurchasesAnalytics hook for charting
export const usePurchasesAnalytics = (
  customFilters?: PurchaseStatsFilters
): UseQueryResult<PurchaseAnalytics | null> => {
  const { user } = useAuthStore();
  const companyId = user?.company_id;
  const { branchId: contextBranchId, canSwitchBranches } = useBranchFilter();

  const globalFilters = useAnalyticsFilterStore();
  const effectiveBranchId = resolvePurchaseBranchId(
    canSwitchBranches,
    customFilters?.branchId,
    globalFilters.branchId,
    contextBranchId
  );

  const filters: PurchaseStatsFilters = {
    branchId: effectiveBranchId,
    startDate: customFilters !== undefined ? (customFilters.startDate ?? null) : globalFilters.startDate,
    endDate: customFilters !== undefined ? (customFilters.endDate ?? null) : globalFilters.endDate,
    currency: customFilters?.currency ?? globalFilters.currency,
    paymentType: customFilters?.paymentType ?? globalFilters.paymentType,
  };

  return useQuery({
    queryKey: ['purchases_analytics', companyId, filters],
    meta: buildQueryScopeMeta(companyId, effectiveBranchId),
    queryFn: (): Promise<PurchaseAnalytics | null> =>
      companyId !== undefined && companyId !== ''
        ? purchasesService.getAnalytics(companyId, filters)
        : Promise.resolve(null),
    enabled: companyId !== undefined && companyId !== '',
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousDataIfSameScope(companyId, effectiveBranchId),
  });
};

// Fix: Added missing useSupplierSearch hook for purchase forms
export const useSupplierSearch = (query: string): ReturnType<typeof usePartySearch> => {
  return usePartySearch('supplier', query);
};

export const useUpdatePurchase = (): UseMutationResult<
  Awaited<ReturnType<typeof purchasesApi.updatePurchaseInvoice>>,
  unknown,
  Parameters<typeof purchasesApi.updatePurchaseInvoice>[0]
> => {
  const queryClient = useQueryClient();
  const { showToast } = useFeedbackStore();

  return useMutation({
    mutationFn: (payload: Parameters<typeof purchasesApi.updatePurchaseInvoice>[0]) =>
      purchasesApi.updatePurchaseInvoice(payload),
    onSuccess: (_data, variables) => {
      showToast('تم تعديل فاتورة المشتريات وتسوية القيود والمخزون بنجاح', 'success');
      void queryClient.invalidateQueries({ queryKey: ['purchase_details', variables.invoiceId] });
      invalidateByPreset(queryClient, 'purchase');
    },
    onError: (error: unknown) => {
      showToast(getErrorMessage(error, 'فشل تعديل فاتورة المشتريات'), 'error');
    },
  });
};

export const useDeletePurchase = (): UseMutationResult<string, unknown, string> => {
  const queryClient = useQueryClient();
  const { showToast } = useFeedbackStore();

  return useMutation({
    mutationFn: async (id: string): Promise<string> => {
      await purchasesApi.deletePurchase(id);
      return id;
    },
    onSuccess: (): void => {
      showToast('تم حذف فاتورة الشراء بنجاح', 'success');
      invalidateByPreset(queryClient, 'purchase');
    },
    onError: (error: unknown): void => {
      showToast(getErrorMessage(error, 'فشل في حذف فاتورة الشراء'), 'error');
    },
  });
};
