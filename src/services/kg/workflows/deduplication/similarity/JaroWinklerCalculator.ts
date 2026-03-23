// SPDX-License-Identifier: EUPL-1.2
/**
 * Jaro-Winkler Similarity Calculator
 *
 * Calculates string similarity using Jaro-Winkler algorithm.
 * Better than Levenshtein for names as it considers character positions
 * and gives bonus for matching prefixes.
 *
 * @module deduplication/similarity
 * @see FR-032: Field-specific similarity algorithms
 */

import {
  BaseSimilarityCalculator,
  type SimilarityResult,
} from './SimilarityCalculator';

/**
 * Configuration for Jaro-Winkler calculator
 */
export interface JaroWinklerConfig {
  /**
   * Winkler prefix weight (typically 0.1)
   * Higher values give more weight to matching prefixes
   * @default 0.1
   */
  prefixWeight?: number;

  /**
   * Maximum prefix length to consider
   * @default 4
   */
  maxPrefixLength?: number;

  /**
   * Minimum Jaro score to apply Winkler bonus
   * @default 0.7
   */
  winklerThreshold?: number;

  /**
   * Whether to normalize strings before comparison
   * @default true
   */
  normalize?: boolean;
}

/**
 * Jaro-Winkler similarity calculator
 *
 * The algorithm:
 * 1. Calculate Jaro similarity (based on matching characters and transpositions)
 * 2. If Jaro > threshold, apply Winkler prefix bonus
 *
 * @example
 * ```typescript
 * const calc = new JaroWinklerCalculator();
 * calc.calculate('John', 'Jon'); // { score: 0.93, algorithm: 'jaro-winkler' }
 * ```
 */
export class JaroWinklerCalculator extends BaseSimilarityCalculator {
  readonly name = 'jaro-winkler';

  private readonly prefixWeight: number;
  private readonly maxPrefixLength: number;
  private readonly winklerThreshold: number;
  private readonly shouldNormalize: boolean;

  constructor(config: JaroWinklerConfig = {}) {
    super();
    this.prefixWeight = config.prefixWeight ?? 0.1;
    this.maxPrefixLength = config.maxPrefixLength ?? 4;
    this.winklerThreshold = config.winklerThreshold ?? 0.7;
    this.shouldNormalize = config.normalize ?? true;
  }

  /**
   * Calculate Jaro-Winkler similarity between two strings
   */
  calculate(value1: string, value2: string): SimilarityResult {
    const s1 = this.shouldNormalize ? this.normalize(value1) : value1;
    const s2 = this.shouldNormalize ? this.normalize(value2) : value2;

    // Handle empty strings
    if (!s1 && !s2) {
      return {
        score: 1,
        algorithm: this.name,
        details: { reason: 'both_empty' },
      };
    }
    if (!s1 || !s2) {
      return {
        score: 0,
        algorithm: this.name,
        details: { reason: 'one_empty' },
      };
    }

    // Identical strings
    if (s1 === s2) {
      return {
        score: 1,
        algorithm: this.name,
        details: { jaro: 1, prefixBonus: 0 },
      };
    }

    // Calculate Jaro similarity
    const jaro = this.jaroSimilarity(s1, s2);

    // Apply Winkler bonus if Jaro is above threshold
    let score = jaro;
    let prefixBonus = 0;

    if (jaro >= this.winklerThreshold) {
      const prefixLen = this.commonPrefixLength(s1, s2);
      prefixBonus = prefixLen * this.prefixWeight * (1 - jaro);
      score = jaro + prefixBonus;
    }

    return {
      score: Math.min(1, score),
      algorithm: this.name,
      details: { jaro, prefixBonus },
    };
  }

  /**
   * Calculate Jaro similarity
   * Note: Well-known algorithm with inherent complexity from nested loops
   */
  // eslint-disable-next-line sonarjs/cognitive-complexity
  private jaroSimilarity(s1: string, s2: string): number {
    const len1 = s1.length;
    const len2 = s2.length;

    if (len1 === 0 && len2 === 0) return 1;
    if (len1 === 0 || len2 === 0) return 0;

    // Match window
    const matchWindow = Math.max(0, Math.floor(Math.max(len1, len2) / 2) - 1);

    const s1Matches = new Array(len1).fill(false);
    const s2Matches = new Array(len2).fill(false);

    let matches = 0;
    let transpositions = 0;

    // Find matches
    for (let i = 0; i < len1; i++) {
      const start = Math.max(0, i - matchWindow);
      const end = Math.min(i + matchWindow + 1, len2);

      for (let j = start; j < end; j++) {
        if (s2Matches[j] || s1[i] !== s2[j]) continue;

        s1Matches[i] = true;
        s2Matches[j] = true;
        matches++;
        break;
      }
    }

    if (matches === 0) return 0;

    // Count transpositions
    let k = 0;
    for (let i = 0; i < len1; i++) {
      if (!s1Matches[i]) continue;

      while (!s2Matches[k]) k++;

      if (s1[i] !== s2[k]) {
        transpositions++;
      }
      k++;
    }

    // Calculate Jaro similarity
    return (
      (matches / len1 +
        matches / len2 +
        (matches - transpositions / 2) / matches) /
      3
    );
  }

  /**
   * Calculate common prefix length (up to maxPrefixLength)
   */
  private commonPrefixLength(s1: string, s2: string): number {
    const maxLen = Math.min(s1.length, s2.length, this.maxPrefixLength);
    let len = 0;

    for (let i = 0; i < maxLen; i++) {
      if (s1[i] === s2[i]) {
        len++;
      } else {
        break;
      }
    }

    return len;
  }
}
