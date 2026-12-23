import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const ALLOWED_ENTITIES = new Set([
  'products',
  'product_categories',
  'parties',
  'exchange_rates',
  'accounts',
]);

const ALLOWED_OPS = new Set(['insert', 'update', 'delete']);

async function timingSafeEqualStr(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const va = new Uint8Array(ha);
  const vb = new Uint8Array(hb);
  let diff = va.length ^ vb.length;
  for (let i = 0; i < va.length && i < vb.length; i++) {
    diff |= va[i]! ^ vb[i]!;
  }
  return diff === 0;
}

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  try {
    const syncSecret = Deno.env.get('INTERBRANCH_SYNC_SECRET');
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!syncSecret || !supabaseUrl || !serviceRoleKey) {
      return json({ error: 'Sync endpoint is not configured' }, 503);
    }

    const provided = req.headers.get('x-sync-secret') ?? '';
    if (!provided || !(await timingSafeEqualStr(provided, syncSecret))) {
      return json({ error: 'Unauthorized' }, 401);
    }

    let body: {
      event_id?: string;
      source_branch_code?: string;
      entity?: string;
      operation?: string;
      payload?: Record<string, unknown>;
    };
    try {
      body = await req.json();
    } catch {
      return json({ error: 'Invalid JSON body' }, 400);
    }

    const eventId = typeof body.event_id === 'string' ? body.event_id.trim() : '';
    const sourceBranchCode =
      typeof body.source_branch_code === 'string' ? body.source_branch_code.trim() : '';
    const entity = typeof body.entity === 'string' ? body.entity.trim() : '';
    const operation = typeof body.operation === 'string' ? body.operation.trim().toLowerCase() : '';
    const payload = body.payload;

    if (!eventId || !sourceBranchCode || !entity || !operation || !payload || typeof payload !== 'object') {
      return json({ error: 'Missing required sync fields' }, 400);
    }

    if (!ALLOWED_ENTITIES.has(entity) || !ALLOWED_OPS.has(operation)) {
      return json({ error: 'Unsupported sync entity or operation' }, 400);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data, error } = await admin.rpc('fn_apply_sync_event', {
      p_event_id: eventId,
      p_source_branch_code: sourceBranchCode,
      p_entity: entity,
      p_operation: operation,
      p_payload: payload,
    });

    if (error) {
      console.error('[sync-ingest] fn_apply_sync_event failed:', error.message);
      return json({ error: 'Failed to apply sync event' }, 500);
    }

    return json({ ok: true, result: data }, 200);
  } catch (err) {
    console.error('[sync-ingest] unhandled error:', err);
    return json({ error: 'Internal server error' }, 500);
  }
});
