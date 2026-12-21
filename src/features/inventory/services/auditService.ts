// Audit Service — Handles stock audit operations via typed Supabase RPCs
import { supabase } from '../../../lib/supabaseClient';
import type { Json } from '../../../core/database.types';
import { parseError } from '@/core/utils/errorUtils';
import { toCountedQuantity } from '../utils/auditQuantity';

export type DeleteAuditItemParams =
  | string
  | {
      itemId?: string | undefined;
      sessionId?: string | undefined;
      productId?: string | undefined;
    };

export interface AuditItemInput {
  id?: string;
  product_id: string;
  counted_quantity: number | null;
}

export interface SaveAuditProgressResult {
  success?: boolean;
  session_id?: string;
  updated_count?: number;
  missing_product_ids?: string[];
}

interface AuditProductRow {
  id?: string;
  name_ar?: string;
  sku?: string | null;
  part_number?: string | null;
  brand?: string | null;
  size?: string | null;
  cost_price?: number | string | null;
  purchase_price?: number | string | null;
  product_categories?: { name?: string } | null;
}

/** يسمح بالرجوع لمسار بديل فقط عند غياب الدالة فعلياً في الخادم (وليس عند أخطاء التحقق/القفل/الشبكة). */
const isRpcMissingError = (err: { code?: string; message?: string } | null | undefined): boolean => {
  if (!err) return false;
  return (
    err.code === 'PGRST202' ||
    err.code === '42883' ||
    (typeof err.message === 'string' && err.message.includes('Could not find the function'))
  );
};

export const auditService = {
  /**
   * Start a new audit session
   */
  startAudit: async (
    data: { warehouse_id: string; title: string; session_type?: 'regular' | 'opening' },
    companyId: string,
    userId: string
  ) => {
    const response = await supabase
      .from('audit_sessions')
      .insert({
        company_id: companyId,
        warehouse_id: data.warehouse_id,
        title: data.title.trim(),
        session_type: data.session_type ?? 'regular',
        created_by: userId,
        status: 'active',
      })
      .select()
      .single();

    if (response.error) throw parseError(response.error);
    return response.data as unknown as { id: string };
  },

  /**
   * Add a single item to an active audit session (typed RPC; fallback only if RPC missing)
   */
  addAuditItem: async (
    sessionId: string,
    productId: string,
    expectedQuantity = 0,
    companyId: string,
    userId: string
  ) => {
    const { data: rpcData, error: rpcError } = await supabase.rpc('add_audit_session_item', {
      p_session_id: sessionId,
      p_product_id: productId,
    });
    if (!rpcError && rpcData) {
      return rpcData as Record<string, unknown>;
    }
    if (rpcError && !isRpcMissingError(rpcError)) {
      throw parseError(rpcError);
    }

    // Legacy fallback only when RPC doesn't exist
    const { data: session, error: sessionErr } = await supabase
      .from('audit_sessions')
      .select('warehouse_id')
      .eq('id', sessionId)
      .single();
    if (sessionErr) throw parseError(sessionErr);

    let calculatedExpectedQuantity = expectedQuantity;
    if (session?.warehouse_id) {
      const { data: stockData, error: stockErr } = await supabase
        .from('product_stock')
        .select('quantity')
        .eq('product_id', productId)
        .eq('warehouse_id', session.warehouse_id)
        .maybeSingle();
      if (stockErr) throw parseError(stockErr);
      calculatedExpectedQuantity =
        stockData && Number.isFinite(stockData.quantity) ? stockData.quantity : 0;
    }

    const { data, error } = await supabase
      .from('audit_items')
      .insert({
        session_id: sessionId,
        product_id: productId,
        expected_quantity: calculatedExpectedQuantity,
        company_id: companyId,
        created_by: userId,
      })
      .select()
      .single();

    if (error) {
      // Recover cleanly on duplicate key (23505) instead of wiping existing row from UI
      if (error.code === '23505') {
        const { data: existing, error: fetchErr } = await supabase
          .from('audit_items')
          .select('*')
          .eq('session_id', sessionId)
          .eq('product_id', productId)
          .maybeSingle();
        if (!fetchErr && existing) return existing;
      }
      throw parseError(error);
    }
    return data;
  },

  /**
   * Finalize an audit session (aligned param order: sessionId, items, userId, companyId)
   */
  finalizeAudit: async (
    sessionId: string,
    items: AuditItemInput[],
    userId: string,
    _companyId?: string
  ) => {
    const payloadItems = (items || [])
      .map(i => ({
        product_id: i.product_id,
        counted_quantity: toCountedQuantity(i.counted_quantity),
      }))
      .filter(
        (i): i is { product_id: string; counted_quantity: number } =>
          Boolean(i.product_id) && i.counted_quantity !== null
      );

    const { error } = await supabase.rpc('finalize_audit_session', {
      p_session_id: sessionId,
      p_user_id: userId,
      p_items: payloadItems as unknown as Json,
    });
    if (error) throw parseError(error);
  },

  /**
   * Get all audit sessions for a company (optionally scoped to a specific branch or warehouse)
   */
  getAuditSessions: async (
    companyId: string,
    branchId?: string | null,
    warehouseId?: string | null
  ) => {
    const { data, error } = await supabase
      .from('audit_sessions')
      .select('*, warehouses(name_ar, branch_id)')
      .eq('company_id', companyId)
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw parseError(error);

    let rows = (data || []).map((s: Record<string, unknown>) => ({
      ...s,
      warehouse_name: (s.warehouses as { name_ar?: string })?.name_ar,
      branch_id: (s.warehouses as { branch_id?: string | null })?.branch_id ?? null,
    }));
    if (branchId) {
      rows = rows.filter(r => r.branch_id === branchId);
    }
    if (warehouseId) {
      rows = rows.filter(r => (r as { warehouse_id?: string }).warehouse_id === warehouseId);
    }
    return rows;
  },

  /**
   * Get details of a specific audit session
   */
  getAuditSessionDetails: async (sessionId: string) => {
    const { data: sessionRaw, error: sError } = await supabase
      .from('audit_sessions')
      .select('*, warehouses(name_ar, branch_id)')
      .eq('id', sessionId)
      .single();
    if (sError) throw parseError(sError);
    const session = sessionRaw as Record<string, unknown>;

    const { data: items, error: iError } = await supabase
      .from('audit_items')
      .select(
        '*, products(id, name_ar, sku, part_number, brand, size, cost_price, purchase_price, product_categories(name))'
      )
      .eq('session_id', sessionId)
      .order('created_at', { ascending: false })
      .limit(5000);
    if (iError) throw parseError(iError);

    return {
      session: {
        ...session,
        warehouse_name: (session?.warehouses as { name_ar?: string })?.name_ar,
        branch_id: (session?.warehouses as { branch_id?: string })?.branch_id,
      } as Record<string, unknown>,
      items: (items || []).map((i: Record<string, unknown>) => {
        const pRaw = i.products as AuditProductRow | AuditProductRow[] | null | undefined;
        const p = Array.isArray(pRaw) ? pRaw[0] : pRaw;

        return {
          ...i,
          products: {
            id: p?.id ?? null,
            name: p?.name_ar || 'بدون اسم',
            name_ar: p?.name_ar || 'بدون اسم',
            sku: p?.sku || '---',
            part_number: p?.part_number || null,
            brand: p?.brand || null,
            size: p?.size || null,
            category: p?.product_categories?.name || 'عام',
            cost_price: p?.cost_price ?? null,
            purchase_price: p?.purchase_price ?? null,
          },
        };
      }),
    };
  },

  /**
   * Save audit progress using typed atomic RPC `save_audit_progress`.
   * Never swallows business-rule/validation errors (`22023`, `42501`, etc.).
   */
  saveAuditProgress: async (
    payload: { sessionId?: string; items: AuditItemInput[] } | AuditItemInput[],
    explicitSessionId?: string
  ): Promise<SaveAuditProgressResult | undefined> => {
    let items: AuditItemInput[] = [];
    let sessionId: string | undefined = explicitSessionId;

    if (Array.isArray(payload)) {
      items = payload;
    } else if (payload && typeof payload === 'object') {
      items = payload.items || [];
      sessionId = payload.sessionId || explicitSessionId;
    }

    if (!items || items.length === 0) return undefined;

    const normalizedItems = items
      .map(i => ({
        ...(i.id ? { id: i.id } : {}),
        product_id: i.product_id,
        counted_quantity: toCountedQuantity(i.counted_quantity),
      }))
      .filter(i => Boolean(i.id) || Boolean(i.product_id));

    if (normalizedItems.length === 0) return undefined;

    if (sessionId) {
      const { data, error } = await supabase.rpc('save_audit_progress', {
        p_session_id: sessionId,
        p_items: normalizedItems as unknown as Json,
      });

      if (!error) {
        return (data ?? undefined) as SaveAuditProgressResult | undefined;
      }
      if (!isRpcMissingError(error)) {
        throw parseError(error);
      }
    }

    // Legacy fallback only when RPC does not exist
    for (const item of normalizedItems) {
      if (item.id) {
        const { error: updateError } = await supabase
          .from('audit_items')
          .update({
            counted_quantity: item.counted_quantity,
            updated_at: new Date().toISOString(),
          })
          .eq('id', item.id);
        if (updateError) throw parseError(updateError);
      } else if (sessionId && item.product_id) {
        const { data: existing, error: findError } = await supabase
          .from('audit_items')
          .select('id')
          .eq('session_id', sessionId)
          .eq('product_id', item.product_id)
          .maybeSingle();
        if (findError) throw parseError(findError);
        if (existing?.id) {
          const { error: updateError } = await supabase
            .from('audit_items')
            .update({
              counted_quantity: item.counted_quantity,
              updated_at: new Date().toISOString(),
            })
            .eq('id', existing.id);
          if (updateError) throw parseError(updateError);
        }
      }
    }
    return { success: true };
  },

  /**
   * Delete an item from an active audit session (typed RPC; fallback only if missing)
   */
  deleteAuditItem: async (params: DeleteAuditItemParams): Promise<void> => {
    const itemId = typeof params === 'string' ? params : params.itemId;
    const sessionId = typeof params === 'object' ? params.sessionId : undefined;
    const productId = typeof params === 'object' ? params.productId : undefined;

    if (!itemId && !(sessionId && productId)) {
      throw new Error('بيانات حذف الصنف غير مكتملة (يتطلب معرف البند أو معرف الجلسة والمنتج)');
    }

    if (sessionId && (itemId || productId)) {
      const { error } = await supabase.rpc('delete_audit_session_item', {
        p_session_id: sessionId,
        ...(itemId ? { p_item_id: itemId } : {}),
        ...(productId ? { p_product_id: productId } : {}),
      });
      if (!error) return;
      if (!isRpcMissingError(error)) {
        throw parseError(error);
      }
    }

    // Legacy fallback only when RPC does not exist
    if (itemId) {
      let query = supabase.from('audit_items').delete().eq('id', itemId);
      if (sessionId) query = query.eq('session_id', sessionId);
      const { error } = await query;
      if (error) throw parseError(error);
    } else if (sessionId && productId) {
      const { error } = await supabase
        .from('audit_items')
        .delete()
        .eq('session_id', sessionId)
        .eq('product_id', productId);
      if (error) throw parseError(error);
    }
  },

  /**
   * Populate all active warehouse products into an active audit session atomically (typed RPC)
   */
  populateWarehouseItems: async (sessionId: string) => {
    const { data, error } = await supabase.rpc('populate_audit_session_warehouse', {
      p_session_id: sessionId,
    });
    if (error) throw parseError(error);
    return data;
  },

  /**
   * Soft-delete (cancel) an audit session and clear associated drafts.
   */
  deleteAuditSession: async (sessionId: string) => {
    const { error } = await supabase
      .from('audit_sessions')
      .update({ status: 'cancelled' })
      .eq('id', sessionId);
    if (error) throw parseError(error);

    try {
      await supabase.from('inventory_session_drafts').delete().eq('session_id', sessionId);
      sessionStorage.removeItem(`inventory_session_draft_${sessionId}`);
    } catch {
      // Non-blocking cleanup
    }
  },
};

export default auditService;
