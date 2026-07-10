// HIDDEN TEST — never shown to candidate models.
import { describe, it, expect } from 'vitest';
import { StringSimilarityHelper } from './StringSimilarityHelper';

describe('StringSimilarityHelper.similarityRatio / isMatch', () => {
  const h = new StringSimilarityHelper();

  it('is case-insensitive', () => {
    expect(h.similarityRatio('Hello', 'hello')).toBe(1);
  });

  it('trims and collapses internal whitespace', () => {
    expect(h.similarityRatio('  John   Smith ', 'john smith')).toBe(1);
  });

  it('returns 1 for two empty strings', () => {
    expect(h.similarityRatio('', '')).toBe(1);
  });

  it('scores single-substitution difference correctly', () => {
    expect(h.similarityRatio('abc', 'abd')).toBeCloseTo(2 / 3, 6);
  });

  it('isMatch uses a default threshold of 0.8', () => {
    expect(h.isMatch('Hello', 'hello')).toBe(true);
    expect(h.isMatch('cat', 'dog')).toBe(false);
  });

  it('isMatch honours an explicit threshold', () => {
    // ratio('abc','abd') = 0.666...
    expect(h.isMatch('abc', 'abd', 0.6)).toBe(true);
    expect(h.isMatch('abc', 'abd', 0.7)).toBe(false);
  });

  it('leaves the existing stringSimilarity API intact (regression)', () => {
    expect(h.stringSimilarity('abc', 'abc')).toBe(1);
    expect(h.levenshteinDistance('kitten', 'sitting')).toBe(3);
  });
});
