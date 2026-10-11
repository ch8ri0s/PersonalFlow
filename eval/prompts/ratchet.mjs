// SPDX-License-Identifier: EUPL-1.2
/**
 * Nightly prompt-eval ratchet (Story 51.7, AC3/AC6/AC7).
 *
 * Reads `out/latest-metrics.json` (this run's aggregated named-metric
 * scores, written by `scripts/run-eval.mjs`) and the committed
 * `baselines/baseline.json` (the ratchet floor, one `{ score, tolerance,
 * bootstrap? }` entry per metric). Per metric:
 *
 *   - `bootstrap: true` or `score === null` -> record the observed value as
 *     the new floor; this run is NOT gated on that metric (Design Notes
 *     OQ3 — the per-metric tolerance table explicitly calls out
 *     rich_profile_f1 and injection_resistance as the two metrics that start
 *     this way). A `review_required_before_gating: true` marker carries
 *     forward and is surfaced loudly until a maintainer clears it.
 *   - a metric the run emits with NO baseline entry at all is treated the
 *     same way — never silently ungated — and flagged even more loudly as a
 *     brand-new, unreviewed candidate floor.
 *   - a non-finite observed score (`NaN`/`Infinity`) always FAILS — it never
 *     falls through to "within tolerance".
 *   - a GATING (non-bootstrap) metric that ran this run (its key is present
 *     in `latest.metrics`) but produced no valid numeric score at all (e.g.
 *     `score: null`, a missing `score` field) also FAILS — it never silently
 *     carries the floor forward as if nothing had been observed. Only a
 *     metric key ABSENT from `latest.metrics` entirely (truly nothing
 *     observed this run, e.g. a partial/filtered run) carries forward.
 *   - `observed < score - tolerance`         -> FAIL (regression).
 *   - `observed > score + tolerance`         -> IMPROVED (candidate advance).
 *   - otherwise                              -> within tolerance, no-op.
 *
 * If ANY metric fails, the job exits non-zero and prints an actionable
 * report (metric, delta vs. baseline, offending fixture ids pulled from the
 * raw `out/latest.json` when available). Otherwise, if any metric improved
 * or bootstrapped, a `out/candidate-baseline.json` is written for a
 * maintainer to review and promote via `npm run eval:prompts:baseline`
 * (Design Notes OQ1 — no auto-commit; artifact + manual promotion).
 *
 * `decideRatchet` is pure/exported so the decision logic is unit-testable
 * without touching the filesystem or a model (tests/unit/eval/ratchet.test.ts).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const evalRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(evalRoot, '..', '..');

// Fallback tolerance for a metric this run observed but which has no
// committed baseline entry at all (P2) — mirrors run-eval.mjs's own
// DEFAULT_TOLERANCE for a brand-new metric.
const UNGATED_METRIC_DEFAULT_TOLERANCE = 0.05;

/**
 * Pure ratchet decision over plain data (Story 51.7, Design Notes).
 *
 * @param {{ metrics?: Record<string, { score: number|null, fixtures?: number }> }} latest
 * @param {{ metrics?: Record<string, { score: number|null, tolerance: number, bootstrap?: boolean, review_required_before_gating?: boolean }> }} baseline
 * @returns {{
 *   failed: Array<{ metric: string, observed: number|null, baseline: number|null, tolerance: number, delta: number|null, fixtures?: number, reason?: string }>,
 *   improved: Array<{ metric: string, observed: number, baseline: number, tolerance: number, delta: number }>,
 *   bootstrapped: Array<{ metric: string, observed: number, newMetric?: boolean, reviewRequired?: boolean }>,
 *   withinTolerance: Array<{ metric: string, observed: number, baseline: number, delta: number }>,
 *   candidateMetrics: Record<string, { score: number|null, tolerance: number, bootstrap?: boolean, review_required_before_gating?: boolean }>,
 *   shouldAdvance: boolean,
 * }}
 */
export function decideRatchet(latest, baseline) {
  const latestMetrics = latest?.metrics ?? {};
  const baselineMetrics = baseline?.metrics ?? {};

  const result = {
    failed: [],
    improved: [],
    bootstrapped: [],
    withinTolerance: [],
    candidateMetrics: {},
  };

  // Iterate the UNION of baseline and latest metric names, not just the
  // baseline's — a metric the eval emits with no baseline entry must never
  // be silently ungated (P2).
  const metricNames = new Set([
    ...Object.keys(baselineMetrics),
    ...Object.keys(latestMetrics),
  ]);

  for (const name of metricNames) {
    classifyMetric(
      name,
      baselineMetrics[name],
      latestMetrics[name],
      // Distinguish "the key is entirely absent from latest.metrics" (nothing
      // observed) from "the key is present but its score isn't a valid number"
      // (P11 — ran but produced no usable score) — the two differ for a gating
      // metric.
      Object.hasOwn(latestMetrics, name),
      result
    );
  }

  const { failed, improved, bootstrapped } = result;
  const shouldAdvance =
    failed.length === 0 && (improved.length > 0 || bootstrapped.length > 0);

  return { ...result, shouldAdvance };
}

// Classify a single metric into the appropriate bucket, mutating `result`.
// Split out of decideRatchet's loop to keep each function's cognitive
// complexity low; the case handlers below own the leaf logic.
function classifyMetric(name, baselineEntry, observedEntry, hasObservedEntry, result) {
  const observed =
    typeof observedEntry?.score === 'number' ? observedEntry.score : undefined;

  // A metric that ran but produced NaN/Infinity must never silently pass
  // through the `<`/`>` bound checks (both compare false against NaN) — treat
  // it as a hard failure, not a within-tolerance no-op.
  if (observed !== undefined && !Number.isFinite(observed)) {
    result.failed.push({
      metric: name,
      observed,
      baseline: baselineEntry?.score ?? null,
      tolerance: baselineEntry?.tolerance ?? 0,
      delta: null,
      fixtures: observedEntry?.fixtures,
      reason: 'metric produced no valid score (non-finite observed value)',
    });
    if (baselineEntry) result.candidateMetrics[name] = baselineEntry;
    return;
  }

  // A metric emitted this run with no committed baseline entry at all — never
  // drop it silently; record it as an unreviewed candidate floor (P2).
  if (!baselineEntry) {
    if (observed === undefined) return;
    result.bootstrapped.push({ metric: name, observed, newMetric: true, reviewRequired: true });
    result.candidateMetrics[name] = {
      score: observed,
      tolerance: UNGATED_METRIC_DEFAULT_TOLERANCE,
      bootstrap: false,
      review_required_before_gating: true,
    };
    return;
  }

  const isBootstrap = baselineEntry.bootstrap === true || baselineEntry.score === null;

  if (observed === undefined) {
    classifyMissingObservation(name, baselineEntry, observedEntry, hasObservedEntry, isBootstrap, result);
    return;
  }

  if (isBootstrap) {
    recordBootstrap(name, observed, baselineEntry, result);
    return;
  }

  gateAgainstBaseline(name, observed, baselineEntry, observedEntry, result);
}

// `observed` is undefined: either the metric didn't run at all (carry the
// floor forward) or it ran but produced no valid numeric score (P11 — a
// gating metric must fail, never silently carry forward).
function classifyMissingObservation(name, baselineEntry, observedEntry, hasObservedEntry, isBootstrap, result) {
  if (hasObservedEntry && !isBootstrap) {
    result.failed.push({
      metric: name,
      observed: observedEntry?.score ?? null,
      baseline: baselineEntry.score,
      tolerance: baselineEntry.tolerance ?? 0,
      delta: null,
      fixtures: observedEntry?.fixtures,
      reason: 'metric ran but produced no valid numeric score',
    });
  }
  result.candidateMetrics[name] = baselineEntry;
}

// Record a bootstrap/null-baseline metric's first observed value as its floor
// without gating this run.
function recordBootstrap(name, observed, baselineEntry, result) {
  const reviewRequired = baselineEntry.review_required_before_gating === true;
  result.bootstrapped.push(
    reviewRequired ? { metric: name, observed, reviewRequired } : { metric: name, observed }
  );
  result.candidateMetrics[name] = {
    score: observed,
    tolerance: baselineEntry.tolerance ?? 0.05,
    bootstrap: false,
    ...(reviewRequired ? { review_required_before_gating: true } : {}),
  };
}

// Gate a fully-observed, non-bootstrap metric against its committed floor.
function gateAgainstBaseline(name, observed, baselineEntry, observedEntry, result) {
  const tolerance = baselineEntry.tolerance ?? 0;
  const delta = Number((observed - baselineEntry.score).toFixed(4));

  if (observed < baselineEntry.score - tolerance) {
    result.failed.push({
      metric: name,
      observed,
      baseline: baselineEntry.score,
      tolerance,
      delta,
      fixtures: observedEntry.fixtures,
    });
    result.candidateMetrics[name] = baselineEntry;
  } else if (observed > baselineEntry.score + tolerance) {
    result.improved.push({ metric: name, observed, baseline: baselineEntry.score, tolerance, delta });
    result.candidateMetrics[name] = { ...baselineEntry, score: observed };
  } else {
    result.withinTolerance.push({ metric: name, observed, baseline: baselineEntry.score, delta });
    result.candidateMetrics[name] = baselineEntry;
  }
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

// Resolve the git directory: `repoRoot/.git` is normally a directory, or a
// `gitdir: <path>` pointer FILE inside a linked worktree. Returns null if the
// pointer can't be parsed.
function resolveGitDir() {
  let gitDir = path.join(repoRoot, '.git');
  if (fs.statSync(gitDir).isFile()) {
    const pointer = /^gitdir:(.+)$/m.exec(fs.readFileSync(gitDir, 'utf8'));
    if (!pointer) return null;
    gitDir = path.resolve(repoRoot, pointer[1].trim());
  }
  return gitDir;
}

// Resolve a symbolic ref (e.g. `refs/heads/main`) to its SHA by reading the
// loose ref then packed-refs from the common dir (branch refs are shared
// across worktrees). Returns null if the ref can't be found.
function resolveRefSha(gitDir, ref) {
  const commonFile = path.join(gitDir, 'commondir');
  const commonDir = fs.existsSync(commonFile)
    ? path.resolve(gitDir, fs.readFileSync(commonFile, 'utf8').trim())
    : gitDir;
  const loose = path.join(commonDir, ref);
  if (fs.existsSync(loose)) return fs.readFileSync(loose, 'utf8').trim();
  const packed = path.join(commonDir, 'packed-refs');
  if (fs.existsSync(packed)) {
    const hit = fs
      .readFileSync(packed, 'utf8')
      .split('\n')
      .find((line) => line.endsWith(` ${ref}`));
    if (hit) return hit.split(' ')[0];
  }
  return null;
}

// Provenance SHA for candidate baselines. Prefers CI's GITHUB_SHA; otherwise
// reads the SHA straight from git's plumbing files — deliberately NOT via a
// `git` subprocess, so no OS command is ever resolved through PATH (SonarQube
// S4036). Any failure degrades to 'unknown' (provenance-only, non-critical).
function resolveGitSha() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  try {
    const gitDir = resolveGitDir();
    if (!gitDir) return 'unknown';
    const head = fs.readFileSync(path.join(gitDir, 'HEAD'), 'utf8').trim();
    const symbolic = /^ref:(.+)$/.exec(head);
    if (!symbolic) return head; // detached HEAD is already a raw SHA
    return resolveRefSha(gitDir, symbolic[1].trim()) ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

const MAX_OFFENDING_FIXTURES = 5;

/**
 * Best-effort lookup of the LOWEST-scoring fixture(s) that dragged a metric
 * below tolerance, by re-reading the raw promptfoo results (`out/latest.json`)
 * `run-eval.mjs` leaves behind alongside the aggregated `latest-metrics.json`.
 *
 * Reports only the `MAX_OFFENDING_FIXTURES` lowest-scoring fixtures (sorted
 * ascending), not every fixture scoring <1 — on an F1-style metric nearly the
 * whole corpus scores <1 even when healthy, and dumping all of them dilutes
 * the AC7 signal instead of pointing at what actually regressed.
 *
 * Returns `{ fixtures: [], hasPerFixtureScores: false }` if `out/latest.json`
 * is missing or doesn't have the shape expected — this is a "nice to have"
 * for AC7, never a hard requirement to fail on, but callers should say so
 * rather than silently printing nothing.
 */
function findOffendingFixtures(metricName) {
  try {
    const raw = readJson(path.join(evalRoot, 'out', 'latest.json'));
    const rawResults = raw.results?.results ?? raw.results;
    const results = Array.isArray(rawResults) ? rawResults : [];
    const scored = [];
    for (const r of results) {
      const named = r.namedScores ?? r.gradingResult?.namedScores ?? {};
      if (!Object.hasOwn(named, metricName)) continue;
      const score = Number(named[metricName]);
      if (!Number.isFinite(score)) continue;
      scored.push({
        description: r.description ?? r.testCase?.description ?? 'unknown-fixture',
        score,
      });
    }
    if (scored.length === 0) return { fixtures: [], hasPerFixtureScores: false };
    scored.sort((a, b) => a.score - b.score);
    const lowest = scored
      .filter((s) => s.score < 1)
      .slice(0, MAX_OFFENDING_FIXTURES)
      .map((s) => `${s.description} (${s.score})`);
    return { fixtures: lowest, hasPerFixtureScores: true };
  } catch {
    return { fixtures: [], hasPerFixtureScores: false };
  }
}

function formatDelta(delta) {
  return `${delta >= 0 ? '+' : ''}${delta}`;
}

function printReport(decision) {
  console.log('\n=== Prompt eval ratchet (Story 51.7) ===');

  for (const b of decision.bootstrapped) {
    const label = b.newMetric ? '[NEW METRIC]' : '[bootstrap] ';
    console.log(`  ${label} ${b.metric.padEnd(28)} recorded ${b.observed} (not gated this run)`);
    if (b.newMetric) {
      console.log(
        `              ⚠ no baseline entry existed for this metric — review before trusting this floor.`
      );
    } else if (b.reviewRequired) {
      console.log(
        `              ⚠ review required before trusting this floor as a gate (safety-sensitive metric).`
      );
    }
  }
  for (const w of decision.withinTolerance) {
    console.log(
      `  [ok]        ${w.metric.padEnd(28)} ${w.observed} (baseline ${w.baseline}, delta ${formatDelta(w.delta)})`
    );
  }
  for (const i of decision.improved) {
    console.log(
      `  [improved]  ${i.metric.padEnd(28)} ${i.observed} (baseline ${i.baseline} ± ${i.tolerance}, delta ${formatDelta(i.delta)})`
    );
  }
  for (const f of decision.failed) {
    if (f.reason) {
      console.log(`  [FAIL]      ${f.metric.padEnd(28)} ${f.observed} — ${f.reason}`);
    } else {
      console.log(
        `  [FAIL]      ${f.metric.padEnd(28)} ${f.observed} (baseline ${f.baseline} ± ${f.tolerance}, delta ${formatDelta(f.delta)})`
      );
    }
    const { fixtures, hasPerFixtureScores } = findOffendingFixtures(f.metric);
    if (fixtures.length > 0) {
      console.log(`              lowest-scoring fixtures: ${fixtures.join(', ')}`);
    } else if (!hasPerFixtureScores) {
      console.log('              (per-fixture scores unavailable — see out/latest.json)');
    }
  }
}

function main() {
  const latestPath = path.join(evalRoot, 'out', 'latest-metrics.json');
  const baselinePath = path.join(evalRoot, 'baselines', 'baseline.json');

  if (!fs.existsSync(latestPath)) {
    console.error(
      `\n✖ ${path.relative(repoRoot, latestPath)} not found — run \`npm run eval:prompts\` first.`
    );
    process.exit(1);
  }
  if (!fs.existsSync(baselinePath)) {
    console.error(`\n✖ ${path.relative(repoRoot, baselinePath)} not found.`);
    process.exit(1);
  }

  const latest = readJson(latestPath);
  const baseline = readJson(baselinePath);
  const decision = decideRatchet(latest, baseline);

  printReport(decision);

  if (decision.failed.length > 0) {
    console.error(
      `\n✖ ${decision.failed.length} metric(s) regressed beyond tolerance vs. the committed baseline. ` +
        'See the metric/delta/offending-fixtures report above.'
    );
    process.exit(1);
  }

  if (decision.shouldAdvance) {
    const candidate = {
      model: latest.model,
      git_sha: resolveGitSha(),
      generated_at: new Date().toISOString(),
      fixtures_total: latest.fixtures_total,
      metrics: decision.candidateMetrics,
      notes: baseline.notes,
    };
    const outDir = path.join(evalRoot, 'out');
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(
      path.join(outDir, 'candidate-baseline.json'),
      JSON.stringify(candidate, null, 2) + '\n'
    );
    console.log(
      `\n✓ ${decision.improved.length} metric(s) improved beyond tolerance` +
        (decision.bootstrapped.length > 0
          ? ` and ${decision.bootstrapped.length} bootstrap metric(s) recorded their first floor`
          : '') +
        '.\n' +
        '  Candidate baseline written to eval/prompts/out/candidate-baseline.json — review the diff, then promote it:\n' +
        '    npm run eval:prompts:baseline'
    );
  } else {
    console.log('\n✓ All metrics within tolerance of the committed baseline. No advancement.');
  }
}

// Only run as a CLI entry point (`node eval/prompts/ratchet.mjs` /
// `npm run eval:ratchet`) — importing `decideRatchet` for the unit test
// (tests/unit/eval/ratchet.test.ts) must NOT touch the filesystem or exit.
const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main();
}
