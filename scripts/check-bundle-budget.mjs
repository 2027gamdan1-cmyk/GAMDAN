/**
 * CI Bundle Budget Gate — Al-Zahra Smart ERP
 *
 * Inspects `dist/assets/` after `npm run build` and enforces size & import
 * budgets so route chunks and the entry bundle do not silently regress.
 *
 * Usage:
 *   npm run check:bundle
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const ASSETS_DIR = resolve(process.cwd(), 'dist', 'assets');

const BUDGETS = {
  entryRawKb: 320,
  entryGzipKb: 105,
  maxFeatureChunkRawKb: 165,
  splitTargetRawKb: {
    StatementView: 120,
    VINPage: 120,
  },
  mainCssGzipKb: 65,
};

const FORBIDDEN_ENTRY_STATIC_IMPORTS = /from\s*["']\.\/vendor-(xlsx|export|charts)-[^"']+["']/g;

function toKb(bytes) {
  return bytes / 1024;
}

function fmtKb(kb) {
  return `${kb.toFixed(2)} KB`;
}

if (!existsSync(ASSETS_DIR)) {
  console.error('[check:bundle] dist/assets not found. Run `npm run build` first.');
  process.exit(1);
}

const files = readdirSync(ASSETS_DIR).map(name => {
  const fullPath = join(ASSETS_DIR, name);
  const size = statSync(fullPath).size;
  return { name, fullPath, rawKb: toKb(size) };
});

const jsFiles = files.filter(f => f.name.endsWith('.js'));
const cssFiles = files.filter(f => f.name.endsWith('.css'));

const entryCandidates = jsFiles
  .filter(f => /^index-[^.]+\.js$/.test(f.name) && !f.name.startsWith('index.es-'))
  .sort((a, b) => b.rawKb - a.rawKb);
const entryChunk = entryCandidates[0];

if (!entryChunk) {
  console.error('[check:bundle] Could not locate main entry chunk index-*.js in dist/assets.');
  process.exit(1);
}

const entryContent = readFileSync(entryChunk.fullPath);
const entryGzipKb = toKb(gzipSync(entryContent).length);

const mainCss = cssFiles
  .filter(f => /^index-[^.]+\.css$/.test(f.name))
  .sort((a, b) => b.rawKb - a.rawKb)[0];
const mainCssGzipKb = mainCss ? toKb(gzipSync(readFileSync(mainCss.fullPath)).length) : 0;

const featureChunks = jsFiles
  .filter(f => !f.name.startsWith('vendor-') && f.name !== entryChunk.name)
  .sort((a, b) => b.rawKb - a.rawKb);

const failures = [];

if (entryChunk.rawKb > BUDGETS.entryRawKb) {
  failures.push(
    `Entry chunk ${entryChunk.name} raw size ${fmtKb(entryChunk.rawKb)} exceeds budget ${fmtKb(BUDGETS.entryRawKb)}`
  );
}
if (entryGzipKb > BUDGETS.entryGzipKb) {
  failures.push(
    `Entry chunk ${entryChunk.name} gzip size ${fmtKb(entryGzipKb)} exceeds budget ${fmtKb(BUDGETS.entryGzipKb)}`
  );
}

const entryText = entryContent.toString('utf8');
const forbiddenMatches = [...entryText.matchAll(FORBIDDEN_ENTRY_STATIC_IMPORTS)].map(m => m[0]);
if (forbiddenMatches.length > 0) {
  failures.push(
    `Entry chunk statically imports heavy on-demand vendor(s): ${[...new Set(forbiddenMatches)].join(', ')}`
  );
}

if (mainCss && mainCssGzipKb > BUDGETS.mainCssGzipKb) {
  failures.push(
    `Main CSS ${mainCss.name} gzip size ${fmtKb(mainCssGzipKb)} exceeds budget ${fmtKb(BUDGETS.mainCssGzipKb)}`
  );
}

const largestFeature = featureChunks[0];
if (largestFeature && largestFeature.rawKb > BUDGETS.maxFeatureChunkRawKb) {
  failures.push(
    `Largest feature chunk ${largestFeature.name} (${fmtKb(largestFeature.rawKb)}) exceeds budget ${fmtKb(BUDGETS.maxFeatureChunkRawKb)}`
  );
}

for (const [prefix, maxKb] of Object.entries(BUDGETS.splitTargetRawKb)) {
  const chunk = jsFiles.find(f => f.name.startsWith(`${prefix}-`));
  if (chunk && chunk.rawKb > maxKb) {
    failures.push(
      `Split target ${chunk.name} (${fmtKb(chunk.rawKb)}) exceeds budget ${fmtKb(maxKb)}`
    );
  }
}

console.log('[check:bundle] Summary:');
console.log(
  `  Entry: ${entryChunk.name} — raw ${fmtKb(entryChunk.rawKb)} (≤ ${BUDGETS.entryRawKb} KB), gzip ${fmtKb(entryGzipKb)} (≤ ${BUDGETS.entryGzipKb} KB)`
);
if (mainCss) {
  console.log(
    `  CSS:   ${mainCss.name} — raw ${fmtKb(mainCss.rawKb)}, gzip ${fmtKb(mainCssGzipKb)} (≤ ${BUDGETS.mainCssGzipKb} KB)`
  );
}
console.log('  Top 8 non-vendor JS chunks:');
for (const chunk of featureChunks.slice(0, 8)) {
  console.log(`    - ${chunk.name.padEnd(46)} ${fmtKb(chunk.rawKb)}`);
}

if (failures.length > 0) {
  console.error('\n[check:bundle] FAILED:');
  for (const msg of failures) {
    console.error(`  ✗ ${msg}`);
  }
  process.exit(1);
}

console.log('\n[check:bundle] OK: All bundle size & import budgets passed.');
