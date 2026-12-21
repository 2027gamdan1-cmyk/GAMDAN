-- ============================================================================
-- Migration: Performance Hardening (SQL-inlined COGS, Single-Pass Search, RLS initplan)
-- Target:    ALNDARI ERP (zfglmfzisduofavjibby)
-- Rules:     Zero SQL overloads (exact same signatures), bit-for-bit identical math.
-- ============================================================================

-- 1. Convert fn_effective_line_cogs_base from PL/pgSQL to inlineable SQL IMMUTABLE
CREATE OR REPLACE FUNCTION public.fn_effective_line_cogs_base(
  p_currency_code text,
  p_exchange_rate numeric,
  p_quantity numeric,
  p_line_total numeric,
  p_item_cost_price numeric,
  p_product_cost_price numeric,
  p_product_purchase_price numeric DEFAULT 0
)
RETURNS numeric
LANGUAGE sql
IMMUTABLE PARALLEL SAFE
SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH calc AS (
    SELECT
      COALESCE(p_quantity, 0) AS v_qty,
      ABS(COALESCE(p_quantity, 0)) AS v_abs_qty,
      UPPER(TRIM(COALESCE(NULLIF(p_currency_code, ''), 'SAR'))) AS v_curr,
      public.fn_to_base_amount(
        UPPER(TRIM(COALESCE(NULLIF(p_currency_code, ''), 'SAR'))),
        COALESCE(p_line_total, 0),
        p_exchange_rate
      ) AS v_line_rev_base,
      COALESCE(NULLIF(p_product_cost_price, 0), NULLIF(p_product_purchase_price, 0), 0) AS v_prod_cost,
      COALESCE(p_item_cost_price, 0) AS v_item_cost
  ),
  calc2 AS (
    SELECT
      c.*,
      CASE WHEN c.v_abs_qty > 0 THEN c.v_line_rev_base / c.v_abs_qty ELSE 0 END AS v_unit_rev_base,
      public.fn_to_base_amount(c.v_curr, c.v_item_cost, p_exchange_rate) AS v_converted_cost
    FROM calc c
  )
  SELECT CASE
    WHEN v_qty = 0 THEN 0::numeric
    WHEN v_item_cost > 0 AND v_curr = 'SAR' THEN
      CASE
        WHEN v_prod_cost > 0 AND v_unit_rev_base > 0
             AND ABS(v_item_cost - v_unit_rev_base) < 0.01
             AND v_prod_cost < v_unit_rev_base
          THEN ROUND(v_prod_cost * v_qty, 4)
        WHEN v_prod_cost > 0 AND v_unit_rev_base > 0
             AND v_item_cost > v_unit_rev_base * 3
             AND v_prod_cost <= v_unit_rev_base * 1.5
          THEN ROUND(v_prod_cost * v_qty, 4)
        ELSE ROUND(v_item_cost * v_qty, 4)
      END
    WHEN v_item_cost > 0 THEN
      CASE
        WHEN v_prod_cost > 0
             AND ABS(v_item_cost - v_prod_cost) / GREATEST(v_prod_cost, 1) < 2
             AND NOT (v_unit_rev_base > 0 AND ABS(v_item_cost - v_unit_rev_base) < 0.01 AND v_prod_cost < v_unit_rev_base)
          THEN ROUND(v_item_cost * v_qty, 4)
        WHEN v_line_rev_base > 0 AND (v_item_cost * v_abs_qty) > (v_line_rev_base * 2) THEN
          CASE
            WHEN v_prod_cost > 0 AND v_unit_rev_base > 0
                 AND ABS(v_converted_cost - v_unit_rev_base) < 0.05
                 AND v_prod_cost < v_unit_rev_base
              THEN ROUND(v_prod_cost * v_qty, 4)
            ELSE ROUND(v_converted_cost * v_qty, 4)
          END
        WHEN v_prod_cost > 0 AND v_unit_rev_base > 0
             AND ABS(v_item_cost - v_unit_rev_base) < 0.01
             AND v_prod_cost < v_unit_rev_base
          THEN ROUND(v_prod_cost * v_qty, 4)
        ELSE ROUND(v_item_cost * v_qty, 4)
      END
    WHEN v_prod_cost > 0 THEN ROUND(v_prod_cost * v_qty, 4)
    ELSE ROUND(v_line_rev_base * 0.80, 4)
  END
  FROM calc2;
$function$;

-- 2. Optimize search_inventory_paginated: STABLE + single-pass COUNT(*) OVER()
--    + pre-materialized branch_stock set (no correlated EXISTS per row before LIMIT!)
CREATE OR REPLACE FUNCTION public.search_inventory_paginated(
  p_company_id uuid,
  p_term text,
  p_limit integer,
  p_offset integer,
  p_sort_key text,
  p_sort_dir text,
  p_branch_id uuid DEFAULT NULL::uuid,
  p_is_core boolean DEFAULT NULL::boolean
)
RETURNS TABLE(
  id uuid,
  company_id uuid,
  name_ar text,
  sku text,
  part_number text,
  brand text,
  size text,
  description text,
  purchase_price numeric,
  sale_price numeric,
  min_stock_level numeric,
  unit text,
  image_url text,
  alternative_numbers text,
  barcode text,
  updated_at timestamp with time zone,
  created_at timestamp with time zone,
  status text,
  category_id uuid,
  category jsonb,
  stock jsonb,
  is_core boolean,
  total_count integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tokens text[];
  v_patterns text[];
  v_has_term boolean := (p_term IS NOT NULL AND trim(p_term) <> '');
BEGIN
  PERFORM public.fn_assert_company_access(p_company_id);

  IF v_has_term THEN
    v_tokens := regexp_split_to_array(public.normalize_arabic(trim(p_term)), E'\\s+');
    SELECT array_agg('%' || t || '%') INTO v_patterns
    FROM unnest(v_tokens) t
    WHERE trim(t) <> '';
    v_has_term := (v_patterns IS NOT NULL AND array_length(v_patterns, 1) > 0);
  END IF;

  RETURN QUERY
  WITH branch_stocked AS MATERIALIZED (
    SELECT DISTINCT ps_b.product_id
    FROM public.product_stock ps_b
    JOIN public.warehouses w_b
      ON w_b.id = ps_b.warehouse_id
     AND w_b.company_id = p_company_id
     AND w_b.deleted_at IS NULL
    WHERE p_branch_id IS NOT NULL
      AND ps_b.company_id = p_company_id
      AND w_b.branch_id = p_branch_id
      AND ps_b.quantity <> 0
  ),
  matched AS (
    SELECT
      p.id,
      COUNT(*) OVER()::integer AS total_count,
      CASE WHEN bs.product_id IS NOT NULL THEN 0 ELSE 1 END AS stock_rank,
      p.updated_at,
      p.created_at
    FROM public.products p
    LEFT JOIN branch_stocked bs ON bs.product_id = p.id
    WHERE p.company_id = p_company_id
      AND p.deleted_at IS NULL
      AND (p.status = 'active' OR p.status IS NULL)
      AND (p_is_core IS NULL OR p.is_core = p_is_core)
      AND (NOT v_has_term OR p.normalized_search_text LIKE ALL (v_patterns))
    ORDER BY
      CASE WHEN bs.product_id IS NOT NULL THEN 0 ELSE 1 END ASC,
      p.updated_at DESC,
      p.created_at DESC
    LIMIT p_limit
    OFFSET p_offset
  )
  SELECT
    p.id,
    p.company_id,
    p.name_ar,
    p.sku,
    p.part_number,
    p.brand,
    p.size,
    p.description,
    COALESCE(NULLIF(p.cost_price, 0), p.purchase_price, 0) AS purchase_price,
    COALESCE(p.sale_price, 0) AS sale_price,
    p.min_stock_level::numeric,
    p.unit,
    p.image_url,
    p.alternative_numbers,
    p.barcode,
    p.updated_at,
    p.created_at,
    p.status,
    p.category_id,
    CASE
      WHEN cat.id IS NOT NULL THEN jsonb_build_object('id', cat.id, 'name', cat.name)
      ELSE NULL::jsonb
    END AS category,
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'warehouse_id', ps.warehouse_id,
            'quantity', ps.quantity,
            'warehouse_name', w.name_ar,
            'location', w.location,
            'branch_id', w.branch_id,
            'branch_name', b.name,
            'branch_code', b.code
          )
          ORDER BY (p_branch_id IS NOT NULL AND w.branch_id = p_branch_id) DESC, ps.quantity DESC, w.name_ar ASC
        )
        FROM public.product_stock ps
        JOIN public.warehouses w
          ON w.id = ps.warehouse_id
         AND w.company_id = p_company_id
         AND w.deleted_at IS NULL
        LEFT JOIN public.branches b
          ON b.id = w.branch_id
        WHERE ps.product_id = p.id
          AND ps.company_id = p_company_id
      ),
      '[]'::jsonb
    ) AS stock,
    p.is_core,
    m.total_count
  FROM matched m
  JOIN public.products p ON p.id = m.id
  LEFT JOIN public.product_categories cat
    ON cat.id = p.category_id AND cat.company_id = p_company_id
  ORDER BY m.stock_rank ASC, m.updated_at DESC, m.created_at DESC;
END;
$function$;

-- 3. Wrap the 5 remaining bare auth.uid() calls in RLS policies with (select auth.uid())
DROP POLICY IF EXISTS watchdog_runs_select_company ON public.accounting_watchdog_runs;
CREATE POLICY watchdog_runs_select_company ON public.accounting_watchdog_runs
  FOR SELECT TO authenticated
  USING (
    is_super_admin()
    OR (company_id = get_user_company_id())
    OR EXISTS (
      SELECT 1 FROM public.user_company_roles ucr
      WHERE ucr.user_id = (select auth.uid())
        AND ucr.company_id = accounting_watchdog_runs.company_id
    )
  );

DROP POLICY IF EXISTS approval_requests_select_company ON public.approval_requests;
CREATE POLICY approval_requests_select_company ON public.approval_requests
  FOR SELECT TO authenticated
  USING (
    is_super_admin()
    OR (company_id = get_user_company_id())
    OR EXISTS (
      SELECT 1 FROM public.user_company_roles ucr
      WHERE ucr.user_id = (select auth.uid())
        AND ucr.company_id = approval_requests.company_id
    )
  );

DROP POLICY IF EXISTS approval_rules_select_company ON public.approval_rules;
CREATE POLICY approval_rules_select_company ON public.approval_rules
  FOR SELECT TO authenticated
  USING (
    is_super_admin()
    OR (company_id = get_user_company_id())
    OR EXISTS (
      SELECT 1 FROM public.user_company_roles ucr
      WHERE ucr.user_id = (select auth.uid())
        AND ucr.company_id = approval_rules.company_id
    )
  );

DROP POLICY IF EXISTS cashier_shift_counts_select_company ON public.cashier_shift_counts;
CREATE POLICY cashier_shift_counts_select_company ON public.cashier_shift_counts
  FOR SELECT TO authenticated
  USING (
    is_super_admin()
    OR (company_id = get_user_company_id())
    OR EXISTS (
      SELECT 1 FROM public.user_company_roles ucr
      WHERE ucr.user_id = (select auth.uid())
        AND ucr.company_id = cashier_shift_counts.company_id
    )
  );

DROP POLICY IF EXISTS cashier_shifts_select_company ON public.cashier_shifts;
CREATE POLICY cashier_shifts_select_company ON public.cashier_shifts
  FOR SELECT TO authenticated
  USING (
    is_super_admin()
    OR (company_id = get_user_company_id())
    OR EXISTS (
      SELECT 1 FROM public.user_company_roles ucr
      WHERE ucr.user_id = (select auth.uid())
        AND ucr.company_id = cashier_shifts.company_id
    )
  );
