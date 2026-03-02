// SPDX-License-Identifier: EUPL-1.2
/**
 * Levenshtein Distance Similarity Calculator
 *
 * Calculates string similarity using edit distance (insertions, deletions, substitutions).
 * Suitable for catching typos and minor variations.
 *
 * @module deduplication/similarity
 * @see FR-032: Field-specific similarity algorithms
 */

import {
  BaseSimilarityCalculator,
  type SimilarityResult,
} from './SimilarityCalculator';

/**
 * Configuration for Levenshtein calculator
 */
export interface LevenshteinConfig {
  /**
   * Maximum edit distance before returning 0
   * Helps performance for obviously different strings
   * @default undefined (no limit)
   */
  maxDistance?: number;

  /**
   * Whether to normalize strings before comparison
   * @default true
   */
  normalize?: boolean;
}

/**
 * Levenshtein distance-based similarity calculator
 *
 * @example
 * ```typescript
 * const calc = new LevenshteinCalculator();
 * calc.calculate('Smith', 'Smyth'); // { score: 0.8, algorithm: 'levenshtein' }
 * ```
 */
export class LevenshteinCalculator extends BaseSimilarityCalculator {
  readonly name = 'levenshtein';

  private readonly maxDistance?: number;
  private readonly shouldNormalize: boolean;

  constructor(config: LevenshteinConfig = {}) {
    super();
    this.maxDistance = config.maxDistance;
    this.shouldNormalize = config.normalize ?? true;
  }

  /**
   * Calculate Levenshtein similarity between two strings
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
      return { score: 1, algorithm: this.name, details: { distance: 0 } };
    }

    // Early termination for very different length strings
    const maxLen = Math.max(s1.length, s2.length);
    const lenDiff = Math.abs(s1.length - s2.length);

    if (this.maxDistance !== undefined && lenDiff > this.maxDistance) {
      return {
        score: 0,
        algorithm: this.name,
        details: { reason: 'length_difference_exceeded' },
      };
    }

    // Calculate Levenshtein distance
    const distance = this.levenshteinDistance(s1, s2);

    // Check against max distance
    if (this.maxDistance !== undefined && distance > this.maxDistance) {
      return {
        score: 0,
        algorithm: this.name,
        details: { distance, maxDistance: this.maxDistance },
      };
    }

    // Convert distance to similarity (0-1)
    const score = 1 - distance / maxLen;

    return {
      score: Math.max(0, score),
      algorithm: this.name,
      details: { distance, maxLen },
    };
  }

  /**
   * Calculate Levenshtein distance using dynamic programming
   * Uses optimized space complexity O(min(n,m))
   */
  private levenshteinDistance(s1: string, s2: string): number {
    // Make s1 the shorter string for space optimization
    if (s1.length > s2.length) {
      [s1, s2] = [s2, s1];
    }

    const m = s1.length;
    const n = s2.length;

    // Previous and current row
    let prevRow = new Array(m + 1);
    let currRow = new Array(m + 1);

    // Initialize first row
    for (let j = 0; j <= m; j++) {
      prevRow[j] = j;
    }

    // Fill in the rest
    for (let i = 1; i <= n; i++) {
      currRow[0] = i;

      for (let j = 1; j <= m; j++) {
        const cost = s1[j - 1] === s2[i - 1] ? 0 : 1;

        currRow[j] = Math.min(
          prevRow[j] + 1, // Deletion
          currRow[j - 1] + 1, // Insertion
          prevRow[j - 1] + cost // Substitution
        );
      }

      // Swap rows
      [prevRow, currRow] = [currRow, prevRow];
    }

    return prevRow[m];
  }
}
