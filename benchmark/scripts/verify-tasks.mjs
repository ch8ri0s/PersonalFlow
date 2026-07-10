// SPDX-License-Identifier: EUPL-1.2
/**
 * Resolvability proof for benchmark tasks.
 *
 * For every task:
 *   - the REFERENCE solution must make all hidden tests PASS
 *   - the untouched CONTEXT (starting state) must FAIL (or not compile)
 *
 * A task that fails either check is not a valid benchmark task.
 *
 * Usage: node benchmark/scripts/verify-tasks.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { runTaskTests } from '../runner/lib/sandbox.mjs';

const TASKS_DIR = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  '../tasks'
);

function loadReferenceFiles(taskDir, meta) {
  const refDir = path.join(taskDir, 'reference');
  const files = {};
  for (const name of meta.editable_files) {
    files[name] = fs.readFileSync(path.join(refDir, name), 'utf8');
  }
  return files;
}

const taskIds = fs
  .readdirSync(TASKS_DIR)
  .filter((d) => fs.existsSync(path.join(TASKS_DIR, d, 'meta.json')))
  .sort();

let allOk = true;
const rows = [];

for (const id of taskIds) {
  const taskDir = path.join(TASKS_DIR, id);
  const meta = JSON.parse(fs.readFileSync(path.join(taskDir, 'meta.json'), 'utf8'));
  const extraContext = meta.readonly_context ?? [];

  // 1. Reference must PASS.
  const ref = runTaskTests({
    taskDir,
    files: loadReferenceFiles(taskDir, meta),
    extraContext,
  });

  // 2. Context (starting state) must FAIL.
  const base = runTaskTests({ taskDir });

  const refPass = ref.ok;
  const basefail = !base.ok;
  const verdict = refPass && basefail ? 'OK' : 'BROKEN';
  if (verdict !== 'OK') allOk = false;

  rows.push({
    id,
    difficulty: meta.difficulty,
    reference: `${ref.passed}/${ref.total}${ref.ok ? ' PASS' : ' FAIL'}`,
    starting: base.ok
      ? `${base.passed}/${base.total} PASS (should fail!)`
      : `fails as expected (${base.passed}/${base.total})`,
    verdict,
  });

  if (verdict !== 'OK') {
    if (ref.error) console.error(`  [${id}] reference error: ${ref.error}`);
    if (ref.raw) console.error(`  [${id}] reference output tail:\n${ref.raw}`);
  }
}

console.log('\n=== Task resolvability ===');
for (const r of rows) {
  console.log(
    `${r.verdict === 'OK' ? '✓' : '✗'} ${r.id.padEnd(34)} [${r.difficulty.padEnd(6)}] ` +
      `ref=${r.reference.padEnd(12)} start=${r.starting}`
  );
}
console.log(allOk ? '\nAll tasks valid.\n' : '\nSOME TASKS BROKEN.\n');
process.exit(allOk ? 0 : 1);
