/**
 * Property-based tests for similarity calculators (fast-check)
 *
 * Encodes the algebraic invariants of the similarity layer — bounds,
 * symmetry, identity, normalization invariance, and the calculateBestMatch
 * oracle — and verifies them across thousands of generated inputs.
 * Complements the example-based suites by catching edge cases no
 * hand-picked example covers (Unicode, whitespace, degenerate strings).
 *
 * On failure fast-check prints the seed and the shrunken counterexample,
 * so every red run is deterministically reproducible.
 *
 * @see FR-032: Field-specific similarity algorithms
 */

import { describe, expect } from 'vitest';
import { test, fc } from '@fast-check/vitest';
import { LevenshteinCalculator } from '../../../../../../../src/services/kg/workflows/deduplication/similarity/LevenshteinCalculator';
import { JaroWinklerCalculator } from '../../../../../../../src/services/kg/workflows/deduplication/similarity/JaroWinklerCalculator';
import { ExactMatchCalculator } from '../../../../../../../src/services/kg/workflows/deduplication/similarity/ExactMatchCalculator';
import { PhoneticCalculator } from '../../../../../../../src/services/kg/workflows/deduplication/similarity/PhoneticCalculator';
import type { ISimilarityCalculator } from '../../../../../../../src/services/kg/workflows/deduplication/similarity/SimilarityCalculator';

const LOWER_ALPHANUM_SPACE = 'abcdefghijklmnopqrstuvwxyz0123456789 ';

/**
 * Strings drawn from a safe ASCII alphabet. Used where the property
 * involves toUpperCase/toLowerCase so Unicode case-folding oddities
 * (e.g. 'İ', 'ß') don't make the property itself ill-defined.
 */
const asciiString = (maxLength = 20): fc.Arbitrary<string> =>
  fc
    .array(fc.constantFrom(...LOWER_ALPHANUM_SPACE.split('')), { maxLength })
    .map((chars) => chars.join(''));

/** Mirrors BaseSimilarityCalculator.normalize */
const norm = (s: string): string => s.toLowerCase().trim();

const allCalculators: ReadonlyArray<[string, ISimilarityCalculator]> = [
  ['levenshtein', new LevenshteinCalculator()],
  ['jaro-winkler', new JaroWinklerCalculator()],
  ['exact', new ExactMatchCalculator()],
  ['phonetic', new PhoneticCalculator()],
];

describe.each(allCalculators)('%s calculator properties', (_name, calc) => {
  test.prop([fc.string({ maxLength: 30 }), fc.string({ maxLength: 30 })])(
    'score is finite and within [0, 1] for arbitrary strings',
    (a, b) => {
      const { score } = calc.calculate(a, b);
      expect(Number.isFinite(score)).toBe(true);
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(1);
    }
  );

  test.prop([fc.string({ maxLength: 30 }), fc.string({ maxLength: 30 })])(
    'score is symmetric: sim(a, b) === sim(b, a)',
    (a, b) => {
      const ab = calc.calculate(a, b).score;
      const ba = calc.calculate(b, a).score;
      expect(ab).toBeCloseTo(ba, 12);
    }
  );

  test.prop([fc.string({ maxLength: 30 })])(
    'comparing a non-blank string with an empty one scores 0',
    (a) => {
      fc.pre(norm(a) !== '');
      expect(calc.calculate(a, '').score).toBe(0);
      expect(calc.calculate('', a).score).toBe(0);
    }
  );

  test.prop([asciiString(), asciiString()])(
    'score is invariant under case and surrounding whitespace',
    (a, b) => {
      const base = calc.calculate(a, b).score;
      const noisy = calc.calculate(`  ${a.toUpperCase()}  `, b).score;
      expect(noisy).toBe(base);
    }
  );

  test.prop([
    fc.array(asciiString(8), { maxLength: 4 }),
    fc.array(asciiString(8), { maxLength: 4 }),
  ])('calculateBestMatch returns the maximum pairwise score', (xs, ys) => {
    const best = calc.calculateBestMatch(xs, ys);
    if (xs.length === 0 || ys.length === 0) {
      expect(best.score).toBe(0);
      return;
    }
    const maxPairwise = Math.max(
      ...xs.flatMap((x) => ys.map((y) => calc.calculate(x, y).score))
    );
    expect(best.score).toBe(maxPairwise);
  });
});

// Identity x ~ x = 1 holds unconditionally for these calculators
// (both-empty inputs are defined as a perfect match). ExactMatch is
// excluded: with the default matchEmpty=false, two blank strings score 0.
describe.each(allCalculators.filter(([name]) => name !== 'exact'))(
  '%s identity',
  (_name, calc) => {
    test.prop([fc.string({ maxLength: 30 })])(
      'every string is a perfect match with itself',
      (a) => {
        expect(calc.calculate(a, a).score).toBe(1);
      }
    );
  }
);

describe('exact calculator specifics', () => {
  const exact = new ExactMatchCalculator();
  const exactMatchEmpty = new ExactMatchCalculator({ matchEmpty: true });

  test.prop([fc.string({ maxLength: 30 }), fc.string({ maxLength: 30 })])(
    'score is binary and equals 1 exactly for normalized equality of non-blank strings',
    (a, b) => {
      const { score } = exact.calculate(a, b);
      expect([0, 1]).toContain(score);
      const expectMatch = norm(a) === norm(b) && norm(a) !== '';
      expect(score === 1).toBe(expectMatch);
    }
  );

  test.prop([
    fc
      .array(fc.constantFrom(' ', '\t', '\n'), { maxLength: 5 })
      .map((chars) => chars.join('')),
  ])('blank-vs-blank scores 0 by default and 1 with matchEmpty', (blank) => {
    expect(exact.calculate(blank, blank).score).toBe(0);
    expect(exactMatchEmpty.calculate(blank, blank).score).toBe(1);
  });
});

describe('levenshtein calculator specifics', () => {
  const leven = new LevenshteinCalculator();

  test.prop([fc.string({ maxLength: 25 }), fc.string({ maxLength: 25 })])(
    'scores exactly 1 if and only if the normalized strings are equal',
    (a, b) => {
      const { score } = leven.calculate(a, b);
      if (norm(a) === norm(b)) {
        expect(score).toBe(1);
      } else {
        expect(score).toBeLessThan(1);
      }
    }
  );
});

describe('jaro-winkler calculator specifics', () => {
  const jw = new JaroWinklerCalculator();

  test.prop([fc.string({ maxLength: 25 }), fc.string({ maxLength: 25 })])(
    'the Winkler prefix bonus never lowers the base Jaro score',
    (a, b) => {
      fc.pre(norm(a) !== '' && norm(b) !== '');
      const result = jw.calculate(a, b);
      const jaro = result.details?.jaro;
      expect(typeof jaro).toBe('number');
      expect(result.score).toBeGreaterThanOrEqual((jaro as number) - 1e-12);
      expect(jaro as number).toBeGreaterThanOrEqual(0);
      expect(jaro as number).toBeLessThanOrEqual(1);
    }
  );
});
