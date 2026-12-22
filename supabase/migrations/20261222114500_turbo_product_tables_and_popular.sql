-- Turbo-charge product table loading (search_inventory_paginated & get_popular_products):
-- 1. Partial composite indexes so default table loads (31,278+ rows) use Index Scans
--    instead of full-table Seq Scan + Sort on every page/sort/tab switch.
-- 2. Rewrite search_inventory_paginated fast path when no search term is given:
--    use static whitelisted SQL ORDER BY on the exact indexed column (no giant CASE
--    blocking index usage), union branch-stocked rows first + remaining rows with LIMIT.
-- 3. Rewrite get_popular_products to aggregate sales counts on invoice_items FIRST
--    instead of 4-way LEFT JOINing all 31,278 products before LIMIT.

CREATE INDEX IF NOT EXISTS idx_products_active_updated_id
  ON public.products (company_id, updated_at DESC, created_at DESC, id ASC)
  WHERE deleted_at IS NULL AND (status = 'active' OR status IS NULL);

CREATE INDEX IF NOT EXISTS idx_products_active_created_id
  ON public.products (company_id, created_at DESC, id ASC)
  WHERE deleted_at IS NULL AND (status = 'active' OR status IS NULL);

CREATE INDEX IF NOT EXISTS idx_products_active_name_id
  ON public.products (company_id, name_ar ASC, id ASC)
  WHERE deleted_at IS NULL AND (status = 'active' OR status IS NULL);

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
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tokens text[];
  v_patterns text[];
  v_has_term boolean := (p_term IS NOT NULL AND trim(p_term) <> '');
  v_sort_key text := lower(coalesce(nullif(trim(p_sort_key), ''), 'updated_at'));
  v_is_asc boolean := (lower(coalesce(trim(p_sort_dir), 'desc')) = 'asc');
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 50), 500));
  v_offset integer := GREATEST(0, COALESCE(p_offset, 0));
  v_total integer;
  v_order_expr text;
  v_sql text;
BEGIN
  PERFORM public.fn_assert_company_access(p_company_id);

  IF v_sort_key NOT IN ('name_ar', 'sku', 'part_number', 'brand', 'sale_price', 'purchase_price', 'created_at', 'updated_at') THEN
    v_sort_key := 'updated_at';
  END IF;

  IF v_has_term THEN
    v_tokens := regexp_split_to_array(public.normalize_arabic(trim(p_term)), E'\\s+');
    SELECT array_agg('%' || t || '%') INTO v_patterns
    FROM unnest(v_tokens) t
    WHERE trim(t) <> '';
    v_has_term := (v_patterns IS NOT NULL AND array_length(v_patterns, 1) > 0);
  END IF;

  -- Whitelisted ORDER BY expression so Postgres can pick the exact B-tree index
  v_order_expr := CASE v_sort_key
    WHEN 'name_ar' THEN CASE WHEN v_is_asc THEN 'p.name_ar ASC NULLS LAST, p.updated_at DESC, p.created_at DESC, p.id ASC' ELSE 'p.name_ar DESC NULLS LAST, p.updated_at DESC, p.created_at DESC, p.id ASC' END
    WHEN 'sku' THEN CASE WHEN v_is_asc THEN 'p.sku ASC NULLS LAST, p.updated_at DESC, p.created_at DESC, p.id ASC' ELSE 'p.sku DESC NULLS LAST, p.updated_at DESC, p.created_at DESC, p.id ASC' END
    WHEN 'part_number' THEN CASE WHEN v_is_asc THEN 'p.part_number ASC NULLS LAST, p.updated_at DESC, p.created_at DESC, p.id ASC' ELSE 'p.part_number DESC NULLS LAST, p.updated_at DESC, p.created_at DESC, p.id ASC' END
    WHEN 'brand' THEN CASE WHEN v_is_asc THEN 'p.brand ASC NULLS LAST, p.updated_at DESC, p.created_at DESC, p.id ASC' ELSE 'p.brand DESC NULLS LAST, p.updated_at DESC, p.created_at DESC, p.id ASC' END
    WHEN 'sale_price' THEN CASE WHEN v_is_asc THEN 'COALESCE(p.sale_price, 0) ASC, p.updated_at DESC, p.created_at DESC, p.id ASC' ELSE 'COALESCE(p.sale_price, 0) DESC, p.updated_at DESC, p.created_at DESC, p.id ASC' END
    WHEN 'purchase_price' THEN CASE WHEN v_is_asc THEN 'COALESCE(NULLIF(p.cost_price, 0), p.purchase_price, 0) ASC, p.updated_at DESC, p.created_at DESC, p.id ASC' ELSE 'COALESCE(NULLIF(p.cost_price, 0), p.purchase_price, 0) DESC, p.updated_at DESC, p.created_at DESC, p.id ASC' END
    WHEN 'created_at' THEN CASE WHEN v_is_asc THEN 'p.created_at ASC NULLS LAST, p.updated_at DESC, p.id ASC' ELSE 'p.created_at DESC NULLS LAST, p.updated_at DESC, p.id ASC' END
    ELSE CASE WHEN v_is_asc THEN 'p.updated_at ASC NULLS LAST, p.created_at DESC, p.id ASC' ELSE 'p.updated_at DESC, p.created_at DESC, p.id ASC' END
  END;

  IF NOT v_has_term THEN
    -- Fast index-only count (no giant window sort across 31k rows)
    SELECT COUNT(*)::integer INTO v_total
    FROM public.products p
    WHERE p.company_id = p_company_id
      AND p.deleted_at IS NULL
      AND (p.status = 'active' OR p.status IS NULL)
      AND (p_is_core IS NULL OR p.is_core = p_is_core);

    IF p_branch_id IS NULL THEN
      v_sql := format($f$
        WITH page_ids AS (
          SELECT p.id, row_number() OVER () AS rn
          FROM (
            SELECT p.id
            FROM public.products p
            WHERE p.company_id = $1
              AND p.deleted_at IS NULL
              AND (p.status = 'active' OR p.status IS NULL)
              AND ($2::boolean IS NULL OR p.is_core = $2)
            ORDER BY %s
            LIMIT $3 OFFSET $4
          ) p
        )
        SELECT
          p.id, p.company_id, p.name_ar, p.sku, p.part_number, p.brand, p.size, p.description,
          COALESCE(NULLIF(p.cost_price, 0), p.purchase_price, 0) AS purchase_price,
          COALESCE(p.sale_price, 0) AS sale_price,
          p.min_stock_level::numeric, p.unit, p.image_url, p.alternative_numbers, p.barcode,
          p.updated_at, p.created_at, p.status, p.category_id,
          CASE WHEN cat.id IS NOT NULL THEN jsonb_build_object('id', cat.id, 'name', cat.name) ELSE NULL::jsonb END AS category,
          COALESCE((
            SELECT jsonb_agg(
              jsonb_build_object(
                'warehouse_id', ps.warehouse_id, 'quantity', ps.quantity,
                'warehouse_name', w.name_ar, 'location', w.location,
                'branch_id', w.branch_id, 'branch_name', b.name, 'branch_code', b.code
              )
              ORDER BY ps.quantity DESC, w.name_ar ASC
            )
            FROM public.product_stock ps
            JOIN public.warehouses w ON w.id = ps.warehouse_id AND w.company_id = $1 AND w.deleted_at IS NULL
            LEFT JOIN public.branches b ON b.id = w.branch_id
            WHERE ps.product_id = p.id AND ps.company_id = $1
          ), '[]'::jsonb) AS stock,
          p.is_core,
          $5::integer AS total_count
        FROM page_ids m
        JOIN public.products p ON p.id = m.id
        LEFT JOIN public.product_categories cat ON cat.id = p.category_id AND cat.company_id = $1
        ORDER BY m.rn ASC
      $f$, v_order_expr);
      RETURN QUERY EXECUTE v_sql USING p_company_id, p_is_core, v_limit, v_offset, v_total;
      RETURN;
    ELSE
      -- Two-slice union: stocked-in-branch items first (tiny set, indexed), then unstocked via exact B-tree index
      v_sql := format($f$
        WITH branch_stocked AS MATERIALIZED (
          SELECT DISTINCT ps_b.product_id
          FROM public.product_stock ps_b
          JOIN public.warehouses w_b
            ON w_b.id = ps_b.warehouse_id
           AND w_b.company_id = $1
           AND w_b.deleted_at IS NULL
          WHERE ps_b.company_id = $1
            AND w_b.branch_id = $6
            AND ps_b.quantity <> 0
        ),
        stocked_sorted AS (
          SELECT p.id, 0 AS grp, row_number() OVER (ORDER BY %s) AS ord
          FROM branch_stocked bs
          JOIN public.products p ON p.id = bs.product_id
          WHERE p.company_id = $1
            AND p.deleted_at IS NULL
            AND (p.status = 'active' OR p.status IS NULL)
            AND ($2::boolean IS NULL OR p.is_core = $2)
        ),
        stocked_cnt AS (
          SELECT COUNT(*)::integer AS cnt FROM stocked_sorted
        ),
        unstocked_slice AS (
          SELECT p.id, 1 AS grp, row_number() OVER () AS ord
          FROM (
            SELECT p.id
            FROM public.products p
            WHERE p.company_id = $1
              AND p.deleted_at IS NULL
              AND (p.status = 'active' OR p.status IS NULL)
              AND ($2::boolean IS NULL OR p.is_core = $2)
              AND NOT EXISTS (SELECT 1 FROM branch_stocked bs WHERE bs.product_id = p.id)
            ORDER BY %s
            LIMIT GREATEST(0, ($3 + $4) - (SELECT cnt FROM stocked_cnt))
          ) p
        ),
        page_ids AS (
          SELECT u.id, row_number() OVER (ORDER BY u.grp ASC, u.ord ASC) AS rn
          FROM (
            SELECT id, grp, ord FROM stocked_sorted
            UNION ALL
            SELECT id, grp, ord FROM unstocked_slice
          ) u
          ORDER BY u.grp ASC, u.ord ASC
          LIMIT $3 OFFSET $4
        )
        SELECT
          p.id, p.company_id, p.name_ar, p.sku, p.part_number, p.brand, p.size, p.description,
          COALESCE(NULLIF(p.cost_price, 0), p.purchase_price, 0) AS purchase_price,
          COALESCE(p.sale_price, 0) AS sale_price,
          p.min_stock_level::numeric, p.unit, p.image_url, p.alternative_numbers, p.barcode,
          p.updated_at, p.created_at, p.status, p.category_id,
          CASE WHEN cat.id IS NOT NULL THEN jsonb_build_object('id', cat.id, 'name', cat.name) ELSE NULL::jsonb END AS category,
          COALESCE((
            SELECT jsonb_agg(
              jsonb_build_object(
                'warehouse_id', ps.warehouse_id, 'quantity', ps.quantity,
                'warehouse_name', w.name_ar, 'location', w.location,
                'branch_id', w.branch_id, 'branch_name', b.name, 'branch_code', b.code
              )
              ORDER BY (w.branch_id = $6) DESC, ps.quantity DESC, w.name_ar ASC
            )
            FROM public.product_stock ps
            JOIN public.warehouses w ON w.id = ps.warehouse_id AND w.company_id = $1 AND w.deleted_at IS NULL
            LEFT JOIN public.branches b ON b.id = w.branch_id
            WHERE ps.product_id = p.id AND ps.company_id = $1
          ), '[]'::jsonb) AS stock,
          p.is_core,
          $5::integer AS total_count
        FROM page_ids m
        JOIN public.products p ON p.id = m.id
        LEFT JOIN public.product_categories cat ON cat.id = p.category_id AND cat.company_id = $1
        ORDER BY m.rn ASC
      $f$, v_order_expr, v_order_expr);
      RETURN QUERY EXECUTE v_sql USING p_company_id, p_is_core, v_limit, v_offset, v_total, p_branch_id;
      RETURN;
    END IF;
  END IF;

  -- Search-term path using trigram GIN index + exact whitelisted sort
  v_sql := format($f$
    WITH branch_stocked AS MATERIALIZED (
      SELECT DISTINCT ps_b.product_id
      FROM public.product_stock ps_b
      JOIN public.warehouses w_b
        ON w_b.id = ps_b.warehouse_id
       AND w_b.company_id = $1
       AND w_b.deleted_at IS NULL
      WHERE $6::uuid IS NOT NULL
        AND ps_b.company_id = $1
        AND w_b.branch_id = $6
        AND ps_b.quantity <> 0
    ),
    matched AS (
      SELECT
        p.id,
        COUNT(*) OVER()::integer AS total_count,
        row_number() OVER (ORDER BY (CASE WHEN bs.product_id IS NOT NULL THEN 0 ELSE 1 END) ASC, %s) AS rn
      FROM public.products p
      LEFT JOIN branch_stocked bs ON bs.product_id = p.id
      WHERE p.company_id = $1
        AND p.deleted_at IS NULL
        AND (p.status = 'active' OR p.status IS NULL)
        AND ($2::boolean IS NULL OR p.is_core = $2)
        AND p.normalized_search_text LIKE ALL ($5::text[])
      ORDER BY (CASE WHEN bs.product_id IS NOT NULL THEN 0 ELSE 1 END) ASC, %s
      LIMIT $3 OFFSET $4
    )
    SELECT
      p.id, p.company_id, p.name_ar, p.sku, p.part_number, p.brand, p.size, p.description,
      COALESCE(NULLIF(p.cost_price, 0), p.purchase_price, 0) AS purchase_price,
      COALESCE(p.sale_price, 0) AS sale_price,
      p.min_stock_level::numeric, p.unit, p.image_url, p.alternative_numbers, p.barcode,
      p.updated_at, p.created_at, p.status, p.category_id,
      CASE WHEN cat.id IS NOT NULL THEN jsonb_build_object('id', cat.id, 'name', cat.name) ELSE NULL::jsonb END AS category,
      COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'warehouse_id', ps.warehouse_id, 'quantity', ps.quantity,
            'warehouse_name', w.name_ar, 'location', w.location,
            'branch_id', w.branch_id, 'branch_name', b.name, 'branch_code', b.code
          )
          ORDER BY ($6::uuid IS NOT NULL AND w.branch_id = $6) DESC, ps.quantity DESC, w.name_ar ASC
        )
        FROM public.product_stock ps
        JOIN public.warehouses w ON w.id = ps.warehouse_id AND w.company_id = $1 AND w.deleted_at IS NULL
        LEFT JOIN public.branches b ON b.id = w.branch_id
        WHERE ps.product_id = p.id AND ps.company_id = $1
      ), '[]'::jsonb) AS stock,
      p.is_core,
      m.total_count
    FROM matched m
    JOIN public.products p ON p.id = m.id
    LEFT JOIN public.product_categories cat ON cat.id = p.category_id AND cat.company_id = $1
    ORDER BY m.rn ASC
  $f$, v_order_expr, v_order_expr);
  RETURN QUERY EXECUTE v_sql USING p_company_id, p_is_core, v_limit, v_offset, v_patterns, p_branch_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_popular_products(
  p_company_id uuid,
  p_limit integer DEFAULT 20
)
RETURNS TABLE(
  id uuid,
  name_ar text,
  sku text,
  part_number text,
  brand text,
  sale_price numeric,
  cost_price numeric,
  barcode text,
  category_name text,
  total_stock numeric,
  min_stock_level integer,
  status text,
  image_url text,
  sales_count bigint
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 20), 200));
BEGIN
  PERFORM public.fn_assert_company_access(p_company_id);

  RETURN QUERY
  WITH top_sold AS (
    SELECT ii.product_id, COUNT(ii.id) AS cnt
    FROM public.invoice_items ii
    JOIN public.invoices i ON i.id = ii.invoice_id
    WHERE i.company_id = p_company_id
      AND i.type = 'sale'
      AND i.status IN ('posted', 'paid', 'partially_paid')
      AND i.deleted_at IS NULL
      AND ii.product_id IS NOT NULL
    GROUP BY ii.product_id
    ORDER BY cnt DESC
    LIMIT v_limit * 2
  ),
  active_top AS (
    SELECT p.id, ts.cnt AS sales_count, p.updated_at
    FROM top_sold ts
    JOIN public.products p ON p.id = ts.product_id
    WHERE p.company_id = p_company_id
      AND p.deleted_at IS NULL
      AND p.status = 'active'
    ORDER BY ts.cnt DESC, p.updated_at DESC
    LIMIT v_limit
  ),
  fallback_fill AS (
    SELECT p.id, 0::bigint AS sales_count, p.updated_at
    FROM public.products p
    WHERE p.company_id = p_company_id
      AND p.deleted_at IS NULL
      AND p.status = 'active'
      AND NOT EXISTS (SELECT 1 FROM active_top a WHERE a.id = p.id)
    ORDER BY p.updated_at DESC
    LIMIT GREATEST(0, v_limit - (SELECT COUNT(*)::integer FROM active_top))
  ),
  chosen AS (
    SELECT * FROM active_top
    UNION ALL
    SELECT * FROM fallback_fill
  )
  SELECT
    p.id, p.name_ar, p.sku, p.part_number, p.brand,
    p.sale_price, p.cost_price, p.barcode,
    pc.name AS category_name,
    COALESCE(stk.total_stock, 0) AS total_stock,
    p.min_stock_level, p.status, p.image_url,
    c.sales_count
  FROM chosen c
  JOIN public.products p ON p.id = c.id
  LEFT JOIN public.product_categories pc ON pc.id = p.category_id
  LEFT JOIN LATERAL (
    SELECT SUM(ps.quantity) AS total_stock
    FROM public.product_stock ps
    WHERE ps.product_id = p.id AND ps.company_id = p_company_id
  ) stk ON true
  ORDER BY c.sales_count DESC, c.updated_at DESC
  LIMIT v_limit;
END;
$function$;
