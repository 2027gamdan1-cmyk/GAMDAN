-- ============================================================================
-- Migration: Council of Elders Stocktake Integrity Fixes
-- Target:    ALNDARI ERP (zfglmfzisduofavjibby)
-- Fixes:
--   1. delete_audit_session_item: filter COALESCE(productId, product_id)
--      IS DISTINCT FROM target so deleting 1 item never wipes all draft items.
--   2. save_audit_progress:
--        - restore `IS DISTINCT FROM` guard to prevent Realtime update storms
--        - return `missing_product_ids` for optimistic rows not yet in DB
--   3. audit_items_update RLS: require `audit_sessions.status = 'active'`.
-- Rules: Zero SQL overloads (exact same signatures).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.delete_audit_session_item(
  p_session_id uuid,
  p_item_id uuid DEFAULT NULL::uuid,
  p_product_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_session RECORD;
    v_deleted_count INT := 0;
    v_target_product_id UUID := p_product_id;
BEGIN
    SELECT s.id, s.company_id, s.status, w.branch_id
    INTO v_session
    FROM public.audit_sessions s
    JOIN public.warehouses w ON w.id = s.warehouse_id AND w.company_id = s.company_id
    WHERE s.id = p_session_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Audit session not found' USING ERRCODE = 'P0002';
    END IF;

    PERFORM public.fn_assert_branch_access(v_session.company_id, v_session.branch_id);

    IF v_session.status <> 'active' THEN
        IF v_session.status = 'completed' THEN
            RAISE EXCEPTION 'Cannot delete items from a completed audit session' USING ERRCODE = '22023';
        ELSE
            RAISE EXCEPTION 'Cannot delete items from an inactive audit session' USING ERRCODE = '22023';
        END IF;
    END IF;

    IF NOT public.user_is_admin_or_manager(v_session.company_id) THEN
        RAISE EXCEPTION 'عذراً، لا تمتلك صلاحية تعديل أو حذف عناصر الجرد' USING ERRCODE = '42501';
    END IF;

    IF p_item_id IS NOT NULL THEN
        IF v_target_product_id IS NULL THEN
            SELECT product_id INTO v_target_product_id
            FROM public.audit_items
            WHERE id = p_item_id AND session_id = p_session_id;
        END IF;

        DELETE FROM public.audit_items
        WHERE id = p_item_id AND session_id = p_session_id;
        GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    ELSIF p_product_id IS NOT NULL THEN
        DELETE FROM public.audit_items
        WHERE product_id = p_product_id AND session_id = p_session_id;
        GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    ELSE
        RAISE EXCEPTION 'Either p_item_id or p_product_id must be provided' USING ERRCODE = '22023';
    END IF;

    IF v_target_product_id IS NOT NULL THEN
        UPDATE public.inventory_session_drafts
        SET items = (
            SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb)
            FROM jsonb_array_elements(items) elem
            WHERE COALESCE(elem->>'productId', elem->>'product_id') IS DISTINCT FROM v_target_product_id::text
        ),
        updated_at = NOW()
        WHERE session_id = p_session_id
          AND jsonb_typeof(items) = 'array';
    END IF;

    RETURN jsonb_build_object('success', true, 'deleted_count', v_deleted_count);
END;
$function$;

CREATE OR REPLACE FUNCTION public.save_audit_progress(p_session_id uuid, p_items jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_session record;
    v_user_id uuid;
    v_updated_count integer := 0;
    v_missing_product_ids jsonb := '[]'::jsonb;
BEGIN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
    END IF;

    SELECT s.id, s.warehouse_id, s.company_id, s.status, w.branch_id
    INTO v_session
    FROM public.audit_sessions s
    JOIN public.warehouses w ON w.id = s.warehouse_id AND w.company_id = s.company_id
    WHERE s.id = p_session_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'جلسة الجرد غير موجودة' USING ERRCODE = 'P0002';
    END IF;

    PERFORM public.fn_assert_branch_access(v_session.company_id, v_session.branch_id);

    IF v_session.status <> 'active' THEN
        IF v_session.status = 'completed' THEN
            RAISE EXCEPTION 'لا يمكن تعديل كميات جلسة جرد مكتملة' USING ERRCODE = '22023';
        ELSE
            RAISE EXCEPTION 'لا يمكن تعديل كميات جلسة جرد ملغاة أو غير نشطة' USING ERRCODE = '22023';
        END IF;
    END IF;

    IF NOT public.user_is_admin_or_manager(v_session.company_id) THEN
        RAISE EXCEPTION 'عذراً، لا تمتلك صلاحية تعديل كميات الجرد' USING ERRCODE = '42501';
    END IF;

    IF p_items IS NOT NULL AND jsonb_typeof(p_items) = 'array' AND jsonb_array_length(p_items) > 0 THEN
        IF EXISTS (
            SELECT 1
            FROM jsonb_array_elements(p_items) elem
            WHERE elem->>'counted_quantity' IS NOT NULL
              AND elem->>'counted_quantity' <> ''
              AND (
                    (elem->>'counted_quantity')::numeric < 0
                 OR (elem->>'counted_quantity')::numeric = 'NaN'::numeric
                 OR (elem->>'counted_quantity')::numeric = 'Infinity'::numeric
                 OR (elem->>'counted_quantity')::numeric > 1000000
              )
        ) THEN
            RAISE EXCEPTION 'كمية الجرد غير صالحة (يجب أن تكون بين 0 و 1000000)' USING ERRCODE = '22023';
        END IF;

        -- Only update rows whose counted_quantity actually changed (prevents Realtime storms).
        WITH parsed_items AS (
            SELECT
                NULLIF(elem->>'id', '')::uuid AS item_id,
                NULLIF(elem->>'product_id', '')::uuid AS product_id,
                CASE
                    WHEN elem->>'counted_quantity' IS NULL OR elem->>'counted_quantity' = '' THEN NULL
                    ELSE (elem->>'counted_quantity')::numeric
                END AS counted_qty
            FROM jsonb_array_elements(p_items) elem
        )
        UPDATE public.audit_items ai
        SET
            counted_quantity = pi.counted_qty,
            updated_at = timezone('utc'::text, now())
        FROM parsed_items pi
        WHERE ai.session_id = p_session_id
          AND (
              (pi.item_id IS NOT NULL AND ai.id = pi.item_id)
              OR (pi.item_id IS NULL AND pi.product_id IS NOT NULL AND ai.product_id = pi.product_id)
          )
          AND ai.counted_quantity IS DISTINCT FROM pi.counted_qty;

        GET DIAGNOSTICS v_updated_count = ROW_COUNT;

        -- Report any product_id that does not yet have a row in audit_items
        -- so the client never falsely marks optimistic items as "saved".
        SELECT COALESCE(jsonb_agg(DISTINCT pi.product_id::text), '[]'::jsonb)
        INTO v_missing_product_ids
        FROM (
            SELECT NULLIF(elem->>'product_id', '')::uuid AS product_id
            FROM jsonb_array_elements(p_items) elem
        ) pi
        WHERE pi.product_id IS NOT NULL
          AND NOT EXISTS (
              SELECT 1 FROM public.audit_items ai
              WHERE ai.session_id = p_session_id AND ai.product_id = pi.product_id
          );

        INSERT INTO public.inventory_session_drafts (session_id, warehouse_id, items, updated_at)
        VALUES (p_session_id, v_session.warehouse_id, p_items, timezone('utc'::text, now()))
        ON CONFLICT (session_id) DO UPDATE
        SET items = EXCLUDED.items, updated_at = EXCLUDED.updated_at
        WHERE inventory_session_drafts.items IS DISTINCT FROM EXCLUDED.items;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'session_id', p_session_id,
        'updated_count', v_updated_count,
        'missing_product_ids', v_missing_product_ids
    );
END;
$function$;

-- Require parent audit session to be 'active' for direct audit_items updates.
DROP POLICY IF EXISTS audit_items_update ON public.audit_items;
CREATE POLICY audit_items_update ON public.audit_items
  FOR UPDATE TO authenticated
  USING (
    (SELECT is_super_admin())
    OR (
      company_id IN (SELECT get_auth_companies())
      AND EXISTS (
        SELECT 1
        FROM public.audit_sessions s
        JOIN public.warehouses w ON w.id = s.warehouse_id
        WHERE s.id = audit_items.session_id
          AND s.company_id = audit_items.company_id
          AND s.status = 'active'
          AND (
            w.company_id IN (SELECT fn_auth_all_branch_companies())
            OR (w.branch_id IS NOT NULL AND w.branch_id IN (SELECT fn_auth_allowed_branches()))
          )
      )
    )
  )
  WITH CHECK (
    (SELECT is_super_admin())
    OR (
      company_id IN (SELECT get_auth_companies())
      AND user_is_admin_or_manager(company_id)
      AND EXISTS (
        SELECT 1
        FROM public.audit_sessions s
        JOIN public.warehouses w ON w.id = s.warehouse_id
        WHERE s.id = audit_items.session_id
          AND s.company_id = audit_items.company_id
          AND s.status = 'active'
          AND (
            w.company_id IN (SELECT fn_auth_all_branch_companies())
            OR (w.branch_id IS NOT NULL AND w.branch_id IN (SELECT fn_auth_allowed_branches()))
          )
      )
    )
  );
