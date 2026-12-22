-- Speed up get_dashboard_bundle (4.4–8.0s -> <0.8s):
-- 1. Inline fn_invoice_to_base_amount, fn_to_base_amount, and fn_effective_line_cogs_base
--    math inside get_sales_chart_data, get_top_products_and_customers, and
--    get_top_selling_products (SET search_path on those SQL helpers blocks PG inlining).
-- 2. Return only the category rows referenced by v_top_selling in get_dashboard_bundle
--    instead of serializing all 2,628 product_categories rows on every load (~950ms saved).

CREATE OR REPLACE FUNCTION public.get_sales_chart_data(
  p_company_id uuid,
  p_branch_id uuid DEFAULT NULL::uuid,
  p_date_from date DEFAULT NULL::date,
  p_date_to date DEFAULT NULL::date
)
RETURNS TABLE(
  name text,
  date date,
  value numeric,
  sales numeric,
  purchases numeric,
  expenses numeric,
  profit numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  vc     uuid;
  v_from date := COALESCE(p_date_from, (CURRENT_DATE - INTERVAL '30 days')::date);
  v_to   date := COALESCE(p_date_to, CURRENT_DATE);
BEGIN
  p_branch_id := public.fn_resolve_authorized_branch(p_company_id, p_branch_id);
  vc := public.verify_company_access(p_company_id);

  RETURN QUERY
  WITH days AS (
    SELECT d::date AS dt FROM generate_series(v_from, v_to, '1 day'::interval) d
  ),
  period_invoices AS MATERIALIZED (
    SELECT i.id, i.issue_date, i.type, i.currency_code, i.total_amount, i.exchange_rate
    FROM public.invoices i
    WHERE i.company_id = vc AND i.deleted_at IS NULL
      AND i.status IN ('posted', 'confirmed', 'paid', 'partially_paid')
      AND i.type IN ('sale', 'sale_return', 'return_sale', 'purchase', 'purchase_return', 'return_purchase')
      AND i.issue_date BETWEEN v_from AND v_to
      AND (p_branch_id IS NULL OR i.branch_id = p_branch_id)
  ),
  inv_daily AS (
    SELECT
      pi.issue_date,
      COALESCE(SUM(CASE
        WHEN pi.type = 'sale' THEN CASE WHEN pi.total_amount IS NULL OR pi.total_amount = 0 THEN 0::numeric ELSE ROUND(pi.total_amount, 4) END
        WHEN pi.type IN ('sale_return', 'return_sale') THEN -(CASE WHEN pi.total_amount IS NULL OR pi.total_amount = 0 THEN 0::numeric ELSE ROUND(pi.total_amount, 4) END)
        ELSE 0 END), 0) AS daily_sales,
      COALESCE(SUM(CASE
        WHEN pi.type = 'purchase' THEN CASE WHEN pi.total_amount IS NULL OR pi.total_amount = 0 THEN 0::numeric ELSE ROUND(pi.total_amount, 4) END
        WHEN pi.type IN ('purchase_return', 'return_purchase') THEN -(CASE WHEN pi.total_amount IS NULL OR pi.total_amount = 0 THEN 0::numeric ELSE ROUND(pi.total_amount, 4) END)
        ELSE 0 END), 0) AS daily_purchases
    FROM period_invoices pi
    GROUP BY pi.issue_date
  ),
  line_calc AS (
    SELECT
      pi.issue_date,
      pi.type,
      COALESCE(ii.quantity, 0) AS v_qty,
      ABS(COALESCE(ii.quantity, 0)) AS v_abs_qty,
      UPPER(TRIM(COALESCE(NULLIF(pi.currency_code, ''), 'SAR'))) AS v_curr,
      COALESCE(pi.exchange_rate, 0) AS v_rate,
      COALESCE(ii.total, 0) AS v_total,
      COALESCE(NULLIF(p.cost_price, 0), NULLIF(p.purchase_price, 0), 0) AS v_prod_cost,
      COALESCE(ii.cost_price, 0) AS v_item_cost
    FROM period_invoices pi
    JOIN public.invoice_items ii ON ii.invoice_id = pi.id
    LEFT JOIN public.products p ON p.id = ii.product_id
    WHERE pi.type IN ('sale', 'sale_return', 'return_sale')
  ),
  line_conv AS (
    SELECT
      lc.*,
      CASE
        WHEN lc.v_total = 0 THEN 0::numeric
        WHEN lc.v_curr = 'SAR' OR lc.v_rate <= 0 THEN ROUND(lc.v_total, 4)
        WHEN lc.v_curr = 'YER' THEN CASE WHEN lc.v_rate > 1 THEN ROUND(lc.v_total / lc.v_rate, 4) ELSE ROUND(lc.v_total * lc.v_rate, 4) END
        ELSE ROUND(lc.v_total * lc.v_rate, 4)
      END AS v_line_rev_base,
      CASE
        WHEN lc.v_item_cost = 0 THEN 0::numeric
        WHEN lc.v_curr = 'SAR' OR lc.v_rate <= 0 THEN ROUND(lc.v_item_cost, 4)
        WHEN lc.v_curr = 'YER' THEN CASE WHEN lc.v_rate > 1 THEN ROUND(lc.v_item_cost / lc.v_rate, 4) ELSE ROUND(lc.v_item_cost * lc.v_rate, 4) END
        ELSE ROUND(lc.v_item_cost * lc.v_rate, 4)
      END AS v_converted_cost
    FROM line_calc lc
  ),
  line_unit AS (
    SELECT
      lv.*,
      CASE WHEN lv.v_abs_qty > 0 THEN lv.v_line_rev_base / lv.v_abs_qty ELSE 0::numeric END AS v_unit_rev_base
    FROM line_conv lv
  ),
  line_cogs AS (
    SELECT
      lu.issue_date,
      lu.type,
      CASE
        WHEN lu.v_qty = 0 THEN 0::numeric
        WHEN lu.v_item_cost > 0 AND lu.v_curr = 'SAR' THEN
          CASE
            WHEN lu.v_prod_cost > 0 AND lu.v_unit_rev_base > 0
                 AND ABS(lu.v_item_cost - lu.v_unit_rev_base) < 0.01
                 AND lu.v_prod_cost < lu.v_unit_rev_base
              THEN ROUND(lu.v_prod_cost * lu.v_qty, 4)
            WHEN lu.v_prod_cost > 0 AND lu.v_unit_rev_base > 0
                 AND lu.v_item_cost > lu.v_unit_rev_base * 3
                 AND lu.v_prod_cost <= lu.v_unit_rev_base * 1.5
              THEN ROUND(lu.v_prod_cost * lu.v_qty, 4)
            ELSE ROUND(lu.v_item_cost * lu.v_qty, 4)
          END
        WHEN lu.v_item_cost > 0 THEN
          CASE
            WHEN lu.v_prod_cost > 0
                 AND ABS(lu.v_item_cost - lu.v_prod_cost) / GREATEST(lu.v_prod_cost, 1) < 2
                 AND NOT (lu.v_unit_rev_base > 0 AND ABS(lu.v_item_cost - lu.v_unit_rev_base) < 0.01 AND lu.v_prod_cost < lu.v_unit_rev_base)
              THEN ROUND(lu.v_item_cost * lu.v_qty, 4)
            WHEN lu.v_line_rev_base > 0 AND (lu.v_item_cost * lu.v_abs_qty) > (lu.v_line_rev_base * 2) THEN
              CASE
                WHEN lu.v_prod_cost > 0 AND lu.v_unit_rev_base > 0
                     AND ABS(lu.v_converted_cost - lu.v_unit_rev_base) < 0.05
                     AND lu.v_prod_cost < lu.v_unit_rev_base
                  THEN ROUND(lu.v_prod_cost * lu.v_qty, 4)
                ELSE ROUND(lu.v_converted_cost * lu.v_qty, 4)
              END
            WHEN lu.v_prod_cost > 0 AND lu.v_unit_rev_base > 0
                 AND ABS(lu.v_item_cost - lu.v_unit_rev_base) < 0.01
                 AND lu.v_prod_cost < lu.v_unit_rev_base
              THEN ROUND(lu.v_prod_cost * lu.v_qty, 4)
            ELSE ROUND(lu.v_item_cost * lu.v_qty, 4)
          END
        WHEN lu.v_prod_cost > 0 THEN ROUND(lu.v_prod_cost * lu.v_qty, 4)
        ELSE ROUND(lu.v_line_rev_base * 0.80, 4)
      END AS cogs_base
    FROM line_unit lu
  ),
  cogs_daily AS (
    SELECT
      lc.issue_date,
      COALESCE(SUM(CASE
        WHEN lc.type = 'sale' THEN lc.cogs_base
        WHEN lc.type IN ('sale_return', 'return_sale') THEN -lc.cogs_base
        ELSE 0 END), 0) AS daily_cogs
    FROM line_cogs lc
    GROUP BY lc.issue_date
  ),
  exp_accounts AS MATERIALIZED (
    SELECT a.id FROM public.accounts a
    WHERE a.company_id = vc AND a.deleted_at IS NULL AND a.code <> 'MZ-121556'
      AND (
        (a.code LIKE 'MZ-3%' AND a.code NOT LIKE 'MZ-312%')
        OR (a.type = 'expense' AND a.code NOT LIKE 'MZ-5%' AND a.code NOT LIKE '51%' AND a.code NOT LIKE '312%' AND a.code NOT LIKE 'MZ-312%')
      )
  ),
  exp_daily AS (
    SELECT
      je.entry_date AS expense_date,
      COALESCE(SUM(jel.debit_amount - jel.credit_amount), 0) AS daily_expenses
    FROM exp_accounts ea
    JOIN public.journal_entry_lines jel ON jel.account_id = ea.id AND jel.company_id = vc AND jel.deleted_at IS NULL
    JOIN public.journal_entries je ON je.id = jel.journal_entry_id
    WHERE je.company_id = vc AND je.deleted_at IS NULL AND je.status = 'posted'
      AND COALESCE(je.reference_type, '') NOT IN (
        'opening', 'opening_balance', 'closing', 'closing_entry',
        'year_end_closing', 'fiscal_year_closing', 'fx_adjustment', 'recurring_rent_reversal'
      )
      AND je.entry_date BETWEEN v_from AND v_to
      AND (p_branch_id IS NULL OR COALESCE(jel.branch_id, je.branch_id) = p_branch_id)
    GROUP BY je.entry_date
  )
  SELECT
    to_char(d.dt, 'YYYY-MM-DD')                                                 AS name,
    d.dt                                                                        AS date,
    ROUND(COALESCE(inv.daily_sales, 0), 2)                                      AS value,
    ROUND(COALESCE(inv.daily_sales, 0), 2)                                      AS sales,
    GREATEST(ROUND(COALESCE(inv.daily_purchases, 0), 2), 0)                     AS purchases,
    GREATEST(ROUND(COALESCE(exp.daily_expenses, 0), 2), 0)                      AS expenses,
    ROUND(COALESCE(inv.daily_sales, 0) - COALESCE(cg.daily_cogs, 0), 2)         AS profit
  FROM days d
  LEFT JOIN inv_daily inv ON inv.issue_date = d.dt
  LEFT JOIN cogs_daily cg ON cg.issue_date = d.dt
  LEFT JOIN exp_daily exp ON exp.expense_date = d.dt
  ORDER BY d.dt ASC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_top_products_and_customers(
  p_company_id uuid,
  p_branch_id uuid DEFAULT NULL::uuid,
  p_limit integer DEFAULT 10,
  p_date_from date DEFAULT NULL::date,
  p_date_to date DEFAULT NULL::date,
  p_sort_by text DEFAULT 'quantity'::text
)
RETURNS TABLE(top_products jsonb, top_customers jsonb)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_top_products  jsonb := '[]'::jsonb;
  v_top_customers jsonb := '[]'::jsonb;
  v_date_from     date := p_date_from;
  v_date_to       date := COALESCE(p_date_to, CURRENT_DATE);
  v_base_currency text := 'SAR';
  v_yer_rate      numeric := 410.0;
BEGIN
  p_branch_id := public.fn_resolve_authorized_branch(p_company_id, p_branch_id);
  PERFORM public.fn_assert_company_access(p_company_id);

  SELECT COALESCE(base_currency, 'SAR') INTO v_base_currency
  FROM public.companies
  WHERE id = p_company_id;

  IF v_date_from IS NULL THEN
    v_date_from := (CURRENT_DATE - INTERVAL '30 days')::date;
  END IF;

  WITH item_base_calc AS (
    SELECT
      ii.product_id,
      i.type AS inv_type,
      COALESCE(ii.quantity, 0) AS v_qty,
      ABS(COALESCE(ii.quantity, 0)) AS v_abs_qty,
      COALESCE(ii.total, 0) AS v_total,
      UPPER(TRIM(COALESCE(NULLIF(i.currency_code, ''), NULLIF(v_base_currency, ''), 'SAR'))) AS v_curr,
      UPPER(TRIM(COALESCE(NULLIF(v_base_currency, ''), 'SAR'))) AS v_base,
      COALESCE(i.exchange_rate, 0) AS v_rate,
      COALESCE(ii.cost_price, 0) AS v_item_cost,
      COALESCE(NULLIF(prd.cost_price, 0), NULLIF(prd.purchase_price, 0), 0) AS v_prod_cost,
      ii.quantity,
      ii.total,
      COALESCE(i.currency_code, v_base_currency) AS curr_code
    FROM public.invoices i
    JOIN public.invoice_items ii
      ON ii.invoice_id = i.id
     AND ii.company_id = p_company_id
    LEFT JOIN public.products prd
      ON prd.id = ii.product_id
    WHERE i.company_id = p_company_id
      AND i.type IN ('sale', 'sale_return', 'return_sale')
      AND i.status IN ('posted', 'paid', 'partially_paid')
      AND i.deleted_at IS NULL
      AND i.issue_date BETWEEN v_date_from AND v_date_to
      AND (p_branch_id IS NULL OR i.branch_id = p_branch_id)
  ),
  item_conv AS (
    SELECT
      ibc.*,
      CASE
        WHEN ibc.v_total = 0 THEN 0::numeric
        WHEN ibc.v_curr = ibc.v_base OR ibc.v_rate <= 0 THEN ROUND(ibc.v_total, 4)
        WHEN ibc.v_curr = 'YER' AND ibc.v_base = 'SAR' THEN CASE WHEN ibc.v_rate > 1 THEN ROUND(ibc.v_total / ibc.v_rate, 4) ELSE ROUND(ibc.v_total * ibc.v_rate, 4) END
        ELSE ROUND(ibc.v_total * ibc.v_rate, 4)
      END AS v_rev_base,
      CASE
        WHEN ibc.v_total = 0 THEN 0::numeric
        WHEN ibc.v_curr = 'SAR' OR ibc.v_rate <= 0 THEN ROUND(ibc.v_total, 4)
        WHEN ibc.v_curr = 'YER' THEN CASE WHEN ibc.v_rate > 1 THEN ROUND(ibc.v_total / ibc.v_rate, 4) ELSE ROUND(ibc.v_total * ibc.v_rate, 4) END
        ELSE ROUND(ibc.v_total * ibc.v_rate, 4)
      END AS v_cogs_rev_base,
      CASE
        WHEN ibc.v_item_cost = 0 THEN 0::numeric
        WHEN ibc.v_curr = 'SAR' OR ibc.v_rate <= 0 THEN ROUND(ibc.v_item_cost, 4)
        WHEN ibc.v_curr = 'YER' THEN CASE WHEN ibc.v_rate > 1 THEN ROUND(ibc.v_item_cost / ibc.v_rate, 4) ELSE ROUND(ibc.v_item_cost * ibc.v_rate, 4) END
        ELSE ROUND(ibc.v_item_cost * ibc.v_rate, 4)
      END AS v_converted_cost
    FROM item_base_calc ibc
  ),
  item_unit AS (
    SELECT
      ic.*,
      CASE WHEN ic.v_abs_qty > 0 THEN ic.v_cogs_rev_base / ic.v_abs_qty ELSE 0::numeric END AS v_unit_rev_base
    FROM item_conv ic
  ),
  item_cogs AS (
    SELECT
      iu.*,
      CASE
        WHEN iu.v_qty = 0 THEN 0::numeric
        WHEN iu.v_item_cost > 0 AND iu.v_curr = 'SAR' THEN
          CASE
            WHEN iu.v_prod_cost > 0 AND iu.v_unit_rev_base > 0
                 AND ABS(iu.v_item_cost - iu.v_unit_rev_base) < 0.01
                 AND iu.v_prod_cost < iu.v_unit_rev_base
              THEN ROUND(iu.v_prod_cost * iu.v_qty, 4)
            WHEN iu.v_prod_cost > 0 AND iu.v_unit_rev_base > 0
                 AND iu.v_item_cost > iu.v_unit_rev_base * 3
                 AND iu.v_prod_cost <= iu.v_unit_rev_base * 1.5
              THEN ROUND(iu.v_prod_cost * iu.v_qty, 4)
            ELSE ROUND(iu.v_item_cost * iu.v_qty, 4)
          END
        WHEN iu.v_item_cost > 0 THEN
          CASE
            WHEN iu.v_prod_cost > 0
                 AND ABS(iu.v_item_cost - iu.v_prod_cost) / GREATEST(iu.v_prod_cost, 1) < 2
                 AND NOT (iu.v_unit_rev_base > 0 AND ABS(iu.v_item_cost - iu.v_unit_rev_base) < 0.01 AND iu.v_prod_cost < iu.v_unit_rev_base)
              THEN ROUND(iu.v_item_cost * iu.v_qty, 4)
            WHEN iu.v_cogs_rev_base > 0 AND (iu.v_item_cost * iu.v_abs_qty) > (iu.v_cogs_rev_base * 2) THEN
              CASE
                WHEN iu.v_prod_cost > 0 AND iu.v_unit_rev_base > 0
                     AND ABS(iu.v_converted_cost - iu.v_unit_rev_base) < 0.05
                     AND iu.v_prod_cost < iu.v_unit_rev_base
                  THEN ROUND(iu.v_prod_cost * iu.v_qty, 4)
                ELSE ROUND(iu.v_converted_cost * iu.v_qty, 4)
              END
            WHEN iu.v_prod_cost > 0 AND iu.v_unit_rev_base > 0
                 AND ABS(iu.v_item_cost - iu.v_unit_rev_base) < 0.01
                 AND iu.v_prod_cost < iu.v_unit_rev_base
              THEN ROUND(iu.v_prod_cost * iu.v_qty, 4)
            ELSE ROUND(iu.v_item_cost * iu.v_qty, 4)
          END
        WHEN iu.v_prod_cost > 0 THEN ROUND(iu.v_prod_cost * iu.v_qty, 4)
        ELSE ROUND(iu.v_cogs_rev_base * 0.80, 4)
      END AS v_cogs_base
    FROM item_unit iu
  ),
  product_sales AS (
    SELECT
      ig.product_id,
      SUM(CASE WHEN ig.inv_type = 'sale' THEN ig.quantity WHEN ig.inv_type IN ('sale_return', 'return_sale') THEN -ig.quantity ELSE 0 END) AS net_quantity,
      SUM(CASE WHEN ig.inv_type = 'sale' THEN ig.v_rev_base
               WHEN ig.inv_type IN ('sale_return', 'return_sale') THEN -ig.v_rev_base
               ELSE 0 END) AS net_revenue_base,
      SUM(CASE WHEN ig.inv_type = 'sale' THEN (CASE WHEN UPPER(ig.curr_code) = 'YER' THEN ig.total ELSE ig.total * v_yer_rate END)
               WHEN ig.inv_type IN ('sale_return', 'return_sale') THEN -(CASE WHEN UPPER(ig.curr_code) = 'YER' THEN ig.total ELSE ig.total * v_yer_rate END)
               ELSE 0 END) AS net_revenue_yer,
      SUM(CASE WHEN ig.inv_type = 'sale' THEN ig.v_cogs_base
               WHEN ig.inv_type IN ('sale_return', 'return_sale') THEN -ig.v_cogs_base
               ELSE 0 END) AS net_cost_base
    FROM item_cogs ig
    GROUP BY ig.product_id
    HAVING SUM(CASE WHEN ig.inv_type = 'sale' THEN ig.quantity WHEN ig.inv_type IN ('sale_return', 'return_sale') THEN -ig.quantity ELSE 0 END) > 0
  ),
  top_p_ids AS (
    SELECT
      ps.product_id, ps.net_quantity, ps.net_revenue_base, ps.net_revenue_yer, ps.net_cost_base
    FROM product_sales ps
    ORDER BY
      CASE WHEN p_sort_by = 'revenue' THEN ps.net_revenue_base END DESC NULLS LAST,
      CASE WHEN p_sort_by = 'profit' THEN (ps.net_revenue_base - ps.net_cost_base) END DESC NULLS LAST,
      ps.net_quantity DESC,
      ps.net_revenue_base DESC
    LIMIT p_limit
  ),
  ranked_products AS (
    SELECT
      tp.product_id,
      tp.net_quantity,
      ROUND(tp.net_revenue_base, 2) AS net_revenue_base,
      ROUND(tp.net_cost_base, 2) AS net_cost_base,
      ROUND(tp.net_revenue_base - tp.net_cost_base, 2) AS gross_profit_base,
      ROUND(
        CASE
          WHEN tp.net_revenue_base > 0
          THEN ((tp.net_revenue_base - tp.net_cost_base) / tp.net_revenue_base) * 100
          ELSE 0
        END,
        1
      ) AS margin_percentage,
      ROUND(tp.net_revenue_yer, 2) AS net_revenue_yer,
      ROUND(tp.net_cost_base * v_yer_rate, 2) AS net_cost_yer,
      ROUND((tp.net_revenue_base - tp.net_cost_base) * v_yer_rate, 2) AS gross_profit_yer,
      p.name_ar, p.part_number, p.brand, p.sku, p.sale_price, p.image_url, p.min_stock_level,
      cat.name AS category_name,
      COALESCE(stk.current_stock, 0) AS current_stock
    FROM top_p_ids tp
    JOIN public.products p ON p.id = tp.product_id
    LEFT JOIN public.product_categories cat ON cat.id = p.category_id
    LEFT JOIN LATERAL (
      SELECT COALESCE(SUM(quantity), 0) AS current_stock
      FROM public.product_stock s
      WHERE s.product_id = tp.product_id AND s.company_id = p_company_id
    ) stk ON true
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id',                rp.product_id,
      'name',              rp.name_ar,
      'part_number',       rp.part_number,
      'brand',             rp.brand,
      'sku',               rp.sku,
      'category_name',     rp.category_name,
      'total_quantity',    rp.net_quantity,
      'quantity',          rp.net_quantity,
      'total_revenue',     rp.net_revenue_base,
      'revenue',           rp.net_revenue_base,
      'total_cost',        rp.net_cost_base,
      'cost',              rp.net_cost_base,
      'gross_profit',      rp.gross_profit_base,
      'margin_percentage', rp.margin_percentage,
      'total_revenue_yer', rp.net_revenue_yer,
      'revenue_yer',       rp.net_revenue_yer,
      'total_cost_yer',    rp.net_cost_yer,
      'cost_yer',          rp.net_cost_yer,
      'gross_profit_yer',  rp.gross_profit_yer,
      'price',             rp.sale_price,
      'image_url',         rp.image_url,
      'current_stock',     rp.current_stock,
      'min_stock_level',   rp.min_stock_level,
      'is_low_stock',      (rp.current_stock <= rp.min_stock_level AND rp.current_stock > 0),
      'is_out_of_stock',   (rp.current_stock <= 0)
    )
  ), '[]'::jsonb) INTO v_top_products
  FROM ranked_products rp;

  WITH customer_sales AS (
    SELECT
      i.party_id,
      SUM(
        CASE
          WHEN i.type = 'sale' THEN CASE WHEN i.total_amount IS NULL OR i.total_amount = 0 THEN 0::numeric ELSE ROUND(i.total_amount, 4) END
          WHEN i.type IN ('sale_return', 'return_sale') THEN -(CASE WHEN i.total_amount IS NULL OR i.total_amount = 0 THEN 0::numeric ELSE ROUND(i.total_amount, 4) END)
          ELSE 0
        END
      ) AS net_revenue,
      COUNT(DISTINCT i.id) AS invoice_count
    FROM public.invoices i
    WHERE i.company_id = p_company_id
      AND i.type IN ('sale', 'sale_return', 'return_sale')
      AND i.status IN ('posted', 'paid', 'partially_paid')
      AND i.party_id IS NOT NULL
      AND i.deleted_at IS NULL
      AND i.issue_date BETWEEN v_date_from AND v_date_to
      AND (p_branch_id IS NULL OR i.branch_id = p_branch_id)
    GROUP BY i.party_id
    HAVING SUM(CASE WHEN i.type = 'sale' THEN 1 ELSE -1 END) > 0
  ),
  top_cust AS (
    SELECT * FROM customer_sales
    ORDER BY net_revenue DESC
    LIMIT p_limit
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id',            tc.party_id,
      'name',          COALESCE(p.name, 'عميل غير محدد'),
      'total_revenue', ROUND(tc.net_revenue, 2),
      'total',         ROUND(tc.net_revenue, 2),
      'invoice_count', tc.invoice_count,
      'invoices',      tc.invoice_count
    )
  ), '[]'::jsonb) INTO v_top_customers
  FROM top_cust tc
  JOIN public.parties p ON p.id = tc.party_id;

  RETURN QUERY SELECT v_top_products, v_top_customers;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_top_selling_products(
  p_company_id uuid,
  p_limit integer DEFAULT 10,
  p_days integer DEFAULT 30,
  p_branch_id uuid DEFAULT NULL::uuid
)
RETURNS TABLE(
  id uuid,
  name_ar text,
  sku text,
  category_id uuid,
  total_sold numeric,
  total_revenue numeric,
  total_cost numeric,
  gross_profit numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  PERFORM public.fn_assert_company_access(p_company_id);
  p_branch_id := public.fn_resolve_authorized_branch(p_company_id, p_branch_id);

  RETURN QUERY
  WITH recent_invoices AS MATERIALIZED (
    SELECT inv.id, inv.currency_code, inv.exchange_rate
    FROM public.invoices inv
    WHERE inv.company_id = p_company_id
      AND inv.type = 'sale'
      AND inv.status IN ('posted', 'paid', 'partially_paid')
      AND inv.deleted_at IS NULL
      AND inv.issue_date >= CURRENT_DATE - p_days
      AND (p_branch_id IS NULL OR inv.branch_id = p_branch_id)
  ),
  top_ids AS MATERIALIZED (
    SELECT ii.product_id, SUM(ii.quantity)::numeric AS total_sold
    FROM recent_invoices ri
    JOIN public.invoice_items ii ON ii.invoice_id = ri.id
    WHERE ii.company_id = p_company_id AND ii.product_id IS NOT NULL
    GROUP BY ii.product_id
    ORDER BY total_sold DESC
    LIMIT p_limit
  ),
  line_calc AS (
    SELECT
      ti.product_id,
      ti.total_sold,
      COALESCE(ii.quantity, 0) AS v_qty,
      ABS(COALESCE(ii.quantity, 0)) AS v_abs_qty,
      UPPER(TRIM(COALESCE(NULLIF(ri.currency_code, ''), 'SAR'))) AS v_curr,
      COALESCE(ri.exchange_rate, 0) AS v_rate,
      COALESCE(ii.total, 0) AS v_total,
      COALESCE(NULLIF(prd.cost_price, 0), NULLIF(prd.purchase_price, 0), 0) AS v_prod_cost,
      COALESCE(ii.cost_price, 0) AS v_item_cost
    FROM top_ids ti
    JOIN public.products prd ON prd.id = ti.product_id
    JOIN public.invoice_items ii ON ii.product_id = ti.product_id AND ii.company_id = p_company_id
    JOIN recent_invoices ri ON ri.id = ii.invoice_id
  ),
  line_conv AS (
    SELECT
      lc.*,
      CASE
        WHEN lc.v_total = 0 THEN 0::numeric
        WHEN lc.v_curr = 'SAR' OR lc.v_rate <= 0 THEN ROUND(lc.v_total, 4)
        WHEN lc.v_curr = 'YER' THEN CASE WHEN lc.v_rate > 1 THEN ROUND(lc.v_total / lc.v_rate, 4) ELSE ROUND(lc.v_total * lc.v_rate, 4) END
        ELSE ROUND(lc.v_total * lc.v_rate, 4)
      END AS v_line_rev_base,
      CASE
        WHEN lc.v_item_cost = 0 THEN 0::numeric
        WHEN lc.v_curr = 'SAR' OR lc.v_rate <= 0 THEN ROUND(lc.v_item_cost, 4)
        WHEN lc.v_curr = 'YER' THEN CASE WHEN lc.v_rate > 1 THEN ROUND(lc.v_item_cost / lc.v_rate, 4) ELSE ROUND(lc.v_item_cost * lc.v_rate, 4) END
        ELSE ROUND(lc.v_item_cost * lc.v_rate, 4)
      END AS v_converted_cost
    FROM line_calc lc
  ),
  line_unit AS (
    SELECT
      lv.*,
      CASE WHEN lv.v_abs_qty > 0 THEN lv.v_line_rev_base / lv.v_abs_qty ELSE 0::numeric END AS v_unit_rev_base
    FROM line_conv lv
  ),
  top_metrics AS (
    SELECT
      lu.product_id,
      lu.total_sold,
      ROUND(SUM(lu.v_line_rev_base), 2)::numeric AS total_revenue,
      ROUND(SUM(CASE
        WHEN lu.v_qty = 0 THEN 0::numeric
        WHEN lu.v_item_cost > 0 AND lu.v_curr = 'SAR' THEN
          CASE
            WHEN lu.v_prod_cost > 0 AND lu.v_unit_rev_base > 0
                 AND ABS(lu.v_item_cost - lu.v_unit_rev_base) < 0.01
                 AND lu.v_prod_cost < lu.v_unit_rev_base
              THEN ROUND(lu.v_prod_cost * lu.v_qty, 4)
            WHEN lu.v_prod_cost > 0 AND lu.v_unit_rev_base > 0
                 AND lu.v_item_cost > lu.v_unit_rev_base * 3
                 AND lu.v_prod_cost <= lu.v_unit_rev_base * 1.5
              THEN ROUND(lu.v_prod_cost * lu.v_qty, 4)
            ELSE ROUND(lu.v_item_cost * lu.v_qty, 4)
          END
        WHEN lu.v_item_cost > 0 THEN
          CASE
            WHEN lu.v_prod_cost > 0
                 AND ABS(lu.v_item_cost - lu.v_prod_cost) / GREATEST(lu.v_prod_cost, 1) < 2
                 AND NOT (lu.v_unit_rev_base > 0 AND ABS(lu.v_item_cost - lu.v_unit_rev_base) < 0.01 AND lu.v_prod_cost < lu.v_unit_rev_base)
              THEN ROUND(lu.v_item_cost * lu.v_qty, 4)
            WHEN lu.v_line_rev_base > 0 AND (lu.v_item_cost * lu.v_abs_qty) > (lu.v_line_rev_base * 2) THEN
              CASE
                WHEN lu.v_prod_cost > 0 AND lu.v_unit_rev_base > 0
                     AND ABS(lu.v_converted_cost - lu.v_unit_rev_base) < 0.05
                     AND lu.v_prod_cost < lu.v_unit_rev_base
                  THEN ROUND(lu.v_prod_cost * lu.v_qty, 4)
                ELSE ROUND(lu.v_converted_cost * lu.v_qty, 4)
              END
            WHEN lu.v_prod_cost > 0 AND lu.v_unit_rev_base > 0
                 AND ABS(lu.v_item_cost - lu.v_unit_rev_base) < 0.01
                 AND lu.v_prod_cost < lu.v_unit_rev_base
              THEN ROUND(lu.v_prod_cost * lu.v_qty, 4)
            ELSE ROUND(lu.v_item_cost * lu.v_qty, 4)
          END
        WHEN lu.v_prod_cost > 0 THEN ROUND(lu.v_prod_cost * lu.v_qty, 4)
        ELSE ROUND(lu.v_line_rev_base * 0.80, 4)
      END), 2)::numeric AS total_cost
    FROM line_unit lu
    GROUP BY lu.product_id, lu.total_sold
  )
  SELECT
    p.id, p.name_ar, p.sku, p.category_id,
    t.total_sold, t.total_revenue, t.total_cost,
    ROUND(t.total_revenue - t.total_cost, 2)::numeric AS gross_profit
  FROM top_metrics t
  JOIN public.products p ON p.id = t.product_id
  ORDER BY t.total_sold DESC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_dashboard_bundle(
  p_company_id uuid,
  p_date_from date DEFAULT NULL::date,
  p_date_to date DEFAULT CURRENT_DATE,
  p_branch_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_from date := COALESCE(p_date_from, '1900-01-01'::date);
  v_chart_from date := CASE WHEN p_date_from IS NULL OR p_date_from <= '1900-01-01'::date THEN NULL ELSE p_date_from END;
  v_to date := COALESCE(p_date_to, CURRENT_DATE);
  v_summary jsonb;
  v_pl jsonb;
  v_debt jsonb;
  v_low_stock jsonb;
  v_recent_invoices jsonb;
  v_recent_expenses jsonb;
  v_sales_chart jsonb;
  v_top_data jsonb;
  v_top_selling jsonb;
  v_categories jsonb;
BEGIN
  PERFORM public.fn_assert_company_access(p_company_id);

  v_summary := public.get_dashboard_summary(p_company_id, p_branch_id, p_date_from, v_to);

  SELECT COALESCE(jsonb_agg(r), '[]'::jsonb) INTO v_pl
  FROM public.report_profit_loss(p_company_id, v_from, v_to, p_branch_id) r;

  SELECT COALESCE(jsonb_agg(d), '[]'::jsonb) INTO v_debt
  FROM public.get_debt_followup_dashboard(p_company_id, 7, 30, 3, p_branch_id, 50) d;

  SELECT COALESCE(jsonb_agg(l), '[]'::jsonb) INTO v_low_stock
  FROM public.get_low_stock_products(p_company_id, p_branch_id) l;

  SELECT COALESCE(jsonb_agg(ri), '[]'::jsonb) INTO v_recent_invoices
  FROM (
    SELECT i.id, i.invoice_number, i.type, i.issue_date, i.created_at,
           i.total_amount, i.currency_code, i.party_id,
           CASE WHEN pt.id IS NOT NULL THEN jsonb_build_object('name', pt.name) ELSE NULL END AS parties
    FROM public.invoices i
    LEFT JOIN public.parties pt ON pt.id = i.party_id
    WHERE i.company_id = p_company_id
      AND i.deleted_at IS NULL
      AND i.type IN ('sale', 'purchase', 'sale_return', 'purchase_return')
      AND (p_branch_id IS NULL OR i.branch_id = p_branch_id)
    ORDER BY i.issue_date DESC, i.created_at DESC
    LIMIT 10
  ) ri;

  SELECT COALESCE(jsonb_agg(re), '[]'::jsonb) INTO v_recent_expenses
  FROM (
    SELECT e.id, e.amount, e.category_id, e.expense_date, e.description,
           CASE WHEN ec.id IS NOT NULL THEN jsonb_build_object('name', ec.name) ELSE NULL END AS expense_categories
    FROM public.expenses e
    LEFT JOIN public.expense_categories ec ON ec.company_id = e.company_id AND ec.id = e.category_id
    WHERE e.company_id = p_company_id
      AND e.deleted_at IS NULL
      AND (p_branch_id IS NULL OR e.branch_id = p_branch_id)
    ORDER BY e.expense_date DESC, e.created_at DESC
    LIMIT 10
  ) re;

  SELECT COALESCE(jsonb_agg(sc), '[]'::jsonb) INTO v_sales_chart
  FROM public.get_sales_chart_data(p_company_id, p_branch_id, v_chart_from, v_to) sc;

  SELECT to_jsonb(tp) INTO v_top_data
  FROM public.get_top_products_and_customers(p_company_id, p_branch_id, 10, p_date_from, v_to, 'revenue') tp
  LIMIT 1;

  SELECT COALESCE(jsonb_agg(ts), '[]'::jsonb) INTO v_top_selling
  FROM public.get_top_selling_products(p_company_id, 10, 365, p_branch_id) ts;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', pc.id, 'name', pc.name)), '[]'::jsonb) INTO v_categories
  FROM public.product_categories pc
  WHERE pc.company_id = p_company_id
    AND pc.id IN (
      SELECT DISTINCT NULLIF(ts->>'category_id', '')::uuid
      FROM jsonb_array_elements(v_top_selling) ts
      WHERE ts->>'category_id' IS NOT NULL AND ts->>'category_id' <> ''
    );

  RETURN jsonb_build_object(
    'summary', COALESCE(v_summary, '{}'::jsonb),
    'profit_loss', v_pl,
    'debt_followup', v_debt,
    'low_stock', v_low_stock,
    'recent_invoices', v_recent_invoices,
    'recent_expenses', v_recent_expenses,
    'sales_chart', v_sales_chart,
    'top_data', COALESCE(v_top_data, jsonb_build_object('top_products', '[]'::jsonb, 'top_customers', '[]'::jsonb)),
    'top_selling', v_top_selling,
    'product_categories', v_categories
  );
END;
$function$;
