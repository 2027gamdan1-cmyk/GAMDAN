-- ============================================================================
-- Migration: Restore dynamic sort in search_inventory_paginated + guard drafts
--            against writes to completed/cancelled audit sessions.
-- Target:    ALNDARI ERP (zfglmfzisduofavjibby)
-- Rules:     Zero SQL overloads (exact same signatures).
-- ============================================================================

-- 1. Restore p_sort_key / p_sort_dir support in search_inventory_paginated
--    while keeping STABLE, single-pass COUNT(*) OVER(), and materialized branch stock.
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
  v_sort_key text := lower(coalesce(nullif(trim(p_sort_key), ''), 'updated_at'));
  v_is_asc boolean := (lower(coalesce(trim(p_sort_dir), 'desc')) = 'asc');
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
      p.name_ar AS s_name_ar,
      p.sku AS s_sku,
      p.part_number AS s_part_number,
      p.brand AS s_brand,
      COALESCE(p.sale_price, 0) AS s_sale_price,
      COALESCE(NULLIF(p.cost_price, 0), p.purchase_price, 0) AS s_purchase_price,
      p.updated_at AS s_updated_at,
      p.created_at AS s_created_at
    FROM public.products p
    LEFT JOIN branch_stocked bs ON bs.product_id = p.id
    WHERE p.company_id = p_company_id
      AND p.deleted_at IS NULL
      AND (p.status = 'active' OR p.status IS NULL)
      AND (p_is_core IS NULL OR p.is_core = p_is_core)
      AND (NOT v_has_term OR p.normalized_search_text LIKE ALL (v_patterns))
    ORDER BY
      CASE WHEN bs.product_id IS NOT NULL THEN 0 ELSE 1 END ASC,
      CASE WHEN v_is_asc AND v_sort_key = 'name_ar' THEN p.name_ar END ASC NULLS LAST,
      CASE WHEN NOT v_is_asc AND v_sort_key = 'name_ar' THEN p.name_ar END DESC NULLS LAST,
      CASE WHEN v_is_asc AND v_sort_key = 'sku' THEN p.sku END ASC NULLS LAST,
      CASE WHEN NOT v_is_asc AND v_sort_key = 'sku' THEN p.sku END DESC NULLS LAST,
      CASE WHEN v_is_asc AND v_sort_key = 'part_number' THEN p.part_number END ASC NULLS LAST,
      CASE WHEN NOT v_is_asc AND v_sort_key = 'part_number' THEN p.part_number END DESC NULLS LAST,
      CASE WHEN v_is_asc AND v_sort_key = 'brand' THEN p.brand END ASC NULLS LAST,
      CASE WHEN NOT v_is_asc AND v_sort_key = 'brand' THEN p.brand END DESC NULLS LAST,
      CASE WHEN v_is_asc AND v_sort_key = 'sale_price' THEN COALESCE(p.sale_price, 0) END ASC,
      CASE WHEN NOT v_is_asc AND v_sort_key = 'sale_price' THEN COALESCE(p.sale_price, 0) END DESC,
      CASE WHEN v_is_asc AND v_sort_key = 'purchase_price' THEN COALESCE(NULLIF(p.cost_price, 0), p.purchase_price, 0) END ASC,
      CASE WHEN NOT v_is_asc AND v_sort_key = 'purchase_price' THEN COALESCE(NULLIF(p.cost_price, 0), p.purchase_price, 0) END DESC,
      CASE WHEN v_is_asc AND v_sort_key = 'created_at' THEN p.created_at END ASC NULLS LAST,
      CASE WHEN NOT v_is_asc AND v_sort_key = 'created_at' THEN p.created_at END DESC NULLS LAST,
      CASE WHEN v_is_asc AND v_sort_key = 'updated_at' THEN p.updated_at END ASC NULLS LAST,
      CASE WHEN NOT v_is_asc AND v_sort_key = 'updated_at' THEN p.updated_at END DESC NULLS LAST,
      p.updated_at DESC,
      p.created_at DESC,
      p.id ASC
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
  ORDER BY
    m.stock_rank ASC,
    CASE WHEN v_is_asc AND v_sort_key = 'name_ar' THEN m.s_name_ar END ASC NULLS LAST,
    CASE WHEN NOT v_is_asc AND v_sort_key = 'name_ar' THEN m.s_name_ar END DESC NULLS LAST,
    CASE WHEN v_is_asc AND v_sort_key = 'sku' THEN m.s_sku END ASC NULLS LAST,
    CASE WHEN NOT v_is_asc AND v_sort_key = 'sku' THEN m.s_sku END DESC NULLS LAST,
    CASE WHEN v_is_asc AND v_sort_key = 'part_number' THEN m.s_part_number END ASC NULLS LAST,
    CASE WHEN NOT v_is_asc AND v_sort_key = 'part_number' THEN m.s_part_number END DESC NULLS LAST,
    CASE WHEN v_is_asc AND v_sort_key = 'brand' THEN m.s_brand END ASC NULLS LAST,
    CASE WHEN NOT v_is_asc AND v_sort_key = 'brand' THEN m.s_brand END DESC NULLS LAST,
    CASE WHEN v_is_asc AND v_sort_key = 'sale_price' THEN m.s_sale_price END ASC,
    CASE WHEN NOT v_is_asc AND v_sort_key = 'sale_price' THEN m.s_sale_price END DESC,
    CASE WHEN v_is_asc AND v_sort_key = 'purchase_price' THEN m.s_purchase_price END ASC,
    CASE WHEN NOT v_is_asc AND v_sort_key = 'purchase_price' THEN m.s_purchase_price END DESC,
    CASE WHEN v_is_asc AND v_sort_key = 'created_at' THEN m.s_created_at END ASC NULLS LAST,
    CASE WHEN NOT v_is_asc AND v_sort_key = 'created_at' THEN m.s_created_at END DESC NULLS LAST,
    CASE WHEN v_is_asc AND v_sort_key = 'updated_at' THEN m.s_updated_at END ASC NULLS LAST,
    CASE WHEN NOT v_is_asc AND v_sort_key = 'updated_at' THEN m.s_updated_at END DESC NULLS LAST,
    m.s_updated_at DESC,
    m.s_created_at DESC,
    m.id ASC;
END;
$function$;

-- 2. Prevent stale tabs from repopulating inventory_session_drafts after a session closes.
CREATE OR REPLACE FUNCTION public.fn_guard_inventory_session_draft_active()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_status text;
BEGIN
  IF NEW.items IS NULL OR jsonb_typeof(NEW.items) <> 'array' OR jsonb_array_length(NEW.items) = 0 THEN
    RETURN NEW;
  END IF;

  SELECT status INTO v_status
  FROM public.audit_sessions
  WHERE id = NEW.session_id;

  IF v_status IS NOT NULL AND v_status <> 'active' THEN
    -- Ignore late non-empty draft overwrites from stale browser tabs silently
    -- instead of resurrecting stale autosave prompts on completed sessions.
    RETURN NULL;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_inventory_session_draft_active ON public.inventory_session_drafts;
CREATE TRIGGER trg_guard_inventory_session_draft_active
  BEFORE INSERT OR UPDATE ON public.inventory_session_drafts
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_guard_inventory_session_draft_active();

-- Clean any stale non-empty drafts belonging to already completed/cancelled sessions
UPDATE public.inventory_session_drafts d
SET items = '[]'::jsonb, updated_at = NOW()
FROM public.audit_sessions s
WHERE s.id = d.session_id
  AND s.status <> 'active'
  AND jsonb_typeof(d.items) = 'array'
  AND jsonb_array_length(d.items) > 0;
