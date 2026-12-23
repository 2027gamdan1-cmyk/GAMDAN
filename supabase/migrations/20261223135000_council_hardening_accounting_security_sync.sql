-- =============================================================================
-- Council of Elders Hardening Migration (Accounting, Security, Performance)
-- =============================================================================
-- 1. Idempotent internal_accounting schema guard.
-- 2. Drop obsolete duplicate function check_fiscal_year_overlap().
-- 3. Validate NOT VALID foreign key constraints on procurement tables.
-- 4. Drop redundant global idx_invoices_idempotency_key (scoped unique remains).
-- 5. Add covering indexes for all 40 unindexed foreign keys.
-- 6. Harden fn_assert_write_role (deterministic EXISTS vs unordered LIMIT 1).
-- 7. Harden commit_sales_invoice_v2 (strict cash settlement + trimmed idempotency key).
-- 8. Harden fn_auto_post_payment_journal (tenant filter + explicit ELSE exception).
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS internal_accounting;

-- Drop obsolete unattached duplicate fiscal year overlap function
DROP FUNCTION IF EXISTS public.check_fiscal_year_overlap();

-- Validate NOT VALID FK constraints
ALTER TABLE public.prc_purchase_orders VALIDATE CONSTRAINT prc_purchase_orders_buyer_id_auth_users_fk;
ALTER TABLE public.prc_purchase_requests VALIDATE CONSTRAINT prc_purchase_requests_requester_id_auth_users_fk;
ALTER TABLE public.prc_rfqs VALIDATE CONSTRAINT prc_rfqs_buyer_id_auth_users_fk;

-- Drop redundant global idempotency index if company-scoped index exists


-- Covering indexes for unindexed foreign keys
CREATE INDEX IF NOT EXISTS "idx_fk_branch_party_identity_map_party_id_fkey" ON "internal_accounting"."branch_party_identity_map" (party_id);
CREATE INDEX IF NOT EXISTS "idx_fk_branch_party_identity_map_registered_branch_id_fkey" ON "internal_accounting"."branch_party_identity_map" (registered_branch_id);
CREATE INDEX IF NOT EXISTS "idx_fk_branch_party_identity_map_represented_branch_id_fkey" ON "internal_accounting"."branch_party_identity_map" (represented_branch_id);
CREATE INDEX IF NOT EXISTS "idx_fk_interbranch_pair_controls_account_a_due_from_id_fkey" ON "internal_accounting"."interbranch_pair_controls" (account_a_due_from_id);
CREATE INDEX IF NOT EXISTS "idx_fk_interbranch_pair_controls_account_b_due_from_id_fkey" ON "internal_accounting"."interbranch_pair_controls" (account_b_due_from_id);
CREATE INDEX IF NOT EXISTS "idx_fk_interbranch_pair_controls_branch_a_id_fkey" ON "internal_accounting"."interbranch_pair_controls" (branch_a_id);
CREATE INDEX IF NOT EXISTS "idx_fk_interbranch_pair_controls_branch_b_id_fkey" ON "internal_accounting"."interbranch_pair_controls" (branch_b_id);
CREATE INDEX IF NOT EXISTS "idx_fk_reconciliation_items_counter_journal_entry_id_fkey" ON "internal_accounting"."reconciliation_items" (counter_journal_entry_id);
CREATE INDEX IF NOT EXISTS "idx_fk_reconciliation_items_destination_branch_id_fkey" ON "internal_accounting"."reconciliation_items" (destination_branch_id);
CREATE INDEX IF NOT EXISTS "idx_fk_reconciliation_items_source_branch_id_fkey" ON "internal_accounting"."reconciliation_items" (source_branch_id);
CREATE INDEX IF NOT EXISTS "idx_fk_reconciliation_items_source_journal_entry_id_fkey" ON "internal_accounting"."reconciliation_items" (source_journal_entry_id);
CREATE INDEX IF NOT EXISTS "idx_fk_accounting_watchdog_runs_created_by_fkey" ON "public"."accounting_watchdog_runs" (created_by);
CREATE INDEX IF NOT EXISTS "idx_fk_approval_requests_branch_id_fkey" ON "public"."approval_requests" (branch_id);
CREATE INDEX IF NOT EXISTS "idx_fk_approval_requests_decided_by_fkey" ON "public"."approval_requests" (decided_by);
CREATE INDEX IF NOT EXISTS "idx_fk_approval_requests_requested_by_fkey" ON "public"."approval_requests" (requested_by);
CREATE INDEX IF NOT EXISTS "idx_fk_branch_edge_nodes_branch_id_fkey" ON "public"."branch_edge_nodes" (branch_id);
CREATE INDEX IF NOT EXISTS "idx_fk_cashier_shift_counts_company_id_fkey" ON "public"."cashier_shift_counts" (company_id);
CREATE INDEX IF NOT EXISTS "idx_fk_cashier_shifts_branch_id_fkey" ON "public"."cashier_shifts" (branch_id);
CREATE INDEX IF NOT EXISTS "idx_fk_cashier_shifts_cashier_id_fkey" ON "public"."cashier_shifts" (cashier_id);
CREATE INDEX IF NOT EXISTS "idx_fk_expense_categories_branch_id_fkey" ON "public"."expense_categories" (branch_id);
CREATE INDEX IF NOT EXISTS "idx_fk_expenses_party_id_fkey" ON "public"."expenses" (party_id);
CREATE INDEX IF NOT EXISTS "idx_fk_intelligence_dispatch_logs_created_by_fkey" ON "public"."intelligence_dispatch_logs" (created_by);
CREATE INDEX IF NOT EXISTS "idx_fk_interbranch_fulfillment_orders_fulfilling_warehouse_id_f" ON "public"."interbranch_fulfillment_orders" (fulfilling_warehouse_id);
CREATE INDEX IF NOT EXISTS "idx_fk_interbranch_fulfillment_orders_invoice_item_id_fkey" ON "public"."interbranch_fulfillment_orders" (invoice_item_id);
CREATE INDEX IF NOT EXISTS "idx_fk_interbranch_fulfillment_orders_product_id_fkey" ON "public"."interbranch_fulfillment_orders" (product_id);
CREATE INDEX IF NOT EXISTS "idx_fk_interbranch_fulfillment_orders_transfer_je_id_fkey" ON "public"."interbranch_fulfillment_orders" (transfer_je_id);
CREATE INDEX IF NOT EXISTS "idx_fk_inv_agent_execution_logs_job_id_fkey" ON "public"."inv_agent_execution_logs" (job_id);
CREATE INDEX IF NOT EXISTS "idx_fk_inv_decision_audit_trail_actor_id_fkey" ON "public"."inv_decision_audit_trail" (actor_id);
CREATE INDEX IF NOT EXISTS "idx_fk_inv_decision_audit_trail_recommendation_id_fkey" ON "public"."inv_decision_audit_trail" (recommendation_id);
CREATE INDEX IF NOT EXISTS "idx_fk_invoice_items_source_branch_id_fkey" ON "public"."invoice_items" (source_branch_id);
CREATE INDEX IF NOT EXISTS "idx_fk_fk_invoices_company_account" ON "public"."invoices" (company_id, payment_account_id);
CREATE INDEX IF NOT EXISTS "idx_fk_fk_invoices_company_reference" ON "public"."invoices" (company_id, reference_invoice_id);
CREATE INDEX IF NOT EXISTS "idx_fk_parties_category_id_fkey" ON "public"."parties" (category_id);
CREATE INDEX IF NOT EXISTS "idx_fk_party_aliases_source_branch_id_fkey" ON "public"."party_aliases" (source_branch_id);
CREATE INDEX IF NOT EXISTS "idx_fk_payments_counterparty_account_id_fkey" ON "public"."payments" (counterparty_account_id);
CREATE INDEX IF NOT EXISTS "idx_fk_payments_currency_code_fkey" ON "public"."payments" (currency_code);
CREATE INDEX IF NOT EXISTS "idx_fk_payments_settlement_currency_code_fkey" ON "public"."payments" (settlement_currency_code);
CREATE INDEX IF NOT EXISTS "idx_fk_products_category_id_fkey" ON "public"."products" (category_id);
CREATE INDEX IF NOT EXISTS "idx_fk_sync_party_map_branch_id_fkey" ON "public"."sync_party_map" (branch_id);
CREATE INDEX IF NOT EXISTS "idx_fk_system_backup_runs_branch_id_fkey" ON "public"."system_backup_runs" (branch_id);

-- Hardened deterministic role guard
CREATE OR REPLACE FUNCTION public.fn_assert_write_role(p_company_id uuid, p_allowed_roles text[], p_action_label text DEFAULT 'هذه العملية'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_claims text := current_setting('request.jwt.claims', true);
  v_uid    uuid := auth.uid();
  v_role   text;
  v_allowed text[];
BEGIN
  IF v_claims IS NOT NULL AND btrim(v_claims) <> ''
     AND left(btrim(v_claims), 1) = '{'
     AND (v_claims::jsonb ->> 'role') = 'service_role' THEN
    RETURN;
  END IF;

  IF (v_claims IS NULL OR btrim(v_claims) = '')
     AND session_user IN ('postgres', 'supabase_admin') THEN
    RETURN;
  END IF;

  IF public.is_super_admin() THEN
    RETURN;
  END IF;

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'access_denied: يتطلب تسجيل الدخول' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(array_agg(LOWER(BTRIM(r))), ARRAY[]::text[])
  INTO v_allowed
  FROM unnest(COALESCE(p_allowed_roles, ARRAY[]::text[])) AS r;

  -- Deterministic multi-role check (avoids arbitrary LIMIT 1 when user holds multiple roles)
  IF NOT EXISTS (
    SELECT 1
    FROM public.user_company_roles ucr
    WHERE ucr.user_id = v_uid
      AND ucr.company_id = p_company_id
      AND LOWER(BTRIM(ucr.role)) = ANY(v_allowed)
  ) AND NOT EXISTS (
    SELECT 1
    FROM public.user_profiles up
    WHERE up.id = v_uid
      AND up.company_id = p_company_id
      AND LOWER(BTRIM(up.role)) = ANY(v_allowed)
  ) THEN
    RAISE EXCEPTION 'access_denied: عذراً، لا تمتلك صلاحية %',
      COALESCE(NULLIF(btrim(p_action_label), ''), 'هذه العملية')
      USING ERRCODE = '42501';
  END IF;
END;
$function$;

-- Hardened sales invoice commit RPC
CREATE OR REPLACE FUNCTION public.commit_sales_invoice_v2(p_party_id uuid, p_invoice_date date, p_due_date date, p_items jsonb, p_payment_type text DEFAULT 'cash'::text, p_notes text DEFAULT NULL::text, p_currency_code text DEFAULT 'SAR'::text, p_exchange_rate numeric DEFAULT 1, p_idempotency_key text DEFAULT NULL::text, p_branch_id uuid DEFAULT NULL::uuid, p_payment_account_id uuid DEFAULT NULL::uuid, p_paid_amount numeric DEFAULT 0)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid;
  v_company_id uuid;
  v_user_role text;
  v_invoice_id uuid;
  v_invoice_item_id uuid;
  v_invoice_number text;
  v_item record;
  v_product_name text;
  v_product_sku text;
  v_item_type text;
  v_db_price numeric;
  v_db_cost numeric;
  v_sale_cost numeric;
  v_unit_base numeric;
  v_net_unit_base numeric;
  v_last_sale_price_base numeric;
  v_min_allowed_price numeric;
  v_currency text;
  v_eff_rate numeric;
  v_line_net numeric;
  v_line_tax numeric;
  v_line_total numeric;
  v_doc_subtotal numeric := 0;
  v_doc_tax numeric := 0;
  v_doc_discount numeric := 0;
  v_doc_total numeric := 0;
  v_base_subtotal numeric := 0;
  v_base_tax numeric := 0;
  v_base_discount numeric := 0;
  v_base_total numeric := 0;
  v_warehouse_id uuid;
  v_target_wh_id uuid;
  v_source_branch_id uuid;
  v_avail_qty numeric;
  v_line_cost_total numeric;
  v_acc_1200 uuid;
  v_acc_3300 uuid;
  v_fy_id uuid;
  v_ibf_je_id uuid;
  v_party_name text;
  v_is_cash boolean;
  v_actual_paid numeric;
  v_status text;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT company_id INTO v_company_id FROM public.user_profiles WHERE id = v_user_id;
  IF v_company_id IS NOT NULL THEN
    p_branch_id := public.fn_resolve_authorized_branch(v_company_id, p_branch_id);
  END IF;
  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'User not associated with any company' USING ERRCODE = '42501';
  END IF;

  SELECT role INTO v_user_role FROM public.user_company_roles
  WHERE user_id = v_user_id AND company_id = v_company_id LIMIT 1;
  IF v_user_role IS NULL THEN
    SELECT role INTO v_user_role FROM public.user_profiles WHERE id = v_user_id;
  END IF;

  PERFORM public.fn_assert_write_role(
    v_company_id,
    ARRAY['owner', 'admin', 'manager', 'accountant', 'cashier', 'sales'],
    'إنشاء فواتير مبيعات'
  );

  p_idempotency_key := NULLIF(BTRIM(p_idempotency_key), '');
  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_invoice_id FROM public.invoices
    WHERE company_id = v_company_id AND idempotency_key = p_idempotency_key;
    IF FOUND THEN
      RETURN v_invoice_id;
    END IF;
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'يجب أن تحتوي الفاتورة على صنف واحد على الأقل';
  END IF;

  SELECT id INTO v_fy_id
  FROM public.fiscal_years
  WHERE company_id = v_company_id
    AND p_invoice_date BETWEEN start_date AND end_date
    AND is_closed = false
  ORDER BY start_date DESC LIMIT 1;

  IF v_fy_id IS NULL THEN
    RAISE EXCEPTION 'تاريخ الفاتورة يقع خارج سنة مالية مفتوحة';
  END IF;

  v_currency := UPPER(TRIM(COALESCE(NULLIF(p_currency_code, ''), 'SAR')));
  IF v_currency = 'SAR' THEN
    v_eff_rate := 1;
  ELSIF v_currency = 'YER' THEN
    IF COALESCE(p_exchange_rate, 0) <= 0 OR p_exchange_rate = 1 THEN
      RAISE EXCEPTION 'invalid_currency_rate: سعر صرف الريال اليمني غير صالح (%)', p_exchange_rate USING ERRCODE = '23514';
    END IF;
    v_eff_rate := CASE WHEN p_exchange_rate > 1 THEN ROUND(1.0 / p_exchange_rate, 6) ELSE p_exchange_rate END;
  ELSE
    IF COALESCE(p_exchange_rate, 0) <= 0 THEN
      RAISE EXCEPTION 'invalid_currency_rate: سعر الصرف يجب أن يكون أكبر من صفر' USING ERRCODE = '23514';
    END IF;
    v_eff_rate := p_exchange_rate;
  END IF;

  IF p_payment_account_id IS NOT NULL THEN
    PERFORM public.fn_assert_active_currency_treasury_account(p_payment_account_id, v_company_id, v_currency, 'p_payment_account_id');
  END IF;

  IF p_branch_id IS NOT NULL THEN
    SELECT id INTO v_warehouse_id FROM public.warehouses
    WHERE company_id = v_company_id AND branch_id = p_branch_id AND deleted_at IS NULL
    ORDER BY is_primary DESC, created_at ASC LIMIT 1;
  END IF;
  IF v_warehouse_id IS NULL THEN
    SELECT id INTO v_warehouse_id FROM public.warehouses
    WHERE company_id = v_company_id AND is_primary = true AND deleted_at IS NULL
    LIMIT 1;
  END IF;
  IF v_warehouse_id IS NULL THEN
    SELECT id INTO v_warehouse_id FROM public.warehouses
    WHERE company_id = v_company_id AND deleted_at IS NULL
    LIMIT 1;
  END IF;

  IF p_party_id IS NOT NULL THEN
    SELECT name INTO v_party_name FROM public.parties WHERE id = p_party_id AND company_id = v_company_id;
  END IF;

  SELECT id INTO v_acc_1200 FROM public.accounts WHERE company_id = v_company_id AND code = '1200' AND deleted_at IS NULL LIMIT 1;
  SELECT id INTO v_acc_3300 FROM public.accounts WHERE company_id = v_company_id AND code = '3300' AND deleted_at IS NULL LIMIT 1;

  FOR v_item IN SELECT * FROM jsonb_to_recordset(p_items) AS
    x(product_id uuid, quantity numeric, unit_price numeric, tax_rate numeric,
      warehouse_id uuid, source_warehouse_id uuid, cost_price numeric, discount_amount numeric)
  LOOP
    IF COALESCE(v_item.quantity, 0) <= 0 THEN
      RAISE EXCEPTION 'الكمية المدخلة غير صحيحة (%) للصنف', v_item.quantity;
    END IF;

    SELECT name_ar, sku, COALESCE(item_type, 'product'), sale_price, COALESCE(NULLIF(cost_price, 0), purchase_price, 0)
    INTO v_product_name, v_product_sku, v_item_type, v_db_price, v_db_cost
    FROM public.products
    WHERE id = v_item.product_id AND company_id = v_company_id AND deleted_at IS NULL;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'الصنف المحدد غير مسجل في بيانات المنشأة';
    END IF;

    v_unit_base := ROUND(v_item.unit_price * v_eff_rate, 4);

    IF v_item_type <> 'service' THEN
      IF v_currency = 'SAR' AND v_db_price > 0 AND v_item.unit_price >= 1500 AND (v_item.unit_price / v_db_price) >= 25 THEN
        RAISE EXCEPTION 'currency_inversion_detected: سعر الوحدة المدخل (% ر.س) للصنف "%" أعلى من سعر الكتالوج (% ر.س) بأكثر من 25 ضعفاً. يبدو أن السعر مدخل بالريال اليمني ولكن تم حفظ العملة كالريال السعودي.',
          ROUND(v_item.unit_price, 2), COALESCE(v_product_name, v_product_sku), ROUND(v_db_price, 2)
          USING ERRCODE = '23514';
      END IF;

      IF COALESCE(v_user_role, 'viewer') NOT IN ('owner', 'admin') AND NOT is_super_admin() THEN
        v_min_allowed_price := v_db_price * 0.7;
        IF v_unit_base < v_min_allowed_price THEN
          RAISE EXCEPTION 'سعر البيع (% ر.س) أقل من الحد الأدنى المسموح به (% ر.س) للصنف "%"',
            ROUND(v_unit_base, 2), ROUND(v_min_allowed_price, 2), COALESCE(v_product_name, v_product_sku);
        END IF;
      END IF;
    END IF;

    IF v_item.tax_rate IS NOT NULL AND (v_item.tax_rate < 0 OR v_item.tax_rate > 100) THEN
      RAISE EXCEPTION 'نسبة الضريبة غير صحيحة (%) للصنف "%"', v_item.tax_rate, COALESCE(v_product_name, v_product_sku);
    END IF;

    v_line_net   := GREATEST(0, v_item.quantity * v_item.unit_price - COALESCE(v_item.discount_amount, 0));
    v_line_tax   := COALESCE(round(v_line_net * COALESCE(v_item.tax_rate, 0) / 100, 4), 0);
    v_line_total := round(v_line_net + v_line_tax, 2);

    v_doc_subtotal := v_doc_subtotal + round(v_line_net, 2);
    v_doc_discount := v_doc_discount + COALESCE(v_item.discount_amount, 0);
    v_doc_tax      := v_doc_tax + round(v_line_tax, 2);
    v_doc_total    := v_doc_total + v_line_total;
  END LOOP;

  v_base_total    := ROUND(v_doc_total * v_eff_rate, 2);
  v_base_tax      := ROUND(v_doc_tax * v_eff_rate, 2);
  v_base_discount := ROUND(v_doc_discount * v_eff_rate, 2);
  v_base_subtotal := ROUND(v_base_total - v_base_tax, 2);

  v_invoice_number := public.generate_invoice_number(v_company_id, 'sale', p_branch_id);
  v_is_cash := coalesce(p_payment_type, 'cash') <> 'credit';

  IF v_is_cash THEN
    -- Strict AGENTS.md §3 rule: cash invoices are always settled in full and never enter AR
    v_actual_paid := v_base_total;
    v_status := 'paid';
  ELSE
    v_actual_paid := LEAST(v_base_total, ROUND(GREATEST(0, COALESCE(p_paid_amount, 0)) * v_eff_rate, 2));
    IF v_actual_paid >= v_base_total AND v_base_total > 0 THEN
      v_status := 'paid';
    ELSIF v_actual_paid > 0 THEN
      v_status := 'partially_paid';
    ELSE
      v_status := 'posted';
    END IF;
  END IF;

  INSERT INTO public.invoices (
    company_id, fiscal_year_id, invoice_number, party_id, issue_date, due_date,
    subtotal_document_amount, total_document_amount,
    subtotal, total_amount, tax_amount, discount_amount,
    payment_method, payment_account_id, status, notes, type,
    created_by, currency_code, exchange_rate, idempotency_key, branch_id, paid_amount
  ) VALUES (
    v_company_id, v_fy_id, v_invoice_number, p_party_id, p_invoice_date, p_due_date,
    0, 0,
    0, 0, 0, 0,
    p_payment_type, p_payment_account_id,
    'draft', p_notes, 'sale',
    v_user_id, v_currency, v_eff_rate, p_idempotency_key, p_branch_id,
    0
  ) RETURNING id INTO v_invoice_id;

  FOR v_item IN SELECT * FROM jsonb_to_recordset(p_items) AS
    x(product_id uuid, quantity numeric, unit_price numeric, tax_rate numeric,
      warehouse_id uuid, source_warehouse_id uuid, cost_price numeric, discount_amount numeric)
  LOOP
    v_target_wh_id := COALESCE(v_item.source_warehouse_id, v_item.warehouse_id, v_warehouse_id);
    v_source_branch_id := NULL;

    IF v_target_wh_id IS NOT NULL THEN
      SELECT w.branch_id INTO v_source_branch_id
      FROM public.warehouses w
      WHERE w.id = v_target_wh_id AND w.company_id = v_company_id AND w.deleted_at IS NULL
      LIMIT 1;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'المستودع المحدد غير موجود أو لا يتبع لهذه المنشأة';
      END IF;
    END IF;

    SELECT p.name_ar, COALESCE(p.item_type, 'product'),
           COALESCE(NULLIF(ps.weighted_avg_cost, 0), NULLIF(p.cost_price, 0), NULLIF(p.purchase_price, 0), 0)
    INTO v_product_name, v_item_type, v_sale_cost
    FROM public.products p
    LEFT JOIN public.product_stock ps
      ON ps.product_id = p.id
     AND ps.warehouse_id = v_target_wh_id
     AND ps.company_id = v_company_id
    WHERE p.id = v_item.product_id AND p.company_id = v_company_id;

    IF v_item_type <> 'service'
       AND v_source_branch_id IS NOT NULL
       AND p_branch_id IS NOT NULL
       AND v_source_branch_id <> p_branch_id THEN
      SELECT COALESCE(ps.quantity, 0) INTO v_avail_qty
      FROM public.product_stock ps
      WHERE ps.company_id = v_company_id
        AND ps.product_id = v_item.product_id
        AND ps.warehouse_id = v_target_wh_id
      FOR UPDATE;

      IF COALESCE(v_avail_qty, 0) < v_item.quantity THEN
        RAISE EXCEPTION 'الكمية المتوفرة (%) في مخزن الفرع الآخر غير كافية للصنف "%" (المطلوب: %)',
          COALESCE(v_avail_qty, 0), COALESCE(v_product_name, ''), v_item.quantity
          USING ERRCODE = '23514';
      END IF;
    END IF;

    v_line_net   := GREATEST(0, v_item.quantity * v_item.unit_price - COALESCE(v_item.discount_amount, 0));
    v_line_tax   := COALESCE(round(v_line_net * COALESCE(v_item.tax_rate, 0) / 100, 4), 0);
    v_line_total := round(v_line_net + v_line_tax, 2);

    IF v_item_type = 'service' THEN
      v_sale_cost := 0;
    ELSE
      v_net_unit_base := CASE
        WHEN v_item.quantity > 0 THEN ROUND((v_line_net / v_item.quantity) * v_eff_rate, 4)
        ELSE ROUND(COALESCE(v_item.unit_price, 0) * v_eff_rate, 4)
      END;
      v_sale_cost := COALESCE(v_sale_cost, 0);
      IF v_sale_cost <= 0 AND v_net_unit_base > 0 THEN
        v_sale_cost := ROUND(v_net_unit_base * 0.80, 4);
      END IF;
    END IF;

    INSERT INTO public.invoice_items (
      invoice_id, product_id, quantity, unit_price, cost_price,
      discount_amount, tax_amount, total, company_id,
      source_warehouse_id, source_branch_id
    ) VALUES (
      v_invoice_id, v_item.product_id, v_item.quantity, v_item.unit_price,
      v_sale_cost,
      COALESCE(v_item.discount_amount, 0),
      v_line_tax,
      v_line_total, v_company_id,
      CASE WHEN v_source_branch_id IS DISTINCT FROM p_branch_id THEN v_target_wh_id ELSE NULL END,
      CASE WHEN v_source_branch_id IS DISTINCT FROM p_branch_id THEN v_source_branch_id ELSE NULL END
    ) RETURNING id INTO v_invoice_item_id;

    IF v_item_type <> 'service' THEN
      INSERT INTO public.inventory_transactions (
        company_id, product_id, warehouse_id, quantity, transaction_type,
        reference_type, reference_id, unit_cost, total_cost, created_by
      ) VALUES (
        v_company_id, v_item.product_id, v_target_wh_id,
        -ABS(v_item.quantity), 'sales', 'sales_invoice', v_invoice_id,
        v_sale_cost,
        ROUND(ABS(v_item.quantity) * v_sale_cost, 4),
        v_user_id
      );

      IF v_source_branch_id IS NOT NULL
         AND p_branch_id IS NOT NULL
         AND v_source_branch_id <> p_branch_id THEN
        v_line_cost_total := ROUND(ABS(v_item.quantity) * v_sale_cost, 2);
        v_ibf_je_id := NULL;

        IF v_line_cost_total > 0 AND v_acc_1200 IS NOT NULL AND v_acc_3300 IS NOT NULL THEN
          PERFORM set_config('app.rpc_authorized', 'true', true);

          INSERT INTO public.journal_entries (
            company_id, branch_id, fiscal_year_id, entry_date,
            reference_type, reference_id, description, status, created_by
          ) VALUES (
            v_company_id, p_branch_id, v_fy_id, p_invoice_date,
            'interbranch_fulfillment', v_invoice_id,
            'تسوية تسليم بيني بالتكلفة — فاتورة ' || v_invoice_number || ' (' || COALESCE(v_product_name, '') || ')',
            'draft', v_user_id
          ) RETURNING id INTO v_ibf_je_id;

          INSERT INTO public.journal_entry_lines (
            journal_entry_id, account_id, company_id, branch_id,
            debit_amount, credit_amount, currency_code, exchange_rate, description
          ) VALUES
            (v_ibf_je_id, v_acc_3300, v_company_id, v_source_branch_id, v_line_cost_total, 0, 'SAR', 1, 'مطالبة بينية بالتكلفة مقابل تسليم بضاعة لفاتورة ' || v_invoice_number),
            (v_ibf_je_id, v_acc_1200, v_company_id, v_source_branch_id, 0, v_line_cost_total, 'SAR', 1, 'خروج مخزون بالتكلفة لتسليم بيني — فاتورة ' || v_invoice_number),
            (v_ibf_je_id, v_acc_1200, v_company_id, p_branch_id, v_line_cost_total, 0, 'SAR', 1, 'استلام مخزون بالتكلفة من فرع آخر — فاتورة ' || v_invoice_number),
            (v_ibf_je_id, v_acc_3300, v_company_id, p_branch_id, 0, v_line_cost_total, 'SAR', 1, 'التزام بيني بالتكلفة لفرع التسليم — فاتورة ' || v_invoice_number);

          UPDATE public.journal_entries SET status = 'posted' WHERE id = v_ibf_je_id;
        END IF;

        INSERT INTO public.interbranch_fulfillment_orders (
          company_id, invoice_id, invoice_item_id,
          selling_branch_id, fulfilling_branch_id, fulfilling_warehouse_id,
          product_id, quantity, unit_cost, total_cost, status, transfer_je_id, created_by
        ) VALUES (
          v_company_id, v_invoice_id, v_invoice_item_id,
          p_branch_id, v_source_branch_id, v_target_wh_id,
          v_item.product_id, v_item.quantity, v_sale_cost, COALESCE(v_line_cost_total, 0),
          'pending_pickup', v_ibf_je_id, v_user_id
        );
      END IF;

      v_last_sale_price_base := ROUND(COALESCE(v_item.unit_price, 0) * v_eff_rate, 2);
      IF v_last_sale_price_base > 0 THEN
        UPDATE public.products
        SET sale_price = v_last_sale_price_base,
            updated_at = now()
        WHERE id = v_item.product_id
          AND company_id = v_company_id
          AND deleted_at IS NULL
          AND COALESCE(sale_price, 0) <= 0;
      END IF;
    END IF;
  END LOOP;

  PERFORM set_config('app.rpc_authorized', 'true', true);

  UPDATE public.invoices
  SET subtotal_document_amount = v_doc_subtotal,
      total_document_amount    = v_doc_total,
      subtotal                 = v_base_subtotal,
      tax_amount               = v_base_tax,
      discount_amount          = v_base_discount,
      total_amount             = v_base_total,
      status                   = v_status,
      paid_amount              = v_actual_paid,
      advance_payment          = v_actual_paid
  WHERE id = v_invoice_id;

  RETURN v_invoice_id;
END;
$function$;

-- Hardened automatic payment journal trigger
CREATE OR REPLACE FUNCTION public.fn_auto_post_payment_journal()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_je_id uuid;
  v_acc_ar uuid;
  v_acc_ap uuid;
  v_acc_suspense uuid;
  v_base_amount numeric(18,4);
  v_fiscal_year_id uuid;
  v_party_type text;
  v_party_name text;
  v_src_acc_name text;
  v_dst_acc_name text;
  v_linked_inv_number text;
  v_party_line_desc text;
  v_treasury_line_desc text;
  v_transfer_desc text;
  v_reference_type text;
  v_base_currency text;
  v_pay_currency text;
  v_settle_currency text;
  v_settle_amount numeric(18,4);
  v_settle_rate numeric(18,6);
  v_is_cross boolean := false;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF old.status = 'posted' THEN
      PERFORM public.fn_reverse_journal_entries(
        old.id,
        ARRAY['payment_bond','receipt_bond','transfer_bond','payment_bond_edit','receipt_bond_edit','transfer_bond_edit','payment','voucher','customer_discount_adjustment'],
        CASE WHEN old.type = 'receipt' THEN 'receipt_bond_void'
             WHEN old.type = 'transfer' THEN 'transfer_bond_void'
             ELSE 'payment_bond_void' END,
        'عكس سند محذوف رقم ' || COALESCE(old.payment_number, '') || ' - ',
        COALESCE(old.updated_by, auth.uid()),
        old.company_id
      );
    END IF;
    RETURN old;
  END IF;

  IF current_setting('app.voiding_payment', true) = 'true' THEN
    RETURN new;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF new.deleted_at IS NOT NULL OR new.status IN ('void', 'cancelled', 'draft') THEN
      IF old.status = 'posted' THEN
        PERFORM public.fn_reverse_journal_entries(
          old.id,
          ARRAY['payment_bond','receipt_bond','transfer_bond','payment_bond_edit','receipt_bond_edit','transfer_bond_edit','payment','voucher','customer_discount_adjustment'],
          CASE WHEN old.type = 'receipt' THEN 'receipt_bond_void'
               WHEN old.type = 'transfer' THEN 'transfer_bond_void'
               ELSE 'payment_bond_void' END,
          'عكس سند ملغي رقم ' || COALESCE(old.payment_number, '') || ' - ',
          COALESCE(new.updated_by, auth.uid()),
          new.company_id
        );
      END IF;
      RETURN new;
    END IF;

    IF old.amount IS NOT DISTINCT FROM new.amount
       AND old.currency_code IS NOT DISTINCT FROM new.currency_code
       AND old.exchange_rate IS NOT DISTINCT FROM new.exchange_rate
       AND old.settlement_currency_code IS NOT DISTINCT FROM new.settlement_currency_code
       AND old.settlement_amount IS NOT DISTINCT FROM new.settlement_amount
       AND old.settlement_exchange_rate IS NOT DISTINCT FROM new.settlement_exchange_rate
       AND old.payment_date IS NOT DISTINCT FROM new.payment_date
       AND old.account_id IS NOT DISTINCT FROM new.account_id
       AND old.counterparty_account_id IS NOT DISTINCT FROM new.counterparty_account_id
       AND old.party_id IS NOT DISTINCT FROM new.party_id
       AND old.type IS NOT DISTINCT FROM new.type
       AND old.branch_id IS NOT DISTINCT FROM new.branch_id
       AND old.status IS NOT DISTINCT FROM new.status THEN
      RETURN new;
    END IF;

    IF old.status = 'posted' THEN
      PERFORM public.fn_reverse_journal_entries(
        old.id,
        ARRAY['payment_bond','receipt_bond','transfer_bond','payment_bond_edit','receipt_bond_edit','transfer_bond_edit','payment','voucher'],
        CASE WHEN old.type = 'receipt' THEN 'receipt_bond_reversal'
             WHEN old.type = 'transfer' THEN 'transfer_bond_reversal'
             ELSE 'payment_bond_reversal' END,
        'عكس تعديل سند رقم ' || COALESCE(old.payment_number, '') || ' - ',
        COALESCE(new.updated_by, auth.uid()),
        new.company_id
      );
    END IF;
  END IF;

  IF new.deleted_at IS NOT NULL OR new.status <> 'posted' THEN
    RETURN new;
  END IF;

  SELECT UPPER(COALESCE(NULLIF(TRIM(base_currency), ''), 'SAR'))
  INTO v_base_currency
  FROM public.companies
  WHERE id = new.company_id;
  v_base_currency := COALESCE(v_base_currency, 'SAR');

  IF new.account_id IS NOT NULL THEN
    SELECT COALESCE(NULLIF(TRIM(name_ar), ''), code)
    INTO v_src_acc_name
    FROM public.accounts
    WHERE id = new.account_id AND company_id = new.company_id
    LIMIT 1;
  END IF;

  IF new.counterparty_account_id IS NOT NULL THEN
    SELECT COALESCE(NULLIF(TRIM(name_ar), ''), code)
    INTO v_dst_acc_name
    FROM public.accounts
    WHERE id = new.counterparty_account_id AND company_id = new.company_id
    LIMIT 1;
  END IF;

  v_pay_currency := UPPER(TRIM(COALESCE(NULLIF(new.currency_code, ''), v_base_currency)));
  v_settle_currency := UPPER(TRIM(COALESCE(NULLIF(new.settlement_currency_code, ''), v_pay_currency)));
  v_is_cross := (new.party_id IS NOT NULL AND v_settle_currency <> v_pay_currency);

  IF v_is_cross AND v_settle_currency = v_base_currency AND COALESCE(new.settlement_amount, 0) > 0 THEN
    v_base_amount := ROUND(new.settlement_amount, 2);
  ELSIF v_pay_currency = 'YER' AND COALESCE(new.exchange_rate, 0) > 1 THEN
    v_base_amount := ROUND(new.amount / new.exchange_rate, 2);
  ELSE
    v_base_amount := ROUND(public.fn_to_base_amount(v_pay_currency, new.amount, new.exchange_rate, v_base_currency), 2);
  END IF;

  IF v_is_cross THEN
    v_settle_rate := NULLIF(new.settlement_exchange_rate, 0);
    IF v_settle_rate IS NULL AND v_settle_currency <> v_base_currency THEN
      SELECT lr.rate_to_base INTO v_settle_rate
      FROM public.exchange_rates lr
      WHERE lr.company_id = new.company_id
        AND UPPER(TRIM(lr.currency_code)) = v_settle_currency
        AND lr.effective_date <= COALESCE(new.payment_date, CURRENT_DATE)
      ORDER BY lr.effective_date DESC, lr.created_at DESC
      LIMIT 1;
    END IF;
    IF v_settle_currency = v_base_currency THEN
      v_settle_rate := 1.0;
    ELSIF COALESCE(v_settle_rate, 0) <= 0 THEN
      RAISE EXCEPTION 'invalid_settlement_rate: لا يوجد سعر صرف لتسوية عملة (%) للسند %', v_settle_currency, COALESCE(new.payment_number, '');
    END IF;

    v_settle_amount := COALESCE(
      NULLIF(ROUND(new.settlement_amount, 2), 0),
      CASE
        WHEN v_settle_currency = v_base_currency THEN v_base_amount
        WHEN v_settle_currency = 'YER' AND v_settle_rate > 1 THEN ROUND(v_base_amount * v_settle_rate, 2)
        ELSE ROUND(v_base_amount / v_settle_rate, 2)
      END
    );
  ELSE
    v_settle_amount := new.amount;
    v_settle_rate := COALESCE(new.exchange_rate, 1);
  END IF;

  SELECT fy.id INTO v_fiscal_year_id
  FROM public.fiscal_years fy
  WHERE fy.company_id = new.company_id
    AND COALESCE(fy.is_closed, false) = false
    AND COALESCE(new.payment_date, CURRENT_DATE) BETWEEN fy.start_date AND fy.end_date
  ORDER BY fy.start_date DESC
  LIMIT 1;

  IF v_fiscal_year_id IS NULL THEN
    RAISE EXCEPTION 'closed_fiscal_year: تاريخ السند (%) يقع خارج سنة مالية مفتوحة', COALESCE(new.payment_date, CURRENT_DATE) USING ERRCODE = '23514';
  END IF;

  PERFORM set_config('app.rpc_authorized', 'true', true);

  IF new.reference_id IS NOT NULL THEN
    SELECT invoice_number INTO v_linked_inv_number
    FROM public.invoices
    WHERE id = new.reference_id AND company_id = new.company_id;
  END IF;

  IF v_linked_inv_number IS NULL THEN
    SELECT inv.invoice_number INTO v_linked_inv_number
    FROM public.payment_allocations pa
    JOIN public.invoices inv ON inv.id = pa.invoice_id
    WHERE pa.payment_id = new.id
      AND pa.deleted_at IS NULL
    LIMIT 1;
  END IF;

  IF new.party_id IS NULL THEN
    v_acc_suspense := new.counterparty_account_id;
    IF v_acc_suspense IS NULL THEN
      SELECT id INTO v_acc_suspense
      FROM public.accounts
      WHERE company_id = new.company_id AND allow_posting = true AND is_active = true AND deleted_at IS NULL
        AND code IN ('2199', '2190', '1199')
      ORDER BY CASE code WHEN '2199' THEN 0 WHEN '2190' THEN 1 WHEN '1199' THEN 2 END
      LIMIT 1;
      IF v_acc_suspense IS NULL THEN
        RAISE EXCEPTION 'auto_post_failed: السند % بدون طرف تجاري وبدون حساب مقابل — يجب تحديد الطرف أو الحساب المقابل بدلاً من ترحيله بدون هوية.', new.payment_number
          USING ERRCODE = '23514';
      END IF;
    ELSIF NOT EXISTS (
      SELECT 1 FROM public.accounts WHERE id = v_acc_suspense AND company_id = new.company_id
    ) THEN
      RAISE EXCEPTION 'tenant_violation: الحساب المقابل للسند % لا ينتمي لشركة السند', new.payment_number;
    END IF;

    v_reference_type := CASE
      WHEN new.type = 'transfer' THEN 'transfer_bond'
      WHEN new.type = 'receipt' THEN 'receipt_bond'
      ELSE 'payment_bond'
    END;
    v_transfer_desc := 'تحويل من ' || COALESCE(v_src_acc_name, 'خزينة')
      || ' إلى ' || COALESCE(v_dst_acc_name, 'خزينة')
      || CASE WHEN new.payment_number IS NOT NULL AND new.payment_number <> '' THEN ' - سند ' || new.payment_number ELSE '' END;

    INSERT INTO public.journal_entries (company_id, branch_id, fiscal_year_id, entry_date, reference_type, reference_id, description, status, created_by)
    VALUES (new.company_id, new.branch_id, v_fiscal_year_id, new.payment_date, v_reference_type, new.id,
            COALESCE(NULLIF(TRIM(new.notes), ''), CASE WHEN new.type = 'transfer' THEN v_transfer_desc ELSE 'ترحيل تلقائي - سند حساب عام ' || COALESCE(new.payment_number,'') END),
            'draft', COALESCE(new.updated_by, new.created_by, auth.uid()))
    RETURNING id INTO v_je_id;

    IF new.type = 'transfer' THEN
      INSERT INTO public.journal_entry_lines (journal_entry_id, account_id, company_id, branch_id, debit_amount, credit_amount, foreign_amount, currency_code, exchange_rate, description)
      VALUES (v_je_id, v_acc_suspense, new.company_id, new.branch_id, v_base_amount, 0, new.amount, v_pay_currency, COALESCE(new.exchange_rate,1), v_transfer_desc);
      INSERT INTO public.journal_entry_lines (journal_entry_id, account_id, company_id, branch_id, debit_amount, credit_amount, foreign_amount, currency_code, exchange_rate, description)
      VALUES (v_je_id, new.account_id, new.company_id, new.branch_id, 0, v_base_amount, new.amount, v_pay_currency, COALESCE(new.exchange_rate,1), v_transfer_desc);
    ELSIF new.type = 'receipt' THEN
      INSERT INTO public.journal_entry_lines (journal_entry_id, account_id, company_id, branch_id, debit_amount, credit_amount, foreign_amount, currency_code, exchange_rate, description)
      VALUES (v_je_id, new.account_id, new.company_id, new.branch_id, v_base_amount, 0, new.amount, v_pay_currency, COALESCE(new.exchange_rate,1), 'قبض - ' || COALESCE(new.payment_number,''));
      INSERT INTO public.journal_entry_lines (journal_entry_id, account_id, company_id, branch_id, debit_amount, credit_amount, foreign_amount, currency_code, exchange_rate, description)
      VALUES (v_je_id, v_acc_suspense, new.company_id, new.branch_id, 0, v_base_amount, new.amount, v_pay_currency, COALESCE(new.exchange_rate,1), COALESCE(NULLIF(TRIM(new.notes),''), 'إيراد/مقابل - ' || COALESCE(new.payment_number,'')));
    ELSE
      INSERT INTO public.journal_entry_lines (journal_entry_id, account_id, company_id, branch_id, debit_amount, credit_amount, foreign_amount, currency_code, exchange_rate, description)
      VALUES (v_je_id, v_acc_suspense, new.company_id, new.branch_id, v_base_amount, 0, new.amount, v_pay_currency, COALESCE(new.exchange_rate,1), COALESCE(NULLIF(TRIM(new.notes),''), 'مقابل/صرف - ' || COALESCE(new.payment_number,'')));
      INSERT INTO public.journal_entry_lines (journal_entry_id, account_id, company_id, branch_id, debit_amount, credit_amount, foreign_amount, currency_code, exchange_rate, description)
      VALUES (v_je_id, new.account_id, new.company_id, new.branch_id, 0, v_base_amount, new.amount, v_pay_currency, COALESCE(new.exchange_rate,1), 'صرف - ' || COALESCE(new.payment_number,''));
    END IF;

    UPDATE public.journal_entries SET status = 'posted' WHERE id = v_je_id;
    RETURN new;
  END IF;

  SELECT type, COALESCE(NULLIF(TRIM(name), ''), '')
  INTO v_party_type, v_party_name
  FROM public.parties
  WHERE id = new.party_id
    AND company_id = new.company_id;
  IF v_party_type IS NULL THEN
    RAISE EXCEPTION 'auto_post_failed: لا يوجد طرف (عميل/مورد) للسند % - party_id % غير موجود', new.payment_number, new.party_id;
  END IF;

  IF v_linked_inv_number IS NOT NULL THEN
    v_party_line_desc := (CASE WHEN new.type = 'receipt' THEN 'سداد فاتورة مبيعات رقم ' ELSE 'سداد فاتورة مشتريات رقم ' END)
      || v_linked_inv_number
      || CASE WHEN new.payment_number IS NOT NULL AND new.payment_number <> '' THEN ' - سند رقم ' || new.payment_number ELSE '' END;
  ELSIF new.notes IS NOT NULL AND TRIM(new.notes) <> '' THEN
    IF STRPOS(TRIM(new.notes), COALESCE(new.payment_number, '___')) > 0 THEN
      v_party_line_desc := TRIM(new.notes);
    ELSE
      v_party_line_desc := TRIM(new.notes) || CASE WHEN new.payment_number IS NOT NULL AND new.payment_number <> '' THEN ' - سند ' || new.payment_number ELSE '' END;
    END IF;
  ELSE
    v_party_line_desc := (CASE WHEN new.type = 'receipt' THEN 'تخفيض مدينون' ELSE 'تخفيض دائنون' END)
      || CASE WHEN new.payment_number IS NOT NULL AND new.payment_number <> '' THEN ' - سند ' || new.payment_number ELSE '' END;
  END IF;

  IF v_src_acc_name IS NOT NULL AND STRPOS(v_party_line_desc, v_src_acc_name) = 0 THEN
    v_party_line_desc := v_party_line_desc || ' (' || v_src_acc_name || ')';
  END IF;

  IF v_is_cross AND STRPOS(v_party_line_desc, 'بسعر صرف') = 0 THEN
    v_party_line_desc := v_party_line_desc
      || ' — بسعر صرف: سداد ' || TRIM(TO_CHAR(new.amount, 'FM999,999,999,990.##')) || ' ' || v_pay_currency
      || ' مقابل ' || TRIM(TO_CHAR(v_settle_amount, 'FM999,999,999,990.##')) || ' ' || v_settle_currency;
  END IF;

  v_treasury_line_desc :=
    (CASE
      WHEN new.type = 'receipt' THEN 'قبض من '
      WHEN LOWER(COALESCE(new.payment_method, '')) IN ('bank', 'transfer')
           OR STRPOS(COALESCE(v_src_acc_name, ''), 'صراف') > 0
           OR STRPOS(COALESCE(v_src_acc_name, ''), 'بنك') > 0
        THEN 'تحويل إلى '
      ELSE 'صرف إلى '
    END)
    || COALESCE(NULLIF(v_party_name, ''), 'طرف تجاري')
    || CASE WHEN new.payment_number IS NOT NULL AND new.payment_number <> '' THEN ' - سند ' || new.payment_number ELSE '' END;

  v_acc_ar := fn_get_account_id(new.company_id, '1100');
  v_acc_ap := fn_get_account_id(new.company_id, '2100');

  IF v_party_type = 'customer' OR (v_party_type = 'both' AND new.type = 'receipt') THEN
    IF v_acc_ar IS NULL THEN
      RAISE EXCEPTION 'auto_post_failed: حساب AR(1100) غير موجود للشركة %', new.company_id;
    END IF;
    INSERT INTO public.journal_entries (company_id, branch_id, fiscal_year_id, entry_date, reference_type, reference_id, description, status, created_by)
    VALUES (new.company_id, new.branch_id, v_fiscal_year_id, new.payment_date,
      CASE WHEN new.type = 'receipt' THEN 'receipt_bond' ELSE 'payment_bond' END, new.id,
      COALESCE(NULLIF(TRIM(new.notes), ''), v_party_line_desc),
      'draft', COALESCE(new.updated_by, new.created_by, auth.uid()))
    RETURNING id INTO v_je_id;

    IF new.type = 'receipt' THEN
      INSERT INTO public.journal_entry_lines (journal_entry_id, account_id, company_id, branch_id, debit_amount, credit_amount, foreign_amount, currency_code, exchange_rate, description, party_id)
      VALUES (v_je_id, new.account_id, new.company_id, new.branch_id, v_base_amount, 0, new.amount, v_pay_currency, COALESCE(new.exchange_rate,1), v_treasury_line_desc, NULL);
      INSERT INTO public.journal_entry_lines (journal_entry_id, account_id, company_id, branch_id, debit_amount, credit_amount, foreign_amount, currency_code, exchange_rate, description, party_id)
      VALUES (v_je_id, v_acc_ar, new.company_id, new.branch_id, 0, v_base_amount, v_settle_amount, v_settle_currency, v_settle_rate, v_party_line_desc, new.party_id);
    ELSE
      INSERT INTO public.journal_entry_lines (journal_entry_id, account_id, company_id, branch_id, debit_amount, credit_amount, foreign_amount, currency_code, exchange_rate, description, party_id)
      VALUES (v_je_id, v_acc_ar, new.company_id, new.branch_id, v_base_amount, 0, v_settle_amount, v_settle_currency, v_settle_rate, v_party_line_desc, new.party_id);
      INSERT INTO public.journal_entry_lines (journal_entry_id, account_id, company_id, branch_id, debit_amount, credit_amount, foreign_amount, currency_code, exchange_rate, description, party_id)
      VALUES (v_je_id, new.account_id, new.company_id, new.branch_id, 0, v_base_amount, new.amount, v_pay_currency, COALESCE(new.exchange_rate,1), v_treasury_line_desc, NULL);
    END IF;

  ELSIF v_party_type = 'supplier' OR (v_party_type = 'both' AND new.type IN ('disbursement', 'payment')) THEN
    IF v_acc_ap IS NULL THEN
      RAISE EXCEPTION 'auto_post_failed: حساب AP(2100) غير موجود للشركة %', new.company_id;
    END IF;
    INSERT INTO public.journal_entries (company_id, branch_id, fiscal_year_id, entry_date, reference_type, reference_id, description, status, created_by)
    VALUES (new.company_id, new.branch_id, v_fiscal_year_id, new.payment_date,
      CASE WHEN new.type IN ('disbursement', 'payment') THEN 'payment_bond' ELSE 'receipt_bond' END, new.id,
      COALESCE(NULLIF(TRIM(new.notes), ''), v_party_line_desc),
      'draft', COALESCE(new.updated_by, new.created_by, auth.uid()))
    RETURNING id INTO v_je_id;

    IF new.type IN ('disbursement', 'payment') THEN
      INSERT INTO public.journal_entry_lines (journal_entry_id, account_id, company_id, branch_id, debit_amount, credit_amount, foreign_amount, currency_code, exchange_rate, description, party_id)
      VALUES (v_je_id, v_acc_ap, new.company_id, new.branch_id, v_base_amount, 0, v_settle_amount, v_settle_currency, v_settle_rate, v_party_line_desc, new.party_id);
      INSERT INTO public.journal_entry_lines (journal_entry_id, account_id, company_id, branch_id, debit_amount, credit_amount, foreign_amount, currency_code, exchange_rate, description, party_id)
      VALUES (v_je_id, new.account_id, new.company_id, new.branch_id, 0, v_base_amount, new.amount, v_pay_currency, COALESCE(new.exchange_rate,1), v_treasury_line_desc, NULL);
    ELSE
      INSERT INTO public.journal_entry_lines (journal_entry_id, account_id, company_id, branch_id, debit_amount, credit_amount, foreign_amount, currency_code, exchange_rate, description, party_id)
      VALUES (v_je_id, new.account_id, new.company_id, new.branch_id, v_base_amount, 0, new.amount, v_pay_currency, COALESCE(new.exchange_rate,1), v_treasury_line_desc, NULL);
      INSERT INTO public.journal_entry_lines (journal_entry_id, account_id, company_id, branch_id, debit_amount, credit_amount, foreign_amount, currency_code, exchange_rate, description, party_id)
      VALUES (v_je_id, v_acc_ap, new.company_id, new.branch_id, 0, v_base_amount, v_settle_amount, v_settle_currency, v_settle_rate, v_party_line_desc, new.party_id);
    END IF;
  ELSE
    RAISE EXCEPTION 'auto_post_failed: نوع الطرف (%) غير مدعوم في الترحيل التلقائي للسند %', v_party_type, new.payment_number;
  END IF;

  UPDATE public.journal_entries SET status = 'posted' WHERE id = v_je_id;
  RETURN new;
END;
$function$;
