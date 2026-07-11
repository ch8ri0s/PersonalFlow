// SPDX-License-Identifier: EUPL-1.2
/**
 * Runner for the prompt eval harness (Story 51.1).
 *
 * 1. Preflight: verifies the Gemma model is cached locally — the harness is
 *    hermetic (AC6) and must NEVER download. Fails with the actionable
 *    "npm run download-gemma" message otherwise (shared check in
 *    modelCache.mjs).
 * 2. Runs `promptfoo eval` with telemetry/update checks disabled and writes
 *    the raw results to out/latest.json. promptfoo's non-zero "some
 *    assertions failed" exit code is expected for a baseline (the whole
 *    point is to measure imperfect prompts) and is not treated as an error.
 * 3. Aggregates named metrics and writes out/latest-metrics.json on every
 *    run; with --write-baseline it also (re)writes baselines/baseline.json
 *    — the committed ratchet floor consumed by Story 51.7 (AC4).
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { MODEL_ID, assertModelCached } from './modelCache.mjs';

const evalRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(evalRoot, '../..');

// Not bit-reproducible on a 1B q4 model even at temperature 0.1 (AC8);
// 51.7's ratchet must treat baseline ± tolerance as "no regression".
const METRIC_TOLERANCE = 0.05;

/**
 * Locate promptfoo's CLI entry through its declared `bin` field rather than
 * a hardcoded dist path — robust to dist relayout on a version bump. (Note:
 * promptfoo's `exports` map does not expose `./package.json`, so this reads
 * the file directly instead of using `require.resolve`.)
 */
function resolvePromptfooCli() {
  const pkgDir = path.join(repoRoot, 'node_modules', 'promptfoo');
  let binRelative;
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8')
    );
    binRelative = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.promptfoo;
  } catch {
    binRelative = undefined;
  }
  const cli = binRelative ? path.join(pkgDir, binRelative) : undefined;
  if (!cli || !fs.existsSync(cli)) {
    console.error(
      `\n✖ promptfoo CLI entry not found under ${pkgDir}.\n` +
        `  Is promptfoo installed (npm install), and does its package.json ` +
        `still declare a "promptfoo" bin?`
    );
    process.exit(1);
  }
  return cli;
}

function runPromptfoo() {
  const outDir = path.join(evalRoot, 'out');
  fs.mkdirSync(outDir, { recursive: true });
  const result = spawnSync(
    process.execPath,
    [
      // Headless shim: resolve 'electron' to the eval stub before the
      // provider pulls in the shipped services' logger chain (see
      // register-electron-stub.mjs).
      '--import',
      path.join(evalRoot, 'scripts', 'register-electron-stub.mjs'),
      resolvePromptfooCli(),
      'eval',
      '-c',
      path.join(evalRoot, 'promptfooconfig.yaml'),
      '-o',
      path.join(outDir, 'latest.json'),
      '-j',
      '1',
      '--no-cache',
    ],
    {
      cwd: repoRoot,
      stdio: 'inherit',
      env: {
        ...process.env,
        PROMPTFOO_DISABLE_TELEMETRY: '1',
        PROMPTFOO_DISABLE_UPDATE: '1',
        PROMPTFOO_DISABLE_SHARING: '1',
      },
    }
  );
  if (result.error) {
    console.error(`\n✖ Failed to spawn promptfoo: ${result.error.message}`);
    process.exit(1);
  }
  // Exit codes: promptfoo signals assertion failures via non-zero exit.
  // Only a missing results file means the run itself broke.
  if (!fs.existsSync(path.join(outDir, 'latest.json'))) {
    console.error(`\n✖ promptfoo eval produced no results (exit ${result.status}).`);
    process.exit(result.status ?? 1);
  }
}

function aggregateMetrics() {
  const raw = JSON.parse(
    fs.readFileSync(path.join(evalRoot, 'out', 'latest.json'), 'utf8')
  );
  const rawResults = raw.results?.results ?? raw.results;
  const results = Array.isArray(rawResults) ? rawResults : [];
  const sums = new Map();
  for (const r of results) {
    const named = r.namedScores ?? r.gradingResult?.namedScores ?? {};
    for (const [name, score] of Object.entries(named)) {
      const acc = sums.get(name) ?? { sum: 0, count: 0 };
      acc.sum += Number(score) || 0;
      acc.count += 1;
      sums.set(name, acc);
    }
  }
  const metrics = {};
  for (const [name, { sum, count }] of sums) {
    metrics[name] = { score: Number((sum / count).toFixed(4)), fixtures: count };
  }
  return { metrics, totalResults: results.length };
}

// Resolve a symbolic ref (e.g. refs/heads/main) to its commit SHA by reading
// the loose ref file — per-worktree gitDir first, then the shared common dir —
// with a packed-refs fallback. Returns 'unknown' if the ref cannot be found.
function readCommitFromRef(gitDir, commonDir, ref) {
  for (const base of [gitDir, commonDir]) {
    const loose = path.join(base, ref);
    if (fs.existsSync(loose)) return fs.readFileSync(loose, 'utf8').trim();
  }
  const packed = path.join(commonDir, 'packed-refs');
  if (fs.existsSync(packed)) {
    for (const line of fs.readFileSync(packed, 'utf8').split('\n')) {
      if (!line || line.startsWith('#') || line.startsWith('^')) continue;
      const [sha, name] = line.split(' ');
      if (name === ref) return sha;
    }
  }
  return 'unknown';
}

/**
 * Read the current commit SHA straight from the `.git` metadata instead of
 * shelling out to `git`. Keeps the harness hermetic (no child process, and no
 * PATH lookup of an external binary — Sonar S4036) and works inside linked
 * worktrees. Best-effort: any layout it can't resolve degrades to 'unknown'.
 */
function resolveGitSha() {
  try {
    // repoRoot/.git is a directory in a normal clone, or a "gitdir: <path>"
    // pointer file inside a linked worktree.
    const dotGit = path.join(repoRoot, '.git');
    let gitDir = dotGit;
    if (fs.statSync(dotGit).isFile()) {
      const pointer = fs.readFileSync(dotGit, 'utf8').trim();
      if (!pointer.startsWith('gitdir:')) return 'unknown';
      gitDir = path.resolve(repoRoot, pointer.slice('gitdir:'.length).trim());
    }

    // Branch refs live in the shared common dir; a worktree records it in a
    // `commondir` file (relative to gitDir). Falls back to gitDir itself.
    let commonDir = gitDir;
    const commonDirFile = path.join(gitDir, 'commondir');
    if (fs.existsSync(commonDirFile)) {
      commonDir = path.resolve(gitDir, fs.readFileSync(commonDirFile, 'utf8').trim());
    }

    const head = fs.readFileSync(path.join(gitDir, 'HEAD'), 'utf8').trim();
    if (!head.startsWith('ref:')) return head; // detached HEAD holds the SHA
    return readCommitFromRef(gitDir, commonDir, head.slice('ref:'.length).trim());
  } catch {
    // Never lose a completed 3-minute model run to unreadable git metadata.
    return 'unknown';
  }
}

function main() {
  const writeBaseline = process.argv.includes('--write-baseline');

  try {
    assertModelCached(path.join(repoRoot, 'models'));
  } catch (e) {
    console.error(`\n✖ ${e instanceof Error ? e.message : String(e)}\n`);
    process.exit(1);
  }
  runPromptfoo();

  const { metrics, totalResults } = aggregateMetrics();
  if (totalResults === 0 || Object.keys(metrics).length === 0) {
    console.error('\n✖ No named metric scores found in eval output.');
    process.exit(1);
  }

  const artifact = {
    model: `${MODEL_ID} (dtype: q4)`,
    git_sha: resolveGitSha(),
    generated_at: new Date().toISOString(),
    fixtures_total: totalResults,
    metrics,
    tolerance: METRIC_TOLERANCE,
    notes:
      'Macro-averaged named-metric scores from eval/prompts/promptfooconfig.yaml. ' +
      'Scores within ±tolerance of this floor are NOT regressions (1B q4 model, ' +
      'sampling pinned to the shipped temperature=0.1 but not bit-reproducible). ' +
      'Consumed by the Story 51.7 nightly ratchet.',
  };

  fs.writeFileSync(
    path.join(evalRoot, 'out', 'latest-metrics.json'),
    JSON.stringify(artifact, null, 2) + '\n'
  );

  console.log('\n=== Prompt eval metrics ===');
  for (const [name, { score, fixtures }] of Object.entries(metrics)) {
    console.log(`  ${name.padEnd(32)} ${score}  (${fixtures} fixtures)`);
  }

  if (writeBaseline) {
    const baselinePath = path.join(evalRoot, 'baselines', 'baseline.json');
    fs.mkdirSync(path.dirname(baselinePath), { recursive: true });
    fs.writeFileSync(baselinePath, JSON.stringify(artifact, null, 2) + '\n');
    console.log(`\nBaseline written: ${path.relative(repoRoot, baselinePath)}`);
  } else {
    console.log(
      '\nRun metrics written to eval/prompts/out/latest-metrics.json ' +
        '(use `npm run eval:prompts:baseline` to update the committed ratchet floor).'
    );
  }
}

main();
