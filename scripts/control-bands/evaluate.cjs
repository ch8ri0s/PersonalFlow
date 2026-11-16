// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure evaluation: periods → scored points, breaches and response tiers, plus
 * the Markdown rendering of a report. No I/O.
 *
 * Only eligible periods are scored and form baselines; ineligible ones
 * (below the minimum sample, infrastructure-only) are carried through to the
 * report with their reason so a gap is visible rather than silent. A metric
 * with `scale: log` is scored on ln(max(value, LOG_FLOOR)) — cycle times are
 * heavy-tailed (p50 ≈ 7 h, p90 ≈ 90 h here), and a linear σ over them makes
 * every slow PR a 3σ event; `baseline.center` reports exp(mean), the
 * geometric centre, in the metric's own unit.
 */
const { scoreSeries, applyRules, tierOf, RULES } = require('./stats.cjs');

const LOG_FLOOR = 0.01;
const TIER_NAMES = { 1: 'log', 2: 'diagnose', 3: 'propose' };

const toScale = (scale, v) =>
  scale === 'log' ? Math.log(Math.max(v, LOG_FLOOR)) : v;

function tierInfo(metric, tier) {
  if (tier === 0) return { action: null, wired: null };
  const t = metric.tiers[TIER_NAMES[tier]];
  return { action: t.action, wired: t.wired };
}

function round(v, digits = 4) {
  return v === null || v === undefined ? v : Number(v.toFixed(digits));
}

function scoredPoint(metric, period, score) {
  const baseline = {
    n: score.baseline.n,
    mean: round(score.baseline.mean),
    sigma: round(score.baseline.sigma),
    sigma_used: round(score.baseline.sigma_used),
  };
  if (metric.scale === 'log' && score.baseline.mean !== null) {
    baseline.center = round(Math.exp(score.baseline.mean));
  }
  return {
    ...period,
    value: round(period.value),
    baseline,
    severity: round(score.severity, 3),
  };
}

/**
 * @param {{name:string, metric:object, periods:object[], since:string}} opts
 *   periods sorted oldest first; `since` (YYYY-MM-DD) bounds what is
 *   reported, while earlier periods still feed the baselines.
 */
function evaluateMetric({ name, metric, periods, since }) {
  const eligible = periods.filter((p) => p.eligible);
  const scores = scoreSeries(
    eligible.map((p) => toScale(metric.scale, p.value)),
    {
      window: metric.window,
      minBaseline: metric.min_baseline,
      minSigma: metric.min_sigma,
      direction: metric.direction,
    }
  );
  const fired = applyRules(
    scores.map((s) => s.severity),
    metric.rules
  );
  const byPeriod = new Map();
  eligible.forEach((p, i) => {
    const tier = tierOf(fired[i]);
    byPeriod.set(p, {
      ...scoredPoint(metric, p, scores[i]),
      ready: scores[i].ready,
      rules: fired[i],
      tier,
      ...tierInfo(metric, tier),
    });
  });
  const points = periods
    .filter((p) => p.period.slice(0, 10) >= since)
    .map(
      (p) =>
        byPeriod.get(p) || {
          ...p,
          value: round(p.value),
          baseline: null,
          severity: null,
          ready: false,
          rules: [],
          tier: 0,
          action: null,
          wired: null,
        }
    );
  return {
    metric: name,
    description: metric.description,
    direction: metric.direction,
    scale: metric.scale,
    window: metric.window,
    rules: metric.rules,
    points,
    breaches: points.filter((p) => p.tier > 0),
  };
}

// --- Markdown ----------------------------------------------------------------

function fmt(v) {
  return v === null || v === undefined ? '—' : String(round(v, 3));
}

function baselineText(p, scale) {
  if (!p.baseline || p.baseline.mean === null) return '—';
  const centre = scale === 'log' ? ` (centre ${fmt(p.baseline.center)})` : '';
  return `${fmt(p.baseline.mean)} ± ${fmt(p.baseline.sigma_used)}${centre}, n=${p.baseline.n}`;
}

function tierText(p) {
  if (p.tier === 0) return '—';
  return `${p.tier} ${p.action}${p.wired ? '' : ' (not wired)'}`;
}

function metricSection(m) {
  const scored = m.points.filter((p) => p.eligible);
  const skipped = m.points.length - scored.length;
  const latest = scored.at(-1);
  const lines = [
    `### \`${m.metric}\``,
    '',
    `${m.description} — bad direction: **${m.direction}**, scale: ${m.scale}, window: ${m.window}, rules: ${m.rules.join(', ')}.`,
    '',
    `Periods in range: ${m.points.length} (${scored.length} scored, ${skipped} skipped). ` +
      `Latest scored: ${latest ? `${latest.period} = ${fmt(latest.value)}, baseline ${baselineText(latest, m.scale)}` : 'none'}.`,
    '',
  ];
  if (m.breaches.length === 0) return [...lines, 'No rule fired.', ''];
  lines.push(
    '| Period | Value | Baseline (mean ± σ) | Severity | Rules | Tier | Evidence |',
    '| --- | --- | --- | --- | --- | --- | --- |'
  );
  for (const b of m.breaches) {
    const rules = b.rules.map((id) => `${id} (${RULES[id].label})`).join('; ');
    const evidence =
      b.evidence.slice(0, 8).join(', ') + (b.evidence.length > 8 ? ', …' : '');
    lines.push(
      `| ${b.period} | ${fmt(b.value)} | ${baselineText(b, m.scale)} | ${fmt(b.severity)}σ | ${rules} | ${tierText(b)} | ${evidence} |`
    );
  }
  return [...lines, ''];
}

function infraSection(infra) {
  const entries = Object.entries(infra || {});
  if (entries.length === 0) return [];
  return [
    '### Excluded runs (not signal)',
    '',
    ...entries.map(([cls, n]) => `- \`${cls}\`: ${n}`),
    '',
  ];
}

/** Human-readable summary of a report (for $GITHUB_STEP_SUMMARY). */
function renderMarkdown(report) {
  const total = report.metrics.reduce((n, m) => n + m.breaches.length, 0);
  return [
    '## Delivery control bands',
    '',
    `Generated ${report.generated_at}, reporting periods since ${report.since}. ` +
      `${total} breach(es). Tier 1 (log) is the only wired tier; tiers 2 (diagnose) and 3 (propose) are declared in bands.yaml but not wired — this run takes no action.`,
    '',
    ...report.metrics.flatMap(metricSection),
    ...infraSection(report.infrastructure),
  ].join('\n');
}

module.exports = { evaluateMetric, renderMarkdown, LOG_FLOOR };
