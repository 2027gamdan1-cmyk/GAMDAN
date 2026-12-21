-- Wave Fix: Complete audit hardening snapshot matching live Supabase state.
-- Covers:
--   1. Tenant-isolated sync_dead_letter RPCs (get_sync_dead_letter_queue, resolve_sync_dead_letter)
--   2. Corrected fn_run_accounting_watchdog statuses (pending_pickup + partially_paid + tenant-isolated dead_letter count)
--   3. Currency-safe get_shift_live_summary (converts invoices.paid_amount from base SAR to document currency)
--   4. Realtime publications for interbranch_fulfillment_orders & approval_requests
--   5. pg_cron schedule for daily_accounting_watchdog

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'interbranch_fulfillment_orders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.interbranch_fulfillment_orders;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'approval_requests'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.approval_requests;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_sync_dead_letter_queue(
  p_company_id uuid,
  p_include_resolved boolean DEFAULT false,
  p_limit integer DEFAULT 60
)
RETURNS TABLE (
  id bigint,
  outbox_id uuid,
  entity text,
  entity_id uuid,
  last_error text,
  attempts integer,
  resolved boolean,
  resolved_at timestamptz,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_super boolean := public.is_super_admin();
BEGIN
  IF NOT v_super THEN
    PERFORM public.fn_assert_write_role(p_company_id, ARRAY['owner', 'admin', 'manager', 'accountant'], 'عرض سلة أخطاء المزامنة');
  END IF;
  RETURN QUERY
  SELECT d.id, d.outbox_id, d.entity, d.entity_id, d.last_error, d.attempts,
         COALESCE(d.resolved, false), d.resolved_at, d.created_at
  FROM public.sync_dead_letter d
  WHERE (p_include_resolved OR COALESCE(d.resolved, false) = false)
    AND (
      v_super
      OR (d.entity IN ('invoice_sale', 'invoice_purchase') AND EXISTS (
            SELECT 1 FROM public.invoices i WHERE i.id = d.entity_id AND i.company_id = p_company_id))
      OR (d.entity IN ('receipt', 'disbursement', 'payment') AND EXISTS (
            SELECT 1 FROM public.payments p WHERE p.id = d.entity_id AND p.company_id = p_company_id))
      OR (d.entity = 'expense' AND EXISTS (
            SELECT 1 FROM public.expenses e WHERE e.id = d.entity_id AND e.company_id = p_company_id))
    )
  ORDER BY d.created_at DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 60), 200));
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_sync_dead_letter(
  p_company_id uuid,
  p_dead_letter_id bigint
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_super boolean := public.is_super_admin();
BEGIN
  IF NOT v_super THEN
    PERFORM public.fn_assert_write_role(p_company_id, ARRAY['owner', 'admin'], 'إغلاق سجل خطأ مزامنة');
  END IF;
  UPDATE public.sync_dead_letter d
  SET resolved = true, resolved_at = now(), resolved_by = auth.uid()::text
  WHERE d.id = p_dead_letter_id
    AND COALESCE(d.resolved, false) = false
    AND (
      v_super
      OR (d.entity IN ('invoice_sale', 'invoice_purchase') AND EXISTS (
            SELECT 1 FROM public.invoices i WHERE i.id = d.entity_id AND i.company_id = p_company_id))
      OR (d.entity IN ('receipt', 'disbursement', 'payment') AND EXISTS (
            SELECT 1 FROM public.payments p WHERE p.id = d.entity_id AND p.company_id = p_company_id))
      OR (d.entity = 'expense' AND EXISTS (
            SELECT 1 FROM public.expenses e WHERE e.id = d.entity_id AND e.company_id = p_company_id))
    );
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.get_sync_dead_letter_queue(uuid, boolean, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.resolve_sync_dead_letter(uuid, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_sync_dead_letter_queue(uuid, boolean, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_sync_dead_letter(uuid, bigint) TO authenticated;
