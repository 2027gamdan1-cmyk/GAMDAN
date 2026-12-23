-- =============================================================================
-- Free-Tier (500MB) Space Hygiene & Automatic Retention Policy
-- =============================================================================
-- Keeps the branch database permanently lean without ever deleting accounting
-- ledgers, invoices, payments, parties, or product catalog data.
-- =============================================================================

-- 1. Drop noisy line-item audit trigger (header-level trg_audit_invoices and
--    dirty-checked trg_audit_journal_entries remain active).
DROP TRIGGER IF EXISTS trg_audit_invoice_items ON public.invoice_items;

-- 2. Automatic retention cleanup function (postgres / service_role / cron only)
DROP FUNCTION IF EXISTS public.fn_free_tier_space_hygiene(integer);

CREATE OR REPLACE FUNCTION public.fn_free_tier_space_hygiene(p_retention_days integer DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_days        integer := GREATEST(7, COALESCE(p_retention_days, 30));
  v_short_days  integer := GREATEST(7, LEAST(v_days, 14));
  v_cutoff      timestamptz := now() - make_interval(days => v_days);
  v_short_cut   timestamptz := now() - make_interval(days => v_short_days);
  v_cnt         bigint;
  v_pruned      jsonb := '{}'::jsonb;
BEGIN
  DELETE FROM public.audit_logs WHERE created_at < v_cutoff;
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  v_pruned := v_pruned || jsonb_build_object('audit_logs', v_cnt);

  DELETE FROM public.audit_logs_archive WHERE created_at < v_cutoff;
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  v_pruned := v_pruned || jsonb_build_object('audit_logs_archive', v_cnt);

  DELETE FROM public.inv_daily_availability_snapshots WHERE created_at < v_short_cut;
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  v_pruned := v_pruned || jsonb_build_object('inv_daily_availability_snapshots', v_cnt);

  DELETE FROM public.sync_log WHERE created_at < v_short_cut;
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  v_pruned := v_pruned || jsonb_build_object('sync_log', v_cnt);

  DELETE FROM public.sync_run_log WHERE created_at < v_short_cut;
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  v_pruned := v_pruned || jsonb_build_object('sync_run_log', v_cnt);

  DELETE FROM public.ai_request_log WHERE created_at < v_cutoff;
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  v_pruned := v_pruned || jsonb_build_object('ai_request_log', v_cnt);

  DELETE FROM public.ai_usage_logs WHERE created_at < v_cutoff;
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  v_pruned := v_pruned || jsonb_build_object('ai_usage_logs', v_cnt);

  DELETE FROM public.csp_reports WHERE received_at < v_short_cut;
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  v_pruned := v_pruned || jsonb_build_object('csp_reports', v_cnt);

  DELETE FROM public.security_alerts WHERE detected_at < v_cutoff AND resolved_at IS NOT NULL;
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  v_pruned := v_pruned || jsonb_build_object('security_alerts', v_cnt);

  DELETE FROM cron.job_run_details WHERE end_time < now() - interval '7 days';
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  v_pruned := v_pruned || jsonb_build_object('cron_job_run_details', v_cnt);

  DELETE FROM net._http_response WHERE created < now() - interval '2 days';
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  v_pruned := v_pruned || jsonb_build_object('net_http_response', v_cnt);

  RETURN jsonb_build_object(
    'ran_at', now(),
    'retention_days', v_days,
    'pruned', v_pruned,
    'db_size_mb', round((pg_database_size(current_database())::numeric / (1024 * 1024)), 2),
    'free_tier_limit_mb', 500,
    'free_tier_used_pct', round((pg_database_size(current_database())::numeric / (500.0 * 1024 * 1024)) * 100, 2)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_free_tier_space_hygiene(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_free_tier_space_hygiene(integer) TO service_role;

-- 3. Schedule daily automated hygiene at 03:30 UTC (idempotent)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'free_tier_space_hygiene') THEN
    PERFORM cron.unschedule('free_tier_space_hygiene');
  END IF;
  PERFORM cron.schedule(
    'free_tier_space_hygiene',
    '30 3 * * *',
    $job$SELECT public.fn_free_tier_space_hygiene(30);$job$
  );
END $$;
