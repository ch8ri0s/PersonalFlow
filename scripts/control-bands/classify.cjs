// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure classification of GitHub workflow runs and the period builders that
 * turn classified runs / merged PRs into series. No I/O.
 *
 * Run classes:
 *   pass               conclusion success
 *   fail               failure / timed_out with at least one step executed
 *                      (or no job data — never guess infrastructure)
 *   zero_step_failure  INFRA. failure where every executed (non-skipped) job
 *                      ran zero steps and finished within
 *                      `zero_step_max_seconds`: the Actions billing lapses of
 *                      Sep and Oct 2026 failed every job in ~2 s this way
 *   queue_timeout      INFRA. cancelled after >= `queue_timeout_hours` with
 *                      every executed job at zero steps: the job waited for a
 *                      self-hosted runner that never came (Oct 19 – Nov 10)
 *   startup_failure    INFRA. the workflow never produced jobs
 *   cancelled          benign: superseded by a newer push (concurrency
 *                      group) or cancelled by hand — excluded, not infra
 *   excluded           skipped / neutral / action_required / stale
 *   in_progress        no conclusion yet
 *
 * Only `pass` and `fail` are outcomes; everything else is left out of the
 * metric and the baseline, and reported in the per-period class counts.
 */

const INFRA_CLASSES = new Set([
  'zero_step_failure',
  'queue_timeout',
  'startup_failure',
]);
const FAILURE_CONCLUSIONS = new Set(['failure', 'timed_out']);

function seconds(from, to) {
  return (Date.parse(to) - Date.parse(from)) / 1000;
}

function runDurationSeconds(run) {
  return seconds(run.run_started_at || run.created_at, run.updated_at);
}

/**
 * Whether the run's job list is needed to classify it. Only short failures
 * (zero-step candidates) and long cancellations (queue-timeout candidates)
 * are looked up, so a 60-day pass costs a few hundred job calls, not one per
 * run.
 */
function needsJobs(run, infra) {
  const duration = runDurationSeconds(run);
  if (FAILURE_CONCLUSIONS.has(run.conclusion)) {
    return duration <= infra.suspect_failure_max_seconds;
  }
  if (run.conclusion === 'cancelled') {
    return duration >= infra.queue_timeout_hours * 3600;
  }
  return false;
}

function executedJobs(jobs) {
  return (jobs || []).filter((j) => j.conclusion !== 'skipped');
}

function allZeroStep(jobs) {
  return jobs.length > 0 && jobs.every((j) => (j.steps || []).length === 0);
}

function isZeroStepFailure(jobs, infra) {
  const ran = executedJobs(jobs);
  if (!allZeroStep(ran)) return false;
  return ran.every(
    (j) =>
      !j.started_at ||
      !j.completed_at ||
      seconds(j.started_at, j.completed_at) <= infra.zero_step_max_seconds
  );
}

function classifyCancelled(run, jobs, infra) {
  const long = runDurationSeconds(run) >= infra.queue_timeout_hours * 3600;
  if (long && jobs && allZeroStep(executedJobs(jobs))) return 'queue_timeout';
  return 'cancelled';
}

/**
 * @param {object} run       REST workflow run (snake_case fields)
 * @param {object[]|null} jobs  its jobs, or null when not fetched
 * @param {object} infra     thresholds from bands.yaml `infra`
 */
function classifyRun(run, jobs, infra) {
  const c = run.conclusion;
  if (c === null || c === undefined) return 'in_progress';
  if (c === 'success') return 'pass';
  if (c === 'startup_failure') return 'startup_failure';
  if (c === 'cancelled') return classifyCancelled(run, jobs, infra);
  if (FAILURE_CONCLUSIONS.has(c)) {
    return jobs && isZeroStepFailure(jobs, infra)
      ? 'zero_step_failure'
      : 'fail';
  }
  return 'excluded';
}

function isInfraClass(cls) {
  return INFRA_CLASSES.has(cls);
}

const utcDay = (iso) => iso.slice(0, 10);

function groupBy(items, keyOf) {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

function countClasses(rows) {
  const classes = {};
  for (const r of rows) classes[r.cls] = (classes[r.cls] || 0) + 1;
  return classes;
}

function sampleReason(n, minSample) {
  if (n === 0) return 'infrastructure_only';
  return n < minSample ? 'insufficient_sample' : null;
}

/**
 * Daily pass rate = pass / (pass + fail) per UTC day of `created_at`.
 * A day with fewer than `minSample` outcomes is reported but not eligible
 * (neither scored nor used in any baseline): a rate over one or two runs is
 * noise. A day with runs but no outcome at all (all infra / cancelled) is
 * `infrastructure_only`. Days without runs produce no period.
 * Evidence = the failing run ids.
 */
function dailyPassRate(rows, { minSample }) {
  return groupBy(rows, (r) => utcDay(r.created_at)).map(([day, dayRows]) => {
    const passes = dayRows.filter((r) => r.cls === 'pass').length;
    const fails = dayRows.filter((r) => r.cls === 'fail');
    const n = passes + fails.length;
    const reason = sampleReason(n, minSample);
    return {
      period: day,
      value: n ? passes / n : null,
      n,
      eligible: reason === null,
      reason,
      evidence: fails.map((r) => r.id),
      classes: countClasses(dayRows),
    };
  });
}

/** One period per run: 1 = pass, 0 = fail, otherwise not eligible. */
function perRunOutcome(rows) {
  return [...rows]
    .sort((a, b) => (a.created_at < b.created_at ? -1 : 1))
    .map((r) => {
      const outcome = r.cls === 'pass' || r.cls === 'fail';
      return {
        period: `${utcDay(r.created_at)} #${r.id}`,
        value: outcome ? Number(r.cls === 'pass') : null,
        n: outcome ? 1 : 0,
        eligible: outcome,
        reason: outcome ? null : r.cls,
        evidence: [r.id],
        classes: { [r.cls]: 1 },
      };
    });
}

function median(sorted) {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Median of item values per UTC day of `at`; evidence = item ids. */
function dailyMedian(items, { minSample }) {
  return groupBy(items, (i) => utcDay(i.at)).map(([day, dayItems]) => {
    const n = dayItems.length;
    const reason = n < minSample ? 'insufficient_sample' : null;
    return {
      period: day,
      value: median(dayItems.map((i) => i.value).sort((a, b) => a - b)),
      n,
      eligible: reason === null,
      reason,
      evidence: dayItems.map((i) => i.id),
      classes: {},
    };
  });
}

/**
 * Contiguous infrastructure outages: UTC days with infra-class runs, merged
 * into one window until a day with a real outcome (pass / fail) closes it.
 * Days with no runs at all do not split a window. Lets a reader check the
 * classification against known outage dates at a glance.
 */
function infraWindows(rows) {
  const windows = [];
  let open = null;
  for (const [day, dayRows] of groupBy(rows, (r) => utcDay(r.created_at))) {
    const infra = dayRows.filter((r) => isInfraClass(r.cls));
    if (infra.length) {
      if (!open) {
        open = { from: day, to: day, runs: 0, classes: {} };
        windows.push(open);
      }
      open.to = day;
      open.runs += infra.length;
      for (const [cls, n] of Object.entries(countClasses(infra))) {
        open.classes[cls] = (open.classes[cls] || 0) + n;
      }
    }
    if (dayRows.some((r) => r.cls === 'pass' || r.cls === 'fail')) open = null;
  }
  return windows;
}

module.exports = {
  infraWindows,
  INFRA_CLASSES,
  runDurationSeconds,
  needsJobs,
  classifyRun,
  isInfraClass,
  dailyPassRate,
  perRunOutcome,
  dailyMedian,
};
