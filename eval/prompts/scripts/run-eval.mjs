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
 *    — the committed ratchet floor consumed by Story 51.7's ratchet.mjs.
 *
 * Story 51.7: tolerance moved from one global number to per-metric (small-N
 * metrics jitter more than the 12-fixture ones — see README). --write-baseline
 * carries each metric's EXISTING tolerance forward from the current
 * baseline.json rather than overwriting it with a flat default, so promoting
 * a candidate never regresses the per-metric bands ratchet.mjs relies on. It
 * ALSO never drops a committed baseline metric that produced no results this
 * run (e.g. a partial/filtered eval) — that metric's existing entry,
 * including an unresolved `bootstrap: true` floor or a
 * `review_required_before_gating` marker, is carried forward untouched into
 * the rewritten baseline.json rather than being silently deleted.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { MODEL_ID, assertModelCached } from './modelCache.mjs';

const evalRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(evalRoot, '../..');

// Fallback only for a metric that has never appeared in baseline.json before
// (not bit-reproducible on a 1B q4 model even at temperature 0.1 — 51.7's
// ratchet must treat baseline ± tolerance as "no regression").
const DEFAULT_TOLERANCE = 0.05;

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

/**
 * Read the currently-committed baseline's per-metric tolerance/bootstrap
 * entries (best-effort — a missing/corrupt baseline just yields {}), so a
 * fresh run's tolerance carries forward instead of being flattened away.
 */
function loadExistingBaselineEntries() {
  try {
    const existing = readJson(path.join(evalRoot, 'baselines', 'baseline.json'));
    return existing.metrics ?? {};
  } catch {
    return {};
  }
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

/**
 * Builds the metrics object that gets WRITTEN to `baselines/baseline.json`
 * on `--write-baseline`, distinct from the metrics reported to
 * `out/latest-metrics.json` (which must reflect ONLY what this run actually
 * observed — ratchet.mjs relies on an absent metric key meaning "nothing
 * observed this run", never "silently reuse an old value").
 *
 * Two things the naive "just write this run's metrics" approach silently
 * broke (Story 51.7 review follow-up):
 *   1. A metric committed in the current baseline that produced NO results
 *      this run (a partial/filtered eval) would vanish from the rewritten
 *      baseline entirely instead of carrying its existing entry forward.
 *   2. That vanishing entry could be a still-bootstrapping metric
 *      (`bootstrap: true` / `review_required_before_gating: true`) — losing
 *      the entry loses that unresolved-floor marker too.
 */
export function buildBaselineMetrics(observedMetricsWithTolerance, existingBaselineEntries) {
  const result = {};
  for (const [name, entry] of Object.entries(observedMetricsWithTolerance)) {
    const existing = existingBaselineEntries[name];
    result[name] = {
      ...entry,
      // A `review_required_before_gating` marker survives a promotion —
      // running `--write-baseline` is an automated re-measurement, not a
      // maintainer's manual sign-off, so it must not silently clear the flag.
      ...(existing?.review_required_before_gating === true
        ? { review_required_before_gating: true }
        : {}),
    };
  }
  for (const [name, existingEntry] of Object.entries(existingBaselineEntries)) {
    if (!(name in result)) {
      result[name] = existingEntry;
    }
  }
  return result;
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

  // Attach each metric's tolerance from the currently-committed baseline (if
  // any) so a fresh --write-baseline run promotes scores WITHOUT flattening
  // the per-metric bands ratchet.mjs depends on. A metric with no prior
  // entry (brand new) falls back to DEFAULT_TOLERANCE.
  const existingBaselineEntries = loadExistingBaselineEntries();
  const metricsWithTolerance = {};
  for (const [name, entry] of Object.entries(metrics)) {
    metricsWithTolerance[name] = {
      ...entry,
      tolerance: existingBaselineEntries[name]?.tolerance ?? DEFAULT_TOLERANCE,
    };
  }

  const artifact = {
    model: `${MODEL_ID} (dtype: q4)`,
    git_sha: resolveGitSha(),
    generated_at: new Date().toISOString(),
    fixtures_total: totalResults,
    metrics: metricsWithTolerance,
    notes:
      'Per-metric macro-averaged named-metric scores from eval/prompts/promptfooconfig.yaml. ' +
      'Scores within ±tolerance of a metric\'s floor are NOT regressions (1B q4 model, ' +
      'sampling pinned to the shipped temperature=0.1 but not bit-reproducible). ' +
      'Consumed by eval/prompts/ratchet.mjs (Story 51.7).',
  };

  fs.writeFileSync(
    path.join(evalRoot, 'out', 'latest-metrics.json'),
    JSON.stringify(artifact, null, 2) + '\n'
  );

  console.log('\n=== Prompt eval metrics ===');
  for (const [name, { score, fixtures, tolerance }] of Object.entries(
    metricsWithTolerance
  )) {
    console.log(`  ${name.padEnd(32)} ${score}  (${fixtures} fixtures, ±${tolerance})`);
  }

  if (writeBaseline) {
    const baselinePath = path.join(evalRoot, 'baselines', 'baseline.json');
    fs.mkdirSync(path.dirname(baselinePath), { recursive: true });
    const baselineArtifact = {
      ...artifact,
      metrics: buildBaselineMetrics(metricsWithTolerance, existingBaselineEntries),
    };
    fs.writeFileSync(baselinePath, JSON.stringify(baselineArtifact, null, 2) + '\n');
    console.log(`\nBaseline written: ${path.relative(repoRoot, baselinePath)}`);
  } else {
    console.log(
      '\nRun metrics written to eval/prompts/out/latest-metrics.json ' +
        '(use `npm run eval:prompts:baseline` to update the committed ratchet floor).'
    );
  }
}

// Only run the model-backed eval as a CLI entry point (`npm run eval:prompts`
// / `eval:prompts:baseline`). Importing `buildBaselineMetrics` for the unit
// test (tests/unit/eval/runEvalWriteBaseline.test.ts) must NOT spawn promptfoo
// or touch the filesystem — mirrors ratchet.mjs's isMain guard.
const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main();
}
