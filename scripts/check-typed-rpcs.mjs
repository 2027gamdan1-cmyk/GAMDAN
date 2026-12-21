/**
 * Charter Gate: Zero Untyped `supabase.rpc` Casts
 *
 * Ensures every production caller in `src/` invokes `supabase.rpc(...)`
 * against the generated `src/core/database.types.ts` contract instead of
 * casting `supabase.rpc as any / as Function / as unknown`.
 */
import fs from 'node:fs';
import path from 'node:path';

const SRC_ROOT = path.resolve(process.cwd(), 'src');
const UNTYPED_RPC_PATTERNS = [
  /supabase\.rpc\s+as\s+(?:any|unknown|Function)\b/,
  /supabase\.rpc\.bind\s*\([^)]*\)\s+as\s+(?:any|unknown|Function)\b/,
  /supabase\s+as\s+(?:any|unknown)\s+as\s*\{[^}]*\brpc\b/,
];

const violations = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'test' || entry.name === 'mocks') {
        continue;
      }
      walk(fullPath);
      continue;
    }

    if (!/\.(ts|tsx)$/.test(entry.name)) continue;
    if (/\.(test|spec)\.(ts|tsx)$/.test(entry.name)) continue;

    const content = fs.readFileSync(fullPath, 'utf8');
    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (UNTYPED_RPC_PATTERNS.some(re => re.test(line))) {
        violations.push({
          file: path.relative(process.cwd(), fullPath),
          line: i + 1,
          text: line.trim(),
        });
      }
    }
  }
}

walk(SRC_ROOT);

if (violations.length > 0) {
  console.error(
    `[check-typed-rpcs] FAILED: Found ${violations.length} untyped supabase.rpc cast(s) in src/:`
  );
  for (const v of violations) {
    console.error(`  - ${v.file}:${v.line}: ${v.text}`);
  }
  console.error(
    'Fix: Sync src/core/database.types.ts with live Postgres and call supabase.rpc(...) directly.'
  );
  process.exit(1);
}

console.log('[check-typed-rpcs] OK: 0 untyped supabase.rpc casts in src/.');
