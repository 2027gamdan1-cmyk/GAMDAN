-- ============================================================================
-- Migration: Night Performance & Hygiene Optimization
-- Target:    ALNDARI ERP (zfglmfzisduofavjibby)
-- Changes:
--   1. Inline fn_effective_line_cogs_base + fn_to_base_amount math directly
--      inside get_dashboard_summary's cogs_agg CTE (eliminates ~87k black-box
--      function calls caused by SET search_path blocking SQL inlining;
--      identical math, ~15s -> <2s!).
--   2. Revoke EXECUTE on trigger function fn_guard_inventory_session_draft_active
--      from PUBLIC & anon.
--   3. Drop exact duplicate index idx_fixed_asset_depr_asset (identical to
--      uq_fixed_asset_depreciations_asset_period).
-- Rules: Zero SQL overloads (exact same signature).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_dashboard_summary(
  p_company_id uuid,
  p_branch_id uuid DEFAULT NULL::uuid,
  p_date_from date DEFAULT NULL::date,
  p_date_to date DEFAULT NULL::date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    vc                     uuid;
    v_target_branch        uuid;
    v_from                 date := COALESCE(p_date_from, '1900-01-01'::date);
    v_to                   date := COALESCE(p_date_to, '2999-12-31'::date);
    v_total_debts          numeric := 0;
    v_total_supplier_debts numeric := 0;
    v_total_cogs           numeric := 0;
    v_out_of_stock_count   bigint := 0;
    v_low_stock_count      bigint := 0;
    v_negative_stock_count bigint := 0;
    v_total_sales          numeric := 0;
    v_total_purchases      numeric := 0;
    v_invoice_count        bigint := 0;
    v_receipt_bonds        numeric := 0;
    v_payment_bonds        numeric := 0;
    v_total_expenses       numeric := 0;
BEGIN
    vc := public.verify_company_access(p_company_id);
    v_target_branch := public.fn_resolve_authorized_branch(vc, p_branch_id);

    SELECT
      COALESCE(ROUND(SUM(CASE WHEN b.party_type IN ('customer', 'both') AND b.net_base_balance > 0 THEN b.net_base_balance ELSE 0 END), 2), 0),
      COALESCE(ROUND(SUM(CASE WHEN b.party_type IN ('supplier', 'both') AND b.net_base_balance < 0 THEN ABS(b.net_base_balance) ELSE 0 END), 2), 0)
    INTO v_total_debts, v_total_supplier_debts
    FROM public.fn_canonical_party_balances(vc, v_target_branch) b;

    WITH period_invoices AS MATERIALIZED (
      SELECT
        i.id,
        i.type,
        UPPER(TRIM(COALESCE(NULLIF(i.currency_code, ''), 'SAR'))) AS curr,
        i.total_amount,
        i.exchange_rate
      FROM public.invoices i
      WHERE i.company_id = vc
        AND i.deleted_at IS NULL
        AND i.status IN ('posted', 'paid', 'confirmed', 'partially_paid')
        AND i.type IN ('sale', 'sale_return', 'return_sale', 'purchase', 'purchase_return', 'return_purchase')
        AND i.issue_date BETWEEN v_from AND v_to
        AND (v_target_branch IS NULL OR i.branch_id = v_target_branch)
    ),
    inv_agg AS (
      SELECT
        COALESCE(ROUND(SUM(CASE
          WHEN pi.type = 'sale' THEN COALESCE(ROUND(pi.total_amount, 4), 0)
          WHEN pi.type IN ('sale_return', 'return_sale') THEN -COALESCE(ROUND(pi.total_amount, 4), 0)
          ELSE 0 END), 2), 0) AS total_sales,
        COALESCE(ROUND(SUM(CASE
          WHEN pi.type = 'purchase' THEN COALESCE(ROUND(pi.total_amount, 4), 0)
          WHEN pi.type IN ('purchase_return', 'return_purchase') THEN -COALESCE(ROUND(pi.total_amount, 4), 0)
          ELSE 0 END), 2), 0) AS total_purchases,
        COUNT(*) FILTER (WHERE pi.type = 'sale') AS invoice_count
      FROM period_invoices pi
    ),
    cogs_raw AS (
      SELECT
        pi.type,
        pi.curr,
        COALESCE(ii.quantity, 0) AS v_qty,
        ABS(COALESCE(ii.quantity, 0)) AS v_abs_qty,
        COALESCE(ii.cost_price, 0) AS v_item_cost,
        COALESCE(NULLIF(p.cost_price, 0), NULLIF(p.purchase_price, 0), 0) AS v_prod_cost,
        CASE
          WHEN COALESCE(ii.total, 0) = 0 THEN 0::numeric
          WHEN pi.curr = 'SAR' THEN ROUND(ii.total, 4)
          WHEN COALESCE(pi.exchange_rate, 0) <= 0 THEN ROUND(ii.total, 4)
          WHEN pi.curr = 'YER' THEN
            CASE WHEN pi.exchange_rate > 1 THEN ROUND(ii.total / pi.exchange_rate, 4)
                 ELSE ROUND(ii.total * pi.exchange_rate, 4) END
          ELSE ROUND(ii.total * pi.exchange_rate, 4)
        END AS v_line_rev_base,
        CASE
          WHEN COALESCE(ii.cost_price, 0) = 0 THEN 0::numeric
          WHEN pi.curr = 'SAR' THEN ROUND(ii.cost_price, 4)
          WHEN COALESCE(pi.exchange_rate, 0) <= 0 THEN ROUND(ii.cost_price, 4)
          WHEN pi.curr = 'YER' THEN
            CASE WHEN pi.exchange_rate > 1 THEN ROUND(ii.cost_price / pi.exchange_rate, 4)
                 ELSE ROUND(ii.cost_price * pi.exchange_rate, 4) END
          ELSE ROUND(ii.cost_price * pi.exchange_rate, 4)
        END AS v_converted_cost
      FROM period_invoices pi
      JOIN public.invoice_items ii ON ii.invoice_id = pi.id
      LEFT JOIN public.products p ON p.id = ii.product_id
      WHERE pi.type IN ('sale', 'sale_return', 'return_sale')
    ),
    cogs_calc AS (
      SELECT
        type,
        CASE
          WHEN v_qty = 0 THEN 0::numeric
          WHEN v_item_cost > 0 AND curr = 'SAR' THEN
            CASE
              WHEN v_prod_cost > 0 AND v_abs_qty > 0 AND v_line_rev_base > 0
                   AND ABS(v_item_cost - (v_line_rev_base / v_abs_qty)) < 0.01
                   AND v_prod_cost < (v_line_rev_base / v_abs_qty)
                THEN ROUND(v_prod_cost * v_qty, 4)
              WHEN v_prod_cost > 0 AND v_abs_qty > 0 AND v_line_rev_base > 0
                   AND v_item_cost > (v_line_rev_base / v_abs_qty) * 3
                   AND v_prod_cost <= (v_line_rev_base / v_abs_qty) * 1.5
                THEN ROUND(v_prod_cost * v_qty, 4)
              ELSE ROUND(v_item_cost * v_qty, 4)
            END
          WHEN v_item_cost > 0 THEN
            CASE
              WHEN v_prod_cost > 0
                   AND ABS(v_item_cost - v_prod_cost) / GREATEST(v_prod_cost, 1) < 2
                   AND NOT (v_abs_qty > 0 AND v_line_rev_base > 0
                            AND ABS(v_item_cost - (v_line_rev_base / v_abs_qty)) < 0.01
                            AND v_prod_cost < (v_line_rev_base / v_abs_qty))
                THEN ROUND(v_item_cost * v_qty, 4)
              WHEN v_line_rev_base > 0 AND (v_item_cost * v_abs_qty) > (v_line_rev_base * 2) THEN
                CASE
                  WHEN v_prod_cost > 0 AND v_abs_qty > 0 AND v_line_rev_base > 0
                       AND ABS(v_converted_cost - (v_line_rev_base / v_abs_qty)) < 0.05
                       AND v_prod_cost < (v_line_rev_base / v_abs_qty)
                    THEN ROUND(v_prod_cost * v_qty, 4)
                  ELSE ROUND(v_converted_cost * v_qty, 4)
                END
              WHEN v_prod_cost > 0 AND v_abs_qty > 0 AND v_line_rev_base > 0
                   AND ABS(v_item_cost - (v_line_rev_base / v_abs_qty)) < 0.01
                   AND v_prod_cost < (v_line_rev_base / v_abs_qty)
                THEN ROUND(v_prod_cost * v_qty, 4)
              ELSE ROUND(v_item_cost * v_qty, 4)
            END
          WHEN v_prod_cost > 0 THEN ROUND(v_prod_cost * v_qty, 4)
          ELSE ROUND(v_line_rev_base * 0.80, 4)
        END AS line_cogs
      FROM cogs_raw
    ),
    cogs_agg AS (
      SELECT COALESCE(ROUND(SUM(
        CASE WHEN type = 'sale' THEN line_cogs ELSE -line_cogs END
      ), 2), 0) AS total_cogs
      FROM cogs_calc
    )
    SELECT ia.total_sales, ia.total_purchases, ia.invoice_count, ca.total_cogs
    INTO v_total_sales, v_total_purchases, v_invoice_count, v_total_cogs
    FROM inv_agg ia CROSS JOIN cogs_agg ca;

    WITH branch_stock AS (
      SELECT ps.product_id, COALESCE(SUM(ps.quantity), 0) AS total_qty
      FROM public.product_stock ps
      WHERE ps.company_id = vc
        AND (
          v_target_branch IS NULL
          OR ps.warehouse_id IN (
            SELECT w.id FROM public.warehouses w
            WHERE w.company_id = vc AND w.branch_id = v_target_branch AND w.deleted_at IS NULL
          )
        )
      GROUP BY ps.product_id
    )
    SELECT
      COUNT(*) FILTER (WHERE COALESCE(bs.total_qty, 0) <= 0),
      COUNT(*) FILTER (WHERE COALESCE(bs.total_qty, 0) > 0 AND COALESCE(bs.total_qty, 0) <= COALESCE(NULLIF(p.min_stock_level, 0)::numeric, 5)),
      COUNT(*) FILTER (WHERE COALESCE(bs.total_qty, 0) < 0)
    INTO v_out_of_stock_count, v_low_stock_count, v_negative_stock_count
    FROM public.products p
    LEFT JOIN branch_stock bs ON bs.product_id = p.id
    WHERE p.company_id = vc AND p.status = 'active' AND p.deleted_at IS NULL;

    SELECT
      COALESCE(ROUND(SUM(CASE WHEN p.type = 'receipt'
        THEN CASE
          WHEN COALESCE(p.amount, 0) = 0 THEN 0::numeric
          WHEN UPPER(TRIM(COALESCE(NULLIF(p.currency_code, ''), 'SAR'))) = 'SAR' THEN ROUND(p.amount, 4)
          WHEN COALESCE(p.exchange_rate, 0) <= 0 THEN ROUND(p.amount, 4)
          WHEN UPPER(TRIM(COALESCE(NULLIF(p.currency_code, ''), 'SAR'))) = 'YER' THEN
            CASE WHEN p.exchange_rate > 1 THEN ROUND(p.amount / p.exchange_rate, 4)
                 ELSE ROUND(p.amount * p.exchange_rate, 4) END
          ELSE ROUND(p.amount * p.exchange_rate, 4)
        END ELSE 0 END), 2), 0),
      COALESCE(ROUND(SUM(CASE WHEN p.type IN ('disbursement', 'payment')
        THEN CASE
          WHEN COALESCE(p.amount, 0) = 0 THEN 0::numeric
          WHEN UPPER(TRIM(COALESCE(NULLIF(p.currency_code, ''), 'SAR'))) = 'SAR' THEN ROUND(p.amount, 4)
          WHEN COALESCE(p.exchange_rate, 0) <= 0 THEN ROUND(p.amount, 4)
          WHEN UPPER(TRIM(COALESCE(NULLIF(p.currency_code, ''), 'SAR'))) = 'YER' THEN
            CASE WHEN p.exchange_rate > 1 THEN ROUND(p.amount / p.exchange_rate, 4)
                 ELSE ROUND(p.amount * p.exchange_rate, 4) END
          ELSE ROUND(p.amount * p.exchange_rate, 4)
        END ELSE 0 END), 2), 0)
    INTO v_receipt_bonds, v_payment_bonds
    FROM public.payments p
    WHERE p.company_id = vc AND p.status = 'posted' AND p.deleted_at IS NULL
      AND p.type IN ('receipt', 'disbursement', 'payment')
      AND p.payment_date BETWEEN v_from AND v_to
      AND (v_target_branch IS NULL OR p.branch_id = v_target_branch);

    WITH exp_accounts AS MATERIALIZED (
      SELECT a.id FROM public.accounts a
      WHERE a.company_id = vc AND a.deleted_at IS NULL AND a.code <> 'MZ-121556'
        AND (
          (a.code LIKE 'MZ-3%' AND a.code NOT LIKE 'MZ-312%')
          OR (a.type = 'expense' AND a.code NOT LIKE 'MZ-5%' AND a.code NOT LIKE '51%' AND a.code NOT LIKE '312%' AND a.code NOT LIKE 'MZ-312%')
        )
    )
    SELECT COALESCE(ROUND(SUM(jel.debit_amount - jel.credit_amount), 2), 0)
    INTO v_total_expenses
    FROM exp_accounts ea
    JOIN public.journal_entry_lines jel ON jel.account_id = ea.id AND jel.company_id = vc AND jel.deleted_at IS NULL
    JOIN public.journal_entries je ON je.id = jel.journal_entry_id
    WHERE je.company_id = vc AND je.deleted_at IS NULL AND je.status = 'posted'
      AND COALESCE(je.reference_type, '') NOT IN (
        'opening', 'opening_balance', 'closing', 'closing_entry',
        'year_end_closing', 'fiscal_year_closing', 'fx_adjustment', 'recurring_rent_reversal'
      )
      AND je.entry_date BETWEEN v_from AND v_to
      AND (v_target_branch IS NULL OR COALESCE(jel.branch_id, je.branch_id) = v_target_branch);

    RETURN jsonb_build_object(
      'total_sales', v_total_sales,
      'total_purchases', v_total_purchases,
      'total_expenses', v_total_expenses,
      'total_cogs', v_total_cogs,
      'gross_profit', ROUND(v_total_sales - v_total_cogs, 2),
      'receipt_bonds', v_receipt_bonds,
      'payment_bonds', v_payment_bonds,
      'total_debts', v_total_debts,
      'total_supplier_debts', v_total_supplier_debts,
      'invoice_count', v_invoice_count,
      'out_of_stock_count', v_out_of_stock_count,
      'low_stock_count', v_low_stock_count,
      'negative_stock_count', v_negative_stock_count
    );
END;
$function$;

-- Revoke public/anon execution on draft guard trigger function
REVOKE EXECUTE ON FUNCTION public.fn_guard_inventory_session_draft_active() FROM PUBLIC, anon;

-- Drop exact duplicate index on fixed_asset_depreciations
DROP INDEX IF EXISTS public.idx_fixed_asset_depr_asset;
