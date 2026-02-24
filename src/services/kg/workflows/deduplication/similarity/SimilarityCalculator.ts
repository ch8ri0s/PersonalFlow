// SPDX-License-Identifier: EUPL-1.2
/**
 * Similarity Calculator Interface and Base Implementation
 *
 * Defines the contract for field-specific similarity algorithms.
 *
 * @module deduplication/similarity
 * @see FR-032: Field-specific similarity algorithms
 */

/**
 * Result of a similarity calculation
 */
export interface SimilarityResult {
  /** Similarity score between 0 and 1 */
  score: number;

  /** Algorithm used for calculation */
  algorithm: string;

  /** Details about the match for debugging */
  details?: Record<string, unknown>;
}

/**
 * Base interface for all similarity calculators
 */
export interface ISimilarityCalculator {
  /** Name of the algorithm */
  readonly name: string;

  /**
   * Calculate similarity between two values
   *
   * @param value1 - First value to compare
   * @param value2 - Second value to compare
   * @returns Similarity result with score between 0 and 1
   */
  calculate(value1: string, value2: string): SimilarityResult;

  /**
   * Calculate similarity between two arrays of values (e.g., multiple emails)
   *
   * @param values1 - First array of values
   * @param values2 - Second array of values
   * @returns Best match similarity result
   */
  calculateBestMatch(values1: string[], values2: string[]): SimilarityResult;
}

/**
 * Abstract base class for similarity calculators
 */
export abstract class BaseSimilarityCalculator
  implements ISimilarityCalculator
{
  abstract readonly name: string;

  abstract calculate(value1: string, value2: string): SimilarityResult;

  /**
   * Calculate best match between two arrays
   * Returns the highest similarity score from all pairwise comparisons
   */
  calculateBestMatch(values1: string[], values2: string[]): SimilarityResult {
    if (values1.length === 0 || values2.length === 0) {
      return {
        score: 0,
        algorithm: this.name,
        details: { reason: 'empty_array' },
      };
    }

    let bestResult: SimilarityResult = { score: 0, algorithm: this.name };

    for (const v1 of values1) {
      for (const v2 of values2) {
        const result = this.calculate(v1, v2);
        if (result.score > bestResult.score) {
          bestResult = result;
        }
      }
    }

    return bestResult;
  }

  /**
   * Normalize a string for comparison
   */
  protected normalize(value: string): string {
    if (!value) return '';
    return value.toLowerCase().trim();
  }
}
