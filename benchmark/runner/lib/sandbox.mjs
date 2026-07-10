// SPDX-License-Identifier: EUPL-1.2
/**
 * Sandbox test execution for the PersonalFLOW model benchmark.
 *
 * Given a task and a set of candidate source files, materializes an isolated
 * temp directory, drops in the hidden tests, symlinks the main checkout's
 * node_modules (so vitest + zod resolve), and runs vitest — returning a
 * structured pass/fail result. Used both by the reference-verification script
 * and by the model runner.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

// Repo root = three levels up from benchmark/runner/lib/sandbox.mjs
export const REPO_ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  '../../..'
);

/**
 * Resolve a node_modules directory that actually contains vitest, walking
 * upward from the repo root. Handles running from a git worktree (whose
 * node_modules lives in the main checkout several levels up).
 */
function resolveNodeModules() {
  let dir = REPO_ROOT;
  for (let i = 0; i < 6; i++) {
    const nm = path.join(dir, 'node_modules');
    if (fs.existsSync(path.join(nm, '.bin', 'vitest'))) return nm;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error('could not locate a node_modules with vitest above ' + REPO_ROOT);
}

const NODE_MODULES = resolveNodeModules();
const VITEST_BIN = path.join(NODE_MODULES, '.bin', 'vitest');

const SANDBOX_VITEST_CONFIG = `import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: { environment: 'node', include: ['*.test.ts'], globals: false, watch: false },
});
`;

function tmpBase() {
  return (
    process.env.CLAUDE_JOB_DIR
      ? path.join(process.env.CLAUDE_JOB_DIR, 'tmp')
      : os.tmpdir()
  );
}

/**
 * Copy every file from `srcDir` (flat) into `destDir`.
 */
function copyFlat(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) return;
  for (const name of fs.readdirSync(srcDir)) {
    const s = path.join(srcDir, name);
    if (fs.statSync(s).isFile()) fs.copyFileSync(s, path.join(destDir, name));
  }
}

/**
 * Run a task's hidden tests against a provided set of source files.
 *
 * @param {object} opts
 * @param {string} opts.taskDir  - absolute path to the task directory
 * @param {Record<string,string>} [opts.files] - map of filename -> content to
 *        write into the sandbox (the candidate's output). When omitted, the
 *        task's own context/ files are used (i.e. the untouched starting state).
 * @param {string[]} [opts.extraContext] - filenames from context/ to always
 *        include read-only (e.g. dedupConfig.ts) even when files are provided.
 * @param {number} [opts.timeoutMs]
 * @returns {{passed:number,failed:number,total:number,ok:boolean,error?:string,raw?:string}}
 */
export function runTaskTests({ taskDir, files, extraContext = [], timeoutMs = 120000 }) {
  const sandbox = fs.mkdtempSync(path.join(tmpBase(), 'bench-'));
  try {
    // 1. Seed with the frozen context (starting state / read-only deps).
    copyFlat(path.join(taskDir, 'context'), sandbox);

    // 2. Overlay candidate files (if provided).
    if (files) {
      for (const [name, content] of Object.entries(files)) {
        fs.writeFileSync(path.join(sandbox, path.basename(name)), content);
      }
      // Re-assert read-only context files the candidate must not have changed.
      for (const name of extraContext) {
        const src = path.join(taskDir, 'context', name);
        if (fs.existsSync(src)) fs.copyFileSync(src, path.join(sandbox, name));
      }
    }

    // 3. Drop in hidden tests + vitest config + node_modules symlink.
    copyFlat(path.join(taskDir, 'tests'), sandbox);
    fs.writeFileSync(path.join(sandbox, 'vitest.config.ts'), SANDBOX_VITEST_CONFIG);
    fs.symlinkSync(NODE_MODULES, path.join(sandbox, 'node_modules'), 'dir');

    // 4. Run vitest with the JSON reporter.
    const outFile = path.join(sandbox, '.result.json');
    const res = spawnSync(
      VITEST_BIN,
      ['run', '--reporter=json', `--outputFile=${outFile}`],
      { cwd: sandbox, encoding: 'utf8', timeout: timeoutMs, env: { ...process.env } }
    );

    if (!fs.existsSync(outFile)) {
      return {
        passed: 0,
        failed: 0,
        total: 0,
        ok: false,
        error: 'vitest produced no result file (compile/run error)',
        raw: (res.stderr || '') + (res.stdout || ''),
      };
    }

    const report = JSON.parse(fs.readFileSync(outFile, 'utf8'));
    const passed = report.numPassedTests ?? 0;
    const failed = report.numFailedTests ?? 0;
    const total = report.numTotalTests ?? passed + failed;
    return {
      passed,
      failed,
      total,
      ok: failed === 0 && total > 0,
      raw: res.stderr && failed > 0 ? res.stderr.slice(-2000) : undefined,
    };
  } catch (err) {
    return { passed: 0, failed: 0, total: 0, ok: false, error: String(err) };
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
}
