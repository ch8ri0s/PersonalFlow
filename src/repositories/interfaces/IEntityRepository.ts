// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity Repository Interface
 * Provides Knowledge Graph-specific operations for entities
 */

import { IRepository } from './IRepository';
import type { Entity } from '../../types/kg/entity.types';

export interface EntityData {
  id?: string;
  type: string;
  name: string;
  properties: Record<string, any>;
  confidence?: number;
  source?: string;
  embedding?: Buffer;
  created_by?: string;
  updated_by?: string;
}

export interface EntitySearchOptions {
  type?: string;
  types?: string[];
  query?: string;
  limit?: number;
  offset?: number;
  confidence_threshold?: number;
  include_deleted?: boolean;
  orderBy?: 'name' | 'type' | 'created_at' | 'updated_at' | 'confidence';
  orderDirection?: 'ASC' | 'DESC';
}

export interface EntityCreateData extends Omit<EntityData, 'id'> {
  // All fields from EntityData except id
}

export interface EntityUpdateData extends Partial<
  Omit<EntityData, 'id' | 'type'>
> {
  // Partial update data, cannot change id or type
}

export interface IEntityRepository extends IRepository<
  Entity,
  EntityCreateData,
  EntityUpdateData
> {
  /**
   * Find entities by type
   */
  findByType(
    type: string,
    options?: Omit<EntitySearchOptions, 'type'>
  ): Promise<Entity[]>;

  /**
   * Find entities by types
   */
  findByTypes(
    types: string[],
    options?: Omit<EntitySearchOptions, 'types'>
  ): Promise<Entity[]>;

  /**
   * Search entities with full-text search
   */
  search(options: EntitySearchOptions): Promise<Entity[]>;

  /**
   * Find entities by property values
   */
  findByProperty(key: string, value: any, type?: string): Promise<Entity[]>;

  /**
   * Find entities by multiple properties
   */
  findByProperties(
    properties: Record<string, any>,
    type?: string
  ): Promise<Entity[]>;

  /**
   * Find entities with embedding similarity search
   */
  findSimilar(
    embedding: Buffer,
    threshold?: number,
    limit?: number
  ): Promise<Array<Entity & { similarity: number }>>;

  /**
   * Soft delete entity (set is_current = false)
   */
  softDelete(id: string): Promise<boolean>;

  /**
   * Restore soft-deleted entity
   */
  restore(id: string): Promise<boolean>;

  /**
   * Find deleted entities
   */
  findDeleted(type?: string): Promise<Entity[]>;

  /**
   * Get entity versions/history
   */
  getVersions(id: string): Promise<Entity[]>;

  /**
   * Update entity embedding (BLOB only — does NOT update metadata columns).
   * Prefer updateEmbeddingFull for new code so provenance metadata is recorded.
   */
  updateEmbedding(id: string, embedding: Buffer): Promise<boolean>;

  /**
   * Update entity embedding plus all provenance metadata (model, version,
   * dimensions, generated_at). Used by Story 45.2's storeEmbeddingBuffer
   * helper so each persisted embedding carries its IEmbeddingProvider
   * metadata. Synchronous — wraps a single transactional UPDATE.
   */
  updateEmbeddingFull(
    id: string,
    data: {
      embedding: Buffer;
      embeddingModel: string;
      embeddingVersion: string;
      embeddingDimensions: number;
    }
  ): boolean;

  /**
   * Batch update embeddings
   */
  batchUpdateEmbeddings(
    updates: Array<{ id: string; embedding: Buffer }>
  ): Promise<number>;

  /**
   * Get entities without embeddings
   */
  findWithoutEmbeddings(type?: string, limit?: number): Promise<Entity[]>;

  /**
   * Find entities that need embeddings based on embedding_status
   * (NULL / 'none' / 'pending' / 'failed').
   *
   * Distinct from {@link findWithoutEmbeddings}, which is BLOB-based
   * (`embedding IS NULL`). This status-based query mirrors the legacy
   * EmbeddingService inline path: it filters on `deleted_at IS NULL`
   * (not `is_current = 1`), orders by `created_at DESC`, and selects
   * only id/type/properties. `includeRetries` controls whether
   * 'pending'/'failed' rows are eligible.
   */
  findNeedingEmbeddings(options?: {
    entityTypes?: string[];
    limit?: number;
    includeRetries?: boolean;
  }): Promise<Entity[]>;

  /**
   * Aggregate embedding coverage counts for the given entity types.
   *
   * Returns raw counts (camelCase) over rows with `deleted_at IS NULL`.
   * Distinct from {@link getEmbeddingMetrics}, which uses a fixed type
   * list and `is_current = 1`. The presentation `coverage` percentage
   * is derived in the service layer, not here.
   */
  getEmbeddingCoverage(entityTypes: string[]): Promise<{
    total: number;
    withEmbeddings: number;
    pending: number;
    failed: number;
    none: number;
  }>;

  /**
   * Count entities by type
   */
  countByType(type: string): Promise<number>;

  /**
   * Get all entity types
   */
  getEntityTypes(): Promise<string[]>;

  /**
   * Validate entity data before creation/update
   */
  validateEntity(
    data: EntityCreateData | EntityUpdateData
  ): Promise<{ valid: boolean; errors: string[] }>;

  /**
   * Update embedding status for an entity
   * @param id - Entity ID
   * @param status - Embedding status ('none' | 'pending' | 'ready' | 'failed')
   */
  updateEmbeddingStatus(
    id: string,
    status: 'none' | 'pending' | 'ready' | 'failed'
  ): Promise<boolean>;

  /**
   * Track embedding generation error
   * @param entityId - Entity ID
   * @param entityType - Entity type
   * @param error - Error details
   * @param attemptCount - Number of attempts made
   */
  trackEmbeddingError(
    entityId: string,
    entityType: string,
    error: { message: string; stack?: string },
    attemptCount?: number
  ): Promise<void>;

  /**
   * Get embedding metrics for monitoring
   */
  getEmbeddingMetrics(): Promise<{
    totalGenerated: number;
    totalFailed: number;
    failureRate: number;
    pendingCount: number;
  }>;

  /**
   * Get entities with failed embeddings for retry
   * @param limit - Maximum number of entities to return
   */
  getFailedEmbeddings(limit?: number): Promise<Entity[]>;
}
