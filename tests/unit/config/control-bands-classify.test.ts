// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit + property tests for scripts/control-bands/classify.cjs — the pure
 * classification of workflow runs (real pass / fail vs the infrastructure
 * classes seen in this repo: zero-step billing-lapse failures, ~24 h
 * self-hosted queue timeouts, concurrency-superseded cancellations) and the
 * period builders that turn classified runs / merged PRs into series.
 *
 * Fixtures mirror the GitHub REST shapes observed on 2026-09-12 (zero-step:
 * every job 2–3 s, `steps: []`) and 2026-10-28 (queue timeout: jobs on
 * `self-hosted,pf-linux` cancelled after 24 h, `steps: []`).
 */
import { createRequire } from 'node:module';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const {
  runDurationSeconds,
  needsJobs,
  classifyRun,
  isInfraClass,
  dailyPassRate,
  perRunOutcome,
  dailyMedian,
  infraWindows,
} = require('../../../scripts/control-bands/classify.cjs');

const INFRA = {
  zero_step_max_seconds: 10,
  suspect_failure_max_seconds: 120,
  queue_timeout_hours: 20,
};

interface Run {
  id: number;
  event: string;
  conclusion: string | null;
  created_at: string;
  run_started_at: string;
  updated_at: string;
}

function run(over: Partial<Run> & { seconds?: number } = {}): Run {
  const start = over.run_started_at ?? '2026-10-01T10:00:00Z';
  const seconds = over.seconds ?? 600;
  return {
    id: 1,
    event: 'pull_request',
    conclusion: 'success',
    created_at: start,
    run_started_at: start,
    updated_at: new Date(Date.parse(start) + seconds * 1000).toISOString(),
    ...over,
  };
}

function job(
  conclusion: string,
  seconds: number,
  steps = 0
): Record<string, unknown> {
  const start = Date.parse('2026-09-12T17:14:25Z');
  return {
    name: 'Preflight',
    conclusion,
    started_at: new Date(start).toISOString(),
    completed_at: new Date(start + seconds * 1000).toISOString(),
    steps: Array.from({ length: steps }, (_, i) => ({ number: i + 1 })),
  };
}

const ZERO_STEP_JOBS = [
  job('failure', 2),
  job('failure', 3),
  job('skipped', 0),
];
const QUEUE_JOBS = [job('cancelled', 86400), job('skipped', 0)];

describe('runDurationSeconds / needsJobs', () => {
  it('measures run_started_at → updated_at', () => {
    expect(runDurationSeconds(run({ seconds: 42 }))).toBe(42);
  });

  it('asks for jobs only for short failures and long cancellations', () => {
    expect(needsJobs(run({ conclusion: 'failure', seconds: 8 }), INFRA)).toBe(
      true
    );
    expect(needsJobs(run({ conclusion: 'failure', seconds: 900 }), INFRA)).toBe(
      false
    );
    expect(
      needsJobs(run({ conclusion: 'cancelled', seconds: 86400 }), INFRA)
    ).toBe(true);
    expect(
      needsJobs(run({ conclusion: 'cancelled', seconds: 60 }), INFRA)
    ).toBe(false);
    expect(needsJobs(run({ conclusion: 'success', seconds: 5 }), INFRA)).toBe(
      false
    );
  });
});

describe('classifyRun', () => {
  it('success is a pass; a failure with executed steps is a real failure', () => {
    expect(classifyRun(run(), null, INFRA)).toBe('pass');
    expect(
      classifyRun(
        run({ conclusion: 'failure', seconds: 30 }),
        [job('failure', 25, 6)],
        INFRA
      )
    ).toBe('fail');
    expect(
      classifyRun(run({ conclusion: 'timed_out', seconds: 9000 }), null, INFRA)
    ).toBe('fail');
  });

  it('a failure whose every executed job ran zero steps in seconds is zero_step_failure', () => {
    expect(
      classifyRun(
        run({ conclusion: 'failure', seconds: 4 }),
        ZERO_STEP_JOBS,
        INFRA
      )
    ).toBe('zero_step_failure');
  });

  it('one job with steps makes it a real failure', () => {
    expect(
      classifyRun(
        run({ conclusion: 'failure', seconds: 40 }),
        [job('failure', 2), job('failure', 30, 5)],
        INFRA
      )
    ).toBe('fail');
  });

  it('a short failure without job data stays a real failure (never guessed as infra)', () => {
    expect(
      classifyRun(run({ conclusion: 'failure', seconds: 3 }), null, INFRA)
    ).toBe('fail');
  });

  it('a long zero-step cancellation is a queue_timeout; others are cancelled (superseded/manual)', () => {
    expect(
      classifyRun(
        run({ conclusion: 'cancelled', seconds: 86400 }),
        QUEUE_JOBS,
        INFRA
      )
    ).toBe('queue_timeout');
    expect(
      classifyRun(run({ conclusion: 'cancelled', seconds: 90 }), null, INFRA)
    ).toBe('cancelled');
    expect(
      classifyRun(
        run({ conclusion: 'cancelled', seconds: 86400 }),
        [job('cancelled', 86000, 9)],
        INFRA
      )
    ).toBe('cancelled');
  });

  it('skipped / neutral / startup_failure are not outcomes', () => {
    expect(classifyRun(run({ conclusion: 'skipped' }), null, INFRA)).toBe(
      'excluded'
    );
    expect(
      classifyRun(run({ conclusion: 'startup_failure' }), null, INFRA)
    ).toBe('startup_failure');
    expect(classifyRun(run({ conclusion: null }), null, INFRA)).toBe(
      'in_progress'
    );
  });

  it('flags the infrastructure classes', () => {
    expect(isInfraClass('zero_step_failure')).toBe(true);
    expect(isInfraClass('queue_timeout')).toBe(true);
    expect(isInfraClass('startup_failure')).toBe(true);
    expect(isInfraClass('fail')).toBe(false);
    expect(isInfraClass('cancelled')).toBe(false);
  });

  it('success is a pass whatever the job data says', () => {
    const jobs = fc.array(
      fc.record({
        conclusion: fc.constantFrom('success', 'failure', 'skipped'),
        seconds: fc.integer({ min: 0, max: 100000 }),
        steps: fc.integer({ min: 0, max: 5 }),
      }),
      { maxLength: 6 }
    );
    fc.assert(
      fc.property(jobs, fc.integer({ min: 0, max: 100000 }), (js, seconds) => {
        const data = js.map((j) => job(j.conclusion, j.seconds, j.steps));
        expect(classifyRun(run({ seconds }), data, INFRA)).toBe('pass');
      })
    );
  });

  it('a failure is never infrastructure when any executed job ran a step', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 20 }), {
          minLength: 1,
          maxLength: 6,
        }),
        fc.integer({ min: 1, max: 5 }),
        (secs, steps) => {
          const data = [
            ...secs.map((s) => job('failure', s)),
            job('failure', 5, steps),
          ];
          expect(
            classifyRun(run({ conclusion: 'failure', seconds: 6 }), data, INFRA)
          ).toBe('fail');
        }
      )
    );
  });
});

function classified(day: string, cls: string, id: number) {
  return { id, created_at: `${day}T12:00:00Z`, cls };
}

describe('dailyPassRate', () => {
  it('computes passes / (passes + fails) per UTC day, ignoring every other class', () => {
    const periods = dailyPassRate(
      [
        classified('2026-10-01', 'pass', 1),
        classified('2026-10-01', 'pass', 2),
        classified('2026-10-01', 'fail', 3),
        classified('2026-10-01', 'cancelled', 4),
        classified('2026-10-01', 'zero_step_failure', 5),
      ],
      { minSample: 3 }
    );
    expect(periods).toHaveLength(1);
    expect(periods[0]).toMatchObject({
      period: '2026-10-01',
      value: 2 / 3,
      n: 3,
      eligible: true,
      reason: null,
      evidence: [3],
    });
    expect(periods[0].classes).toEqual({
      pass: 2,
      fail: 1,
      cancelled: 1,
      zero_step_failure: 1,
    });
  });

  it('marks a day below the minimum sample, and an infra-only day, as not eligible', () => {
    const periods = dailyPassRate(
      [
        classified('2026-10-02', 'pass', 1),
        classified('2026-10-02', 'fail', 2),
        classified('2026-10-03', 'queue_timeout', 3),
      ],
      { minSample: 3 }
    );
    expect(periods.map((p: { reason: string }) => p.reason)).toEqual([
      'insufficient_sample',
      'infrastructure_only',
    ]);
    expect(periods[1].value).toBeNull();
    expect(periods.every((p: { eligible: boolean }) => !p.eligible)).toBe(true);
  });

  it('keeps days sorted and the rate inside [0, 1]', () => {
    const arb = fc.array(
      fc.record({
        day: fc.constantFrom('2026-10-01', '2026-10-02', '2026-09-30'),
        cls: fc.constantFrom('pass', 'fail', 'cancelled', 'zero_step_failure'),
      })
    );
    fc.assert(
      fc.property(arb, (rows) => {
        const periods = dailyPassRate(
          rows.map((r, i) => classified(r.day, r.cls, i)),
          { minSample: 1 }
        );
        const days = periods.map((p: { period: string }) => p.period);
        expect(days).toEqual([...days].sort());
        for (const p of periods)
          if (p.value !== null) {
            expect(p.value).toBeGreaterThanOrEqual(0);
            expect(p.value).toBeLessThanOrEqual(1);
          }
      })
    );
  });
});

describe('perRunOutcome', () => {
  it('maps each run to 1 / 0 and leaves infrastructure runs ineligible', () => {
    const periods = perRunOutcome([
      classified('2026-10-02', 'fail', 7),
      classified('2026-10-01', 'pass', 6),
      classified('2026-10-03', 'queue_timeout', 8),
    ]);
    expect(
      periods.map((p: { period: string; value: number | null }) => [
        p.period,
        p.value,
      ])
    ).toEqual([
      ['2026-10-01 #6', 1],
      ['2026-10-02 #7', 0],
      ['2026-10-03 #8', null],
    ]);
    expect(periods[2]).toMatchObject({
      eligible: false,
      reason: 'queue_timeout',
    });
    expect(periods[1].evidence).toEqual([7]);
  });
});

describe('dailyMedian', () => {
  it('takes the median per merge day and lists the items behind it', () => {
    const periods = dailyMedian(
      [
        { id: 10, at: '2026-10-01T09:00:00Z', value: 1 },
        { id: 11, at: '2026-10-01T10:00:00Z', value: 9 },
        { id: 12, at: '2026-10-01T11:00:00Z', value: 4 },
        { id: 13, at: '2026-10-02T11:00:00Z', value: 50 },
      ],
      { minSample: 2 }
    );
    expect(periods[0]).toMatchObject({
      period: '2026-10-01',
      value: 4,
      n: 3,
      eligible: true,
      evidence: [10, 11, 12],
    });
    expect(periods[1]).toMatchObject({
      eligible: false,
      reason: 'insufficient_sample',
    });
  });
});

describe('infraWindows', () => {
  it('merges infrastructure days into windows, split only by a day with a real outcome', () => {
    const rows = [
      classified('2026-09-09', 'zero_step_failure', 1),
      classified('2026-09-10', 'zero_step_failure', 2),
      // 2026-09-11: no runs at all — does not split the window
      classified('2026-09-12', 'zero_step_failure', 3),
      classified('2026-09-13', 'pass', 4),
      classified('2026-09-14', 'queue_timeout', 5),
      classified('2026-09-14', 'cancelled', 6),
    ];
    expect(infraWindows(rows)).toEqual([
      {
        from: '2026-09-09',
        to: '2026-09-12',
        runs: 3,
        classes: { zero_step_failure: 3 },
      },
      {
        from: '2026-09-14',
        to: '2026-09-14',
        runs: 1,
        classes: { queue_timeout: 1 },
      },
    ]);
  });

  it('every infrastructure run lands in exactly one window', () => {
    const arb = fc.array(
      fc.record({
        day: fc.integer({ min: 1, max: 28 }),
        cls: fc.constantFrom(
          'pass',
          'fail',
          'zero_step_failure',
          'queue_timeout'
        ),
      })
    );
    fc.assert(
      fc.property(arb, (rs) => {
        const rows = rs.map((r, i) =>
          classified(`2026-10-${String(r.day).padStart(2, '0')}`, r.cls, i)
        );
        const infra = rows.filter((r) => isInfraClass(r.cls)).length;
        const total = infraWindows(rows).reduce(
          (n: number, w: { runs: number }) => n + w.runs,
          0
        );
        expect(total).toBe(infra);
      })
    );
  });
});
