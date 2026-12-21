-- Phase 4 Dead-Letter Monitor RPCs Snapshot (Applied Live via Supabase MCP)
-- Note: sync_dead_letter.id is bigint and resolved_by is text.
DROP FUNCTION IF EXISTS public.get_sync_dead_letter_queue(uuid, boolean, integer);
DROP FUNCTION IF EXISTS public.resolve_sync_dead_letter(uuid, uuid);
DROP FUNCTION IF EXISTS public.resolve_sync_dead_letter(uuid, bigint);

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
BEGIN
  PERFORM public.fn_assert_write_role(
    p_company_id,
    ARRAY['owner', 'admin', 'manager', 'accountant'],
    'عرض سلة أخطاء المزامنة'
  );
  RETURN QUERY
  SELECT d.id, d.outbox_id, d.entity, d.entity_id, d.last_error, d.attempts,
         COALESCE(d.resolved, false), d.resolved_at, d.created_at
  FROM public.sync_dead_letter d
  WHERE (p_include_resolved OR COALESCE(d.resolved, false) = false)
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
BEGIN
  PERFORM public.fn_assert_write_role(
    p_company_id,
    ARRAY['owner', 'admin'],
    'إغلاق سجل خطأ مزامنة'
  );
  UPDATE public.sync_dead_letter
  SET resolved = true, resolved_at = now(), resolved_by = auth.uid()::text
  WHERE id = p_dead_letter_id AND COALESCE(resolved, false) = false;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.get_sync_dead_letter_queue(uuid, boolean, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.resolve_sync_dead_letter(uuid, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_sync_dead_letter_queue(uuid, boolean, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_sync_dead_letter(uuid, bigint) TO authenticated;
