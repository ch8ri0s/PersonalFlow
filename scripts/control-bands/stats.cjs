// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure statistics for the delivery control bands — no I/O, no clock.
 *
 * A series is scored point by point against a TRAILING baseline: the mean
 * and sample σ of up to `window` eligible points before it (never the point
 * itself, so a spike cannot hide inside its own baseline). Severity is a
 * signed z-score oriented so that positive is always bad: for a metric that
 * breaches low (a pass rate) severity = (mean − value) / σ, for one that
 * breaches high (a cycle time) severity = (value − mean) / σ. σ is floored at
 * `minSigma`, because a flat baseline (seven 100 % days) has σ = 0 and would
 * turn any dip into an infinite z.
 *
 * Rules — the four classic Western Electric rules, evaluated on the bad side
 * only (a pass rate jumping UP is not an incident):
 *   we1  one point beyond 3σ                                  → zone 3
 *   we2  2 of 3 consecutive points beyond 2σ                  → zone 2
 *   we3  4 of 5 consecutive points beyond 1σ                  → zone 1
 *   we4  8 consecutive points on the bad side of the mean     → zone 1
 * we1/we2 catch spikes; we3/we4 catch slow drift that never crosses 2σ.
 * For we2/we3 the current point must itself be beyond the limit, so a rule
 * fires on the point that completes the pattern, not on a recovery point.
 * Not-ready points (null severity: baseline still warming up) are skipped,
 * not counted as good or bad.
 *
 * The response tier of a point is the σ zone of the strongest rule it fired
 * (tierOf), which lines up with the playbook bands: 1σ log, 2σ diagnose,
 * 3σ propose.
 */

const RULES = Object.freeze({
  we1: Object.freeze({
    zone: 3,
    span: 1,
    need: 1,
    limit: 3,
    label: '1 point beyond 3σ',
  }),
  we2: Object.freeze({
    zone: 2,
    span: 3,
    need: 2,
    limit: 2,
    label: '2 of 3 beyond 2σ',
  }),
  we3: Object.freeze({
    zone: 1,
    span: 5,
    need: 4,
    limit: 1,
    label: '4 of 5 beyond 1σ',
  }),
  we4: Object.freeze({
    zone: 1,
    span: 8,
    need: 8,
    limit: 0,
    label: '8 in a row on the bad side',
  }),
});

function mean(values) {
  if (values.length === 0) return Number.NaN;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

/** Sample standard deviation (n − 1); 0 below two points. */
function sampleStdDev(values) {
  if (values.length < 2) return 0;
  const m = mean(values);
  let sq = 0;
  for (const v of values) sq += (v - m) ** 2;
  return Math.sqrt(sq / (values.length - 1));
}

/** Baseline of the up-to-`window` values strictly before `index`. */
function trailingBaseline(values, index, { window }) {
  const slice = values.slice(Math.max(0, index - window), index);
  return {
    n: slice.length,
    mean: slice.length ? mean(slice) : null,
    sigma: sampleStdDev(slice),
  };
}

/**
 * Score every value of an (already filtered, eligible-only) series.
 * @returns {{value:number, ready:boolean, severity:number|null,
 *   baseline:{n:number, mean:number|null, sigma:number, sigma_used:number}}[]}
 */
function scoreSeries(values, { window, minBaseline, minSigma, direction }) {
  return values.map((value, index) => {
    const b = trailingBaseline(values, index, { window });
    const sigmaUsed = Math.max(b.sigma, minSigma);
    const ready = b.n >= minBaseline && sigmaUsed > 0;
    let severity = null;
    if (ready) {
      const z = (value - b.mean) / sigmaUsed;
      severity = direction === 'low' ? -z : z;
    }
    return {
      value,
      ready,
      severity,
      baseline: { ...b, sigma_used: sigmaUsed },
    };
  });
}

function ruleFires(rule, recent) {
  // Fewer than `span` ready points is fine as long as `need` of them breach.
  const tail = recent.slice(-rule.span);
  const current = tail.at(-1);
  if (!(current > rule.limit)) return false;
  return tail.filter((s) => s > rule.limit).length >= rule.need;
}

/**
 * Evaluate the enabled rules over a severity sequence.
 * @param {(number|null)[]} severities  positive = bad; null = not ready
 * @param {string[]} ruleIds            subset of RULES keys
 * @returns {string[][]}                fired rule ids per index
 */
function applyRules(severities, ruleIds) {
  const recent = [];
  return severities.map((s) => {
    // `== null` on purpose: a not-ready point may arrive as null or undefined.
    if (s == null) return [];
    recent.push(s);
    return ruleIds.filter((id) => ruleFires(RULES[id], recent));
  });
}

/** Response tier (0 = none, 1..3) = strongest σ zone among the fired rules. */
function tierOf(firedIds) {
  return firedIds.reduce((max, id) => Math.max(max, RULES[id].zone), 0);
}

module.exports = {
  RULES,
  mean,
  sampleStdDev,
  trailingBaseline,
  scoreSeries,
  applyRules,
  tierOf,
};
