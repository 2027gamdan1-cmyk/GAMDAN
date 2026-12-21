import { supabase } from '@/lib/supabaseClient';
import { parseError } from '@/core/utils/errorUtils';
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

export const interbranchFulfillmentApi = {
  fetchOrders: async (
    companyId: string,
    branchId?: string | null
  ): Promise<InterbranchFulfillmentOrder[]> => {
    let query = supabase
      .from('interbranch_fulfillment_orders')
      .select(
        `
        id, invoice_id, selling_branch_id, fulfilling_branch_id, fulfilling_warehouse_id,
        product_id, quantity, unit_cost, total_cost, status, notes, created_at, dispatched_at,
        invoice:invoices!interbranch_fulfillment_orders_invoice_id_fkey(invoice_number, party:parties(name)),
        product:products!interbranch_fulfillment_orders_product_id_fkey(name_ar, part_number, sku),
        selling_branch:branches!interbranch_fulfillment_orders_selling_branch_id_fkey(name),
        fulfilling_branch:branches!interbranch_fulfillment_orders_fulfilling_branch_id_fkey(name),
        fulfilling_warehouse:warehouses!interbranch_fulfillment_orders_fulfilling_warehouse_id_fkey(name_ar)
      `
      )
      .eq('company_id', companyId)
      .order('created_at', { ascending: false })
      .limit(80);

    if (branchId) {
      query = query.or(`fulfilling_branch_id.eq.${branchId},selling_branch_id.eq.${branchId}`);
    }

    const { data, error } = await query;
    if (error) throw parseError(error);
    return (data ?? []) as unknown as InterbranchFulfillmentOrder[];
  },

  updateStatus: async (
    orderId: string,
    status: 'dispatched' | 'delivered',
    notes?: string
  ): Promise<unknown> => {
    const { data, error } = await supabase.rpc('update_interbranch_fulfillment_status', {
      p_order_id: orderId,
      p_status: status,
      ...(notes ? { p_notes: notes } : {}),
    });
    if (error) throw parseError(error);
    return data;
  },
};
