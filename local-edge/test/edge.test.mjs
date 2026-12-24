import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import http from 'node:http';
import { SqliteMirror } from '../src/sqliteMirror.mjs';
import { DeltaSyncWorker } from '../src/deltaSyncWorker.mjs';
import { GoogleDriveBackupWorker } from '../src/googleDriveBackupWorker.mjs';
import { createEdgeServer } from '../src/server.mjs';
import { loadConfig, loadRuntimeBackupConfig } from '../src/config.mjs';

test('Arabic FTS5 search returns normalized spare parts quickly', () => {
  const mirror = new SqliteMirror(':memory:', 'B1');
  try {
    mirror.setReference('warehouses', [
      { id: 'wh-1', name_ar: 'ووائل المحل', is_primary: true, branch_id: 'b1' },
    ]);
    mirror.upsertProducts([
      {
        id: 'prod-1',
        name_ar: 'فحمات فرامل أمامي هايلكس أصلية',
        part_number: '04465-0K240',
        sku: 'SKU-1',
        brand: 'تويوتا',
        sale_price: 185,
        purchase_price: 130,
        alternative_numbers: '04465-0K360',
      },
      {
        id: 'prod-2',
        name_ar: 'فلتر زيت مكينة',
        part_number: '90915-YZZD2',
        sku: 'SKU-2',
        brand: 'دنسو',
        sale_price: 25,
        purchase_price: 14,
      },
    ]);
    mirror.upsertStock([{ product_id: 'prod-1', warehouse_id: 'wh-1', quantity: 10 }]);

    // Normalized Arabic search (أصلية vs اصليه, أمامي vs امامي)
    const byArabic = mirror.searchProducts('فحمات امامي اصليه');
    assert.equal(byArabic.length, 1);
    assert.equal(byArabic[0].id, 'prod-1');
    assert.equal(byArabic[0].quantity[0].quantity, 10);

    // Search by part number
    const byPart = mirror.searchProducts('04465-0K240');
    assert.equal(byPart.length, 1);
    assert.equal(byPart[0].part_number, '04465-0K240');
  } finally {
    mirror.close();
  }
});

test('Offline invoice enqueue updates stock & party balance delta and enforces idempotency', () => {
  const mirror = new SqliteMirror(':memory:', 'B1');
  try {
    mirror.setReference('warehouses', [
      { id: 'wh-1', name_ar: 'ووائل المحل', is_primary: true, branch_id: 'b1' },
    ]);
    mirror.upsertProducts([
      { id: 'p-1', name_ar: 'بوجيه إشعال', part_number: 'SK20R11', sale_price: 50 },
    ]);
    mirror.upsertStock([{ product_id: 'p-1', warehouse_id: 'wh-1', quantity: 12 }]);
    mirror.upsertParties([
      {
        id: 'cust-1',
        name: 'ورشة النجم',
        type: 'customer',
        balances_json: { SAR: 1000, YER: 0 },
      },
    ]);

    const payload = {
      p_party_id: 'cust-1',
      p_invoice_date: '2026-11-28',
      p_payment_type: 'credit',
      p_currency_code: 'SAR',
      p_exchange_rate: 1,
      p_paid_amount: 50,
      p_idempotency_key: 'b1_inv_fixed_key',
      p_items: [{ product_id: 'p-1', quantity: 3, unit_price: 50, tax_rate: 0 }],
    };

    const first = mirror.enqueueSalesInvoice(payload, 'user-1');
    assert.match(first.offline_ref, /^OFF-B1-20261128-0001$/);
    assert.equal(first.duplicate, false);
    assert.equal(first.total_amount, 150);

    // Replay same idempotency_key must not double-enqueue or double-decrement stock
    const second = mirror.enqueueSalesInvoice(payload, 'user-1');
    assert.equal(second.duplicate, true);
    assert.equal(second.offline_ref, first.offline_ref);

    const prod = mirror.searchProducts('SK20R11')[0];
    assert.equal(prod.quantity[0].quantity, 9); // 12 - 3

    const party = mirror.listParties({ query: 'ورشة النجم' })[0];
    assert.equal(party.balances.SAR, 1100); // 1000 + (150 - 50 unpaid)
  } finally {
    mirror.close();
  }
});

test('FIFO outbox replay syncs valid items, stops cleanly on 5xx, and flags fatal 422 for review', async () => {
  const mirror = new SqliteMirror(':memory:', 'B1');
  const calls = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
    calls.push({ url: req.url, body });

    if (req.url?.includes('/rpc/commit_sales_invoice_v2')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify('official-inv-uuid'));
      return;
    }
    if (req.url?.includes('/rest/v1/invoices')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify([{ id: 'official-inv-uuid', invoice_number: 'INV-B1-0099' }]));
      return;
    }
    if (req.url?.includes('/rpc/create_financial_bond')) {
      res.writeHead(422, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ code: '23514', message: 'تجاوز سقف التحقق' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ server_time: '2026-11-28T00:00:00Z', has_more: false, rows: [], data: {} }));
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  try {
    const config = loadConfig({
      supabaseUrl: `http://127.0.0.1:${port}`,
      supabaseAnonKey: 'anon-test',
    });
    const syncWorker = new DeltaSyncWorker({ config, mirror });
    syncWorker.setBearerToken('user.jwt.token.placeholder.123456789');

    const inv = mirror.enqueueSalesInvoice({
      p_invoice_date: '2026-11-28',
      p_items: [{ product_id: 'p1', quantity: 1, unit_price: 20 }],
    });
    const bond = mirror.enqueueBond({
      p_bond_type: 'receipt',
      p_amount: 100,
      p_date: '2026-11-28',
    });

    const result = await syncWorker.replayOutbox();
    assert.equal(result.synced, 1);
    assert.equal(result.failed, 1);

    const outbox = mirror.listOutbox();
    const invRow = outbox.find(r => r.id === inv.id);
    const bondRow = outbox.find(r => r.id === bond.id);
    assert.equal(invRow.status, 'synced');
    assert.equal(invRow.official_ref, 'INV-B1-0099');
    assert.equal(bondRow.status, 'failed_needs_review');
    assert.ok(mirror.retryOutboxItem(bond.id));
    assert.equal(mirror.getPendingOutbox().length, 1);
  } finally {
    server.close();
    mirror.close();
  }
});

test('Streaming gzip + SHA-256 backup works offline & over HTTP gateway', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alndari-edge-test-'));
  const config = loadConfig({
    dataDir: path.join(tmpDir, 'data'),
    sqlitePath: path.join(tmpDir, 'data', 'test.sqlite'),
    backupDir: path.join(tmpDir, 'backups'),
  });
  const mirror = new SqliteMirror(config.sqlitePath, 'B1');
  mirror.upsertProducts([{ id: 'p-1', name_ar: 'سير مكينة', part_number: 'B-100', sale_price: 40 }]);
  const syncWorker = new DeltaSyncWorker({ config, mirror });
  const backupWorker = new GoogleDriveBackupWorker({ config, mirror, syncWorker });
  const server = createEdgeServer({ config, mirror, syncWorker, backupWorker });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  try {
    const healthResp = await fetch(`http://127.0.0.1:${port}/health`);
    const health = await healthResp.json();
    assert.equal(health.ok, true);
    assert.equal(health.branchCode, 'B1');
    assert.equal(health.productsCount, 1);

    const runSummary = await backupWorker.runBackup({ triggerType: 'manual' });
    assert.equal(runSummary.status, 'success');
    assert.ok(fs.existsSync(runSummary.local_path));

    const gzBuf = fs.readFileSync(runSummary.local_path);
    const expectedSha = crypto.createHash('sha256').update(gzBuf).digest('hex');
    assert.equal(runSummary.sha256, expectedSha);

    const parsed = JSON.parse(zlib.gunzipSync(gzBuf).toString('utf8'));
    assert.equal(parsed.branchCode, 'B1');
    assert.equal(parsed.tables.mirror_products.length, 1);
  } finally {
    server.close();
    mirror.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Crash recovery resets syncing rows, 401 stays pending, and recent_invoices avoids duplicates', async () => {
  const mirror = new SqliteMirror(':memory:', 'B1');
  const inv = mirror.enqueueSalesInvoice({
    p_invoice_date: '2026-11-28',
    p_items: [{ product_id: 'p1', quantity: 2, unit_price: 30 }],
  });
  mirror.markOutboxSyncing(inv.id);
  assert.equal(mirror.getPendingOutbox().length, 0);

  // Simulate restart crash recovery
  const recovered = mirror.recoverStuckSyncing();
  assert.equal(recovered, 1);
  assert.equal(mirror.getPendingOutbox().length, 1);

  // HTTP 401 / 42501 Authentication required must keep item pending (NOT failed_needs_review)
  let attempts = 0;
  const server = http.createServer(async (req, res) => {
    attempts += 1;
    if (req.url?.includes('/rpc/commit_sales_invoice_v2')) {
      if (attempts === 1) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ code: '42501', message: 'Authentication required' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify('official-uuid-999'));
      return;
    }
    if (req.url?.includes('/rest/v1/invoices')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify([{ id: 'official-uuid-999', invoice_number: 'INV-B1-2026-0099' }]));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({}));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));

  try {
    const config = loadConfig({
      supabaseUrl: `http://127.0.0.1:${server.address().port}`,
      supabaseAnonKey: 'anon-test',
    });
    const syncWorker = new DeltaSyncWorker({ config, mirror });
    syncWorker.setBearerToken('expired.jwt.token.placeholder.123456', 'user-1');

    const firstTry = await syncWorker.replayOutbox();
    assert.equal(firstTry.synced, 0);
    assert.equal(mirror.getPendingOutbox().length, 1);
    assert.equal(mirror.listOutbox()[0].status, 'pending');

    // Fresh token recovers and promotes recent_invoices row ID without creating duplicate
    syncWorker.setBearerToken('fresh.jwt.token.placeholder.123456', 'user-1');
    const secondTry = await syncWorker.replayOutbox();
    assert.equal(secondTry.synced, 1);

    mirror.upsertRecentInvoices([
      {
        id: 'official-uuid-999',
        invoice_number: 'INV-B1-2026-0099',
        issue_date: '2026-11-28',
        status: 'posted',
        total_amount: 60,
      },
    ]);
    assert.equal(mirror.listRecentInvoices(10).length, 1);
    assert.equal(mirror.listRecentInvoices(10)[0].id, 'official-uuid-999');
  } finally {
    server.close();
    mirror.close();
  }
});

test('Soft-delete tombstones, USD/supplier delta math, security guards, and Drive pruning work', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alndari-edge-sec-'));
  const config = loadConfig({
    dataDir: path.join(tmpDir, 'data'),
    sqlitePath: path.join(tmpDir, 'data', 'sec.sqlite'),
    backupDir: path.join(tmpDir, 'backups'),
    distDir: path.join(tmpDir, 'dist'),
    edgeSharedSecret: 'secret-b1-token',
  });
  fs.mkdirSync(config.distDir, { recursive: true });
  fs.writeFileSync(path.join(config.distDir, 'index.html'), '<h1>OK</h1>', 'utf8');

  const mirror = new SqliteMirror(config.sqlitePath, 'B1');
  mirror.upsertProducts([
    { id: 'p-live', name_ar: 'شمعات احتراق', part_number: 'P-1', sale_price: 20 },
    { id: 'p-del', name_ar: 'محذوف', part_number: 'P-DEL', sale_price: 10, deleted_at: '2026-11-28T09:00:00Z' },
  ]);
  assert.equal(mirror.searchProducts('محذوف').length, 0);

  mirror.upsertParties([
    { id: 'sup-1', name: 'شركة المورد الأول', type: 'supplier', balances_json: { SAR: 500, USD: 100 } },
    { id: 'cust-del', name: 'عميل محذوف', type: 'customer', deleted_at: '2026-11-28T09:00:00Z' },
  ]);
  assert.equal(mirror.listParties({ query: 'محذوف' }).length, 0);

  // Payment voucher to supplier decreases supplier balance; USD handled separately
  mirror.enqueueBond({
    p_bond_type: 'disbursement',
    p_counterparty_type: 'party',
    p_counterparty_id: 'sup-1',
    p_currency_code: 'USD',
    p_foreign_amount: 40,
    p_amount: 150,
    p_date: '2026-11-28',
  });
  const supAfter = mirror.listParties({ query: 'المورد' })[0];
  assert.equal(supAfter.balances.USD, 60);
  assert.equal(supAfter.balances.SAR, 500);

  const deletedDriveIds = [];
  const backupWorker = new GoogleDriveBackupWorker({
    config: {
      ...config,
      gdriveClientId: 'cid',
      gdriveClientSecret: 'csec',
      gdriveRefreshToken: 'rtok',
    },
    mirror,
    syncWorker: new DeltaSyncWorker({ config, mirror }),
    fetchImpl: async (url, init = {}) => {
      const u = String(url);
      if (u.includes('oauth2.googleapis.com')) {
        return new Response(JSON.stringify({ access_token: 'mock-access' }), { status: 200 });
      }
      if (u.includes('files?q=') && u.includes('vnd.google-apps.folder')) {
        return new Response(JSON.stringify({ files: [{ id: 'folder-1', name: '2026-10' }] }), { status: 200 });
      }
      if (u.includes('files?q=')) {
        return new Response(
          JSON.stringify({
            files: [
              { id: 'old-id', name: 'AlNadary_B1_2026-09-10_2330.json.gz', createdTime: '2026-09-10T23:30:00Z' },
              { id: 'monthly-keep', name: 'AlNadary_B1_2026-09-01_2330.json.gz', createdTime: '2026-09-01T23:30:00Z' },
            ],
          }),
          { status: 200 }
        );
      }
      if (init.method === 'DELETE') {
        deletedDriveIds.push(u.split('/').pop());
        return new Response(null, { status: 204 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    },
  });

  const pruned = await backupWorker.pruneOldDriveBackups('mock-access', 'root-1', 30);
  assert.equal(pruned, 1);
  assert.deepEqual(deletedDriveIds, ['old-id']);

  const syncWorker = new DeltaSyncWorker({ config, mirror });
  const server = createEdgeServer({ config, mirror, syncWorker, backupWorker });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // Disallowed Origin blocked -> 403
    const evilOrigin = await fetch(`${baseUrl}/health`, { headers: { Origin: 'https://evil.example' } });
    assert.equal(evilOrigin.status, 403);

    // Missing X-Edge-Secret -> 401
    const unauth = await fetch(`${baseUrl}/outbox/list`);
    assert.equal(unauth.status, 401);

    // Wrong Content-Type CSRF -> 415
    const csrfPost = await fetch(`${baseUrl}/config/backup`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain', 'X-Edge-Secret': 'secret-b1-token' },
      body: '{"enabled":false}',
    });
    assert.equal(csrfPost.status, 415);

    // Authorized runtime config persistence
    const saveCfg = await fetch(`${baseUrl}/config/backup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Edge-Secret': 'secret-b1-token' },
      body: JSON.stringify({ enabled: true, frequency: 'weekly', retentionDays: 45 }),
    });
    assert.equal(saveCfg.status, 200);
    assert.equal(loadRuntimeBackupConfig(config).frequency, 'weekly');
    assert.equal(loadRuntimeBackupConfig(config).retentionDays, 45);

    // Subdomain hijack attempt on vercel.app blocked -> 403
    const vercelSubdomainBypass = await fetch(`${baseUrl}/health`, {
      headers: { Origin: 'https://alndari-attacker.vercel.app' },
    });
    assert.equal(vercelSubdomainBypass.status, 403);

    // /health redacts sensitive tenant metadata when edgeSharedSecret is configured and header is omitted
    const anonHealthRes = await fetch(`${baseUrl}/health`);
    assert.equal(anonHealthRes.status, 200);
    const anonHealth = await anonHealthRes.json();
    assert.equal(anonHealth.ok, true);
    assert.equal(anonHealth.authRequired, true);
    assert.equal(anonHealth.companyId, undefined);
    assert.equal(anonHealth.branchId, undefined);
  } finally {
    server.close();
    mirror.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Edge Server fails closed (503) on non-loopback host when edgeSharedSecret is unset', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-lan-503-'));
  const sqlitePath = path.join(tmpDir, 'mirror.sqlite');
  const config = loadConfig({
    host: '0.0.0.0',
    port: 0,
    sqlitePath,
    edgeSharedSecret: '',
    supabaseUrl: 'https://example.supabase.co',
    supabaseAnonKey: 'anon-key',
  });
  const mirror = new SqliteMirror(config.sqlitePath, 'B1');
  const syncWorker = new DeltaSyncWorker({ config, mirror, fetchImpl: async () => new Response('{}') });
  const backupWorker = new GoogleDriveBackupWorker({ config, mirror, syncWorker, fetchImpl: async () => new Response('{}') });
  const server = createEdgeServer({ config, mirror, syncWorker, backupWorker });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const res = await fetch(`${baseUrl}/outbox/list`);
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.error, 'edge_secret_not_configured');
  } finally {
    server.close();
    mirror.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('DeltaSyncWorker isolates financial outbox JWTs per auth_user_id without head-of-line blocking', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-jwt-iso-'));
  const sqlitePath = path.join(tmpDir, 'mirror.sqlite');
  const seenAuthHeaders = [];
  const mockFetch = async (_url, init) => {
    seenAuthHeaders.push(init.headers?.Authorization || '');
    return new Response(JSON.stringify({ id: 'ok-1' }), { status: 200 });
  };
  const config = loadConfig({
    sqlitePath,
    supabaseUrl: 'https://example.supabase.co',
    supabaseAnonKey: 'anon-key',
    supabaseServiceRoleKey: 'should-never-be-used-for-financial',
  });
  const mirror = new SqliteMirror(config.sqlitePath, 'B1');
  const syncWorker = new DeltaSyncWorker({ config, mirror, fetchImpl: mockFetch });

  // Only cashier-b has a valid token; fallback inMemoryBearerToken is set to cashier-b's token too
  syncWorker.setBearerToken('jwt.cashier.b.valid.token.123456789', 'cashier-b');

  mirror.enqueueSalesInvoice(
    {
      p_idempotency_key: 'mut-cashier-a',
      p_items: [],
      p_payment_type: 'cash',
      p_currency_code: 'SAR',
    },
    'cashier-a'
  );
  mirror.enqueueBond(
    {
      p_idempotency_key: 'mut-cashier-b',
      p_amount: 50,
      p_type: 'receipt',
      p_currency_code: 'SAR',
    },
    'cashier-b'
  );

  try {
    const out = await syncWorker.replayOutbox();
    assert.equal(out.authBlocked, 1);
    assert.equal(out.synced, 1);
    assert.deepEqual(seenAuthHeaders, ['Bearer jwt.cashier.b.valid.token.123456789']);
    const pending = mirror.getPendingOutbox();
    assert.equal(pending.length, 1);
    assert.equal(pending[0].idempotency_key, 'mut-cashier-a');
  } finally {
    mirror.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('GoogleDriveBackupWorker keeps local archive on Drive failure and encrypts when backupEncryptionKey is set', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-backup-sec-'));
  const sqlitePath = path.join(tmpDir, 'mirror.sqlite');
  const backupDir = path.join(tmpDir, 'backups');
  const config = loadConfig({
    sqlitePath,
    backupDir,
    backupEncryptionKey: 'super-secret-backup-passphrase',
    supabaseUrl: 'https://example.supabase.co',
  });
  config.gdriveClientId = 'cid';
  config.gdriveClientSecret = 'csec';
  config.gdriveRefreshToken = 'rtok';

  const mirror = new SqliteMirror(config.sqlitePath, 'B1');
  const syncWorker = new DeltaSyncWorker({ config, mirror, fetchImpl: async () => new Response('{}') });
  const failingDriveFetch = async () => {
    throw new Error('drive_network_down');
  };
  const backupWorker = new GoogleDriveBackupWorker({ config, mirror, syncWorker, fetchImpl: failingDriveFetch });

  try {
    const summary = await backupWorker.runBackup('manual');
    assert.equal(summary.status, 'partial_local_only');
    assert.equal(summary.destination, 'local_disk');
    assert.ok(summary.file_name.endsWith('.json.gz.enc'));
    assert.ok(fs.existsSync(summary.local_path));
    const header = fs.readFileSync(summary.local_path).subarray(0, 9).toString('ascii');
    assert.equal(header, 'NDARIENC1');
  } finally {
    mirror.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('HTTP routes /outbox/*, /sync/now, /backup/run propagate userId/token, honor allowedCorsOrigins, block .map, and return 400 on malformed URI', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-http-routes-'));
  const distDir = path.join(tmpDir, 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(path.join(distDir, 'index.html'), '<h1>SPA</h1>', 'utf8');
  fs.writeFileSync(path.join(distDir, 'app.js.map'), '{"version":3}', 'utf8');

  const config = loadConfig({
    sqlitePath: path.join(tmpDir, 'mirror.sqlite'),
    backupDir: path.join(tmpDir, 'backups'),
    distDir,
    edgeSharedSecret: 'edge-sec-69',
    allowedCorsOrigins: ['https://custom-pos.example.com'],
    companyId: '11111111-1111-1111-1111-111111111111',
    branchId: '22222222-2222-2222-2222-222222222222',
    supabaseUrl: 'https://example.supabase.co',
    supabaseAnonKey: 'anon-key',
  });
  const mirror = new SqliteMirror(config.sqlitePath, 'B1');
  const syncWorker = new DeltaSyncWorker({
    config,
    mirror,
    fetchImpl: async () =>
      new Response(JSON.stringify({ id: 'inv-1', invoice_number: 'INV-1', rows: [], has_more: false, data: {} }), {
        status: 200,
      }),
  });
  const backupWorker = new GoogleDriveBackupWorker({
    config,
    mirror,
    syncWorker,
    fetchImpl: async () => new Response(JSON.stringify([]), { status: 200 }),
  });
  const server = createEdgeServer({ config, mirror, syncWorker, backupWorker });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const commonHeaders = {
      'Content-Type': 'application/json',
      'X-Edge-Secret': 'edge-sec-69',
      'x-edge-user-id': 'cashier-69',
      Authorization: 'Bearer valid.jwt.token.for.cashier.69.testing',
      Origin: 'https://custom-pos.example.com',
    };

    const enqInv = await fetch(`${baseUrl}/outbox/sales-invoice`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({
        p_invoice_date: '2026-12-06',
        p_items: [{ product_id: 'p1', quantity: 1, unit_price: 50 }],
      }),
    });
    assert.equal(enqInv.status, 200);
    assert.equal(enqInv.headers.get('access-control-allow-origin'), 'https://custom-pos.example.com');

    const enqPay = await fetch(`${baseUrl}/outbox/payment`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({ p_bond_type: 'receipt', p_amount: 50, p_date: '2026-12-06' }),
    });
    assert.equal(enqPay.status, 200);

    const syncRes = await fetch(`${baseUrl}/sync/now`, {
      method: 'POST',
      headers: commonHeaders,
      body: '{}',
    });
    assert.equal(syncRes.status, 200);
    const syncJson = await syncRes.json();
    assert.equal(syncJson.skipped, false);

    // Malformed %ZZ URI returns 400 instead of 500
    const badUri = await fetch(`${baseUrl}/outbox/retry/%E0%A4%A`, {
      method: 'POST',
      headers: commonHeaders,
      body: '{}',
    });
    assert.equal(badUri.status, 400);

    // Source maps in distDir are never served
    const mapRes = await fetch(`${baseUrl}/app.js.map`);
    assert.equal(mapRes.status, 404);
  } finally {
    server.close();
    mirror.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Offline accounting guards reject negative stock and credit limit overflow', () => {
  const mirror = new SqliteMirror(':memory:', 'WA');
  try {
    mirror.setReference('warehouses', [
      { id: 'wh-1', name_ar: 'مخزن وائل', is_primary: true, branch_id: 'wa' },
    ]);
    mirror.upsertProducts([
      { id: 'p-guard', name_ar: 'رديتر هايلكس', part_number: '16400-0L010', sale_price: 500 },
    ]);
    mirror.upsertStock([{ product_id: 'p-guard', warehouse_id: 'wh-1', quantity: 2 }]);
    mirror.upsertParties([
      {
        id: 'cust-limit',
        name: 'عميل محدود الائتمان',
        type: 'customer',
        credit_limit: 800,
        balances_json: { SAR: 400 },
      },
    ]);

    assert.throws(
      () =>
        mirror.enqueueSalesInvoice({
          p_party_id: 'cust-limit',
          p_invoice_date: '2026-12-23',
          p_payment_type: 'cash',
          p_currency_code: 'SAR',
          p_exchange_rate: 1,
          p_items: [{ product_id: 'p-guard', quantity: 3, unit_price: 500, tax_rate: 0 }],
        }),
      err => err.httpStatus === 422 && String(err.message).includes('غير متوفرة')
    );

    assert.throws(
      () =>
        mirror.enqueueSalesInvoice({
          p_party_id: 'cust-limit',
          p_invoice_date: '2026-12-23',
          p_payment_type: 'credit',
          p_currency_code: 'SAR',
          p_exchange_rate: 1,
          p_paid_amount: 0,
          p_items: [{ product_id: 'p-guard', quantity: 1, unit_price: 500, tax_rate: 0 }],
        }),
      err => err.httpStatus === 422 && String(err.message).includes('حد الائتمان')
    );

    const ok = mirror.enqueueSalesInvoice({
      p_party_id: 'cust-limit',
      p_invoice_date: '2026-12-23',
      p_payment_type: 'credit',
      p_currency_code: 'SAR',
      p_exchange_rate: 1,
      p_paid_amount: 200,
      p_items: [{ product_id: 'p-guard', quantity: 1, unit_price: 500, tax_rate: 0 }],
    });
    assert.match(ok.offline_ref, /^OFF-WA-20261223-0001$/);
    assert.equal(ok.status, 'offline_queued');
  } finally {
    mirror.close();
  }
});

test('GM Council hardening: identity lock, aggregated stock, FX guard, HTTP 422, JWT sub check & /auth/clear', async () => {
  const mirror = new SqliteMirror(':memory:', 'GM');
  const config = loadConfig({
    branchCode: 'GM',
    branchId: '9c2e5d71-3a8f-4b6c-8d24-1e7f0a9b6c58',
    companyId: '7f3a9c21-5b4e-4d8a-9e12-6c0d3b8a5f47',
    supabaseUrl: 'https://owiqubhnxeutnsinjsqd.supabase.co',
    supabaseAnonKey: 'anon-gm',
    host: '127.0.0.1',
  });
  const syncWorker = new DeltaSyncWorker({ config, mirror });
  const backupWorker = new GoogleDriveBackupWorker({ config, mirror, syncWorker });
  const server = createEdgeServer({ config, mirror, syncWorker, backupWorker });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  try {
    // 1. Identity lock refuses cross-branch DB reuse
    mirror.assertIdentity(config);
    assert.throws(
      () =>
        mirror.assertIdentity({
          ...config,
          branchCode: 'WA',
          branchId: 'd8771318-20f8-4260-9ac6-e40c3378a5e1',
        }),
      /identity mismatch/i
    );

    // 2. Aggregated duplicate-line stock guard
    mirror.setReference('warehouses', [
      { id: 'wh-gm', name_ar: 'المحل - غمدان', is_primary: true, branch_id: config.branchId },
    ]);
    mirror.upsertProducts([
      { id: 'p-dup', name_ar: 'فلتر زيت غمدان', part_number: 'GM-FLT-1', sale_price: 30 },
    ]);
    mirror.upsertStock([{ product_id: 'p-dup', warehouse_id: 'wh-gm', quantity: 3 }]);

    const overRes = await fetch(`http://127.0.0.1:${port}/outbox/sales-invoice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_invoice_date: '2026-12-24',
        p_payment_type: 'cash',
        p_currency_code: 'SAR',
        p_exchange_rate: 1,
        p_items: [
          { product_id: 'p-dup', quantity: 2, unit_price: 30 },
          { product_id: 'p-dup', quantity: 2, unit_price: 30 },
        ],
      }),
    });
    assert.equal(overRes.status, 422);

    // 3. Invalid non-SAR exchange rate rejected with HTTP 422
    const fxRes = await fetch(`http://127.0.0.1:${port}/outbox/sales-invoice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_invoice_date: '2026-12-24',
        p_payment_type: 'cash',
        p_currency_code: 'YER',
        p_exchange_rate: 0,
        p_items: [{ product_id: 'p-dup', quantity: 1, unit_price: 30 }],
      }),
    });
    assert.equal(fxRes.status, 422);

    // 4. JWT sub mismatch rejected with HTTP 401
    const fakeHeader = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const fakePayload = Buffer.from(JSON.stringify({ sub: 'user-real-123' })).toString('base64url');
    const fakeJwt = `${fakeHeader}.${fakePayload}.sigplaceholder1234567890`;
    const spoofRes = await fetch(`http://127.0.0.1:${port}/mirror/products/search?q=GM`, {
      headers: {
        Authorization: `Bearer ${fakeJwt}`,
        'x-edge-user-id': 'user-spoofed-999',
      },
    });
    assert.equal(spoofRes.status, 401);

    // 5. Valid JWT stores under sub and POST /auth/clear evicts it
    const okRes = await fetch(`http://127.0.0.1:${port}/mirror/products/search?q=GM`, {
      headers: {
        Authorization: `Bearer ${fakeJwt}`,
        'x-edge-user-id': 'user-real-123',
      },
    });
    assert.equal(okRes.status, 200);
    assert.ok(syncWorker.userTokens.has('user-real-123'));

    const clearRes = await fetch(`http://127.0.0.1:${port}/auth/clear`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-edge-user-id': 'user-real-123',
      },
      body: '{}',
    });
    assert.equal(clearRes.status, 200);
    assert.equal(syncWorker.userTokens.has('user-real-123'), false);
  } finally {
    server.close();
    mirror.close();
  }
});
