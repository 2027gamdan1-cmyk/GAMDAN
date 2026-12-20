-- ============================================================================
-- Migration: 20261220090000_audit_remediation_waves_1_to_5.sql
-- Purpose (Comprehensive Adversarial Audit Remediation — Wave A):
--   1. public.fn_assert_write_role: normalize role casing/whitespace.
--   2. public.void_invoice: enforce fn_assert_company_access + fn_assert_branch_access
--      and verify BOTH CURRENT_DATE and issue_date are inside open fiscal years.
--   3. public.void_expense: enforce fn_assert_company_access and verify BOTH
--      expense_date and CURRENT_DATE are inside open fiscal years.
--   4. public.fn_revalue_foreign_currency: resolve branch_id from cashboxes OR
--      exchange_companies, enforce fn_assert_branch_access, acquire advisory lock,
--      block backdated revaluation after later posted fx_revaluation, fix CNY
--      operator default ('multiply'), reconstruct foreign_balance via exchange_rate
--      when foreign_amount = 0/NULL (matching get_currency_diffs_report).
--   5. public.get_currency_diffs_report: fix CNY default operator ('multiply') and
--      exclude opening carryforward lines ('ترحيل إقفال').
--   6. public.get_cross_branch_product_stock: fix runtime 42703 crash (b.name &
--      b.status = 'active'), subtract reserved/damaged qty, respect branch
--      visibility isolation for branch-locked users.
--   7. public.get_dead_stock: eliminate Cartesian Join inflation (37x-123x) via
--      separate CTEs, restore SECURITY DEFINER + branch scoping, use >= threshold
--      and approved sale statuses ('partially_paid', etc.).
--   8. public.fn_get_inventory_intelligence_summary: fix 'partial' -> 'partially_paid'
--      typo (recovering 416 live invoices) and include true reorder_alert_total_count.
--   9. New RPC public.get_inventory_margin_alerts: full-catalog server-side margin
--      & loss pricing analysis (eliminating 500-row client truncation).
-- ============================================================================

-- 1. fn_assert_write_role (case-insensitive & trimmed role check)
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

  SELECT LOWER(BTRIM(ucr.role)) INTO v_role
  FROM public.user_company_roles ucr
  WHERE ucr.user_id = v_uid
    AND ucr.company_id = p_company_id
  LIMIT 1;

  IF v_role IS NULL THEN
    SELECT LOWER(BTRIM(up.role)) INTO v_role
    FROM public.user_profiles up
    WHERE up.id = v_uid
      AND up.company_id = p_company_id
    LIMIT 1;
  END IF;

  SELECT COALESCE(array_agg(LOWER(BTRIM(r))), ARRAY[]::text[])
  INTO v_allowed
  FROM unnest(COALESCE(p_allowed_roles, ARRAY[]::text[])) AS r;

  IF v_role IS NULL OR NOT (v_role = ANY(v_allowed)) THEN
    RAISE EXCEPTION 'access_denied: عذراً، لا تمتلك صلاحية %',
      COALESCE(NULLIF(btrim(p_action_label), ''), 'هذه العملية')
      USING ERRCODE = '42501';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_assert_write_role(uuid, text[], text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_assert_write_role(uuid, text[], text) TO service_role;

-- 2. void_expense (company access + open FY for BOTH expense_date and CURRENT_DATE)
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

  PERFORM public.fn_assert_company_access(v_expense.company_id);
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
    WHERE company_id = v_expense.company_id
      AND v_expense.expense_date BETWEEN start_date AND end_date
      AND COALESCE(is_closed, false) = false
  ) THEN
    RAISE EXCEPTION 'لا يمكن إلغاء مصروف في سنة مالية مغلقة';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.fiscal_years
    WHERE company_id = v_expense.company_id
      AND CURRENT_DATE BETWEEN start_date AND end_date
      AND COALESCE(is_closed, false) = false
  ) THEN
    RAISE EXCEPTION 'fiscal_year_closed: تاريخ اليوم يقع خارج سنة مالية مفتوحة';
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

REVOKE ALL ON FUNCTION public.void_expense(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.void_expense(uuid) TO authenticated, service_role;

-- 3. void_invoice (company + branch access + open FY for BOTH CURRENT_DATE and issue_date)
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

  PERFORM public.fn_assert_company_access(v_invoice.company_id);
  PERFORM public.fn_assert_write_role(
    v_invoice.company_id,
    ARRAY['owner', 'admin', 'accountant'],
    'إلغاء الفواتير'
  );
  PERFORM public.fn_assert_branch_access(v_invoice.company_id, v_invoice.branch_id);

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
      AND v_invoice.issue_date BETWEEN start_date AND end_date
      AND COALESCE(is_closed, false) = false
  ) THEN
    RAISE EXCEPTION 'fiscal_year_closed: لا يمكن إلغاء فاتورة في سنة مالية مغلقة';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.fiscal_years
    WHERE company_id = v_invoice.company_id
      AND CURRENT_DATE BETWEEN start_date AND end_date
      AND COALESCE(is_closed, false) = false
  ) THEN
    RAISE EXCEPTION 'fiscal_year_closed: تاريخ اليوم يقع خارج سنة مالية مفتوحة';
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

REVOKE ALL ON FUNCTION public.void_invoice(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.void_invoice(uuid) TO authenticated, service_role;

-- 4. fn_revalue_foreign_currency (advisory lock + exchange_companies branch + branch access + CNY + foreign_amount fallback + backdate guard)
CREATE OR REPLACE FUNCTION public.fn_revalue_foreign_currency(
  p_company_id uuid,
  p_account_id uuid,
  p_closing_rate numeric,
  p_operator text DEFAULT 'multiply'::text,
  p_period_date date DEFAULT CURRENT_DATE,
  p_created_by uuid DEFAULT NULL::uuid
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_acc RECORD;
  v_branch_id uuid;
  v_base_currency text;
  v_curr_code text;
  v_default_op text;
  v_eff_operator text;
  v_cur_base_balance numeric := 0;
  v_cur_foreign_balance numeric := 0;
  v_target_base_balance numeric := 0;
  v_diff numeric := 0;
  v_gain_account_id uuid;
  v_loss_account_id uuid;
  v_je_id uuid;
  v_fy_id uuid;
  v_current_user_id uuid;
BEGIN
  PERFORM public.fn_assert_company_access(p_company_id);
  PERFORM public.fn_assert_write_role(
    p_company_id,
    ARRAY['owner', 'admin', 'manager', 'accountant'],
    'إعادة تقييم فروق العملات'
  );

  IF p_closing_rate IS NULL OR p_closing_rate <= 0 THEN
    RAISE EXCEPTION 'invalid_rate: يجب أن يكون سعر الصرف أكبر من الصفر';
  END IF;

  -- Serialize concurrent revaluations for the same account
  PERFORM pg_advisory_xact_lock(hashtext('fx_revalue:' || p_company_id::text || ':' || p_account_id::text));

  SELECT base_currency INTO v_base_currency FROM public.companies WHERE id = p_company_id;
  v_base_currency := UPPER(TRIM(COALESCE(NULLIF(v_base_currency, ''), 'SAR')));

  SELECT * INTO v_acc
  FROM public.accounts
  WHERE id = p_account_id AND company_id = p_company_id AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'account_not_found: الحساب غير موجود';
  END IF;

  v_curr_code := UPPER(TRIM(COALESCE(v_acc.currency_code, '')));
  IF v_curr_code = '' OR v_curr_code = v_base_currency THEN
    RAISE EXCEPTION 'base_currency_account: لا يمكن إعادة تقييم حساب بالعملة الأساسية (%)', v_base_currency;
  END IF;

  -- Resolve owning branch from cashboxes OR exchange_companies BEFORE any mutation
  SELECT cb.branch_id INTO v_branch_id
  FROM public.cashboxes cb
  WHERE cb.account_id = p_account_id
    AND cb.company_id = p_company_id
    AND cb.branch_id IS NOT NULL
  LIMIT 1;

  IF v_branch_id IS NULL THEN
    SELECT ec.branch_id INTO v_branch_id
    FROM public.exchange_companies ec
    WHERE ec.account_id = p_account_id
      AND ec.company_id = p_company_id
      AND ec.branch_id IS NOT NULL
    LIMIT 1;
  END IF;

  IF v_branch_id IS NULL THEN
    SELECT id INTO v_branch_id
    FROM public.branches
    WHERE company_id = p_company_id AND is_main = true
    LIMIT 1;
  END IF;

  PERFORM public.fn_assert_branch_access(p_company_id, v_branch_id);

  -- Prevent backdated revaluation corrupting later posted revaluations
  IF EXISTS (
    SELECT 1
    FROM public.journal_entries je
    WHERE je.company_id = p_company_id
      AND je.reference_type = 'fx_revaluation'
      AND je.reference_id = p_account_id
      AND je.status = 'posted'
      AND je.deleted_at IS NULL
      AND je.entry_date > p_period_date
  ) THEN
    RAISE EXCEPTION 'backdated_revaluation: توجد إعادة تقييم مرحّلة بتاريخ لاحق لهذا الحساب — يرجى استخدام تاريخ مساوٍ أو أحدث';
  END IF;

  SELECT sc.exchange_operator INTO v_default_op
  FROM public.supported_currencies sc
  WHERE UPPER(TRIM(sc.code)) = v_curr_code
  LIMIT 1;

  v_default_op := COALESCE(LOWER(TRIM(v_default_op)), CASE WHEN v_curr_code = 'YER' THEN 'divide' ELSE 'multiply' END);
  v_eff_operator := COALESCE(NULLIF(LOWER(TRIM(p_operator)), ''), v_default_op);

  -- Safety guard specifically for YER
  IF v_curr_code = 'YER' AND p_closing_rate > 1 THEN
    v_eff_operator := 'divide';
  ELSIF v_curr_code = 'YER' AND p_closing_rate <= 1 THEN
    v_eff_operator := 'multiply';
  END IF;

  SELECT id INTO v_fy_id
  FROM public.fiscal_years
  WHERE company_id = p_company_id
    AND p_period_date BETWEEN start_date AND end_date
    AND COALESCE(is_closed, false) = false
  ORDER BY start_date DESC
  LIMIT 1;

  IF v_fy_id IS NULL THEN
    RAISE EXCEPTION 'تاريخ إعادة التقييم يقع خارج سنة مالية مفتوحة';
  END IF;

  SELECT
    COALESCE(SUM(jel.debit_amount - jel.credit_amount), 0),
    COALESCE(SUM(
      CASE
        WHEN COALESCE(je.reference_type, '') = 'fx_revaluation' THEN 0
        ELSE (
          CASE WHEN COALESCE(jel.debit_amount, 0) >= COALESCE(jel.credit_amount, 0) THEN 1 ELSE -1 END *
          CASE
            WHEN COALESCE(jel.foreign_amount, 0) > 0 THEN jel.foreign_amount
            WHEN COALESCE(jel.exchange_rate, 1) > 0 AND COALESCE(jel.exchange_rate, 1) <> 1 THEN
              CASE
                WHEN v_default_op = 'divide'
                  THEN ABS(COALESCE(jel.debit_amount, 0) - COALESCE(jel.credit_amount, 0)) *
                       CASE WHEN jel.exchange_rate < 1 THEN 1.0 / jel.exchange_rate ELSE jel.exchange_rate END
                ELSE ABS(COALESCE(jel.debit_amount, 0) - COALESCE(jel.credit_amount, 0)) / jel.exchange_rate
              END
            ELSE ABS(COALESCE(jel.debit_amount, 0) - COALESCE(jel.credit_amount, 0))
          END
        )
      END
    ), 0)
  INTO v_cur_base_balance, v_cur_foreign_balance
  FROM public.journal_entry_lines jel
  JOIN public.journal_entries je ON je.id = jel.journal_entry_id
  WHERE jel.account_id = p_account_id
    AND je.company_id = p_company_id
    AND je.status = 'posted'
    AND je.deleted_at IS NULL
    AND jel.deleted_at IS NULL
    AND je.entry_date <= p_period_date
    AND NOT (je.reference_type = 'opening' AND COALESCE(je.description, '') LIKE '%ترحيل إقفال%');

  IF v_cur_foreign_balance = 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'message', 'رصيد الحساب بالعملة الأجنبية يساوي صفر، لا توجد فروق تقييم.',
      'difference', 0
    );
  END IF;

  IF v_eff_operator = 'divide' THEN
    v_target_base_balance := ROUND(v_cur_foreign_balance / p_closing_rate, 2);
  ELSE
    v_target_base_balance := ROUND(v_cur_foreign_balance * p_closing_rate, 2);
  END IF;

  v_diff := ROUND(v_target_base_balance - v_cur_base_balance, 2);

  IF v_diff = 0 THEN
    RETURN jsonb_build_object(
      'success', true,
      'message', 'الرصيد الدفتري مطابق تماماً لسعر الصرف الحالي، لا يوجد فارق تقييم.',
      'difference', 0,
      'current_base_balance', v_cur_base_balance,
      'foreign_balance', v_cur_foreign_balance
    );
  END IF;

  SELECT id INTO v_gain_account_id
  FROM public.accounts
  WHERE company_id = p_company_id AND code = '4400' AND deleted_at IS NULL
  LIMIT 1;
  SELECT id INTO v_loss_account_id
  FROM public.accounts
  WHERE company_id = p_company_id AND code = '5800' AND deleted_at IS NULL
  LIMIT 1;

  IF v_gain_account_id IS NULL OR v_loss_account_id IS NULL THEN
    RAISE EXCEPTION 'fx_accounts_missing: يرجى التأكد من وجود حسابات فروق التقييم 4400 و 5800';
  END IF;

  v_current_user_id := COALESCE(auth.uid(), p_created_by);

  PERFORM set_config('app.rpc_authorized', 'true', true);

  INSERT INTO public.journal_entries (
    company_id, branch_id, fiscal_year_id, entry_date, description,
    reference_type, reference_id, status, created_by
  )
  VALUES (
    p_company_id, v_branch_id, v_fy_id, p_period_date,
    'إعادة تقييم فروق عملة لحساب ' || v_acc.name_ar || ' بسعر ' || p_closing_rate || ' ' || v_curr_code,
    'fx_revaluation', p_account_id, 'draft', v_current_user_id
  )
  RETURNING id INTO v_je_id;

  IF v_diff > 0 THEN
    INSERT INTO public.journal_entry_lines (
      journal_entry_id, account_id, branch_id, company_id,
      debit_amount, credit_amount, description, currency_code, exchange_rate, foreign_amount
    )
    VALUES
    (
      v_je_id, p_account_id, v_branch_id, p_company_id,
      v_diff, 0,
      'فروق تقييم موجبة لحساب ' || v_acc.name_ar, v_base_currency, 1, 0
    ),
    (
      v_je_id, v_gain_account_id, v_branch_id, p_company_id,
      0, v_diff,
      'أرباح تقييم فروق عملة: ' || v_acc.name_ar, v_base_currency, 1, 0
    );
  ELSE
    INSERT INTO public.journal_entry_lines (
      journal_entry_id, account_id, branch_id, company_id,
      debit_amount, credit_amount, description, currency_code, exchange_rate, foreign_amount
    )
    VALUES
    (
      v_je_id, v_loss_account_id, v_branch_id, p_company_id,
      ABS(v_diff), 0,
      'خسائر تقييم فروق عملة: ' || v_acc.name_ar, v_base_currency, 1, 0
    ),
    (
      v_je_id, p_account_id, v_branch_id, p_company_id,
      0, ABS(v_diff),
      'فروق تقييم سالبة لحساب ' || v_acc.name_ar, v_base_currency, 1, 0
    );
  END IF;

  UPDATE public.journal_entries SET status = 'posted' WHERE id = v_je_id;

  PERFORM public.audit_write(
    'fx_revaluation_posted',
    'journal_entry',
    v_je_id,
    p_company_id,
    jsonb_build_object(
      'account_id', p_account_id,
      'branch_id', v_branch_id,
      'closing_rate', p_closing_rate,
      'operator', v_eff_operator,
      'foreign_balance', v_cur_foreign_balance,
      'previous_base_balance', v_cur_base_balance,
      'new_base_balance', v_target_base_balance,
      'difference', v_diff,
      'journal_entry_id', v_je_id
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'journal_entry_id', v_je_id,
    'operator', v_eff_operator,
    'branch_id', v_branch_id,
    'foreign_balance', v_cur_foreign_balance,
    'previous_base_balance', v_cur_base_balance,
    'new_base_balance', v_target_base_balance,
    'difference', v_diff
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_revalue_foreign_currency(uuid, uuid, numeric, text, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_revalue_foreign_currency(uuid, uuid, numeric, text, date, uuid) TO authenticated, service_role;

-- 5. get_currency_diffs_report (fix CNY default operator & align opening-carryforward exclusion)
CREATE OR REPLACE FUNCTION public.get_currency_diffs_report(p_company_id uuid, p_branch_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, name text, currency_code text, balance numeric, unrealized_gain numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_base_currency text;
BEGIN
  PERFORM public.fn_assert_company_access(p_company_id);
  p_branch_id := public.fn_resolve_authorized_branch(p_company_id, p_branch_id);
  SELECT UPPER(TRIM(COALESCE(NULLIF(c.base_currency, ''), 'SAR')))
  INTO v_base_currency
  FROM public.companies c
  WHERE c.id = p_company_id
  LIMIT 1;
  v_base_currency := COALESCE(v_base_currency, 'SAR');

  RETURN QUERY
  WITH latest_rates AS (
    SELECT DISTINCT ON (UPPER(TRIM(er.currency_code)))
      UPPER(TRIM(er.currency_code)) AS currency_code,
      er.rate_to_base
    FROM public.exchange_rates er
    WHERE er.company_id = p_company_id
    ORDER BY UPPER(TRIM(er.currency_code)), er.effective_date DESC NULLS LAST, er.created_at DESC NULLS LAST
  ),
  foreign_accounts AS (
    SELECT a.id, a.name_ar, UPPER(TRIM(a.currency_code)) AS currency_code
    FROM public.accounts a
    WHERE a.company_id = p_company_id
      AND a.deleted_at IS NULL
      AND a.currency_code IS NOT NULL
      AND UPPER(TRIM(a.currency_code)) <> v_base_currency
  ),
  line_aggs AS (
    SELECT
      jel.account_id,
      SUM(
        CASE
          WHEN COALESCE(je.reference_type, '') = 'fx_revaluation' THEN 0
          ELSE (
            CASE WHEN COALESCE(jel.debit_amount, 0) >= COALESCE(jel.credit_amount, 0) THEN 1 ELSE -1 END *
            CASE
              WHEN COALESCE(jel.foreign_amount, 0) > 0 THEN jel.foreign_amount
              WHEN COALESCE(jel.exchange_rate, 1) > 0 AND COALESCE(jel.exchange_rate, 1) <> 1 THEN
                CASE
                  WHEN COALESCE(sc.exchange_operator, CASE WHEN fa.currency_code = 'YER' THEN 'divide' ELSE 'multiply' END) = 'divide'
                    THEN ABS(COALESCE(jel.debit_amount, 0) - COALESCE(jel.credit_amount, 0)) *
                         CASE WHEN jel.exchange_rate < 1 THEN 1.0 / jel.exchange_rate ELSE jel.exchange_rate END
                  ELSE ABS(COALESCE(jel.debit_amount, 0) - COALESCE(jel.credit_amount, 0)) / jel.exchange_rate
                END
              ELSE ABS(COALESCE(jel.debit_amount, 0) - COALESCE(jel.credit_amount, 0))
            END
          )
        END
      ) AS foreign_balance,
      SUM(COALESCE(jel.debit_amount, 0) - COALESCE(jel.credit_amount, 0)) AS book_value_base
    FROM public.journal_entry_lines jel
    JOIN public.journal_entries je ON je.id = jel.journal_entry_id
    JOIN foreign_accounts fa ON fa.id = jel.account_id
    LEFT JOIN public.supported_currencies sc ON UPPER(TRIM(sc.code)) = fa.currency_code
    WHERE jel.company_id = p_company_id
      AND jel.deleted_at IS NULL
      AND je.status = 'posted'
      AND je.deleted_at IS NULL
      AND NOT (je.reference_type = 'opening' AND COALESCE(je.description, '') LIKE '%ترحيل إقفال%')
      AND (p_branch_id IS NULL OR COALESCE(jel.branch_id, je.branch_id) = p_branch_id)
    GROUP BY jel.account_id
  )
  SELECT
    fa.id,
    fa.name_ar AS name,
    fa.currency_code,
    COALESCE(la.foreign_balance, 0)::numeric(14,2) AS balance,
    CASE
      WHEN lr.rate_to_base IS NOT NULL AND lr.rate_to_base > 0 THEN
        ROUND(
          (CASE
            WHEN COALESCE(la.foreign_balance, 0) >= 0
              THEN public.fn_to_base_amount(fa.currency_code, COALESCE(la.foreign_balance, 0), lr.rate_to_base, v_base_currency)
            ELSE -public.fn_to_base_amount(fa.currency_code, ABS(COALESCE(la.foreign_balance, 0)), lr.rate_to_base, v_base_currency)
          END) - COALESCE(la.book_value_base, 0),
          2
        )
      ELSE 0::numeric
    END AS unrealized_gain
  FROM foreign_accounts fa
  LEFT JOIN line_aggs la ON la.account_id = fa.id
  LEFT JOIN latest_rates lr ON lr.currency_code = fa.currency_code
  ORDER BY fa.currency_code, fa.name_ar;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_currency_diffs_report(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_currency_diffs_report(uuid, uuid) TO authenticated, service_role;

-- 6. get_cross_branch_product_stock (fix b.name_ar/b.deleted_at 42703 crash + available qty + visibility)
CREATE OR REPLACE FUNCTION public.get_cross_branch_product_stock(
  p_company_id uuid,
  p_product_ids uuid[],
  p_exclude_branch_id uuid DEFAULT NULL::uuid
)
 RETURNS TABLE(
   product_id uuid,
   branch_id uuid,
   branch_name text,
   warehouse_id uuid,
   warehouse_name text,
   available_quantity numeric
 )
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_has_all boolean;
  v_allowed uuid[];
BEGIN
  PERFORM public.fn_assert_company_access(p_company_id);
  v_has_all := public.fn_has_all_branch_access(p_company_id);
  SELECT COALESCE(array_agg(b_id), ARRAY[]::uuid[])
  INTO v_allowed
  FROM public.fn_auth_allowed_branches() AS b_id;

  RETURN QUERY
  SELECT
    ps.product_id,
    w.branch_id,
    b.name::text AS branch_name,
    w.id AS warehouse_id,
    w.name_ar::text AS warehouse_name,
    GREATEST(
      COALESCE(ps.quantity, 0)
        - GREATEST(0, COALESCE(ps.reserved_quantity, 0))
        - GREATEST(0, COALESCE(ps.damaged_quantity, 0)),
      0
    )::numeric AS available_quantity
  FROM public.product_stock ps
  JOIN public.warehouses w ON w.id = ps.warehouse_id AND w.deleted_at IS NULL
  JOIN public.branches b ON b.id = w.branch_id AND b.status = 'active'
  WHERE ps.company_id = p_company_id
    AND ps.product_id = ANY(p_product_ids)
    AND GREATEST(
      COALESCE(ps.quantity, 0)
        - GREATEST(0, COALESCE(ps.reserved_quantity, 0))
        - GREATEST(0, COALESCE(ps.damaged_quantity, 0)),
      0
    ) > 0
    AND (p_exclude_branch_id IS NULL OR w.branch_id <> p_exclude_branch_id)
    AND (
      v_has_all
      OR w.branch_id = ANY(v_allowed)
      OR EXISTS (
        SELECT 1
        FROM public.branch_visibility_members bm_me
        JOIN public.branch_visibility_members bm_target ON bm_target.group_id = bm_me.group_id
        WHERE bm_me.company_id = p_company_id
          AND bm_me.branch_id = ANY(v_allowed)
          AND bm_target.branch_id = w.branch_id
      )
    )
  ORDER BY ps.product_id, available_quantity DESC;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_cross_branch_product_stock(uuid, uuid[], uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_cross_branch_product_stock(uuid, uuid[], uuid) TO authenticated, service_role;

-- 7. get_dead_stock (fix 37x-123x Cartesian Join inflation + SECURITY DEFINER + branch isolation)
CREATE OR REPLACE FUNCTION public.get_dead_stock(
  p_company_id uuid,
  days_threshold integer DEFAULT 90,
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
 RETURNS TABLE(
   id uuid,
   name_ar text,
   sku text,
   part_number text,
   stock_quantity integer,
   cost_price numeric,
   total_value numeric,
   last_sale_date date,
   days_since_last_sale integer
 )
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_branch_id uuid;
  v_threshold integer := GREATEST(COALESCE(days_threshold, 90), 1);
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
BEGIN
  PERFORM public.fn_assert_company_access(p_company_id);
  v_branch_id := public.fn_resolve_authorized_branch(p_company_id, NULL);

  RETURN QUERY
  WITH stock_by_prod AS (
    SELECT
      ps.product_id,
      SUM(GREATEST(COALESCE(ps.quantity, 0), 0)) AS total_qty
    FROM public.product_stock ps
    JOIN public.warehouses w ON w.id = ps.warehouse_id AND w.deleted_at IS NULL
    WHERE ps.company_id = p_company_id
      AND (v_branch_id IS NULL OR w.branch_id = v_branch_id)
    GROUP BY ps.product_id
    HAVING SUM(GREATEST(COALESCE(ps.quantity, 0), 0)) > 0
  ),
  last_sale_by_prod AS (
    SELECT
      ii.product_id,
      MAX(inv.issue_date) AS last_sale_date
    FROM public.invoice_items ii
    JOIN public.invoices inv ON inv.id = ii.invoice_id
    WHERE inv.company_id = p_company_id
      AND ii.company_id = p_company_id
      AND inv.type = 'sale'
      AND inv.status IN ('posted', 'paid', 'partially_paid', 'confirmed', 'approved')
      AND inv.deleted_at IS NULL
      AND (v_branch_id IS NULL OR inv.branch_id = v_branch_id)
    GROUP BY ii.product_id
  )
  SELECT
    p.id,
    p.name_ar::text,
    p.sku::text,
    p.part_number::text,
    ROUND(sp.total_qty)::integer AS stock_quantity,
    COALESCE(NULLIF(p.cost_price, 0), p.purchase_price, 0)::numeric AS cost_price,
    ROUND(sp.total_qty * COALESCE(NULLIF(p.cost_price, 0), p.purchase_price, 0), 2)::numeric AS total_value,
    ls.last_sale_date,
    CASE
      WHEN ls.last_sale_date IS NOT NULL THEN (CURRENT_DATE - ls.last_sale_date)::integer
      ELSE NULL::integer
    END AS days_since_last_sale
  FROM stock_by_prod sp
  JOIN public.products p ON p.id = sp.product_id
  LEFT JOIN last_sale_by_prod ls ON ls.product_id = sp.product_id
  WHERE p.company_id = p_company_id
    AND p.deleted_at IS NULL
    AND p.status = 'active'
    AND COALESCE(p.item_type, 'stock') <> 'service'
    AND (ls.last_sale_date IS NULL OR (CURRENT_DATE - ls.last_sale_date) >= v_threshold)
  ORDER BY (sp.total_qty * COALESCE(NULLIF(p.cost_price, 0), p.purchase_price, 0)) DESC, p.name_ar
  LIMIT v_limit OFFSET v_offset;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_dead_stock(uuid, integer, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dead_stock(uuid, integer, integer, integer) TO authenticated, service_role;

-- 8. fn_get_inventory_intelligence_summary (fix 'partial' -> 'partially_paid' + true reorder_alert_total_count)
CREATE OR REPLACE FUNCTION public.fn_get_inventory_intelligence_summary(
  p_company_id uuid,
  p_lookback_days integer DEFAULT 365,
  p_branch_id uuid DEFAULT NULL::uuid
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_main_branch_id uuid;
  v_base_currency text := 'SAR';
  v_days integer := LEAST(GREATEST(COALESCE(p_lookback_days, 365), 30), 730);
  v_branches jsonb;
  v_totals jsonb;
  v_top_alerts jsonb;
  v_open_pos jsonb;
  v_pending_transfers jsonb;
BEGIN
  p_branch_id := public.fn_resolve_authorized_branch(p_company_id, p_branch_id);
  PERFORM public.fn_assert_company_access(p_company_id);
  SELECT COALESCE(NULLIF(trim(c.base_currency), ''), 'SAR') INTO v_base_currency FROM public.companies c WHERE c.id = p_company_id;
  SELECT id INTO v_main_branch_id FROM public.branches WHERE company_id = p_company_id AND is_main = true LIMIT 1;

  SELECT COALESCE(jsonb_agg(b_row ORDER BY b_row.is_main DESC, b_row.name), '[]'::jsonb) INTO v_branches
  FROM (
    SELECT b.id, b.name, b.code, b.is_main,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id', w.id, 'name_ar', w.name_ar, 'is_primary', w.is_primary))
        FROM public.warehouses w WHERE w.company_id = p_company_id AND w.branch_id = b.id AND w.deleted_at IS NULL), '[]'::jsonb) AS warehouses
    FROM public.branches b WHERE b.company_id = p_company_id AND b.status = 'active'
  ) b_row;

  WITH stock_by_prod AS (
    SELECT ps.product_id,
      SUM(COALESCE(ps.quantity, 0)) AS total_qty,
      SUM(GREATEST(COALESCE(ps.quantity, 0) - GREATEST(0, COALESCE(ps.reserved_quantity, 0)) - GREATEST(0, COALESCE(ps.damaged_quantity, 0)), 0)) AS avail_qty,
      SUM(GREATEST(COALESCE(ps.quantity, 0), 0) * COALESCE(NULLIF(ps.weighted_avg_cost, 0), p.cost_price, p.purchase_price, 0)) AS stock_cost
    FROM public.product_stock ps
    JOIN public.warehouses w ON w.id = ps.warehouse_id AND w.deleted_at IS NULL
    JOIN public.products p ON p.id = ps.product_id AND p.company_id = p_company_id AND p.deleted_at IS NULL
    WHERE ps.company_id = p_company_id AND (p_branch_id IS NULL OR w.branch_id = p_branch_id)
    GROUP BY ps.product_id
  ),
  sales_by_prod AS (
    SELECT ii.product_id,
      SUM(CASE WHEN i.type = 'sale' THEN ii.quantity ELSE -ii.quantity END) AS net_qty,
      SUM(CASE WHEN i.type = 'sale' THEN 1 ELSE -1 END * public.fn_to_base_amount(i.currency_code, ii.total, i.exchange_rate, v_base_currency)) AS net_rev
    FROM public.invoice_items ii
    JOIN public.invoices i ON i.id = ii.invoice_id
    WHERE i.company_id = p_company_id AND ii.company_id = p_company_id AND i.deleted_at IS NULL
      AND i.type IN ('sale', 'sale_return', 'sales_return', 'return_sale')
      AND i.status IN ('posted', 'paid', 'partially_paid', 'confirmed', 'approved')
      AND NOT EXISTS (SELECT 1 FROM public.parties pt_x WHERE pt_x.id = i.party_id AND pt_x.party_category <> 'external')
      AND i.issue_date >= (CURRENT_DATE - v_days)
      AND (p_branch_id IS NULL OR COALESCE(i.branch_id, v_main_branch_id) = p_branch_id)
    GROUP BY ii.product_id
  ),
  prod_summary AS (
    SELECT p.id, p.name_ar, p.sku, p.part_number, COALESCE(p.min_stock_level, 0) AS min_stock_level,
      COALESCE(sp.total_qty, 0) AS total_qty, COALESCE(sp.avail_qty, 0) AS avail_qty,
      COALESCE(sp.stock_cost, 0) AS stock_cost, COALESCE(sl.net_qty, 0) AS net_qty_lookback,
      COALESCE(sl.net_rev, 0) AS net_rev_lookback
    FROM public.products p
    LEFT JOIN stock_by_prod sp ON sp.product_id = p.id
    LEFT JOIN sales_by_prod sl ON sl.product_id = p.id
    WHERE p.company_id = p_company_id AND p.deleted_at IS NULL AND COALESCE(p.item_type, 'stock') <> 'service'
  )
  SELECT
    jsonb_build_object(
      'total_products', count(*),
      'in_stock_count', count(*) FILTER (WHERE avail_qty > 0),
      'out_of_stock_count', count(*) FILTER (WHERE avail_qty <= 0),
      'low_stock_count', count(*) FILTER (WHERE avail_qty > 0 AND min_stock_level > 0 AND avail_qty <= min_stock_level),
      'negative_stock_count', count(*) FILTER (WHERE total_qty < 0),
      'reorder_alert_total_count', count(*) FILTER (WHERE net_qty_lookback > 0 AND (avail_qty <= 0 OR (min_stock_level > 0 AND avail_qty <= min_stock_level))),
      'total_stock_cost', ROUND(COALESCE(SUM(stock_cost), 0), 2),
      'net_revenue_lookback', ROUND(COALESCE(SUM(net_rev_lookback), 0), 2),
      'active_sold_products', count(*) FILTER (WHERE net_qty_lookback > 0),
      'base_currency', v_base_currency
    ),
    COALESCE((
      SELECT jsonb_agg(row_to_json(a)) FROM (
        SELECT ps.id AS product_id, ps.name_ar, ps.sku, ps.part_number, ps.avail_qty, ps.min_stock_level,
               ps.net_qty_lookback, ROUND(ps.net_rev_lookback, 2) AS net_rev_lookback
        FROM prod_summary ps
        WHERE ps.net_qty_lookback > 0 AND (ps.avail_qty <= 0 OR (ps.min_stock_level > 0 AND ps.avail_qty <= ps.min_stock_level))
        ORDER BY ps.net_rev_lookback DESC, ps.net_qty_lookback DESC LIMIT 25
      ) a
    ), '[]'::jsonb)
  INTO v_totals, v_top_alerts FROM prod_summary;

  SELECT COALESCE(jsonb_agg(row_to_json(po_row)), '[]'::jsonb) INTO v_open_pos FROM (
    SELECT poi.product_id, SUM(GREATEST(poi.quantity - COALESCE(poi.received_quantity, 0), 0)) AS open_qty, MIN(po.expected_delivery_date) AS earliest_eta
    FROM public.prc_purchase_order_items poi JOIN public.prc_purchase_orders po ON po.po_id = poi.po_id
    WHERE po.company_id = p_company_id AND po.status IN ('draft', 'sent', 'approved', 'partially_received')
    GROUP BY poi.product_id HAVING SUM(GREATEST(poi.quantity - COALESCE(poi.received_quantity, 0), 0)) > 0
    ORDER BY MIN(po.expected_delivery_date) ASC NULLS LAST, SUM(GREATEST(poi.quantity - COALESCE(poi.received_quantity, 0), 0)) DESC LIMIT 200
  ) po_row;

  SELECT COALESCE(jsonb_agg(row_to_json(tr_row)), '[]'::jsonb) INTO v_pending_transfers FROM (
    SELECT sti.product_id, wf.branch_id AS from_branch_id, wt.branch_id AS to_branch_id, SUM(GREATEST(COALESCE(sti.quantity, 0), 0)) AS quantity
    FROM public.stock_transfer_items sti
    JOIN public.stock_transfers st ON st.id = sti.transfer_id
    JOIN public.warehouses wf ON wf.id = st.from_warehouse_id
    JOIN public.warehouses wt ON wt.id = st.to_warehouse_id
    WHERE st.company_id = p_company_id AND st.status = 'pending' AND st.reversed_at IS NULL
      AND (p_branch_id IS NULL OR wf.branch_id = p_branch_id OR wt.branch_id = p_branch_id)
    GROUP BY sti.product_id, wf.branch_id, wt.branch_id
    ORDER BY SUM(GREATEST(COALESCE(sti.quantity, 0), 0)) DESC LIMIT 200
  ) tr_row;

  RETURN jsonb_build_object(
    'generated_at', now(),
    'lookback_days', v_days,
    'branch_id', p_branch_id,
    'base_currency', v_base_currency,
    'branches', v_branches,
    'totals', v_totals,
    'top_alerts', v_top_alerts,
    'open_pos', v_open_pos,
    'pending_transfers', v_pending_transfers
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_get_inventory_intelligence_summary(uuid, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_get_inventory_intelligence_summary(uuid, integer, uuid) TO authenticated, service_role;

-- 9. New RPC: get_inventory_margin_alerts (full-catalog server-side margin & loss analysis)
DROP FUNCTION IF EXISTS public.get_inventory_margin_alerts(uuid, numeric, integer, integer, uuid);

CREATE OR REPLACE FUNCTION public.get_inventory_margin_alerts(
  p_company_id uuid,
  p_min_margin_pct numeric DEFAULT 10,
  p_limit integer DEFAULT 80,
  p_offset integer DEFAULT 0,
  p_branch_id uuid DEFAULT NULL::uuid
)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_branch_id uuid;
  v_min_pct numeric := GREATEST(COALESCE(p_min_margin_pct, 10), 0);
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 80), 1), 200);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
  v_total_alerts bigint := 0;
  v_loss_count bigint := 0;
  v_breakeven_count bigint := 0;
  v_low_margin_count bigint := 0;
  v_items jsonb := '[]'::jsonb;
BEGIN
  PERFORM public.fn_assert_company_access(p_company_id);
  v_branch_id := public.fn_resolve_authorized_branch(p_company_id, p_branch_id);

  WITH scored AS (
    SELECT
      p.id,
      COALESCE(p.sku, '—') AS sku,
      p.part_number,
      p.name_ar,
      p.brand,
      COALESCE(NULLIF(p.cost_price, 0), p.purchase_price, 0)::numeric AS cost_price,
      COALESCE(p.sale_price, 0)::numeric AS sale_price,
      ROUND(COALESCE(p.sale_price, 0) - COALESCE(NULLIF(p.cost_price, 0), p.purchase_price, 0), 2) AS profit_per_unit,
      CASE
        WHEN COALESCE(p.sale_price, 0) <= 0 THEN -100::numeric
        ELSE ROUND(
          ((COALESCE(p.sale_price, 0) - COALESCE(NULLIF(p.cost_price, 0), p.purchase_price, 0)) / p.sale_price) * 100,
          1
        )
      END AS margin_pct,
      CASE
        WHEN COALESCE(p.sale_price, 0) <= 0 OR COALESCE(p.sale_price, 0) < COALESCE(NULLIF(p.cost_price, 0), p.purchase_price, 0)
          THEN 'loss'
        WHEN COALESCE(p.sale_price, 0) = COALESCE(NULLIF(p.cost_price, 0), p.purchase_price, 0)
          THEN 'breakeven'
        WHEN (((COALESCE(p.sale_price, 0) - COALESCE(NULLIF(p.cost_price, 0), p.purchase_price, 0)) / p.sale_price) * 100) < v_min_pct
          THEN 'low_margin'
        ELSE 'healthy'
      END AS severity
    FROM public.products p
    WHERE p.company_id = p_company_id
      AND p.deleted_at IS NULL
      AND p.status = 'active'
      AND COALESCE(p.item_type, 'stock') <> 'service'
      AND COALESCE(NULLIF(p.cost_price, 0), p.purchase_price, 0) > 0
      AND (
        v_branch_id IS NULL
        OR EXISTS (
          SELECT 1
          FROM public.product_stock ps
          JOIN public.warehouses w ON w.id = ps.warehouse_id AND w.deleted_at IS NULL
          WHERE ps.company_id = p_company_id
            AND ps.product_id = p.id
            AND w.branch_id = v_branch_id
            AND COALESCE(ps.quantity, 0) > 0
        )
      )
  ),
  alerts AS (
    SELECT * FROM scored WHERE severity <> 'healthy'
  )
  SELECT
    count(*),
    count(*) FILTER (WHERE severity = 'loss'),
    count(*) FILTER (WHERE severity = 'breakeven'),
    count(*) FILTER (WHERE severity = 'low_margin'),
    COALESCE((
      SELECT jsonb_agg(row_to_json(r))
      FROM (
        SELECT
          a.id,
          a.sku,
          a.part_number,
          a.name_ar,
          a.brand,
          a.cost_price,
          a.sale_price,
          a.profit_per_unit,
          a.margin_pct,
          a.severity
        FROM alerts a
        ORDER BY
          CASE a.severity WHEN 'loss' THEN 0 WHEN 'breakeven' THEN 1 ELSE 2 END,
          a.margin_pct ASC,
          a.profit_per_unit ASC
        LIMIT v_limit OFFSET v_offset
      ) r
    ), '[]'::jsonb)
  INTO v_total_alerts, v_loss_count, v_breakeven_count, v_low_margin_count, v_items
  FROM alerts;

  RETURN jsonb_build_object(
    'total_alerts', v_total_alerts,
    'loss_count', v_loss_count,
    'breakeven_count', v_breakeven_count,
    'low_margin_count', v_low_margin_count,
    'min_margin_pct', v_min_pct,
    'items', v_items
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_inventory_margin_alerts(uuid, numeric, integer, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_inventory_margin_alerts(uuid, numeric, integer, integer, uuid) TO authenticated, service_role;
