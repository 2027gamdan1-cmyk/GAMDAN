-- ============================================================================
-- Migration: 20261220080000_fx_revaluation_hardening_and_diffs_accuracy.sql
-- Purpose (Phase 3.1 FX Revaluation Hardening & Diffs Accuracy):
--   1. Harden public.fn_revalue_foreign_currency:
--      - Enforce centralized write-role guard (owner/admin/manager/accountant).
--      - Auto-correct YER operator to 'divide' when closing rate > 1.
--      - Scope ledger aggregation to je.entry_date <= p_period_date.
--      - Exclude fx_revaluation lines from foreign_balance so repeated
--        revaluations never distort the underlying foreign currency balance.
--      - Resolve branch_id from public.cashboxes before falling back to main.
--   2. Fix public.get_currency_diffs_report:
--      - Exclude fx_revaluation lines from foreign_balance calculation.
--      - Preserve sign properly when valuing negative foreign balances.
--   3. Explicit least-privilege REVOKE/GRANT on both RPCs. Zero signature changes.
-- ============================================================================

-- 1. fn_revalue_foreign_currency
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

  SELECT base_currency INTO v_base_currency FROM public.companies WHERE id = p_company_id;
  v_base_currency := UPPER(TRIM(COALESCE(NULLIF(v_base_currency, ''), 'SAR')));

  SELECT * INTO v_acc
  FROM public.accounts
  WHERE id = p_account_id AND company_id = p_company_id AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'account_not_found: الحساب غير موجود';
  END IF;

  IF v_acc.currency_code IS NULL OR UPPER(TRIM(v_acc.currency_code)) = v_base_currency THEN
    RAISE EXCEPTION 'base_currency_account: لا يمكن إعادة تقييم حساب بالعملة الأساسية (%)', v_base_currency;
  END IF;

  -- Prevent accidental YER * 440 explosion when caller leaves default 'multiply'
  v_eff_operator := LOWER(TRIM(COALESCE(p_operator, 'multiply')));
  IF UPPER(TRIM(v_acc.currency_code)) = 'YER' AND p_closing_rate > 1 THEN
    v_eff_operator := 'divide';
  ELSIF UPPER(TRIM(v_acc.currency_code)) = 'YER' AND p_closing_rate <= 1 THEN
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
        WHEN jel.debit_amount > 0 THEN COALESCE(jel.foreign_amount, 0)
        ELSE -COALESCE(jel.foreign_amount, 0)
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

  SELECT cb.branch_id INTO v_branch_id
  FROM public.cashboxes cb
  WHERE cb.account_id = p_account_id
    AND cb.company_id = p_company_id
    AND cb.branch_id IS NOT NULL
  LIMIT 1;

  IF v_branch_id IS NULL THEN
    SELECT id INTO v_branch_id
    FROM public.branches
    WHERE company_id = p_company_id AND is_main = true
    LIMIT 1;
  END IF;

  v_current_user_id := COALESCE(auth.uid(), p_created_by);

  PERFORM set_config('app.rpc_authorized', 'true', true);

  INSERT INTO public.journal_entries (
    company_id, branch_id, fiscal_year_id, entry_date, description,
    reference_type, reference_id, status, created_by
  )
  VALUES (
    p_company_id, v_branch_id, v_fy_id, p_period_date,
    'إعادة تقييم فروق عملة لحساب ' || v_acc.name_ar || ' بسعر ' || p_closing_rate || ' ' || v_acc.currency_code,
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
    'foreign_balance', v_cur_foreign_balance,
    'previous_base_balance', v_cur_base_balance,
    'new_base_balance', v_target_base_balance,
    'difference', v_diff
  );
END;
$function$;

-- 2. get_currency_diffs_report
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
                  WHEN COALESCE(sc.exchange_operator, CASE WHEN fa.currency_code IN ('YER', 'CNY') THEN 'divide' ELSE 'multiply' END) = 'divide'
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

-- 3. Explicit least-privilege grants
REVOKE ALL ON FUNCTION public.fn_revalue_foreign_currency(uuid, uuid, numeric, text, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_revalue_foreign_currency(uuid, uuid, numeric, text, date, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_currency_diffs_report(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_currency_diffs_report(uuid, uuid) TO authenticated, service_role;
