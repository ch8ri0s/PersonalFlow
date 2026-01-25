/**
 * Similarity Calculator Unit Tests
 *
 * Tests for field-specific similarity algorithms.
 *
 * @see FR-032: Field-specific similarity algorithms
 */

import { describe, it, expect } from 'vitest';
import {
  LevenshteinCalculator,
  JaroWinklerCalculator,
  ExactMatchCalculator,
  PhoneticCalculator,
} from '../../../../../../../src/services/kg/workflows/deduplication/similarity';

describe('LevenshteinCalculator', () => {
  const calc = new LevenshteinCalculator();

  describe('Basic Operations', () => {
    it('should return 1.0 for identical strings', () => {
      expect(calc.calculate('hello', 'hello').score).toBe(1);
    });

    it('should return 1.0 for case-insensitive identical strings', () => {
      expect(calc.calculate('Hello', 'hello').score).toBe(1);
    });

    it('should return 0 for completely different strings', () => {
      expect(calc.calculate('abc', 'xyz').score).toBe(0);
    });

    it('should handle empty strings', () => {
      expect(calc.calculate('', '').score).toBe(1);
      expect(calc.calculate('hello', '').score).toBe(0);
    });
  });

  describe('Edit Distance Scoring', () => {
    it('should score single character difference', () => {
      const result = calc.calculate('cat', 'bat');
      expect(result.score).toBeCloseTo(0.67, 1);
      expect(result.details?.distance).toBe(1);
    });

    it('should score typos correctly', () => {
      const result = calc.calculate('Smith', 'Smtih');
      expect(result.score).toBeCloseTo(0.6, 1);
    });

    it('should handle insertions', () => {
      const result = calc.calculate('test', 'tests');
      expect(result.score).toBe(0.8);
    });

    it('should handle deletions', () => {
      const result = calc.calculate('tests', 'test');
      expect(result.score).toBe(0.8);
    });
  });

  describe('Configuration', () => {
    it('should respect maxDistance setting', () => {
      const limited = new LevenshteinCalculator({ maxDistance: 2 });
      expect(limited.calculate('abc', 'abcdef').score).toBe(0);
    });

    it('should disable normalization when configured', () => {
      const noNorm = new LevenshteinCalculator({ normalize: false });
      expect(noNorm.calculate('Hello', 'hello').score).toBeLessThan(1);
    });
  });

  describe('Best Match', () => {
    it('should find best match between arrays', () => {
      const result = calc.calculateBestMatch(['john', 'jon'], ['john', 'jack']);
      expect(result.score).toBe(1);
    });

    it('should handle empty arrays', () => {
      expect(calc.calculateBestMatch([], ['test']).score).toBe(0);
    });
  });
});

describe('JaroWinklerCalculator', () => {
  const calc = new JaroWinklerCalculator();

  describe('Basic Operations', () => {
    it('should return 1.0 for identical strings', () => {
      expect(calc.calculate('hello', 'hello').score).toBe(1);
    });

    it('should handle empty strings', () => {
      expect(calc.calculate('', '').score).toBe(1);
      expect(calc.calculate('hello', '').score).toBe(0);
    });
  });

  describe('Name Matching', () => {
    it('should score similar names highly', () => {
      const result = calc.calculate('John', 'Jon');
      expect(result.score).toBeGreaterThan(0.85);
    });

    it('should apply prefix bonus', () => {
      const result = calc.calculate('Johnson', 'Johnsen');
      expect(result.score).toBeGreaterThan(0.9);
      expect(result.details?.prefixBonus).toBeGreaterThan(0);
    });

    it('should score transpositions', () => {
      const result = calc.calculate('Martha', 'Marhta');
      expect(result.score).toBeGreaterThan(0.9);
    });

    it('should differentiate completely different names', () => {
      const result = calc.calculate('John', 'Mary');
      expect(result.score).toBeLessThan(0.6);
    });
  });

  describe('Swiss Name Patterns', () => {
    it('should match common Swiss name variations', () => {
      const result = calc.calculate('Mueller', 'Muller');
      expect(result.score).toBeGreaterThan(0.85);
    });

    it('should score hyphenated name parts', () => {
      const result = calc.calculate('Marie-Claire', 'Marie Claire');
      expect(result.score).toBeGreaterThan(0.8);
    });
  });

  describe('Configuration', () => {
    it('should respect prefixWeight setting', () => {
      const highWeight = new JaroWinklerCalculator({ prefixWeight: 0.2 });
      const lowWeight = new JaroWinklerCalculator({ prefixWeight: 0.05 });

      const high = highWeight.calculate('Johnson', 'Johnsen');
      const low = lowWeight.calculate('Johnson', 'Johnsen');

      expect(high.score).toBeGreaterThan(low.score);
    });
  });
});

describe('ExactMatchCalculator', () => {
  const calc = new ExactMatchCalculator();

  describe('Basic Operations', () => {
    it('should return 1.0 for exact match', () => {
      expect(calc.calculate('test@example.com', 'test@example.com').score).toBe(
        1
      );
    });

    it('should return 1.0 for case-insensitive match', () => {
      expect(calc.calculate('Test@Example.com', 'test@example.com').score).toBe(
        1
      );
    });

    it('should return 0 for non-match', () => {
      expect(
        calc.calculate('test@example.com', 'other@example.com').score
      ).toBe(0);
    });
  });

  describe('Empty String Handling', () => {
    it('should return 0 for empty strings by default', () => {
      expect(calc.calculate('', '').score).toBe(0);
    });

    it('should match empty strings when configured', () => {
      const matchEmpty = new ExactMatchCalculator({ matchEmpty: true });
      expect(matchEmpty.calculate('', '').score).toBe(1);
    });

    it('should return 0 when one string is empty', () => {
      expect(calc.calculate('test', '').score).toBe(0);
    });
  });

  describe('Configuration', () => {
    it('should disable normalization when configured', () => {
      const noNorm = new ExactMatchCalculator({ normalize: false });
      expect(noNorm.calculate('Test', 'test').score).toBe(0);
    });
  });
});

describe('PhoneticCalculator', () => {
  const calc = new PhoneticCalculator();

  describe('Basic Operations', () => {
    it('should return 1.0 for identical strings', () => {
      expect(calc.calculate('hello', 'hello').score).toBe(1);
    });

    it('should handle empty strings', () => {
      expect(calc.calculate('', '').score).toBe(1);
      expect(calc.calculate('hello', '').score).toBe(0);
    });
  });

  describe('Phonetic Matching', () => {
    it('should match phonetically similar names', () => {
      const result = calc.calculate('Smith', 'Smyth');
      expect(result.score).toBe(1);
    });

    it('should match Jon and John', () => {
      const result = calc.calculate('Jon', 'John');
      expect(result.score).toBe(1);
    });

    it('should match Stephen and Steven', () => {
      const result = calc.calculate('Stephen', 'Steven');
      expect(result.score).toBeGreaterThan(0.8);
    });

    it('should match Katherine variations', () => {
      expect(calc.calculate('Catherine', 'Katherine').score).toBe(1);
      expect(calc.calculate('Kathryn', 'Catherine').score).toBe(1);
    });
  });

  describe('Non-Matching Names', () => {
    it('should differentiate phonetically different names', () => {
      const result = calc.calculate('John', 'Mary');
      expect(result.score).toBeLessThan(0.5);
    });
  });

  describe('Swiss Names', () => {
    it('should handle Swiss German pronunciation', () => {
      // Names that sound similar in Swiss German
      const result = calc.calculate('Baumann', 'Bowman');
      expect(result.score).toBeGreaterThan(0.5);
    });
  });
});

describe('Calculator Comparison', () => {
  const levenshtein = new LevenshteinCalculator();
  const jaroWinkler = new JaroWinklerCalculator();
  const phonetic = new PhoneticCalculator();
  const exact = new ExactMatchCalculator();

  it('should show different strengths for typos', () => {
    const pair = ['Andersson', 'Anderson'];

    const lev = levenshtein.calculate(pair[0], pair[1]);
    const jw = jaroWinkler.calculate(pair[0], pair[1]);
    const ph = phonetic.calculate(pair[0], pair[1]);

    // Jaro-Winkler should score higher for this prefix match
    expect(jw.score).toBeGreaterThan(lev.score);
    // Phonetic should match
    expect(ph.score).toBeGreaterThan(0.8);
  });

  it('should show different strengths for phonetic variations', () => {
    const pair = ['Filip', 'Phillip'];

    const lev = levenshtein.calculate(pair[0], pair[1]);
    const jw = jaroWinkler.calculate(pair[0], pair[1]);
    const ph = phonetic.calculate(pair[0], pair[1]);

    // Phonetic should score highest for sound-alike names
    expect(ph.score).toBeGreaterThanOrEqual(lev.score);
  });

  it('should all agree on exact matches', () => {
    const value = 'test@example.com';

    expect(levenshtein.calculate(value, value).score).toBe(1);
    expect(jaroWinkler.calculate(value, value).score).toBe(1);
    expect(phonetic.calculate(value, value).score).toBe(1);
    expect(exact.calculate(value, value).score).toBe(1);
  });
});
