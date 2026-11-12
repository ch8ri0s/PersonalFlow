// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { levenshteinDistance } from '../../../../src/shared/matching/levenshtein';

describe('levenshteinDistance', () => {
  it('is zero for identical strings', () => {
    expect(levenshteinDistance('acme', 'acme')).toBe(0);
    expect(levenshteinDistance('', '')).toBe(0);
  });

  it('equals the other length when one side is empty', () => {
    expect(levenshteinDistance('', 'test')).toBe(4);
    expect(levenshteinDistance('test', '')).toBe(4);
  });

  it('counts substitutions, insertions and deletions', () => {
    expect(levenshteinDistance('John', 'Joan')).toBe(1);
    expect(levenshteinDistance('kitten', 'sitting')).toBe(3);
    expect(levenshteinDistance('liz', 'elizabeth')).toBe(6);
  });

  it('is case-sensitive', () => {
    expect(levenshteinDistance('John', 'john')).toBe(1);
  });

  // companyExtraction used a transposed matrix (rows = str1); the shared
  // implementation (rows = str2) must give the same answer in both orders.
  it('is symmetric', () => {
    const pairs: Array<[string, string]> = [
      ['microsoft', 'micro soft'],
      ['google llc', 'alphabet'],
      ['abc', 'cab'],
      ['flaw', 'lawn'],
    ];
    for (const [a, b] of pairs) {
      expect(levenshteinDistance(a, b)).toBe(levenshteinDistance(b, a));
    }
  });
});
