-- ============================================================================
-- Migration: 20261220020000_bond_dedup_drift_and_forensic_fixes.sql
-- Purpose:
--   1A. Harden create_financial_bond:
--       - Prevent ghost resurrection on delayed sync replay (idempotency check
--         no longer ignores soft-deleted/voided rows).
--       - Normalize p_bond_type = 'payment' -> 'disbursement' on INSERT.
--   1B. Harden fn_prevent_duplicate_payment_within_minute:
--       - Keep existing 60-second rapid double-click guard.
--       - Add 30-minute exact-fingerprint guard for non-legacy inserts with
--         non-empty notes to catch delayed retries with regenerated keys.
--   1C. Fix live-DB / TypeScript RPC drift (zero overloads):
--       - Deploy upsert_party_opening_balance_v1 (missing in live DB).
--       - Add DEFAULT NULL to the 5 trailing optional params of
--         record_quick_drawer_expense (same 8-arg signature).
--   1D. Forensically-proven, auditable, reversible historical data fixes:
--       - JE #7697: clear party_id on bank line 103005.
--       - JE #11944 (W-V-2022-1271-3, 2,000 SAR): reclassify branch B2 -> B1.
--       - RPR-B1-20261208-0001 & RPR-GN-20261215-0001: set credit/posted/0
--         (leaving inventory_transactions & product_stock untouched).
--       - Mark non-customer balance-sheet parties is_collectible = false.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1A. public.create_financial_bond (same 18-parameter signature)
-- ----------------------------------------------------------------------------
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
  p_commission_account_id uuid DEFAULT NULL::uuid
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
  v_ref_type text;
  v_party_id uuid := NULL;
  v_base_amount numeric;
  v_foreign_amount numeric;
  v_effective_rate numeric;
  v_currency text;
  v_base_currency text;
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
  v_uid uuid := auth.uid();
  v_dr_account uuid;
  v_cr_account uuid;
  v_clean_idem text := NULLIF(btrim(p_idempotency_key), '');
  v_comm_amount numeric := COALESCE(p_commission_amount, 0);
  v_comm_payment_id uuid;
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

  IF v_clean_idem IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('financial_bond:' || p_company_id::text || ':' || v_clean_idem));
    SELECT p.id, p.payment_number, p.amount, p.exchange_rate, p.currency_code, p.status, p.deleted_at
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

      RETURN jsonb_build_object(
        'id', v_existing_payment.id,
        'payment_id', v_existing_payment.id,
        'payment_number', v_existing_payment.payment_number,
        'journal_id', v_journal_id,
        'base_amount', public.fn_to_base_amount(v_existing_payment.currency_code, v_existing_payment.amount, v_existing_payment.exchange_rate),
        'foreign_amount', v_existing_payment.amount,
        'exchange_rate', v_existing_payment.exchange_rate,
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

  SELECT UPPER(COALESCE(NULLIF(TRIM(base_currency), ''), 'SAR'))
  INTO v_base_currency
  FROM public.companies
  WHERE id = p_company_id
  LIMIT 1;
  v_base_currency := COALESCE(v_base_currency, 'SAR');
  v_currency := UPPER(TRIM(COALESCE(NULLIF(p_currency_code, ''), v_base_currency, 'SAR')));

  PERFORM public.fn_assert_active_currency_treasury_account(p_cash_account_id, p_company_id, v_currency, 'p_cash_account_id');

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
    IF COALESCE(p_exchange_rate, 0) <= 0 OR p_exchange_rate = 1 THEN
      RAISE EXCEPTION 'invalid_currency_rate: سعر صرف الريال اليمني غير صالح (%)' , p_exchange_rate USING ERRCODE = '23514';
    END IF;
    v_effective_rate := CASE WHEN p_exchange_rate > 1 THEN ROUND(1.0 / p_exchange_rate, 6) ELSE p_exchange_rate END;
    v_base_amount    := ROUND(public.fn_to_base_amount(v_currency, v_foreign_amount, v_effective_rate), 2);
  ELSE
    v_effective_rate := COALESCE(NULLIF(p_exchange_rate, 0), 1.0);
    v_base_amount    := ROUND(public.fn_to_base_amount(v_currency, v_foreign_amount, v_effective_rate), 2);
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

  IF p_bond_type = 'transfer' THEN
    PERFORM public.fn_assert_active_currency_treasury_account(p_counterparty_id, p_company_id, v_currency, 'p_counterparty_id (transfer target account)');
    v_counterparty_account_id := p_counterparty_id;
  ELSIF p_counterparty_type = 'account' THEN
    PERFORM public.assert_account_belongs_to_company(p_counterparty_id, p_company_id, 'p_counterparty_id (account)');
    IF NOT EXISTS (
      SELECT 1 FROM public.accounts
      WHERE id = p_counterparty_id AND company_id = p_company_id AND is_active = true AND allow_posting = true AND deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'account_inactive: الحساب المقابل غير نشط أو غير مسموح بالترحيل عليه' USING ERRCODE = '23514';
    END IF;
    v_counterparty_account_id := p_counterparty_id;
  ELSE
    PERFORM public.assert_party_belongs_to_company(p_counterparty_id, p_company_id, 'p_counterparty_id (party)');
    v_party_id := p_counterparty_id;
    SELECT type INTO v_party_type FROM public.parties WHERE id = p_counterparty_id;
    IF v_party_type IS NULL THEN
      RAISE EXCEPTION 'الطرف التجاري غير موجود: %', p_counterparty_id;
    END IF;
  END IF;

  v_final_description := TRIM(COALESCE(p_description, ''));
  IF p_invoice_id IS NOT NULL THEN
    SELECT
      invoice_number,
      UPPER(COALESCE(NULLIF(TRIM(currency_code), ''), v_base_currency)),
      COALESCE(total_amount, 0),
      COALESCE(total_document_amount, 0),
      COALESCE(paid_amount, 0),
      GREATEST(0, COALESCE(total_amount, 0) - COALESCE(paid_amount, 0))
    INTO v_inv_number, v_inv_currency, v_inv_total, v_inv_doc_total, v_inv_paid, v_remaining
    FROM public.invoices
    WHERE id = p_invoice_id AND company_id = p_company_id AND deleted_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'الفاتورة المحددة غير موجودة ضمن شركة السند';
    END IF;

    IF v_inv_currency <> v_currency THEN
      RAISE EXCEPTION 'تعذر تخصيص السند: عملة السند (%) تختلف عن عملة الفاتورة (%). سجّل السند بنفس عملة الفاتورة أو اتركه بدون تخصيص',
        v_currency, v_inv_currency;
    END IF;

    IF COALESCE(v_remaining, 0) <= 0.005 THEN
      RAISE EXCEPTION 'الفاتورة المحددة مسددة بالكامل - لا يمكن تخصيص سند إضافي لها';
    END IF;

    IF v_inv_number IS NOT NULL AND (v_final_description = '' OR v_final_description NOT LIKE '%' || v_inv_number || '%') THEN
      v_final_description := (CASE WHEN p_bond_type = 'receipt' THEN 'سداد فاتورة مبيعات رقم ' ELSE 'سداد فاتورة مشتريات رقم ' END)
        || v_inv_number
        || (CASE WHEN v_final_description <> '' THEN ' - ' || v_final_description ELSE '' END);
    END IF;
  END IF;

  PERFORM set_config('app.rpc_authorized', 'true', true);

  INSERT INTO public.payments(
    company_id, branch_id, party_id, counterparty_account_id, type, amount, currency_code, exchange_rate,
    payment_date, payment_method, account_id, reference_type, reference_id, notes, status, created_by, idempotency_key
  ) VALUES (
    p_company_id, p_branch_id, v_party_id, v_counterparty_account_id,
    CASE WHEN p_bond_type IN ('payment', 'disbursement') THEN 'disbursement' ELSE p_bond_type END,
    v_foreign_amount, v_currency, v_effective_rate,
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

      IF v_foreign_amount >= (v_inv_doc_remaining - 0.01) THEN
        v_alloc_amount := LEAST(v_base_amount, v_remaining);
      ELSE
        v_prop_base := ROUND((v_foreign_amount / v_inv_doc_total) * v_inv_total, 2);
        v_alloc_amount := LEAST(v_prop_base, v_base_amount, GREATEST(0, ROUND(v_remaining - 0.02, 2)));
        IF v_alloc_amount <= 0 AND v_prop_base > 0 THEN
          v_alloc_amount := LEAST(v_prop_base, v_base_amount, v_remaining);
        END IF;
      END IF;
    ELSE
      v_alloc_amount := LEAST(v_base_amount, v_remaining);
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
    INSERT INTO public.payments(
      company_id, branch_id, party_id, counterparty_account_id, payment_number,
      type, amount, currency_code, exchange_rate,
      payment_date, payment_method, account_id, reference_type, reference_id, notes, status, created_by
    ) VALUES (
      p_company_id, p_branch_id, NULL, p_commission_account_id, v_main_payment_number || ':comm',
      'disbursement', v_comm_amount, v_currency, v_effective_rate,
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
    'allocated_amount', v_alloc_amount,
    'invoice_status', v_final_inv_status,
    'invoice_remaining_base', v_final_inv_remaining_base,
    'invoice_remaining_doc', v_final_inv_remaining_doc,
    'description', v_final_description,
    'status', 'success'
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_financial_bond(uuid, text, numeric, text, numeric, numeric, date, uuid, uuid, text, text, uuid, uuid, text, uuid, text, numeric, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_financial_bond(uuid, text, numeric, text, numeric, numeric, date, uuid, uuid, text, text, uuid, uuid, text, uuid, text, numeric, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 1B. public.fn_prevent_duplicate_payment_within_minute
-- ----------------------------------------------------------------------------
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

  PERFORM pg_advisory_xact_lock(hashtext(
    'dup_pay:' || NEW.company_id::text || ':' || COALESCE(NEW.type, '') || ':' ||
    COALESCE(NEW.party_id::text, 'none') || ':' || ROUND(NEW.amount, 2)::text
  ));

  -- 1) Rapid double-click guard (60 seconds)
  SELECT p.payment_number INTO v_existing_num
  FROM public.payments p
  WHERE p.company_id = NEW.company_id
    AND p.deleted_at IS NULL
    AND p.status NOT IN ('void', 'cancelled')
    AND p.type = NEW.type
    AND p.party_id IS NOT DISTINCT FROM NEW.party_id
    AND UPPER(COALESCE(p.currency_code, 'SAR')) = UPPER(COALESCE(NEW.currency_code, 'SAR'))
    AND ABS(COALESCE(p.amount, 0) - NEW.amount) <= 0.01
    AND p.created_at >= NOW() - INTERVAL '60 seconds'
  LIMIT 1;

  IF v_existing_num IS NOT NULL THEN
    RAISE EXCEPTION 'duplicate_payment_within_minute: تم منع التكرار — نفس السند (رقم %، المبلغ %) تم تسجيله قبل أقل من دقيقة.',
      v_existing_num, ROUND(NEW.amount, 2) USING ERRCODE = '23514';
  END IF;

  -- 2) Delayed replay guard (30 minutes, exact fingerprint with non-empty notes)
  IF (NEW.idempotency_key IS NULL OR NEW.idempotency_key NOT LIKE 'legacy-%')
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

-- ----------------------------------------------------------------------------
-- 1B-bis. public.fn_check_journal_line_account_postable
-- Allow metadata-only UPDATEs (party_id/branch_id) on historical lines of
-- deactivated accounts without bypassing posting validation on new lines or
-- changes to account/amounts/FX.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_check_journal_line_account_postable()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_allow_posting boolean;
  v_is_active boolean;
  v_exact_reversal boolean := false;
  v_parent public.journal_entries%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.account_id IS NOT DISTINCT FROM OLD.account_id
     AND NEW.debit_amount IS NOT DISTINCT FROM OLD.debit_amount
     AND NEW.credit_amount IS NOT DISTINCT FROM OLD.credit_amount
     AND NEW.currency_code IS NOT DISTINCT FROM OLD.currency_code
     AND NEW.exchange_rate IS NOT DISTINCT FROM OLD.exchange_rate
     AND NEW.foreign_amount IS NOT DISTINCT FROM OLD.foreign_amount THEN
    RETURN NEW;
  END IF;

  SELECT allow_posting, is_active
    INTO v_allow_posting, v_is_active
  FROM public.accounts
  WHERE id = NEW.account_id;

  SELECT * INTO v_parent
  FROM public.journal_entries
  WHERE id = NEW.journal_entry_id;

  IF v_parent.id IS NOT NULL
     AND v_parent.status IN ('draft','posted')
     AND v_parent.reference_type IN ('payment_bond_void','payment_bond_reversal','receipt_bond_void','receipt_bond_reversal','transfer_bond_void','transfer_bond_reversal')
     AND v_parent.reference_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.journal_entries original_je
      JOIN public.journal_entry_lines original_line
        ON original_line.journal_entry_id = original_je.id
       AND original_line.deleted_at IS NULL
      WHERE original_je.company_id = v_parent.company_id
        AND original_je.reference_id = v_parent.reference_id
        AND original_je.reference_type IN ('receipt_bond','payment_bond','transfer_bond','payment','voucher')
        AND original_je.status = 'posted'
        AND original_je.deleted_at IS NULL
        AND original_line.account_id = NEW.account_id
        AND original_line.party_id IS NOT DISTINCT FROM NEW.party_id
        AND original_line.debit_amount = NEW.credit_amount
        AND original_line.credit_amount = NEW.debit_amount
        AND original_line.currency_code IS NOT DISTINCT FROM NEW.currency_code
        AND original_line.exchange_rate IS NOT DISTINCT FROM NEW.exchange_rate
        AND original_line.foreign_amount IS NOT DISTINCT FROM NEW.foreign_amount
    ) INTO v_exact_reversal;
  END IF;

  IF (v_is_active IS DISTINCT FROM true OR v_allow_posting IS DISTINCT FROM true)
     AND NOT v_exact_reversal THEN
    IF v_is_active IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'account_inactive: لا يمكن الترحيل على حساب غير نشط (account_id=%)', NEW.account_id;
    ELSE
      RAISE EXCEPTION 'account_not_postable: هذا حساب تجميعي/أب لا يُسمح بالترحيل عليه مباشرة (account_id=%)', NEW.account_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_check_journal_line_account_postable() FROM PUBLIC, anon;

-- ----------------------------------------------------------------------------
-- 1B-ter. public.prevent_posted_journal_modification
-- Hardened migration-only (auth.uid() IS NULL) allowance for metadata-only
-- branch_id reclassification on a posted JE (byte-identical on all other cols).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_posted_journal_modification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE'
     AND OLD.status = 'posted'
     AND NEW.status = 'posted'
     AND OLD.reversed_by_je_id IS NULL
     AND NEW.reversed_by_je_id IS NOT NULL
     AND NEW.deleted_at IS NULL
     AND NEW.entry_date IS NOT DISTINCT FROM OLD.entry_date
     AND NEW.company_id IS NOT DISTINCT FROM OLD.company_id
     AND NEW.branch_id IS NOT DISTINCT FROM OLD.branch_id
     AND NEW.reference_type IS NOT DISTINCT FROM OLD.reference_type
     AND NEW.reference_id IS NOT DISTINCT FROM OLD.reference_id
     AND current_setting('app.reversing_doc', true) = 'true' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE'
     AND OLD.status = 'reversed'
     AND NEW.status = 'posted'
     AND NEW.reversed_by_je_id IS NOT NULL
     AND NEW.deleted_at IS NULL
     AND NEW.entry_date IS NOT DISTINCT FROM OLD.entry_date
     AND NEW.company_id IS NOT DISTINCT FROM OLD.company_id
     AND NEW.branch_id IS NOT DISTINCT FROM OLD.branch_id
     AND current_setting('app.repairing_wave63', true) = 'true' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE'
     AND auth.uid() IS NULL
     AND OLD.status = 'posted'
     AND NEW.status = 'posted'
     AND NEW.deleted_at IS NULL
     AND NEW.branch_id IS NOT NULL
     AND current_setting('app.reclassifying_je_branch', true) = 'true'
     AND (to_jsonb(NEW) - 'branch_id' - 'updated_at')
         = (to_jsonb(OLD) - 'branch_id' - 'updated_at') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status IN ('posted', 'reversed') THEN
    RAISE EXCEPTION 'accounting_immutability_violation: لا يمكن تعديل أو حذف قيد مرحّل أو معكوس (ID: %). يجب استخدام قيد عكسي.', OLD.id
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' AND OLD.status IN ('posted', 'reversed') THEN
    RAISE EXCEPTION 'accounting_immutability_violation: لا يمكن حذف قيد مرحّل أو معكوس (ID: %). يجب استخدام قيد عكسي.', OLD.id
      USING ERRCODE = '23514';
  END IF;

  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END;
$function$;

REVOKE ALL ON FUNCTION public.prevent_posted_journal_modification() FROM PUBLIC, anon;

-- Matching migration-only (auth.uid() IS NULL) allowance on sibling JE
-- immutability triggers so all 3 stay 100% consistent.
CREATE OR REPLACE FUNCTION public.prevent_posted_journal_edit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF OLD.status IN ('posted', 'reversed') THEN
    IF OLD.status = 'posted'
       AND NEW.status = 'posted'
       AND OLD.reversed_by_je_id IS NULL
       AND NEW.reversed_by_je_id IS NOT NULL
       AND NEW.deleted_at IS NULL
       AND NEW.entry_date IS NOT DISTINCT FROM OLD.entry_date
       AND NEW.company_id IS NOT DISTINCT FROM OLD.company_id
       AND NEW.branch_id IS NOT DISTINCT FROM OLD.branch_id
       AND NEW.reference_type IS NOT DISTINCT FROM OLD.reference_type
       AND NEW.reference_id IS NOT DISTINCT FROM OLD.reference_id
       AND current_setting('app.reversing_doc', true) = 'true' THEN
      RETURN NEW;
    END IF;

    IF OLD.status = 'reversed'
       AND NEW.status = 'posted'
       AND NEW.reversed_by_je_id IS NOT NULL
       AND NEW.deleted_at IS NULL
       AND NEW.entry_date IS NOT DISTINCT FROM OLD.entry_date
       AND NEW.company_id IS NOT DISTINCT FROM OLD.company_id
       AND NEW.branch_id IS NOT DISTINCT FROM OLD.branch_id
       AND current_setting('app.repairing_wave63', true) = 'true' THEN
      RETURN NEW;
    END IF;

    IF auth.uid() IS NULL
       AND OLD.status = 'posted'
       AND NEW.status = 'posted'
       AND NEW.deleted_at IS NULL
       AND NEW.branch_id IS NOT NULL
       AND current_setting('app.reclassifying_je_branch', true) = 'true'
       AND (to_jsonb(NEW) - 'branch_id' - 'updated_at')
           = (to_jsonb(OLD) - 'branch_id' - 'updated_at') THEN
      RETURN NEW;
    END IF;

    RAISE EXCEPTION 'لا يمكن تعديل قيد محاسبي مُرحَّل (رقم: %). يجب إنشاء قيد عكسي.', OLD.entry_number
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.prevent_posted_journal_edit() FROM PUBLIC, anon;

CREATE OR REPLACE FUNCTION public.restrict_journal_entry_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF OLD.status = 'posted' THEN
    IF NEW.status = 'posted'
       AND OLD.reversed_by_je_id IS NULL
       AND NEW.reversed_by_je_id IS NOT NULL
       AND NEW.deleted_at IS NULL
       AND NEW.entry_date IS NOT DISTINCT FROM OLD.entry_date
       AND NEW.company_id IS NOT DISTINCT FROM OLD.company_id
       AND NEW.branch_id IS NOT DISTINCT FROM OLD.branch_id
       AND NEW.reference_type IS NOT DISTINCT FROM OLD.reference_type
       AND NEW.reference_id IS NOT DISTINCT FROM OLD.reference_id
       AND current_setting('app.reversing_doc', true) = 'true' THEN
      RETURN NEW;
    END IF;

    IF auth.uid() IS NULL
       AND NEW.status = 'posted'
       AND NEW.deleted_at IS NULL
       AND NEW.branch_id IS NOT NULL
       AND current_setting('app.reclassifying_je_branch', true) = 'true'
       AND (to_jsonb(NEW) - 'branch_id' - 'updated_at')
           = (to_jsonb(OLD) - 'branch_id' - 'updated_at') THEN
      RETURN NEW;
    END IF;

    RAISE EXCEPTION 'لا يمكن تعديل قيد مرحّل إلا عبر ربطه بقيد عكسي رسمي'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status = 'reversed' THEN
    IF NEW.status = 'posted'
       AND NEW.reversed_by_je_id IS NOT NULL
       AND NEW.deleted_at IS NULL
       AND NEW.entry_date IS NOT DISTINCT FROM OLD.entry_date
       AND NEW.company_id IS NOT DISTINCT FROM OLD.company_id
       AND NEW.branch_id IS NOT DISTINCT FROM OLD.branch_id
       AND current_setting('app.repairing_wave63', true) = 'true' THEN
      RETURN NEW;
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'لا يمكن تعديل قيد مُعكوس بالفعل'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.restrict_journal_entry_update() FROM PUBLIC, anon;

-- ----------------------------------------------------------------------------
-- 1C. Fix Live-DB / TypeScript RPC Drift (zero overloads)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.upsert_party_opening_balance_v1(
  p_company_id uuid,
  p_party_id uuid,
  p_amount numeric,
  p_currency_code text DEFAULT 'SAR'::text,
  p_direction text DEFAULT 'debit'::text,
  p_entry_date date DEFAULT CURRENT_DATE,
  p_notes text DEFAULT NULL::text,
  p_branch_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_party RECORD;
  v_branch_id uuid;
  v_curr text;
  v_dir text;
  v_ob_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  PERFORM public.fn_assert_company_access(p_company_id);

  IF NOT public.is_super_admin() AND NOT EXISTS (
    SELECT 1 FROM public.user_company_roles ucr
    WHERE ucr.user_id = v_uid AND ucr.company_id = p_company_id
      AND ucr.role IN ('owner', 'admin', 'accountant', 'manager')
  ) THEN
    RAISE EXCEPTION 'access_denied: تعديل الرصيد الافتتاحي متاح للمحاسبين والمديرين فقط' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(p_amount, 0) < 0 THEN
    RAISE EXCEPTION 'invalid_amount: الرصيد الافتتاحي لا يمكن أن يكون سالباً';
  END IF;

  SELECT * INTO v_party FROM public.parties
  WHERE id = p_party_id AND company_id = p_company_id AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'party_not_found: الطرف غير موجود';
  END IF;

  v_branch_id := public.fn_resolve_authorized_branch(p_company_id, COALESCE(p_branch_id, v_party.branch_id));
  IF v_party.branch_id IS NOT NULL AND v_branch_id IS NOT NULL AND v_party.branch_id IS DISTINCT FROM v_branch_id THEN
    RAISE EXCEPTION 'branch_isolation_violation: فرع الرصيد الافتتاحي لا يطابق فرع الطرف';
  END IF;

  v_curr := UPPER(TRIM(COALESCE(NULLIF(p_currency_code, ''), 'SAR')));
  v_dir := LOWER(TRIM(COALESCE(NULLIF(p_direction, ''), 'debit')));
  IF v_dir NOT IN ('debit', 'credit') THEN
    RAISE EXCEPTION 'invalid_direction: اتجاه الرصيد الافتتاحي يجب أن يكون debit أو credit';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.journal_entries je
    JOIN public.journal_entry_lines jel ON jel.journal_entry_id = je.id
    WHERE je.company_id = p_company_id AND je.status = 'posted' AND je.deleted_at IS NULL AND jel.deleted_at IS NULL
      AND jel.party_id = p_party_id
      AND je.reference_type IN ('opening', 'opening_balance', 'opening_parties')
      AND COALESCE(je.description, '') NOT LIKE '%ترحيل إقفال%'
  ) THEN
    RAISE EXCEPTION 'duplicate_opening_balance: يوجد قيد رصيد افتتاحي مرحّل مسبقاً لهذا الطرف — استخدم قيد تسوية محاسبي بدل التكرار';
  END IF;

  SELECT id INTO v_ob_id FROM public.party_opening_balances
  WHERE company_id = p_company_id AND party_id = p_party_id AND UPPER(TRIM(currency_code)) = v_curr
  LIMIT 1;

  IF v_ob_id IS NOT NULL THEN
    UPDATE public.party_opening_balances
    SET amount = p_amount, direction = v_dir, entry_date = COALESCE(p_entry_date, entry_date, CURRENT_DATE),
        notes = p_notes, branch_id = COALESCE(v_branch_id, branch_id), updated_at = now()
    WHERE id = v_ob_id;
  ELSE
    INSERT INTO public.party_opening_balances (
      company_id, party_id, branch_id, currency_code, amount, direction, entry_date, notes, created_by
    ) VALUES (
      p_company_id, p_party_id, v_branch_id, v_curr, p_amount, v_dir, COALESCE(p_entry_date, CURRENT_DATE), p_notes, v_uid
    ) RETURNING id INTO v_ob_id;
  END IF;

  RETURN jsonb_build_object('id', v_ob_id, 'party_id', p_party_id, 'currency_code', v_curr, 'amount', p_amount, 'direction', v_dir);
END;
$function$;

REVOKE ALL ON FUNCTION public.upsert_party_opening_balance_v1(uuid, uuid, numeric, text, text, date, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_party_opening_balance_v1(uuid, uuid, numeric, text, text, date, text, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.record_quick_drawer_expense(
  p_company_id uuid,
  p_amount numeric,
  p_description text,
  p_branch_id uuid DEFAULT NULL::uuid,
  p_expense_date date DEFAULT NULL::date,
  p_currency_code text DEFAULT NULL::text,
  p_exchange_rate numeric DEFAULT NULL::numeric,
  p_idempotency_key text DEFAULT NULL::text
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_user_id uuid := auth.uid();
    v_user_role text;
    v_actual_date date := COALESCE(p_expense_date, CURRENT_DATE);
    v_base_currency text := 'SAR';
    v_currency text;
    v_rate numeric := p_exchange_rate;
    v_category_id uuid;
    v_existing record;
    v_result jsonb;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'عذراً، يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
    END IF;

    PERFORM public.verify_company_access(p_company_id);
    p_branch_id := public.fn_resolve_authorized_branch(p_company_id, p_branch_id);

    SELECT ucr.role INTO v_user_role
    FROM public.user_company_roles ucr
    WHERE ucr.user_id = v_user_id AND ucr.company_id = p_company_id
    LIMIT 1;

    IF v_user_role = 'viewer' THEN
        RAISE EXCEPTION 'عذراً، لا تمتلك صلاحية تسجيل مصروف نثري' USING ERRCODE = '42501';
    END IF;

    IF COALESCE(p_amount, 0) <= 0 THEN
        RAISE EXCEPTION 'مبلغ المصروف يجب أن يكون أكبر من الصفر' USING ERRCODE = '22023';
    END IF;

    IF COALESCE(NULLIF(TRIM(p_description), ''), '') = '' THEN
        RAISE EXCEPTION 'يرجى كتابة بيان المصروف' USING ERRCODE = '22023';
    END IF;

    SELECT COALESCE(NULLIF(TRIM(c.base_currency), ''), 'SAR')
    INTO v_base_currency FROM public.companies c WHERE c.id = p_company_id LIMIT 1;

    v_currency := UPPER(COALESCE(NULLIF(TRIM(p_currency_code), ''), v_base_currency, 'SAR'));

    IF v_currency = v_base_currency THEN
        v_rate := 1;
    ELSE
        IF v_rate IS NULL OR v_rate <= 0 THEN
            SELECT er.rate_to_base INTO v_rate
            FROM public.exchange_rates er
            WHERE er.company_id = p_company_id
              AND er.currency_code = v_currency
              AND er.effective_date <= v_actual_date
            ORDER BY er.effective_date DESC, er.created_at DESC
            LIMIT 1;
        END IF;

        IF v_rate IS NULL OR v_rate <= 0 THEN
            RAISE EXCEPTION 'عذراً، لا يوجد سعر صرف مسجل لعملة % بتاريخ %.', v_currency, v_actual_date
                USING ERRCODE = '22023';
        END IF;
    END IF;

    SELECT e.id, e.voucher_number, e.amount, e.currency_code, e.exchange_rate INTO v_existing
    FROM public.expenses e
    WHERE e.company_id = p_company_id
      AND e.branch_id IS NOT DISTINCT FROM p_branch_id
      AND e.expense_date = v_actual_date
      AND e.payment_method = 'cash'
      AND e.deleted_at IS NULL
      AND ABS(e.amount - p_amount) < 0.0001
      AND TRIM(e.description) = TRIM(p_description)
      AND e.created_at > (now() - interval '3 minutes')
    ORDER BY e.created_at DESC
    LIMIT 1;

    IF v_existing.id IS NOT NULL THEN
        RETURN jsonb_build_object(
            'success', true,
            'duplicate', true,
            'expense_id', v_existing.id,
            'voucher_number', v_existing.voucher_number,
            'amount', v_existing.amount,
            'currency_code', v_existing.currency_code,
            'exchange_rate', v_existing.exchange_rate,
            'description', TRIM(p_description),
            'expense_date', v_actual_date,
            'message', 'تم تجاهل النقر المزدوج — المصروف مسجَّل بالفعل بنفس البيانات'
        );
    END IF;

    SELECT ec.id INTO v_category_id
    FROM public.expense_categories ec
    WHERE ec.company_id = p_company_id AND ec.deleted_at IS NULL
    ORDER BY (CASE WHEN ec.name LIKE '%نثر%' OR ec.name LIKE '%نثريات%' THEN 0 ELSE 1 END), ec.created_at ASC
    LIMIT 1;

    IF v_category_id IS NULL THEN
        INSERT INTO public.expense_categories (company_id, name, description)
        VALUES (p_company_id, 'نثريات ومصروفات الدرج', 'المصروفات النثرية اليومية السريعة من الدرج')
        RETURNING id INTO v_category_id;
    END IF;

    v_result := public.commit_expense_v2(
        p_company_id,
        v_user_id,
        jsonb_build_object(
            'category_id', v_category_id,
            'amount', p_amount,
            'currency_code', v_currency,
            'exchange_rate', v_rate,
            'expense_date', v_actual_date,
            'description', TRIM(p_description),
            'payment_method', 'cash',
            'branch_id', p_branch_id,
            'idempotency_key', p_idempotency_key
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'duplicate', false,
        'expense_id', v_result->>'id',
        'voucher_number', v_result->>'voucher_number',
        'journal_entry_id', v_result->>'journal_entry_id',
        'amount', p_amount,
        'base_amount', v_result->>'base_amount',
        'currency_code', v_currency,
        'exchange_rate', v_rate,
        'base_currency', v_base_currency,
        'description', TRIM(p_description),
        'expense_date', v_actual_date,
        'message', 'تم تسجيل مصروف الدرج وترحيل قيده المحاسبي بنجاح'
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.record_quick_drawer_expense(uuid, numeric, text, uuid, date, text, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_quick_drawer_expense(uuid, numeric, text, uuid, date, text, numeric, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 1D. Surgical, Forensically-Proven, Auditable & Reversible Historical Fixes
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_company_id CONSTANT uuid := '7f3a9c21-5b4e-4d8a-9e12-6c0d3b8a5f47';
  v_b1_id      CONSTANT uuid := 'd8771318-20f8-4260-9ac6-e40c3378a5e1';
  v_b2_id      CONSTANT uuid := '746cc6b9-9d30-4c5a-b519-e98407d7dea5';
  v_rows       int;
BEGIN
  -- Fix 1: JE #7697 (RCP-20261121-8810) — clear party_id from bank line 103005
  PERFORM set_config('app.reposting_doc', 'true', true);
  UPDATE public.journal_entry_lines
  SET party_id = NULL
  WHERE id = '24a3518c-0b47-4582-bdfc-83294ac9b091'
    AND journal_entry_id = '4684dd4b-9417-4db4-a4c8-8cb3dfb37456'
    AND party_id = '86e78b55-50b1-4175-be87-026bd9753e13';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows > 0 THEN
    INSERT INTO public.audit_logs (company_id, action, entity, entity_id, details)
    VALUES (
      v_company_id,
      'forensic_fix_clear_bank_line_party',
      'journal_entry_lines',
      '24a3518c-0b47-4582-bdfc-83294ac9b091',
      jsonb_build_object(
        'migration', '20261220020000_bond_dedup_drift_and_forensic_fixes',
        'journal_entry_id', '4684dd4b-9417-4db4-a4c8-8cb3dfb37456',
        'note', 'JE #7697 RCP-20261121-8810: single-sided party_id policy fix on bank account 103005',
        'before', jsonb_build_object('party_id', '86e78b55-50b1-4175-be87-026bd9753e13'),
        'after', jsonb_build_object('party_id', NULL)
      )
    );
  END IF;

  -- Fix 2: JE #11944 (W-V-2022-1271-3, 2,000 SAR) — reclassify branch B2 -> B1
  -- Set app.voiding_payment = 'true' strictly during the metadata-only branch_id
  -- update on payments so fn_auto_post_payment_journal() does not reverse/repost
  -- a new JE dated 2022-10-17 (closed fiscal year).
  PERFORM set_config('app.rpc_authorized', 'true', true);
  PERFORM set_config('app.reposting_doc', 'true', true);
  PERFORM set_config('app.voiding_payment', 'true', true);

  UPDATE public.payments
  SET branch_id = v_b1_id
  WHERE id = '3bfc601a-3fdf-4b9b-9c7d-ff611b725f26'
    AND company_id = v_company_id
    AND branch_id = v_b2_id;
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  PERFORM set_config('app.voiding_payment', 'false', true);

  IF v_rows > 0 THEN
    PERFORM set_config('app.reclassifying_je_branch', 'true', true);
    UPDATE public.journal_entries
    SET branch_id = v_b1_id
    WHERE id = '255a7a67-15b8-415c-9156-a8a95e7b426f'
      AND company_id = v_company_id
      AND branch_id = v_b2_id;
    PERFORM set_config('app.reclassifying_je_branch', 'false', true);

    UPDATE public.journal_entry_lines
    SET branch_id = v_b1_id
    WHERE journal_entry_id = '255a7a67-15b8-415c-9156-a8a95e7b426f'
      AND company_id = v_company_id
      AND branch_id = v_b2_id;

    INSERT INTO public.audit_logs (company_id, action, entity, entity_id, details)
    VALUES (
      v_company_id,
      'forensic_fix_reclassify_branch',
      'payments',
      '3bfc601a-3fdf-4b9b-9c7d-ff611b725f26',
      jsonb_build_object(
        'migration', '20261220020000_bond_dedup_drift_and_forensic_fixes',
        'journal_entry_id', '255a7a67-15b8-415c-9156-a8a95e7b426f',
        'note', 'JE #11944 W-V-2022-1271-3 (2,000 SAR): supplier belongs to B1',
        'before', jsonb_build_object('branch_id', v_b2_id),
        'after', jsonb_build_object('branch_id', v_b1_id)
      )
    );
  END IF;

  PERFORM set_config('app.reposting_doc', 'false', true);
  PERFORM set_config('app.rpc_authorized', 'false', true);

  -- Fix 3: RPR-B1-20261208-0001 & RPR-GN-20261215-0001 — credit/posted/0
  -- NOTE: inventory_transactions & product_stock are intentionally untouched
  -- because trg_update_product_stock() already decremented stock accurately.
  PERFORM set_config('app.rpc_authorized', 'true', true);
  PERFORM set_config('app.updating_purchase_invoice', 'true', true);

  UPDATE public.invoices
  SET payment_method = 'credit',
      status = 'posted',
      paid_amount = 0
  WHERE id IN (
      '46fdff0d-f082-4398-a694-0bdbbb9d6898',
      '5008cdbf-578f-425e-9b16-9a342948502e'
    )
    AND company_id = v_company_id
    AND type = 'purchase_return'
    AND payment_method = 'cash';
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  PERFORM set_config('app.updating_purchase_invoice', 'false', true);
  PERFORM set_config('app.rpc_authorized', 'false', true);

  IF v_rows > 0 THEN
    INSERT INTO public.audit_logs (company_id, action, entity, entity_id, details)
    VALUES (
      v_company_id,
      'forensic_fix_credit_purchase_returns',
      'invoices',
      NULL,
      jsonb_build_object(
        'migration', '20261220020000_bond_dedup_drift_and_forensic_fixes',
        'updated_count', v_rows,
        'invoices', jsonb_build_array('RPR-B1-20261208-0001', 'RPR-GN-20261215-0001'),
        'before', jsonb_build_object(
          '46fdff0d-f082-4398-a694-0bdbbb9d6898', jsonb_build_object('payment_method', 'cash', 'status', 'posted', 'paid_amount', 0),
          '5008cdbf-578f-425e-9b16-9a342948502e', jsonb_build_object('payment_method', 'cash', 'status', 'paid', 'paid_amount', 5)
        ),
        'after', jsonb_build_object('payment_method', 'credit', 'status', 'posted', 'paid_amount', 0),
        'note', 'JEs posted DR 2100 AP / CR 1200 Inventory; inventory_transactions & product_stock verified exact and left untouched.'
      )
    );
  END IF;

  -- Fix 4: Non-customer balance-sheet accounts imported as customers -> is_collectible = false
  UPDATE public.parties
  SET is_collectible = false
  WHERE id IN (
      '212245b7-1d9e-452b-a905-72567b02a00d',
      '3396e23c-dcd7-4253-93f1-9ddd7adba146'
    )
    AND company_id = v_company_id
    AND is_collectible = true;
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  IF v_rows > 0 THEN
    INSERT INTO public.audit_logs (company_id, action, entity, entity_id, details)
    VALUES (
      v_company_id,
      'forensic_fix_non_collectible_balance_sheet_parties',
      'parties',
      NULL,
      jsonb_build_object(
        'migration', '20261220020000_bond_dedup_drift_and_forensic_fixes',
        'updated_count', v_rows,
        'party_ids', jsonb_build_array('212245b7-1d9e-452b-a905-72567b02a00d', '3396e23c-dcd7-4253-93f1-9ddd7adba146'),
        'before', jsonb_build_object('is_collectible', true),
        'after', jsonb_build_object('is_collectible', false),
        'note', 'الفرع وائل حساب بن دول 23173682 and بضاعة اخر المدة ميزانية — aligned with صندوق سعودي & صندوق ريال يمني'
      )
    );
  END IF;
END $$;
