-- ============================================================================
-- Migration: Opening Stocktake Routing to Account 3200 (Equity / Opening Balances)
-- Target:    ALNDARI ERP (zfglmfzisduofavjibby)
-- Purpose:
--   1. Add audit_sessions.session_type ('regular' | 'opening', default 'regular').
--   2. Update finalize_audit_session(uuid, uuid, jsonb) — SAME SIGNATURE (zero overloads):
--        - 'opening' -> posts inventory offset to equity account 3200
--                       (أرصدة افتتاحية — ترحيل) with reference_type = 'opening_stock_audit'
--                       so initial physical stocktake never distorts operating expenses (5200).
--        - 'regular' -> unchanged (offset to 5200 with reference_type = 'stock_audit').
--   3. Update reverse_audit_session(uuid) — SAME SIGNATURE (zero overloads):
--        - reverses both 'stock_audit' and 'opening_stock_audit' journal entries.
-- ============================================================================

ALTER TABLE public.audit_sessions
  ADD COLUMN IF NOT EXISTS session_type text NOT NULL DEFAULT 'regular';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.audit_sessions'::regclass
      AND conname = 'audit_sessions_session_type_check'
  ) THEN
    ALTER TABLE public.audit_sessions
      ADD CONSTRAINT audit_sessions_session_type_check
      CHECK (session_type IN ('regular', 'opening'));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.finalize_audit_session(
  p_session_id uuid,
  p_user_id uuid,
  p_items jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_session RECORD;
    v_item JSONB;
    v_new_qty NUMERIC;
    v_raw_qty NUMERIC;
    v_current_qty NUMERIC;
    v_diff NUMERIC;
    v_adj_count INT := 0;
    v_product RECORD;
    v_txn_type TEXT;
    v_effective_user_id UUID;
    v_unit_cost NUMERIC;
    v_line_cost NUMERIC;
    v_total_adj_gain NUMERIC := 0;
    v_total_adj_loss NUMERIC := 0;
    v_inv_account_id UUID;
    v_adj_account_id UUID;
    v_branch_id UUID;
    v_journal_id UUID;
    v_net_adj NUMERIC;
    v_is_opening BOOLEAN := false;
    v_je_ref_type TEXT;
    v_je_desc TEXT;
    v_je_gain_desc TEXT;
    v_je_loss_desc TEXT;
BEGIN
    v_effective_user_id := auth.uid();

    IF v_effective_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_session
    FROM public.audit_sessions
    WHERE id = p_session_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'جلسة الجرد غير موجودة' USING ERRCODE = 'P0002';
    END IF;

    SELECT w.branch_id INTO v_branch_id
    FROM public.warehouses w
    WHERE w.id = v_session.warehouse_id AND w.company_id = v_session.company_id;

    PERFORM public.fn_assert_branch_access(v_session.company_id, v_branch_id);

    IF v_session.status <> 'active' THEN
        IF v_session.status = 'completed' THEN
            RETURN jsonb_build_object('status', 'already_completed', 'adjusted', 0);
        ELSE
            RAISE EXCEPTION 'لا يمكن اعتماد جلسة جرد ملغاة أو غير نشطة' USING ERRCODE = '22023';
        END IF;
    END IF;

    IF NOT public.user_is_admin_or_manager(v_session.company_id) THEN
        RAISE EXCEPTION 'عذراً، لا تمتلك صلاحية اعتماد وترحيل الجرد' USING ERRCODE = '42501';
    END IF;

    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
        RAISE EXCEPTION 'بنود الاعتماد غير صالحة' USING ERRCODE = '22023';
    END IF;

    IF jsonb_array_length(p_items) > 10000 THEN
        RAISE EXCEPTION 'عدد بنود الاعتماد يتجاوز الحد المسموح (10000)' USING ERRCODE = '22023';
    END IF;

    v_is_opening := (COALESCE(v_session.session_type, 'regular') = 'opening');

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        IF (v_item->>'counted_quantity') IS NULL OR (v_item->>'product_id') IS NULL THEN
            CONTINUE;
        END IF;

        v_raw_qty := (v_item->>'counted_quantity')::NUMERIC;

        IF v_raw_qty IS NULL
           OR v_raw_qty = 'NaN'::NUMERIC
           OR v_raw_qty = 'Infinity'::NUMERIC
           OR v_raw_qty = '-Infinity'::NUMERIC
           OR v_raw_qty < 0
           OR v_raw_qty > 1000000 THEN
            RAISE EXCEPTION 'كمية الجرد غير صالحة للمنتج %', (v_item->>'product_id') USING ERRCODE = '22023';
        END IF;

        SELECT id INTO v_product
        FROM public.audit_items
        WHERE session_id = p_session_id
          AND product_id = (v_item->>'product_id')::UUID;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'المنتج % غير مرصود في بنود جلسة الجرد', (v_item->>'product_id') USING ERRCODE = '22023';
        END IF;

        SELECT id INTO v_product
        FROM public.products
        WHERE id = (v_item->>'product_id')::UUID
          AND company_id = v_session.company_id
          AND deleted_at IS NULL;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'المنتج غير موجود أو لا ينتمي لمنشأة جلسة الجرد' USING ERRCODE = '22023';
        END IF;

        v_new_qty := v_raw_qty;

        UPDATE public.audit_items
        SET counted_quantity = v_new_qty
        WHERE session_id = p_session_id
          AND product_id = (v_item->>'product_id')::UUID;

        SELECT quantity INTO v_current_qty
        FROM public.product_stock
        WHERE company_id = v_session.company_id
          AND product_id = (v_item->>'product_id')::UUID
          AND warehouse_id = v_session.warehouse_id
        FOR UPDATE;

        IF NOT FOUND THEN
            v_current_qty := 0;
        END IF;

        v_diff := v_new_qty - v_current_qty;

        IF v_diff = 0 THEN
            INSERT INTO public.product_stock (product_id, warehouse_id, quantity, company_id, updated_by, updated_at)
            VALUES (
                (v_item->>'product_id')::UUID,
                v_session.warehouse_id,
                v_new_qty,
                v_session.company_id,
                v_effective_user_id,
                NOW()
            )
            ON CONFLICT (company_id, product_id, warehouse_id) DO NOTHING;
        ELSE
            SELECT id, purchase_price, cost_price INTO v_product
            FROM public.products
            WHERE id = (v_item->>'product_id')::UUID;

            v_unit_cost := COALESCE(NULLIF(v_product.cost_price, 0), v_product.purchase_price, 0);
            v_line_cost := ROUND(ABS(v_diff) * v_unit_cost, 4);
            v_txn_type := CASE WHEN v_diff > 0 THEN 'adj_in' ELSE 'adj_out' END;

            IF v_diff > 0 THEN
                v_total_adj_gain := v_total_adj_gain + v_line_cost;
            ELSE
                v_total_adj_loss := v_total_adj_loss + v_line_cost;
            END IF;

            INSERT INTO public.inventory_transactions (
                company_id, product_id, warehouse_id, quantity,
                unit_cost, total_cost, transaction_type,
                reference_type, reference_id, created_by
            ) VALUES (
                v_session.company_id,
                (v_item->>'product_id')::UUID,
                v_session.warehouse_id,
                ABS(v_diff),
                v_unit_cost,
                v_line_cost,
                v_txn_type,
                'stock_audit',
                p_session_id,
                v_effective_user_id
            );
        END IF;

        v_adj_count := v_adj_count + 1;
    END LOOP;

    v_net_adj := ROUND(v_total_adj_gain - v_total_adj_loss, 2);
    IF ABS(v_net_adj) > 0.01 THEN
        SELECT a.id INTO v_inv_account_id
        FROM public.accounts a
        WHERE a.company_id = v_session.company_id
          AND a.deleted_at IS NULL
          AND COALESCE(a.allow_posting, true) = true
          AND (a.code = '1200' OR a.code LIKE 'MZ-131%' OR a.code LIKE '131%')
        ORDER BY CASE WHEN a.code = '1200' THEN 0 ELSE 1 END, a.code
        LIMIT 1;

        IF v_is_opening THEN
            SELECT a.id INTO v_adj_account_id
            FROM public.accounts a
            WHERE a.company_id = v_session.company_id
              AND a.deleted_at IS NULL
              AND COALESCE(a.allow_posting, true) = true
              AND COALESCE(a.is_active, true) = true
              AND a.code = '3200'
            LIMIT 1;

            IF v_adj_account_id IS NULL THEN
                RAISE EXCEPTION 'لم يتم العثور على حساب الأرصدة الافتتاحية النشط (3200) لتوجيه الجرد الافتتاحي'
                    USING ERRCODE = 'P0002';
            END IF;

            v_je_ref_type := 'opening_stock_audit';
            v_je_desc := 'جرد افتتاحي — إثبات بضاعة أول المدة مقابل الأرصدة الافتتاحية (3200)';
            v_je_gain_desc := 'جرد مخزني افتتاحي — بضاعة أول المدة';
            v_je_loss_desc := 'تسوية عجز جرد مخزني افتتاحي';
        ELSE
            SELECT a.id INTO v_adj_account_id
            FROM public.accounts a
            WHERE a.company_id = v_session.company_id
              AND a.deleted_at IS NULL
              AND COALESCE(a.allow_posting, true) = true
              AND (a.code = '5200' OR a.code = '5100' OR a.code LIKE '50%')
            ORDER BY CASE WHEN a.code = '5200' THEN 0 WHEN a.code = '5100' THEN 1 ELSE 2 END, a.code
            LIMIT 1;

            v_je_ref_type := 'stock_audit';
            v_je_desc := 'تسوية فروقات الجرد المخزني';
            v_je_gain_desc := 'فائض جرد مخزني';
            v_je_loss_desc := 'عجز جرد مخزني';
        END IF;

        IF v_inv_account_id IS NOT NULL AND v_adj_account_id IS NOT NULL THEN
            PERFORM set_config('app.rpc_authorized', 'true', true);

            INSERT INTO public.journal_entries (
                company_id, branch_id, entry_date, description, reference_type, reference_id, status, created_by
            ) VALUES (
                v_session.company_id,
                v_branch_id,
                CURRENT_DATE,
                v_je_desc,
                v_je_ref_type,
                p_session_id,
                'draft',
                v_effective_user_id
            ) RETURNING id INTO v_journal_id;

            IF v_net_adj > 0 THEN
                INSERT INTO public.journal_entry_lines (
                    journal_entry_id, account_id, debit_amount, credit_amount, description, company_id, branch_id
                ) VALUES
                    (v_journal_id, v_inv_account_id, v_net_adj, 0, v_je_gain_desc, v_session.company_id, v_branch_id),
                    (v_journal_id, v_adj_account_id, 0, v_net_adj, v_je_gain_desc, v_session.company_id, v_branch_id);
            ELSE
                INSERT INTO public.journal_entry_lines (
                    journal_entry_id, account_id, debit_amount, credit_amount, description, company_id, branch_id
                ) VALUES
                    (v_journal_id, v_adj_account_id, ABS(v_net_adj), 0, v_je_loss_desc, v_session.company_id, v_branch_id),
                    (v_journal_id, v_inv_account_id, 0, ABS(v_net_adj), v_je_loss_desc, v_session.company_id, v_branch_id);
            END IF;

            UPDATE public.journal_entries SET status = 'posted' WHERE id = v_journal_id;
        END IF;
    END IF;

    UPDATE public.audit_sessions
    SET status = 'completed',
        completed_at = NOW(),
        completed_by = v_effective_user_id
    WHERE id = p_session_id;

    UPDATE public.inventory_session_drafts
    SET items = '[]'::jsonb, updated_at = NOW()
    WHERE session_id = p_session_id;

    RETURN jsonb_build_object(
        'status', 'completed',
        'session_type', COALESCE(v_session.session_type, 'regular'),
        'adjusted', v_adj_count,
        'journal_id', v_journal_id
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.reverse_audit_session(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_session RECORD;
  v_item RECORD;
  v_orig_je RECORD;
  v_rev_je_id uuid := NULL;
  v_count int := 0;
BEGIN
  SELECT s.*, w.branch_id AS warehouse_branch_id
  INTO v_session
  FROM public.audit_sessions s
  JOIN public.warehouses w ON w.id = s.warehouse_id AND w.company_id = s.company_id
  WHERE s.id = p_session_id
  FOR UPDATE OF s;

  IF v_session IS NULL THEN
    RAISE EXCEPTION 'audit_session_not_found: %', p_session_id USING ERRCODE = 'P0002';
  END IF;

  PERFORM public.fn_assert_branch_access(v_session.company_id, v_session.warehouse_branch_id);

  IF NOT public.is_super_admin() AND NOT EXISTS (
    SELECT 1 FROM public.user_company_roles ucr
    WHERE ucr.user_id = auth.uid() AND ucr.company_id = v_session.company_id
      AND ucr.role IN ('owner','admin','accountant')
  ) THEN
    RAISE EXCEPTION 'access_denied' USING ERRCODE = '42501';
  END IF;

  IF v_session.status <> 'completed' THEN
    RAISE EXCEPTION 'لا يمكن عكس جلسة جرد غير منجزة (الحالة: %)', v_session.status;
  END IF;

  FOR v_item IN
    SELECT product_id, quantity, transaction_type, unit_cost
    FROM public.inventory_transactions
    WHERE reference_type IN ('stock_audit', 'audit')
      AND reference_id = p_session_id
  LOOP
    PERFORM public.fn_post_inventory_movement(
      v_session.company_id, v_item.product_id, v_session.warehouse_id, v_item.quantity,
      CASE WHEN v_item.transaction_type = 'adj_in' THEN 'adj_out' ELSE 'adj_in' END,
      'audit_reversal', p_session_id, auth.uid(), v_item.unit_cost
    );
    v_count := v_count + 1;
  END LOOP;

  FOR v_orig_je IN
    SELECT id, company_id, branch_id, description
    FROM public.journal_entries
    WHERE company_id = v_session.company_id
      AND reference_type IN ('stock_audit', 'opening_stock_audit')
      AND reference_id = p_session_id
      AND status = 'posted'
      AND deleted_at IS NULL
      AND reversed_by_je_id IS NULL
  LOOP
    PERFORM set_config('app.rpc_authorized', 'true', true);
    PERFORM set_config('app.reversing_doc', 'true', true);

    INSERT INTO public.journal_entries (
      company_id, branch_id, entry_date, description,
      reference_type, reference_id, status, created_by
    ) VALUES (
      v_orig_je.company_id,
      v_orig_je.branch_id,
      CURRENT_DATE,
      'عكس قيد: ' || COALESCE(v_orig_je.description, 'تسوية فروقات الجرد المخزني'),
      'audit_reversal',
      p_session_id,
      'draft',
      auth.uid()
    ) RETURNING id INTO v_rev_je_id;

    INSERT INTO public.journal_entry_lines (
      journal_entry_id, account_id, debit_amount, credit_amount, description, company_id, branch_id, party_id
    )
    SELECT
      v_rev_je_id,
      jel.account_id,
      jel.credit_amount,
      jel.debit_amount,
      'عكس: ' || COALESCE(jel.description, ''),
      jel.company_id,
      jel.branch_id,
      jel.party_id
    FROM public.journal_entry_lines jel
    WHERE jel.journal_entry_id = v_orig_je.id
      AND jel.deleted_at IS NULL;

    UPDATE public.journal_entries SET status = 'posted' WHERE id = v_rev_je_id;
    UPDATE public.journal_entries SET reversed_by_je_id = v_rev_je_id WHERE id = v_orig_je.id;
  END LOOP;

  UPDATE public.audit_sessions SET status = 'cancelled', updated_at = now() WHERE id = p_session_id;

  RETURN jsonb_build_object(
    'success', true,
    'session_id', p_session_id,
    'movements_reversed', v_count,
    'reversal_journal_id', v_rev_je_id
  );
END;
$function$;
