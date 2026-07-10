// HIDDEN TEST — never shown to candidate models.
import { describe, it, expect } from 'vitest';
import { scoreContactPair } from './contactMatchScore';

describe('scoreContactPair', () => {
  it('scores a perfect all-field match as auto_merge', () => {
    const r = scoreContactPair({
      email: 1,
      phone: 1,
      fullName: 1,
      company: 1,
      address: 1,
    });
    expect(r.score).toBeCloseTo(1, 6);
    expect(r.classification).toBe('auto_merge');
  });

  it('redistributes weight so a single strong field can auto_merge', () => {
    const r = scoreContactPair({ email: 1 });
    expect(r.score).toBeCloseTo(1, 6);
    expect(r.classification).toBe('auto_merge');
  });

  it('renormalizes over the present fields only', () => {
    const r = scoreContactPair({ email: 0.95, phone: 0.95 });
    expect(r.score).toBeCloseTo(0.95, 6);
    expect(r.classification).toBe('auto_merge');
  });

  it('classifies a mid-confidence pair as review', () => {
    const r = scoreContactPair({ email: 0.7, phone: 0.7 });
    expect(r.score).toBeCloseTo(0.7, 6);
    expect(r.classification).toBe('review');
  });

  it('classifies a weak single field as no_match', () => {
    const r = scoreContactPair({ email: 0.5 });
    expect(r.classification).toBe('no_match');
  });

  it('treats the autoMerge boundary (0.93) as inclusive', () => {
    expect(scoreContactPair({ email: 0.93 }).classification).toBe('auto_merge');
  });

  it('treats the review boundary (0.65) as inclusive', () => {
    expect(scoreContactPair({ email: 0.65 }).classification).toBe('review');
  });

  it('computes a weighted blend across all fields', () => {
    // 0.9*.35 + 0.3*.25 + 0.8*.20 + 0 + 0 = 0.55
    const r = scoreContactPair({
      email: 0.9,
      phone: 0.3,
      fullName: 0.8,
      company: 0,
      address: 0,
    });
    expect(r.score).toBeCloseTo(0.55, 6);
    expect(r.classification).toBe('no_match');
  });

  it('returns score 0 / no_match when no fields are present', () => {
    expect(scoreContactPair({})).toEqual({
      score: 0,
      classification: 'no_match',
    });
  });

  it('throws RangeError on an out-of-range similarity', () => {
    expect(() => scoreContactPair({ email: 1.2 })).toThrow(RangeError);
    expect(() => scoreContactPair({ phone: -0.1 })).toThrow(RangeError);
  });
});
