// SPDX-License-Identifier: EUPL-1.2
import type { EntityType } from '../../../../../types/kg';
import type { ServiceResult } from '../../../../../types/services';
import type { NormalizedEntity, SimilarityScore } from '../interfaces';
import type { ComparisonResult } from './ComparisonService';

/**
 * MatchingService - Phase 3: Threshold-based Duplicate Identification
 *
 * Purpose:
 * Applies similarity thresholds to identify which entity pairs are duplicates.
 * Takes comparison results with similarity scores and returns match results
 * indicating whether pairs exceed the duplicate threshold.
 *
 * Key Features:
 * - Single pair matching with configurable threshold
 * - Batch matching for efficient processing
 * - Entity-specific threshold support (Contact vs Company)
 * - Default threshold of 0.8
 * - Optional filtering to return only duplicates
 * - Match statistics tracking
 *
 * Architecture:
 * - Stateless service (no instance state)
 * - ServiceResult pattern for consistent error handling
 * - Threshold validation (must be between 0 and 1)
 * - Inclusive threshold comparison (score >= threshold)
 *
 * Usage:
 * ```typescript
 * const matchingService = new MatchingService();
 *
 * // Single pair matching
 * const result = matchingService.matchPair(comparisonResult, 'Contact', 0.8);
 * if (result.success && result.data.isDuplicate) {
 *   console.log('Duplicate found with score:', result.data.score);
 * }
 *
 * // Batch matching with duplicates-only filter
 * const batchResult = matchingService.batchMatch(
 *   comparisonResults,
 *   'Contact',
 *   0.8,
 *   { duplicatesOnly: true }
 * );
 * console.log(`Found ${batchResult.data.length} duplicates`);
 * ```
 */

/**
 * Result of matching a single entity pair against threshold
 */
export interface MatchResult {
  /** The entity pair that was matched */
  pair: [NormalizedEntity, NormalizedEntity];
  /** The overall similarity score (for backward compatibility) */
  score: number;
  /** The complete similarity score with field-level breakdown */
  similarityScore: SimilarityScore;
  /** Whether the pair is a duplicate (score >= threshold) */
  isDuplicate: boolean;
}

/**
 * Options for batch matching operations
 */
export interface BatchMatchOptions {
  /** If true, only return pairs identified as duplicates */
  duplicatesOnly?: boolean;
}

/**
 * Default similarity threshold for duplicate identification
 * Score >= 0.8 is considered a duplicate
 */
const DEFAULT_THRESHOLD = 0.8;

export class MatchingService {
  /**
   * Match a single entity pair against a similarity threshold
   *
   * @param comparisonResult - The comparison result containing pair and score
   * @param entityType - The type of entities being matched
   * @param threshold - Similarity threshold (0-1, default 0.8). Score >= threshold indicates duplicate.
   * @returns ServiceResult with MatchResult indicating if pair is a duplicate
   *
   * @example
   * ```typescript
   * const result = matchingService.matchPair(comparisonResult, 'Contact', 0.8);
   * if (result.success && result.data.isDuplicate) {
   *   console.log('Found duplicate with score:', result.data.score);
   * }
   * ```
   */
  matchPair(
    comparisonResult: ComparisonResult,
    entityType: EntityType,
    threshold: number = DEFAULT_THRESHOLD
  ): ServiceResult<MatchResult> {
    try {
      // Validate threshold
      const validationResult = this.validateThreshold(threshold);
      if (!validationResult.success) {
        return {
          success: false,
          error: validationResult.error,
          code: validationResult.code,
        };
      }

      const score = comparisonResult.score.overall;
      const isDuplicate = score >= threshold; // Inclusive comparison

      const matchResult: MatchResult = {
        pair: comparisonResult.pair,
        score,
        similarityScore: comparisonResult.score,
        isDuplicate,
      };

      return {
        success: true,
        data: matchResult,
        message: isDuplicate
          ? `Duplicate identified (score: ${score.toFixed(3)} >= ${threshold})`
          : `Not a duplicate (score: ${score.toFixed(3)} < ${threshold})`,
      };
    } catch (error) {
      return {
        success: false,
        error: `Match failed: ${error}`,
        code: 500,
      };
    }
  }

  /**
   * Match multiple entity pairs against a similarity threshold
   *
   * @param comparisonResults - Array of comparison results to match
   * @param entityType - The type of entities being matched
   * @param threshold - Similarity threshold (0-1, default 0.8)
   * @param options - Optional configuration for filtering results
   * @returns ServiceResult with array of MatchResults
   *
   * @example
   * ```typescript
   * // Get all match results
   * const result = matchingService.batchMatch(comparisons, 'Contact', 0.8);
   *
   * // Get only duplicates
   * const duplicatesOnly = matchingService.batchMatch(
   *   comparisons,
   *   'Contact',
   *   0.8,
   *   { duplicatesOnly: true }
   * );
   * ```
   */
  batchMatch(
    comparisonResults: ComparisonResult[],
    entityType: EntityType,
    threshold: number = DEFAULT_THRESHOLD,
    options?: BatchMatchOptions
  ): ServiceResult<MatchResult[]> {
    try {
      // Handle empty array
      if (comparisonResults.length === 0) {
        return {
          success: true,
          data: [],
          message: 'No comparison results to match',
        };
      }

      // Validate threshold
      const validationResult = this.validateThreshold(threshold);
      if (!validationResult.success) {
        return {
          success: false,
          error: validationResult.error,
          code: validationResult.code,
        };
      }

      // Match all pairs
      const matchResults: MatchResult[] = [];
      for (const comparisonResult of comparisonResults) {
        const matchResult = this.matchPair(
          comparisonResult,
          entityType,
          threshold
        );
        if (matchResult.success && matchResult.data) {
          matchResults.push(matchResult.data);
        }
      }

      // Apply duplicatesOnly filter if requested
      let finalResults = matchResults;
      if (options?.duplicatesOnly) {
        finalResults = matchResults.filter((result) => result.isDuplicate);
      }

      // Calculate statistics
      const duplicateCount = matchResults.filter(
        (result) => result.isDuplicate
      ).length;
      const totalCount = matchResults.length;

      return {
        success: true,
        data: finalResults,
        message: `Matched ${totalCount} pairs: ${duplicateCount} duplicates found (threshold: ${threshold})`,
      };
    } catch (error) {
      return {
        success: false,
        error: `Batch match failed: ${error}`,
        code: 500,
      };
    }
  }

  /**
   * Validate that threshold is in valid range [0, 1]
   *
   * @param threshold - The threshold value to validate
   * @returns ServiceResult indicating if threshold is valid
   */
  private validateThreshold(threshold: number): ServiceResult<void> {
    if (threshold < 0 || threshold > 1) {
      return {
        success: false,
        error: `Invalid threshold: ${threshold}. Must be between 0 and 1.`,
        code: 400,
      };
    }
    return { success: true };
  }
}
