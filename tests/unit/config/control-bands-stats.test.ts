// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit + property tests for scripts/control-bands/stats.cjs — the pure
 * statistics behind the delivery control bands: rolling mean / σ over a
 * trailing window, direction-aware severity, the four classic Western
 * Electric rules and the σ-zone → response-tier mapping.
 *
 * CommonJS require — the scripts are CJS (same pattern as
 * epic-close-check.test.ts).
 */
import { createRequire } from 'node:module';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const {
  mean,
  sampleStdDev,
  trailingBaseline,
  scoreSeries,
  applyRules,
  tierOf,
  RULES,
} = require('../../../scripts/control-bands/stats.cjs');

const ALL_RULES = ['we1', 'we2', 'we3', 'we4'];
const finite = fc.double({ min: -1e6, max: 1e6, noNaN: true });
const severity = fc.oneof(
  fc.constant(null),
  fc.double({ min: -6, max: 6, noNaN: true })
);

describe('mean / sampleStdDev', () => {
  it('computes the textbook values', () => {
    expect(mean([2, 4, 4, 4, 5, 5, 7, 9])).toBe(5);
    expect(sampleStdDev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.138, 3);
    expect(sampleStdDev([3])).toBe(0);
    expect(Number.isNaN(mean([]))).toBe(true);
  });

  it('keeps the mean inside [min, max] and σ non-negative', () => {
    fc.assert(
      fc.property(fc.array(finite, { minLength: 1, maxLength: 50 }), (xs) => {
        const m = mean(xs);
        expect(m).toBeGreaterThanOrEqual(Math.min(...xs) - 1e-6);
        expect(m).toBeLessThanOrEqual(Math.max(...xs) + 1e-6);
        expect(sampleStdDev(xs)).toBeGreaterThanOrEqual(0);
      })
    );
  });

  it('σ is shift-invariant and zero for a constant series', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: -1000, max: 1000, noNaN: true }), {
          minLength: 2,
          maxLength: 30,
        }),
        fc.double({ min: -1000, max: 1000, noNaN: true }),
        (xs, shift) => {
          const shifted = xs.map((x) => x + shift);
          expect(sampleStdDev(shifted)).toBeCloseTo(sampleStdDev(xs), 6);
          expect(sampleStdDev(xs.map(() => shift))).toBeCloseTo(0, 9);
        }
      )
    );
  });
});

describe('trailingBaseline', () => {
  it('uses only the `window` points before the index, never the point itself', () => {
    const values = [1, 2, 3, 4, 100];
    expect(trailingBaseline(values, 4, { window: 3 })).toEqual({
      n: 3,
      mean: 3,
      sigma: 1,
    });
    expect(trailingBaseline(values, 0, { window: 3 }).n).toBe(0);
  });
});

describe('scoreSeries', () => {
  const opts = { window: 4, minBaseline: 3, minSigma: 0.1, direction: 'low' };

  it('is not ready until minBaseline prior points exist', () => {
    const scored = scoreSeries([1, 1, 1, 0.5], opts);
    expect(scored.map((p: { ready: boolean }) => p.ready)).toEqual([
      false,
      false,
      false,
      true,
    ]);
    expect(scored[0].severity).toBeNull();
  });

  it('floors σ at minSigma so a flat baseline does not make every dip infinite', () => {
    const [, , , last] = scoreSeries([1, 1, 1, 0.8], opts);
    expect(last.baseline.sigma).toBe(0);
    expect(last.baseline.sigma_used).toBe(0.1);
    expect(last.severity).toBeCloseTo(2, 9);
  });

  it('counts a drop as bad for direction low and a rise as bad for direction high', () => {
    const low = scoreSeries([5, 6, 4, 5, 2], { ...opts, minSigma: 0 });
    const high = scoreSeries([5, 6, 4, 5, 2], {
      ...opts,
      minSigma: 0,
      direction: 'high',
    });
    expect(low[4].severity).toBeGreaterThan(0);
    expect(high[4].severity).toBeCloseTo(-low[4].severity, 9);
  });

  it('negating the series and the direction gives the same severities', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: -100, max: 100, noNaN: true }), {
          maxLength: 25,
        }),
        (xs) => {
          const a = scoreSeries(xs, opts);
          const b = scoreSeries(
            xs.map((x) => -x),
            { ...opts, direction: 'high' }
          );
          a.forEach((p: { severity: number | null }, i: number) => {
            if (p.severity === null) expect(b[i].severity).toBeNull();
            else expect(b[i].severity).toBeCloseTo(p.severity, 6);
          });
        }
      )
    );
  });

  it('baseline n never exceeds the window', () => {
    fc.assert(
      fc.property(
        fc.array(finite, { maxLength: 40 }),
        fc.integer({ min: 1, max: 10 }),
        (xs, window) => {
          for (const p of scoreSeries(xs, { ...opts, window, minBaseline: 1 }))
            expect(p.baseline.n).toBeLessThanOrEqual(window);
        }
      )
    );
  });
});

describe('applyRules — Western Electric rules 1–4, bad side only', () => {
  it('we1: one point beyond 3σ', () => {
    expect(applyRules([0, 3.1], ['we1'])[1]).toEqual(['we1']);
    expect(applyRules([0, 2.9], ['we1'])[1]).toEqual([]);
  });

  it('we2: two of three consecutive beyond 2σ, the current one included', () => {
    expect(applyRules([2.5, 0, 2.1], ['we2'])[2]).toEqual(['we2']);
    expect(applyRules([2.5, 2.1, 0], ['we2'])[2]).toEqual([]);
    expect(applyRules([2.5, 0, 0, 2.1], ['we2'])[3]).toEqual([]);
  });

  it('we3: four of five consecutive beyond 1σ, the current one included', () => {
    expect(applyRules([1.5, 1.2, 0, 1.1, 1.3], ['we3'])[4]).toEqual(['we3']);
    expect(applyRules([1.5, 1.2, 0, 0, 1.3], ['we3'])[4]).toEqual([]);
  });

  it('we4: eight consecutive points on the bad side of the mean (slow drift)', () => {
    const drift = [0.1, 0.2, 0.1, 0.3, 0.2, 0.1, 0.4, 0.2];
    expect(applyRules(drift, ['we4'])[7]).toEqual(['we4']);
    expect(applyRules(drift.slice(0, 7), ['we4'])[6]).toEqual([]);
    expect(applyRules([...drift.slice(0, 7), -0.1], ['we4'])[7]).toEqual([]);
  });

  it('skips not-ready points (null) instead of breaking or counting them', () => {
    const fired = applyRules([2.5, null, 2.2], ['we2']);
    expect(fired[1]).toEqual([]);
    expect(fired[2]).toEqual(['we2']);
  });

  it('only evaluates the enabled rules', () => {
    expect(applyRules([0, 4], ['we4'])[1]).toEqual([]);
  });

  it('never fires when every point is on the good side', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: -6, max: 0, noNaN: true }), {
          maxLength: 30,
        }),
        (sev) => {
          for (const f of applyRules(sev, ALL_RULES)) expect(f).toEqual([]);
        }
      )
    );
  });

  it('is monotone: making one point worse never silences a rule', () => {
    fc.assert(
      fc.property(
        fc.array(severity, { minLength: 1, maxLength: 20 }),
        fc.nat(),
        fc.double({ min: 0, max: 5, noNaN: true }),
        (sev, pick, bump) => {
          const i = pick % sev.length;
          if (sev[i] === null) return;
          const worse = [...sev];
          worse[i] = (sev[i] as number) + bump;
          const before = applyRules(sev, ALL_RULES);
          const after = applyRules(worse, ALL_RULES);
          before.forEach((ids: string[], k: number) => {
            for (const id of ids) expect(after[k]).toContain(id);
          });
        }
      )
    );
  });

  it('we1 fires exactly when the point is beyond 3σ', () => {
    fc.assert(
      fc.property(fc.array(severity, { maxLength: 20 }), (sev) => {
        applyRules(sev, ['we1']).forEach((ids: string[], i: number) => {
          const s = sev[i];
          expect(ids.includes('we1')).toBe(s !== null && s > 3);
        });
      })
    );
  });
});

describe('tierOf', () => {
  it('maps the strongest fired rule to its σ zone', () => {
    expect(tierOf([])).toBe(0);
    expect(tierOf(['we4'])).toBe(1);
    expect(tierOf(['we3', 'we2'])).toBe(2);
    expect(tierOf(['we4', 'we1'])).toBe(3);
  });

  it('is always the max zone of the fired rules', () => {
    fc.assert(
      fc.property(fc.subarray(ALL_RULES), (ids) => {
        const expected = Math.max(0, ...ids.map((id) => RULES[id].zone));
        expect(tierOf(ids)).toBe(expected);
      })
    );
  });
});
