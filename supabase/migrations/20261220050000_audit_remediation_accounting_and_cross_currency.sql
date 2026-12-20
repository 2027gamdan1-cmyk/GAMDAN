-- =============================================================================
-- Migration: 20261220050000_audit_remediation_accounting_and_cross_currency.sql
-- Purpose: Remediate all CRITICAL/HIGH accounting, cross-currency, trigger,
--          reversal, statement, ledger, and ACL findings from the adversarial audit.
-- Notes:   Strictly CREATE OR REPLACE with exact existing signatures (0 overloads,
--          0 DROP statements). Explicit REVOKE ALL FROM PUBLIC, anon on all functions.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. validate_payment_allocation_total_amount()
--    Honor settlement_amount when settlement_currency_code = base_currency,
--    and use exact YER division when exchange_rate > 1.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_payment_allocation_total_amount()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_payment_id          uuid;
  v_total_allocated     numeric;
  v_payment_base_amount numeric;
BEGIN
  v_payment_id := COALESCE(NEW.payment_id, OLD.payment_id);

  SELECT
    CASE
      WHEN UPPER(COALESCE(NULLIF(TRIM(p.settlement_currency_code), ''), '')) =
           UPPER(COALESCE(NULLIF(TRIM(c.base_currency), ''), 'SAR'))
           AND COALESCE(p.settlement_amount, 0) > 0
        THEN ROUND(p.settlement_amount, 2)
      WHEN UPPER(COALESCE(NULLIF(TRIM(p.currency_code), ''), 'SAR')) = 'YER'
           AND COALESCE(p.exchange_rate, 0) > 1
        THEN ROUND(p.amount / p.exchange_rate, 2)
      ELSE ROUND(public.fn_to_base_amount(p.currency_code, p.amount, p.exchange_rate, UPPER(COALESCE(NULLIF(TRIM(c.base_currency), ''), 'SAR'))), 2)
    END
  INTO v_payment_base_amount
  FROM public.payments p
  LEFT JOIN public.companies c ON c.id = p.company_id
  WHERE p.id = v_payment_id
  FOR UPDATE OF p;

  IF v_payment_base_amount IS NULL THEN
    RAISE EXCEPTION 'السند المالي المحدد غير موجود' USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_total_allocated
  FROM public.payment_allocations
  WHERE payment_id = v_payment_id
    AND deleted_at IS NULL;

  IF v_total_allocated > v_payment_base_amount + 0.02 THEN
    RAISE EXCEPTION 'إجمالي مبالغ التوزيع (% ر.س) يتجاوز قيمة السند الأساسية (% ر.س)',
      ROUND(v_total_allocated, 2), ROUND(v_payment_base_amount, 2) USING ERRCODE = '23514';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$function$;

REVOKE ALL ON FUNCTION public.validate_payment_allocation_total_amount() FROM PUBLIC, anon;

-- -----------------------------------------------------------------------------
-- 2. fn_enforce_cash_invoice_settlement()
--    Allow partially-paid cash invoices with party_id to stay partially_paid
--    on bond allocation reversal (when OLD.status = 'partially_paid' or payment_allocations exist),
--    and revoke PUBLIC/anon execute.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_enforce_cash_invoice_settlement()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE'
     AND OLD.status = 'paid'
     AND NEW.status = 'paid'
     AND NEW.paid_amount = NEW.total_amount THEN
    RETURN NEW;
  END IF;

  IF NEW.deleted_at IS NULL
     AND NEW.type IN ('sale', 'purchase', 'sale_return', 'purchase_return')
     AND LOWER(TRIM(COALESCE(NEW.payment_method, ''))) = 'cash'
     AND NEW.status IN ('posted', 'confirmed', 'partially_paid', 'paid')
     AND COALESCE(NEW.total_amount, 0) > 0 THEN
    IF NEW.type IN ('sale', 'purchase')
       AND NEW.party_id IS NOT NULL
       AND COALESCE(NEW.paid_amount, 0) > 0
       AND NEW.paid_amount < (NEW.total_amount - 0.005)
       AND (
         NEW.status = 'partially_paid'
         OR (TG_OP = 'UPDATE' AND COALESCE(OLD.advance_payment, 0) > 0 AND NEW.paid_amount <= OLD.advance_payment + 0.005)
       ) THEN
      NEW.status := 'partially_paid';
      RETURN NEW;
    END IF;
    NEW.paid_amount := NEW.total_amount;
    NEW.status := 'paid';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_enforce_cash_invoice_settlement() FROM PUBLIC, anon;

-- -----------------------------------------------------------------------------
-- 3. fn_prevent_duplicate_payment_within_minute()
--    Scope 60s check by account_id & counterparty_account_id; skip :comm child rows;
--    only apply 30-minute delayed replay guard on party bonds so deliberate transfers
--    with auto-generated route descriptions are never falsely blocked.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_prevent_duplicate_payment_within_minute()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_existing_num text;
BEGIN
  IF NEW.deleted_at IS NOT NULL OR COALESCE(NEW.amount, 0) <= 0 THEN
    RETURN NEW;
  END IF;

  -- Skip internal auto-generated commission/discount child rows (:comm)
  IF COALESCE(NEW.payment_number, '') LIKE '%:comm' THEN
    RETURN NEW;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(
    'dup_pay:' || NEW.company_id::text || ':' || COALESCE(NEW.type, '') || ':' ||
    COALESCE(NEW.party_id::text, 'none') || ':' ||
    COALESCE(NEW.account_id::text, 'none') || ':' ||
    COALESCE(NEW.counterparty_account_id::text, 'none') || ':' ||
    ROUND(NEW.amount, 2)::text
  ));

  SELECT p.payment_number INTO v_existing_num
  FROM public.payments p
  WHERE p.company_id = NEW.company_id
    AND p.deleted_at IS NULL
    AND p.status NOT IN ('void', 'cancelled')
    AND p.type = NEW.type
    AND p.party_id IS NOT DISTINCT FROM NEW.party_id
    AND p.account_id IS NOT DISTINCT FROM NEW.account_id
    AND p.counterparty_account_id IS NOT DISTINCT FROM NEW.counterparty_account_id
    AND UPPER(COALESCE(p.currency_code, 'SAR')) = UPPER(COALESCE(NEW.currency_code, 'SAR'))
    AND ABS(COALESCE(p.amount, 0) - NEW.amount) <= 0.01
    AND p.created_at >= NOW() - INTERVAL '60 seconds'
  LIMIT 1;

  IF v_existing_num IS NOT NULL THEN
    RAISE EXCEPTION 'duplicate_payment_within_minute: تم منع التكرار — نفس السند (رقم %، المبلغ %) تم تسجيله قبل أقل من دقيقة.',
      v_existing_num, ROUND(NEW.amount, 2) USING ERRCODE = '23514';
  END IF;

  IF NEW.party_id IS NOT NULL
     AND (NEW.idempotency_key IS NULL OR NEW.idempotency_key NOT LIKE 'legacy-%')
     AND NULLIF(TRIM(COALESCE(NEW.notes, '')), '') IS NOT NULL THEN
    SELECT p.payment_number INTO v_existing_num
    FROM public.payments p
    WHERE p.company_id = NEW.company_id
      AND p.branch_id IS NOT DISTINCT FROM NEW.branch_id
      AND p.deleted_at IS NULL
      AND p.status NOT IN ('void', 'cancelled')
      AND p.type = NEW.type
      AND p.party_id IS NOT DISTINCT FROM NEW.party_id
      AND p.counterparty_account_id IS NOT DISTINCT FROM NEW.counterparty_account_id
      AND p.account_id IS NOT DISTINCT FROM NEW.account_id
      AND UPPER(COALESCE(p.currency_code, 'SAR')) = UPPER(COALESCE(NEW.currency_code, 'SAR'))
      AND p.payment_date = NEW.payment_date
      AND ABS(COALESCE(p.amount, 0) - NEW.amount) <= 0.01
      AND TRIM(COALESCE(p.notes, '')) = TRIM(COALESCE(NEW.notes, ''))
      AND p.created_by IS NOT DISTINCT FROM NEW.created_by
      AND p.created_at >= NOW() - INTERVAL '30 minutes'
    LIMIT 1;

    IF v_existing_num IS NOT NULL THEN
      RAISE EXCEPTION 'duplicate_payment_delayed_replay: تم منع تكرار السند — سند مطابق بنفس البيانات والبيان والمبلغ (%) مسجَّل مسبقاً برقم % خلال آخر 30 دقيقة.',
        ROUND(NEW.amount, 2), v_existing_num USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_prevent_duplicate_payment_within_minute() FROM PUBLIC, anon;

-- -----------------------------------------------------------------------------
-- 4. fn_reclassify_customer_discount_commission()
--    Honor parent settlement_currency_code & settlement_amount on AR line so
--    cross-currency discounts never create phantom YER/SAR credits.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_reclassify_customer_discount_commission()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_parent public.payments%ROWTYPE;
  v_party_type text;
  v_account_code text;
  v_ar_account uuid;
  v_fiscal_year_id uuid;
  v_base_amount numeric(18,4);
  v_balance numeric(18,4);
  v_reverse_ids uuid[];
  v_discount_je_id uuid;
  v_ar_currency text;
  v_ar_foreign_amount numeric(18,4);
  v_ar_rate numeric(18,6);
BEGIN
  IF NEW.type <> 'disbursement'
     OR COALESCE(NEW.payment_number, '') NOT LIKE '%:comm'
     OR NEW.reference_type <> 'payment_bond'
     OR NEW.reference_id IS NULL
     OR NEW.counterparty_account_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_parent
  FROM public.payments
  WHERE id = NEW.reference_id
    AND company_id = NEW.company_id
    AND deleted_at IS NULL;
  IF NOT FOUND OR v_parent.type <> 'receipt' OR v_parent.party_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT type INTO v_party_type
  FROM public.parties
  WHERE id = v_parent.party_id AND company_id = NEW.company_id AND deleted_at IS NULL;
  IF v_party_type <> 'customer' THEN
    RETURN NEW;
  END IF;

  SELECT code INTO v_account_code
  FROM public.accounts
  WHERE id = NEW.counterparty_account_id
    AND company_id = NEW.company_id
    AND deleted_at IS NULL;
  IF v_account_code IS DISTINCT FROM 'MZ-5203' THEN
    RETURN NEW;
  END IF;

  IF UPPER(NEW.currency_code) <> UPPER(v_parent.currency_code)
     OR NEW.exchange_rate IS DISTINCT FROM v_parent.exchange_rate
     OR NEW.branch_id IS DISTINCT FROM v_parent.branch_id THEN
    RAISE EXCEPTION 'customer_discount_currency_mismatch: يجب أن يطابق الحسم عملة وسعر صرف وفرع سند قبض العميل.' USING ERRCODE='23514';
  END IF;
  IF COALESCE(NEW.amount,0) <= 0 THEN
    RAISE EXCEPTION 'customer_discount_invalid_amount: مبلغ الحسم يجب أن يكون أكبر من صفر.' USING ERRCODE='23514';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.journal_entries
    WHERE company_id=NEW.company_id
      AND reference_type='customer_discount_adjustment'
      AND reference_id=NEW.id
      AND deleted_at IS NULL
  ) THEN
    RETURN NEW;
  END IF;

  IF UPPER(TRIM(NEW.currency_code)) = 'YER' AND COALESCE(NEW.exchange_rate, 0) > 1 THEN
    v_base_amount := ROUND(NEW.amount / NEW.exchange_rate, 4);
  ELSE
    v_base_amount := ROUND(public.fn_to_base_amount(UPPER(NEW.currency_code), NEW.amount, NEW.exchange_rate), 4);
  END IF;

  IF COALESCE(v_base_amount,0) <= 0 THEN
    RAISE EXCEPTION 'customer_discount_invalid_base_amount: تعذر تحويل الحسم إلى العملة الأساسية.' USING ERRCODE='23514';
  END IF;

  -- Determine AR settlement currency/amount (matches cross-currency parent receipt when present)
  v_ar_currency := COALESCE(NULLIF(UPPER(TRIM(NEW.settlement_currency_code)), ''), NULLIF(UPPER(TRIM(v_parent.settlement_currency_code)), ''), UPPER(TRIM(NEW.currency_code)));
  IF COALESCE(NEW.settlement_amount, 0) > 0 AND v_ar_currency <> UPPER(TRIM(NEW.currency_code)) THEN
    v_ar_foreign_amount := ROUND(NEW.settlement_amount, 2);
    v_ar_rate := COALESCE(NULLIF(NEW.settlement_exchange_rate, 0), NULLIF(v_parent.settlement_exchange_rate, 0), 1.0);
  ELSIF v_ar_currency <> UPPER(TRIM(NEW.currency_code)) THEN
    v_ar_rate := COALESCE(NULLIF(v_parent.settlement_exchange_rate, 0), 1.0);
    IF v_ar_currency = 'SAR' THEN
      v_ar_foreign_amount := ROUND(v_base_amount, 2);
      v_ar_rate := 1.0;
    ELSIF v_ar_currency = 'YER' THEN
      v_ar_foreign_amount := CASE WHEN v_ar_rate > 1 THEN ROUND(v_base_amount * v_ar_rate, 2) ELSE ROUND(v_base_amount / v_ar_rate, 2) END;
    ELSE
      v_ar_foreign_amount := ROUND(v_base_amount / v_ar_rate, 2);
    END IF;
  ELSE
    v_ar_foreign_amount := NEW.amount;
    v_ar_rate := NEW.exchange_rate;
  END IF;

  SELECT balance INTO v_balance
  FROM public.party_balances
  WHERE party_id=v_parent.party_id AND company_id=NEW.company_id;
  IF COALESCE(v_balance,0) <= 0 OR v_base_amount > v_balance + 0.005 THEN
    RAISE EXCEPTION 'customer_discount_exceeds_receivable: الحسم (%) أكبر من الرصيد المستحق للعميل (%).', v_base_amount, COALESCE(v_balance,0) USING ERRCODE='23514';
  END IF;

  SELECT id INTO v_fiscal_year_id
  FROM public.fiscal_years
  WHERE company_id=NEW.company_id
    AND NEW.payment_date BETWEEN start_date AND end_date
    AND is_closed=false
  ORDER BY start_date DESC LIMIT 1;
  IF v_fiscal_year_id IS NULL THEN
    RAISE EXCEPTION 'customer_discount_fiscal_year_closed: لا توجد سنة مالية مفتوحة بتاريخ الحسم.';
  END IF;

  v_ar_account := public.fn_get_account_id(NEW.company_id, '1100');
  IF v_ar_account IS NULL THEN
    RAISE EXCEPTION 'customer_discount_ar_missing: حساب العملاء 1100 غير موجود.';
  END IF;

  v_reverse_ids := public.fn_reverse_journal_entries(
    NEW.id,
    ARRAY['receipt_bond','payment_bond','transfer_bond','receipt_bond_edit','payment_bond_edit','transfer_bond_edit','payment','voucher'],
    'payment_bond_void',
    'إعادة تصنيف عمولة إلى حسم تجاري للعميل - ',
    COALESCE(NEW.created_by, auth.uid()),
    NEW.company_id
  );
  IF COALESCE(array_length(v_reverse_ids,1),0) <> 1 THEN
    RAISE EXCEPTION 'customer_discount_reclassify_failed: لم يتم العثور على قيد العمولة الأصلي لعكسه.';
  END IF;

  PERFORM set_config('app.rpc_authorized','true',true);
  PERFORM set_config('app.voiding_payment','true',true);
  UPDATE public.payments
  SET status='void', updated_at=now()
  WHERE id=NEW.id AND status='posted';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'customer_discount_reclassify_failed: تعذر إبطال سجل العمولة.';
  END IF;
  PERFORM set_config('app.voiding_payment','false',true);

  INSERT INTO public.journal_entries(
    company_id,branch_id,fiscal_year_id,entry_date,description,reference_type,reference_id,status,created_by
  ) VALUES (
    NEW.company_id,NEW.branch_id,v_fiscal_year_id,NEW.payment_date,
    'حسم تجاري ممنوح للعميل - سند قبض ' || COALESCE(v_parent.payment_number,''),
    'customer_discount_adjustment',NEW.id,'draft',COALESCE(NEW.created_by,auth.uid())
  ) RETURNING id INTO v_discount_je_id;

  INSERT INTO public.journal_entry_lines(
    journal_entry_id,account_id,party_id,branch_id,debit_amount,credit_amount,description,currency_code,exchange_rate,foreign_amount,company_id
  ) VALUES (
    v_discount_je_id,NEW.counterparty_account_id,NULL,NEW.branch_id,v_base_amount,0,
    'حسم تجاري ممنوح - ' || NEW.amount || ' ' || UPPER(NEW.currency_code),UPPER(NEW.currency_code),NEW.exchange_rate,NEW.amount,NEW.company_id
  );

  INSERT INTO public.journal_entry_lines(
    journal_entry_id,account_id,party_id,branch_id,debit_amount,credit_amount,description,currency_code,exchange_rate,foreign_amount,company_id
  ) VALUES (
    v_discount_je_id,v_ar_account,v_parent.party_id,NEW.branch_id,0,v_base_amount,
    'تخفيض مديونية العميل بالحسم التجاري - سند ' || COALESCE(v_parent.payment_number,''),v_ar_currency,v_ar_rate,v_ar_foreign_amount,NEW.company_id
  );

  UPDATE public.journal_entries SET status='posted' WHERE id=v_discount_je_id AND status='draft';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'customer_discount_reclassify_failed: تعذر ترحيل قيد الحسم.';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_reclassify_customer_discount_commission() FROM PUBLIC, anon;

-- -----------------------------------------------------------------------------
-- 5. void_bond(p_payment_id uuid)
--    Restore open accounting period guard AND reverse customer_discount_adjustment
--    JEs on :comm child rows even when :comm status is already 'void'.
-- -----------------------------------------------------------------------------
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

  IF NOT public.is_super_admin() AND NOT EXISTS (
    SELECT 1 FROM public.user_company_roles ucr
    WHERE ucr.user_id = auth.uid() AND ucr.company_id = v_payment.company_id AND ucr.role IN ('owner', 'admin', 'manager', 'accountant')
  ) THEN
    RAISE EXCEPTION 'access_denied: لا تملك صلاحية إلغاء هذا السند' USING ERRCODE = '42501';
  END IF;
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
    -- Include already-voided :comm rows so reclassified customer_discount_adjustment JEs are always reversed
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

REVOKE ALL ON FUNCTION public.void_bond(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.void_bond(uuid) TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 6. create_financial_bond (exact 21-param signature)
--    Fixes:
--    - Case 4 (Foreign A -> Foreign B) > 0 and 2% tolerance guard
--    - Inverted/invalid rate guards for YER, USD, OMR on settlement_exchange_rate
--    - Validate p_invoice_id (reject on transfer/account; receipt->sale, payment->purchase)
--    - Allocate full remaining base when foreign-currency invoice is 100% settled
--    - Propagate settlement_* fields to :comm child row for cross-currency discounts
--    - Use STRPOS instead of LIKE '%مقابل%' / wildcard LIKE
--    - Use v_base_currency in idempotent replay
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_financial_bond(
  p_company_id uuid,
  p_bond_type text,
  p_amount numeric,
  p_currency_code text DEFAULT 'SAR'::text,
  p_exchange_rate numeric DEFAULT 1.0,
  p_foreign_amount numeric DEFAULT NULL::numeric,
  p_date date DEFAULT CURRENT_DATE,
  p_cash_account_id uuid DEFAULT NULL::uuid,
  p_counterparty_id uuid DEFAULT NULL::uuid,
  p_counterparty_type text DEFAULT 'party'::text,
  p_description text DEFAULT ''::text,
  p_invoice_id uuid DEFAULT NULL::uuid,
  p_user_id uuid DEFAULT NULL::uuid,
  p_payment_method text DEFAULT 'cash'::text,
  p_branch_id uuid DEFAULT NULL::uuid,
  p_idempotency_key text DEFAULT NULL::text,
  p_commission_amount numeric DEFAULT 0,
  p_commission_account_id uuid DEFAULT NULL::uuid,
  p_settlement_currency_code text DEFAULT NULL::text,
  p_settlement_amount numeric DEFAULT NULL::numeric,
  p_settlement_exchange_rate numeric DEFAULT NULL::numeric
)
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

  IF NOT public.is_super_admin() AND NOT EXISTS (
    SELECT 1 FROM public.user_company_roles ucr
    WHERE ucr.user_id = v_uid
      AND ucr.company_id = p_company_id
      AND ucr.role IN ('owner', 'admin', 'manager', 'accountant', 'cashier')
  ) THEN
    RAISE EXCEPTION 'access_denied: لا تملك صلاحية إنشاء سند مالي' USING ERRCODE = '42501';
  END IF;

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

  -- Exact base-currency conversion with inverted-rate guards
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

  -- Load & validate target invoice BEFORE cross-currency settlement validation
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

  -- Cross-currency settlement resolution for party bonds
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
        -- Case 2: Paid Foreign (e.g. YER), Settling Base (SAR)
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
        -- Case 3: Paid Base (SAR), Settling Foreign (e.g. YER, USD, OMR)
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
        -- Case 4: Paid Foreign A, Settling Foreign B (via base SAR) — strict > 0 & 2% tolerance enforced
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

  -- Build clear, human-readable route & conversion descriptions using STRPOS (no wildcard LIKE bugs)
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
        -- Full document-currency settlement: mark full remaining base (within payment tolerance)
        IF v_remaining <= v_base_amount + GREATEST(2.0, v_remaining * 0.15) THEN
          v_alloc_amount := LEAST(v_base_amount, v_remaining);
        ELSE
          v_alloc_amount := LEAST(v_base_amount, v_remaining);
        END IF;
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
      ELSIF v_settlement_currency = 'YER' AND v_settlement_rate_to_base > 0 THEN
        v_comm_settle_amount := ROUND(v_comm_base_amount / v_settlement_rate_to_base, 2);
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

REVOKE ALL ON FUNCTION public.create_financial_bond(
  uuid, text, numeric, text, numeric, numeric, date, uuid, uuid, text, text, uuid, uuid, text, uuid, text, numeric, uuid, text, numeric, numeric
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_financial_bond(
  uuid, text, numeric, text, numeric, numeric, date, uuid, uuid, text, text, uuid, uuid, text, uuid, text, numeric, uuid, text, numeric, numeric
) TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 7. fn_auto_post_payment_journal()
--    Fixes:
--    - Stamp general-account receipts as 'receipt_bond' (not 'payment_bond')
--    - Use exact YER division for v_base_amount
--    - Look up latest exchange_rate when SAR -> foreign lacks settlement_exchange_rate
--    - Raise exception on closed fiscal year (never post into wrong FY)
--    - Use STRPOS instead of wildcard LIKE / '%مقابل%'
-- -----------------------------------------------------------------------------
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
  WHERE id = new.party_id;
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
  END IF;

  UPDATE public.journal_entries SET status = 'posted' WHERE id = v_je_id;
  RETURN new;
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_auto_post_payment_journal() FROM PUBLIC, anon;

-- -----------------------------------------------------------------------------
-- 8. get_account_ledger()
--    Fixes: USD/OMR fallback math, credit-nature foreign balance sign,
--           consistent ORDER BY with window frame, void/reversal join ref types.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_account_ledger(
  p_company_id uuid,
  p_account_id uuid,
  p_from date DEFAULT NULL::date,
  p_to date DEFAULT NULL::date,
  p_branch_id uuid DEFAULT NULL::uuid
)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_account_type text;
  v_currency_code text;
  v_base_currency text;
  v_is_debit_nature boolean;
  v_opening_balance numeric := 0;
  v_opening_foreign numeric := 0;
  v_foreign_balance numeric := 0;
  v_entries json;
BEGIN
  PERFORM public.fn_assert_company_access(p_company_id);
  p_branch_id := public.fn_resolve_authorized_branch(p_company_id, p_branch_id);

  SELECT a.type, UPPER(NULLIF(TRIM(a.currency_code), '')), UPPER(COALESCE(NULLIF(TRIM(c.base_currency), ''), 'SAR'))
  INTO v_account_type, v_currency_code, v_base_currency
  FROM public.accounts a
  JOIN public.companies c ON c.id = a.company_id
  WHERE a.id = p_account_id AND a.company_id = p_company_id;

  IF v_account_type IS NULL THEN
    RAISE EXCEPTION 'account_not_found';
  END IF;

  v_is_debit_nature := v_account_type IN ('asset', 'expense');

  IF p_from IS NOT NULL THEN
    WITH RECURSIVE account_tree AS (
      SELECT id FROM public.accounts WHERE id = p_account_id
      UNION ALL
      SELECT a.id FROM public.accounts a INNER JOIN account_tree at ON a.parent_id = at.id
    )
    SELECT
      COALESCE(SUM(
        CASE WHEN v_is_debit_nature
          THEN (COALESCE(jel.debit_amount, 0) - COALESCE(jel.credit_amount, 0))
          ELSE (COALESCE(jel.credit_amount, 0) - COALESCE(jel.debit_amount, 0))
        END
      ), 0),
      COALESCE(SUM(
        CASE
          WHEN v_currency_code = v_base_currency OR v_currency_code IS NULL THEN
            CASE WHEN v_is_debit_nature
              THEN (COALESCE(jel.debit_amount, 0) - COALESCE(jel.credit_amount, 0))
              ELSE (COALESCE(jel.credit_amount, 0) - COALESCE(jel.debit_amount, 0))
            END
          WHEN jel.currency_code IS NULL OR UPPER(TRIM(jel.currency_code)) <> v_currency_code THEN
            0
          WHEN COALESCE(jel.foreign_amount, 0) > 0 THEN
            CASE WHEN v_is_debit_nature
              THEN (CASE WHEN jel.debit_amount >= jel.credit_amount THEN jel.foreign_amount ELSE -jel.foreign_amount END)
              ELSE (CASE WHEN jel.credit_amount >= jel.debit_amount THEN jel.foreign_amount ELSE -jel.foreign_amount END)
            END
          WHEN COALESCE(jel.exchange_rate, 0) > 0 THEN
            (CASE WHEN v_is_debit_nature
              THEN (COALESCE(jel.debit_amount, 0) - COALESCE(jel.credit_amount, 0))
              ELSE (COALESCE(jel.credit_amount, 0) - COALESCE(jel.debit_amount, 0))
            END) * (
              CASE
                WHEN UPPER(TRIM(jel.currency_code)) = 'YER' AND jel.exchange_rate > 1 THEN jel.exchange_rate
                WHEN UPPER(TRIM(jel.currency_code)) = 'YER' THEN ROUND(1.0 / jel.exchange_rate, 6)
                ELSE ROUND(1.0 / jel.exchange_rate, 6)
              END
            )
          ELSE 0
        END
      ), 0)
    INTO v_opening_balance, v_opening_foreign
    FROM public.journal_entry_lines jel
    JOIN public.journal_entries je ON je.id = jel.journal_entry_id
    WHERE jel.account_id IN (SELECT id FROM account_tree)
      AND je.company_id = p_company_id
      AND je.status = 'posted'
      AND je.deleted_at IS NULL
      AND jel.deleted_at IS NULL
      AND NOT (je.reference_type = 'opening' AND COALESCE(je.description, '') LIKE '%ترحيل إقفال%')
      AND (p_branch_id IS NULL OR COALESCE(jel.branch_id, je.branch_id) = p_branch_id)
      AND je.entry_date < p_from;
  END IF;

  WITH RECURSIVE account_tree AS (
    SELECT id FROM public.accounts WHERE id = p_account_id
    UNION ALL
    SELECT a.id FROM public.accounts a INNER JOIN account_tree at ON a.parent_id = at.id
  )
  SELECT COALESCE(json_agg(row_to_json(t) ORDER BY t.entry_date, t.entry_number, t.line_id), '[]'::json)
  INTO v_entries
  FROM (
    SELECT
      jel.id AS line_id,
      je.id AS journal_id,
      je.entry_date,
      je.entry_number,
      je.branch_id,
      je.reference_type,
      je.reference_id,
      CASE
        WHEN pay.id IS NOT NULL AND pay.type = 'transfer' AND pay_src.name_ar IS NOT NULL AND pay_dst.name_ar IS NOT NULL THEN
          'تحويل من ' || pay_src.name_ar || ' إلى ' || pay_dst.name_ar
          || CASE WHEN pay.payment_number IS NOT NULL AND pay.payment_number <> '' THEN ' - سند ' || pay.payment_number ELSE '' END
        WHEN pay.id IS NOT NULL AND pay_pt.name IS NOT NULL AND (
          COALESCE(jel.description, '') LIKE 'صرف - %'
          OR COALESCE(jel.description, '') LIKE 'قبض - %'
          OR COALESCE(jel.description, '') LIKE 'قبض من مورد - %'
          OR COALESCE(jel.description, '') LIKE 'صرف من خزينة - %'
        ) THEN
          (CASE WHEN pay.type = 'receipt' THEN 'قبض من ' ELSE 'تحويل/صرف إلى ' END)
          || pay_pt.name
          || CASE WHEN pay.payment_number IS NOT NULL AND pay.payment_number <> '' THEN ' - سند ' || pay.payment_number ELSE '' END
        ELSE COALESCE(jel.description, je.description, '')
      END AS description,
      COALESCE(jel.debit_amount, 0) AS debit_amount,
      COALESCE(jel.credit_amount, 0) AS credit_amount,
      COALESCE(jel.currency_code, v_base_currency) AS currency_code,
      COALESCE(jel.exchange_rate, 1) AS exchange_rate,
      COALESCE(jel.foreign_amount, 0) AS foreign_amount,
      COALESCE(jel.party_id, pay.party_id) AS party_id,
      COALESCE(
        p.name,
        pay_pt.name,
        CASE
          WHEN pay.id IS NOT NULL AND pay.type = 'transfer' THEN
            CASE
              WHEN jel.account_id = pay.account_id AND pay_dst.name_ar IS NOT NULL THEN 'إلى: ' || pay_dst.name_ar
              WHEN jel.account_id = pay.counterparty_account_id AND pay_src.name_ar IS NOT NULL THEN 'من: ' || pay_src.name_ar
              ELSE NULL
            END
          ELSE NULL
        END
      ) AS party_name,
      v_opening_balance + SUM(
        CASE WHEN v_is_debit_nature
          THEN (COALESCE(jel.debit_amount, 0) - COALESCE(jel.credit_amount, 0))
          ELSE (COALESCE(jel.credit_amount, 0) - COALESCE(jel.debit_amount, 0))
        END
      ) OVER (ORDER BY je.entry_date, je.entry_number, jel.id ROWS UNBOUNDED PRECEDING) AS balance,
      v_opening_foreign + SUM(
        CASE
          WHEN v_currency_code = v_base_currency OR v_currency_code IS NULL THEN
            CASE WHEN v_is_debit_nature
              THEN (COALESCE(jel.debit_amount, 0) - COALESCE(jel.credit_amount, 0))
              ELSE (COALESCE(jel.credit_amount, 0) - COALESCE(jel.debit_amount, 0))
            END
          WHEN jel.currency_code IS NULL OR UPPER(TRIM(jel.currency_code)) <> v_currency_code THEN
            0
          WHEN COALESCE(jel.foreign_amount, 0) > 0 THEN
            CASE WHEN v_is_debit_nature
              THEN (CASE WHEN jel.debit_amount >= jel.credit_amount THEN jel.foreign_amount ELSE -jel.foreign_amount END)
              ELSE (CASE WHEN jel.credit_amount >= jel.debit_amount THEN jel.foreign_amount ELSE -jel.foreign_amount END)
            END
          WHEN COALESCE(jel.exchange_rate, 0) > 0 THEN
            (CASE WHEN v_is_debit_nature
              THEN (COALESCE(jel.debit_amount, 0) - COALESCE(jel.credit_amount, 0))
              ELSE (COALESCE(jel.credit_amount, 0) - COALESCE(jel.debit_amount, 0))
            END) * (
              CASE
                WHEN UPPER(TRIM(jel.currency_code)) = 'YER' AND jel.exchange_rate > 1 THEN jel.exchange_rate
                WHEN UPPER(TRIM(jel.currency_code)) = 'YER' THEN ROUND(1.0 / jel.exchange_rate, 6)
                ELSE ROUND(1.0 / jel.exchange_rate, 6)
              END
            )
          ELSE 0
        END
      ) OVER (ORDER BY je.entry_date, je.entry_number, jel.id ROWS UNBOUNDED PRECEDING) AS foreign_balance
    FROM public.journal_entry_lines jel
    JOIN public.journal_entries je ON je.id = jel.journal_entry_id
    LEFT JOIN public.parties p ON p.id = jel.party_id
    LEFT JOIN public.payments pay
      ON pay.id = je.reference_id
     AND je.reference_type IN (
       'receipt_bond', 'payment_bond', 'transfer_bond',
       'receipt_bond_edit', 'payment_bond_edit', 'transfer_bond_edit',
       'receipt_bond_void', 'payment_bond_void', 'transfer_bond_void',
       'receipt_bond_reversal', 'payment_bond_reversal', 'transfer_bond_reversal',
       'payment', 'voucher'
     )
    LEFT JOIN public.parties pay_pt ON pay_pt.id = pay.party_id
    LEFT JOIN public.accounts pay_src ON pay_src.id = pay.account_id
    LEFT JOIN public.accounts pay_dst ON pay_dst.id = pay.counterparty_account_id
    WHERE jel.account_id IN (SELECT id FROM account_tree)
      AND je.company_id = p_company_id
      AND je.status = 'posted'
      AND je.deleted_at IS NULL
      AND jel.deleted_at IS NULL
      AND NOT (je.reference_type = 'opening' AND COALESCE(je.description, '') LIKE '%ترحيل إقفال%')
      AND (p_branch_id IS NULL OR COALESCE(jel.branch_id, je.branch_id) = p_branch_id)
      AND (p_from IS NULL OR je.entry_date >= p_from)
      AND (p_to IS NULL OR je.entry_date <= p_to)
  ) t;

  WITH RECURSIVE account_tree AS (
    SELECT id FROM public.accounts WHERE id = p_account_id
    UNION ALL
    SELECT a.id FROM public.accounts a INNER JOIN account_tree at ON a.parent_id = at.id
  )
  SELECT COALESCE(SUM(
    CASE
      WHEN v_currency_code = v_base_currency OR v_currency_code IS NULL THEN
        CASE WHEN v_is_debit_nature
          THEN (COALESCE(jel.debit_amount, 0) - COALESCE(jel.credit_amount, 0))
          ELSE (COALESCE(jel.credit_amount, 0) - COALESCE(jel.debit_amount, 0))
        END
      WHEN jel.currency_code IS NULL OR UPPER(TRIM(jel.currency_code)) <> v_currency_code THEN
        0
      WHEN COALESCE(jel.foreign_amount, 0) > 0 THEN
        CASE WHEN v_is_debit_nature
          THEN (CASE WHEN jel.debit_amount >= jel.credit_amount THEN jel.foreign_amount ELSE -jel.foreign_amount END)
          ELSE (CASE WHEN jel.credit_amount >= jel.debit_amount THEN jel.foreign_amount ELSE -jel.foreign_amount END)
        END
      WHEN COALESCE(jel.exchange_rate, 0) > 0 THEN
        (CASE WHEN v_is_debit_nature
          THEN (COALESCE(jel.debit_amount, 0) - COALESCE(jel.credit_amount, 0))
          ELSE (COALESCE(jel.credit_amount, 0) - COALESCE(jel.debit_amount, 0))
        END) * (
          CASE
            WHEN UPPER(TRIM(jel.currency_code)) = 'YER' AND jel.exchange_rate > 1 THEN jel.exchange_rate
            WHEN UPPER(TRIM(jel.currency_code)) = 'YER' THEN ROUND(1.0 / jel.exchange_rate, 6)
            ELSE ROUND(1.0 / jel.exchange_rate, 6)
          END
        )
      ELSE 0
    END
  ), 0)
  INTO v_foreign_balance
  FROM public.journal_entry_lines jel
  JOIN public.journal_entries je ON je.id = jel.journal_entry_id
  WHERE jel.account_id IN (SELECT id FROM account_tree)
    AND je.company_id = p_company_id
    AND je.status = 'posted'
    AND je.deleted_at IS NULL
    AND jel.deleted_at IS NULL
    AND NOT (je.reference_type = 'opening' AND COALESCE(je.description, '') LIKE '%ترحيل إقفال%')
    AND (p_branch_id IS NULL OR COALESCE(jel.branch_id, je.branch_id) = p_branch_id)
    AND (p_to IS NULL OR je.entry_date <= p_to);

  RETURN json_build_object(
    'openingBalance', v_opening_balance,
    'openingForeignBalance', v_opening_foreign,
    'entries', v_entries,
    'foreignBalance', v_foreign_balance,
    'currencyCode', COALESCE(v_currency_code, v_base_currency),
    'accountType', v_account_type
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_account_ledger(uuid, uuid, date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_account_ledger(uuid, uuid, date, date, uuid) TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 9. get_party_statement_v2()
--    Fixes:
--    - AND pa.deleted_at IS NULL in alloc_meta
--    - Void/reversal rows use jel.description and paid_amount = 0 (never mislabeled as purchase invoice)
--    - Enrich FX note & treasury account name using STRPOS('بسعر صرف') on rendered base description
--    - CASH-INV UNION branch restricted strictly to payment_method = 'cash'
--    - Normalize currency_code with UPPER(TRIM(...)) in opening balance exchange rate lookups
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_party_statement_v2(
  p_company_id uuid,
  p_party_id uuid,
  p_from_date date DEFAULT NULL::date,
  p_to_date date DEFAULT NULL::date,
  p_currency_code text DEFAULT NULL::text,
  p_branch_id uuid DEFAULT NULL::uuid
)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_movements json;
  v_party_type text;
  v_party_branch uuid;
  v_target_branch uuid;
  v_base_currency text;
  v_filter_currency text := NULLIF(UPPER(TRIM(COALESCE(p_currency_code, ''))), '');
  v_rate_as_of date;
BEGIN
  p_to_date := COALESCE(p_to_date, (timezone('Asia/Aden', now()))::date);
  v_rate_as_of := p_to_date;
  PERFORM public.fn_assert_company_access(p_company_id);
  v_target_branch := public.fn_resolve_authorized_branch(p_company_id, p_branch_id);

  SELECT type::text, branch_id INTO v_party_type, v_party_branch
  FROM public.parties
  WHERE id = p_party_id AND company_id = p_company_id AND deleted_at IS NULL;

  IF v_party_type IS NULL THEN
    RETURN '[]'::json;
  END IF;

  PERFORM public.fn_assert_branch_access(p_company_id, v_party_branch);

  SELECT UPPER(COALESCE(NULLIF(TRIM(base_currency), ''), 'SAR'))
  INTO v_base_currency
  FROM public.companies
  WHERE id = p_company_id;
  v_base_currency := COALESCE(v_base_currency, 'SAR');

  SELECT COALESCE(json_agg(row_to_json(t) ORDER BY t.entry_date, t.is_bf DESC, t.created_at, t.line_id), '[]'::json)
  INTO v_movements
  FROM (
    SELECT
      sub.line_id,
      sub.entry_date,
      sub.created_at,
      sub.is_bf,
      sub.ref,
      sub.entry_number,
      sub.operation_type,
      sub.description,
      sub.type,
      sub.debit,
      sub.credit,
      sub.currency,
      sub.debit_base,
      sub.credit_base,
      sub.reference_id,
      sub.reference_type,
      sub.payment_status,
      sub.posting_status,
      sub.paid_amount,
      sub.remaining_amount,
      sub.items_count,
      sub.payment_method,
      sub.branch_id,
      sub.branch_name,
      sub.branch_code,
      SUM(CASE WHEN v_party_type = 'supplier' THEN sub.credit - sub.debit ELSE sub.debit - sub.credit END)
        OVER (PARTITION BY sub.currency ORDER BY sub.entry_date, sub.is_bf DESC, sub.created_at, sub.line_id ROWS UNBOUNDED PRECEDING) AS balance,
      SUM(CASE WHEN v_party_type = 'supplier' THEN sub.credit_base - sub.debit_base ELSE sub.debit_base - sub.credit_base END)
        OVER (ORDER BY sub.entry_date, sub.is_bf DESC, sub.created_at, sub.line_id ROWS UNBOUNDED PRECEDING) AS balance_base,
      v_base_currency AS base_currency
    FROM (
      SELECT
        'BF-' || ob_prev.currency AS line_id,
        p_from_date AS entry_date,
        (p_from_date::text || ' 00:00:00+00')::timestamptz AS created_at,
        1 AS is_bf,
        'رصيد سابق' AS ref,
        NULL::text AS entry_number,
        'رصيد ما قبل الفترة' AS operation_type,
        'رصيد مرحل من الفترة السابقة' AS description,
        'brought_forward' AS type,
        ob_prev.debit,
        ob_prev.credit,
        ob_prev.currency,
        ob_prev.debit_base,
        ob_prev.credit_base,
        NULL::uuid AS reference_id,
        'brought_forward' AS reference_type,
        'posted' AS payment_status,
        'posted' AS posting_status,
        0::numeric AS paid_amount,
        0::numeric AS remaining_amount,
        0::bigint AS items_count,
        'credit'::text AS payment_method,
        v_target_branch AS branch_id,
        bf_br.name AS branch_name,
        bf_br.code AS branch_code
      FROM (
        SELECT
          prior_raw.currency,
          GREATEST(SUM(prior_raw.debit - prior_raw.credit), 0) AS debit,
          GREATEST(SUM(prior_raw.credit - prior_raw.debit), 0) AS credit,
          GREATEST(SUM(prior_raw.debit_base - prior_raw.credit_base), 0) AS debit_base,
          GREATEST(SUM(prior_raw.credit_base - prior_raw.debit_base), 0) AS credit_base
        FROM (
          SELECT
            UPPER(COALESCE(NULLIF(TRIM(ob.currency_code), ''), v_base_currency)) AS currency,
            CASE WHEN ob.direction = 'debit' THEN ob.amount ELSE 0 END AS debit,
            CASE WHEN ob.direction = 'credit' THEN ob.amount ELSE 0 END AS credit,
            CASE WHEN ob.direction = 'debit' THEN public.fn_to_base_amount(UPPER(COALESCE(NULLIF(TRIM(ob.currency_code), ''), v_base_currency)), ob.amount, (SELECT lr.rate_to_base FROM public.exchange_rates lr WHERE lr.company_id = p_company_id AND UPPER(TRIM(lr.currency_code)) = UPPER(COALESCE(NULLIF(TRIM(ob.currency_code), ''), v_base_currency)) AND lr.effective_date <= v_rate_as_of ORDER BY lr.effective_date DESC, lr.created_at DESC LIMIT 1), v_base_currency) ELSE 0 END AS debit_base,
            CASE WHEN ob.direction = 'credit' THEN public.fn_to_base_amount(UPPER(COALESCE(NULLIF(TRIM(ob.currency_code), ''), v_base_currency)), ob.amount, (SELECT lr.rate_to_base FROM public.exchange_rates lr WHERE lr.company_id = p_company_id AND UPPER(TRIM(lr.currency_code)) = UPPER(COALESCE(NULLIF(TRIM(ob.currency_code), ''), v_base_currency)) AND lr.effective_date <= v_rate_as_of ORDER BY lr.effective_date DESC, lr.created_at DESC LIMIT 1), v_base_currency) ELSE 0 END AS credit_base
          FROM public.party_opening_balances ob
          WHERE ob.company_id = p_company_id
            AND ob.party_id = p_party_id
            AND (p_from_date IS NOT NULL AND ob.entry_date < p_from_date)
            AND (v_filter_currency IS NULL OR UPPER(COALESCE(NULLIF(TRIM(ob.currency_code), ''), v_base_currency)) = v_filter_currency)
            AND public.fn_is_branch_scoped_row_allowed(ob.company_id, COALESCE(ob.branch_id, v_party_branch))
            AND (v_target_branch IS NULL OR COALESCE(ob.branch_id, v_party_branch) = v_target_branch)

          UNION ALL

          SELECT
            UPPER(COALESCE(NULLIF(TRIM(jel.currency_code), ''), v_base_currency)) AS currency,
            CASE
              WHEN jel.debit_amount <= 0 THEN 0::numeric
              WHEN UPPER(COALESCE(NULLIF(TRIM(jel.currency_code), ''), v_base_currency)) = v_base_currency THEN jel.debit_amount
              WHEN COALESCE(jel.foreign_amount, 0) <> 0 THEN ABS(jel.foreign_amount)
              WHEN COALESCE(jel.exchange_rate, 0) > 0 THEN public.fn_from_base_amount(UPPER(TRIM(jel.currency_code)), jel.debit_amount, jel.exchange_rate)
              ELSE jel.debit_amount
            END AS debit,
            CASE
              WHEN jel.credit_amount <= 0 THEN 0::numeric
              WHEN UPPER(COALESCE(NULLIF(TRIM(jel.currency_code), ''), v_base_currency)) = v_base_currency THEN jel.credit_amount
              WHEN COALESCE(jel.foreign_amount, 0) <> 0 THEN ABS(jel.foreign_amount)
              WHEN COALESCE(jel.exchange_rate, 0) > 0 THEN public.fn_from_base_amount(UPPER(TRIM(jel.currency_code)), jel.credit_amount, jel.exchange_rate)
              ELSE jel.credit_amount
            END AS credit,
            jel.debit_amount AS debit_base,
            jel.credit_amount AS credit_base
          FROM public.journal_entry_lines jel
          JOIN public.journal_entries je ON je.id = jel.journal_entry_id
          JOIN public.accounts a ON a.id = jel.account_id
          WHERE je.company_id = p_company_id
            AND je.status = 'posted'
            AND je.deleted_at IS NULL
            AND jel.deleted_at IS NULL
            AND jel.party_id = p_party_id
            AND a.deleted_at IS NULL
            AND NOT (je.reference_type = 'opening' AND COALESCE(je.description, '') LIKE '%ترحيل إقفال%')
            AND (a.type IN ('asset', 'liability') OR a.code LIKE '121%' OR a.code LIKE 'MZ-121%' OR a.code LIKE '231%' OR a.code LIKE 'MZ-231%')
            AND a.code NOT IN ('1200', '2200')
            AND a.code NOT LIKE '101%'
            AND a.code NOT LIKE '102%'
            AND a.code NOT LIKE '103%'
            AND a.code NOT LIKE '1120%'
            AND a.code NOT LIKE 'MZ-125%'
            AND a.code NOT LIKE 'MZ-132%'
            AND a.code NOT LIKE 'MZ-134%'
            AND a.code NOT LIKE 'MZ-135%'
            AND a.code NOT LIKE 'MZ-141%'
            AND a.code NOT LIKE 'MZ-143%'
            AND a.code NOT LIKE 'MZ-144%'
            AND NOT EXISTS (
              SELECT 1 FROM public.cashboxes cb
              WHERE cb.company_id = p_company_id AND cb.account_id = a.id
            )
            AND (p_from_date IS NOT NULL AND je.entry_date < p_from_date)
            AND (v_filter_currency IS NULL OR UPPER(COALESCE(NULLIF(TRIM(jel.currency_code), ''), v_base_currency)) = v_filter_currency)
            AND public.fn_is_branch_scoped_row_allowed(je.company_id, COALESCE(jel.branch_id, je.branch_id, v_party_branch))
            AND (v_target_branch IS NULL OR COALESCE(jel.branch_id, je.branch_id, v_party_branch) = v_target_branch)
        ) prior_raw
        GROUP BY prior_raw.currency
        HAVING SUM(prior_raw.debit - prior_raw.credit) <> 0
            OR SUM(prior_raw.debit_base - prior_raw.credit_base) <> 0
      ) ob_prev
      LEFT JOIN public.branches bf_br ON bf_br.id = v_target_branch
      WHERE p_from_date IS NOT NULL

      UNION ALL

      SELECT
        'OB-' || ob.id::text AS line_id,
        ob.entry_date,
        ob.created_at,
        0 AS is_bf,
        'رصيد افتتاحي' AS ref,
        NULL::text AS entry_number,
        'رصيد افتتاحي' AS operation_type,
        COALESCE(ob.notes, 'رصيد افتتاحي معتمد') AS description,
        'opening_balance' AS type,
        CASE WHEN ob.direction = 'debit' THEN ob.amount ELSE 0 END AS debit,
        CASE WHEN ob.direction = 'credit' THEN ob.amount ELSE 0 END AS credit,
        UPPER(COALESCE(NULLIF(TRIM(ob.currency_code), ''), v_base_currency)) AS currency,
        CASE WHEN ob.direction = 'debit' THEN public.fn_to_base_amount(UPPER(COALESCE(NULLIF(TRIM(ob.currency_code), ''), v_base_currency)), ob.amount, (SELECT lr.rate_to_base FROM public.exchange_rates lr WHERE lr.company_id = p_company_id AND UPPER(TRIM(lr.currency_code)) = UPPER(COALESCE(NULLIF(TRIM(ob.currency_code), ''), v_base_currency)) AND lr.effective_date <= v_rate_as_of ORDER BY lr.effective_date DESC, lr.created_at DESC LIMIT 1), v_base_currency) ELSE 0 END AS debit_base,
        CASE WHEN ob.direction = 'credit' THEN public.fn_to_base_amount(UPPER(COALESCE(NULLIF(TRIM(ob.currency_code), ''), v_base_currency)), ob.amount, (SELECT lr.rate_to_base FROM public.exchange_rates lr WHERE lr.company_id = p_company_id AND UPPER(TRIM(lr.currency_code)) = UPPER(COALESCE(NULLIF(TRIM(ob.currency_code), ''), v_base_currency)) AND lr.effective_date <= v_rate_as_of ORDER BY lr.effective_date DESC, lr.created_at DESC LIMIT 1), v_base_currency) ELSE 0 END AS credit_base,
        ob.id AS reference_id,
        'opening_balance' AS reference_type,
        'posted' AS payment_status,
        'posted' AS posting_status,
        0::numeric AS paid_amount,
        0::numeric AS remaining_amount,
        0::bigint AS items_count,
        'credit'::text AS payment_method,
        COALESCE(ob.branch_id, v_party_branch) AS branch_id,
        ob_br.name AS branch_name,
        ob_br.code AS branch_code
      FROM public.party_opening_balances ob
      LEFT JOIN public.branches ob_br ON ob_br.id = COALESCE(ob.branch_id, v_party_branch)
      WHERE ob.company_id = p_company_id
        AND ob.party_id = p_party_id
        AND (p_from_date IS NULL OR ob.entry_date >= p_from_date)
        AND (p_to_date IS NULL OR ob.entry_date <= p_to_date)
        AND (v_filter_currency IS NULL OR UPPER(COALESCE(NULLIF(TRIM(ob.currency_code), ''), v_base_currency)) = v_filter_currency)
        AND public.fn_is_branch_scoped_row_allowed(ob.company_id, COALESCE(ob.branch_id, v_party_branch))
        AND (v_target_branch IS NULL OR COALESCE(ob.branch_id, v_party_branch) = v_target_branch)

      UNION ALL

      SELECT
        jel.id::text AS line_id,
        je.entry_date,
        jel.created_at,
        0 AS is_bf,
        CASE
          WHEN je.reference_type IN ('sales_invoice', 'sales_invoice_edit', 'invoice') THEN COALESCE(inv.invoice_number, 'INV')
          WHEN je.reference_type IN ('purchase_invoice', 'purchase_invoice_edit') THEN COALESCE(inv.invoice_number, 'PUR')
          WHEN je.reference_type IN ('payment', 'payment_bond', 'payment_bond_edit') THEN COALESCE(pay.payment_number, 'PAY')
          WHEN je.reference_type IN ('receipt', 'receipt_bond', 'receipt_bond_edit', 'voucher') THEN COALESCE(pay.payment_number, 'RCV')
          WHEN je.reference_type IN ('sale_return', 'sales_return', 'sales_return_edit', 'return_sale') THEN COALESCE(inv.invoice_number, 'RET')
          WHEN je.reference_type IN ('purchase_return', 'purchase_return_edit', 'return_purchase') THEN COALESCE(inv.invoice_number, 'PRET')
          WHEN je.reference_type IN ('sales_invoice_edit_reversal', 'invoice_edit_reversal', 'invoice_reversal', 'invoice_void') THEN COALESCE(inv.invoice_number, 'REV-' || je.entry_number::text)
          WHEN je.reference_type IN ('receipt_bond_reversal', 'payment_bond_reversal', 'receipt_bond_void', 'payment_bond_void') THEN COALESCE(pay.payment_number, 'REV-' || je.entry_number::text)
          WHEN je.reference_type = 'expense' THEN COALESCE(exp.voucher_number, 'EXP-' || je.entry_number::text)
          WHEN je.reference_type IN ('expense_void', 'expense_reversal') THEN COALESCE(exp.voucher_number, 'REV-' || je.entry_number::text)
          WHEN je.reference_type = 'settlement' THEN 'SETTLE'
          WHEN je.reference_type = 'debit_note' THEN COALESCE('DN-' || je.entry_number::text, 'DN')
          WHEN je.reference_type = 'credit_note' THEN COALESCE('CN-' || je.entry_number::text, 'CN')
          ELSE COALESCE('JV-' || je.entry_number::text, 'JV')
        END AS ref,
        je.entry_number::text AS entry_number,
        CASE
          WHEN je.reference_type IN ('sales_invoice', 'sales_invoice_edit', 'invoice') THEN 'فاتورة مبيعات'
          WHEN je.reference_type IN ('purchase_invoice', 'purchase_invoice_edit') THEN 'فاتورة مشتريات'
          WHEN je.reference_type IN ('payment', 'payment_bond', 'payment_bond_edit') THEN 'سند صرف'
          WHEN je.reference_type IN ('receipt', 'receipt_bond', 'receipt_bond_edit', 'voucher') THEN 'سند قبض'
          WHEN je.reference_type IN ('sale_return', 'sales_return', 'sales_return_edit', 'return_sale') THEN 'مرتجع مبيعات'
          WHEN je.reference_type IN ('purchase_return', 'purchase_return_edit', 'return_purchase') THEN 'مرتجع مشتريات'
          WHEN je.reference_type = 'invoice_void' THEN 'إلغاء فاتورة'
          WHEN je.reference_type IN ('sales_invoice_edit_reversal', 'invoice_edit_reversal', 'invoice_reversal') THEN 'قيد عكسي - فاتورة'
          WHEN je.reference_type IN ('receipt_bond_void', 'payment_bond_void') THEN 'إلغاء سند مالي'
          WHEN je.reference_type IN ('receipt_bond_reversal', 'payment_bond_reversal') THEN 'قيد عكسي - سند'
          WHEN je.reference_type = 'expense' THEN
            CASE WHEN exp.party_charge_direction = 'credit_party' THEN 'مصروف مدفوع نيابة عن الشركة' ELSE 'مصروف محمّل على الحساب' END
          WHEN je.reference_type IN ('expense_void', 'expense_reversal') THEN 'عكس/إلغاء مصروف'
          WHEN je.reference_type = 'debit_note' THEN 'إشعار مدين'
          WHEN je.reference_type = 'credit_note' THEN 'إشعار دائن'
          WHEN je.reference_type IN ('customer_discount_adjustment', 'discount', 'adjustment') THEN 'تسوية / خصم مالي'
          WHEN je.reference_type = 'settlement' THEN 'تسوية ومقاصة'
          ELSE 'قيد محاسبي'
        END AS operation_type,
        (
          CASE
            WHEN je.reference_type IN ('receipt_bond_void', 'payment_bond_void', 'receipt_bond_reversal', 'payment_bond_reversal') THEN
              COALESCE(NULLIF(TRIM(jel.description), ''), NULLIF(TRIM(je.description), ''), 'عكس سند مالي')
            WHEN alloc_meta.allocated_inv_numbers IS NOT NULL THEN
              (CASE WHEN je.reference_type IN ('receipt', 'receipt_bond', 'receipt_bond_edit', 'voucher') THEN 'سداد فاتورة مبيعات رقم ' ELSE 'سداد فاتورة مشتريات رقم ' END)
              || alloc_meta.allocated_inv_numbers
              || COALESCE(' - سند ' || pay.payment_number, '')
            WHEN pay.notes IS NOT NULL AND TRIM(pay.notes) <> '' THEN
              CASE
                WHEN STRPOS(TRIM(pay.notes), COALESCE(pay.payment_number, '___')) > 0 THEN TRIM(pay.notes)
                ELSE TRIM(pay.notes) || COALESCE(' - سند ' || pay.payment_number, '')
              END
            WHEN exp.id IS NOT NULL THEN
              COALESCE(NULLIF(TRIM(jel.description), ''), NULLIF(TRIM(exp.description), ''), 'مصروف محمّل على الحساب')
            ELSE COALESCE(jel.description, je.description, 'حركة محاسبية')
          END
        )
        || (
          CASE
            WHEN pay.id IS NOT NULL
                 AND je.reference_type NOT IN ('receipt_bond_void', 'payment_bond_void', 'receipt_bond_reversal', 'payment_bond_reversal')
                 AND pay_acc.name_ar IS NOT NULL
                 AND STRPOS(COALESCE(
                   CASE WHEN alloc_meta.allocated_inv_numbers IS NOT NULL THEN '' ELSE pay.notes END,
                   ''
                 ), pay_acc.name_ar) = 0
                 AND STRPOS(COALESCE(jel.description, ''), pay_acc.name_ar) = 0
              THEN ' (' || pay_acc.name_ar || ')'
            ELSE ''
          END
        )
        || (
          CASE
            WHEN pay.id IS NOT NULL
                 AND je.reference_type NOT IN ('receipt_bond_void', 'payment_bond_void', 'receipt_bond_reversal', 'payment_bond_reversal')
                 AND pay.settlement_currency_code IS NOT NULL
                 AND UPPER(TRIM(pay.settlement_currency_code)) <> UPPER(TRIM(pay.currency_code))
                 AND (
                   alloc_meta.allocated_inv_numbers IS NOT NULL
                   OR STRPOS(COALESCE(pay.notes, ''), 'بسعر صرف') = 0
                 )
              THEN ' — بسعر صرف: سداد ' || TRIM(TO_CHAR(pay.amount, 'FM999,999,999,990.##')) || ' ' || UPPER(TRIM(pay.currency_code))
                   || ' مقابل ' || TRIM(TO_CHAR(pay.settlement_amount, 'FM999,999,999,990.##')) || ' ' || UPPER(TRIM(pay.settlement_currency_code))
            ELSE ''
          END
        ) AS description,
        je.reference_type AS type,
        CASE
          WHEN jel.debit_amount <= 0 THEN 0::numeric
          WHEN UPPER(COALESCE(NULLIF(TRIM(jel.currency_code), ''), v_base_currency)) = v_base_currency THEN jel.debit_amount
          WHEN COALESCE(jel.foreign_amount, 0) <> 0 THEN ABS(jel.foreign_amount)
          WHEN COALESCE(jel.exchange_rate, 0) > 0 THEN public.fn_from_base_amount(UPPER(TRIM(jel.currency_code)), jel.debit_amount, jel.exchange_rate)
          ELSE jel.debit_amount
        END AS debit,
        CASE
          WHEN jel.credit_amount <= 0 THEN 0::numeric
          WHEN UPPER(COALESCE(NULLIF(TRIM(jel.currency_code), ''), v_base_currency)) = v_base_currency THEN jel.credit_amount
          WHEN COALESCE(jel.foreign_amount, 0) <> 0 THEN ABS(jel.foreign_amount)
          WHEN COALESCE(jel.exchange_rate, 0) > 0 THEN public.fn_from_base_amount(UPPER(TRIM(jel.currency_code)), jel.credit_amount, jel.exchange_rate)
          ELSE jel.credit_amount
        END AS credit,
        UPPER(COALESCE(NULLIF(TRIM(jel.currency_code), ''), v_base_currency)) AS currency,
        jel.debit_amount AS debit_base,
        jel.credit_amount AS credit_base,
        COALESCE(inv.id, pay.id, exp.id, je.reference_id, je.id) AS reference_id,
        COALESCE(je.reference_type, 'journal_entry') AS reference_type,
        CASE
          WHEN inv.id IS NOT NULL THEN
            CASE
              WHEN inv.status = 'paid' OR (COALESCE(inv.paid_amount, 0) >= inv.total_amount - 0.01 AND inv.total_amount > 0) THEN 'paid'
              WHEN COALESCE(inv.paid_amount, 0) > 0.005 THEN 'partial'
              WHEN inv.status IN ('void', 'cancelled') THEN 'void'
              ELSE 'unpaid'
            END
          WHEN pay.id IS NOT NULL THEN
            CASE
              WHEN je.reference_type IN ('receipt_bond_void', 'payment_bond_void', 'receipt_bond_reversal', 'payment_bond_reversal') THEN 'void'
              WHEN pay.status = 'posted' THEN 'paid'
              WHEN pay.status = 'void' THEN 'void'
              ELSE 'draft'
            END
          WHEN exp.id IS NOT NULL THEN
            CASE WHEN exp.status = 'void' THEN 'void' ELSE 'posted' END
          ELSE 'posted'
        END AS payment_status,
        je.status::text AS posting_status,
        CASE
          WHEN je.reference_type IN ('receipt_bond_void', 'payment_bond_void', 'receipt_bond_reversal', 'payment_bond_reversal')
            THEN 0::numeric
          WHEN inv.id IS NOT NULL AND UPPER(COALESCE(inv.currency_code, v_base_currency)) <> v_base_currency
               AND COALESCE(inv.total_document_amount, 0) > 0 AND COALESCE(inv.total_amount, 0) > 0
            THEN ROUND((COALESCE(inv.paid_amount, 0) / inv.total_amount) * inv.total_document_amount, 2)
          ELSE COALESCE(inv.paid_amount, pay.settlement_amount, pay.amount, exp.amount, 0)::numeric
        END AS paid_amount,
        CASE
          WHEN inv.id IS NOT NULL AND UPPER(COALESCE(inv.currency_code, v_base_currency)) <> v_base_currency
               AND COALESCE(inv.total_document_amount, 0) > 0 AND COALESCE(inv.total_amount, 0) > 0
            THEN GREATEST(
              ROUND(inv.total_document_amount - ROUND((COALESCE(inv.paid_amount, 0) / inv.total_amount) * inv.total_document_amount, 2), 2),
              0
            )
          ELSE COALESCE(GREATEST(inv.total_amount - COALESCE(inv.paid_amount, 0), 0), 0)::numeric
        END AS remaining_amount,
        COALESCE(inv_meta.item_count, 0)::bigint AS items_count,
        COALESCE(inv.payment_method, pay.payment_method, exp.payment_method, 'credit') AS payment_method,
        COALESCE(jel.branch_id, je.branch_id, v_party_branch) AS branch_id,
        br.name AS branch_name,
        br.code AS branch_code
      FROM public.journal_entry_lines jel
      JOIN public.journal_entries je ON je.id = jel.journal_entry_id
      JOIN public.accounts a ON a.id = jel.account_id
      LEFT JOIN public.branches br ON br.id = COALESCE(jel.branch_id, je.branch_id, v_party_branch)
      LEFT JOIN public.invoices inv
        ON inv.id = je.reference_id
       AND je.reference_type IN ('sales_invoice', 'sales_invoice_edit', 'invoice', 'purchase_invoice', 'purchase_invoice_edit', 'sale_return', 'sales_return', 'sales_return_edit', 'return_sale', 'purchase_return', 'purchase_return_edit', 'return_purchase', 'sales_invoice_edit_reversal', 'invoice_edit_reversal', 'invoice_reversal', 'invoice_void')
      LEFT JOIN public.payments pay
        ON pay.id = je.reference_id
       AND je.reference_type IN ('payment', 'payment_bond', 'payment_bond_edit', 'receipt', 'receipt_bond', 'receipt_bond_edit', 'voucher', 'receipt_bond_reversal', 'payment_bond_reversal', 'receipt_bond_void', 'payment_bond_void')
      LEFT JOIN public.accounts pay_acc ON pay_acc.id = pay.account_id
      LEFT JOIN public.expenses exp
        ON exp.id = je.reference_id
       AND je.reference_type IN ('expense', 'expense_void', 'expense_reversal')
      LEFT JOIN LATERAL (
        SELECT string_agg(DISTINCT inv_alloc.invoice_number, ', ') AS allocated_inv_numbers
        FROM public.payment_allocations pa
        JOIN public.invoices inv_alloc ON inv_alloc.id = pa.invoice_id
        WHERE pa.payment_id = pay.id
          AND pa.deleted_at IS NULL
      ) alloc_meta ON true
      LEFT JOIN LATERAL (SELECT COUNT(*) AS item_count FROM public.invoice_items ii WHERE ii.invoice_id = inv.id) inv_meta ON true
      WHERE je.company_id = p_company_id
        AND je.status = 'posted'
        AND je.deleted_at IS NULL
        AND jel.deleted_at IS NULL
        AND jel.party_id = p_party_id
        AND a.deleted_at IS NULL
        AND NOT (je.reference_type = 'opening' AND COALESCE(je.description, '') LIKE '%ترحيل إقفال%')
        AND (a.type IN ('asset', 'liability') OR a.code LIKE '121%' OR a.code LIKE 'MZ-121%' OR a.code LIKE '231%' OR a.code LIKE 'MZ-231%')
        AND a.code NOT IN ('1200', '2200')
        AND a.code NOT LIKE '101%'
        AND a.code NOT LIKE '102%'
        AND a.code NOT LIKE '103%'
        AND a.code NOT LIKE '1120%'
        AND a.code NOT LIKE 'MZ-125%'
        AND a.code NOT LIKE 'MZ-132%'
        AND a.code NOT LIKE 'MZ-134%'
        AND a.code NOT LIKE 'MZ-135%'
        AND a.code NOT LIKE 'MZ-141%'
        AND a.code NOT LIKE 'MZ-143%'
        AND a.code NOT LIKE 'MZ-144%'
        AND NOT EXISTS (
          SELECT 1 FROM public.cashboxes cb
          WHERE cb.company_id = p_company_id AND cb.account_id = a.id
        )
        AND (p_from_date IS NULL OR je.entry_date >= p_from_date)
        AND (p_to_date IS NULL OR je.entry_date <= p_to_date)
        AND (v_filter_currency IS NULL OR UPPER(COALESCE(NULLIF(TRIM(jel.currency_code), ''), v_base_currency)) = v_filter_currency)
        AND public.fn_is_branch_scoped_row_allowed(je.company_id, COALESCE(jel.branch_id, je.branch_id, v_party_branch))
        AND (v_target_branch IS NULL OR COALESCE(jel.branch_id, je.branch_id, v_party_branch) = v_target_branch)

      UNION ALL

      SELECT
        'CASH-INV-' || inv.id::text AS line_id,
        inv.issue_date AS entry_date,
        inv.created_at,
        0 AS is_bf,
        COALESCE(inv.invoice_number, 'INV') AS ref,
        NULL::text AS entry_number,
        CASE
          WHEN inv.type IN ('sale_return', 'sales_return', 'return_sale') THEN 'مرتجع مبيعات نقدي'
          WHEN inv.type = 'purchase' THEN 'فاتورة مشتريات نقدية'
          WHEN inv.type IN ('purchase_return', 'return_purchase') THEN 'مرتجع مشتريات نقدي'
          ELSE 'فاتورة مبيعات نقدية'
        END AS operation_type,
        COALESCE(NULLIF(TRIM(inv.notes), ''), 'فاتورة مسددة رقم ' || COALESCE(inv.invoice_number, '')) AS description,
        inv.type AS type,
        CASE
          WHEN UPPER(COALESCE(NULLIF(TRIM(inv.currency_code), ''), v_base_currency)) <> v_base_currency
               AND COALESCE(inv.total_document_amount, 0) > 0
            THEN ROUND(inv.total_document_amount, 2)
          ELSE ROUND(COALESCE(inv.total_amount, 0), 2)
        END AS debit,
        CASE
          WHEN UPPER(COALESCE(NULLIF(TRIM(inv.currency_code), ''), v_base_currency)) <> v_base_currency
               AND COALESCE(inv.total_document_amount, 0) > 0
            THEN ROUND(inv.total_document_amount, 2)
          ELSE ROUND(COALESCE(inv.total_amount, 0), 2)
        END AS credit,
        UPPER(COALESCE(NULLIF(TRIM(inv.currency_code), ''), v_base_currency)) AS currency,
        ROUND(COALESCE(inv.total_amount, 0), 2) AS debit_base,
        ROUND(COALESCE(inv.total_amount, 0), 2) AS credit_base,
        inv.id AS reference_id,
        CASE
          WHEN inv.type IN ('sale_return', 'sales_return', 'return_sale') THEN 'sales_return'
          WHEN inv.type = 'purchase' THEN 'purchase_invoice'
          WHEN inv.type IN ('purchase_return', 'return_purchase') THEN 'purchase_return'
          ELSE 'sales_invoice'
        END AS reference_type,
        'paid' AS payment_status,
        'posted' AS posting_status,
        CASE
          WHEN UPPER(COALESCE(NULLIF(TRIM(inv.currency_code), ''), v_base_currency)) <> v_base_currency
               AND COALESCE(inv.total_document_amount, 0) > 0
            THEN ROUND(inv.total_document_amount, 2)
          ELSE ROUND(COALESCE(inv.total_amount, 0), 2)
        END AS paid_amount,
        0::numeric AS remaining_amount,
        COALESCE(inv_meta.item_count, 0)::bigint AS items_count,
        COALESCE(NULLIF(LOWER(TRIM(inv.payment_method)), ''), 'cash')::text AS payment_method,
        COALESCE(inv.branch_id, v_party_branch) AS branch_id,
        inv_br.name AS branch_name,
        inv_br.code AS branch_code
      FROM public.invoices inv
      LEFT JOIN public.branches inv_br ON inv_br.id = COALESCE(inv.branch_id, v_party_branch)
      LEFT JOIN LATERAL (
        SELECT COUNT(*) AS item_count FROM public.invoice_items ii WHERE ii.invoice_id = inv.id
      ) inv_meta ON true
      WHERE inv.company_id = p_company_id
        AND inv.party_id = p_party_id
        AND inv.deleted_at IS NULL
        AND inv.status IN ('posted', 'confirmed', 'paid', 'partially_paid')
        AND LOWER(TRIM(COALESCE(inv.payment_method, ''))) = 'cash'
        AND (p_from_date IS NULL OR inv.issue_date >= p_from_date)
        AND (p_to_date IS NULL OR inv.issue_date <= p_to_date)
        AND (v_filter_currency IS NULL OR UPPER(COALESCE(NULLIF(TRIM(inv.currency_code), ''), v_base_currency)) = v_filter_currency)
        AND public.fn_is_branch_scoped_row_allowed(inv.company_id, COALESCE(inv.branch_id, v_party_branch))
        AND (v_target_branch IS NULL OR COALESCE(inv.branch_id, v_party_branch) = v_target_branch)
        AND NOT EXISTS (
          SELECT 1
          FROM public.journal_entry_lines jel_ex
          JOIN public.journal_entries je_ex ON je_ex.id = jel_ex.journal_entry_id
          WHERE je_ex.reference_id = inv.id
            AND je_ex.status = 'posted'
            AND je_ex.deleted_at IS NULL
            AND jel_ex.deleted_at IS NULL
            AND jel_ex.party_id = p_party_id
        )
    ) sub
  ) t;

  RETURN v_movements;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_party_statement_v2(uuid, uuid, date, date, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_party_statement_v2(uuid, uuid, date, date, text, uuid) TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 10. fn_sync_invoice_paid_amount()
--     Atomically update status alongside paid_amount so void_bond never trips
--     fn_guard_posted_invoice_immutability when reverting a paid invoice.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_sync_invoice_paid_amount()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_invoice_id uuid;
  v_advance numeric := 0;
  v_allocations_sum numeric := 0;
  v_new_paid numeric := 0;
  v_total numeric := 0;
  v_status text;
BEGIN
  v_invoice_id := COALESCE(NEW.invoice_id, OLD.invoice_id);
  IF v_invoice_id IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  SELECT COALESCE(advance_payment, 0), COALESCE(total_amount, 0), status
  INTO v_advance, v_total, v_status
  FROM public.invoices
  WHERE id = v_invoice_id;

  IF NOT FOUND THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  SELECT COALESCE(SUM(amount), 0)
  INTO v_allocations_sum
  FROM public.payment_allocations
  WHERE invoice_id = v_invoice_id AND deleted_at IS NULL;

  v_new_paid := v_advance + v_allocations_sum;

  IF v_status IN ('posted', 'confirmed', 'partially_paid', 'paid') THEN
    UPDATE public.invoices
    SET paid_amount = v_new_paid,
        status = CASE
          WHEN v_total > 0 AND v_new_paid >= (v_total - 0.01) THEN 'paid'
          WHEN v_new_paid > 0.005 THEN 'partially_paid'
          ELSE 'posted'
        END,
        updated_at = now()
    WHERE id = v_invoice_id;
  ELSE
    UPDATE public.invoices
    SET paid_amount = v_new_paid,
        updated_at = now()
    WHERE id = v_invoice_id;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_sync_invoice_paid_amount() FROM PUBLIC, anon;
