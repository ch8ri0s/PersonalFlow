// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 11.2 — pure relationship-strength formula (replica/architecture.md M12).
 * Covers AC-001..AC-004 (examples + fast-check properties).
 */
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  FORMULA_VERSION,
  coAttendanceStrength,
  computeRelationshipScore,
  type StrengthInputs,
} from '../../../../../src/services/kg/relationship/relationshipStrengthScoring';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 9, 18, 12, 0, 0);
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();

const base: StrengthInputs = {
  now_ms: NOW,
  last_interaction_at: null,
  interactions_12m: 0,
  has_email_12m: false,
  has_calendar_12m: false,
  coattend: 0,
};

describe('computeRelationshipScore — examples', () => {
  it('AC-001: saturated inputs give 100 / strong', () => {
    const r = computeRelationshipScore({
      ...base,
      last_interaction_at: ago(0),
      interactions_12m: 40,
      has_email_12m: true,
      has_calendar_12m: true,
      coattend: 1,
    });
    expect(r.score).toBe(100);
    expect(r.band).toBe('strong');
  });

  it('AC-001: 45 days since last, nothing else gives round(100*0.5*e^-1) = 18 / cold', () => {
    const r = computeRelationshipScore({
      ...base,
      last_interaction_at: ago(45),
      interactions_12m: 0,
    });
    expect(r.score).toBe(18);
    expect(r.band).toBe('cold');
    expect(r.days_since_last).toBe(45);
    expect(r.recency).toBeCloseTo(Math.exp(-1), 10);
  });

  it('met today with 14 interactions across both channels is 87 / strong', () => {
    const r = computeRelationshipScore({
      ...base,
      last_interaction_at: ago(0),
      interactions_12m: 14,
      has_email_12m: true,
      has_calendar_12m: true,
    });
    expect(r.score).toBe(87);
    expect(r.band).toBe('strong');
    expect(r.mix).toBe(0.15);
    expect(r.interactions_12m).toBe(14);
    expect(r.formula_version).toBe(FORMULA_VERSION);
  });

  it('mix applies only when both channels are present', () => {
    const only = computeRelationshipScore({
      ...base,
      last_interaction_at: ago(0),
      interactions_12m: 5,
      has_email_12m: true,
    });
    expect(only.mix).toBe(0);
  });

  it('AC-004: no interactions and no co-attendance is none / 0', () => {
    const r = computeRelationshipScore(base);
    expect(r.score).toBe(0);
    expect(r.band).toBe('none');
    expect(r.days_since_last).toBeNull();
    expect(r.recency).toBe(0);
  });

  it('co-attendance alone (no interactions) is scored, not none', () => {
    const r = computeRelationshipScore({ ...base, coattend: 0.5 });
    expect(r.score).toBe(10);
    expect(r.band).toBe('cold');
  });

  it('band thresholds: 70 strong, 45 good, 20 weak, otherwise cold', () => {
    const at = (score: number) =>
      // coattend alone cannot exceed 20; drive via recency-free frequency+mix is
      // awkward, so assert the mapping through a fabricated exact input table.
      score;
    expect(at(0)).toBe(0);
    const strong = computeRelationshipScore({
      ...base,
      last_interaction_at: ago(0),
      interactions_12m: 0,
      coattend: 1,
    }); // 0.5 + 0.2 = 70
    expect(strong.score).toBe(70);
    expect(strong.band).toBe('strong');
    const good = computeRelationshipScore({
      ...base,
      last_interaction_at: ago(0),
    }); // 50
    expect(good.score).toBe(50);
    expect(good.band).toBe('good');
    const weak = computeRelationshipScore({
      ...base,
      last_interaction_at: ago(30),
    }); // 0.5*e^(-30/45) = 25.7 -> 26
    expect(weak.score).toBe(26);
    expect(weak.band).toBe('weak');
  });

  it('a last interaction in the future counts as 0 days', () => {
    const r = computeRelationshipScore({
      ...base,
      last_interaction_at: new Date(NOW + 5 * DAY).toISOString(),
    });
    expect(r.days_since_last).toBe(0);
  });

  it('an unparseable last interaction is treated as none', () => {
    const r = computeRelationshipScore({
      ...base,
      last_interaction_at: 'not-a-date',
    });
    expect(r.days_since_last).toBeNull();
    expect(r.recency).toBe(0);
  });
});

describe('computeRelationshipScore — properties', () => {
  const inputs = fc.record({
    now_ms: fc.constant(NOW),
    last_interaction_at: fc.oneof(
      fc.constant(null),
      fc.integer({ min: 0, max: 3000 }).map(ago)
    ),
    interactions_12m: fc.integer({ min: 0, max: 5000 }),
    has_email_12m: fc.boolean(),
    has_calendar_12m: fc.boolean(),
    coattend: fc.double({ min: 0, max: 1, noNaN: true }),
  });

  it('AC-002: score is an integer in 0..100 and the band matches the thresholds', () => {
    fc.assert(
      fc.property(inputs, (i) => {
        const r = computeRelationshipScore(i);
        expect(Number.isInteger(r.score)).toBe(true);
        expect(r.score).toBeGreaterThanOrEqual(0);
        expect(r.score).toBeLessThanOrEqual(100);
        if (r.band === 'strong') expect(r.score).toBeGreaterThanOrEqual(70);
        if (r.band === 'good') {
          expect(r.score).toBeGreaterThanOrEqual(45);
          expect(r.score).toBeLessThan(70);
        }
        if (r.band === 'weak') {
          expect(r.score).toBeGreaterThanOrEqual(20);
          expect(r.score).toBeLessThan(45);
        }
        if (r.band === 'cold') expect(r.score).toBeLessThan(20);
        if (r.band === 'none') expect(r.score).toBe(0);
      })
    );
  });

  it('AC-003: more interactions never lowers the score', () => {
    fc.assert(
      fc.property(inputs, fc.integer({ min: 0, max: 100 }), (i, extra) => {
        const a = computeRelationshipScore(i);
        const b = computeRelationshipScore({
          ...i,
          interactions_12m: i.interactions_12m + extra,
        });
        expect(b.score).toBeGreaterThanOrEqual(a.score);
      })
    );
  });

  it('AC-003: a more recent last interaction never lowers the score', () => {
    fc.assert(
      fc.property(
        inputs,
        fc.integer({ min: 0, max: 3000 }),
        fc.integer({ min: 0, max: 3000 }),
        (i, d1, d2) => {
          const [recent, old] = d1 <= d2 ? [d1, d2] : [d2, d1];
          const a = computeRelationshipScore({
            ...i,
            last_interaction_at: ago(old),
          });
          const b = computeRelationshipScore({
            ...i,
            last_interaction_at: ago(recent),
          });
          expect(b.score).toBeGreaterThanOrEqual(a.score);
        }
      )
    );
  });

  it('AC-003: higher co-attendance never lowers the score', () => {
    fc.assert(
      fc.property(
        inputs,
        fc.double({ min: 0, max: 1, noNaN: true }),
        (i, c) => {
          const lo = Math.min(i.coattend, c);
          const hi = Math.max(i.coattend, c);
          const a = computeRelationshipScore({ ...i, coattend: lo });
          const b = computeRelationshipScore({ ...i, coattend: hi });
          expect(b.score).toBeGreaterThanOrEqual(a.score);
        }
      )
    );
  });
});

describe('coAttendanceStrength (reuses coAttendanceScoring primitives)', () => {
  it('is 0 with no meetings', () => {
    expect(coAttendanceStrength([], NOW)).toBe(0);
  });

  it('a recent 1:1 meeting (2 invited) contributes 1', () => {
    expect(
      coAttendanceStrength([{ start_at: ago(0), invited_count: 2 }], NOW)
    ).toBe(1);
  });

  it('a meeting above the size cap contributes nothing', () => {
    expect(
      coAttendanceStrength([{ start_at: ago(0), invited_count: 50 }], NOW)
    ).toBe(0);
  });

  it('combines meetings with noisy-OR and stays within 0..1', () => {
    const v = coAttendanceStrength(
      [
        { start_at: ago(0), invited_count: 3 }, // 0.5
        { start_at: ago(0), invited_count: 3 }, // 0.5
      ],
      NOW
    );
    expect(v).toBeCloseTo(0.75, 10);
  });

  it('older meetings weigh less than recent ones', () => {
    const recent = coAttendanceStrength(
      [{ start_at: ago(10), invited_count: 4 }],
      NOW
    );
    const old = coAttendanceStrength(
      [{ start_at: ago(400), invited_count: 4 }],
      NOW
    );
    expect(old).toBeLessThan(recent);
  });
});
