-- ============================================================================
-- Migration: 20261220010000_unified_party_running_balances_upgrade.sql
-- Purpose:   Critical Accounting Upgrade — Unified Running Balances for
--            Customers & Suppliers (100% Non-Destructive, Zero SQL Overloads)
-- Project:   ALNDARI ERP (dagfjncoullstrhbjssr)
-- ============================================================================

-- 1. Schema Upgrade: Party-Allocated Chargeable Expenses
ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS party_id uuid REFERENCES public.parties(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS is_chargeable_to_party boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS party_charge_direction text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_expenses_party_charge_consistency'
      AND conrelid = 'public.expenses'::regclass
  ) THEN
    ALTER TABLE public.expenses
      ADD CONSTRAINT chk_expenses_party_charge_consistency CHECK (
        (is_chargeable_to_party = false AND party_charge_direction IS NULL)
        OR
        (is_chargeable_to_party = true
          AND party_id IS NOT NULL
          AND party_charge_direction IN ('debit_party', 'credit_party'))
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_expenses_company_party_chargeable
  ON public.expenses (company_id, party_id, expense_date DESC)
  WHERE deleted_at IS NULL AND is_chargeable_to_party = true;

-- 2. Upgrade commit_expense_v2 (exact existing signature: uuid, uuid, jsonb)
CREATE OR REPLACE FUNCTION public.commit_expense_v2(
  p_company_id uuid,
  p_user_id uuid,
  p_data jsonb
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := COALESCE(auth.uid(), p_user_id);
  v_expense_id uuid;
  v_voucher_number text;
  v_idempotency_key text;
  v_category_id uuid;
  v_amount numeric;
  v_base_amount numeric;
  v_currency_code text;
  v_exchange_rate numeric;
  v_date date;
  v_description text;
  v_payment_method text;
  v_branch_id uuid;
  v_fiscal_year_id uuid;
  v_cash_account_id uuid;
  v_explicit_acc_raw text;
  v_expense_account_id uuid;
  v_party_control_account_id uuid;
  v_entry_id uuid;
  v_raw_cat text;
  v_raw_branch text;
  v_raw_amount text;
  v_raw_party text;
  v_party_id uuid;
  v_is_chargeable boolean := false;
  v_charge_dir text;
  v_party_type text;
  v_party_branch uuid;
  v_party_name text;
  v_line_desc text;
  v_target_status text;
  v_existing_id uuid;
  v_existing_voucher text;
  v_existing_amount numeric;
  v_existing_status text;
  v_existing_party uuid;
  v_existing_chargeable boolean;
  v_existing_dir text;
  v_existing_je_id uuid;
  v_max_voucher bigint;
BEGIN
  IF p_company_id IS NULL THEN
    RAISE EXCEPTION 'company_id_required: معرف المنشأة مطلوب';
  END IF;

  IF v_uid IS NULL OR (NOT public.is_super_admin() AND NOT EXISTS (
    SELECT 1 FROM public.user_company_roles ucr
    WHERE ucr.user_id = v_uid
      AND ucr.company_id = p_company_id
      AND ucr.role IN ('owner', 'admin', 'manager', 'accountant', 'cashier')
  )) THEN
    RAISE EXCEPTION 'access_denied: لا تملك صلاحية تسجيل مصروف' USING ERRCODE = '42501';
  END IF;

  v_raw_branch := TRIM(COALESCE(p_data->>'branch_id', ''));
  IF v_raw_branch <> '' AND v_raw_branch ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    v_branch_id := v_raw_branch::uuid;
  ELSE
    v_branch_id := NULL;
  END IF;
  v_branch_id := public.fn_resolve_authorized_branch(p_company_id, v_branch_id);

  -- Parse optional party allocation fields
  v_raw_party := TRIM(COALESCE(p_data->>'party_id', ''));
  IF v_raw_party <> '' AND v_raw_party ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    v_party_id := v_raw_party::uuid;
  ELSE
    v_party_id := NULL;
  END IF;

  v_is_chargeable := COALESCE((p_data->>'is_chargeable_to_party')::boolean, false);
  v_charge_dir := NULLIF(LOWER(TRIM(COALESCE(p_data->>'party_charge_direction', ''))), '');

  IF NOT v_is_chargeable THEN
    v_charge_dir := NULL;
  ELSE
    IF v_party_id IS NULL THEN
      RAISE EXCEPTION 'party_required: يجب تحديد العميل أو المورد عند تحميل المصروف على حساب طرف'
        USING ERRCODE = '23514';
    END IF;
    v_charge_dir := COALESCE(v_charge_dir, 'debit_party');
    IF v_charge_dir NOT IN ('debit_party', 'credit_party') THEN
      RAISE EXCEPTION 'invalid_party_charge_direction: اتجاه قيد المصروف على الطرف غير صالح (%)' , v_charge_dir
        USING ERRCODE = '23514';
    END IF;

    SELECT p.type::text, p.branch_id, p.name
      INTO v_party_type, v_party_branch, v_party_name
      FROM public.parties p
     WHERE p.id = v_party_id
       AND p.company_id = p_company_id
       AND p.deleted_at IS NULL
     LIMIT 1;

    IF v_party_type IS NULL THEN
      RAISE EXCEPTION 'party_not_found: العميل أو المورد المحدد غير موجود أو لا ينتمي لهذه المنشأة'
        USING ERRCODE = '23503';
    END IF;

    PERFORM public.fn_assert_branch_access(p_company_id, v_party_branch);

    IF v_branch_id IS NULL AND v_party_branch IS NOT NULL THEN
      v_branch_id := v_party_branch;
    END IF;

    IF v_party_type = 'customer'
       AND v_branch_id IS NOT NULL
       AND v_party_branch IS NOT NULL
       AND v_party_branch <> v_branch_id THEN
      RAISE EXCEPTION 'branch_mismatch: لا يمكن تحميل مصروف بفرع مختلف عن فرع العميل (%)', v_party_name
        USING ERRCODE = '23514';
    END IF;
  END IF;

  -- If party_id is passed as informational only (non-chargeable), verify company scoping
  IF NOT v_is_chargeable AND v_party_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.parties p
      WHERE p.id = v_party_id AND p.company_id = p_company_id AND p.deleted_at IS NULL
    ) THEN
      v_party_id := NULL;
    END IF;
  END IF;

  v_raw_amount := REPLACE(REPLACE(COALESCE(p_data->>'amount', '0'), ',', '.'), ' ', '');
  v_amount := COALESCE(v_raw_amount::numeric, 0);
  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'invalid_amount: مبلغ المصروف يجب أن يكون أكبر من الصفر';
  END IF;

  v_currency_code := UPPER(TRIM(COALESCE(NULLIF(p_data->>'currency_code', ''), NULLIF(p_data->>'currency', ''), 'SAR')));
  v_exchange_rate := COALESCE(NULLIF(p_data->>'exchange_rate', '')::numeric, 1);
  IF v_currency_code = 'SAR' THEN
    v_exchange_rate := 1;
  ELSIF v_currency_code = 'YER' THEN
    IF v_exchange_rate <= 0 OR v_exchange_rate = 1 THEN
      RAISE EXCEPTION 'invalid_currency_rate: سعر صرف الريال اليمني غير صالح (%)' , v_exchange_rate USING ERRCODE = '23514';
    END IF;
    IF v_exchange_rate > 1 THEN
      v_exchange_rate := ROUND(1.0 / v_exchange_rate, 6);
    END IF;
  ELSIF v_exchange_rate <= 0 THEN
    v_exchange_rate := 1;
  END IF;

  BEGIN
    v_date := COALESCE(NULLIF(p_data->>'expense_date', '')::date, NULLIF(p_data->>'date', '')::date, CURRENT_DATE);
  EXCEPTION WHEN OTHERS THEN
    v_date := CURRENT_DATE;
  END;

  v_description := COALESCE(NULLIF(TRIM(p_data->>'description'), ''), 'مصروف نثري');
  v_payment_method := LOWER(COALESCE(NULLIF(TRIM(p_data->>'payment_method'), ''), 'cash'));
  IF v_is_chargeable AND v_charge_dir = 'credit_party' THEN
    v_payment_method := 'credit';
  END IF;

  v_target_status := LOWER(COALESCE(NULLIF(TRIM(p_data->>'status'), ''), 'posted'));
  IF v_target_status NOT IN ('draft', 'posted') THEN
    v_target_status := 'posted';
  END IF;

  IF v_currency_code = 'SAR' AND v_amount >= 500.0 THEN
    IF (v_description ~* '(عشاء|غداء|غدا|قات|ماء|ثلج|حلاقة|رصيد|تكس|مدرسة|دفاتر|طماط|بصل|كريم|سيجارة|نثري)')
       AND NOT COALESCE((p_data->>'confirm_large_sar')::boolean, false) THEN
      RAISE EXCEPTION 'suspected_currency_mistake: المبلغ المدخل (% ر.س) يبدو كأنه بالريال اليمني لمصاريف نثرية. يرجى اختيار الريال اليمني (YER) أو تأكيد المبلغ بالريال السعودي.', v_amount;
    END IF;
  END IF;

  v_base_amount := ROUND(public.fn_to_base_amount(v_currency_code, v_amount, v_exchange_rate), 2);
  v_raw_cat := TRIM(COALESCE(p_data->>'category_id', ''));
  v_category_id := CASE
    WHEN v_raw_cat ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN v_raw_cat::uuid
    ELSE NULL
  END;
  IF v_category_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.expense_categories
    WHERE id = v_category_id AND company_id = p_company_id AND deleted_at IS NULL
  ) THEN
    v_category_id := NULL;
  END IF;
  IF v_category_id IS NULL THEN
    SELECT id INTO v_category_id
    FROM public.expense_categories
    WHERE company_id = p_company_id AND deleted_at IS NULL
    ORDER BY is_system DESC, created_at ASC
    LIMIT 1;
    IF v_category_id IS NULL THEN
      INSERT INTO public.expense_categories (company_id, name, is_system)
      VALUES (p_company_id, 'مصروفات عامة', true)
      RETURNING id INTO v_category_id;
    END IF;
  END IF;

  v_idempotency_key := NULLIF(TRIM(COALESCE(p_data->>'idempotency_key', '')), '');
  IF v_idempotency_key IS NOT NULL THEN
    SELECT id, voucher_number, amount, status, party_id, is_chargeable_to_party, party_charge_direction
      INTO v_existing_id, v_existing_voucher, v_existing_amount, v_existing_status,
           v_existing_party, v_existing_chargeable, v_existing_dir
      FROM public.expenses
     WHERE company_id = p_company_id
       AND idempotency_key = v_idempotency_key
       AND deleted_at IS NULL
     LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      SELECT id INTO v_existing_je_id
      FROM public.journal_entries
      WHERE reference_id = v_existing_id AND reference_type = 'expense' AND deleted_at IS NULL
      LIMIT 1;
      RETURN jsonb_build_object(
        'id', v_existing_id,
        'voucher_number', v_existing_voucher,
        'amount', v_existing_amount,
        'base_amount', v_base_amount,
        'journal_entry_id', v_existing_je_id,
        'status', v_existing_status,
        'party_id', v_existing_party,
        'is_chargeable_to_party', v_existing_chargeable,
        'party_charge_direction', v_existing_dir,
        'is_duplicate', true
      );
    END IF;
  END IF;

  SELECT id, voucher_number, amount, status, party_id, is_chargeable_to_party, party_charge_direction
    INTO v_existing_id, v_existing_voucher, v_existing_amount, v_existing_status,
         v_existing_party, v_existing_chargeable, v_existing_dir
    FROM public.expenses
   WHERE company_id = p_company_id
     AND category_id = v_category_id
     AND amount = v_amount
     AND currency_code = v_currency_code
     AND expense_date = v_date
     AND description = v_description
     AND party_id IS NOT DISTINCT FROM v_party_id
     AND is_chargeable_to_party = v_is_chargeable
     AND party_charge_direction IS NOT DISTINCT FROM v_charge_dir
     AND created_at >= NOW() - INTERVAL '15 seconds'
     AND deleted_at IS NULL
   ORDER BY created_at DESC
   LIMIT 1;
  IF v_existing_id IS NOT NULL THEN
    SELECT id INTO v_existing_je_id
    FROM public.journal_entries
    WHERE reference_id = v_existing_id AND reference_type = 'expense' AND deleted_at IS NULL
    LIMIT 1;
    RETURN jsonb_build_object(
      'id', v_existing_id,
      'voucher_number', v_existing_voucher,
      'amount', v_existing_amount,
      'base_amount', v_base_amount,
      'journal_entry_id', v_existing_je_id,
      'status', v_existing_status,
      'party_id', v_existing_party,
      'is_chargeable_to_party', v_existing_chargeable,
      'party_charge_direction', v_existing_dir,
      'is_duplicate', true
    );
  END IF;

  SELECT id INTO v_fiscal_year_id
  FROM public.fiscal_years
  WHERE company_id = p_company_id
    AND COALESCE(is_closed, false) = false
    AND v_date BETWEEN start_date AND end_date
  LIMIT 1;
  IF v_fiscal_year_id IS NULL THEN
    RAISE EXCEPTION 'fiscal_year_closed: تاريخ المصروف (%) يقع خارج سنة مالية مفتوحة', v_date;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('expense_voucher_' || p_company_id::text));
  v_voucher_number := TRIM(COALESCE(p_data->>'voucher_number', ''));
  IF v_voucher_number = '' OR EXISTS (
    SELECT 1 FROM public.expenses
    WHERE company_id = p_company_id AND voucher_number = v_voucher_number AND deleted_at IS NULL
  ) THEN
    SELECT COALESCE(MAX(NULLIF(regexp_replace(voucher_number, '\D', '', 'g'), '')::bigint), 0) + 1
      INTO v_max_voucher
      FROM public.expenses
     WHERE company_id = p_company_id;
    v_voucher_number := v_max_voucher::text;
  END IF;

  -- Resolve expense account (needed for internal & credit_party)
  IF NOT (v_is_chargeable AND v_charge_dir = 'debit_party') THEN
    SELECT a.id INTO v_expense_account_id
    FROM public.expense_categories ec
    JOIN public.accounts a ON a.id = ec.account_id
    WHERE ec.id = v_category_id
      AND a.company_id = p_company_id
      AND a.allow_posting = true
      AND a.is_active = true
      AND a.deleted_at IS NULL;
    IF v_expense_account_id IS NULL THEN
      SELECT id INTO v_expense_account_id
      FROM public.accounts
      WHERE company_id = p_company_id
        AND (type = 'expense' OR code LIKE '5%')
        AND code NOT IN ('5100')
        AND allow_posting = true
        AND is_active = true
        AND deleted_at IS NULL
      ORDER BY CASE WHEN code = '5600' THEN 0 WHEN code = '5300' THEN 1 WHEN code = '5200' THEN 2 ELSE 3 END, code
      LIMIT 1;
    END IF;
  END IF;

  -- Resolve party AR/AP control account (needed when chargeable)
  IF v_is_chargeable THEN
    IF v_party_type = 'supplier' THEN
      v_party_control_account_id := public.fn_get_account_id(p_company_id, '2100');
    ELSE
      v_party_control_account_id := public.fn_get_account_id(p_company_id, '1100');
    END IF;
    IF v_party_control_account_id IS NULL THEN
      RAISE EXCEPTION 'auto_post_failed: تعذر العثور على حساب الذمم (1100/2100) للترحيل';
    END IF;
  END IF;

  -- Resolve treasury account (needed for internal & debit_party; optional/unused for credit_party)
  IF NOT (v_is_chargeable AND v_charge_dir = 'credit_party') THEN
    v_explicit_acc_raw := TRIM(COALESCE(p_data->>'payment_account_id', p_data->>'cash_account_id', p_data->>'account_id', ''));
    IF v_explicit_acc_raw ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      PERFORM public.fn_assert_active_currency_treasury_account(v_explicit_acc_raw::uuid, p_company_id, v_currency_code, 'payment_account_id');
      v_cash_account_id := v_explicit_acc_raw::uuid;
    END IF;

    IF v_cash_account_id IS NULL AND v_payment_method IN ('bank', 'bank_transfer', 'transfer', 'card', 'network', 'pos') THEN
      SELECT id INTO v_cash_account_id
      FROM public.accounts
      WHERE company_id = p_company_id
        AND (code LIKE '102%' OR code LIKE '103%' OR code LIKE '112%' OR (type = 'asset' AND (name_ar LIKE '%بنك%' OR name_ar LIKE '%مصرف%' OR name_ar LIKE '%صراف%')))
        AND allow_posting = true
        AND is_active = true
        AND deleted_at IS NULL
      ORDER BY CASE WHEN UPPER(TRIM(COALESCE(currency_code, ''))) = v_currency_code THEN 0 ELSE 1 END, code
      LIMIT 1;
    END IF;

    IF v_cash_account_id IS NULL THEN
      v_cash_account_id := public.fn_get_default_cash_account(p_company_id, v_currency_code, v_branch_id);
    END IF;
  END IF;

  IF NOT v_is_chargeable AND (v_expense_account_id IS NULL OR v_cash_account_id IS NULL) THEN
    RAISE EXCEPTION 'auto_post_failed: تعذر العثور على حساب المصروف أو حساب الخزينة/البنك القابل للترحيل';
  ELSIF v_is_chargeable AND v_charge_dir = 'debit_party' AND (v_party_control_account_id IS NULL OR v_cash_account_id IS NULL) THEN
    RAISE EXCEPTION 'auto_post_failed: تعذر العثور على حساب الذمم أو حساب الخزينة/البنك القابل للترحيل';
  ELSIF v_is_chargeable AND v_charge_dir = 'credit_party' AND (v_expense_account_id IS NULL OR v_party_control_account_id IS NULL) THEN
    RAISE EXCEPTION 'auto_post_failed: تعذر العثور على حساب المصروف أو حساب الذمم القابل للترحيل';
  END IF;

  INSERT INTO public.expenses (
    company_id, category_id, voucher_number, description, amount, currency_code,
    exchange_rate, expense_date, status, payment_method, created_by, branch_id,
    idempotency_key, party_id, is_chargeable_to_party, party_charge_direction
  ) VALUES (
    p_company_id, v_category_id, v_voucher_number, v_description, v_amount, v_currency_code,
    v_exchange_rate, v_date, 'draft', v_payment_method, v_uid, v_branch_id,
    v_idempotency_key, v_party_id, v_is_chargeable, v_charge_dir
  ) RETURNING id INTO v_expense_id;

  IF v_target_status = 'posted' THEN
    PERFORM set_config('app.rpc_authorized', 'true', true);

    IF v_is_chargeable AND v_charge_dir = 'debit_party' THEN
      v_line_desc := 'مصروف محمّل على حساب ' || COALESCE(v_party_name, '') || ' - ' || v_description;
    ELSIF v_is_chargeable AND v_charge_dir = 'credit_party' THEN
      v_line_desc := 'مصروف مدفوع نيابة عن الشركة بواسطة ' || COALESCE(v_party_name, '') || ' - ' || v_description;
    ELSE
      v_line_desc := v_description;
    END IF;

    INSERT INTO public.journal_entries (
      company_id, entry_date, description, reference_type, reference_id,
      status, created_by, branch_id, fiscal_year_id
    ) VALUES (
      p_company_id, v_date, v_line_desc, 'expense', v_expense_id,
      'draft', v_uid, v_branch_id, v_fiscal_year_id
    ) RETURNING id INTO v_entry_id;

    IF v_is_chargeable AND v_charge_dir = 'debit_party' THEN
      -- DR AR(1100)/AP(2100) WITH party_id | CR Cash/Bank WITHOUT party_id
      INSERT INTO public.journal_entry_lines (
        journal_entry_id, account_id, party_id, debit_amount, credit_amount,
        description, currency_code, exchange_rate, foreign_amount, company_id, branch_id
      ) VALUES
        (v_entry_id, v_party_control_account_id, v_party_id, v_base_amount, 0,
         v_line_desc, v_currency_code, v_exchange_rate, v_amount, p_company_id, v_branch_id),
        (v_entry_id, v_cash_account_id, NULL, 0, v_base_amount,
         'صرف مصروف محمّل على طرف - ' || v_voucher_number, v_currency_code, v_exchange_rate, v_amount, p_company_id, v_branch_id);
    ELSIF v_is_chargeable AND v_charge_dir = 'credit_party' THEN
      -- DR Expense(5xxx) WITHOUT party_id | CR AP(2100)/AR(1100) WITH party_id
      INSERT INTO public.journal_entry_lines (
        journal_entry_id, account_id, party_id, debit_amount, credit_amount,
        description, currency_code, exchange_rate, foreign_amount, company_id, branch_id
      ) VALUES
        (v_entry_id, v_expense_account_id, NULL, v_base_amount, 0,
         v_line_desc, v_currency_code, v_exchange_rate, v_amount, p_company_id, v_branch_id),
        (v_entry_id, v_party_control_account_id, v_party_id, 0, v_base_amount,
         v_line_desc, v_currency_code, v_exchange_rate, v_amount, p_company_id, v_branch_id);
    ELSE
      -- Internal company expense: DR Expense WITHOUT party_id | CR Cash/Bank WITHOUT party_id
      INSERT INTO public.journal_entry_lines (
        journal_entry_id, account_id, party_id, debit_amount, credit_amount,
        description, currency_code, exchange_rate, foreign_amount, company_id, branch_id
      ) VALUES
        (v_entry_id, v_expense_account_id, NULL, v_base_amount, 0,
         v_description, v_currency_code, v_exchange_rate, v_amount, p_company_id, v_branch_id),
        (v_entry_id, v_cash_account_id, NULL, 0, v_base_amount,
         v_description, v_currency_code, v_exchange_rate, v_amount, p_company_id, v_branch_id);
    END IF;

    UPDATE public.journal_entries SET status = 'posted' WHERE id = v_entry_id;
    UPDATE public.expenses SET status = 'posted' WHERE id = v_expense_id;
  END IF;

  BEGIN
    PERFORM public.audit_write(
      'expense_committed', 'expenses', v_expense_id, p_company_id,
      jsonb_build_object(
        'amount', v_amount,
        'base_amount', v_base_amount,
        'voucher_number', v_voucher_number,
        'journal_entry_id', v_entry_id,
        'status', v_target_status,
        'party_id', v_party_id,
        'is_chargeable_to_party', v_is_chargeable,
        'party_charge_direction', v_charge_dir
      )
    );
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  RETURN jsonb_build_object(
    'id', v_expense_id,
    'voucher_number', v_voucher_number,
    'amount', v_amount,
    'base_amount', v_base_amount,
    'journal_entry_id', v_entry_id,
    'status', v_target_status,
    'party_id', v_party_id,
    'is_chargeable_to_party', v_is_chargeable,
    'party_charge_direction', v_charge_dir,
    'is_duplicate', false
  );
END;
$function$;

-- 3. Upgrade fn_auto_post_expense_journal() (exact 3-case matrix + closed FY guard)
CREATE OR REPLACE FUNCTION public.fn_auto_post_expense_journal()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_je_id uuid;
  v_exp_acc_id uuid;
  v_cash_acc_id uuid;
  v_party_acc_id uuid;
  v_party_type text;
  v_party_name text;
  v_is_chargeable boolean := false;
  v_charge_dir text;
  v_line_desc text;
  v_base_amount numeric;
  v_needs_repost boolean := false;
  v_already_posted boolean;
  v_fy_id uuid;
  v_base_currency text := 'SAR';
BEGIN
  IF current_setting('app.voiding_expense', true) = 'true' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'DELETE' THEN
    PERFORM public.fn_reverse_journal_entries(
      OLD.id,
      ARRAY['expense'],
      'expense_reversal',
      'قيد عكسي لحذف مصروف ' || COALESCE(OLD.voucher_number, OLD.description, '') || ' - ',
      COALESCE(OLD.updated_by, auth.uid()),
      OLD.company_id
    );
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF new.deleted_at IS NOT NULL OR new.status NOT IN ('posted', 'paid') THEN
      PERFORM public.fn_reverse_journal_entries(
        NEW.id,
        ARRAY['expense'],
        'expense_reversal',
        'قيد عكسي لإلغاء/حذف مصروف ' || COALESCE(NEW.voucher_number, NEW.description, '') || ' - ',
        COALESCE(NEW.updated_by, auth.uid()),
        NEW.company_id
      );
      RETURN NEW;
    END IF;

    v_needs_repost := (
      new.amount IS DISTINCT FROM old.amount OR
      new.category_id IS DISTINCT FROM old.category_id OR
      new.expense_date IS DISTINCT FROM old.expense_date OR
      new.currency_code IS DISTINCT FROM old.currency_code OR
      new.exchange_rate IS DISTINCT FROM old.exchange_rate OR
      new.payment_method IS DISTINCT FROM old.payment_method OR
      new.branch_id IS DISTINCT FROM old.branch_id OR
      new.party_id IS DISTINCT FROM old.party_id OR
      new.is_chargeable_to_party IS DISTINCT FROM old.is_chargeable_to_party OR
      new.party_charge_direction IS DISTINCT FROM old.party_charge_direction
    );

    IF v_needs_repost THEN
      PERFORM public.fn_reverse_journal_entries(
        NEW.id,
        ARRAY['expense'],
        'expense_reversal',
        'قيد عكسي لتعديل مصروف ' || COALESCE(NEW.voucher_number, NEW.description, '') || ' - ',
        COALESCE(NEW.updated_by, auth.uid()),
        NEW.company_id
      );
    END IF;
  END IF;

  IF new.status NOT IN ('posted', 'paid') OR new.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT exists(
    SELECT 1 FROM public.journal_entries je
    WHERE je.reference_id = new.id
      AND je.reference_type = 'expense'
      AND je.status = 'posted'
      AND je.deleted_at IS NULL
      AND je.reversed_by_je_id IS NULL
  ) INTO v_already_posted;
  IF v_already_posted THEN
    RETURN NEW;
  END IF;

  SELECT UPPER(COALESCE(NULLIF(TRIM(c.base_currency), ''), 'SAR'))
    INTO v_base_currency
    FROM public.companies c
   WHERE c.id = new.company_id
   LIMIT 1;
  v_base_currency := COALESCE(v_base_currency, 'SAR');

  v_base_amount := public.fn_to_base_amount(new.currency_code, new.amount, new.exchange_rate);
  IF COALESCE(v_base_amount, 0) <= 0 THEN
    RETURN NEW;
  END IF;

  SELECT id INTO v_fy_id
  FROM public.fiscal_years
  WHERE company_id = new.company_id
    AND COALESCE(is_closed, false) = false
    AND new.expense_date BETWEEN start_date AND end_date
  ORDER BY start_date DESC
  LIMIT 1;

  IF v_fy_id IS NULL THEN
    RAISE EXCEPTION 'fiscal_year_closed: تاريخ المصروف (%) يقع خارج سنة مالية مفتوحة', new.expense_date;
  END IF;

  v_is_chargeable := COALESCE(new.is_chargeable_to_party, false) AND new.party_id IS NOT NULL;
  v_charge_dir := COALESCE(NULLIF(LOWER(TRIM(COALESCE(new.party_charge_direction, ''))), ''), 'debit_party');

  IF v_is_chargeable THEN
    SELECT p.type::text, p.name INTO v_party_type, v_party_name
    FROM public.parties p
    WHERE p.id = new.party_id AND p.company_id = new.company_id AND p.deleted_at IS NULL
    LIMIT 1;
    IF v_party_type IS NULL THEN
      RETURN NEW;
    END IF;
    v_party_acc_id := CASE
      WHEN v_party_type = 'supplier' THEN public.fn_get_account_id(new.company_id, '2100')
      ELSE public.fn_get_account_id(new.company_id, '1100')
    END;
    IF v_party_acc_id IS NULL THEN
      RETURN NEW;
    END IF;
  END IF;

  IF NOT (v_is_chargeable AND v_charge_dir = 'debit_party') THEN
    SELECT ec.account_id INTO v_exp_acc_id
    FROM public.expense_categories ec
    WHERE ec.id = new.category_id AND ec.deleted_at IS NULL;

    IF v_exp_acc_id IS NULL THEN
      SELECT id INTO v_exp_acc_id
      FROM public.accounts
      WHERE company_id = new.company_id
        AND type = 'expense'
        AND code NOT LIKE '51%'
        AND code NOT LIKE 'MZ-5%'
        AND code NOT LIKE '312%'
        AND code NOT LIKE 'MZ-312%'
        AND allow_posting = true
        AND is_active = true
        AND deleted_at IS NULL
      ORDER BY code ASC
      LIMIT 1;
    END IF;
    IF v_exp_acc_id IS NULL THEN
      RETURN NEW;
    END IF;
  END IF;

  IF NOT (v_is_chargeable AND v_charge_dir = 'credit_party') THEN
    IF new.payment_method IN ('network', 'card', 'bank', 'bank_transfer', 'pos') THEN
      v_cash_acc_id := COALESCE(
        public.fn_get_account_id(new.company_id, '1020'),
        public.fn_get_account_id(new.company_id, '1120'),
        public.fn_get_default_cash_account(new.company_id, new.currency_code, new.branch_id)
      );
    ELSE
      v_cash_acc_id := public.fn_get_default_cash_account(new.company_id, new.currency_code, new.branch_id);
    END IF;

    IF v_cash_acc_id IS NULL THEN
      SELECT id INTO v_cash_acc_id
      FROM public.accounts
      WHERE company_id = new.company_id
        AND (code LIKE '101%' OR code LIKE '103%')
        AND allow_posting = true
        AND is_active = true
        AND deleted_at IS NULL
      ORDER BY CASE WHEN UPPER(TRIM(COALESCE(currency_code, ''))) = UPPER(TRIM(COALESCE(new.currency_code, ''))) THEN 0 ELSE 1 END, code ASC
      LIMIT 1;
    END IF;
    IF v_cash_acc_id IS NULL THEN
      RETURN NEW;
    END IF;
  END IF;

  IF v_is_chargeable AND v_charge_dir = 'debit_party' THEN
    v_line_desc := 'مصروف محمّل على حساب ' || COALESCE(v_party_name, '') || ' - ' || COALESCE(new.description, '');
  ELSIF v_is_chargeable AND v_charge_dir = 'credit_party' THEN
    v_line_desc := 'مصروف مدفوع نيابة عن الشركة بواسطة ' || COALESCE(v_party_name, '') || ' - ' || COALESCE(new.description, '');
  ELSE
    v_line_desc := 'ترحيل تلقائي - مصروف ' || COALESCE(new.voucher_number, new.description, '');
  END IF;

  PERFORM set_config('app.rpc_authorized', 'true', true);

  INSERT INTO public.journal_entries (
    company_id, branch_id, fiscal_year_id, entry_date, reference_type, reference_id,
    description, status, created_by
  ) VALUES (
    new.company_id, new.branch_id, v_fy_id, new.expense_date, 'expense', new.id,
    v_line_desc, 'draft', COALESCE(new.updated_by, new.created_by, auth.uid())
  ) RETURNING id INTO v_je_id;

  IF v_is_chargeable AND v_charge_dir = 'debit_party' THEN
    INSERT INTO public.journal_entry_lines (
      journal_entry_id, account_id, party_id, company_id, branch_id, debit_amount, credit_amount,
      foreign_amount, currency_code, exchange_rate, description
    ) VALUES
      (v_je_id, v_party_acc_id, new.party_id, new.company_id, new.branch_id, v_base_amount, 0,
       new.amount, COALESCE(new.currency_code, v_base_currency), COALESCE(new.exchange_rate, 1),
       v_line_desc),
      (v_je_id, v_cash_acc_id, NULL, new.company_id, new.branch_id, 0, v_base_amount,
       new.amount, COALESCE(new.currency_code, v_base_currency), COALESCE(new.exchange_rate, 1),
       'صرف مصروف محمّل على طرف - ' || COALESCE(new.voucher_number, ''));
  ELSIF v_is_chargeable AND v_charge_dir = 'credit_party' THEN
    INSERT INTO public.journal_entry_lines (
      journal_entry_id, account_id, party_id, company_id, branch_id, debit_amount, credit_amount,
      foreign_amount, currency_code, exchange_rate, description
    ) VALUES
      (v_je_id, v_exp_acc_id, NULL, new.company_id, new.branch_id, v_base_amount, 0,
       new.amount, COALESCE(new.currency_code, v_base_currency), COALESCE(new.exchange_rate, 1),
       v_line_desc),
      (v_je_id, v_party_acc_id, new.party_id, new.company_id, new.branch_id, 0, v_base_amount,
       new.amount, COALESCE(new.currency_code, v_base_currency), COALESCE(new.exchange_rate, 1),
       v_line_desc);
  ELSE
    INSERT INTO public.journal_entry_lines (
      journal_entry_id, account_id, party_id, company_id, branch_id, debit_amount, credit_amount,
      foreign_amount, currency_code, exchange_rate, description
    ) VALUES
      (v_je_id, v_exp_acc_id, NULL, new.company_id, new.branch_id, v_base_amount, 0,
       new.amount, COALESCE(new.currency_code, v_base_currency), COALESCE(new.exchange_rate, 1),
       COALESCE(new.description, 'مصروف')),
      (v_je_id, v_cash_acc_id, NULL, new.company_id, new.branch_id, 0, v_base_amount,
       new.amount, COALESCE(new.currency_code, v_base_currency), COALESCE(new.exchange_rate, 1),
       'صرف مصروف - ' || COALESCE(new.voucher_number, ''));
  END IF;

  UPDATE public.journal_entries SET status = 'posted' WHERE id = v_je_id;
  RETURN NEW;
END;
$function$;

-- 4. Update get_unified_expenses (exact same signature & return columns)
CREATE OR REPLACE FUNCTION public.get_unified_expenses(
  p_company_id uuid,
  p_branch_id uuid DEFAULT NULL::uuid,
  p_date_from date DEFAULT NULL::date,
  p_date_to date DEFAULT NULL::date
)
 RETURNS TABLE(
   id text, category_id uuid, category_name text, category_group text,
   voucher_number text, description text, amount numeric, currency_code text,
   exchange_rate numeric, expense_date text, status text, payment_method text,
   created_at timestamp with time zone, branch_id uuid, is_journal_sourced boolean
 )
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  PERFORM public.fn_assert_company_access(p_company_id);
  p_branch_id := public.fn_resolve_authorized_branch(p_company_id, p_branch_id);

  RETURN QUERY
  WITH all_records AS (
    SELECT
      e.id::text AS id,
      e.category_id,
      COALESCE(ec.name, 'غير مصنف') AS category_name,
      COALESCE(ec.category_group, 'operating') AS category_group,
      e.voucher_number,
      CASE
        WHEN e.is_chargeable_to_party = true AND pt.name IS NOT NULL AND e.party_charge_direction = 'credit_party'
          THEN COALESCE(e.description, '') || ' [مدفوع عبر: ' || pt.name || ']'
        WHEN e.is_chargeable_to_party = true AND pt.name IS NOT NULL
          THEN COALESCE(e.description, '') || ' [محمّل على: ' || pt.name || ']'
        ELSE e.description
      END AS description,
      e.amount,
      UPPER(TRIM(COALESCE(e.currency_code, 'SAR'))) AS currency_code,
      COALESCE(e.exchange_rate, 1)::numeric AS exchange_rate,
      e.expense_date::text AS expense_date,
      e.status,
      COALESCE(e.payment_method, 'cash') AS payment_method,
      e.created_at,
      e.branch_id,
      false AS is_journal_sourced
    FROM public.expenses e
    LEFT JOIN public.expense_categories ec ON ec.id = e.category_id
    LEFT JOIN public.parties pt ON pt.id = e.party_id
    WHERE e.company_id = p_company_id
      AND e.deleted_at IS NULL
      AND e.status IN ('posted', 'paid')
      AND (p_branch_id IS NULL OR e.branch_id = p_branch_id)
      AND (p_date_from IS NULL OR e.expense_date >= p_date_from)
      AND (p_date_to IS NULL OR e.expense_date <= p_date_to)

    UNION ALL

    SELECT
      'jel_' || jel.id::text AS id,
      COALESCE(ec.id, rent_credit.account_id, a.id) AS category_id,
      COALESCE(ec.name, rent_credit.account_name, a.name_ar, 'مصروف تشغيلي') AS category_name,
      COALESCE(
        ec.category_group,
        CASE
          WHEN a.type = 'equity' THEN 'owner_draw'
          WHEN a.code IN ('3211020003', '3211020011', '3211020021', '3211020022', 'MZ-1211209', 'MZ-121556') THEN 'rent'
          WHEN a.code IN ('MZ-31006', '3211010008') THEN 'payroll'
          WHEN a.code IN ('MZ-31009', 'MZ-1210819', 'MZ-1211246') THEN 'freight'
          ELSE 'operating'
        END
      ) AS category_group,
      COALESCE(p.payment_number, 'JV-' || je.entry_number::text, '---') AS voucher_number,
      COALESCE(NULLIF(TRIM(jel.description), ''), NULLIF(TRIM(p.notes), ''), NULLIF(TRIM(je.description), ''), a.name_ar, 'مصروف تشغيلي') AS description,
      CASE
        WHEN UPPER(TRIM(COALESCE(jel.currency_code, 'SAR'))) <> 'SAR'
             AND COALESCE(jel.foreign_amount, 0) > 0
             AND COALESCE(jel.exchange_rate, 0) > 0
        THEN ROUND(jel.foreign_amount::numeric, 2)
        ELSE ROUND((jel.debit_amount - jel.credit_amount)::numeric, 4)
      END AS amount,
      CASE
        WHEN UPPER(TRIM(COALESCE(jel.currency_code, 'SAR'))) <> 'SAR'
             AND COALESCE(jel.foreign_amount, 0) > 0
             AND COALESCE(jel.exchange_rate, 0) > 0
        THEN UPPER(TRIM(jel.currency_code))
        ELSE 'SAR'
      END AS currency_code,
      CASE
        WHEN UPPER(TRIM(COALESCE(jel.currency_code, 'SAR'))) <> 'SAR'
             AND COALESCE(jel.foreign_amount, 0) > 0
             AND COALESCE(jel.exchange_rate, 0) > 0
        THEN jel.exchange_rate::numeric
        ELSE 1::numeric
      END AS exchange_rate,
      je.entry_date::text AS expense_date,
      'posted' AS status,
      COALESCE(p.payment_method, 'cash') AS payment_method,
      jel.created_at,
      COALESCE(jel.branch_id, je.branch_id) AS branch_id,
      true AS is_journal_sourced
    FROM public.journal_entry_lines jel
    JOIN public.journal_entries je ON jel.journal_entry_id = je.id
    JOIN public.accounts a ON jel.account_id = a.id
    LEFT JOIN public.payments p
      ON je.reference_id = p.id
     AND COALESCE(je.reference_type, '') IN ('voucher', 'payment')
     AND p.deleted_at IS NULL
    LEFT JOIN LATERAL (
      SELECT cr.account_id, ca.name_ar AS account_name
      FROM public.journal_entry_lines cr
      JOIN public.accounts ca ON ca.id = cr.account_id
      WHERE cr.journal_entry_id = je.id
        AND cr.id <> jel.id
        AND cr.deleted_at IS NULL
        AND COALESCE(cr.credit_amount, 0) > 0
        AND COALESCE(je.reference_type, '') = 'recurring_rent'
      ORDER BY cr.credit_amount DESC
      LIMIT 1
    ) rent_credit ON true
    LEFT JOIN LATERAL (
      SELECT ec_inner.id, ec_inner.name, ec_inner.category_group
      FROM public.expense_categories ec_inner
      WHERE ec_inner.account_id = COALESCE(rent_credit.account_id, a.id)
        AND ec_inner.company_id = je.company_id
        AND ec_inner.deleted_at IS NULL
      ORDER BY ec_inner.is_archived ASC, ec_inner.is_system DESC, ec_inner.created_at ASC
      LIMIT 1
    ) ec ON true
    WHERE je.company_id = p_company_id
      AND je.status = 'posted'
      AND je.deleted_at IS NULL
      AND jel.deleted_at IS NULL
      AND COALESCE(je.reference_type, '') NOT IN ('expense', 'expense_void', 'expense_reversal', 'expense_reclassification', 'opening', 'closing', 'year_end_closing', 'fiscal_year_closing', 'fx_adjustment', 'recurring_rent_reversal')
      AND NOT EXISTS (
        SELECT 1 FROM public.journal_entries rev
        WHERE rev.reference_type = 'recurring_rent_reversal'
          AND rev.reference_id = je.id
          AND rev.status = 'posted'
          AND rev.deleted_at IS NULL
      )
      AND (a.type = 'expense' OR a.code = 'MZ-1211209')
      AND a.code NOT IN ('5100', 'MZ-5101', 'MZ-5102', 'MZ-5103', 'MZ-5105', 'MZ-5106', 'MZ-5107', 'MZ-5205')
      AND a.code NOT LIKE '51%'
      AND a.code NOT LIKE 'MZ-5%'
      AND a.code NOT LIKE '312%'
      AND a.code NOT LIKE 'MZ-312%'
      AND (jel.debit_amount - jel.credit_amount) > 0
      AND (p_branch_id IS NULL OR COALESCE(jel.branch_id, je.branch_id) = p_branch_id)
      AND (p_date_from IS NULL OR je.entry_date >= p_date_from)
      AND (p_date_to IS NULL OR je.entry_date <= p_date_to)

    UNION ALL

    SELECT
      'pay_' || p.id::text AS id,
      COALESCE(ec.id, a.id) AS category_id,
      COALESCE(ec.name, a.name_ar, 'سند صرف') AS category_name,
      COALESCE(ec.category_group, 'operating') AS category_group,
      p.payment_number AS voucher_number,
      COALESCE(NULLIF(TRIM(p.notes), ''), a.name_ar, 'سند صرف') AS description,
      p.amount::numeric AS amount,
      UPPER(TRIM(COALESCE(p.currency_code, 'SAR'))) AS currency_code,
      COALESCE(p.exchange_rate, 1)::numeric AS exchange_rate,
      p.payment_date::text AS expense_date,
      'paid' AS status,
      COALESCE(p.payment_method, 'cash') AS payment_method,
      p.created_at,
      p.branch_id,
      true AS is_journal_sourced
    FROM public.payments p
    JOIN public.accounts a ON p.counterparty_account_id = a.id
    LEFT JOIN LATERAL (
      SELECT ec_inner.id, ec_inner.name, ec_inner.category_group
      FROM public.expense_categories ec_inner
      WHERE ec_inner.account_id = a.id
        AND ec_inner.company_id = p.company_id
        AND ec_inner.deleted_at IS NULL
      ORDER BY ec_inner.is_archived ASC, ec_inner.is_system DESC, ec_inner.created_at ASC
      LIMIT 1
    ) ec ON true
    WHERE p.company_id = p_company_id
      AND p.type = 'disbursement'
      AND p.status = 'posted'
      AND p.deleted_at IS NULL
      AND (a.type = 'expense' OR a.code = 'MZ-1211209')
      AND a.code NOT IN ('5100', 'MZ-5101', 'MZ-5102', 'MZ-5103', 'MZ-5105', 'MZ-5106', 'MZ-5107', 'MZ-5205')
      AND a.code NOT LIKE '51%'
      AND a.code NOT LIKE 'MZ-5%'
      AND a.code NOT LIKE '312%'
      AND a.code NOT LIKE 'MZ-312%'
      AND NOT EXISTS (
        SELECT 1 FROM public.journal_entries je
        WHERE je.reference_id = p.id AND je.status = 'posted' AND je.deleted_at IS NULL
      )
      AND (p_branch_id IS NULL OR p.branch_id = p_branch_id)
      AND (p_date_from IS NULL OR p.payment_date >= p_date_from)
      AND (p_date_to IS NULL OR p.payment_date <= p_date_to)
  )
  SELECT * FROM all_records
  ORDER BY all_records.expense_date DESC, all_records.created_at DESC;
END;
$function$;

-- 5. Allow explicit partially-paid cash sales for a named party (Req 2.A.3)
--    Ordinary cash sales (paid_amount = 0 or full or anonymous) remain 100% paid.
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
    -- Preserve explicit partially-paid cash invoice when linked to a party
    IF NEW.type IN ('sale', 'purchase')
       AND NEW.status = 'partially_paid'
       AND NEW.party_id IS NOT NULL
       AND COALESCE(NEW.paid_amount, 0) > 0
       AND NEW.paid_amount < (NEW.total_amount - 0.005) THEN
      RETURN NEW;
    END IF;
    NEW.paid_amount := NEW.total_amount;
    NEW.status := 'paid';
  END IF;
  RETURN NEW;
END;
$function$;

-- 6. Upgrade commit_sales_invoice_v2 (exact signature) for partial cash sales
CREATE OR REPLACE FUNCTION public.commit_sales_invoice_v2(
  p_party_id uuid,
  p_invoice_date date,
  p_due_date date,
  p_items jsonb,
  p_payment_type text DEFAULT 'cash'::text,
  p_notes text DEFAULT NULL::text,
  p_currency_code text DEFAULT 'SAR'::text,
  p_exchange_rate numeric DEFAULT 1,
  p_idempotency_key text DEFAULT NULL::text,
  p_branch_id uuid DEFAULT NULL::uuid,
  p_payment_account_id uuid DEFAULT NULL::uuid,
  p_paid_amount numeric DEFAULT 0
)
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
    company_id, invoice_number, party_id, issue_date, due_date,
    subtotal_document_amount, total_document_amount,
    subtotal, total_amount, tax_amount, discount_amount,
    payment_method, payment_account_id, status, notes, type,
    created_by, currency_code, exchange_rate, idempotency_key, branch_id, paid_amount
  ) VALUES (
    v_company_id, v_invoice_number, p_party_id, p_invoice_date, p_due_date,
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

-- 7. Fix commit_purchase_return (explicit payment_method='credit' & negative inventory delta)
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
  p_idempotency_key text DEFAULT NULL::text
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid                  uuid := COALESCE(auth.uid(), p_user_id);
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

  IF NOT EXISTS (
    SELECT 1 FROM public.fiscal_years
    WHERE company_id = p_company_id
      AND CURRENT_DATE BETWEEN start_date AND end_date
      AND is_closed = false
  ) THEN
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
    company_id, branch_id, type, invoice_number, party_id,
    issue_date, notes, status, payment_method, currency_code, exchange_rate,
    subtotal_document_amount, total_document_amount,
    subtotal, tax_amount, total_amount, created_by, return_reason,
    reference_invoice_id, idempotency_key
  ) VALUES (
    p_company_id, p_branch_id, 'purchase_return', v_invoice_number, p_supplier_id,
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
    company_id, branch_id, entry_date, description, reference_type, reference_id, status, created_by
  ) VALUES (
    p_company_id, p_branch_id, CURRENT_DATE, 'مرتجع مشتريات ' || v_invoice_number,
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

-- 8. Ensure credit purchase_return always posts to AP(2100) in fn_auto_post_invoice_journal
CREATE OR REPLACE FUNCTION public.fn_auto_post_invoice_journal()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_je_id uuid;
  v_acc_ar uuid;
  v_acc_ap uuid;
  v_acc_revenue uuid;
  v_acc_vat uuid;
  v_acc_inventory uuid;
  v_acc_cogs uuid;
  v_acc_funding uuid;
  v_cashbox_branch_id uuid;
  v_base_net_amount numeric(18,4);
  v_base_net_receivable numeric(18,4);
  v_base_tax numeric(18,4);
  v_base_paid numeric(18,4);
  v_base_unpaid numeric(18,4);
  v_doc_total numeric(18,4);
  v_doc_net numeric(18,4);
  v_doc_tax numeric(18,4);
  v_doc_paid numeric(18,4);
  v_doc_unpaid numeric(18,4);
  v_raw_cogs numeric(18,4);
  v_total_cogs numeric(18,4);
  v_fiscal_year_id uuid;
  v_already_posted boolean;
  v_postable_statuses text[] := array['posted','confirmed','paid','partially_paid'];
  v_invoice_ref_types text[] := array[
    'invoice',
    'sale_invoice',
    'sales_invoice',
    'sales_invoice_edit',
    'purchase_invoice',
    'purchase_invoice_edit',
    'sale_return',
    'sales_return',
    'purchase_return'
  ];
  v_needs_repost boolean := false;
BEGIN
  IF current_setting('app.updating_sales_invoice', true) = 'true'
     OR current_setting('app.updating_purchase_invoice', true) = 'true'
     OR current_setting('app.voiding_invoice', true) = 'true'
     OR current_setting('app.syncing_return_status', true) = 'true' THEN
    RETURN COALESCE(new, old);
  END IF;

  IF TG_OP = 'DELETE' THEN
    PERFORM public.fn_reverse_journal_entries(
      OLD.id,
      v_invoice_ref_types,
      'invoice_reversal',
      'قيد عكسي لحذف فاتورة ' || COALESCE(OLD.invoice_number, '') || ' - ',
      COALESCE(OLD.updated_by, auth.uid()),
      OLD.company_id
    );
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF new.deleted_at IS NOT NULL OR NOT (new.status = ANY(v_postable_statuses)) THEN
      PERFORM public.fn_reverse_journal_entries(
        NEW.id,
        v_invoice_ref_types,
        'invoice_reversal',
        'قيد عكسي لإلغاء/حذف فاتورة ' || COALESCE(NEW.invoice_number, '') || ' - ',
        COALESCE(NEW.updated_by, auth.uid()),
        NEW.company_id
      );
      RETURN new;
    END IF;

    v_needs_repost := (
      new.total_amount IS DISTINCT FROM old.total_amount OR
      new.tax_amount IS DISTINCT FROM old.tax_amount OR
      new.discount_amount IS DISTINCT FROM old.discount_amount OR
      new.advance_payment IS DISTINCT FROM old.advance_payment OR
      (new.payment_method IN ('cash','network','card','bank','bank_transfer','pos') AND new.paid_amount IS DISTINCT FROM old.paid_amount) OR
      new.party_id IS DISTINCT FROM old.party_id OR
      new.issue_date IS DISTINCT FROM old.issue_date OR
      new.currency_code IS DISTINCT FROM old.currency_code OR
      new.exchange_rate IS DISTINCT FROM old.exchange_rate OR
      new.payment_method IS DISTINCT FROM old.payment_method OR
      new.payment_account_id IS DISTINCT FROM old.payment_account_id OR
      new.branch_id IS DISTINCT FROM old.branch_id
    );

    IF v_needs_repost THEN
      PERFORM public.fn_reverse_journal_entries(
        NEW.id,
        v_invoice_ref_types,
        'invoice_edit_reversal',
        'قيد عكسي لتعديل فاتورة ' || COALESCE(NEW.invoice_number, '') || ' - ',
        COALESCE(NEW.updated_by, auth.uid()),
        NEW.company_id
      );
    ELSIF old.deleted_at IS NULL AND (old.status = ANY(v_postable_statuses)) THEN
      RETURN new;
    END IF;
  END IF;

  IF NOT (new.status = ANY(v_postable_statuses)) OR new.deleted_at IS NOT NULL THEN RETURN new; END IF;

  SELECT exists(
    SELECT 1 FROM public.journal_entries je
    WHERE je.reference_id = new.id
      AND je.reference_type = ANY(v_invoice_ref_types)
      AND je.status = 'posted'
      AND je.deleted_at IS NULL
      AND je.reversed_by_je_id IS NULL
  ) INTO v_already_posted;
  IF v_already_posted THEN RETURN new; END IF;

  v_acc_ar        := fn_get_account_id(new.company_id, '1100');
  v_acc_ap        := fn_get_account_id(new.company_id, '2100');
  v_acc_revenue   := fn_get_account_id(new.company_id, '4100');
  v_acc_vat       := fn_get_account_id(new.company_id, '2200');
  v_acc_inventory := fn_get_account_id(new.company_id, '1200');
  v_acc_cogs      := fn_get_account_id(new.company_id, '5100');

  v_fiscal_year_id := new.fiscal_year_id;
  IF v_fiscal_year_id IS NULL THEN
    SELECT fy.id INTO v_fiscal_year_id
    FROM public.fiscal_years fy
    WHERE fy.company_id = new.company_id
      AND COALESCE(fy.is_closed, false) = false
      AND new.issue_date BETWEEN fy.start_date AND fy.end_date
    ORDER BY fy.start_date DESC
    LIMIT 1;
  END IF;

  SELECT COALESCE(SUM(quantity * COALESCE(cost_price, 0)), 0)
  INTO v_raw_cogs FROM public.invoice_items WHERE invoice_id = new.id;
  v_total_cogs := ROUND(v_raw_cogs, 4);

  v_base_net_receivable := round(COALESCE(new.total_amount, 0), 4);
  v_base_tax            := round(COALESCE(new.tax_amount, 0), 4);
  v_base_net_amount     := v_base_net_receivable - v_base_tax;

  IF new.payment_method = 'cash' AND (new.paid_amount IS NULL OR new.paid_amount = 0) THEN
    v_base_paid := v_base_net_receivable;
  ELSIF new.payment_method = 'credit' THEN
    v_base_paid := LEAST(GREATEST(COALESCE(new.advance_payment, 0), 0), v_base_net_receivable);
  ELSE
    v_base_paid := LEAST(COALESCE(new.paid_amount, 0), v_base_net_receivable);
  END IF;
  v_base_unpaid := v_base_net_receivable - v_base_paid;

  v_doc_total := COALESCE(NULLIF(new.total_document_amount, 0), v_base_net_receivable);
  IF v_base_net_receivable > 0 THEN
    v_doc_tax    := round(v_doc_total * (v_base_tax / v_base_net_receivable), 2);
    v_doc_net    := v_doc_total - v_doc_tax;
    v_doc_paid   := round(v_doc_total * (v_base_paid / v_base_net_receivable), 2);
    v_doc_unpaid := v_doc_total - v_doc_paid;
  ELSE
    v_doc_tax := 0; v_doc_net := 0; v_doc_paid := 0; v_doc_unpaid := 0;
  END IF;

  IF new.payment_account_id IS NOT NULL THEN
    IF new.branch_id IS NOT NULL THEN
      SELECT cb.branch_id INTO v_cashbox_branch_id
      FROM public.cashboxes cb
      WHERE cb.account_id = new.payment_account_id
        AND cb.company_id = new.company_id
        AND cb.branch_id IS NOT NULL
      LIMIT 1;
      IF v_cashbox_branch_id IS NOT NULL AND v_cashbox_branch_id <> new.branch_id THEN
        RAISE EXCEPTION 'branch_cashbox_violation: لا يمكن ترحيل الفاتورة % على صندوق ينتمي لفرع آخر. يرجى اختيار صندوق تابع لنفس الفرع.',
          COALESCE(new.invoice_number, '')
          USING ERRCODE = '23514';
      END IF;
    END IF;
    v_acc_funding := new.payment_account_id;
  ELSIF new.payment_method = 'cash' THEN
    v_acc_funding := COALESCE(
      public.fn_get_default_cash_account(new.company_id, new.currency_code, new.branch_id),
      fn_get_account_id(new.company_id, '1010-01'),
      fn_get_account_id(new.company_id, '101001')
    );
  ELSIF new.payment_method IN ('network','card','bank','bank_transfer','pos') THEN
    v_acc_funding := COALESCE(
      fn_get_account_id(new.company_id, '1020'),
      fn_get_account_id(new.company_id, '1120')
    );
  ELSE
    v_acc_funding := NULL;
  END IF;

  IF v_acc_funding IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.accounts
      WHERE id = v_acc_funding AND allow_posting = true AND is_active = true AND deleted_at IS NULL
    ) THEN
      v_acc_funding := public.fn_get_default_cash_account(new.company_id, new.currency_code, new.branch_id);
    END IF;
  END IF;

  IF v_acc_funding IS NULL AND v_base_paid > 0
     AND new.payment_method IN ('cash','network','card','bank','bank_transfer','pos') THEN
    v_acc_funding := public.fn_get_default_cash_account(new.company_id, new.currency_code, new.branch_id);
  END IF;

  IF v_acc_funding IS NULL AND v_base_paid > 0
     AND new.payment_method IN ('cash','network','card','bank','bank_transfer','pos') THEN
    v_acc_funding := v_acc_ar;
  END IF;

  IF new.type IN ('sale_return','return_sale','purchase_return','return_purchase') AND new.payment_method = 'credit' THEN
    v_acc_funding := NULL;
  END IF;

  IF v_acc_funding IS NULL AND v_base_paid > 0 THEN
    v_base_paid := 0; v_base_unpaid := v_base_net_receivable;
    v_doc_paid := 0; v_doc_unpaid := v_doc_total;
  END IF;

  PERFORM set_config('app.rpc_authorized', 'true', true);

  IF new.type = 'sale' THEN
    IF v_acc_revenue IS NULL THEN
      RAISE EXCEPTION 'auto_post_failed: revenue 4100 missing for company %', new.company_id;
    END IF;
    IF v_acc_funding IS NULL AND v_acc_ar IS NULL THEN
      RAISE EXCEPTION 'auto_post_failed: AR 1100 and cash both missing for company %', new.company_id;
    END IF;

    INSERT INTO public.journal_entries(company_id,branch_id,fiscal_year_id,entry_date,reference_type,reference_id,description,status,created_by)
    VALUES(new.company_id,new.branch_id,v_fiscal_year_id,new.issue_date,'sales_invoice',new.id,
           'ترحيل تلقائي - فاتورة مبيعات '||COALESCE(new.invoice_number,''),'draft',COALESCE(new.updated_by, new.created_by))
    RETURNING id INTO v_je_id;

    IF v_base_paid > 0 AND v_acc_funding IS NOT NULL THEN
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_funding,new.company_id,new.branch_id,v_base_paid,0,v_doc_paid,new.currency_code,COALESCE(new.exchange_rate,1),
             CASE WHEN v_base_unpaid>0 THEN 'سداد جزئي نقدي/بنكي - ' ELSE 'مبيعات نقدية/بنكية - ' END||COALESCE(new.invoice_number,''),NULL);
    END IF;
    IF v_base_unpaid > 0 OR (v_base_paid = 0 AND v_acc_funding IS NULL) THEN
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_ar,new.company_id,new.branch_id,v_base_unpaid,0,v_doc_unpaid,new.currency_code,COALESCE(new.exchange_rate,1),
             CASE WHEN v_base_paid>0 THEN 'متبقي ذمم عملاء - ' ELSE 'مبيعات آجل - ' END||COALESCE(new.invoice_number,''),new.party_id);
    END IF;
    INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
    VALUES(v_je_id,v_acc_revenue,new.company_id,new.branch_id,0,v_base_net_amount,v_doc_net,new.currency_code,COALESCE(new.exchange_rate,1),
           'إيراد مبيعات - '||COALESCE(new.invoice_number,''),NULL);
    IF COALESCE(v_base_tax,0) <> 0 THEN
      IF v_acc_vat IS NULL THEN RAISE EXCEPTION 'auto_post_failed: VAT 2200 missing for company %', new.company_id; END IF;
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_vat,new.company_id,new.branch_id,0,v_base_tax,v_doc_tax,new.currency_code,COALESCE(new.exchange_rate,1),
             'ضريبة مخرجات مبيعات - '||COALESCE(new.invoice_number,''),NULL);
    END IF;
    IF v_total_cogs > 0 THEN
      IF v_acc_cogs IS NULL OR v_acc_inventory IS NULL THEN
        RAISE EXCEPTION 'auto_post_failed: COGS 5100 or inventory 1200 missing for company %', new.company_id;
      END IF;
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_cogs,new.company_id,new.branch_id,v_total_cogs,0,NULL,NULL,NULL,'تكلفة مبيعات - '||COALESCE(new.invoice_number,''),NULL);
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_inventory,new.company_id,new.branch_id,0,v_total_cogs,NULL,NULL,NULL,'إخراج بضاعة مباعة - '||COALESCE(new.invoice_number,''),NULL);
    END IF;

  ELSIF new.type = 'purchase' THEN
    IF v_acc_inventory IS NULL THEN RAISE EXCEPTION 'auto_post_failed: inventory 1200 missing for company %', new.company_id; END IF;
    IF v_acc_funding IS NULL AND v_acc_ap IS NULL THEN RAISE EXCEPTION 'auto_post_failed: AP 2100 and cash both missing for company %', new.company_id; END IF;

    INSERT INTO public.journal_entries(company_id,branch_id,fiscal_year_id,entry_date,reference_type,reference_id,description,status,created_by)
    VALUES(new.company_id,new.branch_id,v_fiscal_year_id,new.issue_date,'purchase_invoice',new.id,
           'ترحيل تلقائي - فاتورة مشتريات '||COALESCE(new.invoice_number,''),'draft',COALESCE(new.updated_by, new.created_by))
    RETURNING id INTO v_je_id;

    INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
    VALUES(v_je_id,v_acc_inventory,new.company_id,new.branch_id,v_base_net_amount,0,v_doc_net,new.currency_code,COALESCE(new.exchange_rate,1),
           'إدخال مخزون مشتريات - '||COALESCE(new.invoice_number,''),NULL);
    IF COALESCE(v_base_tax,0) <> 0 THEN
      IF v_acc_vat IS NULL THEN RAISE EXCEPTION 'auto_post_failed: VAT 2200 missing for company %', new.company_id; END IF;
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_vat,new.company_id,new.branch_id,v_base_tax,0,v_doc_tax,new.currency_code,COALESCE(new.exchange_rate,1),
             'ضريبة مدخلات مشتريات - '||COALESCE(new.invoice_number,''),NULL);
    END IF;
    IF v_base_paid > 0 AND v_acc_funding IS NOT NULL THEN
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_funding,new.company_id,new.branch_id,0,v_base_paid,v_doc_paid,new.currency_code,COALESCE(new.exchange_rate,1),
             CASE WHEN v_base_unpaid>0 THEN 'سداد جزئي نقدي/بنكي لمورد - ' ELSE 'مشتريات نقدية/بنكية - ' END||COALESCE(new.invoice_number,''),NULL);
    END IF;
    IF v_base_unpaid > 0 OR (v_base_paid = 0 AND v_acc_funding IS NULL) THEN
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_ap,new.company_id,new.branch_id,0,v_base_unpaid,v_doc_unpaid,new.currency_code,COALESCE(new.exchange_rate,1),
             CASE WHEN v_base_paid>0 THEN 'متبقي ذمم موردين - ' ELSE 'مشتريات آجل - ' END||COALESCE(new.invoice_number,''),new.party_id);
    END IF;

  ELSIF new.type IN ('sale_return','return_sale') THEN
    IF v_acc_revenue IS NULL THEN RAISE EXCEPTION 'auto_post_failed: revenue 4100 missing for company %', new.company_id; END IF;
    IF v_acc_funding IS NULL AND v_acc_ar IS NULL THEN RAISE EXCEPTION 'auto_post_failed: AR 1100 and cash both missing for company %', new.company_id; END IF;

    INSERT INTO public.journal_entries(company_id,branch_id,fiscal_year_id,entry_date,reference_type,reference_id,description,status,created_by)
    VALUES(new.company_id,new.branch_id,v_fiscal_year_id,new.issue_date,'sales_return',new.id,
           'ترحيل تلقائي - مردود مبيعات '||COALESCE(new.invoice_number,''),'draft',COALESCE(new.updated_by, new.created_by))
    RETURNING id INTO v_je_id;

    INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
    VALUES(v_je_id,v_acc_revenue,new.company_id,new.branch_id,v_base_net_amount,0,v_doc_net,new.currency_code,COALESCE(new.exchange_rate,1),
           'مردود مبيعات - '||COALESCE(new.invoice_number,''),NULL);
    IF COALESCE(v_base_tax,0) <> 0 THEN
      IF v_acc_vat IS NULL THEN RAISE EXCEPTION 'auto_post_failed: VAT 2200 missing for company %', new.company_id; END IF;
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_vat,new.company_id,new.branch_id,v_base_tax,0,v_doc_tax,new.currency_code,COALESCE(new.exchange_rate,1),
             'تخفيض ضريبة مردودات - '||COALESCE(new.invoice_number,''),NULL);
    END IF;
    INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
    VALUES(
      v_je_id, COALESCE(v_acc_funding, v_acc_ar),
      new.company_id, new.branch_id, 0, v_base_net_receivable, v_doc_total,
      new.currency_code, COALESCE(new.exchange_rate,1),
      CASE WHEN v_acc_funding IS NULL THEN 'مردودات تخفض ذمم عملاء - ' ELSE 'مستردات نقدية لعميل - ' END||COALESCE(new.invoice_number,''),
      CASE WHEN v_acc_funding IS NULL THEN new.party_id ELSE NULL END
    );
    IF v_total_cogs > 0 THEN
      IF v_acc_cogs IS NULL OR v_acc_inventory IS NULL THEN
        RAISE EXCEPTION 'auto_post_failed: COGS/inventory missing for company %', new.company_id;
      END IF;
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_inventory,new.company_id,new.branch_id,v_total_cogs,0,NULL,NULL,NULL,'إرجاع مخزون مردودات مبيعات - '||COALESCE(new.invoice_number,''),NULL);
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_cogs,new.company_id,new.branch_id,0,v_total_cogs,NULL,NULL,NULL,'تخفيض تكلفة مبيعات - '||COALESCE(new.invoice_number,''),NULL);
    END IF;

  ELSIF new.type IN ('purchase_return','return_purchase') THEN
    IF v_acc_inventory IS NULL THEN RAISE EXCEPTION 'auto_post_failed: inventory 1200 missing for company %', new.company_id; END IF;
    IF v_acc_funding IS NULL AND v_acc_ap IS NULL THEN RAISE EXCEPTION 'auto_post_failed: AP/cash missing for company %', new.company_id; END IF;

    INSERT INTO public.journal_entries(company_id,branch_id,fiscal_year_id,entry_date,reference_type,reference_id,description,status,created_by)
    VALUES(new.company_id,new.branch_id,v_fiscal_year_id,new.issue_date,'purchase_return',new.id,
           'ترحيل تلقائي - مردود مشتريات '||COALESCE(new.invoice_number,''),'draft',COALESCE(new.updated_by, new.created_by))
    RETURNING id INTO v_je_id;

    INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
    VALUES(v_je_id,COALESCE(v_acc_funding,v_acc_ap),new.company_id,new.branch_id,v_base_net_receivable,0,v_doc_total,new.currency_code,COALESCE(new.exchange_rate,1),
           CASE WHEN v_acc_funding IS NULL THEN 'مردودات ذمم موردين - ' ELSE 'مستردات نقدية من مورد - ' END||COALESCE(new.invoice_number,''),
           CASE WHEN v_acc_funding IS NULL THEN new.party_id ELSE NULL END);
    INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
    VALUES(v_je_id,v_acc_inventory,new.company_id,new.branch_id,0,v_base_net_amount,v_doc_net,new.currency_code,COALESCE(new.exchange_rate,1),
           'تخفيض مخزون مردودات - '||COALESCE(new.invoice_number,''),NULL);
    IF COALESCE(v_base_tax,0) <> 0 THEN
      IF v_acc_vat IS NULL THEN RAISE EXCEPTION 'auto_post_failed: VAT 2200 missing for company %', new.company_id; END IF;
      INSERT INTO public.journal_entry_lines(journal_entry_id,account_id,company_id,branch_id,debit_amount,credit_amount,foreign_amount,currency_code,exchange_rate,description,party_id)
      VALUES(v_je_id,v_acc_vat,new.company_id,new.branch_id,0,v_base_tax,v_doc_tax,new.currency_code,COALESCE(new.exchange_rate,1),
             'استرداد ضريبة مشتريات - '||COALESCE(new.invoice_number,''),NULL);
    END IF;
  END IF;

  IF v_je_id IS NOT NULL THEN
    UPDATE public.journal_entries SET status = 'posted' WHERE id = v_je_id;
  END IF;

  RETURN new;
END;
$function$;

-- 9. Align public.party_balances view timezone to Asia/Aden
CREATE OR REPLACE VIEW public.party_balances AS
WITH company_base AS (
  SELECT c.id AS company_id,
    upper(COALESCE(NULLIF(TRIM(BOTH FROM c.base_currency), ''::text), 'SAR'::text)) AS base_currency
  FROM public.companies c
),
latest_rates AS (
  SELECT DISTINCT ON (er.company_id, (upper(TRIM(BOTH FROM er.currency_code))))
    er.company_id,
    upper(TRIM(BOTH FROM er.currency_code)) AS currency_code,
    er.rate_to_base
  FROM public.exchange_rates er
  WHERE er.effective_date <= (timezone('Asia/Aden'::text, now()))::date
  ORDER BY er.company_id, (upper(TRIM(BOTH FROM er.currency_code))), er.effective_date DESC, er.created_at DESC
),
valued AS (
  SELECT pbc.party_id,
    pbc.company_id,
    round(sum(
      CASE
        WHEN upper(TRIM(BOTH FROM pbc.currency_code)) = COALESCE(cb.base_currency, 'SAR'::text) THEN pbc.balance
        WHEN pbc.balance >= 0::numeric THEN public.fn_to_base_amount(pbc.currency_code, pbc.balance, lr.rate_to_base, COALESCE(cb.base_currency, 'SAR'::text))
        ELSE -public.fn_to_base_amount(pbc.currency_code, abs(pbc.balance), lr.rate_to_base, COALESCE(cb.base_currency, 'SAR'::text))
      END
    ), 2)::numeric(14,2) AS balance
  FROM public.party_balances_by_currency pbc
    LEFT JOIN company_base cb ON cb.company_id = pbc.company_id
    LEFT JOIN latest_rates lr ON lr.company_id = pbc.company_id AND lr.currency_code = upper(TRIM(BOTH FROM pbc.currency_code))
  GROUP BY pbc.party_id, pbc.company_id
)
SELECT p.id AS party_id,
  p.company_id,
  p.type,
  COALESCE(v.balance, 0.00)::numeric(14,2) AS balance
FROM public.parties p
  LEFT JOIN valued v ON v.party_id = p.id AND v.company_id = p.company_id
WHERE p.deleted_at IS NULL;

-- 10. Upgrade get_party_statement_v2 (exact signature) — 100% canonical parity + Req 5 metadata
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
      -- Brought Forward (prior period)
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
            CASE WHEN ob.direction = 'debit' THEN public.fn_to_base_amount(ob.currency_code, ob.amount, (SELECT lr.rate_to_base FROM public.exchange_rates lr WHERE lr.company_id = p_company_id AND lr.currency_code = ob.currency_code AND lr.effective_date <= v_rate_as_of ORDER BY lr.effective_date DESC, lr.created_at DESC LIMIT 1)) ELSE 0 END AS debit_base,
            CASE WHEN ob.direction = 'credit' THEN public.fn_to_base_amount(ob.currency_code, ob.amount, (SELECT lr.rate_to_base FROM public.exchange_rates lr WHERE lr.company_id = p_company_id AND lr.currency_code = ob.currency_code AND lr.effective_date <= v_rate_as_of ORDER BY lr.effective_date DESC, lr.created_at DESC LIMIT 1)) ELSE 0 END AS credit_base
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
      ) ob_prev
      LEFT JOIN public.branches bf_br ON bf_br.id = v_target_branch
      WHERE p_from_date IS NOT NULL

      UNION ALL

      -- Opening Balances within range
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
        CASE WHEN ob.direction = 'debit' THEN public.fn_to_base_amount(ob.currency_code, ob.amount, (SELECT lr.rate_to_base FROM public.exchange_rates lr WHERE lr.company_id = p_company_id AND lr.currency_code = ob.currency_code AND lr.effective_date <= v_rate_as_of ORDER BY lr.effective_date DESC, lr.created_at DESC LIMIT 1)) ELSE 0 END AS debit_base,
        CASE WHEN ob.direction = 'credit' THEN public.fn_to_base_amount(ob.currency_code, ob.amount, (SELECT lr.rate_to_base FROM public.exchange_rates lr WHERE lr.company_id = p_company_id AND lr.currency_code = ob.currency_code AND lr.effective_date <= v_rate_as_of ORDER BY lr.effective_date DESC, lr.created_at DESC LIMIT 1)) ELSE 0 END AS credit_base,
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

      -- All Posted GL Movements (Invoices, Bonds, Returns, Expenses, Adjustments, Reversals)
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
        CASE
          WHEN alloc_meta.allocated_inv_numbers IS NOT NULL THEN
            (CASE WHEN je.reference_type IN ('receipt', 'receipt_bond', 'receipt_bond_edit', 'voucher') THEN 'سداد فاتورة مبيعات رقم ' ELSE 'سداد فاتورة مشتريات رقم ' END)
            || alloc_meta.allocated_inv_numbers
            || COALESCE(' - سند ' || pay.payment_number, '')
          WHEN pay.notes IS NOT NULL AND TRIM(pay.notes) <> '' THEN
            CASE
              WHEN TRIM(pay.notes) LIKE '%' || COALESCE(pay.payment_number, '') || '%' THEN TRIM(pay.notes)
              ELSE TRIM(pay.notes) || COALESCE(' - سند ' || pay.payment_number, '')
            END
          WHEN exp.id IS NOT NULL THEN
            COALESCE(NULLIF(TRIM(jel.description), ''), NULLIF(TRIM(exp.description), ''), 'مصروف محمّل على الحساب')
          ELSE COALESCE(jel.description, je.description, 'حركة محاسبية')
        END AS description,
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
          WHEN inv.id IS NOT NULL AND UPPER(COALESCE(inv.currency_code, v_base_currency)) <> v_base_currency
               AND COALESCE(inv.total_document_amount, 0) > 0 AND COALESCE(inv.total_amount, 0) > 0
            THEN ROUND((COALESCE(inv.paid_amount, 0) / inv.total_amount) * inv.total_document_amount, 2)
          ELSE COALESCE(inv.paid_amount, pay.amount, exp.amount, 0)::numeric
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
      LEFT JOIN public.expenses exp
        ON exp.id = je.reference_id
       AND je.reference_type IN ('expense', 'expense_void', 'expense_reversal')
      LEFT JOIN LATERAL (
        SELECT string_agg(DISTINCT inv_alloc.invoice_number, ', ') AS allocated_inv_numbers
        FROM public.payment_allocations pa
        JOIN public.invoices inv_alloc ON inv_alloc.id = pa.invoice_id
        WHERE pa.payment_id = pay.id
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

      -- Settled cash invoices without AR/AP line (net zero impact, shown for reference)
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

-- 11. Upgrade get_party_statement (exact signature) — delegates cleanly to v2
CREATE OR REPLACE FUNCTION public.get_party_statement(
  p_company_id uuid,
  p_party_id uuid,
  p_from_date date DEFAULT NULL::date,
  p_to_date date DEFAULT NULL::date,
  p_currency_code text DEFAULT NULL::text
)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  RETURN public.get_party_statement_v2(
    p_company_id,
    p_party_id,
    p_from_date,
    p_to_date,
    p_currency_code,
    NULL::uuid
  );
END;
$function$;

-- 12. Upgrade get_statement_transaction_details (exact signature) — add expense details
DROP FUNCTION IF EXISTS public.get_statement_transaction_details(uuid, text, uuid, uuid);
CREATE OR REPLACE FUNCTION public.get_statement_transaction_details(
  p_company_id uuid,
  p_reference_type text,
  p_reference_id uuid
)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_result jsonb := '{}'::jsonb;
BEGIN
  PERFORM public.fn_assert_company_access(p_company_id);
  IF p_reference_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'reference_id_null');
  END IF;

  IF p_reference_type IN ('sales_invoice', 'invoice', 'purchase_invoice', 'sale_return', 'sales_return', 'return_sale', 'purchase_return', 'return_purchase') THEN
    SELECT jsonb_build_object(
      'kind', 'invoice', 'invoice_id', i.id, 'invoice_number', i.invoice_number, 'issue_date', i.issue_date,
      'type', i.type, 'status', i.status, 'currency_code', i.currency_code, 'exchange_rate', i.exchange_rate,
      'subtotal', i.subtotal, 'discount_amount', i.discount_amount, 'tax_amount', i.tax_amount, 'total_amount', i.total_amount,
      'paid_amount', COALESCE(i.paid_amount, 0), 'remaining_amount', GREATEST(i.total_amount - COALESCE(i.paid_amount, 0), 0), 'notes', i.notes,
      'items', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', ii.id, 'item_name', COALESCE(p.name_ar, ii.description, 'صنف'), 'sku', p.sku, 'part_number', p.part_number, 'quantity', ii.quantity, 'unit_price', ii.unit_price, 'discount_amount', COALESCE(ii.discount_amount, 0), 'tax_amount', COALESCE(ii.tax_amount, 0), 'total_amount', ii.total) ORDER BY ii.id)
        FROM public.invoice_items ii LEFT JOIN public.products p ON p.id = ii.product_id WHERE ii.invoice_id = i.id), '[]'::jsonb)
    ) INTO v_result
    FROM public.invoices i
    WHERE i.id = p_reference_id AND i.company_id = p_company_id AND i.deleted_at IS NULL
      AND public.fn_is_branch_scoped_row_allowed(i.company_id, i.branch_id);

  ELSIF p_reference_type IN ('payment', 'payment_bond', 'receipt', 'receipt_bond') THEN
    SELECT jsonb_build_object(
      'kind', 'bond', 'payment_id', pay.id, 'payment_number', pay.payment_number, 'payment_date', pay.payment_date,
      'type', pay.type, 'amount', pay.amount, 'currency_code', pay.currency_code, 'exchange_rate', pay.exchange_rate,
      'payment_method', pay.payment_method, 'status', pay.status, 'notes', pay.notes, 'account_name', a.name_ar, 'account_code', a.code,
      'allocations', COALESCE((SELECT jsonb_agg(jsonb_build_object('allocation_id', pa.id, 'allocated_amount', pa.amount, 'invoice_number', inv.invoice_number, 'invoice_date', inv.issue_date, 'invoice_total', inv.total_amount))
        FROM public.payment_allocations pa JOIN public.invoices inv ON inv.id = pa.invoice_id WHERE pa.payment_id = pay.id AND pa.company_id = p_company_id), '[]'::jsonb)
    ) INTO v_result
    FROM public.payments pay LEFT JOIN public.accounts a ON a.id = pay.account_id
    WHERE pay.id = p_reference_id AND pay.company_id = p_company_id AND pay.deleted_at IS NULL
      AND public.fn_is_branch_scoped_row_allowed(pay.company_id, pay.branch_id);

  ELSIF p_reference_type IN ('expense', 'expense_void', 'expense_reversal') THEN
    SELECT jsonb_build_object(
      'kind', 'expense',
      'expense_id', e.id,
      'voucher_number', e.voucher_number,
      'expense_date', e.expense_date,
      'category_name', COALESCE(ec.name, 'مصروف عام'),
      'amount', e.amount,
      'currency_code', e.currency_code,
      'exchange_rate', e.exchange_rate,
      'payment_method', e.payment_method,
      'status', e.status,
      'is_chargeable_to_party', e.is_chargeable_to_party,
      'party_charge_direction', e.party_charge_direction,
      'party_name', pt.name,
      'description', e.description,
      'notes', e.description,
      'branch_name', br.name
    ) INTO v_result
    FROM public.expenses e
    LEFT JOIN public.expense_categories ec ON ec.id = e.category_id
    LEFT JOIN public.parties pt ON pt.id = e.party_id
    LEFT JOIN public.branches br ON br.id = e.branch_id
    WHERE e.id = p_reference_id
      AND e.company_id = p_company_id
      AND e.deleted_at IS NULL
      AND public.fn_is_branch_scoped_row_allowed(e.company_id, e.branch_id);

  ELSIF p_reference_type = 'opening_balance' THEN
    SELECT jsonb_build_object(
      'kind', 'opening_balance', 'id', ob.id, 'entry_date', ob.entry_date,
      'direction', ob.direction, 'amount', ob.amount, 'currency_code', ob.currency_code, 'notes', ob.notes
    ) INTO v_result
    FROM public.party_opening_balances ob
    WHERE ob.id = p_reference_id AND ob.company_id = p_company_id
      AND public.fn_is_branch_scoped_row_allowed(ob.company_id, ob.branch_id);

  ELSE
    SELECT jsonb_build_object(
      'kind', 'journal', 'journal_id', je.id, 'entry_number', je.entry_number, 'entry_date', je.entry_date, 'description', je.description,
      'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('account_code', acc.code, 'account_name', acc.name_ar, 'debit', jel.debit_amount, 'credit', jel.credit_amount, 'currency_code', jel.currency_code, 'description', jel.description))
        FROM public.journal_entry_lines jel JOIN public.accounts acc ON acc.id = jel.account_id WHERE jel.journal_entry_id = je.id AND jel.deleted_at IS NULL), '[]'::jsonb)
    ) INTO v_result
    FROM public.journal_entries je
    WHERE je.id = p_reference_id AND je.company_id = p_company_id AND je.deleted_at IS NULL
      AND public.fn_is_branch_scoped_row_allowed(je.company_id, je.branch_id);
  END IF;

  RETURN COALESCE(v_result, '{}'::jsonb);
END;
$function$;
