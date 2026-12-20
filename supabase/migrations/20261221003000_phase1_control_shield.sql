-- Phase 1 Control Shield Migration Snapshot (Applied Live via Supabase MCP)
-- 1A: Daily Accounting Watchdog (accounting_watchdog_runs + fn_run_accounting_watchdog + pg_cron)
-- 1B: Cashier Shifts & Z-Report (cashier_shifts + cashier_shift_counts + open/summary/close RPCs)
-- 1C: Maker-Checker Approval Matrix (approval_rules + approval_requests + submit/decide/update RPCs + Realtime)
-- Deferred per owner direction: Hard Period Lock, Immutability + Debit/Credit Notes.

CREATE TABLE IF NOT EXISTS public.accounting_watchdog_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  trigger_source text NOT NULL CHECK (trigger_source IN ('cron', 'manual')) DEFAULT 'manual',
  status text NOT NULL CHECK (status IN ('healthy', 'warning', 'critical')) DEFAULT 'healthy',
  findings_count integer NOT NULL DEFAULT 0,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  findings jsonb NOT NULL DEFAULT '[]'::jsonb,
  duration_ms integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cashier_shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  cashier_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  shift_number text NOT NULL,
  status text NOT NULL CHECK (status IN ('open', 'closed')) DEFAULT 'open',
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  opening_notes text,
  closing_notes text,
  total_sales_count integer NOT NULL DEFAULT 0,
  total_receipts_count integer NOT NULL DEFAULT 0,
  total_expenses_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cashier_shift_counts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shift_id uuid NOT NULL REFERENCES public.cashier_shifts(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  currency_code text NOT NULL,
  opening_float numeric(18, 2) NOT NULL DEFAULT 0,
  expected_cash numeric(18, 2) NOT NULL DEFAULT 0,
  counted_cash numeric(18, 2),
  variance numeric(18, 2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shift_id, currency_code)
);

CREATE TABLE IF NOT EXISTS public.approval_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  rule_code text NOT NULL,
  label_ar text NOT NULL,
  threshold_amount numeric(18, 2),
  threshold_percent numeric(6, 2),
  is_enabled boolean NOT NULL DEFAULT true,
  required_roles text[] NOT NULL DEFAULT ARRAY['owner', 'admin', 'manager']::text[],
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, rule_code)
);

CREATE TABLE IF NOT EXISTS public.approval_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  rule_code text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  title text NOT NULL,
  reason text,
  amount numeric(18, 2),
  currency_code text DEFAULT 'SAR',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')) DEFAULT 'pending',
  requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decision_notes text,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
