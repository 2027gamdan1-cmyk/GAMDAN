-- Harden public.fn_apply_sync_event against stale out-of-order overwrites
-- and protect branch-local accounting valuation (cost_price, purchase_price, credit_limit).
-- Applied strictly to non-financial master-data sync only.

CREATE OR REPLACE FUNCTION public.fn_apply_sync_event(
  p_event_id uuid,
  p_source_branch_code text,
  p_entity text,
  p_operation text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_entity_id uuid := NULLIF(p_payload->>'id', '')::uuid;
  v_clean jsonb := p_payload;
BEGIN
  IF p_event_id IS NULL OR p_entity IS NULL OR p_operation IS NULL OR p_payload IS NULL THEN
    RAISE EXCEPTION 'invalid_sync_payload: بيانات حدث المزامنة غير مكتملة';
  END IF;

  -- Idempotency check
  IF EXISTS (SELECT 1 FROM public.sync_received_events WHERE event_id = p_event_id) THEN
    RETURN jsonb_build_object('status', 'duplicate_ignored', 'event_id', p_event_id);
  END IF;

  -- Prevent outgoing trigger echo
  PERFORM set_config('app.is_syncing', 'true', true);

  IF NOT (v_clean ? 'created_at') OR v_clean->>'created_at' IS NULL THEN
    v_clean := v_clean || jsonb_build_object('created_at', now());
  END IF;
  IF NOT (v_clean ? 'updated_at') OR v_clean->>'updated_at' IS NULL THEN
    v_clean := v_clean || jsonb_build_object('updated_at', now());
  END IF;

  IF p_operation = 'delete' THEN
    IF p_entity = 'products' THEN
      UPDATE public.products SET deleted_at = COALESCE(deleted_at, now()) WHERE id = v_entity_id;
    ELSIF p_entity = 'product_categories' THEN
      UPDATE public.product_categories SET deleted_at = COALESCE(deleted_at, now()) WHERE id = v_entity_id;
    ELSIF p_entity = 'parties' THEN
      UPDATE public.parties SET deleted_at = COALESCE(deleted_at, now()) WHERE id = v_entity_id;
    ELSIF p_entity = 'accounts' THEN
      UPDATE public.accounts SET deleted_at = COALESCE(deleted_at, now()) WHERE id = v_entity_id;
    ELSIF p_entity = 'exchange_rates' THEN
      DELETE FROM public.exchange_rates WHERE id = v_entity_id;
    ELSE
      RAISE EXCEPTION 'unsupported_sync_entity: الكيان (%) غير مسموح به في المزامنة', p_entity;
    END IF;
  ELSE
    IF p_entity = 'products' THEN
      v_clean := v_clean - 'global_search_text' - 'normalized_search_text' - 'search_vector'
                         - 'updated_by' - 'classification_reviewed_by';
      INSERT INTO public.products (
        id, company_id, name_ar, sku, part_number, brand, description, size,
        specifications, unit, purchase_price, sale_price, image_url, barcode,
        alternative_numbers, status, min_stock_level, category_id, is_kit,
        has_core_charge, core_charge_amount, deleted_at, cost_price, location,
        is_core, item_type, origin_country, quality_grade, classification_status,
        updated_at
      )
      SELECT
        r.id, r.company_id, r.name_ar, r.sku, r.part_number, r.brand, r.description, r.size,
        r.specifications, r.unit, r.purchase_price, r.sale_price, r.image_url, r.barcode,
        r.alternative_numbers, r.status, r.min_stock_level, r.category_id, r.is_kit,
        r.has_core_charge, r.core_charge_amount, r.deleted_at, r.cost_price, r.location,
        r.is_core, r.item_type, r.origin_country, r.quality_grade, r.classification_status,
        COALESCE(r.updated_at, now())
      FROM jsonb_populate_record(NULL::public.products, v_clean) r
      ON CONFLICT (id) DO UPDATE SET
        name_ar = EXCLUDED.name_ar,
        sku = EXCLUDED.sku,
        part_number = EXCLUDED.part_number,
        brand = EXCLUDED.brand,
        description = EXCLUDED.description,
        size = EXCLUDED.size,
        specifications = EXCLUDED.specifications,
        unit = EXCLUDED.unit,
        -- Protect branch-local WAC/landed purchase cost; do NOT overwrite cost_price/purchase_price on conflict.
        sale_price = EXCLUDED.sale_price,
        image_url = EXCLUDED.image_url,
        barcode = EXCLUDED.barcode,
        alternative_numbers = EXCLUDED.alternative_numbers,
        status = EXCLUDED.status,
        min_stock_level = EXCLUDED.min_stock_level,
        category_id = EXCLUDED.category_id,
        deleted_at = EXCLUDED.deleted_at,
        location = EXCLUDED.location,
        item_type = EXCLUDED.item_type,
        origin_country = EXCLUDED.origin_country,
        quality_grade = EXCLUDED.quality_grade,
        updated_at = EXCLUDED.updated_at
      WHERE public.products.updated_at IS NULL
         OR EXCLUDED.updated_at >= public.products.updated_at;

    ELSIF p_entity = 'product_categories' THEN
      INSERT INTO public.product_categories
      SELECT * FROM jsonb_populate_record(NULL::public.product_categories, v_clean)
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        parent_id = EXCLUDED.parent_id,
        deleted_at = EXCLUDED.deleted_at,
        updated_at = EXCLUDED.updated_at
      WHERE public.product_categories.updated_at IS NULL
         OR EXCLUDED.updated_at >= public.product_categories.updated_at;

    ELSIF p_entity = 'parties' THEN
      v_clean := v_clean - 'updated_by';
      INSERT INTO public.parties
      SELECT * FROM jsonb_populate_record(NULL::public.parties, v_clean)
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        type = EXCLUDED.type,
        phone = EXCLUDED.phone,
        email = EXCLUDED.email,
        address = EXCLUDED.address,
        tax_number = EXCLUDED.tax_number,
        status = EXCLUDED.status,
        -- Protect branch-local credit_limit & branch_id ownership.
        category_id = EXCLUDED.category_id,
        deleted_at = EXCLUDED.deleted_at,
        updated_at = EXCLUDED.updated_at
      WHERE public.parties.updated_at IS NULL
         OR EXCLUDED.updated_at >= public.parties.updated_at;

    ELSIF p_entity = 'exchange_rates' THEN
      v_clean := v_clean - 'created_by';
      INSERT INTO public.exchange_rates
      SELECT * FROM jsonb_populate_record(NULL::public.exchange_rates, v_clean)
      ON CONFLICT (id) DO UPDATE SET
        rate_to_base = EXCLUDED.rate_to_base,
        effective_date = EXCLUDED.effective_date,
        updated_at = EXCLUDED.updated_at
      WHERE public.exchange_rates.updated_at IS NULL
         OR EXCLUDED.updated_at >= public.exchange_rates.updated_at;

    ELSIF p_entity = 'accounts' THEN
      v_clean := v_clean - 'updated_by';
      INSERT INTO public.accounts
      SELECT * FROM jsonb_populate_record(NULL::public.accounts, v_clean)
      ON CONFLICT (id) DO UPDATE SET
        name_ar = EXCLUDED.name_ar,
        name_en = EXCLUDED.name_en,
        parent_id = EXCLUDED.parent_id,
        is_active = EXCLUDED.is_active,
        allow_posting = EXCLUDED.allow_posting,
        deleted_at = EXCLUDED.deleted_at,
        updated_at = EXCLUDED.updated_at
      WHERE public.accounts.updated_at IS NULL
         OR EXCLUDED.updated_at >= public.accounts.updated_at;

    ELSE
      RAISE EXCEPTION 'unsupported_sync_entity: الكيان (%) غير مسموح به في المزامنة', p_entity;
    END IF;
  END IF;

  INSERT INTO public.sync_received_events (event_id, source_branch_code, entity, operation, entity_id)
  VALUES (p_event_id, COALESCE(p_source_branch_code, 'UNKNOWN'), p_entity, p_operation, v_entity_id);

  UPDATE public.branch_sync_targets
  SET last_synced_at = now(), last_error = NULL, updated_at = now()
  WHERE branch_code = p_source_branch_code;

  RETURN jsonb_build_object('status', 'applied', 'event_id', p_event_id, 'entity', p_entity, 'entity_id', v_entity_id);
END;
$function$;
