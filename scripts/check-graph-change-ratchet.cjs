#!/usr/bin/env node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Graph-change ratchet (Story 80.1, AD-28 / AD-20).
 *
 * Services emit committed graph changes through `GraphChangePort`; only the
 * Electron adapter broadcasts. Until Stories 80.2 / 80.3 migrate them, the
 * existing direct emitters are frozen in a baseline:
 *   - `broadcastKgChange(` call expressions
 *   - `sendToRenderer('kg:change', …)` calls
 * in non-test files under src/, outside the adapter files.
 *
 * The baseline (`scripts/graph-change-ratchet-baseline.json`) holds a per-file
 * count and their total. The observed counts must equal it exactly: a new or
 * extra call fails, and a removed call fails until the baseline is lowered in
 * the same PR. A missing, empty, unparsable or inconsistent baseline fails
 * closed. `{ "files": {}, "total": 0 }` is the explicit end state.
 *
 * Usage: node scripts/check-graph-change-ratchet.cjs [--print]
 *   --print  prints the observed counts as a baseline JSON (to lower it).
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const BASELINE_PATH = 'scripts/graph-change-ratchet-baseline.json';
const ADAPTER_FILES = [
  'src/electron/handlers/utils/kgChangeBroadcast.ts',
  'src/electron/graphChange/ElectronGraphChangePort.ts',
];
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.cjs', '.mjs']);
const MIGRATE_HINT =
  'Emit through the injected GraphChangePort instead (AD-28, src/services/kg/graphChange).';

/** Blank out comments, keeping line structure so nothing else shifts. */
function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
}

const BROADCAST_CALL = /(?<!function\s)\bbroadcastKgChange\s*\(/g;
const SEND_TO_RENDERER_KG_CHANGE =
  /\bsendToRenderer\s*\(\s*['"`]kg:change['"`]/g;

function countDirectGraphChangeCalls(source) {
  const code = stripComments(source);
  const broadcasts = code.match(BROADCAST_CALL) ?? [];
  const sends = code.match(SEND_TO_RENDERER_KG_CHANGE) ?? [];
  return broadcasts.length + sends.length;
}

function isTestPath(relPath) {
  return (
    /(^|\/)__tests__\//.test(relPath) ||
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(relPath) ||
    relPath.endsWith('.d.ts')
  );
}

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (SOURCE_EXTENSIONS.has(path.extname(entry.name))) out.push(full);
  }
  return out;
}

/** Per-file counts of direct emitters under `<root>/src`, adapter excluded. */
function scanSources(root) {
  const observed = {};
  for (const file of walk(path.join(root, 'src'), [])) {
    const rel = path.relative(root, file).split(path.sep).join('/');
    if (isTestPath(rel) || ADAPTER_FILES.includes(rel)) continue;
    const count = countDirectGraphChangeCalls(fs.readFileSync(file, 'utf8'));
    if (count > 0) observed[rel] = count;
  }
  return Object.fromEntries(
    Object.entries(observed).sort(([a], [b]) => (a < b ? -1 : 1))
  );
}

/** Parse and validate the baseline; null when it cannot be trusted. */
function parseBaseline(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    return null;
  const { files, total } = parsed;
  if (!files || typeof files !== 'object' || Array.isArray(files)) return null;
  let sum = 0;
  for (const count of Object.values(files)) {
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) {
      return null;
    }
    sum += count;
  }
  if (typeof total !== 'number' || total !== sum) return null;
  return { files, total };
}

function byCodePoint(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function evaluateRatchet(baselineRaw, observed) {
  const baseline = parseBaseline(baselineRaw);
  if (!baseline) {
    return {
      ok: false,
      errors: [
        `Baseline ${BASELINE_PATH} is missing, empty, unparsable or inconsistent ` +
          '(files must map paths to non-negative integers and total must equal their sum). ' +
          'The ratchet fails closed.',
      ],
    };
  }
  const errors = [];
  const paths = new Set([
    ...Object.keys(baseline.files),
    ...Object.keys(observed),
  ]);
  // Code-point order, like the default sort: deterministic across locales.
  for (const file of [...paths].sort(byCodePoint)) {
    const allowed = baseline.files[file] ?? 0;
    const actual = observed[file] ?? 0;
    if (actual > allowed) {
      errors.push(
        `${file}: ${actual} direct kg:change emitter(s), baseline allows ${allowed}. ${MIGRATE_HINT}`
      );
    } else if (actual < allowed) {
      errors.push(
        `${file}: ${actual} direct kg:change emitter(s), baseline says ${allowed}. ` +
          `Good — now lower the baseline in ${BASELINE_PATH} in this PR ` +
          '(node scripts/check-graph-change-ratchet.cjs --print).'
      );
    }
  }
  return { ok: errors.length === 0, errors };
}

function main() {
  const root = path.join(__dirname, '..');
  const observed = scanSources(root);
  if (process.argv.includes('--print')) {
    const total = Object.values(observed).reduce((a, b) => a + b, 0);
    process.stdout.write(
      `${JSON.stringify({ files: observed, total }, null, 2)}\n`
    );
    return;
  }
  const baselinePath = path.join(root, BASELINE_PATH);
  const raw = fs.existsSync(baselinePath)
    ? fs.readFileSync(baselinePath, 'utf8')
    : null;
  const { ok, errors } = evaluateRatchet(raw, observed);
  if (!ok) {
    for (const error of errors) console.error(`✗ ${error}`);
    process.exitCode = 1;
    return;
  }
  const total = Object.values(observed).reduce((a, b) => a + b, 0);
  console.log(
    `✓ graph-change ratchet: ${total} direct emitter(s), matches baseline`
  );
}

module.exports = {
  ADAPTER_FILES,
  BASELINE_PATH,
  countDirectGraphChangeCalls,
  evaluateRatchet,
  parseBaseline,
  scanSources,
};

if (require.main === module) main();
