// SPDX-License-Identifier: EUPL-1.2
/**
 * Exact Match Similarity Calculator
 *
 * Returns 1.0 for exact matches (after normalization), 0 otherwise.
 * Used for fields like email where we expect exact matches.
 *
 * @module deduplication/similarity
 * @see FR-032: Field-specific similarity algorithms
 */

import {
  BaseSimilarityCalculator,
  type SimilarityResult,
} from './SimilarityCalculator';

/**
 * Configuration for ExactMatch calculator
 */
export interface ExactMatchConfig {
  /**
   * Whether to normalize strings before comparison
   * @default true
   */
  normalize?: boolean;

  /**
   * Whether to treat empty strings as matching
   * @default false
   */
  matchEmpty?: boolean;
}

/**
 * Exact match similarity calculator
 *
 * @example
 * ```typescript
 * const calc = new ExactMatchCalculator();
 * calc.calculate('john@example.com', 'john@example.com'); // { score: 1, algorithm: 'exact' }
 * calc.calculate('john@example.com', 'jane@example.com'); // { score: 0, algorithm: 'exact' }
 * ```
 */
export class ExactMatchCalculator extends BaseSimilarityCalculator {
  readonly name = 'exact';

  private readonly shouldNormalize: boolean;
  private readonly matchEmpty: boolean;

  constructor(config: ExactMatchConfig = {}) {
    super();
    this.shouldNormalize = config.normalize ?? true;
    this.matchEmpty = config.matchEmpty ?? false;
  }

  /**
   * Calculate exact match similarity
   */
  calculate(value1: string, value2: string): SimilarityResult {
    const s1 = this.shouldNormalize ? this.normalize(value1) : value1 || '';
    const s2 = this.shouldNormalize ? this.normalize(value2) : value2 || '';

    // Handle empty strings
    if (!s1 && !s2) {
      const score = this.matchEmpty ? 1 : 0;
      return {
        score,
        algorithm: this.name,
        details: { reason: 'both_empty', matchEmpty: this.matchEmpty },
      };
    }
    if (!s1 || !s2) {
      return {
        score: 0,
        algorithm: this.name,
        details: { reason: 'one_empty' },
      };
    }

    // Exact match check
    const match = s1 === s2;

    return {
      score: match ? 1 : 0,
      algorithm: this.name,
      details: { exactMatch: match },
    };
  }
}
