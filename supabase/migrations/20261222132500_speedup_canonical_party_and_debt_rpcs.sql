-- Speed up canonical party balance engine and debt follow-up dashboard
-- Root cause of intermittent HTTP 500 (57014 statement_timeout=8s):
--   1. fn_canonical_party_currency_balances called SQL helpers fn_from_base_amount /
--      fn_to_base_amount (marked SET search_path, which blocks Postgres inlining) per row.
--   2. scoped_jel used a UNION ALL that scanned journal_entry_lines twice when p_branch_id
--      was provided, even though only 88 rows have branch_id IS NULL.
--   3. get_debt_followup_dashboard lacked work_mem='32MB', called fn_from_base_amount per row,
--      and aggregated promises/messages/activities across all parties instead of the top N.
-- Verified 100% row-by-row parity (cur_b1, cur_all, bal_b1, debt_b1) with 2.8x-5.6x speedup.

CREATE OR REPLACE FUNCTION public.fn_canonical_party_currency_balances(
  p_company_id uuid,
  p_branch_id uuid DEFAULT NULL::uuid
)
 RETURNS TABLE(
   party_id uuid,
   party_type text,
   is_collectible boolean,
   currency_code text,
   currency_balance numeric,
   base_balance numeric,
   transaction_count integer,
   last_activity_date date
 )
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET work_mem TO '32MB'
AS $function$
DECLARE
  v_target_branch uuid;
  v_base_currency text := 'SAR';
  v_today_aden date := (timezone('Asia/Aden', now()))::date;
BEGIN
  PERFORM public.fn_assert_company_access(p_company_id);
  v_target_branch := public.fn_resolve_authorized_branch(p_company_id, p_branch_id);

  SELECT UPPER(COALESCE(NULLIF(TRIM(c.base_currency), ''), 'SAR'))
    INTO v_base_currency
    FROM public.companies c
   WHERE c.id = p_company_id
   LIMIT 1;
  v_base_currency := COALESCE(v_base_currency, 'SAR');

  RETURN QUERY
  WITH latest_rates AS MATERIALIZED (
    SELECT DISTINCT ON (UPPER(TRIM(lr.currency_code)))
      UPPER(TRIM(lr.currency_code)) AS cur,
      lr.rate_to_base
    FROM public.exchange_rates lr
    WHERE lr.company_id = p_company_id
      AND lr.effective_date <= v_today_aden
    ORDER BY UPPER(TRIM(lr.currency_code)), lr.effective_date DESC, lr.created_at DESC
  ),
  excluded_opening AS MATERIALIZED (
    SELECT je_ex.id
    FROM public.journal_entries je_ex
    WHERE je_ex.company_id = p_company_id
      AND je_ex.reference_type = 'opening'
      AND je_ex.deleted_at IS NULL
      AND COALESCE(je_ex.description, '') LIKE '%ترحيل إقفال%'
  ),
  ar_ap_accounts AS MATERIALIZED (
    SELECT a.id
    FROM public.accounts a
    WHERE a.company_id = p_company_id
      AND a.deleted_at IS NULL
      AND (
        a.type IN ('asset', 'liability')
        OR a.code LIKE '121%'
        OR a.code LIKE 'MZ-121%'
        OR a.code LIKE '231%'
        OR a.code LIKE 'MZ-231%'
      )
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
        SELECT 1
        FROM public.cashboxes cb
        WHERE cb.company_id = p_company_id
          AND cb.account_id = a.id
      )
  ),
  journal_by_cur AS (
    SELECT
      jel.party_id,
      UPPER(COALESCE(NULLIF(TRIM(jel.currency_code), ''), v_base_currency)) AS cur,
      SUM(
        CASE
          WHEN UPPER(COALESCE(NULLIF(TRIM(jel.currency_code), ''), v_base_currency)) <> v_base_currency
               AND COALESCE(jel.foreign_amount, 0) <> 0 THEN
            CASE WHEN jel.debit_amount >= jel.credit_amount THEN ABS(jel.foreign_amount) ELSE -ABS(jel.foreign_amount) END
          WHEN UPPER(COALESCE(NULLIF(TRIM(jel.currency_code), ''), v_base_currency)) <> v_base_currency
               AND COALESCE(jel.exchange_rate, 0) > 0 THEN
            CASE
              WHEN jel.debit_amount >= jel.credit_amount THEN
                CASE
                  WHEN (jel.debit_amount - jel.credit_amount) = 0 THEN 0::numeric
                  WHEN UPPER(TRIM(jel.currency_code)) = 'SAR' THEN ROUND(jel.debit_amount - jel.credit_amount, 4)
                  WHEN jel.exchange_rate < 1 THEN ROUND((jel.debit_amount - jel.credit_amount) / jel.exchange_rate, 4)
                  WHEN UPPER(TRIM(jel.currency_code)) = 'YER' THEN ROUND((jel.debit_amount - jel.credit_amount) * jel.exchange_rate, 4)
                  ELSE ROUND((jel.debit_amount - jel.credit_amount) / jel.exchange_rate, 4)
                END
              ELSE
                -CASE
                  WHEN (jel.credit_amount - jel.debit_amount) = 0 THEN 0::numeric
                  WHEN UPPER(TRIM(jel.currency_code)) = 'SAR' THEN ROUND(jel.credit_amount - jel.debit_amount, 4)
                  WHEN jel.exchange_rate < 1 THEN ROUND((jel.credit_amount - jel.debit_amount) / jel.exchange_rate, 4)
                  WHEN UPPER(TRIM(jel.currency_code)) = 'YER' THEN ROUND((jel.credit_amount - jel.debit_amount) * jel.exchange_rate, 4)
                  ELSE ROUND((jel.credit_amount - jel.debit_amount) / jel.exchange_rate, 4)
                END
            END
          ELSE
            jel.debit_amount - jel.credit_amount
        END
      ) AS cur_bal,
      COUNT(*)::integer AS tx_count,
      MAX(je.entry_date) AS last_date
    FROM public.journal_entry_lines jel
    JOIN ar_ap_accounts aa ON aa.id = jel.account_id
    JOIN public.journal_entries je ON je.id = jel.journal_entry_id
    LEFT JOIN public.parties pt_null
      ON v_target_branch IS NOT NULL
     AND jel.branch_id IS NULL
     AND pt_null.id = jel.party_id
     AND pt_null.company_id = p_company_id
     AND pt_null.deleted_at IS NULL
    WHERE jel.company_id = p_company_id
      AND jel.deleted_at IS NULL
      AND jel.party_id IS NOT NULL
      AND je.company_id = p_company_id
      AND je.status = 'posted'
      AND je.deleted_at IS NULL
      AND je.entry_date <= v_today_aden
      AND NOT EXISTS (SELECT 1 FROM excluded_opening eo WHERE eo.id = je.id)
      AND (
        v_target_branch IS NULL
        OR jel.branch_id = v_target_branch
        OR (
          jel.branch_id IS NULL
          AND pt_null.id IS NOT NULL
          AND COALESCE(je.branch_id, pt_null.branch_id) = v_target_branch
        )
      )
    GROUP BY jel.party_id, UPPER(COALESCE(NULLIF(TRIM(jel.currency_code), ''), v_base_currency))
  ),
  opening_by_cur AS (
    SELECT
      ob.party_id,
      UPPER(COALESCE(NULLIF(TRIM(ob.currency_code), ''), v_base_currency)) AS cur,
      SUM(CASE WHEN ob.direction::text = 'debit' THEN ob.amount ELSE -ob.amount END) AS cur_bal,
      0::integer AS tx_count,
      NULL::date AS last_date
    FROM public.party_opening_balances ob
    JOIN public.parties pt ON pt.id = ob.party_id AND pt.company_id = p_company_id AND pt.deleted_at IS NULL
    WHERE ob.company_id = p_company_id
      AND (
        v_target_branch IS NULL
        OR COALESCE(ob.branch_id, pt.branch_id) = v_target_branch
      )
    GROUP BY ob.party_id, UPPER(COALESCE(NULLIF(TRIM(ob.currency_code), ''), v_base_currency))
  ),
  grouped AS (
    SELECT
      m.party_id,
      m.cur,
      ROUND(SUM(m.cur_bal), 2)::numeric(14,2) AS cur_bal,
      SUM(m.tx_count)::integer AS tx_count,
      MAX(m.last_date) AS last_date
    FROM (
      SELECT * FROM journal_by_cur
      UNION ALL
      SELECT * FROM opening_by_cur
    ) m
    GROUP BY m.party_id, m.cur
  )
  SELECT
    g.party_id,
    p.type::text AS party_type,
    COALESCE(p.is_collectible, true) AS is_collectible,
    g.cur AS currency_code,
    g.cur_bal AS currency_balance,
    ROUND(
      CASE
        WHEN g.cur = v_base_currency THEN g.cur_bal
        WHEN g.cur_bal = 0 THEN 0::numeric
        WHEN COALESCE(lr.rate_to_base, 0) <= 0 THEN g.cur_bal
        WHEN g.cur = 'YER' AND v_base_currency = 'SAR' THEN
          CASE
            WHEN lr.rate_to_base > 1 THEN
              CASE WHEN g.cur_bal >= 0 THEN ROUND(g.cur_bal / lr.rate_to_base, 4) ELSE -ROUND(ABS(g.cur_bal) / lr.rate_to_base, 4) END
            ELSE
              CASE WHEN g.cur_bal >= 0 THEN ROUND(g.cur_bal * lr.rate_to_base, 4) ELSE -ROUND(ABS(g.cur_bal) * lr.rate_to_base, 4) END
          END
        ELSE
          CASE WHEN g.cur_bal >= 0 THEN ROUND(g.cur_bal * lr.rate_to_base, 4) ELSE -ROUND(ABS(g.cur_bal) * lr.rate_to_base, 4) END
      END,
      2
    )::numeric(14,2) AS base_balance,
    g.tx_count AS transaction_count,
    g.last_date AS last_activity_date
  FROM grouped g
  JOIN public.parties p ON p.id = g.party_id AND p.company_id = p_company_id AND p.deleted_at IS NULL
  LEFT JOIN latest_rates lr ON lr.cur = g.cur;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_debt_followup_dashboard(
  p_company_id uuid,
  p_due_soon_days integer DEFAULT 7,
  p_critical_days integer DEFAULT 30,
  p_reminder_window_days integer DEFAULT 3,
  p_branch_id uuid DEFAULT NULL::uuid,
  p_limit integer DEFAULT NULL::integer
)
 RETURNS TABLE(
   party_id uuid,
   party_name text,
   party_phone text,
   category text,
   credit_limit numeric,
   currency_code text,
   outstanding_balance numeric,
   overdue_amount numeric,
   oldest_due_date date,
   next_due_date date,
   days_overdue integer,
   classification text,
   reminder_status text,
   last_reminded_at timestamp with time zone,
   last_contact_date timestamp with time zone,
   has_broken_promise boolean,
   pending_promise_count bigint,
   pending_promise_amount numeric,
   pending_promise_date date,
   invoice_count bigint,
   opening_balance numeric,
   escalation_stage text
 )
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET work_mem TO '32MB'
AS $function$
DECLARE
    v_today DATE := CURRENT_DATE;
    v_allowed_branches uuid[];
    v_target_branches uuid[];
    v_claims text := current_setting('request.jwt.claims', true);
    v_is_super boolean;
    v_has_all_branches boolean := false;
    v_stage_call integer;
    v_stage_visit integer;
    v_stage_legal integer;
    v_effective_limit integer;
    v_base_currency text := 'SAR';
BEGIN
    p_branch_id := public.fn_resolve_authorized_branch(p_company_id, p_branch_id);
    PERFORM public.fn_assert_company_access(p_company_id);

    v_effective_limit := COALESCE(p_limit, 100);

    SELECT UPPER(COALESCE(NULLIF(TRIM(c.base_currency), ''), 'SAR'))
      INTO v_base_currency
      FROM public.companies c
     WHERE c.id = p_company_id
     LIMIT 1;
    v_base_currency := COALESCE(v_base_currency, 'SAR');

    SELECT c.stage_call_days, c.stage_visit_days, c.stage_legal_days
      INTO v_stage_call, v_stage_visit, v_stage_legal
      FROM public.debt_followup_config c
     WHERE c.company_id = p_company_id
     LIMIT 1;

    v_stage_call  := COALESCE(v_stage_call, 30);
    v_stage_visit := COALESCE(v_stage_visit, 60);
    v_stage_legal := COALESCE(v_stage_legal, 90);

    v_is_super := public.is_super_admin()
      OR (v_claims IS NOT NULL AND btrim(v_claims) <> '' AND left(btrim(v_claims), 1) = '{' AND (v_claims::jsonb ->> 'role') = 'service_role')
      OR ((v_claims IS NULL OR btrim(v_claims) = '') AND session_user IN ('postgres', 'supabase_admin'));

    SELECT ARRAY_AGG(b) INTO v_allowed_branches FROM public.get_auth_branches(p_company_id) AS b;

    IF v_allowed_branches IS NULL OR ARRAY_LENGTH(v_allowed_branches, 1) = 0 THEN
        IF v_is_super THEN
            SELECT ARRAY_AGG(id) INTO v_allowed_branches FROM public.branches WHERE company_id = p_company_id;
        ELSE
            RETURN;
        END IF;
    END IF;

    IF p_branch_id IS NOT NULL THEN
        IF NOT (p_branch_id = ANY(v_allowed_branches)) AND NOT v_is_super THEN
            RETURN;
        END IF;
        v_target_branches := ARRAY[p_branch_id];
    ELSE
        v_target_branches := v_allowed_branches;
        SELECT (COUNT(*) = (SELECT COUNT(*) FROM public.branches WHERE company_id = p_company_id))
        INTO v_has_all_branches
        FROM unnest(v_allowed_branches);
    END IF;

    RETURN QUERY
    WITH latest_rates AS MATERIALIZED (
        SELECT DISTINCT ON (UPPER(TRIM(er.currency_code)))
               UPPER(TRIM(er.currency_code)) AS cur,
               er.rate_to_base
          FROM public.exchange_rates er
         WHERE er.company_id = p_company_id
           AND er.effective_date <= v_today
         ORDER BY UPPER(TRIM(er.currency_code)), er.effective_date DESC, er.created_at DESC
    ),
    canonical_cur AS MATERIALIZED (
        SELECT *
          FROM public.fn_canonical_party_currency_balances(p_company_id, p_branch_id) cb
         WHERE cb.party_type IN ('customer', 'both')
           AND cb.is_collectible = true
           AND cb.currency_balance > 0
    ),
    invoice_aging AS (
        SELECT i.party_id,
               UPPER(COALESCE(NULLIF(TRIM(i.currency_code), ''), v_base_currency)) AS cur,
               SUM(CASE WHEN i.due_date < v_today
                        THEN GREATEST(0, i.total_amount - COALESCE(i.paid_amount, 0)) ELSE 0 END) AS overdue_base_amount,
               MIN(i.due_date) FILTER (WHERE i.due_date < v_today) AS oldest_due_date,
               MIN(i.due_date) FILTER (WHERE i.due_date >= v_today) AS next_due_date,
               COUNT(*) AS invoice_count
          FROM public.invoices i
         WHERE i.company_id = p_company_id
           AND i.type = 'sale'
           AND COALESCE(LOWER(TRIM(i.payment_method)), 'credit') <> 'cash'
           AND COALESCE(i.invoice_number, '') NOT ILIKE '%-INT'
           AND i.status IN ('posted', 'confirmed', 'partially_paid')
           AND (i.total_amount - COALESCE(i.paid_amount, 0)) > 0
           AND i.deleted_at IS NULL
           AND i.party_id IS NOT NULL
           AND (p_branch_id IS NULL OR i.branch_id = p_branch_id)
           AND (p_branch_id IS NOT NULL OR v_is_super OR v_has_all_branches OR i.branch_id = ANY(v_target_branches))
         GROUP BY i.party_id, UPPER(COALESCE(NULLIF(TRIM(i.currency_code), ''), v_base_currency))
    ),
    opening_balances AS (
        SELECT ob.party_id,
               UPPER(COALESCE(NULLIF(TRIM(ob.currency_code), ''), v_base_currency)) AS cur,
               SUM(CASE WHEN ob.direction = 'debit' THEN ob.amount ELSE -ob.amount END) AS opening_amount
          FROM public.party_opening_balances ob
         WHERE ob.company_id = p_company_id
           AND (p_branch_id IS NULL OR ob.branch_id = p_branch_id)
           AND (p_branch_id IS NOT NULL OR v_is_super OR v_has_all_branches OR ob.branch_id = ANY(v_target_branches))
         GROUP BY ob.party_id, UPPER(COALESCE(NULLIF(TRIM(ob.currency_code), ''), v_base_currency))
    ),
    ranked_candidates AS MATERIALIZED (
        SELECT cb.party_id,
               p.name::TEXT AS party_name,
               p.phone::TEXT AS party_phone,
               COALESCE(pc.name, '---')::TEXT AS category,
               p.credit_limit,
               cb.currency_code,
               cb.currency_balance AS outstanding_balance,
               cb.base_balance AS sort_base_balance,
               CASE
                 WHEN COALESCE(ag.overdue_base_amount, 0) <= 0 THEN 0::numeric
                 WHEN cb.currency_code = v_base_currency THEN ROUND(ag.overdue_base_amount, 2)
                 WHEN COALESCE(lr.rate_to_base, 0) > 0 THEN
                   ROUND(
                     CASE
                       WHEN cb.currency_code = 'SAR' THEN ROUND(ag.overdue_base_amount, 4)
                       WHEN lr.rate_to_base < 1 THEN ROUND(ag.overdue_base_amount / lr.rate_to_base, 4)
                       WHEN cb.currency_code = 'YER' THEN ROUND(ag.overdue_base_amount * lr.rate_to_base, 4)
                       ELSE ROUND(ag.overdue_base_amount / lr.rate_to_base, 4)
                     END,
                     2
                   )
                 ELSE ROUND(ag.overdue_base_amount, 2)
               END AS overdue_amount,
               ag.oldest_due_date,
               ag.next_due_date,
               CASE WHEN ag.oldest_due_date IS NOT NULL THEN (v_today - ag.oldest_due_date) ELSE 0 END AS days_overdue,
               CASE
                   WHEN ag.oldest_due_date IS NOT NULL AND (v_today - ag.oldest_due_date) >= p_critical_days THEN 'critical'
                   WHEN ag.oldest_due_date IS NOT NULL AND ag.oldest_due_date < v_today THEN 'overdue'
                   WHEN ag.next_due_date = v_today THEN 'due_today'
                   WHEN ag.next_due_date IS NOT NULL AND ag.next_due_date <= v_today + p_due_soon_days THEN 'due_soon'
                   ELSE 'current'
               END AS classification,
               COALESCE(ag.invoice_count, 0) AS invoice_count,
               COALESCE(ob.opening_amount, 0) AS opening_balance
          FROM canonical_cur cb
          JOIN public.parties p
            ON p.id = cb.party_id
           AND p.deleted_at IS NULL
          LEFT JOIN public.party_categories pc ON pc.id = p.category_id
          LEFT JOIN latest_rates lr ON lr.cur = cb.currency_code
          LEFT JOIN invoice_aging ag ON ag.party_id = cb.party_id AND ag.cur = cb.currency_code
          LEFT JOIN opening_balances ob ON ob.party_id = cb.party_id AND ob.cur = cb.currency_code
         ORDER BY cb.base_balance DESC NULLS LAST,
                  CASE WHEN ag.oldest_due_date IS NOT NULL THEN (v_today - ag.oldest_due_date) ELSE 0 END DESC NULLS LAST
         LIMIT v_effective_limit
    ),
    candidate_ids AS MATERIALIZED (
        SELECT DISTINCT rc.party_id FROM ranked_candidates rc
    ),
    promises_agg AS (
        SELECT pp.party_id,
               BOOL_OR(pp.status = 'broken') AS has_broken_promise,
               COUNT(*) FILTER (WHERE pp.status = 'pending') AS pending_promise_count,
               SUM(pp.amount) FILTER (WHERE pp.status = 'pending') AS pending_promise_amount,
               MIN(pp.promise_date) FILTER (WHERE pp.status = 'pending') AS pending_promise_date
          FROM public.debt_payment_promises pp
          JOIN candidate_ids ci ON ci.party_id = pp.party_id
         WHERE pp.company_id = p_company_id
         GROUP BY pp.party_id
    ),
    reminded_agg AS (
        SELECT ml.party_id,
               MAX(ml.created_at) AS last_reminded_at
          FROM public.debt_message_log ml
          JOIN candidate_ids ci ON ci.party_id = ml.party_id
         WHERE ml.company_id = p_company_id AND ml.status = 'sent'
         GROUP BY ml.party_id
    ),
    contact_agg AS (
        SELECT ca.customer_id AS party_id,
               MAX(ca.created_at) AS last_contact_date
          FROM public.customer_activities ca
          JOIN candidate_ids ci ON ci.party_id = ca.customer_id
         WHERE ca.company_id = p_company_id
         GROUP BY ca.customer_id
    )
    SELECT rc.party_id,
           rc.party_name,
           rc.party_phone,
           rc.category,
           rc.credit_limit,
           rc.currency_code,
           rc.outstanding_balance,
           LEAST(rc.overdue_amount, rc.outstanding_balance) AS overdue_amount,
           rc.oldest_due_date,
           rc.next_due_date,
           rc.days_overdue,
           rc.classification,
           CASE
               WHEN ra.last_reminded_at IS NOT NULL
                    AND ra.last_reminded_at >= NOW() - make_interval(days => p_reminder_window_days)
                    THEN 'reminded'
               ELSE 'needs_reminder'
           END AS reminder_status,
           ra.last_reminded_at,
           ca.last_contact_date,
           COALESCE(ps.has_broken_promise, false) AS has_broken_promise,
           COALESCE(ps.pending_promise_count, 0) AS pending_promise_count,
           COALESCE(ps.pending_promise_amount, 0) AS pending_promise_amount,
           ps.pending_promise_date,
           rc.invoice_count,
           rc.opening_balance,
           CASE
               WHEN rc.days_overdue >= v_stage_legal THEN 'legal'
               WHEN rc.days_overdue >= v_stage_visit THEN 'visit'
               WHEN rc.days_overdue >= v_stage_call  THEN 'call'
               WHEN rc.days_overdue >  p_critical_days THEN 'reminder'
               ELSE 'monitor'
           END AS escalation_stage
      FROM ranked_candidates rc
      LEFT JOIN promises_agg ps ON ps.party_id = rc.party_id
      LEFT JOIN reminded_agg ra ON ra.party_id = rc.party_id
      LEFT JOIN contact_agg ca ON ca.party_id = rc.party_id
     ORDER BY rc.sort_base_balance DESC NULLS LAST, rc.days_overdue DESC NULLS LAST;
END;
$function$;
