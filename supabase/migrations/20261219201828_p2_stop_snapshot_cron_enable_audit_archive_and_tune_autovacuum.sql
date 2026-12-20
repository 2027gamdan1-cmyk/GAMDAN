-- Migration: p2_stop_snapshot_cron_enable_audit_archive_and_tune_autovacuum
-- Applied on live Supabase (dagfjncoullstrhbjssr) as version 20261219201828

-- 1. Stop daily cron job #4 feeding inv_daily_availability_snapshots (stops +50k rows/day growth immediately)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'inv_intelligence_daily_maintenance') THEN
    PERFORM cron.unschedule('inv_intelligence_daily_maintenance');
  END IF;
END $$;

-- 2. Schedule automatic weekly archiving of audit_logs (>60 days -> audit_logs_archive)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'audit-logs-weekly-archive') THEN
    PERFORM cron.schedule(
      'audit-logs-weekly-archive',
      '0 2 * * 0',
      $cron$SELECT public.fn_archive_old_audit_logs(60, 50000);$cron$
    );
  END IF;
END $$;

-- 3. Lower autovacuum/autoanalyze scale factors on the 7 core high-write ERP tables
ALTER TABLE public.journal_entry_lines SET (autovacuum_analyze_scale_factor = 0.02, autovacuum_vacuum_scale_factor = 0.05);
ALTER TABLE public.invoices            SET (autovacuum_analyze_scale_factor = 0.02, autovacuum_vacuum_scale_factor = 0.05);
ALTER TABLE public.invoice_items       SET (autovacuum_analyze_scale_factor = 0.02, autovacuum_vacuum_scale_factor = 0.05);
ALTER TABLE public.journal_entries     SET (autovacuum_analyze_scale_factor = 0.02, autovacuum_vacuum_scale_factor = 0.05);
ALTER TABLE public.payments            SET (autovacuum_analyze_scale_factor = 0.02, autovacuum_vacuum_scale_factor = 0.05);
ALTER TABLE public.products            SET (autovacuum_analyze_scale_factor = 0.02, autovacuum_vacuum_scale_factor = 0.05);
ALTER TABLE public.product_stock       SET (autovacuum_analyze_scale_factor = 0.02, autovacuum_vacuum_scale_factor = 0.05);
