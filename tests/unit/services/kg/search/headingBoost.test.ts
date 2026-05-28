import { describe, it, expect } from 'vitest';
import { headingBoost } from '../../../../../src/services/kg/search/helpers/headingBoost';

describe('headingBoost', () => {
  it('returns zero boost when name is null or undefined', () => {
    expect(headingBoost(null, ['foo'])).toEqual({ boost: 0, matchedTerms: [] });
    expect(headingBoost(undefined, ['foo'])).toEqual({
      boost: 0,
      matchedTerms: [],
    });
  });

  it('returns zero boost when query terms are empty', () => {
    expect(headingBoost('John Smith', [])).toEqual({
      boost: 0,
      matchedTerms: [],
    });
  });

  it('drops query terms shorter than 3 characters', () => {
    const out = headingBoost('John Smith', ['a', 'of', 'to']);
    expect(out.boost).toBe(0);
    expect(out.matchedTerms).toEqual([]);
  });

  it('boosts proportionally to matched terms over eligible terms', () => {
    const out = headingBoost('John Smith at Stripe', [
      'john',
      'stripe',
      'unknown',
    ]);
    // 2 of 3 eligible terms matched; default factor = 0.05
    expect(out.boost).toBeCloseTo(0.05 * (2 / 3));
    expect(out.matchedTerms).toEqual(['john', 'stripe']);
  });

  it('is case-insensitive', () => {
    const out = headingBoost('JOHN SMITH', ['john']);
    expect(out.matchedTerms).toEqual(['john']);
    expect(out.boost).toBeCloseTo(0.05);
  });

  it('honours custom boost factor', () => {
    const out = headingBoost('John Smith', ['john', 'smith'], 0.1);
    expect(out.boost).toBeCloseTo(0.1);
  });

  it('counts only eligible terms in the denominator', () => {
    // Two short stopwords ("at", "of") get dropped; both remaining match.
    const out = headingBoost('John Smith Stripe', [
      'at',
      'of',
      'john',
      'stripe',
    ]);
    expect(out.matchedTerms).toEqual(['john', 'stripe']);
    expect(out.boost).toBeCloseTo(0.05);
  });
});
