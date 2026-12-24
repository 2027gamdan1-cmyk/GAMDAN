/**
 * Health & integrity verification script for a branch Local Edge server (defaults to GM).
 * Checks Node version, env safety, SQLite WAL/integrity/WAL size, and optional live /health probe.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { EDGE_ROOT_DIR, loadConfig } from '../src/config.mjs';

const envArg = process.argv.find((a) => a.startsWith('--env='));
const envFile = envArg
  ? path.resolve(envArg.slice(6))
  : process.env.EDGE_ENV_FILE || path.join(EDGE_ROOT_DIR, '.env.edge.GM');

const config = loadConfig({ envFile });
const errors = [];
const warnings = [];

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  errors.push(`Node ${process.version} is too old; requires >=22.13.0 (recommended v24).`);
}

if (!config.companyId) errors.push('Missing COMPANY_ID.');
if (!config.branchId) errors.push('Missing BRANCH_ID.');
if (!config.supabaseUrl) errors.push('Missing SUPABASE_URL.');
if (!config.supabaseAnonKey) warnings.push('SUPABASE_ANON_KEY is empty.');
if (config.supabaseServiceRoleKey) {
  warnings.push('SECURITY: SUPABASE_SERVICE_ROLE_KEY is set — leave EMPTY on branch shop PCs.');
}
if (!config.edgeSharedSecret && config.host !== '127.0.0.1' && config.host !== 'localhost') {
  errors.push('EDGE_SHARED_SECRET is required when EDGE_HOST is non-loopback.');
}
if (!config.backupEncryptionKey) {
  warnings.push('EDGE_BACKUP_ENCRYPTION_KEY is empty — backups will not be encrypted.');
}

let dbInfo = { exists: false };
if (fs.existsSync(config.sqlitePath)) {
  const db = new DatabaseSync(config.sqlitePath, { readOnly: true });
  try {
    const quick = db.prepare('PRAGMA quick_check').get();
    const journalMode = db.prepare('PRAGMA journal_mode').get();
    const syncMode = db.prepare('PRAGMA synchronous').get();
    const walPath = `${config.sqlitePath}-wal`;
    const walBytes = fs.existsSync(walPath) ? fs.statSync(walPath).size : 0;
    const stats = db
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM mirror_products) AS products,
          (SELECT COUNT(*) FROM mirror_stock) AS stock,
          (SELECT COUNT(*) FROM mirror_parties) AS parties,
          (SELECT COUNT(*) FROM offline_outbox WHERE status = 'pending') AS pending_outbox,
          (SELECT COUNT(*) FROM offline_outbox WHERE status = 'failed_needs_review') AS failed_outbox`
      )
      .get();
    dbInfo = {
      exists: true,
      quickCheck: Object.values(quick || {})[0],
      journalMode: Object.values(journalMode || {})[0],
      synchronous: Object.values(syncMode || {})[0],
      walBytes,
      ...stats,
    };
    if (dbInfo.quickCheck !== 'ok') errors.push(`SQLite quick_check failed: ${dbInfo.quickCheck}`);
    if (Number(stats?.failed_outbox || 0) > 0) {
      warnings.push(`There are ${stats.failed_outbox} failed_needs_review outbox items.`);
    }
  } finally {
    db.close();
  }
}

let liveHealth = null;
if (process.argv.includes('--probe')) {
  const headers = config.edgeSharedSecret ? { 'X-Edge-Secret': config.edgeSharedSecret } : {};
  try {
    const res = await fetch(`http://127.0.0.1:${config.port}/health`, {
      headers,
      signal: AbortSignal.timeout(5000),
    });
    liveHealth = { status: res.status, body: await res.json() };
    if (!res.ok) errors.push(`/health returned HTTP ${res.status}`);
  } catch (err) {
    errors.push(`Live /health probe failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

console.log(
  JSON.stringify(
    {
      ok: errors.length === 0,
      branchCode: config.branchCode,
      branchName: config.branchName,
      supabaseUrl: config.supabaseUrl,
      nodeVersion: process.version,
      sqlitePath: config.sqlitePath,
      dbInfo,
      liveHealth,
      errors,
      warnings,
    },
    null,
    2
  )
);

if (errors.length > 0) process.exit(1);
