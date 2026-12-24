-- =============================================================================
-- Instant Event-Driven Sync Push (pg_net + Vault) & Live Checksum Health RPC
-- =============================================================================
-- 1. Adds statement-level AFTER INSERT OR UPDATE trigger on public.sync_outbox
--    that triggers sync-dispatch in < 2s using the local project ref from
--    public.branch_sync_targets and secret from vault.decrypted_secrets.
--    Safe by design:
--      - Zero hardcoded secrets or project refs
--      - Statement-level + transaction advisory lock prevents HTTP stampedes
--      - Exception-guarded so a pg_net error NEVER aborts business writes
--      - pg_cron (* * * * *) remains active as the retry safety net
-- 2. Adds public.fn_sync_health_summary(uuid) for zero-drift checksum audits
--    between WA (Hub), GM (Spoke 1), and future MO (Spoke 2).
-- =============================================================================

-- 1. Instant statement-level push dispatcher
CREATE OR REPLACE FUNCTION public.fn_notify_sync_dispatch()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_local_ref text;
  v_secret text;
  v_url text;
BEGIN
  -- Coalesce multiple outbox writes within the same transaction into a single push
  IF NOT pg_try_advisory_xact_lock(hashtextextended('interbranch_sync_dispatch_push', 0)) THEN
    RETURN NULL;
  END IF;

  -- Skip when there are no immediately eligible pending events
  IF NOT EXISTS (
    SELECT 1 FROM public.sync_outbox
    WHERE state = 'pending' AND next_retry_at <= now()
  ) THEN
    RETURN NULL;
  END IF;

  -- Read secret from Vault (never hardcoded); skip quietly if not configured yet
  SELECT decrypted_secret INTO v_secret
  FROM vault.decrypted_secrets
  WHERE name = 'interbranch_sync_secret'
  LIMIT 1;

  IF v_secret IS NULL OR btrim(v_secret) = '' THEN
    RETURN NULL;
  END IF;

  -- Derive local project endpoint dynamically from branch_sync_targets
  SELECT supabase_project_ref INTO v_local_ref
  FROM public.branch_sync_targets
  WHERE is_local = true AND is_active = true
  LIMIT 1;

  IF v_local_ref IS NULL OR v_local_ref !~ '^[a-z0-9-]+$' THEN
    RETURN NULL;
  END IF;

  v_url := 'https://' || v_local_ref || '.supabase.co/functions/v1/sync-dispatch';

  BEGIN
    PERFORM net.http_post(
      url := v_url,
      body := '{}'::jsonb,
      params := '{}'::jsonb,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-sync-secret', v_secret
      ),
      timeout_milliseconds := 5000
    );
  EXCEPTION WHEN OTHERS THEN
    -- Never block an accounting/catalog write due to transient HTTP/pg_net issues;
    -- pg_cron retries automatically every minute.
    NULL;
  END;

  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_notify_sync_dispatch() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_notify_sync_dispatch() TO service_role;

DROP TRIGGER IF EXISTS trg_notify_sync_dispatch ON public.sync_outbox;
CREATE TRIGGER trg_notify_sync_dispatch
  AFTER INSERT OR UPDATE ON public.sync_outbox
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.fn_notify_sync_dispatch();

-- 2. Live sync health & checksum summary RPC (owner/admin/service_role only)
DROP FUNCTION IF EXISTS public.fn_sync_health_summary(uuid);

CREATE OR REPLACE FUNCTION public.fn_sync_health_summary(p_company_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_claims text := current_setting('request.jwt.claims', true);
  v_uid uuid := auth.uid();
  v_company_id uuid := p_company_id;
  v_is_privileged boolean := false;
  v_local_branch text;
  v_local_ref text;
BEGIN
  IF v_claims IS NOT NULL AND btrim(v_claims) <> ''
     AND left(btrim(v_claims), 1) = '{'
     AND (v_claims::jsonb ->> 'role') = 'service_role' THEN
    v_is_privileged := true;
  ELSIF (v_claims IS NULL OR btrim(v_claims) = '')
        AND session_user IN ('postgres', 'supabase_admin') THEN
    v_is_privileged := true;
  ELSIF public.is_super_admin() THEN
    v_is_privileged := true;
  END IF;

  IF NOT v_is_privileged THEN
    IF v_uid IS NULL THEN
      RAISE EXCEPTION 'access_denied: يتطلب تسجيل الدخول' USING ERRCODE = '42501';
    END IF;
    IF v_company_id IS NULL THEN
      SELECT ucr.company_id INTO v_company_id
      FROM public.user_company_roles ucr
      WHERE ucr.user_id = v_uid
        AND LOWER(BTRIM(ucr.role)) IN ('owner', 'admin')
      ORDER BY ucr.created_at ASC
      LIMIT 1;
    END IF;
    IF v_company_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.user_company_roles ucr
      WHERE ucr.user_id = v_uid
        AND ucr.company_id = v_company_id
        AND LOWER(BTRIM(ucr.role)) IN ('owner', 'admin')
    ) THEN
      RAISE EXCEPTION 'access_denied: عرض صحة المزامنة متاح للمالك والمسؤول فقط' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT branch_code, supabase_project_ref
  INTO v_local_branch, v_local_ref
  FROM public.branch_sync_targets
  WHERE is_local = true
    AND (v_company_id IS NULL OR company_id = v_company_id)
  LIMIT 1;

  RETURN jsonb_build_object(
    'checked_at', now(),
    'local_branch_code', v_local_branch,
    'local_project_ref', v_local_ref,
    'secret_configured', EXISTS (
      SELECT 1 FROM vault.decrypted_secrets WHERE name = 'interbranch_sync_secret'
    ),
    'outbox', jsonb_build_object(
      'pending', (SELECT count(*) FROM public.sync_outbox WHERE state = 'pending'),
      'sent', (SELECT count(*) FROM public.sync_outbox WHERE state = 'sent'),
      'dead_letter', (SELECT count(*) FROM public.sync_outbox WHERE state = 'dead_letter'),
      'with_error', (SELECT count(*) FROM public.sync_outbox WHERE last_error IS NOT NULL)
    ),
    'dead_letter_unresolved', (SELECT count(*) FROM public.sync_dead_letter WHERE NOT resolved),
    'received_events_count', (SELECT count(*) FROM public.sync_received_events),
    'targets', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'branch_code', t.branch_code,
        'project_ref', t.supabase_project_ref,
        'is_hub', t.is_hub,
        'is_local', t.is_local,
        'is_active', t.is_active,
        'last_synced_at', t.last_synced_at,
        'last_error', t.last_error
      ) ORDER BY t.branch_code), '[]'::jsonb)
      FROM public.branch_sync_targets t
      WHERE v_company_id IS NULL OR t.company_id = v_company_id
    ),
    'checksums', jsonb_build_object(
      'products_count', (SELECT count(*) FROM public.products WHERE deleted_at IS NULL AND (v_company_id IS NULL OR company_id = v_company_id)),
      'products_sale_sum', (SELECT round(COALESCE(sum(sale_price), 0), 2) FROM public.products WHERE deleted_at IS NULL AND (v_company_id IS NULL OR company_id = v_company_id)),
      'products_cost_sum', (SELECT round(COALESCE(sum(cost_price), 0), 2) FROM public.products WHERE deleted_at IS NULL AND (v_company_id IS NULL OR company_id = v_company_id)),
      'categories_count', (SELECT count(*) FROM public.product_categories WHERE deleted_at IS NULL AND (v_company_id IS NULL OR company_id = v_company_id)),
      'parties_count', (SELECT count(*) FROM public.parties WHERE deleted_at IS NULL AND (v_company_id IS NULL OR company_id = v_company_id)),
      'accounts_count', (SELECT count(*) FROM public.accounts WHERE deleted_at IS NULL AND (v_company_id IS NULL OR company_id = v_company_id)),
      'exchange_rates_count', (SELECT count(*) FROM public.exchange_rates WHERE (v_company_id IS NULL OR company_id = v_company_id))
    ),
    'storage', jsonb_build_object(
      'db_size_mb', round((pg_database_size(current_database())::numeric / (1024 * 1024)), 2),
      'free_tier_limit_mb', 500,
      'free_tier_used_pct', round((pg_database_size(current_database())::numeric / (500.0 * 1024 * 1024)) * 100, 2)
    )
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_sync_health_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_sync_health_summary(uuid) TO authenticated, service_role;
