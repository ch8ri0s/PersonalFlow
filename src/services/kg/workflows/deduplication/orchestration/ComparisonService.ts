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

import type { Entity, EntityType } from '../../../../../types/kg';
import type { ServiceResult } from '../../../../../utils/ServiceResultBuilder';
import type {
  DeduplicationStrategy,
  NormalizedEntity,
  SimilarityScore,
} from '../interfaces';
import type { ContactDeduplicationStrategy } from '../ContactDeduplicationStrategy';
import type { CompanyDeduplicationStrategy } from '../CompanyDeduplicationStrategy';
import type { ComparisonResult } from './DeduplicationOrchestrator.types';

// ComparisonResult is defined in DeduplicationOrchestrator.types (relocated to
// break an import cycle) and re-exported here for backward compatibility.
export type { ComparisonResult };

/**
 * Comparison Service for entity similarity calculation
 *
 * Stateless service that delegates to entity-specific strategies.
 * Uses dependency injection for testability.
 */
export class ComparisonService {
  constructor(
    private readonly contactStrategy: ContactDeduplicationStrategy,
    private readonly companyStrategy: CompanyDeduplicationStrategy
  ) {}

  /**
   * Compare two entities and return similarity score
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

      // Convert normalized entities back to Entity format for strategy
      const originalEntity1 = entity1.originalEntity;
      const originalEntity2 = entity2.originalEntity;

      // Ensure original entities exist
      if (!originalEntity1 || !originalEntity2) {
        return {
          success: false,
          error: 'Missing original entity data for comparison',
          code: 400,
        };
      }

      // Delegate similarity calculation to strategy
      const score = strategy.calculateSimilarity(
        originalEntity1,
        originalEntity2
      );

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
   *
   * @param pairs - Array of entity pairs to compare
   * @param type - Entity type for all pairs
   * @returns ServiceResult with array of ComparisonResult
   *
   * @example
   * const result = service.batchCompare(candidatePairs, 'Contact');
   * const duplicates = result.data.filter(r => r.score.overall > 0.85);
   */

  batchCompare(
    pairs: Array<[NormalizedEntity, NormalizedEntity]>,
    type: EntityType
  ): ServiceResult<ComparisonResult[]> {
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

      for (const pair of pairs) {
        try {
          const [entity1, entity2] = pair;

          // Ensure original entities exist
          if (!entity1.originalEntity || !entity2.originalEntity) {
            errors.push(
              `Pair (${pair[0].id}, ${pair[1].id}): Missing original entity data`
            );
            continue;
          }

          const score = strategy.calculateSimilarity(
            entity1.originalEntity,
            entity2.originalEntity
          );
          results.push({ pair, score });
        } catch (error) {
          // Log error but continue processing
          errors.push(
            `Pair (${pair[0].id}, ${pair[1].id}): ${error instanceof Error ? error.message : String(error)}`
          );
        }
      }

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
