-- ============================================================================
-- Migration: 20261220070000_security_invoker_and_write_role_guard.sql
-- Purpose (Phase 1 Security & Backend Hardening):
--   1. Switch public.party_balances to security_invoker = true (clears the
--      Supabase security_definer_view ERROR advisor).
--   2. Move wave-75 backup tables from public to internal_accounting
--      (preserving all rows while shrinking exposed public schema surface).
--   3. Introduce centralized public.fn_assert_write_role(...) helper and wire
--      it into all 7 core financial write RPCs with zero signature changes.
--   4. Enforce explicit least-privilege REVOKE/GRANT on every touched object.
-- ============================================================================

-- 1. Fix security_definer_view ERROR on public.party_balances
ALTER VIEW public.party_balances SET (security_invoker = true);

-- 2. Relocate historical wave-75 backup tables out of public schema
ALTER TABLE IF EXISTS public.product_cost_cleanup_backup_wave75 SET SCHEMA internal_accounting;
ALTER TABLE IF EXISTS public.product_stock_wac_backup_wave75 SET SCHEMA internal_accounting;

-- 3. Centralized write-role guard helper
CREATE OR REPLACE FUNCTION public.fn_assert_write_role(
  p_company_id uuid,
  p_allowed_roles text[],
  p_action_label text DEFAULT 'هذه العملية'
)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_claims text := current_setting('request.jwt.claims', true);
  v_uid    uuid := auth.uid();
  v_role   text;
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

  SELECT ucr.role INTO v_role
  FROM public.user_company_roles ucr
  WHERE ucr.user_id = v_uid
    AND ucr.company_id = p_company_id
  LIMIT 1;

  IF v_role IS NULL THEN
    SELECT up.role INTO v_role
    FROM public.user_profiles up
    WHERE up.id = v_uid
      AND up.company_id = p_company_id
    LIMIT 1;
  END IF;

  IF v_role IS NULL OR NOT (v_role = ANY(COALESCE(p_allowed_roles, ARRAY[]::text[]))) THEN
    RAISE EXCEPTION 'access_denied: عذراً، لا تمتلك صلاحية %',
      COALESCE(NULLIF(btrim(p_action_label), ''), 'هذه العملية')
      USING ERRCODE = '42501';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_assert_write_role(uuid, text[], text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_assert_write_role(uuid, text[], text) TO service_role;

-- 4. commit_purchase_invoice
CREATE OR REPLACE FUNCTION public.commit_purchase_invoice(p_company_id uuid, p_user_id uuid, p_supplier_id uuid, p_items jsonb, p_exchange_rate numeric DEFAULT 1.0, p_currency text DEFAULT 'SAR'::text, p_issue_date date DEFAULT CURRENT_DATE, p_payment_method text DEFAULT 'credit'::text, p_payment_account_id uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text, p_invoice_number text DEFAULT NULL::text, p_branch_id uuid DEFAULT NULL::uuid, p_due_date date DEFAULT NULL::date, p_paid_amount numeric DEFAULT 0, p_idempotency_key text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid                  uuid := auth.uid();
  v_invoice_id           uuid;
  v_existing_inv         record;
  v_gen_number           text;
  v_currency             text;
  v_eff_rate             numeric;
  v_doc_subtotal         numeric(18,2) := 0;
  v_doc_tax              numeric(18,2) := 0;
  v_doc_discount         numeric(18,2) := 0;
  v_doc_total            numeric(18,2) := 0;
  v_base_subtotal        numeric(18,2) := 0;
  v_base_tax             numeric(18,2) := 0;
  v_base_discount        numeric(18,2) := 0;
  v_base_total           numeric(18,2) := 0;
  v_item                 jsonb;
  v_product              record;
  v_primary_wh_id        uuid;
  v_item_wh_id           uuid;
  v_journal_id           uuid;
  v_qty                  numeric;
  v_unit_cost            numeric;
  v_unit_cost_base       numeric;
  v_item_tax             numeric;
  v_item_discount        numeric;
  v_line_total           numeric;
  v_actual_paid          numeric;
  v_status               text;
BEGIN
  p_branch_id := public.fn_resolve_authorized_branch(p_company_id, p_branch_id);
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'access_denied: يتطلب تسجيل الدخول' USING ERRCODE = '42501';
  END IF;
  PERFORM public.fn_assert_write_role(
    p_company_id,
    ARRAY['owner', 'admin', 'manager', 'accountant', 'warehouse'],
    'إنشاء فواتير مشتريات'
  );

  IF p_idempotency_key IS NOT NULL AND TRIM(p_idempotency_key) <> '' THEN
    SELECT id, invoice_number, total_amount, total_document_amount, tax_amount, currency_code, exchange_rate, status
    INTO v_existing_inv
    FROM public.invoices
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key
    LIMIT 1;
    IF FOUND THEN
      RETURN jsonb_build_object(
        'id',                    v_existing_inv.id,
        'invoice_number',        v_existing_inv.invoice_number,
        'total_amount',          v_existing_inv.total_amount,
        'total_document_amount', v_existing_inv.total_document_amount,
        'tax_amount',            v_existing_inv.tax_amount,
        'currency',              v_existing_inv.currency_code,
        'exchange_rate',         v_existing_inv.exchange_rate,
        'status',                v_existing_inv.status,
        'idempotent',            true
      );
    END IF;
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'يجب أن تحتوي فاتورة المشتريات على صنف واحد على الأقل';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM fiscal_years
    WHERE company_id = p_company_id
      AND p_issue_date BETWEEN start_date AND end_date
      AND is_closed = false
  ) THEN
    RAISE EXCEPTION 'تاريخ الفاتورة يقع خارج سنة مالية مفتوحة';
  END IF;

  v_currency := UPPER(TRIM(COALESCE(NULLIF(p_currency, ''), 'SAR')));
  IF v_currency = 'SAR' THEN
    v_eff_rate := 1;
  ELSIF v_currency = 'YER' THEN
    IF COALESCE(p_exchange_rate, 0) <= 0 OR p_exchange_rate = 1 THEN
      RAISE EXCEPTION 'سعر صرف الريال اليمني غير صالح (%)' , p_exchange_rate USING ERRCODE = '23514';
    END IF;
    v_eff_rate := CASE WHEN p_exchange_rate > 1 THEN ROUND(1.0 / p_exchange_rate, 6) ELSE p_exchange_rate END;
  ELSE
    IF COALESCE(p_exchange_rate, 0) <= 0 THEN
      RAISE EXCEPTION 'سعر الصرف يجب أن يكون أكبر من صفر';
    END IF;
    v_eff_rate := p_exchange_rate;
  END IF;

  IF p_payment_account_id IS NOT NULL THEN
    PERFORM public.fn_assert_active_currency_treasury_account(p_payment_account_id, p_company_id, v_currency, 'p_payment_account_id');
  END IF;

  IF p_branch_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM branches WHERE id = p_branch_id AND company_id = p_company_id) THEN
      RAISE EXCEPTION 'الفرع المحدد لا ينتمي للشركة';
    END IF;
  END IF;

  IF p_supplier_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM parties WHERE id = p_supplier_id AND company_id = p_company_id) THEN
      RAISE EXCEPTION 'المورد المحدد لا ينتمي للشركة';
    END IF;
  END IF;

  SELECT id INTO v_primary_wh_id FROM warehouses
  WHERE company_id=p_company_id AND (p_branch_id IS NULL OR branch_id = p_branch_id) AND is_primary=true AND deleted_at IS NULL LIMIT 1;
  IF v_primary_wh_id IS NULL THEN
    SELECT id INTO v_primary_wh_id FROM warehouses
    WHERE company_id=p_company_id AND (p_branch_id IS NULL OR branch_id = p_branch_id) AND deleted_at IS NULL LIMIT 1;
  END IF;
  IF v_primary_wh_id IS NULL THEN
    SELECT id INTO v_primary_wh_id FROM warehouses
    WHERE company_id=p_company_id AND deleted_at IS NULL ORDER BY is_primary DESC, created_at ASC LIMIT 1;
  END IF;
  IF v_primary_wh_id IS NULL THEN
    RAISE EXCEPTION 'لا يوجد مستودع مُعرَّف للشركة/الفرع';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM accounts WHERE company_id=p_company_id AND code='2100') THEN
    RAISE EXCEPTION 'حساب الدائنين (2100) غير موجود';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM accounts WHERE company_id=p_company_id AND code='1200') THEN
    RAISE EXCEPTION 'حساب المخزون (1200) غير موجود';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('invoice_number:' || p_company_id::text || ':purchase'));

  v_gen_number := CASE
    WHEN p_invoice_number IS NOT NULL AND TRIM(p_invoice_number) != ''
    THEN p_invoice_number
    ELSE generate_invoice_number(p_company_id, 'purchase', p_branch_id)
  END;

  INSERT INTO invoices(
    company_id, branch_id, party_id, invoice_number, type, status,
    issue_date, due_date, notes, created_by, currency_code, exchange_rate,
    payment_method, payment_account_id,
    subtotal_document_amount, total_document_amount,
    subtotal, tax_amount, discount_amount, total_amount, paid_amount, advance_payment,
    idempotency_key
  ) VALUES (
    p_company_id, p_branch_id, p_supplier_id, v_gen_number, 'purchase', 'draft',
    p_issue_date, p_due_date, p_notes, v_uid, v_currency, v_eff_rate,
    p_payment_method, p_payment_account_id,
    0, 0,
    0, 0, 0, 0, 0, 0,
    NULLIF(TRIM(COALESCE(p_idempotency_key, '')), '')
  ) RETURNING id INTO v_invoice_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    SELECT * INTO v_product FROM products
    WHERE id=(v_item->>'product_id')::uuid AND company_id=p_company_id AND deleted_at IS NULL;
    IF v_product IS NULL THEN
      RAISE EXCEPTION 'المنتج غير موجود: %', v_item->>'product_id';
    END IF;

    v_item_wh_id := NULLIF(BTRIM(COALESCE(v_item->>'warehouse_id', '')), '')::uuid;
    IF v_item_wh_id IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM warehouses WHERE id = v_item_wh_id AND company_id = p_company_id AND deleted_at IS NULL) THEN
        v_item_wh_id := v_primary_wh_id;
      END IF;
    ELSE
      v_item_wh_id := v_primary_wh_id;
    END IF;

    v_qty           := COALESCE((v_item->>'quantity')::numeric, 0);
    v_unit_cost     := COALESCE((v_item->>'unit_cost')::numeric, (v_item->>'unit_price')::numeric, v_product.purchase_price, 0);
    v_item_tax      := COALESCE((v_item->>'tax_amount')::numeric, 0);
    v_item_discount := COALESCE((v_item->>'discount_amount')::numeric, (v_item->>'discount')::numeric, 0);
    v_line_total    := ROUND((v_qty * v_unit_cost) - v_item_discount + v_item_tax, 2);

    IF v_qty <= 0 THEN RAISE EXCEPTION 'الكمية يجب أن تكون أكبر من صفر'; END IF;

    v_unit_cost_base := ROUND(v_unit_cost * v_eff_rate, 4);

    INSERT INTO invoice_items(
      invoice_id, product_id, description, quantity,
      unit_price, cost_price, discount_amount, tax_amount,
      tax_rate_id, total, company_id
    ) VALUES (
      v_invoice_id, v_product.id, v_product.name_ar, v_qty,
      v_unit_cost, v_unit_cost_base, v_item_discount, v_item_tax,
      NULLIF(v_item->>'tax_rate_id','')::uuid,
      v_line_total, p_company_id
    );

    IF COALESCE(v_product.item_type, 'product') <> 'service' THEN
      INSERT INTO inventory_transactions(
        company_id, product_id, warehouse_id, quantity,
        transaction_type, reference_type, reference_id, created_by,
        unit_cost, total_cost
      ) VALUES (
        p_company_id, v_product.id, v_item_wh_id, v_qty,
        'purchase', 'invoice', v_invoice_id, v_uid,
        v_unit_cost_base, ROUND(v_qty * v_unit_cost_base, 4)
      );
    END IF;

    v_doc_subtotal := v_doc_subtotal + ROUND((v_qty * v_unit_cost) - v_item_discount, 2);
    v_doc_discount := v_doc_discount + v_item_discount;
    v_doc_tax      := v_doc_tax + v_item_tax;
    v_doc_total    := v_doc_total + v_line_total;
  END LOOP;

  v_base_total    := ROUND(v_doc_total * v_eff_rate, 2);
  v_base_tax      := ROUND(v_doc_tax * v_eff_rate, 2);
  v_base_discount := ROUND(v_doc_discount * v_eff_rate, 2);
  v_base_subtotal := ROUND(v_base_total - v_base_tax, 2);

  IF COALESCE(p_payment_method,'credit') <> 'credit' THEN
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

  PERFORM set_config('app.rpc_authorized', 'true', true);

  UPDATE invoices
  SET subtotal_document_amount = v_doc_subtotal,
      total_document_amount    = v_doc_total,
      subtotal                 = v_base_subtotal,
      tax_amount               = v_base_tax,
      discount_amount          = v_base_discount,
      total_amount             = v_base_total,
      paid_amount              = v_actual_paid,
      advance_payment          = v_actual_paid,
      status                   = v_status
  WHERE id = v_invoice_id;

  SELECT je.id INTO v_journal_id
  FROM journal_entries je
  WHERE je.reference_id = v_invoice_id
    AND je.reference_type = 'purchase_invoice'
    AND je.deleted_at IS NULL
  LIMIT 1;

  IF v_journal_id IS NULL THEN
    RAISE EXCEPTION 'فشل الترحيل المحاسبي التلقائي لفاتورة الشراء % - لم يُنشأ أي قيد', v_gen_number;
  END IF;

  RETURN jsonb_build_object(
    'id',                    v_invoice_id,
    'invoice_number',        v_gen_number,
    'total_amount',          v_base_total,
    'total_document_amount', v_doc_total,
    'tax_amount',            v_base_tax,
    'currency',              v_currency,
    'exchange_rate',         v_eff_rate,
    'status',                v_status
  );
END;
$function$;

-- 5. create_financial_bond
CREATE OR REPLACE FUNCTION public.create_financial_bond(p_company_id uuid, p_bond_type text, p_amount numeric, p_currency_code text DEFAULT 'SAR'::text, p_exchange_rate numeric DEFAULT 1.0, p_foreign_amount numeric DEFAULT NULL::numeric, p_date date DEFAULT CURRENT_DATE, p_cash_account_id uuid DEFAULT NULL::uuid, p_counterparty_id uuid DEFAULT NULL::uuid, p_counterparty_type text DEFAULT 'party'::text, p_description text DEFAULT ''::text, p_invoice_id uuid DEFAULT NULL::uuid, p_user_id uuid DEFAULT NULL::uuid, p_payment_method text DEFAULT 'cash'::text, p_branch_id uuid DEFAULT NULL::uuid, p_idempotency_key text DEFAULT NULL::text, p_commission_amount numeric DEFAULT 0, p_commission_account_id uuid DEFAULT NULL::uuid, p_settlement_currency_code text DEFAULT NULL::text, p_settlement_amount numeric DEFAULT NULL::numeric, p_settlement_exchange_rate numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_journal_id uuid;
  v_fiscal_year_id uuid;
  v_payment_id uuid;
  v_main_payment_number text;
  v_existing_payment record;
  v_counterparty_account_id uuid;
  v_party_type text;
  v_party_name text;
  v_cash_account_name text;
  v_counterparty_account_name text;
  v_ref_type text;
  v_party_id uuid := NULL;
  v_base_amount numeric;
  v_foreign_amount numeric;
  v_effective_rate numeric;
  v_currency text;
  v_base_currency text;
  v_settlement_currency text;
  v_settlement_amount numeric;
  v_settlement_rate_to_base numeric;
  v_raw_settle_rate numeric;
  v_is_cross_currency boolean := false;
  v_computed_settle numeric;
  v_inv_type text;
  v_inv_currency text;
  v_inv_number text;
  v_inv_total numeric;
  v_inv_doc_total numeric;
  v_inv_paid numeric;
  v_inv_doc_paid numeric;
  v_inv_doc_remaining numeric;
  v_remaining numeric;
  v_prop_base numeric;
  v_alloc_amount numeric := 0;
  v_final_inv_status text := NULL;
  v_final_inv_paid numeric := NULL;
  v_final_inv_remaining_base numeric := NULL;
  v_final_inv_remaining_doc numeric := NULL;
  v_final_description text;
  v_route_label text;
  v_uid uuid := auth.uid();
  v_dr_account uuid;
  v_cr_account uuid;
  v_clean_idem text := NULLIF(btrim(p_idempotency_key), '');
  v_comm_amount numeric := COALESCE(p_commission_amount, 0);
  v_comm_payment_id uuid;
  v_comm_settle_amount numeric;
  v_comm_base_amount numeric;
BEGIN
  p_branch_id := public.fn_resolve_authorized_branch(p_company_id, p_branch_id);
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'access_denied: يتطلب تسجيل الدخول' USING ERRCODE = '42501';
  END IF;

  PERFORM public.fn_assert_write_role(
    p_company_id,
    ARRAY['owner', 'admin', 'manager', 'accountant', 'cashier'],
    'إنشاء سند مالي'
  );

  SELECT UPPER(COALESCE(NULLIF(TRIM(base_currency), ''), 'SAR'))
  INTO v_base_currency
  FROM public.companies
  WHERE id = p_company_id
  LIMIT 1;
  v_base_currency := COALESCE(v_base_currency, 'SAR');

  IF v_clean_idem IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('financial_bond:' || p_company_id::text || ':' || v_clean_idem));
    SELECT p.id, p.payment_number, p.amount, p.exchange_rate, p.currency_code,
           p.settlement_currency_code, p.settlement_amount, p.settlement_exchange_rate,
           p.notes, p.status, p.deleted_at
    INTO v_existing_payment
    FROM public.payments p
    WHERE p.company_id = p_company_id
      AND p.idempotency_key = v_clean_idem
    ORDER BY p.created_at ASC
    LIMIT 1;

    IF FOUND THEN
      SELECT je.id INTO v_journal_id
      FROM public.journal_entries je
      WHERE je.reference_id = v_existing_payment.id AND je.deleted_at IS NULL
      LIMIT 1;

      SELECT COALESCE(SUM(pa.amount), 0) INTO v_alloc_amount
      FROM public.payment_allocations pa
      WHERE pa.payment_id = v_existing_payment.id AND pa.deleted_at IS NULL;

      RETURN jsonb_build_object(
        'id', v_existing_payment.id,
        'payment_id', v_existing_payment.id,
        'payment_number', v_existing_payment.payment_number,
        'journal_id', v_journal_id,
        'base_amount', COALESCE(
          CASE WHEN UPPER(COALESCE(v_existing_payment.settlement_currency_code, '')) = v_base_currency THEN v_existing_payment.settlement_amount END,
          CASE WHEN UPPER(COALESCE(v_existing_payment.currency_code, '')) = 'YER' AND COALESCE(v_existing_payment.exchange_rate, 0) > 1
               THEN ROUND(v_existing_payment.amount / v_existing_payment.exchange_rate, 2) END,
          public.fn_to_base_amount(v_existing_payment.currency_code, v_existing_payment.amount, v_existing_payment.exchange_rate, v_base_currency)
        ),
        'foreign_amount', v_existing_payment.amount,
        'exchange_rate', v_existing_payment.exchange_rate,
        'settlement_currency_code', v_existing_payment.settlement_currency_code,
        'settlement_amount', v_existing_payment.settlement_amount,
        'settlement_exchange_rate', v_existing_payment.settlement_exchange_rate,
        'allocated_amount', v_alloc_amount,
        'description', v_existing_payment.notes,
        'status', 'success',
        'idempotent_replay', true,
        'was_voided_or_deleted', (v_existing_payment.deleted_at IS NOT NULL OR v_existing_payment.status IN ('void', 'cancelled'))
      );
    END IF;
  END IF;

  SELECT fy.id
  INTO v_fiscal_year_id
  FROM public.fiscal_years fy
  WHERE fy.company_id = p_company_id
    AND p_date BETWEEN fy.start_date AND fy.end_date
    AND fy.is_closed = false
  ORDER BY fy.start_date DESC
  LIMIT 1;

  IF v_fiscal_year_id IS NULL THEN
    RAISE EXCEPTION 'التاريخ يقع خارج سنة مالية مفتوحة';
  END IF;

  IF p_cash_account_id IS NULL THEN
    RAISE EXCEPTION 'حساب الصندوق / البنك إلزامي';
  END IF;

  v_currency := UPPER(TRIM(COALESCE(NULLIF(p_currency_code, ''), v_base_currency, 'SAR')));

  PERFORM public.fn_assert_active_currency_treasury_account(p_cash_account_id, p_company_id, v_currency, 'p_cash_account_id');
  SELECT COALESCE(NULLIF(TRIM(name_ar), ''), code)
  INTO v_cash_account_name
  FROM public.accounts
  WHERE id = p_cash_account_id AND company_id = p_company_id
  LIMIT 1;

  v_foreign_amount := COALESCE(NULLIF(p_foreign_amount, 0), p_amount);
  IF COALESCE(v_foreign_amount, 0) <= 0 THEN
    RAISE EXCEPTION 'invalid_amount: مبلغ السند يجب أن يكون أكبر من الصفر';
  END IF;

  IF v_comm_amount < 0 THEN
    RAISE EXCEPTION 'مبلغ العمولة غير صالح';
  END IF;
  IF v_comm_amount > 0 THEN
    IF p_commission_account_id IS NULL THEN
      RAISE EXCEPTION 'حساب مصروف العمولة إلزامي عند تحديد عمولة';
    END IF;
    PERFORM public.assert_account_belongs_to_company(p_commission_account_id, p_company_id, 'p_commission_account_id');
  END IF;

  IF v_currency = v_base_currency THEN
    v_effective_rate := 1.0;
    v_base_amount    := ROUND(v_foreign_amount, 2);
  ELSIF v_currency = 'YER' THEN
    IF COALESCE(p_exchange_rate, 0) <= 0 OR (p_exchange_rate >= 0.05 AND p_exchange_rate <= 50) THEN
      RAISE EXCEPTION 'invalid_currency_rate: سعر صرف الريال اليمني غير صالح أو معكوس (%)', p_exchange_rate USING ERRCODE = '23514';
    END IF;
    IF p_exchange_rate > 1 THEN
      v_effective_rate := ROUND(1.0 / p_exchange_rate, 8);
      v_base_amount    := ROUND(v_foreign_amount / p_exchange_rate, 2);
    ELSE
      v_effective_rate := ROUND(p_exchange_rate, 8);
      v_base_amount    := ROUND(v_foreign_amount * p_exchange_rate, 2);
    END IF;
  ELSE
    IF COALESCE(p_exchange_rate, 0) <= 0 THEN
      RAISE EXCEPTION 'invalid_currency_rate: سعر صرف العملة (%) غير صالح', v_currency USING ERRCODE = '23514';
    END IF;
    IF v_currency IN ('USD', 'OMR', 'EUR', 'GBP', 'AED', 'KWD', 'BHD', 'QAR') AND (p_exchange_rate = 1 OR p_exchange_rate < 0.5) THEN
      RAISE EXCEPTION 'invalid_currency_rate: سعر صرف العملة (%) غير صالح أو معكوس (%)', v_currency, p_exchange_rate USING ERRCODE = '23514';
    END IF;
    v_effective_rate := p_exchange_rate;
    v_base_amount    := ROUND(public.fn_to_base_amount(v_currency, v_foreign_amount, v_effective_rate, v_base_currency), 2);
  END IF;

  v_ref_type := CASE p_bond_type
    WHEN 'receipt' THEN 'receipt_bond'
    WHEN 'payment' THEN 'payment_bond'
    WHEN 'disbursement' THEN 'payment_bond'
    WHEN 'transfer' THEN 'transfer_bond'
    ELSE NULL
  END;
  IF v_ref_type IS NULL THEN
    RAISE EXCEPTION 'نوع السند غير صحيح: %', p_bond_type;
  END IF;

  IF p_invoice_id IS NOT NULL AND (p_bond_type = 'transfer' OR p_counterparty_type = 'account') THEN
    RAISE EXCEPTION 'invalid_invoice_allocation: لا يمكن ربط فاتورة بسند تحويل داخلي أو سند حساب عام' USING ERRCODE = '23514';
  END IF;

  IF p_bond_type = 'transfer' THEN
    PERFORM public.fn_assert_active_currency_treasury_account(p_counterparty_id, p_company_id, v_currency, 'p_counterparty_id (transfer target account)');
    v_counterparty_account_id := p_counterparty_id;
    SELECT COALESCE(NULLIF(TRIM(name_ar), ''), code)
    INTO v_counterparty_account_name
    FROM public.accounts
    WHERE id = p_counterparty_id AND company_id = p_company_id
    LIMIT 1;
  ELSIF p_counterparty_type = 'account' THEN
    PERFORM public.assert_account_belongs_to_company(p_counterparty_id, p_company_id, 'p_counterparty_id (account)');
    IF NOT EXISTS (
      SELECT 1 FROM public.accounts
      WHERE id = p_counterparty_id AND company_id = p_company_id AND is_active = true AND allow_posting = true AND deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'account_inactive: الحساب المقابل غير نشط أو غير مسموح بالترحيل عليه' USING ERRCODE = '23514';
    END IF;
    v_counterparty_account_id := p_counterparty_id;
    SELECT COALESCE(NULLIF(TRIM(name_ar), ''), code)
    INTO v_counterparty_account_name
    FROM public.accounts
    WHERE id = p_counterparty_id AND company_id = p_company_id
    LIMIT 1;
  ELSE
    PERFORM public.assert_party_belongs_to_company(p_counterparty_id, p_company_id, 'p_counterparty_id (party)');
    v_party_id := p_counterparty_id;
    SELECT type, COALESCE(NULLIF(TRIM(name), ''), '')
    INTO v_party_type, v_party_name
    FROM public.parties
    WHERE id = p_counterparty_id;
    IF v_party_type IS NULL THEN
      RAISE EXCEPTION 'الطرف التجاري غير موجود: %', p_counterparty_id;
    END IF;
  END IF;

  IF p_invoice_id IS NOT NULL THEN
    SELECT
      type,
      invoice_number,
      UPPER(COALESCE(NULLIF(TRIM(currency_code), ''), v_base_currency)),
      COALESCE(total_amount, 0),
      COALESCE(total_document_amount, 0),
      COALESCE(paid_amount, 0),
      GREATEST(0, COALESCE(total_amount, 0) - COALESCE(paid_amount, 0))
    INTO v_inv_type, v_inv_number, v_inv_currency, v_inv_total, v_inv_doc_total, v_inv_paid, v_remaining
    FROM public.invoices
    WHERE id = p_invoice_id AND company_id = p_company_id AND deleted_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'الفاتورة المحددة غير موجودة ضمن شركة السند';
    END IF;

    IF p_bond_type = 'receipt' AND v_inv_type NOT IN ('sale', 'sale_invoice') THEN
      RAISE EXCEPTION 'invalid_invoice_allocation: لا يمكن تخصيص سند قبض إلا على فاتورة مبيعات' USING ERRCODE = '23514';
    END IF;
    IF p_bond_type IN ('payment', 'disbursement') AND v_inv_type NOT IN ('purchase', 'purchase_invoice') THEN
      RAISE EXCEPTION 'invalid_invoice_allocation: لا يمكن تخصيص سند صرف إلا على فاتورة مشتريات' USING ERRCODE = '23514';
    END IF;

    IF COALESCE(v_remaining, 0) <= 0.005 THEN
      RAISE EXCEPTION 'الفاتورة المحددة مسددة بالكامل - لا يمكن تخصيص سند إضافي لها';
    END IF;

    IF NULLIF(UPPER(TRIM(COALESCE(p_settlement_currency_code, ''))), '') IS NOT NULL
       AND UPPER(TRIM(p_settlement_currency_code)) <> v_inv_currency THEN
      RAISE EXCEPTION 'تعذر تخصيص السند: عملة التسوية (%) تختلف عن عملة الفاتورة (%)',
        UPPER(TRIM(p_settlement_currency_code)), v_inv_currency;
    END IF;
  END IF;

  v_settlement_currency := v_currency;
  v_settlement_amount := v_foreign_amount;
  v_settlement_rate_to_base := v_effective_rate;

  IF v_party_id IS NOT NULL THEN
    v_settlement_currency := UPPER(TRIM(COALESCE(
      NULLIF(p_settlement_currency_code, ''),
      CASE WHEN p_invoice_id IS NOT NULL THEN v_inv_currency ELSE v_currency END
    )));

    IF v_settlement_currency <> v_currency THEN
      v_is_cross_currency := true;

      IF v_settlement_currency = v_base_currency THEN
        IF p_settlement_amount IS NOT NULL AND p_settlement_amount > 0 THEN
          v_settlement_amount := ROUND(p_settlement_amount, 2);
          IF ABS(v_settlement_amount - v_base_amount) > GREATEST(2.0, v_base_amount * 0.02) THEN
            RAISE EXCEPTION 'mismatch_settlement_amount: مبلغ التسوية (%) بعيد عن المقابل المحسوب بسعر الصرف (%)',
              v_settlement_amount, v_base_amount USING ERRCODE = '23514';
          END IF;
          v_base_amount := v_settlement_amount;
        ELSIF p_settlement_amount IS NOT NULL AND p_settlement_amount <= 0 THEN
          RAISE EXCEPTION 'invalid_settlement_amount: مبلغ التسوية يجب أن يكون أكبر من صفر' USING ERRCODE = '23514';
        ELSE
          v_settlement_amount := v_base_amount;
        END IF;
        v_settlement_rate_to_base := 1.0;

      ELSIF v_currency = v_base_currency THEN
        v_raw_settle_rate := COALESCE(
          NULLIF(p_settlement_exchange_rate, 0),
          CASE WHEN p_exchange_rate IS NOT NULL AND p_exchange_rate > 0 AND p_exchange_rate <> 1 THEN p_exchange_rate ELSE NULL END
        );

        IF v_raw_settle_rate IS NULL
           OR (v_settlement_currency = 'YER' AND v_raw_settle_rate >= 0.05 AND v_raw_settle_rate <= 50)
           OR (v_settlement_currency IN ('USD', 'OMR', 'EUR', 'GBP', 'AED', 'KWD', 'BHD', 'QAR') AND (v_raw_settle_rate = 1 OR v_raw_settle_rate < 0.5)) THEN
          SELECT lr.rate_to_base
          INTO v_raw_settle_rate
          FROM public.exchange_rates lr
          WHERE lr.company_id = p_company_id
            AND UPPER(TRIM(lr.currency_code)) = v_settlement_currency
            AND lr.effective_date <= p_date
          ORDER BY lr.effective_date DESC, lr.created_at DESC
          LIMIT 1;
        END IF;

        IF COALESCE(v_raw_settle_rate, 0) <= 0
           OR (v_settlement_currency = 'YER' AND v_raw_settle_rate >= 0.05 AND v_raw_settle_rate <= 50)
           OR (v_settlement_currency IN ('USD', 'OMR', 'EUR', 'GBP', 'AED', 'KWD', 'BHD', 'QAR') AND (v_raw_settle_rate = 1 OR v_raw_settle_rate < 0.5)) THEN
          RAISE EXCEPTION 'invalid_settlement_rate: يجب تحديد سعر صرف صالح لتسوية حساب العميل/المورد بعملة (%)',
            v_settlement_currency USING ERRCODE = '23514';
        END IF;

        IF v_settlement_currency = 'YER' THEN
          IF v_raw_settle_rate > 1 THEN
            v_computed_settle := ROUND(v_base_amount * v_raw_settle_rate, 2);
            v_settlement_rate_to_base := ROUND(1.0 / v_raw_settle_rate, 8);
          ELSE
            v_computed_settle := ROUND(v_base_amount / v_raw_settle_rate, 2);
            v_settlement_rate_to_base := ROUND(v_raw_settle_rate, 8);
          END IF;
        ELSE
          v_computed_settle := ROUND(v_base_amount / v_raw_settle_rate, 2);
          v_settlement_rate_to_base := ROUND(v_raw_settle_rate, 8);
        END IF;

        IF p_settlement_amount IS NOT NULL AND p_settlement_amount <= 0 THEN
          RAISE EXCEPTION 'invalid_settlement_amount: مبلغ التسوية يجب أن يكون أكبر من صفر' USING ERRCODE = '23514';
        ELSIF p_settlement_amount IS NOT NULL THEN
          v_settlement_amount := ROUND(p_settlement_amount, 2);
          IF ABS(v_settlement_amount - v_computed_settle) > GREATEST(2.0, v_computed_settle * 0.02) THEN
            RAISE EXCEPTION 'mismatch_settlement_amount: مبلغ التسوية (%) بعيد عن المقابل المحسوب بسعر الصرف (%)',
              v_settlement_amount, v_computed_settle USING ERRCODE = '23514';
          END IF;
        ELSE
          v_settlement_amount := v_computed_settle;
        END IF;

      ELSE
        v_raw_settle_rate := NULLIF(p_settlement_exchange_rate, 0);
        IF v_raw_settle_rate IS NULL
           OR (v_settlement_currency = 'YER' AND v_raw_settle_rate >= 0.05 AND v_raw_settle_rate <= 50)
           OR (v_settlement_currency IN ('USD', 'OMR', 'EUR', 'GBP', 'AED', 'KWD', 'BHD', 'QAR') AND (v_raw_settle_rate = 1 OR v_raw_settle_rate < 0.5)) THEN
          SELECT lr.rate_to_base
          INTO v_raw_settle_rate
          FROM public.exchange_rates lr
          WHERE lr.company_id = p_company_id
            AND UPPER(TRIM(lr.currency_code)) = v_settlement_currency
            AND lr.effective_date <= p_date
          ORDER BY lr.effective_date DESC, lr.created_at DESC
          LIMIT 1;
        END IF;

        IF COALESCE(v_raw_settle_rate, 0) <= 0
           OR (v_settlement_currency = 'YER' AND v_raw_settle_rate >= 0.05 AND v_raw_settle_rate <= 50)
           OR (v_settlement_currency IN ('USD', 'OMR', 'EUR', 'GBP', 'AED', 'KWD', 'BHD', 'QAR') AND (v_raw_settle_rate = 1 OR v_raw_settle_rate < 0.5)) THEN
          RAISE EXCEPTION 'invalid_settlement_rate: يجب تحديد سعر صرف صالح لتسوية حساب العميل/المورد بعملة (%)',
            v_settlement_currency USING ERRCODE = '23514';
        END IF;

        IF v_settlement_currency = 'YER' THEN
          IF v_raw_settle_rate > 1 THEN
            v_computed_settle := ROUND(v_base_amount * v_raw_settle_rate, 2);
            v_settlement_rate_to_base := ROUND(1.0 / v_raw_settle_rate, 8);
          ELSE
            v_computed_settle := ROUND(v_base_amount / v_raw_settle_rate, 2);
            v_settlement_rate_to_base := ROUND(v_raw_settle_rate, 8);
          END IF;
        ELSE
          v_computed_settle := ROUND(v_base_amount / v_raw_settle_rate, 2);
          v_settlement_rate_to_base := ROUND(v_raw_settle_rate, 8);
        END IF;

        IF p_settlement_amount IS NOT NULL AND p_settlement_amount <= 0 THEN
          RAISE EXCEPTION 'invalid_settlement_amount: مبلغ التسوية يجب أن يكون أكبر من صفر' USING ERRCODE = '23514';
        ELSIF p_settlement_amount IS NOT NULL THEN
          v_settlement_amount := ROUND(p_settlement_amount, 2);
          IF ABS(v_settlement_amount - v_computed_settle) > GREATEST(2.0, v_computed_settle * 0.02) THEN
            RAISE EXCEPTION 'mismatch_settlement_amount: مبلغ التسوية (%) بعيد عن المقابل المحسوب بسعر الصرف (%)',
              v_settlement_amount, v_computed_settle USING ERRCODE = '23514';
          END IF;
        ELSE
          v_settlement_amount := v_computed_settle;
        END IF;
      END IF;
    END IF;
  END IF;

  v_final_description := TRIM(COALESCE(p_description, ''));

  IF p_bond_type = 'transfer' THEN
    v_route_label := 'تحويل من ' || COALESCE(v_cash_account_name, 'خزينة') || ' إلى ' || COALESCE(v_counterparty_account_name, 'خزينة');
    IF v_final_description = '' THEN
      v_final_description := v_route_label;
    ELSIF STRPOS(v_final_description, COALESCE(v_cash_account_name, '___')) = 0
       OR STRPOS(v_final_description, COALESCE(v_counterparty_account_name, '___')) = 0 THEN
      v_final_description := v_route_label || ' — ' || v_final_description;
    END IF;
  ELSIF p_bond_type IN ('payment', 'disbursement') AND v_party_id IS NOT NULL THEN
    IF v_final_description = '' OR v_final_description = 'سند صرف لمورد' THEN
      v_final_description :=
        (CASE
          WHEN LOWER(COALESCE(p_payment_method, '')) IN ('bank', 'transfer')
               OR STRPOS(COALESCE(v_cash_account_name, ''), 'صراف') > 0
               OR STRPOS(COALESCE(v_cash_account_name, ''), 'بنك') > 0
            THEN 'تحويل من '
          ELSE 'صرف من '
        END)
        || COALESCE(v_cash_account_name, 'خزينة')
        || ' إلى '
        || (CASE WHEN v_party_type = 'supplier' THEN 'المورد ' ELSE '' END)
        || COALESCE(v_party_name, '');
    END IF;
  END IF;

  IF p_invoice_id IS NOT NULL AND v_inv_number IS NOT NULL
     AND (v_final_description = '' OR STRPOS(v_final_description, v_inv_number) = 0) THEN
    v_final_description := (CASE WHEN p_bond_type = 'receipt' THEN 'سداد فاتورة مبيعات رقم ' ELSE 'سداد فاتورة مشتريات رقم ' END)
      || v_inv_number
      || (CASE WHEN v_final_description <> '' THEN ' - ' || v_final_description ELSE '' END);
  END IF;

  IF v_is_cross_currency AND STRPOS(v_final_description, 'بسعر صرف') = 0 THEN
    v_final_description := TRIM(
      v_final_description || ' — بسعر صرف: سداد ' || TRIM(TO_CHAR(v_foreign_amount, 'FM999,999,999,990.##')) || ' ' || v_currency
      || ' مقابل ' || TRIM(TO_CHAR(v_settlement_amount, 'FM999,999,999,990.##')) || ' ' || v_settlement_currency
    );
  END IF;

  PERFORM set_config('app.rpc_authorized', 'true', true);

  INSERT INTO public.payments(
    company_id, branch_id, party_id, counterparty_account_id, type, amount, currency_code, exchange_rate,
    settlement_currency_code, settlement_amount, settlement_exchange_rate,
    payment_date, payment_method, account_id, reference_type, reference_id, notes, status, created_by, idempotency_key
  ) VALUES (
    p_company_id, p_branch_id, v_party_id, v_counterparty_account_id,
    CASE WHEN p_bond_type IN ('payment', 'disbursement') THEN 'disbursement' ELSE p_bond_type END,
    v_foreign_amount, v_currency, v_effective_rate,
    CASE WHEN v_is_cross_currency THEN v_settlement_currency ELSE NULL END,
    CASE WHEN v_is_cross_currency THEN v_settlement_amount ELSE NULL END,
    CASE WHEN v_is_cross_currency THEN ROUND(v_settlement_rate_to_base, 6) ELSE NULL END,
    p_date, p_payment_method, p_cash_account_id,
    CASE WHEN p_invoice_id IS NOT NULL THEN 'invoice' ELSE v_ref_type END,
    p_invoice_id,
    v_final_description, 'posted', v_uid, v_clean_idem
  ) RETURNING id, payment_number INTO v_payment_id, v_main_payment_number;

  SELECT id INTO v_journal_id
  FROM public.journal_entries
  WHERE reference_id = v_payment_id AND deleted_at IS NULL
  LIMIT 1;

  IF v_journal_id IS NULL THEN
    IF v_party_id IS NOT NULL THEN
      RAISE EXCEPTION 'auto_post_failed: لم يتم ترحيل السند تلقائياً كما هو متوقع';
    END IF;

    INSERT INTO public.journal_entries(
      company_id, branch_id, fiscal_year_id, entry_date, description, reference_type, reference_id, status, created_by
    ) VALUES (
      p_company_id, p_branch_id, v_fiscal_year_id, p_date, v_final_description, v_ref_type, v_payment_id, 'draft', v_uid
    ) RETURNING id INTO v_journal_id;

    IF p_bond_type = 'receipt' THEN
      v_dr_account := p_cash_account_id;
      v_cr_account := v_counterparty_account_id;
    ELSE
      v_dr_account := v_counterparty_account_id;
      v_cr_account := p_cash_account_id;
    END IF;

    INSERT INTO public.journal_entry_lines(
      journal_entry_id, account_id, party_id, debit_amount, credit_amount,
      description, currency_code, exchange_rate, foreign_amount, company_id, branch_id
    ) VALUES
      (v_journal_id, v_dr_account, NULL, v_base_amount, 0, v_final_description, v_currency, v_effective_rate, v_foreign_amount, p_company_id, p_branch_id),
      (v_journal_id, v_cr_account, NULL, 0, v_base_amount, v_final_description, v_currency, v_effective_rate, v_foreign_amount, p_company_id, p_branch_id);

    UPDATE public.journal_entries SET status = 'posted' WHERE id = v_journal_id;
  END IF;

  IF p_invoice_id IS NOT NULL THEN
    IF v_inv_currency <> v_base_currency AND v_inv_doc_total > 0 AND v_inv_total > 0 THEN
      v_inv_doc_paid := ROUND((v_inv_paid / v_inv_total) * v_inv_doc_total, 2);
      v_inv_doc_remaining := GREATEST(0, ROUND(v_inv_doc_total - v_inv_doc_paid, 2));

      IF v_settlement_amount >= (v_inv_doc_remaining - 0.01) THEN
        v_alloc_amount := LEAST(v_base_amount, v_remaining);
      ELSE
        v_prop_base := ROUND((v_settlement_amount / v_inv_doc_total) * v_inv_total, 2);
        v_alloc_amount := LEAST(v_prop_base, v_base_amount, GREATEST(0, ROUND(v_remaining - 0.02, 2)));
        IF v_alloc_amount <= 0 AND v_prop_base > 0 THEN
          v_alloc_amount := LEAST(v_prop_base, v_base_amount, v_remaining);
        END IF;
      END IF;
    ELSE
      v_alloc_amount := LEAST(v_base_amount, v_settlement_amount, v_remaining);
    END IF;

    IF v_alloc_amount > 0 THEN
      INSERT INTO public.payment_allocations(payment_id, invoice_id, amount, company_id)
      VALUES (v_payment_id, p_invoice_id, v_alloc_amount, p_company_id)
      ON CONFLICT DO NOTHING;
    END IF;

    SELECT status, COALESCE(paid_amount, 0)
    INTO v_final_inv_status, v_final_inv_paid
    FROM public.invoices
    WHERE id = p_invoice_id;

    v_final_inv_remaining_base := GREATEST(0, ROUND(v_inv_total - COALESCE(v_final_inv_paid, 0), 2));
    IF v_inv_currency <> v_base_currency AND v_inv_doc_total > 0 AND v_inv_total > 0 THEN
      v_final_inv_remaining_doc := GREATEST(
        0,
        ROUND(v_inv_doc_total - ROUND((COALESCE(v_final_inv_paid, 0) / v_inv_total) * v_inv_doc_total, 2), 2)
      );
    ELSE
      v_final_inv_remaining_doc := v_final_inv_remaining_base;
    END IF;
  END IF;

  IF v_comm_amount > 0 AND p_commission_account_id IS NOT NULL AND v_main_payment_number IS NOT NULL THEN
    IF v_is_cross_currency THEN
      IF v_currency = 'YER' AND COALESCE(p_exchange_rate, 0) > 1 THEN
        v_comm_base_amount := ROUND(v_comm_amount / p_exchange_rate, 4);
      ELSE
        v_comm_base_amount := ROUND(public.fn_to_base_amount(v_currency, v_comm_amount, v_effective_rate, v_base_currency), 4);
      END IF;
      IF v_settlement_currency = v_base_currency THEN
        v_comm_settle_amount := ROUND(v_comm_base_amount, 2);
      ELSIF v_settlement_rate_to_base > 0 THEN
        v_comm_settle_amount := ROUND(v_comm_base_amount / v_settlement_rate_to_base, 2);
      ELSE
        v_comm_settle_amount := NULL;
      END IF;
    ELSE
      v_comm_settle_amount := NULL;
    END IF;

    INSERT INTO public.payments(
      company_id, branch_id, party_id, counterparty_account_id, payment_number,
      type, amount, currency_code, exchange_rate,
      settlement_currency_code, settlement_amount, settlement_exchange_rate,
      payment_date, payment_method, account_id, reference_type, reference_id, notes, status, created_by
    ) VALUES (
      p_company_id, p_branch_id, NULL, p_commission_account_id, v_main_payment_number || ':comm',
      'disbursement', v_comm_amount, v_currency, v_effective_rate,
      CASE WHEN v_is_cross_currency THEN v_settlement_currency ELSE NULL END,
      CASE WHEN v_is_cross_currency THEN v_comm_settle_amount ELSE NULL END,
      CASE WHEN v_is_cross_currency THEN ROUND(v_settlement_rate_to_base, 6) ELSE NULL END,
      p_date, p_payment_method, p_cash_account_id, 'payment_bond', v_payment_id,
      'عمولة سند: ' || COALESCE(NULLIF(v_final_description, ''), v_main_payment_number),
      'posted', v_uid
    ) RETURNING id INTO v_comm_payment_id;
  END IF;

  RETURN jsonb_build_object(
    'id', v_payment_id,
    'payment_id', v_payment_id,
    'payment_number', v_main_payment_number,
    'journal_id', v_journal_id,
    'commission_payment_id', v_comm_payment_id,
    'base_amount', v_base_amount,
    'foreign_amount', v_foreign_amount,
    'exchange_rate', v_effective_rate,
    'settlement_currency_code', CASE WHEN v_is_cross_currency THEN v_settlement_currency ELSE NULL END,
    'settlement_amount', CASE WHEN v_is_cross_currency THEN v_settlement_amount ELSE NULL END,
    'settlement_exchange_rate', CASE WHEN v_is_cross_currency THEN ROUND(v_settlement_rate_to_base, 6) ELSE NULL END,
    'allocated_amount', v_alloc_amount,
    'invoice_status', v_final_inv_status,
    'invoice_remaining_base', v_final_inv_remaining_base,
    'invoice_remaining_doc', v_final_inv_remaining_doc,
    'description', v_final_description,
    'status', 'success'
  );
END;
$function$;

-- 6. void_bond
CREATE OR REPLACE FUNCTION public.void_bond(p_payment_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_payment record;
  v_comm record;
  v_new_jes uuid[];
  v_void_ref_type text;
BEGIN
  SELECT * INTO v_payment FROM public.payments WHERE id = p_payment_id AND deleted_at IS NULL FOR UPDATE;
  IF v_payment IS NULL OR v_payment.status = 'void' THEN
    RAISE EXCEPTION 'Payment not found or already voided';
  END IF;

  PERFORM public.fn_assert_write_role(
    v_payment.company_id,
    ARRAY['owner', 'admin', 'manager', 'accountant'],
    'إلغاء هذا السند'
  );
  PERFORM public.fn_assert_branch_access(v_payment.company_id, v_payment.branch_id);

  IF NOT EXISTS (
    SELECT 1 FROM public.fiscal_years
    WHERE company_id = v_payment.company_id
      AND v_payment.payment_date BETWEEN start_date AND end_date
      AND is_closed = false
  ) THEN
    RAISE EXCEPTION 'لا يمكن إلغاء سند في سنة مالية مغلقة';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.fiscal_years
    WHERE company_id = v_payment.company_id
      AND CURRENT_DATE BETWEEN start_date AND end_date
      AND is_closed = false
  ) THEN
    RAISE EXCEPTION 'لا يمكن إنشاء قيد عكسي في تاريخ اليوم لعدم وجود سنة مالية مفتوحة';
  END IF;

  v_void_ref_type := CASE WHEN v_payment.type = 'receipt' THEN 'receipt_bond_void' WHEN v_payment.type = 'transfer' THEN 'transfer_bond_void' ELSE 'payment_bond_void' END;
  PERFORM set_config('app.rpc_authorized', 'true', true);
  v_new_jes := public.fn_reverse_journal_entries(
    p_payment_id,
    ARRAY['receipt_bond', 'payment_bond', 'transfer_bond', 'receipt_bond_edit', 'payment_bond_edit', 'transfer_bond_edit', 'payment', 'voucher', 'customer_discount_adjustment'],
    v_void_ref_type,
    'عكس سند: ' || COALESCE(v_payment.payment_number, '') || ' - ',
    auth.uid(),
    v_payment.company_id
  );

  UPDATE public.payment_allocations SET deleted_at = now(), updated_at = now() WHERE payment_id = p_payment_id AND deleted_at IS NULL;
  PERFORM set_config('app.voiding_payment', 'true', true);
  UPDATE public.payments SET status = 'void', updated_at = now() WHERE id = p_payment_id;

  IF v_payment.payment_number IS NOT NULL THEN
    FOR v_comm IN
      SELECT * FROM public.payments
      WHERE company_id = v_payment.company_id
        AND payment_number = v_payment.payment_number || ':comm'
        AND deleted_at IS NULL
      FOR UPDATE
    LOOP
      PERFORM public.fn_reverse_journal_entries(
        v_comm.id,
        ARRAY['receipt_bond', 'payment_bond', 'transfer_bond', 'receipt_bond_edit', 'payment_bond_edit', 'transfer_bond_edit', 'payment', 'voucher', 'customer_discount_adjustment'],
        'payment_bond_void',
        'عكس عمولة/حسم سند: ' || COALESCE(v_comm.payment_number, '') || ' - ',
        auth.uid(),
        v_comm.company_id
      );
      IF v_comm.status <> 'void' THEN
        UPDATE public.payments SET status = 'void', updated_at = now() WHERE id = v_comm.id;
      END IF;
    END LOOP;
  END IF;

  PERFORM set_config('app.voiding_payment', 'false', true);
  BEGIN
    PERFORM public.audit_write('bond_voided', 'payments', p_payment_id, v_payment.company_id, jsonb_build_object('payment_number', v_payment.payment_number, 'type', v_payment.type, 'amount', v_payment.amount, 'reversal_journal_ids', v_new_jes));
  EXCEPTION WHEN OTHERS THEN NULL; END;
END;
$function$;

-- 7. void_expense
CREATE OR REPLACE FUNCTION public.void_expense(p_expense_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_expense RECORD;
  v_new_jes uuid[];
BEGIN
  SELECT * INTO v_expense FROM public.expenses WHERE id = p_expense_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Expense not found: %', p_expense_id;
  END IF;

  PERFORM public.fn_assert_write_role(
    v_expense.company_id,
    ARRAY['owner', 'admin', 'manager', 'accountant'],
    'إلغاء المصروفات'
  );

  PERFORM public.fn_assert_branch_access(v_expense.company_id, v_expense.branch_id);

  IF v_expense.status = 'void' THEN
    RAISE EXCEPTION 'Expense is already voided';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.fiscal_years
    WHERE company_id = v_expense.company_id AND v_expense.expense_date BETWEEN start_date AND end_date AND is_closed = false
  ) THEN
    RAISE EXCEPTION 'لا يمكن إلغاء مصروف في سنة مالية مغلقة';
  END IF;

  PERFORM set_config('app.rpc_authorized', 'true', true);

  v_new_jes := public.fn_reverse_journal_entries(
    p_expense_id, ARRAY['expense'], 'expense_void', 'عكس مصروف: ' || COALESCE(v_expense.description, '') || ' - ',
    auth.uid(), v_expense.company_id
  );

  PERFORM set_config('app.voiding_expense', 'true', true);
  UPDATE public.expenses SET status = 'void', updated_at = now() WHERE id = p_expense_id;
  PERFORM set_config('app.voiding_expense', 'false', true);

  BEGIN
    PERFORM public.audit_write(
      'expense_voided', 'expenses', p_expense_id, v_expense.company_id,
      jsonb_build_object(
        'amount', v_expense.amount,
        'voucher_number', v_expense.voucher_number,
        'description', v_expense.description,
        'reversal_journal_ids', v_new_jes
      )
    );
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  RETURN jsonb_build_object(
    'success', true,
    'expense_id', p_expense_id,
    'reversal_journal_ids', v_new_jes
  );
END;
$function$;

-- 8. void_invoice
CREATE OR REPLACE FUNCTION public.void_invoice(p_invoice_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_invoice              RECORD;
  v_new_jes              uuid[];
  v_pay                  RECORD;
  v_void_ref             text;
  v_affected_payment_ids uuid[] := ARRAY[]::uuid[];
BEGIN
  SELECT * INTO v_invoice
  FROM public.invoices
  WHERE id = p_invoice_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'invoice_not_found: %', p_invoice_id;
  END IF;

  PERFORM public.fn_assert_write_role(
    v_invoice.company_id,
    ARRAY['owner', 'admin', 'accountant'],
    'إلغاء الفواتير'
  );

  IF v_invoice.status = 'void' THEN
    RAISE EXCEPTION 'already_void: الفاتورة ملغية مسبقاً';
  END IF;

  PERFORM set_config('app.rpc_authorized', 'true', true);

  IF v_invoice.status = 'draft' THEN
    PERFORM set_config('app.voiding_invoice', 'true', true);
    UPDATE public.invoices SET status = 'void', updated_at = now() WHERE id = p_invoice_id;
    PERFORM set_config('app.voiding_invoice', 'false', true);
    PERFORM public.audit_write(
      'invoice_voided', 'invoices', p_invoice_id, v_invoice.company_id,
      jsonb_build_object('invoice_number', v_invoice.invoice_number, 'reversal_journal_count', 0)
    );
    RETURN jsonb_build_object('success', true, 'invoice_id', p_invoice_id, 'note', 'draft_cancelled');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.fiscal_years
    WHERE company_id = v_invoice.company_id
      AND CURRENT_DATE BETWEEN start_date AND end_date AND is_closed = false
  ) THEN
    RAISE EXCEPTION 'fiscal_year_closed: لا يمكن إلغاء فاتورة في سنة مالية مغلقة';
  END IF;

  PERFORM public.fn_reverse_inventory_for_reference(
    p_invoice_id,
    ARRAY['invoice', 'sale_invoice', 'sales_invoice', 'purchase_invoice', 'sale_return', 'sales_return', 'purchase_return'],
    'void_invoice'
  );

  v_new_jes := public.fn_reverse_journal_entries(
    p_invoice_id,
    ARRAY['invoice', 'sale_invoice', 'sales_invoice', 'purchase_invoice', 'sale_return', 'sales_return', 'purchase_return', 'receipt_bond', 'payment_bond', 'interbranch_fulfillment'],
    'invoice_void',
    'عكس: ' || v_invoice.invoice_number || ' - ',
    auth.uid(), v_invoice.company_id
  );

  UPDATE public.interbranch_fulfillment_orders
  SET status = 'cancelled',
      notes = COALESCE(notes || ' | ', '') || 'تم إلغاء الفاتورة',
      updated_at = now()
  WHERE invoice_id = p_invoice_id
    AND status <> 'cancelled';

  WITH released AS (
    UPDATE public.payment_allocations
    SET deleted_at = now(), updated_at = now()
    WHERE invoice_id = p_invoice_id AND deleted_at IS NULL
    RETURNING payment_id
  )
  SELECT COALESCE(array_agg(DISTINCT payment_id), ARRAY[]::uuid[])
  INTO v_affected_payment_ids
  FROM released;

  IF COALESCE(array_length(v_affected_payment_ids, 1), 0) > 0 THEN
    PERFORM set_config('app.voiding_payment', 'true', true);

    FOR v_pay IN
      SELECT DISTINCT p.id, p.payment_number, p.type
      FROM public.payments p
      WHERE p.id = ANY(v_affected_payment_ids)
        AND p.company_id = v_invoice.company_id
        AND p.deleted_at IS NULL
        AND p.status <> 'void'
        AND NOT EXISTS (
          SELECT 1
          FROM public.payment_allocations pa2
          WHERE pa2.payment_id = p.id
            AND pa2.deleted_at IS NULL
        )
    LOOP
      v_void_ref := CASE
        WHEN v_pay.type = 'receipt' THEN 'receipt_bond_void'
        WHEN v_pay.type = 'transfer' THEN 'transfer_bond_void'
        ELSE 'payment_bond_void'
      END;
      PERFORM public.fn_reverse_journal_entries(
        v_pay.id,
        ARRAY['receipt_bond', 'payment_bond', 'transfer_bond', 'payment', 'voucher'],
        v_void_ref,
        'عكس سند مرتبط بالفاتورة: ' || COALESCE(v_pay.payment_number, '') || ' - ',
        auth.uid(),
        v_invoice.company_id
      );
      UPDATE public.payments SET status = 'void', updated_at = now() WHERE id = v_pay.id;
    END LOOP;

    PERFORM set_config('app.voiding_payment', 'false', true);
  END IF;

  PERFORM set_config('app.voiding_invoice', 'true', true);
  UPDATE public.invoices
  SET status = 'void', paid_amount = 0, advance_payment = 0, updated_at = now()
  WHERE id = p_invoice_id;
  PERFORM set_config('app.voiding_invoice', 'false', true);

  PERFORM public.audit_write(
    'invoice_voided', 'invoices', p_invoice_id, v_invoice.company_id,
    jsonb_build_object('invoice_number', v_invoice.invoice_number, 'reversal_journal_count', coalesce(array_length(v_new_jes, 1), 0))
  );

  RETURN jsonb_build_object(
    'success', true, 'invoice_id', p_invoice_id, 'invoice_number', v_invoice.invoice_number,
    'reversal_journal_ids', v_new_jes
  );
END;
$function$;

-- 9. commit_purchase_return
CREATE OR REPLACE FUNCTION public.commit_purchase_return(p_company_id uuid, p_user_id uuid, p_supplier_id uuid, p_items jsonb, p_notes text, p_currency text, p_exchange_rate numeric, p_branch_id uuid DEFAULT NULL::uuid, p_return_reason text DEFAULT NULL::text, p_reference_invoice_id uuid DEFAULT NULL::uuid, p_idempotency_key text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid                  uuid := COALESCE(auth.uid(), p_user_id);
  v_user_role            text;
  v_fiscal_year_id       uuid;
  v_invoice_id           uuid;
  v_existing_inv         record;
  v_invoice_number       text;
  v_journal_id           uuid;
  v_currency             text;
  v_eff_rate             numeric;
  v_doc_subtotal         numeric(18,2) := 0;
  v_doc_total            numeric(18,2) := 0;
  v_base_subtotal        numeric(18,2) := 0;
  v_base_total           numeric(18,2) := 0;
  v_payable_account_id   uuid;
  v_inventory_account_id uuid;
  v_primary_wh_id        uuid;
  v_item_wh_id           uuid;
  v_item                 jsonb;
  v_product              RECORD;
  v_avail_qty            numeric;
BEGIN
  p_branch_id := public.fn_resolve_authorized_branch(p_company_id, p_branch_id);
  PERFORM public.fn_assert_company_access(p_company_id);

  PERFORM public.fn_assert_write_role(
    p_company_id,
    ARRAY['owner', 'admin', 'manager', 'accountant', 'cashier', 'warehouse'],
    'إنشاء مرتجع مشتريات'
  );

  IF p_idempotency_key IS NOT NULL AND TRIM(p_idempotency_key) <> '' THEN
    SELECT id, invoice_number, total_amount, total_document_amount, currency_code, status
    INTO v_existing_inv
    FROM public.invoices
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key
    LIMIT 1;
    IF FOUND THEN
      RETURN jsonb_build_object(
        'id',                    v_existing_inv.id,
        'invoice_number',        v_existing_inv.invoice_number,
        'total_base',            v_existing_inv.total_amount,
        'total_document_amount', v_existing_inv.total_document_amount,
        'currency',              v_existing_inv.currency_code,
        'status',                v_existing_inv.status,
        'idempotent',            true
      );
    END IF;
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'لا توجد أصناف في مرتجع المشتريات';
  END IF;

  SELECT id INTO v_fiscal_year_id
  FROM public.fiscal_years
  WHERE company_id = p_company_id
    AND CURRENT_DATE BETWEEN start_date AND end_date
    AND is_closed = false
  ORDER BY start_date DESC
  LIMIT 1;
  IF v_fiscal_year_id IS NULL THEN
    RAISE EXCEPTION 'التاريخ يقع خارج سنة مالية مفتوحة';
  END IF;

  v_currency := UPPER(TRIM(COALESCE(NULLIF(p_currency, ''), 'SAR')));
  IF v_currency = 'SAR' THEN
    v_eff_rate := 1;
  ELSIF v_currency = 'YER' THEN
    IF COALESCE(p_exchange_rate, 0) <= 0 OR p_exchange_rate = 1 THEN
      RAISE EXCEPTION 'سعر صرف الريال اليمني غير صالح (%)' , p_exchange_rate USING ERRCODE = '23514';
    END IF;
    v_eff_rate := CASE WHEN p_exchange_rate > 1 THEN ROUND(1.0 / p_exchange_rate, 6) ELSE p_exchange_rate END;
  ELSE
    IF COALESCE(p_exchange_rate, 0) <= 0 THEN
      RAISE EXCEPTION 'سعر الصرف يجب أن يكون أكبر من صفر';
    END IF;
    v_eff_rate := p_exchange_rate;
  END IF;

  SELECT id INTO v_payable_account_id FROM accounts
    WHERE company_id = p_company_id AND code = '2100' AND deleted_at IS NULL;
  IF v_payable_account_id IS NULL THEN
    RAISE EXCEPTION 'حساب ذمم الموردين (2100) غير موجود';
  END IF;

  SELECT id INTO v_inventory_account_id FROM accounts
    WHERE company_id = p_company_id AND code = '1200' AND deleted_at IS NULL;
  IF v_inventory_account_id IS NULL THEN
    RAISE EXCEPTION 'حساب المخزون (1200) غير موجود';
  END IF;

  IF p_branch_id IS NOT NULL THEN
    SELECT id INTO v_primary_wh_id FROM warehouses
      WHERE company_id = p_company_id AND branch_id = p_branch_id AND deleted_at IS NULL
      ORDER BY is_primary DESC, created_at ASC LIMIT 1;
  END IF;
  IF v_primary_wh_id IS NULL THEN
    SELECT id INTO v_primary_wh_id FROM warehouses
      WHERE company_id = p_company_id AND is_primary = true AND deleted_at IS NULL LIMIT 1;
  END IF;
  IF v_primary_wh_id IS NULL THEN
    SELECT id INTO v_primary_wh_id FROM warehouses
      WHERE company_id = p_company_id AND deleted_at IS NULL LIMIT 1;
  END IF;
  IF v_primary_wh_id IS NULL THEN
    RAISE EXCEPTION 'لا يوجد مستودع متاح لخصم مرتجع المشتريات';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('invoice_number:' || p_company_id::text || ':purchase_return'));

  v_invoice_number := public.generate_invoice_number(p_company_id, 'purchase_return', p_branch_id);

  INSERT INTO invoices(
    company_id, branch_id, fiscal_year_id, type, invoice_number, party_id,
    issue_date, notes, status, payment_method, currency_code, exchange_rate,
    subtotal_document_amount, total_document_amount,
    subtotal, tax_amount, total_amount, created_by, return_reason,
    reference_invoice_id, idempotency_key
  ) VALUES (
    p_company_id, p_branch_id, v_fiscal_year_id, 'purchase_return', v_invoice_number, p_supplier_id,
    CURRENT_DATE, p_notes, 'draft', 'credit', v_currency, v_eff_rate,
    0, 0,
    0, 0, 0, v_uid, p_return_reason,
    p_reference_invoice_id, NULLIF(TRIM(COALESCE(p_idempotency_key, '')), '')
  ) RETURNING id INTO v_invoice_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    SELECT * INTO v_product FROM products
      WHERE id = (v_item->>'product_id')::uuid
        AND company_id = p_company_id AND deleted_at IS NULL;
    IF v_product IS NULL THEN
      RAISE EXCEPTION 'المنتج غير موجود: %', v_item->>'product_id';
    END IF;

    v_item_wh_id := NULLIF(BTRIM(COALESCE(v_item->>'warehouse_id', '')), '')::uuid;
    IF v_item_wh_id IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM warehouses WHERE id = v_item_wh_id AND company_id = p_company_id AND deleted_at IS NULL) THEN
        v_item_wh_id := v_primary_wh_id;
      END IF;
    ELSE
      v_item_wh_id := v_primary_wh_id;
    END IF;

    DECLARE
      v_qty            numeric := (v_item->>'quantity')::numeric;
      v_unit_cost      numeric := COALESCE((v_item->>'unit_cost')::numeric, v_product.purchase_price, 0);
      v_unit_cost_base numeric := ROUND(v_unit_cost * v_eff_rate, 4);
      v_discount       numeric := COALESCE((v_item->>'discount_amount')::numeric, (v_item->>'discount')::numeric, 0);
      v_line_sub       numeric := ROUND((v_qty * v_unit_cost) - v_discount, 2);
      v_is_service     boolean := COALESCE(v_product.item_type, 'product') = 'service';
    BEGIN
      IF v_qty <= 0 THEN RAISE EXCEPTION 'الكمية يجب أن تكون أكبر من صفر'; END IF;

      IF NOT v_is_service THEN
        SELECT COALESCE(ps.quantity, 0) INTO v_avail_qty
        FROM public.product_stock ps
        WHERE ps.product_id = v_product.id AND ps.warehouse_id = v_item_wh_id
        FOR UPDATE;

        IF COALESCE(v_avail_qty, 0) < v_qty THEN
          RAISE EXCEPTION 'الكمية المتوفرة في المستودع (%) غير كافية لإرجاع (%) من المنتج "%"',
            COALESCE(v_avail_qty, 0), v_qty, v_product.name_ar;
        END IF;
      END IF;

      IF p_reference_invoice_id IS NOT NULL THEN
        DECLARE
          v_orig_qty numeric := 0;
          v_prev_returned numeric := 0;
        BEGIN
          SELECT COALESCE(SUM(ii.quantity), 0) INTO v_orig_qty
          FROM public.invoice_items ii
          WHERE ii.invoice_id = p_reference_invoice_id AND ii.product_id = v_product.id;

          IF v_orig_qty > 0 THEN
            SELECT COALESCE(SUM(ret_ii.quantity), 0) INTO v_prev_returned
            FROM public.invoices ret_inv
            JOIN public.invoice_items ret_ii ON ret_ii.invoice_id = ret_inv.id
            WHERE ret_inv.reference_invoice_id = p_reference_invoice_id
              AND ret_inv.type = 'purchase_return'
              AND ret_inv.status <> 'void'
              AND ret_inv.deleted_at IS NULL
              AND ret_ii.product_id = v_product.id;

            IF (v_qty + v_prev_returned) > v_orig_qty THEN
              RAISE EXCEPTION 'كمية الإرجاع المطلوبة (%) تتجاوز الكمية المتبقية القابلة للإرجاع (%) للمنتج "%"',
                v_qty, GREATEST(0, v_orig_qty - v_prev_returned), v_product.name_ar;
            END IF;
          END IF;
        END;
      END IF;

      INSERT INTO invoice_items(
        invoice_id, product_id, description, quantity,
        unit_price, cost_price, discount_amount, tax_amount, total, company_id
      ) VALUES (
        v_invoice_id, v_product.id, v_product.name_ar, v_qty,
        v_unit_cost, v_unit_cost_base, v_discount, 0, v_line_sub, p_company_id
      );

      IF NOT v_is_service THEN
        INSERT INTO inventory_transactions(
          company_id, product_id, warehouse_id, quantity,
          transaction_type, reference_type, reference_id, created_by,
          unit_cost, total_cost
        ) VALUES (
          p_company_id, v_product.id, v_item_wh_id, -ABS(v_qty),
          'purchase_return', 'invoice', v_invoice_id, v_uid,
          v_unit_cost_base, ROUND(ABS(v_qty) * v_unit_cost_base, 4)
        );
      END IF;

      v_doc_subtotal := v_doc_subtotal + v_line_sub;
    END;
  END LOOP;

  v_doc_total     := v_doc_subtotal;
  v_base_total    := ROUND(v_doc_total * v_eff_rate, 2);
  v_base_subtotal := v_base_total;

  PERFORM set_config('app.rpc_authorized', 'true', true);
  PERFORM set_config('app.updating_purchase_invoice', 'true', true);

  INSERT INTO journal_entries(
    company_id, branch_id, fiscal_year_id, entry_date, description, reference_type, reference_id, status, created_by
  ) VALUES (
    p_company_id, p_branch_id, v_fiscal_year_id, CURRENT_DATE, 'مرتجع مشتريات ' || v_invoice_number,
    'purchase_return', v_invoice_id, 'draft', v_uid
  ) RETURNING id INTO v_journal_id;

  INSERT INTO journal_entry_lines(
    journal_entry_id, account_id, party_id, debit_amount, credit_amount,
    description, currency_code, exchange_rate, foreign_amount, company_id, branch_id
  ) VALUES
    (v_journal_id, v_payable_account_id, p_supplier_id, v_base_total, 0,
     'تخفيض ذمم المورد - ' || v_invoice_number, v_currency, v_eff_rate, v_doc_total, p_company_id, p_branch_id),
    (v_journal_id, v_inventory_account_id, NULL, 0, v_base_subtotal,
     'خصم مخزون مرتجع - ' || v_invoice_number, v_currency, v_eff_rate, v_doc_subtotal, p_company_id, p_branch_id);

  UPDATE journal_entries SET status = 'posted' WHERE id = v_journal_id;

  UPDATE invoices
  SET subtotal_document_amount = v_doc_subtotal,
      total_document_amount    = v_doc_total,
      subtotal                 = v_base_subtotal,
      tax_amount               = 0,
      total_amount             = v_base_total,
      payment_method           = 'credit',
      status                   = 'posted'
  WHERE id = v_invoice_id;

  PERFORM set_config('app.updating_purchase_invoice', 'false', true);

  RETURN jsonb_build_object(
    'id', v_invoice_id,
    'invoice_number', v_invoice_number,
    'total_base', v_base_total,
    'total_document_amount', v_doc_total,
    'currency', v_currency,
    'payment_method', 'credit',
    'status', 'posted'
  );
END;
$function$;

-- 10. commit_sales_invoice_v2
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
    IF p_party_id IS NOT NULL
       AND COALESCE(p_paid_amount, 0) > 0
       AND ROUND(p_paid_amount * v_eff_rate, 2) < (v_base_total - 0.005) THEN
      v_actual_paid := ROUND(p_paid_amount * v_eff_rate, 2);
      v_status := 'partially_paid';
    ELSE
      v_actual_paid := v_base_total;
      v_status := 'paid';
    END IF;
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

-- Explicit least-privilege grants for all 7 core financial write RPCs
REVOKE ALL ON FUNCTION public.commit_purchase_invoice(uuid, uuid, uuid, jsonb, numeric, text, date, text, uuid, text, text, uuid, date, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.commit_purchase_invoice(uuid, uuid, uuid, jsonb, numeric, text, date, text, uuid, text, text, uuid, date, numeric, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.create_financial_bond(uuid, text, numeric, text, numeric, numeric, date, uuid, uuid, text, text, uuid, uuid, text, uuid, text, numeric, uuid, text, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_financial_bond(uuid, text, numeric, text, numeric, numeric, date, uuid, uuid, text, text, uuid, uuid, text, uuid, text, numeric, uuid, text, numeric, numeric) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.void_bond(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.void_bond(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.void_expense(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.void_expense(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.void_invoice(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.void_invoice(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.commit_purchase_return(uuid, uuid, uuid, jsonb, text, text, numeric, uuid, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.commit_purchase_return(uuid, uuid, uuid, jsonb, text, text, numeric, uuid, text, uuid, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.commit_sales_invoice_v2(uuid, date, date, jsonb, text, text, text, numeric, text, uuid, uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.commit_sales_invoice_v2(uuid, date, date, jsonb, text, text, text, numeric, text, uuid, uuid, numeric) TO authenticated, service_role;
