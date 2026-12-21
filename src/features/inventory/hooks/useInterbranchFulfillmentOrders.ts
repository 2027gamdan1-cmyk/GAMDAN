import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/features/auth/store';
import { useFeedbackStore } from '@/features/feedback/store';
import { interbranchFulfillmentApi } from '../api/interbranchFulfillmentApi';

export interface InterbranchFulfillmentOrder {
  id: string;
  invoice_id: string;
  selling_branch_id: string;
  fulfilling_branch_id: string;
  fulfilling_warehouse_id: string;
  product_id: string;
  quantity: number;
  unit_cost: number;
  total_cost: number;
  status: 'pending_pickup' | 'dispatched' | 'delivered' | 'cancelled';
  notes: string | null;
  created_at: string;
  dispatched_at: string | null;
  invoice?: { invoice_number: string | null; party?: { name: string | null } | null } | null;
  product?: { name_ar: string | null; part_number: string | null; sku: string | null } | null;
  selling_branch?: { name: string | null } | null;
  fulfilling_branch?: { name: string | null } | null;
  fulfilling_warehouse?: { name_ar: string | null } | null;
}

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
