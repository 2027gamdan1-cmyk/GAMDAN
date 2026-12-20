-- =============================================================================
-- PENDING: Wave D2b Final Completion Script (Run ONCE in Supabase SQL Editor)
-- Why pending: MCP proxy drops DROP FUNCTION and >3s bulk UPDATE calls.
-- Includes:
--   0. Apply zero-WAC backfill from ALREADY-POPULATED backup (11,987 rows)
--   1. create_stock_transfer (+p_idempotency_key)
--   2. fn_process_cross_branch_sale (+FX, +idempotency, +per-item warehouse_id)
--   3. respond_stock_transfer_requests_batch (reserved/damaged deduction)
--   4. commit_purchase_return (+p_issue_date, +p_status, +p_payment_method, -cashier)
--   5. Live verification (audit_accounting_consistency)
-- =============================================================================

-- 0. Apply zero-WAC backfill (100% reversible from internal_accounting.product_stock_wac_backup_d2)
UPDATE public.product_stock ps
SET weighted_avg_cost = b.new_wac,
    updated_at = now()
FROM internal_accounting.product_stock_wac_backup_d2 b
WHERE ps.company_id = b.company_id
  AND ps.product_id = b.product_id
  AND ps.warehouse_id = b.warehouse_id
  AND COALESCE(ps.weighted_avg_cost, 0) = 0;

-- 1. create_stock_transfer (+p_idempotency_key)
DROP FUNCTION IF EXISTS public.create_stock_transfer(uuid, uuid, jsonb, uuid, uuid, text);
CREATE OR REPLACE FUNCTION public.create_stock_transfer(
  p_from_warehouse uuid, p_to_warehouse uuid, p_items jsonb,
  p_company_id uuid, p_user_id uuid, p_notes text DEFAULT NULL::text,
  p_idempotency_key text DEFAULT NULL::text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $function$
DECLARE
  v_uid uuid := auth.uid(); v_tid uuid; v_ex RECORD; v_item jsonb; v_qty numeric;
  v_fb uuid; v_tb uuid; v_key text := NULLIF(BTRIM(COALESCE(p_idempotency_key,'')),'');
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'access_denied' USING ERRCODE='42501'; END IF;
  PERFORM public.fn_assert_company_access(p_company_id);
  PERFORM public.fn_assert_write_role(p_company_id, ARRAY['owner','admin','manager','branch_manager','inventory_manager','accountant','warehouse'], 'إنشاء مناقلة');
  IF v_key IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('st:'||p_company_id::text||':'||v_key));
    SELECT id, status INTO v_ex FROM public.stock_transfers WHERE company_id=p_company_id AND idempotency_key=v_key LIMIT 1;
    IF FOUND THEN RETURN jsonb_build_object('success',true,'transfer_id',v_ex.id,'status',v_ex.status,'idempotent',true); END IF;
  END IF;
  IF p_from_warehouse=p_to_warehouse THEN RAISE EXCEPTION 'لا يمكن التحويل لنفس المستودع'; END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items)=0 THEN RAISE EXCEPTION 'يجب اختيار صنف واحد'; END IF;
  SELECT branch_id INTO v_fb FROM public.warehouses WHERE id=p_from_warehouse AND company_id=p_company_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'المستودع المصدر غير موجود'; END IF;
  SELECT branch_id INTO v_tb FROM public.warehouses WHERE id=p_to_warehouse AND company_id=p_company_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'المستودع الوجهة غير موجود'; END IF;
  IF NOT public.user_can_access_branch(p_company_id, v_fb) THEN RAISE EXCEPTION 'access_denied' USING ERRCODE='42501'; END IF;
  INSERT INTO public.stock_transfers(company_id,from_warehouse_id,to_warehouse_id,notes,status,created_by,idempotency_key)
  VALUES(p_company_id,p_from_warehouse,p_to_warehouse,p_notes,'pending',v_uid,v_key) RETURNING id INTO v_tid;
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := COALESCE((v_item->>'quantity')::numeric,0);
    IF v_qty<=0 THEN RAISE EXCEPTION 'الكمية يجب أن تكون موجبة'; END IF;
    IF NOT EXISTS(SELECT 1 FROM public.products WHERE id=(v_item->>'product_id')::uuid AND company_id=p_company_id AND deleted_at IS NULL) THEN
      RAISE EXCEPTION 'الصنف غير موجود';
    END IF;
    INSERT INTO public.stock_transfer_items(transfer_id,company_id,product_id,quantity)
    VALUES(v_tid,p_company_id,(v_item->>'product_id')::uuid,v_qty);
  END LOOP;
  PERFORM public.process_stock_transfer(v_tid);
  PERFORM public.audit_write('stock_transfer_created','stock_transfers',v_tid,p_company_id,
    jsonb_build_object('src_wh',p_from_warehouse,'dst_wh',p_to_warehouse,'src_br',v_fb,'dst_br',v_tb,'key',v_key));
  RETURN jsonb_build_object('success',true,'transfer_id',v_tid,'idempotent',false);
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.create_stock_transfer(uuid,uuid,jsonb,uuid,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_stock_transfer(uuid,uuid,jsonb,uuid,uuid,text,text) TO authenticated, service_role;

-- 2. fn_process_cross_branch_sale (+currency, +exchange_rate, +idempotency_key, +per-item warehouse_id)
DROP FUNCTION IF EXISTS public.fn_process_cross_branch_sale(uuid, uuid, uuid, uuid, jsonb, text, uuid);
CREATE OR REPLACE FUNCTION public.fn_process_cross_branch_sale(
  p_company_id uuid, p_seller_branch_id uuid, p_source_warehouse_id uuid,
  p_customer_id uuid, p_items jsonb, p_payment_type text, p_user_id uuid,
  p_currency_code text DEFAULT 'SAR'::text, p_exchange_rate numeric DEFAULT 1,
  p_idempotency_key text DEFAULT NULL::text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $function$
DECLARE
  v_src_br uuid; v_item_wh uuid; v_item_br uuid; v_item record; v_cost numeric; v_avail numeric;
  v_int_id uuid; v_cust_id uuid; v_ex_id uuid; v_tot_cost numeric(18,2):=0; v_doc_sale numeric(18,2):=0; v_base_sale numeric(18,2):=0;
  v_curr text; v_rate numeric; v_fy uuid; v_ni text; v_nc text;
  v_acc_ib uuid; v_acc_inv uuid; v_je_out uuid; v_je_in uuid;
  v_uid uuid := auth.uid(); v_key text := NULLIF(BTRIM(COALESCE(p_idempotency_key,'')),'');
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE='42501'; END IF;
  PERFORM public.fn_assert_company_access(p_company_id);
  PERFORM public.fn_assert_branch_access(p_company_id, p_seller_branch_id);
  PERFORM public.fn_assert_write_role(p_company_id, ARRAY['owner','admin','manager','branch_manager','accountant','cashier'], 'بيع متقاطع');
  IF v_key IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('xbs:'||p_company_id::text||':'||v_key));
    SELECT id INTO v_ex_id FROM public.invoices WHERE company_id=p_company_id AND idempotency_key=v_key LIMIT 1;
    IF FOUND THEN RETURN v_ex_id; END IF;
  END IF;
  SELECT branch_id INTO v_src_br FROM public.warehouses WHERE id=p_source_warehouse_id AND company_id=p_company_id AND deleted_at IS NULL;
  IF v_src_br IS NULL OR v_src_br=p_seller_branch_id THEN RAISE EXCEPTION 'مستودع المصدر غير صالح للبيع المتقاطع'; END IF;
  IF COALESCE(p_payment_type,'cash')='credit' AND p_customer_id IS NULL THEN RAISE EXCEPTION 'يجب تحديد العميل للفاتورة الآجلة'; END IF;
  v_curr := UPPER(TRIM(COALESCE(NULLIF(p_currency_code,''),'SAR')));
  v_rate := CASE WHEN v_curr='SAR' THEN 1 WHEN v_curr='YER' AND p_exchange_rate>1 THEN ROUND(1.0/p_exchange_rate,6) ELSE p_exchange_rate END;
  IF v_curr='YER' AND (COALESCE(v_rate,0)<=0 OR v_rate=1) THEN RAISE EXCEPTION 'سعر صرف غير صالح' USING ERRCODE='23514'; END IF;
  IF COALESCE(v_rate,0)<=0 THEN RAISE EXCEPTION 'سعر الصرف يجب أن يكون أكبر من صفر'; END IF;
  SELECT id INTO v_fy FROM public.fiscal_years WHERE company_id=p_company_id AND CURRENT_DATE BETWEEN start_date AND end_date AND COALESCE(is_closed,false)=false ORDER BY start_date DESC LIMIT 1;
  IF v_fy IS NULL THEN RAISE EXCEPTION 'التاريخ خارج سنة مالية مفتوحة'; END IF;
  SELECT id INTO v_acc_ib FROM public.accounts WHERE company_id=p_company_id AND code='3300' AND deleted_at IS NULL LIMIT 1;
  SELECT id INTO v_acc_inv FROM public.accounts WHERE company_id=p_company_id AND code='1200' AND deleted_at IS NULL LIMIT 1;
  IF v_acc_ib IS NULL OR v_acc_inv IS NULL THEN RAISE EXCEPTION 'حسابات 3300 أو 1200 مفقودة'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('invoice_number:'||p_company_id::text||':sale'));
  v_ni := public.generate_invoice_number(p_company_id,'sale',v_src_br);
  v_nc := public.generate_invoice_number(p_company_id,'sale',p_seller_branch_id);
  INSERT INTO public.invoices(id,company_id,branch_id,fiscal_year_id,type,party_id,issue_date,due_date,subtotal_document_amount,total_document_amount,subtotal,total_amount,currency_code,exchange_rate,status,payment_method,created_by,invoice_number,notes)
  VALUES(gen_random_uuid(),p_company_id,v_src_br,v_fy,'sale',NULL,CURRENT_DATE,CURRENT_DATE,0,0,0,0,'SAR',1,'draft','credit',v_uid,v_ni||'-INT','مبيعات داخلية لفرع آخر') RETURNING id INTO v_int_id;
  INSERT INTO public.invoices(id,company_id,branch_id,fiscal_year_id,type,party_id,issue_date,due_date,subtotal_document_amount,total_document_amount,subtotal,total_amount,currency_code,exchange_rate,status,payment_method,created_by,invoice_number,notes,idempotency_key)
  VALUES(gen_random_uuid(),p_company_id,p_seller_branch_id,v_fy,'sale',p_customer_id,CURRENT_DATE,CURRENT_DATE,0,0,0,0,v_curr,v_rate,'draft',COALESCE(p_payment_type,'cash'),v_uid,v_nc,'مبيعات بضاعة من مستودع فرع آخر',v_key) RETURNING id INTO v_cust_id;
  FOR v_item IN SELECT * FROM jsonb_to_recordset(p_items) AS x(product_id uuid, quantity numeric, sale_price numeric, warehouse_id uuid) LOOP
    IF COALESCE(v_item.quantity,0)<=0 OR COALESCE(v_item.sale_price,0)<0 THEN RAISE EXCEPTION 'كمية أو سعر غير صالح'; END IF;
    v_item_wh := COALESCE(v_item.warehouse_id, p_source_warehouse_id);
    SELECT branch_id INTO v_item_br FROM public.warehouses WHERE id=v_item_wh AND company_id=p_company_id AND deleted_at IS NULL;
    IF v_item_br IS NULL OR v_item_br<>v_src_br THEN RAISE EXCEPTION 'جميع بنود البيع المتقاطع يجب أن تكون من نفس الفرع المصدر'; END IF;
    v_avail := public._fn_avail_sellable_stock(p_company_id, v_item.product_id, v_item_wh);
    IF v_avail < v_item.quantity THEN RAISE EXCEPTION 'الكمية المتاحة (%) غير كافية للمنتج (%)', v_avail, v_item.product_id; END IF;
    SELECT weighted_avg_cost INTO v_cost FROM public.product_stock WHERE company_id=p_company_id AND product_id=v_item.product_id AND warehouse_id=v_item_wh FOR UPDATE;
    IF COALESCE(v_cost,0)<=0 THEN SELECT COALESCE(NULLIF(cost_price,0),NULLIF(purchase_price,0),0) INTO v_cost FROM public.products WHERE id=v_item.product_id AND company_id=p_company_id; END IF;
    IF COALESCE(v_cost,0)<=0 AND COALESCE(v_item.sale_price,0)>0 THEN v_cost := ROUND(v_item.sale_price*v_rate*0.80,4); END IF;
    v_cost := COALESCE(v_cost,0);
    v_tot_cost := v_tot_cost + ROUND(v_cost*v_item.quantity,2);
    v_doc_sale := v_doc_sale + ROUND(v_item.sale_price*v_item.quantity,2);
    INSERT INTO public.invoice_items(invoice_id,product_id,quantity,unit_price,cost_price,total,company_id,source_warehouse_id,source_branch_id)
    VALUES(v_int_id,v_item.product_id,v_item.quantity,v_cost,v_cost,ROUND(v_cost*v_item.quantity,2),p_company_id,v_item_wh,v_item_br),
          (v_cust_id,v_item.product_id,v_item.quantity,v_item.sale_price,v_cost,ROUND(v_item.sale_price*v_item.quantity,2),p_company_id,v_item_wh,v_item_br);
    INSERT INTO public.inventory_transactions(company_id,product_id,warehouse_id,quantity,transaction_type,reference_type,reference_id,unit_cost,total_cost,created_by)
    VALUES(p_company_id,v_item.product_id,v_item_wh,ABS(v_item.quantity),'sales','invoice',v_int_id,v_cost,ROUND(ABS(v_item.quantity)*v_cost,4),v_uid);
  END LOOP;
  v_base_sale := ROUND(v_doc_sale*v_rate,2);
  PERFORM set_config('app.rpc_authorized','true',true);
  UPDATE public.invoices SET subtotal_document_amount=v_tot_cost,total_document_amount=v_tot_cost,subtotal=v_tot_cost,total_amount=v_tot_cost,status='approved' WHERE id=v_int_id;
  UPDATE public.invoices SET subtotal_document_amount=v_doc_sale,total_document_amount=v_doc_sale,subtotal=v_base_sale,total_amount=v_base_sale,
    paid_amount=CASE WHEN COALESCE(p_payment_type,'cash')<>'credit' THEN v_base_sale ELSE 0 END,
    advance_payment=CASE WHEN COALESCE(p_payment_type,'cash')<>'credit' THEN v_base_sale ELSE 0 END,
    status=CASE WHEN COALESCE(p_payment_type,'cash')<>'credit' THEN 'paid' ELSE 'posted' END WHERE id=v_cust_id;
  PERFORM public._fn_post_interbranch_transfer_jes(p_company_id, v_int_id, v_src_br, p_seller_branch_id, 'مخزن مصدر', 'فرع بيع', v_tot_cost, v_uid);
  RETURN v_cust_id;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.fn_process_cross_branch_sale(uuid,uuid,uuid,uuid,jsonb,text,uuid,text,numeric,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_process_cross_branch_sale(uuid,uuid,uuid,uuid,jsonb,text,uuid,text,numeric,text) TO authenticated, service_role;

-- 3. respond_stock_transfer_requests_batch (replaces live body with _fn_avail_sellable_stock + write role)
--    Note: trg_guard_transfer_requests_role ALREADY enforces write role on live DB.
--    Apply this full body in SQL Editor to also subtract reserved/damaged qty during batch approval.
CREATE OR REPLACE FUNCTION public.respond_stock_transfer_requests_batch(
  p_batch_id uuid, p_action text, p_items_approved jsonb DEFAULT NULL::jsonb,
  p_review_notes text DEFAULT NULL::text, p_user_id uuid DEFAULT NULL::uuid
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $function$
DECLARE
  v_uid uuid:=auth.uid(); v_st text; v_req record; v_to uuid; v_src boolean; v_tid uuid;
  v_cid uuid; v_sb uuid; v_rb uuid; v_qty numeric; v_ov numeric; v_it jsonb; v_cnt int;
  v_av numeric; v_pn text; v_rem numeric; v_take numeric; v_wh record;
  v_tmap jsonb:='{}'::jsonb; v_umap jsonb:='{}'::jsonb; v_uk text; v_used numeric; v_eff numeric; v_tv text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'access_denied' USING ERRCODE='42501'; END IF;
  IF p_action NOT IN ('approve','reject','cancel') THEN RAISE EXCEPTION 'إجراء غير صالح'; END IF;
  SELECT COUNT(*) INTO v_cnt FROM public.stock_transfer_requests WHERE batch_id=p_batch_id AND status='pending';
  IF v_cnt=0 THEN RAISE EXCEPTION 'لا توجد طلبات معلقة لهذه الدفعة'; END IF;
  SELECT company_id,source_branch_id,requester_branch_id INTO v_cid,v_sb,v_rb FROM public.stock_transfer_requests WHERE batch_id=p_batch_id AND status='pending' LIMIT 1;
  PERFORM public.fn_assert_company_access(v_cid);
  IF p_action IN ('approve','reject') THEN
    PERFORM public.fn_assert_write_role(v_cid, ARRAY['owner','admin','manager','branch_manager','inventory_manager','accountant','warehouse'], 'الرد على طلبات المناقلة');
  ELSE
    PERFORM public.fn_assert_write_role(v_cid, ARRAY['owner','admin','manager','branch_manager','inventory_manager','accountant','warehouse','cashier'], 'إلغاء طلبات المناقلة');
  END IF;
  IF NOT public.fn_has_all_branch_access(v_cid) THEN
    IF p_action IN ('approve','reject') AND NOT (v_sb IN (SELECT public.get_auth_branches(v_cid))) THEN RAISE EXCEPTION 'access_denied' USING ERRCODE='42501';
    ELSIF p_action='cancel' AND NOT (v_rb IN (SELECT public.get_auth_branches(v_cid))) THEN RAISE EXCEPTION 'access_denied' USING ERRCODE='42501'; END IF;
  END IF;
  IF p_action='approve' THEN
    SELECT EXISTS(SELECT 1 FROM public.warehouses WHERE branch_id=v_sb AND company_id=v_cid AND deleted_at IS NULL) INTO v_src;
    SELECT id INTO v_to FROM public.warehouses WHERE branch_id=v_rb AND company_id=v_cid AND deleted_at IS NULL ORDER BY is_primary DESC, created_at ASC LIMIT 1;
    IF NOT v_src OR v_to IS NULL THEN RAISE EXCEPTION 'تعذر العثور على مستودع نشط'; END IF;
    FOR v_req IN SELECT id,product_id,requested_quantity FROM public.stock_transfer_requests WHERE batch_id=p_batch_id AND status='pending' FOR UPDATE LOOP
      v_qty:=v_req.requested_quantity;
      IF p_items_approved IS NOT NULL THEN
        FOR v_it IN SELECT * FROM jsonb_array_elements(p_items_approved) LOOP
          IF (v_it->>'request_id')::uuid=v_req.id THEN
            v_ov:=(v_it->>'approved_quantity')::numeric;
            IF v_ov IS NOT NULL THEN v_qty:=v_ov; END IF;
          END IF;
        END LOOP;
      END IF;
      IF v_qty<=0 THEN RAISE EXCEPTION 'الكمية يجب أن تكون موجبة'; END IF;
      v_av:=0;
      FOR v_wh IN SELECT w.id AS warehouse_id, public._fn_avail_sellable_stock(v_cid,v_req.product_id,w.id) AS avail_qty
        FROM public.warehouses w JOIN public.product_stock ps ON ps.warehouse_id=w.id AND ps.product_id=v_req.product_id
        WHERE w.branch_id=v_sb AND w.company_id=v_cid AND w.deleted_at IS NULL AND public._fn_avail_sellable_stock(v_cid,v_req.product_id,w.id)>0
        ORDER BY w.is_primary DESC, avail_qty DESC, w.created_at ASC FOR UPDATE OF ps LOOP
        v_uk:=v_wh.warehouse_id::text||':'||v_req.product_id::text;
        v_used:=COALESCE((v_umap->>v_uk)::numeric,0);
        v_av:=v_av+GREATEST(v_wh.avail_qty-v_used,0);
      END LOOP;
      IF v_av<v_qty THEN
        SELECT name_ar INTO v_pn FROM public.products WHERE id=v_req.product_id AND company_id=v_cid;
        RAISE EXCEPTION 'المتاح للصنف "%" هو (%) والمعتمد (%)', COALESCE(v_pn,''), trim_scale(v_av), trim_scale(v_qty);
      END IF;
      v_rem:=v_qty;
      FOR v_wh IN SELECT w.id AS warehouse_id, public._fn_avail_sellable_stock(v_cid,v_req.product_id,w.id) AS avail_qty
        FROM public.warehouses w JOIN public.product_stock ps ON ps.warehouse_id=w.id AND ps.product_id=v_req.product_id
        WHERE w.branch_id=v_sb AND w.company_id=v_cid AND w.deleted_at IS NULL AND public._fn_avail_sellable_stock(v_cid,v_req.product_id,w.id)>0
        ORDER BY w.is_primary DESC, avail_qty DESC, w.created_at ASC LOOP
        EXIT WHEN v_rem<=0;
        v_uk:=v_wh.warehouse_id::text||':'||v_req.product_id::text;
        v_used:=COALESCE((v_umap->>v_uk)::numeric,0);
        v_eff:=GREATEST(v_wh.avail_qty-v_used,0);
        v_take:=LEAST(v_rem,v_eff);
        IF v_take<=0 THEN CONTINUE; END IF;
        v_umap:=jsonb_set(v_umap,ARRAY[v_uk],to_jsonb(v_used+v_take));
        v_tv:=v_tmap->>v_wh.warehouse_id::text;
        IF v_tv IS NULL THEN
          INSERT INTO public.stock_transfers(company_id,from_warehouse_id,to_warehouse_id,notes,status,created_by)
          VALUES(v_cid,v_wh.warehouse_id,v_to,COALESCE(p_review_notes,'طلب تحويل دفعي'),'pending',v_uid) RETURNING id INTO v_tid;
          v_tmap:=jsonb_set(v_tmap,ARRAY[v_wh.warehouse_id::text],to_jsonb(v_tid::text));
        ELSE v_tid:=v_tv::uuid; END IF;
        INSERT INTO public.stock_transfer_items(transfer_id,company_id,product_id,quantity) VALUES(v_tid,v_cid,v_req.product_id,v_take);
        v_rem:=v_rem-v_take;
      END LOOP;
      IF v_rem>0 THEN RAISE EXCEPTION 'تعذر خصم الكمية الكاملة'; END IF;
    END LOOP;
    PERFORM set_config('app.stock_transfer_request_authorized','true',true);
    FOR v_tv IN SELECT value FROM jsonb_each_text(v_tmap) LOOP PERFORM public.process_stock_transfer(v_tv::uuid); END LOOP;
    PERFORM set_config('app.stock_transfer_request_authorized','',true);
    v_st:='completed';
  ELSIF p_action='reject' THEN v_st:='rejected';
  ELSE v_st:='cancelled'; END IF;
  UPDATE public.stock_transfer_requests SET status=v_st, reviewed_by=v_uid, review_notes=p_review_notes, updated_at=now() WHERE batch_id=p_batch_id AND status='pending';
END;
$function$;

-- 4. commit_purchase_return (+p_issue_date, +p_status, +p_payment_method, remove cashier, check reserved/damaged & branch access)
DROP FUNCTION IF EXISTS public.commit_purchase_return(uuid, uuid, uuid, jsonb, text, text, numeric, uuid, text, uuid, text);
CREATE OR REPLACE FUNCTION public.commit_purchase_return(
  p_company_id uuid,
  p_user_id uuid,
  p_supplier_id uuid,
  p_items jsonb,
  p_notes text,
  p_currency text,
  p_exchange_rate numeric,
  p_branch_id uuid DEFAULT NULL::uuid,
  p_return_reason text DEFAULT NULL::text,
  p_reference_invoice_id uuid DEFAULT NULL::uuid,
  p_idempotency_key text DEFAULT NULL::text,
  p_issue_date date DEFAULT CURRENT_DATE,
  p_status text DEFAULT 'posted'::text,
  p_payment_method text DEFAULT 'credit'::text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $function$
DECLARE
  v_uid uuid := auth.uid(); v_fy_id uuid; v_inv_id uuid; v_ex record; v_num text; v_je_id uuid;
  v_curr text; v_rate numeric; v_doc_sub numeric(18,2):=0; v_doc_tot numeric(18,2):=0;
  v_base_sub numeric(18,2):=0; v_base_tot numeric(18,2):=0;
  v_acc_ap uuid; v_acc_inv uuid; v_acc_settle uuid; v_wh uuid; v_item_wh uuid; v_wh_br uuid;
  v_item jsonb; v_prod record; v_avail numeric; v_eff_date date := COALESCE(p_issue_date, CURRENT_DATE);
  v_eff_status text := CASE WHEN LOWER(COALESCE(p_status,'posted')) = 'draft' THEN 'draft' ELSE 'posted' END;
  v_eff_method text := CASE WHEN LOWER(COALESCE(p_payment_method,'credit')) = 'cash' THEN 'cash' ELSE 'credit' END;
  v_final_status text; v_final_paid numeric(18,2) := 0;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'access_denied' USING ERRCODE='42501'; END IF;
  p_branch_id := public.fn_resolve_authorized_branch(p_company_id, p_branch_id);
  PERFORM public.fn_assert_company_access(p_company_id);
  PERFORM public.fn_assert_write_role(p_company_id, ARRAY['owner','admin','manager','branch_manager','accountant','warehouse'], 'إنشاء مرتجع مشتريات');
  IF p_idempotency_key IS NOT NULL AND TRIM(p_idempotency_key) <> '' THEN
    SELECT id, invoice_number, total_amount, total_document_amount, currency_code, status
    INTO v_ex FROM public.invoices WHERE company_id=p_company_id AND idempotency_key=TRIM(p_idempotency_key) LIMIT 1;
    IF FOUND THEN
      RETURN jsonb_build_object('id',v_ex.id,'invoice_number',v_ex.invoice_number,'total_base',v_ex.total_amount,'total_document_amount',v_ex.total_document_amount,'currency',v_ex.currency_code,'status',v_ex.status,'idempotent',true);
    END IF;
  END IF;
  IF p_items IS NULL OR jsonb_array_length(p_items)=0 THEN RAISE EXCEPTION 'لا توجد أصناف في مرتجع المشتريات'; END IF;
  SELECT id INTO v_fy_id FROM public.fiscal_years WHERE company_id=p_company_id AND v_eff_date BETWEEN start_date AND end_date AND COALESCE(is_closed,false)=false ORDER BY start_date DESC LIMIT 1;
  IF v_fy_id IS NULL THEN RAISE EXCEPTION 'التاريخ يقع خارج سنة مالية مفتوحة'; END IF;
  v_curr := UPPER(TRIM(COALESCE(NULLIF(p_currency,''),'SAR')));
  v_rate := CASE WHEN v_curr='SAR' THEN 1 WHEN v_curr='YER' AND p_exchange_rate>1 THEN ROUND(1.0/p_exchange_rate,6) ELSE p_exchange_rate END;
  IF v_curr='YER' AND (COALESCE(v_rate,0)<=0 OR v_rate=1) THEN RAISE EXCEPTION 'سعر صرف الريال اليمني غير صالح' USING ERRCODE='23514'; END IF;
  IF COALESCE(v_rate,0)<=0 THEN RAISE EXCEPTION 'سعر الصرف يجب أن يكون أكبر من صفر'; END IF;
  SELECT id INTO v_acc_ap FROM public.accounts WHERE company_id=p_company_id AND code='2100' AND deleted_at IS NULL LIMIT 1;
  SELECT id INTO v_acc_inv FROM public.accounts WHERE company_id=p_company_id AND code='1200' AND deleted_at IS NULL LIMIT 1;
  IF v_acc_ap IS NULL OR v_acc_inv IS NULL THEN RAISE EXCEPTION 'حسابات 2100 أو 1200 غير موجودة'; END IF;
  IF v_eff_method='cash' THEN
    v_acc_settle := public.fn_get_default_cash_account(p_company_id, v_curr, p_branch_id);
    IF v_acc_settle IS NULL THEN RAISE EXCEPTION 'لا يوجد صندوق نقدي نشط لعملة (%)', v_curr; END IF;
  ELSE
    v_acc_settle := v_acc_ap;
  END IF;
  SELECT id INTO v_wh FROM public.warehouses WHERE company_id=p_company_id AND (p_branch_id IS NULL OR branch_id=p_branch_id) AND deleted_at IS NULL ORDER BY is_primary DESC, created_at ASC LIMIT 1;
  IF v_wh IS NULL THEN RAISE EXCEPTION 'لا يوجد مستودع متاح لخصم مرتجع المشتريات'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('invoice_number:'||p_company_id::text||':purchase_return'));
  v_num := public.generate_invoice_number(p_company_id, 'purchase_return', p_branch_id);
  INSERT INTO public.invoices(company_id,branch_id,fiscal_year_id,type,invoice_number,party_id,issue_date,notes,status,payment_method,currency_code,exchange_rate,subtotal_document_amount,total_document_amount,subtotal,tax_amount,total_amount,created_by,return_reason,reference_invoice_id,idempotency_key)
  VALUES(p_company_id,p_branch_id,v_fy_id,'purchase_return',v_num,p_supplier_id,v_eff_date,p_notes,'draft',v_eff_method,v_curr,v_rate,0,0,0,0,0,v_uid,p_return_reason,p_reference_invoice_id,NULLIF(TRIM(COALESCE(p_idempotency_key,'')),'')) RETURNING id INTO v_inv_id;
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    SELECT * INTO v_prod FROM public.products WHERE id=(v_item->>'product_id')::uuid AND company_id=p_company_id AND deleted_at IS NULL;
    IF v_prod IS NULL THEN RAISE EXCEPTION 'المنتج غير موجود: %', v_item->>'product_id'; END IF;
    v_item_wh := COALESCE(NULLIF(BTRIM(COALESCE(v_item->>'warehouse_id','')),'')::uuid, v_wh);
    SELECT branch_id INTO v_wh_br FROM public.warehouses WHERE id=v_item_wh AND company_id=p_company_id AND deleted_at IS NULL;
    IF v_wh_br IS NULL THEN RAISE EXCEPTION 'المستودع غير موجود'; END IF;
    PERFORM public.fn_assert_branch_access(p_company_id, v_wh_br);
    DECLARE
      v_qty numeric := COALESCE((v_item->>'quantity')::numeric,0);
      v_uc numeric := COALESCE((v_item->>'unit_cost')::numeric, v_prod.purchase_price, 0);
      v_uc_base numeric := ROUND(v_uc*v_rate,4);
      v_disc numeric := COALESCE((v_item->>'discount_amount')::numeric,(v_item->>'discount')::numeric,0);
      v_sub numeric := ROUND((v_qty*v_uc)-v_disc,2);
      v_svc boolean := COALESCE(v_prod.item_type,'product')='service';
    BEGIN
      IF v_qty<=0 OR v_uc<0 OR v_disc<0 OR v_sub<0 THEN RAISE EXCEPTION 'كمية أو سعر أو خصم غير صالح في بند المرتجع'; END IF;
      IF v_eff_status='posted' AND NOT v_svc THEN
        v_avail := public._fn_avail_sellable_stock(p_company_id, v_prod.id, v_item_wh);
        IF v_avail < v_qty THEN RAISE EXCEPTION 'المتاح (%) غير كاف لإرجاع (%) من "%"', v_avail, v_qty, v_prod.name_ar; END IF;
      END IF;
      INSERT INTO public.invoice_items(invoice_id,product_id,description,quantity,unit_price,cost_price,discount_amount,tax_amount,total,company_id)
      VALUES(v_inv_id,v_prod.id,v_prod.name_ar,v_qty,v_uc,v_uc_base,v_disc,0,v_sub,p_company_id);
      IF v_eff_status='posted' AND NOT v_svc THEN
        INSERT INTO public.inventory_transactions(company_id,product_id,warehouse_id,quantity,transaction_type,reference_type,reference_id,created_by,unit_cost,total_cost)
        VALUES(p_company_id,v_prod.id,v_item_wh,-ABS(v_qty),'purchase_return','invoice',v_inv_id,v_uid,v_uc_base,ROUND(ABS(v_qty)*v_uc_base,4));
      END IF;
      v_doc_sub := v_doc_sub + v_sub;
    END;
  END LOOP;
  v_doc_tot := v_doc_sub; v_base_tot := ROUND(v_doc_tot*v_rate,2); v_base_sub := v_base_tot;
  PERFORM set_config('app.rpc_authorized','true',true);
  PERFORM set_config('app.updating_purchase_invoice','true',true);
  IF v_eff_status='posted' THEN
    INSERT INTO public.journal_entries(company_id,branch_id,fiscal_year_id,entry_date,description,reference_type,reference_id,status,created_by)
    VALUES(p_company_id,p_branch_id,v_fy_id,v_eff_date,'مرتجع مشتريات '||v_num,'purchase_return',v_inv_id,'draft',v_uid) RETURNING id INTO v_je_id;
    INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,party_id,debit_amount,credit_amount,description,currency_code,exchange_rate,foreign_amount,company_id,branch_id) VALUES
      (v_je_id,v_acc_settle,CASE WHEN v_eff_method='credit' THEN p_supplier_id ELSE NULL END,v_base_tot,0,'تسوية مرتجع مشتريات - '||v_num,v_curr,v_rate,v_doc_tot,p_company_id,p_branch_id),
      (v_je_id,v_acc_inv,NULL,0,v_base_sub,'خصم مخزون مرتجع - '||v_num,v_curr,v_rate,v_doc_sub,p_company_id,p_branch_id);
    UPDATE public.journal_entries SET status='posted' WHERE id=v_je_id;
    v_final_status := CASE WHEN v_eff_method='cash' THEN 'paid' ELSE 'posted' END;
    v_final_paid := CASE WHEN v_eff_method='cash' THEN v_base_tot ELSE 0 END;
  ELSE
    v_final_status := 'draft';
    v_final_paid := 0;
  END IF;
  UPDATE public.invoices SET subtotal_document_amount=v_doc_sub,total_document_amount=v_doc_tot,subtotal=v_base_sub,tax_amount=0,total_amount=v_base_tot,paid_amount=v_final_paid,payment_method=v_eff_method,status=v_final_status WHERE id=v_inv_id;
  PERFORM set_config('app.updating_purchase_invoice','false',true);
  RETURN jsonb_build_object('id',v_inv_id,'invoice_number',v_num,'total_base',v_base_tot,'total_document_amount',v_doc_tot,'currency',v_curr,'payment_method',v_eff_method,'status',v_final_status);
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.commit_purchase_return(uuid,uuid,uuid,jsonb,text,text,numeric,uuid,text,uuid,text,date,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.commit_purchase_return(uuid,uuid,uuid,jsonb,text,text,numeric,uuid,text,uuid,text,date,text,text) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

-- 5. Verify accounting consistency after applying
SELECT public.audit_accounting_consistency('7f3a9c21-5b4e-4d8a-9e12-6c0d3b8a5f47') AS consistency;
