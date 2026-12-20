-- =============================================================================
-- Wave D1 & D2 Live-Applied Hardening Snapshot (Project: dagfjncoullstrhbjssr)
-- Applied via 11 atomic Supabase migrations:
--   1. wave_d1_fn_post_inv_mov
--   2. wave_d1_helper_interbranch_transfer_jes
--   3. wave_d1_process_stock_transfer
--   4. wave_d1_reverse_stock_transfer
--   5. wave_d1_helper_avail_stock
--   6. wave_d1_respond_transfer_request
--   7. wave_d1_commit_sale_return
--   8. wave_d1_rls_and_trigger_revokes
--   9. wave_d2_db_invariants_guards
--  10. wave_d2_purchase_wh_branch_guard
--  11. wave_d2_transfer_role_guards
-- =============================================================================

-- 1. fn_post_inventory_movement
CREATE OR REPLACE FUNCTION public.fn_post_inventory_movement(
  p_company_id uuid, p_product_id uuid, p_warehouse_id uuid, p_quantity numeric,
  p_transaction_type text, p_reference_type text, p_reference_id uuid,
  p_created_by uuid, p_unit_cost numeric DEFAULT NULL::numeric
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $function$
DECLARE
  v_cost numeric; v_id uuid; v_branch_id uuid; v_ok boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
  SELECT branch_id INTO v_branch_id FROM public.warehouses WHERE id = p_warehouse_id AND company_id = p_company_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'warehouse_not_found' USING ERRCODE = '22023'; END IF;
  IF p_reference_id IS NOT NULL AND current_setting('app.stock_transfer_posting_id', true) = p_reference_id::text
     AND ((p_reference_type = 'stock_transfer' AND p_transaction_type = 'transfer_in')
          OR (p_reference_type = 'stock_transfer_reversal' AND p_transaction_type IN ('transfer_out','transfer_in'))) THEN
    v_ok := true;
  END IF;
  IF v_ok THEN PERFORM public.fn_assert_company_access(p_company_id);
  ELSE PERFORM public.fn_assert_branch_access(p_company_id, v_branch_id); END IF;
  IF p_unit_cost IS NOT NULL THEN v_cost := p_unit_cost;
  ELSE
    SELECT weighted_avg_cost INTO v_cost FROM public.product_stock WHERE product_id = p_product_id AND warehouse_id = p_warehouse_id;
    IF v_cost IS NULL THEN SELECT cost_price INTO v_cost FROM public.products WHERE id = p_product_id AND company_id = p_company_id; END IF;
    v_cost := COALESCE(v_cost, 0);
  END IF;
  INSERT INTO public.inventory_transactions(company_id, product_id, warehouse_id, quantity, unit_cost, transaction_type, reference_type, reference_id, created_by)
  VALUES (p_company_id, p_product_id, p_warehouse_id, p_quantity, v_cost, p_transaction_type, p_reference_type, p_reference_id, COALESCE(auth.uid(), p_created_by))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;

-- 2. _fn_post_interbranch_transfer_jes
CREATE OR REPLACE FUNCTION public._fn_post_interbranch_transfer_jes(
  p_company_id uuid, p_transfer_id uuid, p_from_branch_id uuid, p_to_branch_id uuid,
  p_from_wh_name text, p_to_wh_name text, p_amount numeric, p_actor uuid
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $function$
DECLARE
  v_amt numeric(18,2) := ROUND(COALESCE(p_amount, 0), 2);
  v_acc_inv uuid; v_acc_ib uuid; v_fy_id uuid; v_je_out uuid; v_je_in uuid;
BEGIN
  IF p_from_branch_id IS NOT DISTINCT FROM p_to_branch_id OR v_amt <= 0 THEN RETURN; END IF;
  SELECT id INTO v_acc_inv FROM public.accounts WHERE company_id = p_company_id AND code = '1200' AND deleted_at IS NULL LIMIT 1;
  SELECT id INTO v_acc_ib FROM public.accounts WHERE company_id = p_company_id AND code = '3300' AND deleted_at IS NULL LIMIT 1;
  IF v_acc_inv IS NULL OR v_acc_ib IS NULL THEN
    RAISE EXCEPTION 'الحسابات المحاسبية (1200 المخزون أو 3300 جاري الفروع) غير موجودة';
  END IF;
  SELECT id INTO v_fy_id FROM public.fiscal_years
  WHERE company_id = p_company_id AND CURRENT_DATE BETWEEN start_date AND end_date AND COALESCE(is_closed,false) = false
  ORDER BY start_date DESC LIMIT 1;
  IF v_fy_id IS NULL THEN
    RAISE EXCEPTION 'التاريخ يقع خارج سنة مالية مفتوحة — تعذر ترحيل قيود المناقلة';
  END IF;
  PERFORM set_config('app.rpc_authorized', 'true', true);
  INSERT INTO public.journal_entries (company_id, branch_id, fiscal_year_id, entry_date, reference_type, reference_id, description, status, created_by)
  VALUES (p_company_id, p_from_branch_id, v_fy_id, CURRENT_DATE, 'stock_transfer', p_transfer_id,
    'مناقلة صادرة من ' || COALESCE(p_from_wh_name,'') || ' إلى ' || COALESCE(p_to_wh_name,''), 'draft', p_actor)
  RETURNING id INTO v_je_out;
  INSERT INTO public.journal_entry_lines (journal_entry_id, account_id, company_id, branch_id, debit_amount, credit_amount, description) VALUES
    (v_je_out, v_acc_ib, p_company_id, p_from_branch_id, v_amt, 0, 'استحقاق جاري فروع - مناقلة صادرة'),
    (v_je_out, v_acc_inv, p_company_id, p_from_branch_id, 0, v_amt, 'إخراج مخزون - مناقلة صادرة');
  UPDATE public.journal_entries SET status = 'posted' WHERE id = v_je_out;
  INSERT INTO public.journal_entries (company_id, branch_id, fiscal_year_id, entry_date, reference_type, reference_id, description, status, created_by)
  VALUES (p_company_id, p_to_branch_id, v_fy_id, CURRENT_DATE, 'stock_transfer', p_transfer_id,
    'مناقلة واردة إلى ' || COALESCE(p_to_wh_name,'') || ' من ' || COALESCE(p_from_wh_name,''), 'draft', p_actor)
  RETURNING id INTO v_je_in;
  INSERT INTO public.journal_entry_lines (journal_entry_id, account_id, company_id, branch_id, debit_amount, credit_amount, description) VALUES
    (v_je_in, v_acc_inv, p_company_id, p_to_branch_id, v_amt, 0, 'إدخال مخزون - مناقلة واردة'),
    (v_je_in, v_acc_ib, p_company_id, p_to_branch_id, 0, v_amt, 'التزام جاري فروع - مناقلة واردة');
  UPDATE public.journal_entries SET status = 'posted' WHERE id = v_je_in;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public._fn_post_interbranch_transfer_jes(uuid, uuid, uuid, uuid, text, text, numeric, uuid) FROM PUBLIC, anon, authenticated;

-- 3. process_stock_transfer
CREATE OR REPLACE FUNCTION public.process_stock_transfer(p_transfer_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $function$
DECLARE
  v_t RECORD; v_item RECORD; v_avail numeric; v_cost numeric; v_fb uuid; v_tb uuid;
  v_fn text; v_tn text; v_pn text; v_cnt int := 0; v_tot numeric(18,4) := 0; v_actor uuid;
BEGIN
  SELECT * INTO v_t FROM public.stock_transfers WHERE id = p_transfer_id FOR UPDATE;
  IF v_t IS NULL THEN RAISE EXCEPTION 'التحويل غير موجود: %', p_transfer_id; END IF;
  PERFORM public.fn_assert_company_access(v_t.company_id);
  v_actor := COALESCE(auth.uid(), v_t.created_by);
  IF current_setting('app.stock_transfer_request_authorized', true) IS DISTINCT FROM 'true' THEN
    PERFORM public.fn_assert_write_role(v_t.company_id, ARRAY['owner','admin','manager','branch_manager','inventory_manager','accountant','warehouse'], 'تنفيذ التحويل المخزني');
  END IF;
  IF v_t.from_warehouse_id = v_t.to_warehouse_id THEN RAISE EXCEPTION 'لا يمكن التحويل لنفس المستودع'; END IF;
  SELECT branch_id, name_ar INTO v_fb, v_fn FROM public.warehouses WHERE id=v_t.from_warehouse_id AND company_id=v_t.company_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'المستودع المصدر غير نشط'; END IF;
  SELECT branch_id, name_ar INTO v_tb, v_tn FROM public.warehouses WHERE id=v_t.to_warehouse_id AND company_id=v_t.company_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'المستودع المستلم غير نشط'; END IF;
  PERFORM public.fn_assert_branch_access(v_t.company_id, v_fb);
  IF v_t.status='completed' THEN RAISE EXCEPTION 'تم تنفيذ التحويل مسبقاً'; END IF;
  IF v_t.status IN ('cancelled','reversed') THEN RAISE EXCEPTION 'لا يمكن تنفيذ تحويل ملغى أو معكوس'; END IF;
  PERFORM set_config('app.stock_transfer_posting_id', p_transfer_id::text, true);
  FOR v_item IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = p_transfer_id LOOP
    v_cnt := v_cnt + 1;
    IF COALESCE(v_item.quantity,0) <= 0 THEN
      PERFORM set_config('app.stock_transfer_posting_id','',true);
      RAISE EXCEPTION 'كمية المناقلة يجب أن تكون أكبر من الصفر';
    END IF;
    SELECT GREATEST(0, COALESCE(ps.quantity,0)-GREATEST(0,COALESCE(ps.reserved_quantity,0))-GREATEST(0,COALESCE(ps.damaged_quantity,0))), ps.weighted_avg_cost
    INTO v_avail, v_cost FROM public.product_stock ps
    WHERE ps.company_id=v_t.company_id AND ps.product_id=v_item.product_id AND ps.warehouse_id=v_t.from_warehouse_id FOR UPDATE;
    IF COALESCE(v_avail,0) < v_item.quantity THEN
      SELECT name_ar INTO v_pn FROM public.products WHERE id=v_item.product_id AND company_id=v_t.company_id;
      PERFORM set_config('app.stock_transfer_posting_id','',true);
      RAISE EXCEPTION 'المتاح للصنف "%" في "%" هو (%) والمطلوب (%)', COALESCE(v_pn,''), COALESCE(v_fn,''), trim_scale(COALESCE(v_avail,0)), trim_scale(v_item.quantity);
    END IF;
    IF COALESCE(v_cost,0) <= 0 THEN
      SELECT COALESCE(NULLIF(cost_price,0),NULLIF(purchase_price,0),0) INTO v_cost FROM public.products WHERE id=v_item.product_id AND company_id=v_t.company_id;
    END IF;
    v_cost := COALESCE(v_cost,0);
    PERFORM public.fn_post_inventory_movement(v_t.company_id, v_item.product_id, v_t.from_warehouse_id, v_item.quantity, 'transfer_out', 'stock_transfer', p_transfer_id, v_actor, v_cost);
    PERFORM public.fn_post_inventory_movement(v_t.company_id, v_item.product_id, v_t.to_warehouse_id, v_item.quantity, 'transfer_in', 'stock_transfer', p_transfer_id, v_actor, v_cost);
    v_tot := v_tot + ROUND(v_item.quantity * v_cost, 4);
  END LOOP;
  PERFORM set_config('app.stock_transfer_posting_id','',true);
  IF v_cnt = 0 THEN RAISE EXCEPTION 'لا توجد أصناف في المناقلة'; END IF;
  PERFORM public._fn_post_interbranch_transfer_jes(v_t.company_id, p_transfer_id, v_fb, v_tb, v_fn, v_tn, v_tot, v_actor);
  UPDATE public.stock_transfers SET status='completed', updated_at=now() WHERE id=p_transfer_id;
  RETURN p_transfer_id;
END;
$function$;

-- 4. reverse_stock_transfer
CREATE OR REPLACE FUNCTION public.reverse_stock_transfer(p_transfer_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $function$
DECLARE
  v_uid uuid := auth.uid(); v_t RECORD; v_item RECORD; v_dest numeric;
  v_fb uuid; v_tb uuid; v_rev uuid[];
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'access_denied: يتطلب تسجيل الدخول' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_t FROM public.stock_transfers WHERE id=p_transfer_id FOR UPDATE;
  IF v_t IS NULL THEN RAISE EXCEPTION 'التحويل غير موجود: %', p_transfer_id; END IF;
  PERFORM public.fn_assert_company_access(v_t.company_id);
  PERFORM public.fn_assert_write_role(v_t.company_id, ARRAY['owner','admin','accountant'], 'عكس التحويل المخزني');
  SELECT branch_id INTO v_fb FROM public.warehouses WHERE id=v_t.from_warehouse_id AND company_id=v_t.company_id;
  SELECT branch_id INTO v_tb FROM public.warehouses WHERE id=v_t.to_warehouse_id AND company_id=v_t.company_id;
  IF NOT public.fn_has_all_branch_access(v_t.company_id)
     AND NOT public.user_can_access_branch(v_t.company_id, v_fb)
     AND NOT public.user_can_access_branch(v_t.company_id, v_tb) THEN
    RAISE EXCEPTION 'access_denied: لا تملك صلاحية عكس مناقلة خارج فروعك' USING ERRCODE='42501';
  END IF;
  IF v_t.reversed_at IS NOT NULL OR v_t.status='reversed' THEN RAISE EXCEPTION 'تم عكس هذا التحويل مسبقاً'; END IF;
  IF v_t.status<>'completed' THEN RAISE EXCEPTION 'لا يمكن عكس تحويل غير منفذ'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.fiscal_years WHERE company_id=v_t.company_id AND CURRENT_DATE BETWEEN start_date AND end_date AND COALESCE(is_closed,false)=false) THEN
    RAISE EXCEPTION 'التاريخ يقع خارج سنة مالية مفتوحة';
  END IF;
  PERFORM set_config('app.stock_transfer_posting_id', p_transfer_id::text, true);
  FOR v_item IN
    SELECT product_id, ABS(quantity) AS quantity, unit_cost FROM public.inventory_transactions
    WHERE company_id=v_t.company_id AND reference_type='stock_transfer' AND reference_id=p_transfer_id
      AND transaction_type='transfer_out' AND deleted_at IS NULL
  LOOP
    SELECT GREATEST(0, COALESCE(ps.quantity,0)-GREATEST(0,COALESCE(ps.reserved_quantity,0))-GREATEST(0,COALESCE(ps.damaged_quantity,0)))
    INTO v_dest FROM public.product_stock ps
    WHERE ps.company_id=v_t.company_id AND ps.product_id=v_item.product_id AND ps.warehouse_id=v_t.to_warehouse_id FOR UPDATE;
    IF COALESCE(v_dest,0) < v_item.quantity THEN
      PERFORM set_config('app.stock_transfer_posting_id','',true);
      RAISE EXCEPTION 'المتاح في الوجهة (%) غير كاف لعكس التحويل للصنف (%)', COALESCE(v_dest,0), v_item.product_id;
    END IF;
    PERFORM public.fn_post_inventory_movement(v_t.company_id, v_item.product_id, v_t.to_warehouse_id, v_item.quantity, 'transfer_out', 'stock_transfer_reversal', p_transfer_id, v_uid, v_item.unit_cost);
    PERFORM public.fn_post_inventory_movement(v_t.company_id, v_item.product_id, v_t.from_warehouse_id, v_item.quantity, 'transfer_in', 'stock_transfer_reversal', p_transfer_id, v_uid, v_item.unit_cost);
  END LOOP;
  PERFORM set_config('app.stock_transfer_posting_id','',true);
  v_rev := public.fn_reverse_journal_entries(p_transfer_id, ARRAY['stock_transfer'], 'stock_transfer_reversal', 'قيد عكسي لمناقلة مخزنية - ', v_uid, v_t.company_id);
  UPDATE public.stock_transfers SET status='reversed', reversed_at=now(), updated_at=now() WHERE id=p_transfer_id;
  PERFORM public.audit_write('stock_transfer_reversed','stock_transfers',p_transfer_id,v_t.company_id, jsonb_build_object('reversed_journal_ids',v_rev));
  RETURN jsonb_build_object('success',true,'transfer_id',p_transfer_id,'status','reversed','reversed_journal_ids',v_rev);
END;
$function$;

-- 5. _fn_avail_sellable_stock
CREATE OR REPLACE FUNCTION public._fn_avail_sellable_stock(p_company_id uuid, p_product_id uuid, p_warehouse_id uuid)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
  SELECT COALESCE((
    SELECT GREATEST(0, COALESCE(ps.quantity,0) - GREATEST(0,COALESCE(ps.reserved_quantity,0)) - GREATEST(0,COALESCE(ps.damaged_quantity,0)))
    FROM public.product_stock ps
    WHERE ps.company_id = p_company_id AND ps.product_id = p_product_id AND ps.warehouse_id = p_warehouse_id
  ), 0);
$$;
REVOKE EXECUTE ON FUNCTION public._fn_avail_sellable_stock(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;

-- 6. respond_stock_transfer_request
CREATE OR REPLACE FUNCTION public.respond_stock_transfer_request(
  p_request_id uuid, p_action text, p_review_notes text DEFAULT NULL::text,
  p_user_id uuid DEFAULT NULL::uuid, p_approved_quantity numeric DEFAULT NULL::numeric
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $function$
DECLARE
  v_uid uuid:=auth.uid(); v_st text; v_req record; v_to uuid; v_src boolean;
  v_tid uuid; v_qty numeric; v_rem numeric; v_take numeric; v_av numeric; v_pn text; v_wh record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'access_denied' USING ERRCODE='42501'; END IF;
  IF p_action NOT IN ('approve','reject','cancel') THEN RAISE EXCEPTION 'إجراء غير صالح'; END IF;
  SELECT * INTO v_req FROM public.stock_transfer_requests WHERE id=p_request_id AND status='pending' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الطلب غير موجود أو معالج مسبقاً'; END IF;
  PERFORM public.fn_assert_company_access(v_req.company_id);
  IF p_action IN ('approve','reject') THEN
    PERFORM public.fn_assert_write_role(v_req.company_id, ARRAY['owner','admin','manager','branch_manager','inventory_manager','accountant','warehouse'], 'الرد على طلبات المناقلة');
  ELSE
    PERFORM public.fn_assert_write_role(v_req.company_id, ARRAY['owner','admin','manager','branch_manager','inventory_manager','accountant','warehouse','cashier'], 'إلغاء طلب المناقلة');
  END IF;
  IF NOT public.fn_has_all_branch_access(v_req.company_id) THEN
    IF p_action IN ('approve','reject') AND NOT (v_req.source_branch_id IN (SELECT public.get_auth_branches(v_req.company_id))) THEN RAISE EXCEPTION 'access_denied' USING ERRCODE='42501';
    ELSIF p_action='cancel' AND NOT (v_req.requester_branch_id IN (SELECT public.get_auth_branches(v_req.company_id))) THEN RAISE EXCEPTION 'access_denied' USING ERRCODE='42501'; END IF;
  END IF;
  IF p_action='approve' THEN
    v_qty:=COALESCE(p_approved_quantity,v_req.requested_quantity);
    IF v_qty<=0 THEN RAISE EXCEPTION 'الكمية يجب أن تكون موجبة'; END IF;
    SELECT EXISTS(SELECT 1 FROM public.warehouses WHERE branch_id=v_req.source_branch_id AND company_id=v_req.company_id AND deleted_at IS NULL) INTO v_src;
    SELECT id INTO v_to FROM public.warehouses WHERE branch_id=v_req.requester_branch_id AND company_id=v_req.company_id AND deleted_at IS NULL ORDER BY is_primary DESC, created_at ASC LIMIT 1;
    IF NOT v_src OR v_to IS NULL THEN RAISE EXCEPTION 'تعذر العثور على مستودع نشط'; END IF;
    SELECT COALESCE(SUM(public._fn_avail_sellable_stock(v_req.company_id,v_req.product_id,w.id)),0) INTO v_av
    FROM public.warehouses w WHERE w.branch_id=v_req.source_branch_id AND w.company_id=v_req.company_id AND w.deleted_at IS NULL;
    IF v_av<v_qty THEN
      SELECT name_ar INTO v_pn FROM public.products WHERE id=v_req.product_id AND company_id=v_req.company_id;
      RAISE EXCEPTION 'المتاح للصنف "%" هو (%) والمعتمد (%)', COALESCE(v_pn,''), trim_scale(v_av), trim_scale(v_qty);
    END IF;
    v_rem:=v_qty;
    PERFORM set_config('app.stock_transfer_request_authorized','true',true);
    FOR v_wh IN SELECT w.id AS warehouse_id, public._fn_avail_sellable_stock(v_req.company_id,v_req.product_id,w.id) AS avail_qty
      FROM public.warehouses w JOIN public.product_stock ps ON ps.warehouse_id=w.id AND ps.product_id=v_req.product_id
      WHERE w.branch_id=v_req.source_branch_id AND w.company_id=v_req.company_id AND w.deleted_at IS NULL
        AND public._fn_avail_sellable_stock(v_req.company_id,v_req.product_id,w.id)>0
      ORDER BY w.is_primary DESC, avail_qty DESC, w.created_at ASC FOR UPDATE OF ps LOOP
      EXIT WHEN v_rem<=0;
      v_take:=LEAST(v_rem,v_wh.avail_qty);
      IF v_take<=0 THEN CONTINUE; END IF;
      INSERT INTO public.stock_transfers(company_id,from_warehouse_id,to_warehouse_id,notes,status,created_by)
      VALUES(v_req.company_id,v_wh.warehouse_id,v_to,COALESCE(p_review_notes,'طلب تحويل'),'pending',v_uid) RETURNING id INTO v_tid;
      INSERT INTO public.stock_transfer_items(transfer_id,company_id,product_id,quantity) VALUES(v_tid,v_req.company_id,v_req.product_id,v_take);
      PERFORM public.process_stock_transfer(v_tid);
      v_rem:=v_rem-v_take;
    END LOOP;
    PERFORM set_config('app.stock_transfer_request_authorized','',true);
    IF v_rem>0 THEN RAISE EXCEPTION 'تعذر خصم الكمية الكاملة'; END IF;
    v_st:='completed';
  ELSIF p_action='reject' THEN v_st:='rejected';
  ELSE v_st:='cancelled'; END IF;
  UPDATE public.stock_transfer_requests SET status=v_st, reviewed_by=v_uid, review_notes=p_review_notes, updated_at=now() WHERE id=p_request_id;
END;
$function$;

-- 7. commit_sale_return
CREATE OR REPLACE FUNCTION public.commit_sale_return(
  p_company_id uuid, p_user_id uuid, p_party_id uuid, p_items jsonb,
  p_exchange_rate numeric DEFAULT 1.0, p_currency text DEFAULT 'SAR'::text,
  p_reference_invoice_id uuid DEFAULT NULL::uuid, p_return_reason text DEFAULT NULL::text,
  p_notes text DEFAULT NULL::text, p_branch_id uuid DEFAULT NULL::uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $function$
DECLARE v_res jsonb;
BEGIN
  PERFORM public.fn_assert_company_access(p_company_id);
  PERFORM public.fn_assert_write_role(p_company_id, ARRAY['owner','admin','manager','branch_manager','accountant','cashier'], 'إنشاء مرتجع مبيعات');
  IF p_branch_id IS NOT NULL THEN PERFORM public.fn_assert_branch_access(p_company_id, p_branch_id); END IF;
  v_res := public.process_sales_return(
    p_invoice_id=>p_reference_invoice_id, p_party_id=>p_party_id, p_payment_method=>'credit',
    p_items=>p_items, p_return_reason=>COALESCE(p_return_reason,''), p_status=>'posted',
    p_notes=>COALESCE(p_notes,''), p_issue_date=>CURRENT_DATE, p_currency_code=>p_currency,
    p_exchange_rate=>p_exchange_rate, p_company_id=>p_company_id, p_user_id=>auth.uid(), p_idempotency_key=>NULL
  );
  RETURN jsonb_build_object(
    'id', v_res->>'id', 'invoice_number', v_res->>'invoice_number',
    'total_base', (v_res->>'total_amount')::numeric,
    'total_document_amount', (v_res->>'total_document_amount')::numeric,
    'currency', v_res->>'currency_code', 'status', 'posted'
  );
END;
$function$;

-- 8. RLS & anon execute revokes
ALTER POLICY stock_transfers_delete ON public.stock_transfers
USING (
  company_id IN (SELECT public.get_auth_companies())
  AND (
    public.fn_has_all_branch_access(company_id)
    OR EXISTS (
      SELECT 1 FROM public.warehouses w
      WHERE w.id IN (stock_transfers.from_warehouse_id, stock_transfers.to_warehouse_id)
        AND w.company_id = stock_transfers.company_id
        AND w.branch_id IN (SELECT public.get_auth_branches(stock_transfers.company_id))
    )
  )
);

DO $$
DECLARE v_sig text;
BEGIN
  FOR v_sig IN
    SELECT p.oid::regprocedure::text FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname IN (
      'fn_enforce_journal_line_accounting_policy',
      'fn_guard_frozen_internal_party_invoice',
      'guard_auto_mapped_purchase_invoice_party',
      'guard_auto_mapped_sales_invoice_customer'
    )
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', v_sig);
  END LOOP;
END $$;

-- 9. fn_guard_invoice_d2_invariants
CREATE OR REPLACE FUNCTION public.fn_guard_invoice_d2_invariants()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $function$
DECLARE
  v_orig record; v_prev_ret numeric := 0;
BEGIN
  IF NEW.deleted_at IS NOT NULL OR NEW.status IN ('void','cancelled') THEN RETURN NEW; END IF;
  IF NEW.type IN ('sale','purchase','sale_return','purchase_return') THEN
    IF COALESCE(NEW.tax_amount, 0) < 0 OR COALESCE(NEW.discount_amount, 0) < 0 THEN
      RAISE EXCEPTION 'الضريبة أو الخصم لا يمكن أن يكون قيمة سالبة' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF TG_OP = 'INSERT' AND NEW.type = 'purchase_return' THEN
    PERFORM public.fn_assert_write_role(NEW.company_id, ARRAY['owner','admin','manager','branch_manager','accountant','warehouse'], 'إنشاء مرتجع مشتريات');
  END IF;
  IF NEW.type IN ('sale_return','return_sale') THEN
    IF TG_OP = 'INSERT' THEN
      PERFORM public.fn_assert_write_role(NEW.company_id, ARRAY['owner','admin','manager','branch_manager','accountant','cashier'], 'إنشاء مرتجع مبيعات');
    END IF;
    IF NEW.reference_invoice_id IS NOT NULL AND COALESCE(NEW.total_amount, 0) > 0
       AND (TG_OP = 'INSERT' OR NEW.total_amount IS DISTINCT FROM OLD.total_amount OR NEW.currency_code IS DISTINCT FROM OLD.currency_code OR NEW.reference_invoice_id IS DISTINCT FROM OLD.reference_invoice_id) THEN
      SELECT currency_code, COALESCE(total_amount, 0) AS total_amount INTO v_orig
      FROM public.invoices WHERE id = NEW.reference_invoice_id AND company_id = NEW.company_id;
      IF FOUND THEN
        IF UPPER(TRIM(COALESCE(NEW.currency_code,'SAR'))) <> UPPER(TRIM(COALESCE(v_orig.currency_code,'SAR'))) THEN
          RAISE EXCEPTION 'عملة المرتجع (%) يجب أن تطابق عملة الفاتورة الأصلية (%)', NEW.currency_code, v_orig.currency_code USING ERRCODE = '23514';
        END IF;
        IF v_orig.total_amount > 0 THEN
          SELECT COALESCE(SUM(total_amount), 0) INTO v_prev_ret
          FROM public.invoices
          WHERE company_id = NEW.company_id AND reference_invoice_id = NEW.reference_invoice_id
            AND type IN ('sale_return','return_sale') AND status NOT IN ('void','cancelled')
            AND deleted_at IS NULL AND id <> NEW.id;
          IF (v_prev_ret + NEW.total_amount) > (v_orig.total_amount + 0.05) THEN
            RAISE EXCEPTION 'قيمة المرتجع التراكمية (% ر.س) تتجاوز إجمالي الفاتورة الأصلية (% ر.س)',
              ROUND(v_prev_ret + NEW.total_amount, 2), ROUND(v_orig.total_amount, 2) USING ERRCODE = '23514';
          END IF;
        END IF;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.fn_guard_invoice_d2_invariants() FROM PUBLIC, anon;

CREATE OR REPLACE TRIGGER trg_guard_invoice_d2_invariants
  BEFORE INSERT OR UPDATE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.fn_guard_invoice_d2_invariants();

-- 10. fn_guard_purchase_warehouse_branch
CREATE OR REPLACE FUNCTION public.fn_guard_purchase_warehouse_branch()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $function$
DECLARE v_wh_branch uuid;
BEGIN
  IF NEW.transaction_type IN ('purchase', 'purchase_return')
     AND auth.uid() IS NOT NULL
     AND NEW.warehouse_id IS NOT NULL THEN
    SELECT branch_id INTO v_wh_branch
    FROM public.warehouses
    WHERE id = NEW.warehouse_id AND company_id = NEW.company_id AND deleted_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'المستودع المحدد غير موجود أو لا يتبع هذه المنشأة' USING ERRCODE = '22023';
    END IF;
    PERFORM public.fn_assert_branch_access(NEW.company_id, v_wh_branch);
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.fn_guard_purchase_warehouse_branch() FROM PUBLIC, anon;

CREATE OR REPLACE TRIGGER trg_guard_purchase_warehouse_branch
  BEFORE INSERT ON public.inventory_transactions
  FOR EACH ROW EXECUTE FUNCTION public.fn_guard_purchase_warehouse_branch();

-- 11. fn_guard_transfer_write_roles
CREATE OR REPLACE FUNCTION public.fn_guard_transfer_write_roles()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'stock_transfers' AND TG_OP = 'INSERT' THEN
    PERFORM public.fn_assert_write_role(NEW.company_id, ARRAY['owner','admin','manager','branch_manager','inventory_manager','accountant','warehouse'], 'إنشاء مناقلة مخزنية');
  ELSIF TG_TABLE_NAME = 'stock_transfer_requests' AND TG_OP = 'UPDATE' AND OLD.status = 'pending' AND NEW.status IN ('completed','approved','rejected') THEN
    PERFORM public.fn_assert_write_role(NEW.company_id, ARRAY['owner','admin','manager','branch_manager','inventory_manager','accountant','warehouse'], 'اعتماد أو رفض طلب مناقلة');
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.fn_guard_transfer_write_roles() FROM PUBLIC, anon;

CREATE OR REPLACE TRIGGER trg_guard_stock_transfers_role
  BEFORE INSERT ON public.stock_transfers
  FOR EACH ROW EXECUTE FUNCTION public.fn_guard_transfer_write_roles();

CREATE OR REPLACE TRIGGER trg_guard_transfer_requests_role
  BEFORE UPDATE ON public.stock_transfer_requests
  FOR EACH ROW EXECUTE FUNCTION public.fn_guard_transfer_write_roles();

-- 12. fn_guard_invoice_edit_vs_returns (prevents editing currency/reducing total below posted returns)
CREATE OR REPLACE FUNCTION public.fn_guard_invoice_edit_vs_returns()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $function$
DECLARE
  v_prev_ret numeric := 0; v_diff_curr boolean := false;
BEGIN
  IF NEW.deleted_at IS NOT NULL OR NEW.status IN ('void','cancelled') THEN RETURN NEW; END IF;
  IF NEW.type IN ('sale','purchase')
     AND (NEW.currency_code IS DISTINCT FROM OLD.currency_code OR NEW.total_amount IS DISTINCT FROM OLD.total_amount) THEN
    SELECT COALESCE(SUM(r.total_amount),0),
           BOOL_OR(UPPER(TRIM(COALESCE(r.currency_code,'SAR'))) <> UPPER(TRIM(COALESCE(NEW.currency_code,'SAR'))))
    INTO v_prev_ret, v_diff_curr
    FROM public.invoices r
    WHERE r.company_id = NEW.company_id AND r.reference_invoice_id = NEW.id
      AND r.type IN ('sale_return','return_sale','purchase_return')
      AND r.status NOT IN ('void','cancelled') AND r.deleted_at IS NULL;
    IF v_prev_ret > 0 THEN
      IF COALESCE(v_diff_curr, false) THEN
        RAISE EXCEPTION 'لا يمكن تغيير عملة الفاتورة لوجود مرتجعات مرحّلة بعملة مختلفة' USING ERRCODE = '23514';
      END IF;
      IF COALESCE(NEW.total_amount,0) + 0.05 < v_prev_ret THEN
        RAISE EXCEPTION 'لا يمكن خفض إجمالي الفاتورة (% ر.س) لأقل من قيمة المرتجعات المرحلة (% ر.س)', ROUND(COALESCE(NEW.total_amount,0),2), ROUND(v_prev_ret,2) USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.fn_guard_invoice_edit_vs_returns() FROM PUBLIC, anon;

CREATE OR REPLACE TRIGGER trg_guard_invoice_edit_vs_returns
  BEFORE UPDATE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.fn_guard_invoice_edit_vs_returns();

-- 13. product_stock_wac_backup_d2 (populated with 11,987 rows pending UPDATE in SQL Editor)
CREATE TABLE IF NOT EXISTS internal_accounting.product_stock_wac_backup_d2 (
  company_id uuid NOT NULL,
  product_id uuid NOT NULL,
  warehouse_id uuid NOT NULL,
  old_wac numeric,
  new_wac numeric,
  source_field text,
  backed_up_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, product_id, warehouse_id)
);
ALTER TABLE internal_accounting.product_stock_wac_backup_d2 ENABLE ROW LEVEL SECURITY;
