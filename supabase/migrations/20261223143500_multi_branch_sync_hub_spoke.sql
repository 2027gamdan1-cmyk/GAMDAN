-- =============================================================================
-- Multi-Branch Hub-and-Spoke Realtime Sync Infrastructure
-- =============================================================================
-- Connects separate Supabase branch databases (WA Hub <-> GM Spoke 1 <-> MO Spoke 2)
-- using an idempotent outbox + loop-prevention flag (app.is_syncing).
-- Note: Zero old Ghamdan data is migrated; only schema and routing metadata.
-- =============================================================================

-- 1. Branch routing registry
CREATE TABLE IF NOT EXISTS public.branch_sync_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  branch_code text NOT NULL,
  supabase_project_ref text NOT NULL,
  ingest_url text NOT NULL,
  is_hub boolean NOT NULL DEFAULT false,
  is_local boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  last_synced_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_branch_sync_targets_company_code UNIQUE (company_id, branch_code),
  CONSTRAINT uq_branch_sync_targets_project_ref UNIQUE (supabase_project_ref),
  CONSTRAINT chk_branch_sync_targets_https CHECK (ingest_url ~ '^https://[a-z0-9-]+\.supabase\.co/functions/v1/sync-ingest$')
);

CREATE INDEX IF NOT EXISTS idx_branch_sync_targets_active
  ON public.branch_sync_targets (company_id, is_active) WHERE is_active;

ALTER TABLE public.branch_sync_targets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS branch_sync_targets_owner_read ON public.branch_sync_targets;
CREATE POLICY branch_sync_targets_owner_read ON public.branch_sync_targets
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_company_roles ucr
      WHERE ucr.user_id = (SELECT auth.uid())
        AND ucr.company_id = branch_sync_targets.company_id
        AND LOWER(BTRIM(ucr.role)) IN ('owner', 'admin')
    )
  );

-- 2. Idempotency ledger for incoming sync events (prevents duplicate application)
CREATE TABLE IF NOT EXISTS public.sync_received_events (
  event_id uuid PRIMARY KEY,
  source_branch_code text NOT NULL,
  entity text NOT NULL,
  operation text NOT NULL,
  entity_id uuid,
  received_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sync_received_events_received_at
  ON public.sync_received_events (received_at);

ALTER TABLE public.sync_received_events ENABLE ROW LEVEL SECURITY;
-- Locked down: accessed strictly via service_role / SECURITY DEFINER RPC.

-- Ensure multi-spoke fan-out never overwrites another branch's pending outbox event
ALTER TABLE public.sync_outbox
  DROP CONSTRAINT IF EXISTS sync_outbox_entity_entity_id_operation_key;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.sync_outbox'::regclass
      AND conname = 'sync_outbox_entity_id_op_target_key'
  ) THEN
    ALTER TABLE public.sync_outbox
      ADD CONSTRAINT sync_outbox_entity_id_op_target_key
      UNIQUE (entity, entity_id, operation, target_ref);
  END IF;
END $$;

-- Keep legacy EFA12026 enqueue_sync_event() compatible with the 4-column unique constraint
UPDATE public.sync_outbox SET target_ref = 'EFA12026' WHERE target_ref IS NULL;

CREATE OR REPLACE FUNCTION public.enqueue_sync_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  rec jsonb := case when TG_OP = 'DELETE' then to_jsonb(OLD) else to_jsonb(NEW) end;
  v_branch uuid := (rec->>'branch_id')::uuid;
  v_entity text;
  v_op text := lower(TG_OP);
  v_operation text;
  v_num text;
begin
  if current_setting('app.is_syncing', true) = 'true' then
    return coalesce(NEW, OLD);
  end if;

  if TG_TABLE_NAME = 'invoices' then
    v_entity := case when rec->>'type' = 'sale' then 'invoice_sale' else 'invoice_purchase' end;
  elsif TG_TABLE_NAME = 'payments' then
    v_entity := case when rec->>'type' = 'receipt' then 'receipt' else 'disbursement' end;
  else
    return coalesce(NEW, OLD);
  end if;

  if v_branch is distinct from '9c2e5d71-3a8f-4b6c-8d24-1e7f0a9b6c58'::uuid then
    return coalesce(NEW, OLD);
  end if;

  v_operation := case when v_op = 'delete' then 'delete' else 'create' end;

  if v_op = 'delete' then
    v_entity := v_entity || '_delete';
  end if;

  v_num := coalesce(rec->>'invoice_number', rec->>'payment_number');

  insert into public.sync_outbox (entity, entity_id, operation, branch_id, state, target_db, target_ref, payload, changed_at)
  values (v_entity, (rec->>'id')::uuid, v_operation, v_branch, 'pending', 'EFA12026', 'EFA12026',
          jsonb_build_object(
            'number', v_num,
            'event', v_op,
            'payment_method', rec->>'payment_method',
            'currency', rec->>'currency_code',
            'exchange_rate', rec->>'exchange_rate',
            'doc_total', coalesce(rec->>'total_document_amount', rec->>'amount'),
            'base_total', coalesce(rec->>'total_amount', rec->>'amount'),
            'issue_date', coalesce(rec->>'issue_date', rec->>'payment_date'),
            'notes', rec->>'notes',
            'party_id', rec->>'party_id',
            'status', rec->>'status'),
          now())
  on conflict (entity, entity_id, operation, target_ref) do update
    set state = 'pending', payload = excluded.payload, changed_at = now(),
        updated_at = now(), last_error = null;

  return coalesce(NEW, OLD);
end $function$;

-- 3. Loop-safe generic outbox enqueue trigger for shared master/interbranch tables
CREATE OR REPLACE FUNCTION public.fn_enqueue_branch_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_rec jsonb := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  v_entity_id uuid;
  v_company_id uuid;
  v_branch_id uuid;
  v_op text := LOWER(TG_OP);
  v_local_ref text;
  v_target record;
BEGIN
  -- Loop prevention: never re-emit changes applied by sync-ingest
  IF current_setting('app.is_syncing', true) = 'true' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  -- Never enqueue legacy/no-op tables or rows without UUID primary key
  IF NOT (v_rec ? 'id') OR NULLIF(v_rec->>'id', '') IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  v_entity_id := (v_rec->>'id')::uuid;
  v_company_id := NULLIF(v_rec->>'company_id', '')::uuid;
  v_branch_id := NULLIF(v_rec->>'branch_id', '')::uuid;

  -- Strip generated/heavy columns before syncing
  IF TG_TABLE_NAME = 'products' THEN
    v_rec := v_rec - 'global_search_text' - 'normalized_search_text' - 'search_vector'
                     - 'updated_by' - 'classification_reviewed_by';
    IF jsonb_typeof(v_rec->'specifications') = 'string'
       AND left(v_rec->>'specifications', 1) = '{' THEN
      v_rec := jsonb_set(
        v_rec,
        '{specifications}',
        to_jsonb(((v_rec->>'specifications')::jsonb - 'mizan' - 'mizanAliases')::text)
      );
    END IF;
  ELSIF TG_TABLE_NAME IN ('parties', 'accounts') THEN
    v_rec := v_rec - 'updated_by';
  ELSIF TG_TABLE_NAME = 'exchange_rates' THEN
    v_rec := v_rec - 'created_by';
  END IF;

  SELECT supabase_project_ref INTO v_local_ref
  FROM public.branch_sync_targets
  WHERE is_local = true
    AND (v_company_id IS NULL OR company_id = v_company_id)
  LIMIT 1;

  -- Fan-out to every active remote target for this company (or Hub if configured)
  FOR v_target IN
    SELECT branch_code, supabase_project_ref
    FROM public.branch_sync_targets
    WHERE is_active = true
      AND is_local = false
      AND (v_company_id IS NULL OR company_id = v_company_id)
  LOOP
    INSERT INTO public.sync_outbox (
      entity, entity_id, operation, branch_id, state,
      target_db, target_ref, payload, changed_at, next_retry_at, correlation_id
    )
    VALUES (
      TG_TABLE_NAME, v_entity_id, v_op, v_branch_id, 'pending',
      v_target.branch_code, v_target.supabase_project_ref, v_rec, now(), now(), gen_random_uuid()
    )
    ON CONFLICT (entity, entity_id, operation, target_ref) DO UPDATE
      SET state = 'pending',
          payload = EXCLUDED.payload,
          target_db = EXCLUDED.target_db,
          attempts = 0,
          last_error = NULL,
          changed_at = now(),
          next_retry_at = now(),
          updated_at = now();
  END LOOP;

  RETURN COALESCE(NEW, OLD);
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_enqueue_branch_sync() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_enqueue_branch_sync() TO service_role;

-- 4. Idempotent incoming sync applier (service_role only, sets app.is_syncing = 'true')
DROP FUNCTION IF EXISTS public.fn_apply_sync_event(uuid, text, text, text, jsonb);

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
        is_core, item_type, origin_country, quality_grade, classification_status
      )
      SELECT
        r.id, r.company_id, r.name_ar, r.sku, r.part_number, r.brand, r.description, r.size,
        r.specifications, r.unit, r.purchase_price, r.sale_price, r.image_url, r.barcode,
        r.alternative_numbers, r.status, r.min_stock_level, r.category_id, r.is_kit,
        r.has_core_charge, r.core_charge_amount, r.deleted_at, r.cost_price, r.location,
        r.is_core, r.item_type, r.origin_country, r.quality_grade, r.classification_status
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
        purchase_price = EXCLUDED.purchase_price,
        sale_price = EXCLUDED.sale_price,
        image_url = EXCLUDED.image_url,
        barcode = EXCLUDED.barcode,
        alternative_numbers = EXCLUDED.alternative_numbers,
        status = EXCLUDED.status,
        min_stock_level = EXCLUDED.min_stock_level,
        category_id = EXCLUDED.category_id,
        deleted_at = EXCLUDED.deleted_at,
        cost_price = EXCLUDED.cost_price,
        location = EXCLUDED.location,
        item_type = EXCLUDED.item_type,
        origin_country = EXCLUDED.origin_country,
        quality_grade = EXCLUDED.quality_grade,
        updated_at = now();
    ELSIF p_entity = 'product_categories' THEN
      INSERT INTO public.product_categories
      SELECT * FROM jsonb_populate_record(NULL::public.product_categories, v_clean)
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        parent_id = EXCLUDED.parent_id,
        deleted_at = EXCLUDED.deleted_at,
        updated_at = now();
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
        credit_limit = EXCLUDED.credit_limit,
        category_id = EXCLUDED.category_id,
        deleted_at = EXCLUDED.deleted_at,
        updated_at = now();
    ELSIF p_entity = 'exchange_rates' THEN
      v_clean := v_clean - 'created_by';
      INSERT INTO public.exchange_rates
      SELECT * FROM jsonb_populate_record(NULL::public.exchange_rates, v_clean)
      ON CONFLICT (id) DO UPDATE SET
        rate_to_base = EXCLUDED.rate_to_base,
        effective_date = EXCLUDED.effective_date,
        updated_at = now();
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
        updated_at = now();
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

REVOKE ALL ON FUNCTION public.fn_apply_sync_event(uuid, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_apply_sync_event(uuid, text, text, text, jsonb) TO service_role;

-- 5. Seed retention cleanup for sync_received_events inside free_tier_space_hygiene (keep 30 days)
--    (Handled gracefully if needed via separate scheduled statement)
