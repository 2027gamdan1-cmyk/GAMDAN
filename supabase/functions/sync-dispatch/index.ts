import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const SUPABASE_INGEST_RE = /^https:\/\/[a-z0-9-]+\.supabase\.co\/functions\/v1\/sync-ingest$/;
const BATCH_SIZE = 25;
const CONCURRENCY = 5;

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
      return json({ error: 'Sync dispatcher is not configured' }, 503);
    }

    const provided = req.headers.get('x-sync-secret') ?? '';
    const authHeader = req.headers.get('authorization') ?? '';
    const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
    const secretOk = provided !== '' && (await timingSafeEqualStr(provided, syncSecret));
    const serviceOk = bearer !== '' && (await timingSafeEqualStr(bearer, serviceRoleKey));
    if (!secretOk && !serviceOk) {
      return json({ error: 'Unauthorized' }, 401);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: targets, error: targetsErr } = await admin
      .from('branch_sync_targets')
      .select('branch_code, supabase_project_ref, ingest_url, is_local, is_active')
      .eq('is_active', true);

    if (targetsErr || !targets) {
      console.error('[sync-dispatch] failed to load branch_sync_targets:', targetsErr?.message);
      return json({ error: 'Failed to load sync targets' }, 500);
    }

    const localTarget = targets.find(t => t.is_local);
    const localCode = localTarget?.branch_code ?? 'UNKNOWN';
    const remoteByRef = new Map(
      targets.filter(t => !t.is_local).map(t => [t.supabase_project_ref, t])
    );

    const { data: events, error: fetchErr } = await admin
      .from('sync_outbox')
      .select('id, entity, entity_id, operation, payload, target_db, target_ref, attempts, max_attempts, correlation_id')
      .eq('state', 'pending')
      .lte('next_retry_at', new Date().toISOString())
      .order('priority', { ascending: true })
      .order('changed_at', { ascending: true })
      .limit(BATCH_SIZE);

    if (fetchErr) {
      console.error('[sync-dispatch] failed to fetch outbox:', fetchErr.message);
      return json({ error: 'Failed to fetch outbox' }, 500);
    }

    let sent = 0;
    let failed = 0;
    let deadLettered = 0;

    type OutboxEvent = NonNullable<typeof events>[number];
    const dispatchOne = async (ev: OutboxEvent): Promise<void> => {
      const target = ev.target_ref ? remoteByRef.get(ev.target_ref) : undefined;
      if (!target || !SUPABASE_INGEST_RE.test(target.ingest_url)) {
        failed++;
        return;
      }

      const nextAttempts = (ev.attempts ?? 0) + 1;
      try {
        const res = await fetch(target.ingest_url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-sync-secret': syncSecret,
          },
          body: JSON.stringify({
            event_id: ev.correlation_id ?? ev.id,
            source_branch_code: localCode,
            entity: ev.entity,
            operation: ev.operation,
            payload: ev.payload,
          }),
          signal: AbortSignal.timeout(10_000),
        });

        if (res.ok) {
          await admin
            .from('sync_outbox')
            .update({
              state: 'sent',
              verified: true,
              verified_at: new Date().toISOString(),
              written_at: new Date().toISOString(),
              attempts: nextAttempts,
              last_error: null,
              updated_at: new Date().toISOString(),
            })
            .eq('id', ev.id);
          sent++;
        } else {
          const errText = (await res.text()).slice(0, 300);
          throw new Error(`HTTP ${res.status}: ${errText}`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'dispatch_error';
        if (nextAttempts >= (ev.max_attempts ?? 8)) {
          const { error: dlErr } = await admin.from('sync_dead_letter').insert({
            outbox_id: ev.id,
            entity: ev.entity,
            entity_id: ev.entity_id,
            payload: ev.payload,
            attempts: nextAttempts,
            last_error: msg,
          });
          if (dlErr) {
            console.error('[sync-dispatch] failed to insert sync_dead_letter:', dlErr.message);
            failed++;
            return;
          }
          await admin
            .from('sync_outbox')
            .update({
              state: 'dead_letter',
              attempts: nextAttempts,
              last_error: msg,
              updated_at: new Date().toISOString(),
            })
            .eq('id', ev.id);
          deadLettered++;
        } else {
          const backoffSec = Math.min(3600, 30 * Math.pow(2, nextAttempts - 1));
          await admin
            .from('sync_outbox')
            .update({
              state: 'pending',
              attempts: nextAttempts,
              last_error: msg,
              next_retry_at: new Date(Date.now() + backoffSec * 1000).toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq('id', ev.id);
          failed++;
        }
      }
    };

    // Group events by entity:entity_id so updates to the same record stay strictly ordered.
    const groupsMap = new Map<string, OutboxEvent[]>();
    for (const ev of events ?? []) {
      const key = `${ev.entity}:${ev.entity_id}`;
      const list = groupsMap.get(key);
      if (list) list.push(ev);
      else groupsMap.set(key, [ev]);
    }
    const groups = Array.from(groupsMap.values());
    let nextGroupIdx = 0;

    const worker = async (): Promise<void> => {
      while (nextGroupIdx < groups.length) {
        const group = groups[nextGroupIdx++]!;
        for (const ev of group) {
          await dispatchOne(ev);
        }
      }
    };

    const workerCount = Math.min(CONCURRENCY, groups.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    return json({ ok: true, processed: (events ?? []).length, sent, failed, dead_lettered: deadLettered });
  } catch (err) {
    console.error('[sync-dispatch] unhandled error:', err);
    return json({ error: 'Internal server error' }, 500);
  }
});
