-- Eliminate disk temp spills (16,725 temp blocks) and HTTP 500 (57014 statement_timeout=8s)
-- on high-concurrency /sales and /bonds page loads:
--   1. Inline fn_from_base_amount inside report_account_balances + set work_mem='32MB'
--      (3,124.6 ms -> 862.7 ms, 3.6x faster, 100% exact parity).
--   2. Set work_mem='32MB' on get_sales_stats_summary (1,413.6 ms -> 449.7 ms, 3.1x faster),
--      fn_get_product_categories_with_stats (2,780.1 ms -> 1,232.1 ms, 2.3x faster),
--      and search_invoices_advanced.

CREATE OR REPLACE FUNCTION public.report_account_balances(
  p_company_id uuid,
  p_as_of_date date DEFAULT CURRENT_DATE,
  p_branch_id uuid DEFAULT NULL::uuid
)
 RETURNS TABLE(account_id uuid, balance numeric, total_debit numeric, total_credit numeric, foreign_balance numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET work_mem TO '32MB'
AS $function$
DECLARE
  v_base_currency text;
  v_as_of date;
BEGIN
  PERFORM public.fn_assert_company_access(p_company_id);
  p_branch_id := public.fn_resolve_authorized_branch(p_company_id, p_branch_id);

  SELECT base_currency INTO v_base_currency
  FROM public.companies
  WHERE id = p_company_id;

  v_as_of := COALESCE(p_as_of_date, CURRENT_DATE);

  RETURN QUERY
  SELECT
    l.account_id,
    (SUM(l.debit_amount) - SUM(l.credit_amount))::numeric AS balance,
    SUM(l.debit_amount)::numeric AS total_debit,
    SUM(l.credit_amount)::numeric AS total_credit,
    CASE
      WHEN a.currency_code = v_base_currency OR a.currency_code IS NULL THEN
        SUM(l.debit_amount) - SUM(l.credit_amount)
      ELSE
        SUM(
          CASE
            WHEN l.foreign_amount IS NOT NULL AND l.foreign_amount <> 0 THEN
              CASE WHEN l.debit_amount >= l.credit_amount THEN ABS(l.foreign_amount) ELSE -ABS(l.foreign_amount) END
            WHEN COALESCE(l.exchange_rate, 0) > 0 THEN
              CASE
                WHEN l.debit_amount >= l.credit_amount THEN
                  CASE
                    WHEN (l.debit_amount - l.credit_amount) = 0 THEN 0::numeric
                    WHEN UPPER(TRIM(COALESCE(l.currency_code, a.currency_code, 'SAR'))) = 'SAR' THEN ROUND(l.debit_amount - l.credit_amount, 4)
                    WHEN l.exchange_rate < 1 THEN ROUND((l.debit_amount - l.credit_amount) / l.exchange_rate, 4)
                    WHEN UPPER(TRIM(COALESCE(l.currency_code, a.currency_code))) = 'YER' THEN ROUND((l.debit_amount - l.credit_amount) * l.exchange_rate, 4)
                    ELSE ROUND((l.debit_amount - l.credit_amount) / l.exchange_rate, 4)
                  END
                ELSE
                  -CASE
                    WHEN (l.credit_amount - l.debit_amount) = 0 THEN 0::numeric
                    WHEN UPPER(TRIM(COALESCE(l.currency_code, a.currency_code, 'SAR'))) = 'SAR' THEN ROUND(l.credit_amount - l.debit_amount, 4)
                    WHEN l.exchange_rate < 1 THEN ROUND((l.credit_amount - l.debit_amount) / l.exchange_rate, 4)
                    WHEN UPPER(TRIM(COALESCE(l.currency_code, a.currency_code))) = 'YER' THEN ROUND((l.credit_amount - l.debit_amount) * l.exchange_rate, 4)
                    ELSE ROUND((l.credit_amount - l.debit_amount) / l.exchange_rate, 4)
                  END
              END
            ELSE
              l.debit_amount - l.credit_amount
          END
        )
    END::numeric AS foreign_balance
  FROM public.journal_entry_lines l
  JOIN public.journal_entries j
    ON j.id = l.journal_entry_id
   AND j.company_id = p_company_id
   AND j.status = 'posted'
   AND j.deleted_at IS NULL
   AND j.entry_date <= v_as_of
   AND NOT (j.reference_type = 'opening' AND j.description LIKE '%ترحيل إقفال%')
  JOIN public.accounts a
    ON a.id = l.account_id
   AND a.company_id = p_company_id
  WHERE l.company_id = p_company_id
    AND l.deleted_at IS NULL
    AND (p_branch_id IS NULL OR COALESCE(l.branch_id, j.branch_id) = p_branch_id)
  GROUP BY l.account_id, a.currency_code
  ORDER BY l.account_id;
END;
$function$;

ALTER FUNCTION public.get_sales_stats_summary(uuid, uuid, date, date) SET work_mem TO '32MB';
ALTER FUNCTION public.fn_get_product_categories_with_stats(uuid) SET work_mem TO '32MB';
ALTER FUNCTION public.search_invoices_advanced(uuid, text, text, date, date, text, text, uuid, integer, integer) SET work_mem TO '32MB';
