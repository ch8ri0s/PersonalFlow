// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for scripts/control-bands/config.cjs — bands.yaml validation.
 * Unknown keys fail loudly at every level, and tiers 2 / 3 cannot be wired
 * on (they are declared, not implemented). The committed bands.yaml must
 * itself validate.
 */
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const path: typeof import('node:path') = require('node:path');
const {
  validateConfig,
  loadConfig,
  ConfigError,
} = require('../../../scripts/control-bands/config.cjs');

const BANDS = path.join(
  process.cwd(),
  'scripts',
  'control-bands',
  'bands.yaml'
);

function tiers() {
  return {
    log: { action: 'log', wired: true },
    diagnose: { action: 'diagnose', wired: false, tools: ['Read', 'Grep'] },
    propose: { action: 'propose', wired: false, routes: ['pull_request'] },
  };
}

function base(): Record<string, any> {
  return {
    version: 1,
    history_days: 60,
    infra: {
      zero_step_max_seconds: 10,
      suspect_failure_max_seconds: 120,
      queue_timeout_hours: 20,
    },
    metrics: {
      ci_pass_rate: {
        description: 'CI pass rate',
        source: 'workflow_daily_pass_rate',
        workflow: 'CI/CD',
        direction: 'low',
        window: 20,
        min_baseline: 5,
        min_sample: 3,
        min_sigma: 0.05,
        scale: 'linear',
        rules: ['we1', 'we2', 'we3', 'we4'],
        tiers: tiers(),
      },
    },
  };
}

function problemsOf(cfg: unknown): string[] {
  try {
    validateConfig(cfg);
  } catch (error) {
    expect(error).toBeInstanceOf(ConfigError);
    return (error as { problems: string[] }).problems;
  }
  return [];
}

describe('validateConfig', () => {
  it('accepts a complete config and returns it normalized', () => {
    const cfg = validateConfig(base());
    expect(cfg.metrics.ci_pass_rate.window).toBe(20);
  });

  it('rejects an unknown key at the top, metric, tier and infra level', () => {
    const cfg = base();
    cfg.extra = 1;
    cfg.metrics.ci_pass_rate.windw = 3;
    cfg.metrics.ci_pass_rate.tiers.log.colour = 'red';
    cfg.infra.foo = 2;
    const problems = problemsOf(cfg);
    expect(problems).toEqual(
      expect.arrayContaining([
        expect.stringContaining('unknown key "extra"'),
        expect.stringContaining('metrics.ci_pass_rate: unknown key "windw"'),
        expect.stringContaining(
          'metrics.ci_pass_rate.tiers.log: unknown key "colour"'
        ),
        expect.stringContaining('infra: unknown key "foo"'),
      ])
    );
  });

  it('ignores top-level x-* anchor holders, but nowhere else', () => {
    const cfg = base();
    cfg['x-tiers'] = tiers();
    expect(problemsOf(cfg)).toEqual([]);
    cfg.metrics.ci_pass_rate['x-note'] = 1;
    expect(problemsOf(cfg)).toEqual([
      'metrics.ci_pass_rate: unknown key "x-note"',
    ]);
  });

  it('rejects bad enums, missing fields, unknown rules and non-positive numbers', () => {
    const cfg = base();
    cfg.metrics.ci_pass_rate.direction = 'sideways';
    cfg.metrics.ci_pass_rate.rules = ['we1', 'we9'];
    cfg.metrics.ci_pass_rate.window = 0;
    delete cfg.metrics.ci_pass_rate.min_sample;
    const problems = problemsOf(cfg).join('\n');
    expect(problems).toContain('direction');
    expect(problems).toContain('we9');
    expect(problems).toContain('window');
    expect(problems).toContain('min_sample');
  });

  it('refuses min_baseline above window', () => {
    const cfg = base();
    cfg.metrics.ci_pass_rate.min_baseline = 30;
    expect(problemsOf(cfg).join('\n')).toContain('min_baseline');
  });

  it('refuses to wire tier 2 or 3 — they are declared but not implemented', () => {
    const cfg = base();
    cfg.metrics.ci_pass_rate.tiers.diagnose.wired = true;
    cfg.metrics.ci_pass_rate.tiers.propose.wired = true;
    const problems = problemsOf(cfg).join('\n');
    expect(problems).toContain('tiers.diagnose.wired');
    expect(problems).toContain('tiers.propose.wired');
  });

  it('requires the workflow name for a workflow source and the base for PRs', () => {
    const cfg = base();
    delete cfg.metrics.ci_pass_rate.workflow;
    cfg.metrics.pr = {
      ...base().metrics.ci_pass_rate,
      source: 'merged_pr_cycle_hours',
    };
    delete cfg.metrics.pr.workflow;
    const problems = problemsOf(cfg).join('\n');
    expect(problems).toContain('metrics.ci_pass_rate.workflow');
    expect(problems).toContain('metrics.pr.base');
  });

  it('rejects a non-object document', () => {
    expect(problemsOf(null)[0]).toContain('mapping');
  });
});

describe('loadConfig', () => {
  it('the committed bands.yaml validates and declares the three metrics', () => {
    const cfg = loadConfig(BANDS);
    expect(Object.keys(cfg.metrics).sort()).toEqual([
      'ci_pass_rate',
      'nightly_pass',
      'pr_cycle_hours',
    ]);
    for (const m of Object.values(cfg.metrics) as Array<{
      tiers: Record<string, { wired: boolean }>;
    }>) {
      expect(m.tiers.log.wired).toBe(true);
      expect(m.tiers.diagnose.wired).toBe(false);
      expect(m.tiers.propose.wired).toBe(false);
    }
  });

  it('wraps a YAML syntax error as a ConfigError', () => {
    const fs: typeof import('node:fs') = require('node:fs');
    const os: typeof import('node:os') = require('node:os');
    const file = path.join(
      fs.mkdtempSync(path.join(os.tmpdir(), 'bands-')),
      'b.yaml'
    );
    fs.writeFileSync(file, 'metrics: [unclosed');
    expect(() => loadConfig(file)).toThrow(ConfigError);
  });
});
