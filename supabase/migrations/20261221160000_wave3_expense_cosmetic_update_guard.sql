-- Wave 3: Prevent cosmetic-only UPDATEs (e.g. voucher_number, description) on expenses
-- from triggering journal re-posting or double-posting historical imported expenses.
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
    ELSIF new.status IS NOT DISTINCT FROM old.status
      AND new.deleted_at IS NOT DISTINCT FROM old.deleted_at THEN
      -- Cosmetic-only UPDATE (e.g. voucher_number/description): never re-post or double-post imported rows.
      RETURN NEW;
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
