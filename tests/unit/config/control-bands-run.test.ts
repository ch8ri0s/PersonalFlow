// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for scripts/control-bands/evaluate.cjs (pure: periods → scored
 * points, breaches, tiers, Markdown) and scripts/control-bands/run.cjs (the
 * orchestration and CLI, driven through an injected fake GitHub source — no
 * test touches the network or `gh`).
 */
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const fs: typeof import('node:fs') = require('node:fs');
const os: typeof import('node:os') = require('node:os');
const path: typeof import('node:path') = require('node:path');
const {
  evaluateMetric,
  renderMarkdown,
} = require('../../../scripts/control-bands/evaluate.cjs');
const {
  runControlBands,
  parseArgs,
  main,
} = require('../../../scripts/control-bands/run.cjs');
const { validateConfig } = require('../../../scripts/control-bands/config.cjs');

const TIERS = {
  log: { action: 'log', wired: true },
  diagnose: { action: 'diagnose', wired: false, tools: ['Read'] },
  propose: { action: 'propose', wired: false, routes: ['pull_request'] },
};

const METRIC = {
  description: 'test',
  source: 'workflow_daily_pass_rate',
  workflow: 'CI/CD',
  direction: 'low',
  window: 10,
  min_baseline: 3,
  min_sample: 2,
  min_sigma: 0.05,
  scale: 'linear',
  rules: ['we1', 'we2', 'we3', 'we4'],
  tiers: TIERS,
};

function period(day: number, value: number | null, evidence: number[] = []) {
  return {
    period: `2026-10-${String(day).padStart(2, '0')}`,
    value,
    n: value === null ? 0 : 5,
    eligible: value !== null,
    reason: value === null ? 'infrastructure_only' : null,
    evidence,
    classes: {},
  };
}

describe('evaluateMetric', () => {
  it('scores eligible periods only, and maps a 3σ drop to tier 3 (inert)', () => {
    const periods = [
      period(1, 0.9),
      period(2, 1),
      period(3, null),
      period(4, 0.95),
      period(5, 0.9),
      period(6, 0.1, [42, 43]),
    ];
    const result = evaluateMetric({
      name: 'ci_pass_rate',
      metric: METRIC,
      periods,
      since: '2026-10-01',
    });
    const skipped = result.points.find(
      (p: { period: string }) => p.period === '2026-10-03'
    );
    expect(skipped).toMatchObject({ eligible: false, severity: null });
    expect(result.breaches).toHaveLength(1);
    expect(result.breaches[0]).toMatchObject({
      period: '2026-10-06',
      rules: ['we1'],
      tier: 3,
      action: 'propose',
      wired: false,
      evidence: [42, 43],
    });
    expect(result.breaches[0].baseline.n).toBe(4);
  });

  it('reports only periods on or after `since`, though earlier ones feed the baseline', () => {
    const periods = [1, 2, 3, 4, 5].map((d) => period(d, 0.9 + d / 100));
    periods.push(period(6, 0.1));
    const result = evaluateMetric({
      name: 'x',
      metric: METRIC,
      periods,
      since: '2026-10-06',
    });
    expect(result.points.map((p: { period: string }) => p.period)).toEqual([
      '2026-10-06',
    ]);
    expect(result.points[0].baseline.n).toBe(5);
  });

  it('scores a log-scale metric on ln(value) and reports the geometric centre', () => {
    const periods = [1, 2, 3, 4].map((d) => period(d, 10));
    periods.push(period(5, 1000));
    const result = evaluateMetric({
      name: 'pr',
      metric: { ...METRIC, direction: 'high', scale: 'log', min_sigma: 0.5 },
      periods,
      since: '2026-10-01',
    });
    const last = result.points.at(-1);
    expect(last.baseline.center).toBeCloseTo(10, 6);
    expect(last.severity).toBeCloseTo(Math.log(100) / 0.5, 2);
    expect(last.tier).toBe(3);
  });

  it('renders a Markdown summary that names the inert tiers', () => {
    const result = evaluateMetric({
      name: 'ci_pass_rate',
      metric: METRIC,
      periods: [period(1, 0.9), period(2, 1), period(4, 0.95), period(5, 0.1)],
      since: '2026-10-01',
    });
    const md = renderMarkdown({
      generated_at: '2026-10-06T00:00:00Z',
      since: '2026-10-01',
      metrics: [result],
    });
    expect(md).toContain('ci_pass_rate');
    expect(md).toContain('we1');
    expect(md).toContain('not wired');
  });
});

// --- orchestration with a fake source --------------------------------------

function iso(day: number, hour = 10) {
  return `2026-10-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00:00Z`;
}

function ciRun(id: number, day: number, conclusion: string, seconds = 600) {
  const start = iso(day);
  return {
    id,
    event: 'pull_request',
    conclusion,
    created_at: start,
    run_started_at: start,
    updated_at: new Date(Date.parse(start) + seconds * 1000).toISOString(),
  };
}

function fakeSource() {
  const ci = [];
  let id = 1;
  for (let day = 1; day <= 8; day++)
    for (let k = 0; k < 4; k++) ci.push(ciRun(id++, day, 'success'));
  // Day 9: everything fails for real.
  for (let k = 0; k < 4; k++) ci.push(ciRun(id++, 9, 'failure'));
  // Day 10: billing lapse, 3-second zero-step failures.
  for (let k = 0; k < 4; k++) ci.push(ciRun(1000 + k, 10, 'failure', 3));
  const jobCalls: number[] = [];
  return {
    jobCalls,
    async listWorkflowRuns({ workflow }: { workflow: string }) {
      return workflow === 'CI/CD' ? ci : [];
    },
    async listRunJobs(runId: number) {
      jobCalls.push(runId);
      return [
        {
          name: 'Preflight',
          conclusion: 'failure',
          started_at: iso(10),
          completed_at: iso(10),
          steps: [],
        },
      ];
    },
    async listMergedPrs() {
      return [];
    },
  };
}

const CONFIG = validateConfig({
  version: 1,
  history_days: 30,
  infra: {
    zero_step_max_seconds: 10,
    suspect_failure_max_seconds: 120,
    queue_timeout_hours: 20,
  },
  metrics: {
    ci_pass_rate: { ...METRIC, min_sample: 3 },
  },
});

describe('runControlBands', () => {
  it('excludes zero-step runs, flags the real-failure day, and fetches jobs only for suspects', async () => {
    const source = fakeSource();
    const report = await runControlBands({
      config: CONFIG,
      source,
      now: new Date('2026-10-11T00:00:00Z'),
      days: 10,
    });
    const ci = report.metrics[0];
    expect(source.jobCalls.sort()).toEqual([1000, 1001, 1002, 1003]);
    const day10 = ci.points.find(
      (p: { period: string }) => p.period === '2026-10-10'
    );
    expect(day10).toMatchObject({
      eligible: false,
      reason: 'infrastructure_only',
    });
    expect(day10.classes).toEqual({ zero_step_failure: 4 });
    expect(ci.breaches.map((b: { period: string }) => b.period)).toEqual([
      '2026-10-09',
    ]);
    expect(ci.breaches[0].evidence).toHaveLength(4);
    expect(report.infrastructure.zero_step_failure).toBe(4);
  });
});

describe('parseArgs / main', () => {
  it('parses flags and rejects unknown ones', () => {
    expect(parseArgs(['--days', '30', '--json', 'r.json'])).toMatchObject({
      days: 30,
      json: 'r.json',
    });
    expect(() => parseArgs(['--bogus'])).toThrow(/unknown argument/);
    expect(() => parseArgs(['--days', 'x'])).toThrow(/--days/);
  });

  it('exits 0 on a breach and writes the JSON and Markdown outputs', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bands-run-'));
    const cfgFile = path.join(dir, 'bands.yaml');
    fs.writeFileSync(
      cfgFile,
      JSON.stringify({
        version: 1,
        history_days: 30,
        infra: CONFIG.infra,
        metrics: { ci_pass_rate: { ...METRIC, min_sample: 3 } },
      })
    );
    const out: string[] = [];
    const code = await main(
      [
        '--config',
        cfgFile,
        '--days',
        '10',
        '--now',
        '2026-10-11T00:00:00Z',
        '--json',
        path.join(dir, 'r.json'),
        '--markdown',
        path.join(dir, 'r.md'),
      ],
      { source: fakeSource(), stdout: (s: string) => out.push(s) }
    );
    expect(code).toBe(0);
    const json = JSON.parse(fs.readFileSync(path.join(dir, 'r.json'), 'utf8'));
    expect(json.metrics[0].breaches).toHaveLength(1);
    expect(fs.readFileSync(path.join(dir, 'r.md'), 'utf8')).toContain(
      'ci_pass_rate'
    );
  });

  it('exits 2 on a config error without calling the source', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bands-bad-'));
    const cfgFile = path.join(dir, 'bands.yaml');
    fs.writeFileSync(cfgFile, 'version: 1\nmetrics: {}\nsurprise: true\n');
    const errors: string[] = [];
    const code = await main(['--config', cfgFile], {
      source: {
        listWorkflowRuns: () => {
          throw new Error('must not be called');
        },
      },
      stdout: () => {},
      stderr: (s: string) => errors.push(s),
    });
    expect(code).toBe(2);
    expect(errors.join('\n')).toContain('surprise');
  });

  it('exits 1 when the source fails', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bands-fail-'));
    const cfgFile = path.join(dir, 'bands.yaml');
    fs.writeFileSync(
      cfgFile,
      JSON.stringify({
        version: 1,
        history_days: 30,
        infra: CONFIG.infra,
        metrics: { ci_pass_rate: METRIC },
      })
    );
    const code = await main(['--config', cfgFile], {
      source: {
        listWorkflowRuns: async () => {
          throw new Error('gh: HTTP 502');
        },
      },
      stdout: () => {},
      stderr: () => {},
    });
    expect(code).toBe(1);
  });
});
