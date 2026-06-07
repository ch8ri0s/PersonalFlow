// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity embedding sub-repository — owns embedding read/write +
 * status tracking + retry-eligibility queries against the
 * `entities` table. Composed by `EntityRepositoryFacade`. Phase 2.7
 * split.
 */

import { BaseEntitySliceRepository } from './BaseEntitySliceRepository';
import type { Entity } from '../../types/kg/entity.types';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { mapRowToEntity } from '../helpers/EntityMapperHelper';
import * as EmbeddingHelper from '../helpers/EntityEmbeddingHelper';

export class EntityEmbeddingRepository extends BaseEntitySliceRepository {
  constructor(db: IDatabaseAccess) {
    super(db, 'entities');
  }

  /** Synchronous embedding update for use within transactions */
  updateEmbeddingSync(id: string, embedding: Buffer): boolean {
    const sql = `
      UPDATE entities
      SET embedding = ?, updated_at = ?
      WHERE id = ? AND is_current = 1
    `;

    const result = this.executeStatement(sql, [
      embedding,
      new Date().toISOString(),
      id,
    ]);
    return result.changes > 0;
  }

  /**
   * Async wrapper for backwards compatibility
   */
  async updateEmbedding(id: string, embedding: Buffer): Promise<boolean> {
    return this.updateEmbeddingSync(id, embedding);
  }

  /**
   * Batch update embeddings within a single atomic transaction
   */
  async batchUpdateEmbeddings(
    updates: Array<{ id: string; embedding: Buffer }>
  ): Promise<number> {
    if (updates.length === 0) return 0;

    return this.transaction(() => {
      let totalUpdated = 0;

      for (const update of updates) {
        const success = this.updateEmbeddingSync(update.id, update.embedding);
        if (success) totalUpdated++;
      }

      return totalUpdated;
    });
  }

  /**
   * Update all embedding-related fields on an entity.
   * Used by TransformersService which sets model, version, dimensions, and timestamp.
   */
  updateEmbeddingFull(
    id: string,
    data: {
      embedding: Buffer;
      embeddingModel: string;
      embeddingVersion: string;
      embeddingDimensions: number;
    }
  ): boolean {
    const sql = `
      UPDATE entities
      SET embedding = ?,
          embedding_model = ?,
          embedding_version = ?,
          embedding_generated_at = CURRENT_TIMESTAMP,
          embedding_dimensions = ?,
          updated_at = ?
      WHERE id = ?
    `;
    const result = this.executeStatement(sql, [
      data.embedding,
      data.embeddingModel,
      data.embeddingVersion,
      data.embeddingDimensions,
      new Date().toISOString(),
      id,
    ]);
    return result.changes > 0;
  }

  /**
   * Find entities that have embeddings, returning raw embedding data.
   * Used by TransformersService.findSimilar() for vector comparison.
   */
  findWithEmbeddings(): Array<{
    id: string;
    embedding: Buffer;
    embedding_dimensions: number;
  }> {
    const sql = `
      SELECT id, embedding, embedding_dimensions
      FROM entities
      WHERE embedding IS NOT NULL AND is_current = 1
    `;
    return this.executeQuery<{
      id: string;
      embedding: Buffer;
      embedding_dimensions: number;
    }>(sql);
  }

  /**
   * Find entities lacking an embedding that are eligible for (re-)generation.
   * Excludes entities whose embedding_status is 'pending', 'ready', or
   * 'failed' so backfill loops (Story 45.5) are idempotent across app
   * restarts: pending = already enqueued, ready = somehow has a non-NULL
   * status without a BLOB (defensive), failed = exhausted retries (do not
   * retry storms on a broken model).
   */
  async findWithoutEmbeddings(
    type?: string,
    limit: number = 100
  ): Promise<Entity[]> {
    const whereConditions = [
      'is_current = 1',
      'embedding IS NULL',
      "(embedding_status IS NULL OR embedding_status NOT IN ('pending','ready','failed'))",
    ];
    const params: any[] = [];

    if (type) {
      whereConditions.push('type = ?');
      params.push(type);
    }

    const sql = `
      SELECT * FROM entities
      WHERE ${whereConditions.join(' AND ')}
      ORDER BY created_at ASC
      LIMIT ?
    `;

    params.push(limit);
    const rows = this.executeQuery<any>(sql, params);
    return rows.map((row) => mapRowToEntity(row));
  }

  /**
   * Find entities that need embeddings based on `embedding_status`
   * (NULL / 'none' / 'pending' / 'failed').
   *
   * Status-based counterpart to {@link findWithoutEmbeddings} (which is
   * BLOB-based: `embedding IS NULL`). Preserves the exact semantics of
   * the legacy EmbeddingService inline query that this consolidates:
   * filters on `deleted_at IS NULL` (NOT `is_current = 1`), selects only
   * id/type/properties, and orders by `created_at DESC`. When
   * `includeRetries` is false, only NULL/'none' rows are returned;
   * otherwise 'pending'/'failed' are included as well. 'ready' rows are
   * always excluded.
   */
  async findNeedingEmbeddings(
    options: {
      entityTypes?: string[];
      limit?: number;
      includeRetries?: boolean;
    } = {}
  ): Promise<Entity[]> {
    const {
      entityTypes = ['Contact', 'Company'],
      limit = 100,
      includeRetries = true,
    } = options;

    const statusCondition = includeRetries
      ? "embedding_status IS NULL OR embedding_status IN ('none', 'pending', 'failed')"
      : "embedding_status IS NULL OR embedding_status = 'none'";

    const typeCondition =
      entityTypes.length > 0
        ? `AND type IN (${entityTypes.map(() => '?').join(', ')})`
        : '';

    const sql = `
      SELECT id, type, properties
      FROM entities
      WHERE deleted_at IS NULL
        AND (${statusCondition})
        ${typeCondition}
      ORDER BY created_at DESC
      LIMIT ?
    `;

    const params =
      entityTypes.length > 0 ? [...entityTypes, limit] : [limit];
    const rows = this.executeQuery<any>(sql, params);

    return rows.map((row) => mapRowToEntity(row));
  }

  /**
   * Aggregate embedding coverage counts for the given entity types.
   *
   * Returns raw counts mapped from the snake_case SQL aliases to
   * camelCase (with_embeddings → withEmbeddings) per the SQL/service
   * boundary convention. Filters on `deleted_at IS NULL`. The derived
   * `coverage` percentage stays in the service layer.
   */
  async getEmbeddingCoverage(entityTypes: string[]): Promise<{
    total: number;
    withEmbeddings: number;
    pending: number;
    failed: number;
    none: number;
  }> {
    const typeCondition =
      entityTypes.length > 0
        ? `AND type IN (${entityTypes.map(() => '?').join(', ')})`
        : '';

    const sql = `
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN embedding_status = 'ready' THEN 1 ELSE 0 END) as with_embeddings,
        SUM(CASE WHEN embedding_status = 'pending' THEN 1 ELSE 0 END) as pending,
        SUM(CASE WHEN embedding_status = 'failed' THEN 1 ELSE 0 END) as failed,
        SUM(CASE WHEN embedding_status IS NULL OR embedding_status = 'none' THEN 1 ELSE 0 END) as none
      FROM entities
      WHERE deleted_at IS NULL
        ${typeCondition}
    `;

    const row =
      this.executeQueryOne<{
        total: number;
        with_embeddings: number;
        pending: number;
        failed: number;
        none: number;
      }>(sql, entityTypes.length > 0 ? [...entityTypes] : []) ?? {
        total: 0,
        with_embeddings: 0,
        pending: 0,
        failed: 0,
        none: 0,
      };

    return {
      total: row.total || 0,
      withEmbeddings: row.with_embeddings || 0,
      pending: row.pending || 0,
      failed: row.failed || 0,
      none: row.none || 0,
    };
  }

  /**
   * Update embedding status for an entity
   * Part of Phase 1B: Embedding status tracking
   */
  async updateEmbeddingStatus(
    id: string,
    status: 'none' | 'pending' | 'ready' | 'failed'
  ): Promise<boolean> {
    return EmbeddingHelper.updateEmbeddingStatus(this.db, id, status);
  }

  /**
   * Track embedding generation error
   * Part of Phase 1B: Error tracking and observability
   */
  async trackEmbeddingError(
    entityId: string,
    entityType: string,
    error: { message: string; stack?: string },
    attemptCount: number = 1
  ): Promise<void> {
    EmbeddingHelper.trackEmbeddingError(
      this.db,
      entityId,
      entityType,
      error,
      attemptCount
    );
  }

  /**
   * Get embedding metrics for monitoring
   * Part of Phase 1B: Observability
   */
  async getEmbeddingMetrics(): Promise<{
    totalGenerated: number;
    totalFailed: number;
    failureRate: number;
    pendingCount: number;
  }> {
    return EmbeddingHelper.getEmbeddingMetrics(this.db);
  }

  /**
   * Get entities with failed embeddings for retry
   * Part of Phase 1B: Retry mechanism
   */
  async getFailedEmbeddings(limit: number = 100): Promise<Entity[]> {
    return EmbeddingHelper.getFailedEmbeddings(
      this.db,
      mapRowToEntity.bind(this),
      limit
    );
  }
}
