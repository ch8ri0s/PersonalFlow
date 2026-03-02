// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity Embedding Service Interface
 *
 * Interface for embedding generation orchestration to avoid circular dependencies
 * between EntityService and EntityEmbeddingService.
 *
 * This interface defines the contract for embedding lifecycle management without
 * requiring direct imports of concrete implementations.
 */

import type { ServiceResult } from '../../../types/services';
import type { Entity, EntityType } from '../EntityService.types';

export interface EmbeddingGenerationResult {
  entityId: string;
  success: boolean;
  embeddingGenerated: boolean;
  error?: string;
}

/**
 * Interface for embedding generation orchestration
 */
export interface IEntityEmbeddingService {
  /**
   * Check if embedding generation is available
   */
  isAvailable(): boolean;

  /**
   * Determine if entity type should have embeddings
   */
  shouldGenerateEmbedding(entityType: EntityType): boolean;

  /**
   * Generate and store embedding for an entity (synchronous)
   *
   * @param entity - Entity to generate embedding for
   * @returns Result indicating success/failure
   */
  generateAndStoreEmbedding(
    entity: Entity
  ): Promise<ServiceResult<EmbeddingGenerationResult>>;

  /**
   * Queue embedding generation for background processing
   *
   * @param entity - Entity to generate embedding for
   * @param priority - Priority level (high/normal/low)
   */
  queueEmbeddingGeneration(
    entity: Entity,
    priority?: 'high' | 'normal' | 'low'
  ): Promise<void>;

  /**
   * Check if entity has searchable fields that changed
   *
   * @param oldEntity - Previous entity state
   * @param newProperties - New properties being updated
   * @returns True if searchable fields changed
   */
  hasSearchableFieldsChanged(
    oldEntity: Entity,
    newProperties: Record<string, any>
  ): boolean;

  /**
   * Get embedding queue statistics
   */
  getQueueStats(): {
    queueSize: number;
    isProcessing: boolean;
    isAvailable: boolean;
  };
}
