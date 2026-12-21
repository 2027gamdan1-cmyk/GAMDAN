import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/features/auth/store';
import { useFeedbackStore } from '@/features/feedback/store';
import {
  interbranchFulfillmentApi,
  type InterbranchFulfillmentOrder,
} from '../api/interbranchFulfillmentApi';

export type { InterbranchFulfillmentOrder };

export const useInterbranchFulfillmentOrders = (branchId?: string | null) => {
  const { user } = useAuthStore();
  const companyId = user?.company_id;

  return useQuery({
    queryKey: ['interbranch_fulfillment_orders', companyId, branchId],
    queryFn: async (): Promise<InterbranchFulfillmentOrder[]> => {
      if (!companyId) return [];
      return interbranchFulfillmentApi.fetchOrders(companyId, branchId);
    },
    enabled: Boolean(companyId),
    staleTime: 60 * 1000,
  });
};

export const useUpdateInterbranchFulfillmentStatus = () => {
  const queryClient = useQueryClient();
  const { showToast } = useFeedbackStore();

  return useMutation({
    mutationFn: async ({
      orderId,
      status,
      notes,
    }: {
      orderId: string;
      status: 'dispatched' | 'delivered';
      notes?: string;
    }) => interbranchFulfillmentApi.updateStatus(orderId, status, notes),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['interbranch_fulfillment_orders'] });
      showToast(
        vars.status === 'delivered'
          ? 'تم تأكيد تسليم القطعة بنجاح'
          : 'تم تحديث حالة الطلب إلى: تم التجهيز والإرسال',
        'success'
      );
    },
    onError: (err: Error) => {
      showToast(err.message || 'تعذر تحديث حالة أمر التسليم', 'error');
    },
  });
};
