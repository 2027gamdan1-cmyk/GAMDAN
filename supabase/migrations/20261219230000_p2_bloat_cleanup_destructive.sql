-- =============================================================================
-- Migration: 20261219230000_p2_bloat_cleanup_destructive.sql
-- Project:   ALNDARI ERP (dagfjncoullstrhbjssr)
-- Purpose:   Phase P2 Destructive Bloat Cleanup (~650+ MB reclaimed)
--            - 3 dead migration/backup schemas (97 tables, 268.75 MB, 88 no_primary_key warnings, 2 SECURITY DEFINER views)
--            - inv_daily_availability_snapshots data + 2 dead 0-scan indexes (210 MB)
--            - 42 zero-row dead tables, 4 vw_sys_* views, 9 dead ENUMs, 29 dead/junk RPCs
--              (Automatically closes CRITICAL-01 cross-tenant leak on incentive_periods,
--               7 incentive_* RBAC bypasses, and phase3_cleanup_backups cross-tenant read leak!)
--            - 22 verified exact-duplicate / prefix-redundant / 0-1 scan dead indexes (~110+ MB)
--
-- INTENTIONALLY PRESERVED (referenced by live code / Edge Functions / RPCs / tests):
--   - public.prc_* & public.procurement_audit_logs (used by requisitionsApi.ts, crossBranchActivityService.ts, fn_merge_duplicate_product_v2, autonomous-intelligence-worker)
--   - public.tax_rates & public.fn_get_vat_return_report (used by invoicesApi.ts, react-query.tsx, trialBalanceService.ts, get_company_settings, get_invoice_with_items, setup_new_company)
--   - public.inv_intelligence_*, public.inv_autonomous_jobs, public.inv_agent_execution_logs (used by autonomous-intelligence-worker & telegram-intelligence-webhook)
--   - public.inv_daily_availability_snapshots EMPTY table shell (referenced by fn_merge_duplicate_product_v2)
--   - public.product_cost_cleanup_backup_wave73/75 & public.product_stock_wac_backup_wave75 (referenced in migrationContracts.test.ts)
--   - public.efa_journal_map, public.product_efa_alt, public.product_efa_map (active idx_scans)
--   - 10 security honeypot tables (admin_secrets, stripe_internal_accounts, etc. — intentional decoys)
--
-- Run in Supabase Dashboard SQL Editor:
--   https://supabase.com/dashboard/project/dagfjncoullstrhbjssr/sql/new
-- =============================================================================

BEGIN;

-- =============================================================================
-- PART 1: Reclaim ~210 MB from inv_daily_availability_snapshots & drop 3 dead schemas (~268.75 MB)
-- =============================================================================
TRUNCATE TABLE public.inv_daily_availability_snapshots;
DROP INDEX IF EXISTS public.idx_inv_daily_avail_lookup;
DROP INDEX IF EXISTS public.idx_fk_inv_daily_availability_snapshots_warehouse_id;

DROP SCHEMA IF EXISTS backup_20261113 CASCADE;
DROP SCHEMA IF EXISTS wael_mig CASCADE;
DROP SCHEMA IF EXISTS audit_mig CASCADE;

-- =============================================================================
-- PART 2: Drop 4 unused vw_sys_* views & 21 zero-row sys_* workflow tables
-- =============================================================================
DROP VIEW IF EXISTS public.vw_sys_event_bus_health;
DROP VIEW IF EXISTS public.vw_sys_infrastructure_metrics;
DROP VIEW IF EXISTS public.vw_sys_queue_metrics;
DROP VIEW IF EXISTS public.vw_sys_workflow_metrics;

DROP TABLE IF EXISTS
  public.sys_activity_log,
  public.sys_background_workers,
  public.sys_business_calendars,
  public.sys_config_registry,
  public.sys_dead_letter_queue,
  public.sys_domain_events,
  public.sys_error_codes,
  public.sys_feature_flags,
  public.sys_job_archive,
  public.sys_job_queue,
  public.sys_job_types,
  public.sys_notification_queue,
  public.sys_notification_templates,
  public.sys_workflow_actions,
  public.sys_workflow_conditions,
  public.sys_workflow_definitions,
  public.sys_workflow_history,
  public.sys_workflow_instances,
  public.sys_workflow_states,
  public.sys_workflow_templates,
  public.sys_workflow_transitions
CASCADE;

-- =============================================================================
-- PART 3: Drop removed commissions/incentive_* module (23 RPCs + 12 zero-row tables)
--         Closes CRITICAL-01 cross-tenant read leak & 7 PERMISSIVE RBAC bypasses
-- =============================================================================
DROP FUNCTION IF EXISTS public.incentive_actor(uuid);
DROP FUNCTION IF EXISTS public.incentive_apply_adjustment(uuid, uuid, text, numeric, text);
DROP FUNCTION IF EXISTS public.incentive_approve_invoice_allocation(uuid, uuid);
DROP FUNCTION IF EXISTS public.incentive_assert_period_allows(uuid, text);
DROP FUNCTION IF EXISTS public.incentive_calculate_period(uuid, uuid);
DROP FUNCTION IF EXISTS public.incentive_check_allocation_complete(uuid);
DROP FUNCTION IF EXISTS public.incentive_create_assignment(uuid, uuid, uuid, date, uuid, date);
DROP FUNCTION IF EXISTS public.incentive_create_engineer_link(uuid, uuid, uuid, numeric, text, text, text);
DROP FUNCTION IF EXISTS public.incentive_create_plan(uuid, text, text, text, text, text, text, text, date, date);
DROP FUNCTION IF EXISTS public.incentive_create_rule(uuid, uuid, text, text, text, numeric, numeric, numeric, numeric, integer, jsonb);
DROP FUNCTION IF EXISTS public.incentive_create_target(uuid, text, text, uuid, text, date, date, numeric, text, uuid, uuid, text);
DROP FUNCTION IF EXISTS public.incentive_deactivate_assignment(uuid, uuid);
DROP FUNCTION IF EXISTS public.incentive_deactivate_target(uuid, uuid);
DROP FUNCTION IF EXISTS public.incentive_detect_pending_invoices(uuid, uuid);
DROP FUNCTION IF EXISTS public.incentive_detect_pending_invoices_system();
DROP FUNCTION IF EXISTS public.incentive_log_audit(uuid, text, text, uuid, jsonb);
DROP FUNCTION IF EXISTS public.incentive_mark_pending_resolved(uuid, uuid, text, text);
DROP FUNCTION IF EXISTS public.incentive_open_period(uuid, text, date, date, text, uuid, boolean);
DROP FUNCTION IF EXISTS public.incentive_period_transition(uuid, uuid, text, text);
DROP FUNCTION IF EXISTS public.incentive_record_payment(uuid, uuid, uuid, numeric, date, text, text, text, text);
DROP FUNCTION IF EXISTS public.incentive_revoke_engineer_link(uuid, uuid);
DROP FUNCTION IF EXISTS public.incentive_update_plan(uuid, uuid, text, text, text, text, date);
DROP FUNCTION IF EXISTS public.incentive_void_calculation(uuid, uuid, text);

DROP TABLE IF EXISTS
  public.incentive_adjustments,
  public.incentive_assignments,
  public.incentive_calculation_lines,
  public.incentive_calculations,
  public.incentive_engineer_links,
  public.incentive_payments,
  public.incentive_pending_invoices,
  public.incentive_periods,
  public.incentive_plans,
  public.incentive_rules,
  public.incentive_targets,
  public.incentive_tiers
CASCADE;

-- =============================================================================
-- PART 4: Drop dead parallel fin_* & inv_stock_* tables + suspended_orders + phase3_cleanup_backups
--         Closes cross-tenant read leak on phase3_cleanup_backups
-- =============================================================================
DROP TABLE IF EXISTS
  public.fin_account_balances,
  public.fin_journal_entries,
  public.fin_accounts,
  public.inv_stock_audits,
  public.inv_stock_ledger,
  public.inv_stock_movements,
  public.inv_warehouses,
  public.suspended_orders,
  public.phase3_cleanup_backups
CASCADE;

-- =============================================================================
-- PART 5: Drop 9 dead/unused ENUM types
-- =============================================================================
DROP TYPE IF EXISTS public.fin_account_type;
DROP TYPE IF EXISTS public.fin_journal_status;
DROP TYPE IF EXISTS public.inv_movement_type;
DROP TYPE IF EXISTS public.inv_movement_status;
DROP TYPE IF EXISTS public.inv_audit_status;
DROP TYPE IF EXISTS public.invoice_status_enum;
DROP TYPE IF EXISTS public.party_type_enum;
DROP TYPE IF EXISTS public.payment_status_enum;
DROP TYPE IF EXISTS public.product_status_enum;

-- =============================================================================
-- PART 6: Drop 6 verified dead/junk/test production functions
-- =============================================================================
DROP FUNCTION IF EXISTS public.your_function_name();
DROP FUNCTION IF EXISTS public.test_active_accounts(uuid);
DROP FUNCTION IF EXISTS public.test_dyn();
DROP FUNCTION IF EXISTS public.test_func();
DROP FUNCTION IF EXISTS public.post_monthly_rent_and_payroll(date, uuid, numeric, numeric, numeric, numeric, numeric, numeric);
DROP FUNCTION IF EXISTS public.match_smart_import_products(uuid, jsonb);

-- =============================================================================
-- PART 7: Drop 22 verified exact-duplicate / prefix-redundant / 0-1 scan dead indexes (~110+ MB)
-- =============================================================================
DROP INDEX IF EXISTS public.idx_fixed_asset_depr_asset;
DROP INDEX IF EXISTS public.idx_invoice_items_invoice_product;
DROP INDEX IF EXISTS public.idx_jel_comp_party_cur;
DROP INDEX IF EXISTS public.idx_jel_comp_account_party;
DROP INDEX IF EXISTS public.idx_je_comp_status_date_cov;
DROP INDEX IF EXISTS public.idx_products_alternative_numbers_trgm;
DROP INDEX IF EXISTS public.idx_products_size_trgm;
DROP INDEX IF EXISTS public.idx_products_brand_trgm;
DROP INDEX IF EXISTS public.idx_products_barcode;
DROP INDEX IF EXISTS public.idx_parties_name_norm_trgm;
DROP INDEX IF EXISTS public.idx_product_stock_company_product;
DROP INDEX IF EXISTS public.idx_product_stock_product_id;
DROP INDEX IF EXISTS public.idx_product_stock_company_warehouse;
DROP INDEX IF EXISTS public.idx_product_stock_company_id;
DROP INDEX IF EXISTS public.idx_sync_outbox_entity;
DROP INDEX IF EXISTS public.idx_invoices_issue_date_company;
DROP INDEX IF EXISTS public.idx_invoices_reconcil_lookup;
DROP INDEX IF EXISTS public.idx_products_company_id;
DROP INDEX IF EXISTS public.idx_products_company_status;
DROP INDEX IF EXISTS public.idx_journal_entries_company_id;
DROP INDEX IF EXISTS public.idx_invoices_reference_invoice_id;
DROP INDEX IF EXISTS public.idx_party_opening_balances_company;

COMMIT;
