// SPDX-License-Identifier: EUPL-1.2
/**
 * Comparison Service (Phase 2.3)
 *
 * Handles entity similarity calculation using appropriate deduplication strategies.
 * Part of the 5-stage entity resolution pipeline:
 * Stage 1: Preprocessing → Stage 2: Blocking → Stage 3: Comparison (this service)
 *
 * Responsibilities:
 * - Delegate similarity calculation to entity-specific strategies
 * - Handle comparison errors gracefully
 * - Provide batch processing optimization
 * - Return structured comparison results
 *
 * @module orchestration/ComparisonService
 */

import { setImmediate } from 'node:timers';
import type { Entity, EntityType } from '../../../../../types/kg';
import type { ServiceResult } from '../../../../../utils/ServiceResultBuilder';
import type {
  DeduplicationStrategy,
  NormalizedEntity,
  SimilarityScore,
} from '../interfaces';
import type { ContactDeduplicationStrategy } from '../ContactDeduplicationStrategy';
import type { CompanyDeduplicationStrategy } from '../CompanyDeduplicationStrategy';
import type { UnifiedDedupMatcher } from '../scoring/UnifiedDedupMatcher';
import type { ComparisonResult } from './DeduplicationOrchestrator.types';

// ComparisonResult is defined in DeduplicationOrchestrator.types (relocated to
// break an import cycle) and re-exported here for backward compatibility.
export type { ComparisonResult };

/**
 * Number of pairs processed in `batchCompare` before yielding to the event
 * loop.
 *
 * `batchCompare` runs on the Electron main process. Each pair costs a
 * handful of string-similarity computations (fuzzball ratios, a bounded
 * metaphone pass) that are individually sub-millisecond, but a scan with
 * thousands of candidate pairs can still add up to a long unbroken
 * main-thread run that blocks all IPC. Yielding every 250 pairs keeps the
 * process responsive without requiring a worker-thread rewrite.
 */
const COMPARISON_YIELD_CHUNK_SIZE = 250;

/**
 * Invoke a progress listener without letting it break the batch — progress is
 * cosmetic, a scan must never fail because a subscriber threw.
 */
function reportProgress(
  onProgress: ((compared: number, total: number) => void) | undefined,
  compared: number,
  total: number
): void {
  if (!onProgress) return;
  try {
    onProgress(compared, total);
  } catch {
    // Error-isolated: a failing progress listener must not abort comparison.
  }
}

/**
 * Comparison Service for entity similarity calculation
 *
 * Stateless service that delegates to entity-specific strategies.
 * Uses dependency injection for testability.
 */
export class ComparisonService {
  /**
   * @param unifiedMatcher - Story 52.4 Phase 2: when provided, Contact pairs
   * are scored via `UnifiedDedupMatcher.scoreNormalized` (Fellegi-Sunter)
   * instead of `ContactDeduplicationStrategy.calculateSimilarityFromNormalized`.
   * Optional so existing callers/tests that construct `ComparisonService`
   * directly keep the legacy strategy-based scoring. Company pairs are NEVER
   * routed through the matcher — `CompanyDeduplicationStrategy` stays the
   * sole scorer for Company comparisons.
   */
  constructor(
    private readonly contactStrategy: ContactDeduplicationStrategy,
    private readonly companyStrategy: CompanyDeduplicationStrategy,
    private readonly unifiedMatcher?: UnifiedDedupMatcher
  ) {}

  /**
   * Scores a normalized pair, routing Contact pairs through the injected
   * `UnifiedDedupMatcher` (if present) and leaving Company pairs on their
   * existing strategy. The returned `SimilarityScore` shape is identical
   * either way, so callers (ClusteringService/DuplicateGroupBuilder/etc.)
   * are unaffected.
   */
  private scoreNormalizedPair(
    strategy: DeduplicationStrategy<Entity>,
    entity1: NormalizedEntity,
    entity2: NormalizedEntity,
    type: EntityType
  ): SimilarityScore {
    if (type === 'Contact' && this.unifiedMatcher) {
      return this.unifiedMatcher.scoreNormalized(entity1, entity2);
    }
    return strategy.calculateSimilarityFromNormalized(entity1, entity2);
  }

  /**
   * Compare two entities and return similarity score
   *
   * Both entities are expected to already be normalized (as produced by the
   * Preprocessing pipeline stage). Scoring reads `normalizedFields` directly
   * and never re-normalizes or regenerates hash-based dedupe keys.
   *
   * @param entity1 - First normalized entity
   * @param entity2 - Second normalized entity
   * @param type - Entity type ('Contact' or 'Company')
   * @returns ServiceResult with SimilarityScore or error
   *
   * @example
   * const result = service.compareEntities(contact1, contact2, 'Contact');
   * if (result.success && result.data.overall > 0.85) {
   *   console.log('Potential duplicate found');
   * }
   */
  compareEntities(
    entity1: NormalizedEntity,
    entity2: NormalizedEntity,
    type: EntityType
  ): ServiceResult<SimilarityScore> {
    try {
      // Get appropriate strategy for entity type
      const strategy = this.getStrategy(type);
      if (!strategy) {
        return {
          success: false,
          error: `Unsupported entity type: ${type}`,
          code: 400,
        };
      }

      if (!entity1.normalizedFields || !entity2.normalizedFields) {
        return {
          success: false,
          error: 'Missing normalized field data for comparison',
          code: 400,
        };
      }

      // Both entities were already normalized by the Preprocessing stage —
      // score them directly instead of re-normalizing (which would also
      // regenerate SHA-256 dedupe-key hashes never used by scoring).
      const score = this.scoreNormalizedPair(strategy, entity1, entity2, type);

      return {
        success: true,
        data: score,
        message: 'Entities compared successfully',
      };
    } catch (error) {
      return {
        success: false,
        error: `Comparison failed: ${error instanceof Error ? error.message : String(error)}`,
        code: 500,
      };
    }
  }

  /**
   * Compare multiple entity pairs in batch
   *
   * Processes pairs sequentially but with optimized error handling.
   * Continues processing on individual errors rather than failing entirely.
   * Yields to the event loop every `COMPARISON_YIELD_CHUNK_SIZE` pairs so a
   * large scan doesn't block IPC/the renderer for its entire duration.
   *
   * @param pairs - Array of entity pairs to compare
   * @param type - Entity type for all pairs
   * @param onProgress - PERF-02: called with (comparedSoFar, total) at each
   * yield boundary and once more when the batch finishes, so callers can
   * drive a determinate progress bar. Listener errors are swallowed.
   * @returns ServiceResult with array of ComparisonResult
   *
   * @example
   * const result = await service.batchCompare(candidatePairs, 'Contact');
   * const duplicates = result.data.filter(r => r.score.overall > 0.85);
   */

  async batchCompare(
    pairs: Array<[NormalizedEntity, NormalizedEntity]>,
    type: EntityType,
    onProgress?: (compared: number, total: number) => void
  ): Promise<ServiceResult<ComparisonResult[]>> {
    try {
      // Handle empty array
      if (pairs.length === 0) {
        return {
          success: true,
          data: [],
          message: 'No pairs to compare',
        };
      }

      // Get strategy once for batch
      const strategy = this.getStrategy(type);
      if (!strategy) {
        return {
          success: false,
          error: `Unsupported entity type: ${type}`,
          code: 400,
        };
      }

      // Compare all pairs
      const results: ComparisonResult[] = [];
      const errors: string[] = [];

      for (let i = 0; i < pairs.length; i++) {
        this.compareNormalizedPair(strategy, type, pairs[i], results, errors);

        const isLastPair = i === pairs.length - 1;
        if (!isLastPair && (i + 1) % COMPARISON_YIELD_CHUNK_SIZE === 0) {
          reportProgress(onProgress, i + 1, pairs.length);
          await new Promise<void>((resolve) => setImmediate(resolve));
        }
      }
      reportProgress(onProgress, pairs.length, pairs.length);

      // Return success even if some pairs failed
      // (better than failing entire batch)
      return {
        success: true,
        data: results,
        message: `Compared ${results.length}/${pairs.length} pairs`,
        ...(errors.length > 0 && {
          error: `${errors.length} pairs failed: ${errors.join('; ')}`,
        }),
      };
    } catch (error) {
      return {
        success: false,
        error: `Batch comparison failed: ${error instanceof Error ? error.message : String(error)}`,
        code: 500,
      };
    }
  }

  /**
   * Score a single pre-normalized pair, appending the result or the error.
   *
   * Already normalized by Preprocessing — never re-normalize (or regenerate
   * dedupe-key hashes) per pair here. Errors are collected, not thrown, so
   * one bad pair never fails the whole batch.
   */
  private compareNormalizedPair(
    strategy: DeduplicationStrategy<Entity>,
    type: EntityType,
    pair: [NormalizedEntity, NormalizedEntity],
    results: ComparisonResult[],
    errors: string[]
  ): void {
    try {
      const [entity1, entity2] = pair;

      if (!entity1.normalizedFields || !entity2.normalizedFields) {
        errors.push(
          `Pair (${pair[0].id}, ${pair[1].id}): Missing normalized field data`
        );
        return;
      }

      const score = this.scoreNormalizedPair(strategy, entity1, entity2, type);
      results.push({ pair, score });
    } catch (error) {
      errors.push(
        `Pair (${pair[0].id}, ${pair[1].id}): ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  /**
   * Get the appropriate strategy for an entity type
   *
   * @param type - Entity type
   * @returns Strategy instance or null if unsupported
   */
  private getStrategy(type: EntityType): DeduplicationStrategy<Entity> | null {
    switch (type) {
      case 'Contact':
        return this.contactStrategy;
      case 'Company':
        return this.companyStrategy;
      default:
        return null;
    }
  }
}
