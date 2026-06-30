// SPDX-License-Identifier: EUPL-1.2
/**
 * Preprocessing Service (Phase 2.1)
 *
 * Handles entity normalization using appropriate deduplication strategies.
 * Part of the 5-stage entity resolution pipeline:
 * Stage 1: Preprocessing (this service) → Stage 2: Blocking → Stage 3: Comparison
 *
 * Responsibilities:
 * - Delegate normalization to entity-specific strategies
 * - Handle validation errors gracefully
 * - Provide batch processing optimization
 * - Return structured ServiceResult responses
 *
 * @module orchestration/PreprocessingService
 */

import type { Entity, EntityType } from '../../../../../types/kg';
import type { ServiceResult } from '../../../../../utils/ServiceResultBuilder';
import type { DeduplicationStrategy, NormalizedEntity } from '../interfaces';
import type { ContactDeduplicationStrategy } from '../ContactDeduplicationStrategy';
import type { CompanyDeduplicationStrategy } from '../CompanyDeduplicationStrategy';

/**
 * Preprocessing Service for entity normalization
 *
 * Stateless service that delegates to entity-specific strategies.
 * Uses dependency injection for testability.
 */
export class PreprocessingService {
  constructor(
    private readonly contactStrategy: ContactDeduplicationStrategy,
    private readonly companyStrategy: CompanyDeduplicationStrategy
  ) {}

  /**
   * Normalize a single entity using the appropriate strategy
   *
   * @param entity - Entity to normalize
   * @param type - Entity type ('Contact' or 'Company')
   * @returns ServiceResult with NormalizedEntity or error
   *
   * @example
   * const result = service.normalizeEntity(contact, 'Contact');
   * if (result.success) {
   *   console.log(result.data.normalizedFields);
   * }
   */
  normalizeEntity(
    entity: Entity,
    type: EntityType
  ): ServiceResult<NormalizedEntity> {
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

      // Delegate normalization to strategy
      const normalized = strategy.normalizeEntity(entity);

      return {
        success: true,
        data: normalized,
        message: 'Entity normalized successfully',
      };
    } catch (error) {
      return {
        success: false,
        error: `Normalization failed: ${error instanceof Error ? error.message : String(error)}`,
        code: 500,
      };
    }
  }

  /**
   * Batch normalize multiple entities
   *
   * Processes entities sequentially but with optimized error handling.
   * Continues processing on individual errors rather than failing entirely.
   *
   * @param entities - Array of entities to normalize
   * @param type - Entity type for all entities
   * @returns ServiceResult with array of NormalizedEntity
   *
   * @example
   * const result = service.batchNormalize(contacts, 'Contact');
   * if (result.success) {
   *   console.log(`Normalized ${result.data.length} contacts`);
   * }
   */
  batchNormalize(
    entities: Entity[],
    type: EntityType
  ): ServiceResult<NormalizedEntity[]> {
    try {
      // Handle empty array
      if (entities.length === 0) {
        return {
          success: true,
          data: [],
          message: 'No entities to normalize',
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

      // Normalize all entities
      const normalized: NormalizedEntity[] = [];
      const errors: string[] = [];

      for (const entity of entities) {
        try {
          const result = strategy.normalizeEntity(entity);
          normalized.push(result);
        } catch (error) {
          // Log error but continue processing
          errors.push(
            `Entity ${entity.id}: ${error instanceof Error ? error.message : String(error)}`
          );
        }
      }

      // Return success even if some entities failed
      // (better than failing entire batch)
      return {
        success: true,
        data: normalized,
        message: `Normalized ${normalized.length}/${entities.length} entities`,
        ...(errors.length > 0 && {
          error: `${errors.length} entities failed: ${errors.join('; ')}`,
        }),
      };
    } catch (error) {
      return {
        success: false,
        error: `Batch normalization failed: ${error instanceof Error ? error.message : String(error)}`,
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
