// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines */
/**
 * Entity Repository Implementation
 * Handles all database operations for Knowledge Graph entities
 */

import { v4 as uuidv4 } from 'uuid';
import { BaseRepository } from './BaseRepository';
import {
  IEntityRepository,
  Entity,
  EntityCreateData,
  EntityUpdateData,
  EntitySearchOptions,
} from './interfaces/IEntityRepository';
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import { logger } from '../utils/logger';
import { boolToSqlite } from '../utils/sqliteBooleans';
import { SecurityValidator } from '../utils/securityValidation';
import { ValidationError } from '../utils/errors';
import * as EmbeddingHelper from './helpers/EntityEmbeddingHelper';
import * as ValidationHelper from './helpers/EntityValidationHelper';
import { mapRowToEntity } from './helpers/EntityMapperHelper';
import * as SearchHelper from './helpers/EntitySearchHelper';
import { filterCurrentRows } from './helpers/CurrentStateFilterHelper';

export class EntityRepository
  extends BaseRepository<Entity, EntityCreateData, EntityUpdateData>
  implements IEntityRepository
{
  constructor(db: IDatabaseAccess) {
    super(db, 'entities');
  }

  /** Synchronous entity creation for use within transactions */
  private createSync(data: EntityCreateData): Entity {
    const id = uuidv4();
    const now = new Date();

    const entity: Entity = {
      id,
      type: data.type,
      name: data.name,
      properties: data.properties,
      confidence: data.confidence ?? 1.0,
      source: data.source ?? 'manual',
      embedding: data.embedding,
      is_current: true,
      created_at: now,
      updated_at: now,
      created_by: data.created_by ?? '',
      updated_by: data.updated_by ?? '',
    };

    // Validate JSON fields before serialization
    try {
      if (entity.properties) {
        SecurityValidator.validateJSON(entity.properties, 'entity.properties');
      }
    } catch (error) {
      throw new ValidationError(
        `Invalid JSON data: ${error instanceof Error ? error.message : 'Unknown error'}`,
        { entity_id: entity.id }
      );
    }

    const sql = `
      INSERT INTO entities (
        id, type, name, properties, confidence, source,
        embedding,
        is_current, created_at, updated_at, created_by, updated_by
      ) VALUES (
        ?, ?, ?, ?, ?, ?,
        ?,
        ?, ?, ?, ?, ?
      )
    `;

    // Safely stringify JSON fields
    let propertiesJson: string;

    try {
      propertiesJson = JSON.stringify(entity.properties);
    } catch (error) {
      throw new ValidationError(
        `Failed to serialize entity data: ${error instanceof Error ? error.message : 'Unknown error'}`,
        { entity_id: entity.id }
      );
    }

    const params = [
      entity.id,
      entity.type,
      entity.name,
      propertiesJson,
      entity.confidence,
      entity.source,
      entity.embedding,
      boolToSqlite(entity.is_current),
      entity.created_at.toISOString(),
      entity.updated_at.toISOString(),
      entity.created_by,
      entity.updated_by,
    ];

    this.executeStatement(sql, params);

    return entity;
  }

  /** Async wrapper for entity creation (for backwards compatibility) */
  async create(data: EntityCreateData): Promise<Entity> {
    return this.createSync(data);
  }

  /** Batch create entities within a single atomic transaction */
  async createMany(data: EntityCreateData[]): Promise<Entity[]> {
    if (data.length === 0) return [];

    // Use synchronous transaction for proper atomicity
    return this.transactionBatch(
      data.map((item) => () => this.createSync(item))
    );
  }

  async findById(id: string): Promise<Entity | null> {
    const sql = `
      SELECT * FROM entities
      WHERE id = ? AND is_current = 1
    `;

    const row = this.executeQueryOne<any>(sql, [id]);
    return row ? mapRowToEntity(row) : null;
  }

  async findByIds(ids: string[]): Promise<Entity[]> {
    if (ids.length === 0) return [];

    const placeholders = ids.map(() => '?').join(', ');
    const sql = `
      SELECT * FROM entities
      WHERE id IN (${placeholders}) AND is_current = 1
    `;

    const rows = this.executeQuery<any>(sql, ids);
    return rows.map((row) => mapRowToEntity(row));
  }

  /** Update entity with SQL injection protection (uses allowlist validation) */
  async update(id: string, data: EntityUpdateData): Promise<Entity | null> {
    const existing = await this.findById(id);
    if (!existing) return null;

    // ✅ SECURITY: Allowlist of updateable fields
    const ALLOWED_FIELDS = new Set([
      'name',
      'properties',
      'confidence',
      'source',
      'embedding',
    ]);

    const updateFields = Object.keys(data).filter(
      (key) => data[key as keyof EntityUpdateData] !== undefined
    );

    if (updateFields.length === 0) return existing;

    // ✅ SECURITY: Validate all fields against allowlist
    for (const field of updateFields) {
      if (!ALLOWED_FIELDS.has(field)) {
        throw new Error(
          `Invalid field for update: ${field}. Only allowed fields can be updated.`
        );
      }
    }

    // Build SET clause with validated field names
    const setClause = updateFields
      .map((field) => {
        if (field === 'properties') {
          return `${field} = ?`;
        }
        return `${field} = ?`;
      })
      .join(', ');

    const updateParams = updateFields.map((field) => {
      const value = data[field as keyof EntityUpdateData];
      if (field === 'properties') {
        // Validate JSON before stringifying
        if (value !== null && value !== undefined) {
          try {
            SecurityValidator.validateJSON(value, field);
            return JSON.stringify(value);
          } catch (error) {
            throw new ValidationError(
              `Invalid JSON in field ${field}: ${error instanceof Error ? error.message : 'Unknown error'}`,
              { field, value }
            );
          }
        }
        return value;
      }
      return value;
    });

    const sql = `
      UPDATE entities
      SET ${setClause}, updated_at = ?
      WHERE id = ? AND is_current = 1
    `;

    const params = [...updateParams, new Date().toISOString(), id];
    const result = this.executeStatement(sql, params);

    if (result.changes > 0) {
      return this.findById(id);
    }

    return null;
  }

  async delete(id: string): Promise<boolean> {
    return this.softDelete(id);
  }

  async findByType(
    type: string,
    options?: Omit<EntitySearchOptions, 'type'>
  ): Promise<Entity[]> {
    const searchOptions: EntitySearchOptions = { ...options, type };
    return this.search(searchOptions);
  }

  async findByTypes(
    types: string[],
    options?: Omit<EntitySearchOptions, 'types'>
  ): Promise<Entity[]> {
    const searchOptions: EntitySearchOptions = { ...options, types };
    return this.search(searchOptions);
  }

  async search(options: EntitySearchOptions): Promise<Entity[]> {
    const { whereClause, params } = SearchHelper.buildSearchConditions(options);
    const orderByClause = this.buildOrderByClause(
      options.orderBy,
      options.orderDirection
    );
    const limitClause = this.buildLimitClause(options.limit, options.offset);

    const sql = `
      SELECT * FROM entities
      ${whereClause}
      ${orderByClause}
      ${limitClause.clause}
    `.trim();

    const allParams = [...params, ...limitClause.params];
    const rows = this.executeQuery<any>(sql, allParams);

    return rows.map((row) => mapRowToEntity(row));
  }

  async findByProperty(
    key: string,
    value: any,
    type?: string
  ): Promise<Entity[]> {
    const { whereClause, params } = SearchHelper.buildSinglePropertyConditions(
      key,
      value,
      type
    );
    const sql = `SELECT * FROM entities ${whereClause}`;
    const rows = this.executeQuery<any>(sql, params);
    return rows.map((row) => mapRowToEntity(row));
  }

  async findByProperties(
    properties: Record<string, any>,
    type?: string
  ): Promise<Entity[]> {
    const { whereClause, params } = SearchHelper.buildPropertyConditions(
      properties,
      type
    );
    const sql = `SELECT * FROM entities ${whereClause}`;
    const rows = this.executeQuery<any>(sql, params);
    return rows.map((row) => mapRowToEntity(row));
  }

  async findSimilar(
    _embedding: Buffer,
    _threshold: number = 0.7,
    _limit: number = 10
  ): Promise<Array<Entity & { similarity: number }>> {
    // Note: This is a placeholder for vector similarity search
    // In production, you'd use a proper vector database or SQLite vector extension
    logger.warn(
      'Vector similarity search not yet implemented - returning empty results'
    );
    return [];
  }

  async softDelete(id: string): Promise<boolean> {
    const now = new Date().toISOString();
    const sql = `
      UPDATE entities
      SET is_current = 0, deleted_at = ?, updated_at = ?
      WHERE id = ? AND is_current = 1
    `;

    const result = this.executeStatement(sql, [now, now, id]);
    return result.changes > 0;
  }

  async restore(id: string): Promise<boolean> {
    const sql = `
      UPDATE entities
      SET is_current = 1, deleted_at = NULL, updated_at = ?
      WHERE id = ? AND is_current = 0
    `;

    const result = this.executeStatement(sql, [new Date().toISOString(), id]);
    return result.changes > 0;
  }

  async findDeleted(type?: string): Promise<Entity[]> {
    let whereConditions = ['is_current = 0'];
    let params: any[] = [];

    if (type) {
      whereConditions.push('type = ?');
      params.push(type);
    }

    const sql = `
      SELECT * FROM entities
      WHERE ${whereConditions.join(' AND ')}
      ORDER BY updated_at DESC
    `;

    const rows = this.executeQuery<any>(sql, params);
    return rows.map((row) => mapRowToEntity(row));
  }

  async getVersions(id: string): Promise<Entity[]> {
    const sql = `
      SELECT * FROM entities
      WHERE id = ?
      ORDER BY created_at ASC
    `;

    const rows = this.executeQuery<any>(sql, [id]);
    return rows.map((row) => mapRowToEntity(row));
  }

  /**
   * Get all versions of an entity ordered by creation date (newest first).
   * Includes soft-deleted versions — used by EntityServiceFacade.getEntityHistory.
   */
  async getEntityHistory(id: string): Promise<Entity[]> {
    const sql = `
      SELECT * FROM entities
      WHERE id = ?
      ORDER BY created_at DESC
    `;

    const rows = this.executeQuery<any>(sql, [id]);
    return rows.map((row) => mapRowToEntity(row));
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

  async countByType(type: string): Promise<number> {
    return this.count({ type, is_current: 1 });
  }

  async getEntityTypes(): Promise<string[]> {
    const sql = `
      SELECT DISTINCT type FROM entities
      WHERE is_current = 1
      ORDER BY type
    `;

    const rows = this.executeQuery<{ type: string }>(sql);
    return rows.map((row) => row.type);
  }

  // ──────────────────────────────────────────────────────────────
  // Service-helper query methods (migrated from raw DB helpers)
  // ──────────────────────────────────────────────────────────────

  /**
   * Batch fetch entities by IDs with chunking.
   * Migrated from EntityBatchFetcher.batchGetEntities.
   *
   * WORKAROUND: better-sqlite3 bug — filters is_current in application code.
   */
  batchGetByIds(ids: string[]): Entity[] {
    if (ids.length === 0) return [];

    const uniqueIds = Array.from(new Set(ids));
    const chunkSize = 500;
    const allEntities: Entity[] = [];

    for (let i = 0; i < uniqueIds.length; i += chunkSize) {
      const chunk = uniqueIds.slice(i, i + chunkSize);
      const placeholders = chunk.map(() => '?').join(',');

      const rows = this.executeQuery<any>(
        `SELECT * FROM entities WHERE id IN (${placeholders})`,
        chunk
      );

      // WORKAROUND: better-sqlite3 bug — filter is_current via helper in application code.
      const activeRows = filterCurrentRows(rows);
      allEntities.push(...activeRows.map((row) => mapRowToEntity(row)));
    }

    return allEntities;
  }

  /**
   * Check if an entity exists and is active.
   * Migrated from RelationValidationHelper.verifyEntitiesExist (simplified).
   */
  entityExists(id: string): boolean {
    const sql = 'SELECT 1 FROM entities WHERE id = ? AND is_current = 1';
    const result = this.executeQueryOne(sql, [id]);
    return result !== null;
  }

  /**
   * Validate entity data for create or update operations
   * Delegates to ValidationHelper for reduced complexity
   */
  async validateEntity(
    data: EntityCreateData | EntityUpdateData
  ): Promise<{ valid: boolean; errors: string[] }> {
    return ValidationHelper.validateEntityData(data);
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

  /**
   * Get tag entities with usage counts (number of active tagged_with relations).
   * Used by tag:list handler.
   */
  getTagsWithUsageCount(options?: {
    sortBy?: 'usage_count' | 'name';
    order?: 'ASC' | 'DESC';
    limit?: number;
  }): Array<Entity & { usage_count: number }> {
    const sortBy = options?.sortBy === 'name' ? 'e.name' : 'usage_count';
    const order = options?.order === 'ASC' ? 'ASC' : 'DESC';
    const limit = options?.limit ?? 50;

    const sql = `
      SELECT e.id, e.type, e.name, e.properties, e.is_current,
             e.created_at, e.updated_at,
             COUNT(r.id) as usage_count
      FROM entities e
      LEFT JOIN relations r ON r.to_entity_id = e.id
        AND r.relation_type = 'tagged_with' AND r.is_current = 1
      WHERE e.type = 'Tag' AND e.is_current = 1
      GROUP BY e.id
      ORDER BY ${sortBy} ${order}
      LIMIT ?
    `;

    const rows = this.executeQuery<any>(sql, [limit]);
    return rows.map((row) => ({
      ...mapRowToEntity(row),
      usage_count: row.usage_count,
    }));
  }

  /**
   * Get unique tags from Contact/Company entities' properties.tags arrays.
   * Used by contact:getAvailableTags handler.
   */
  getAvailableTags(options?: { search?: string; limit?: number }): string[] {
    const limit = options?.limit ?? 50;
    const searchClause = options?.search
      ? 'AND LOWER(json_each.value) LIKE LOWER(?)'
      : '';
    const params: any[] = options?.search
      ? [`%${options.search}%`, limit]
      : [limit];

    const sql = `
      WITH extracted_tags AS (
        SELECT DISTINCT json_each.value as tag
        FROM entities,
             json_each(json_extract(entities.properties, '$.tags'))
        WHERE entities.type IN ('Contact', 'Company')
          AND entities.deleted_at IS NULL
          AND entities.is_current = 1
          AND json_valid(entities.properties)
          AND json_type(entities.properties, '$.tags') = 'array'
          AND json_each.value IS NOT NULL
          ${searchClause}
      )
      SELECT tag FROM extracted_tags
      ORDER BY tag ASC
      LIMIT ?
    `;

    const rows = this.executeQuery<{ tag: string }>(sql, params);
    return rows.map((row) => row.tag).filter(Boolean);
  }

  /**
   * Count total unique tags from Contact/Company entities.
   */
  getAvailableTagCount(search?: string): number {
    const searchClause = search
      ? 'AND LOWER(json_each.value) LIKE LOWER(?)'
      : '';
    const params = search ? [`%${search}%`] : [];

    const sql = `
      SELECT COUNT(DISTINCT json_each.value) as total
      FROM entities,
           json_each(json_extract(entities.properties, '$.tags'))
      WHERE entities.type IN ('Contact', 'Company')
        AND entities.deleted_at IS NULL
        AND entities.is_current = 1
        AND json_valid(entities.properties)
        AND json_type(entities.properties, '$.tags') = 'array'
        AND json_each.value IS NOT NULL
        ${searchClause}
    `;

    const result = this.executeQueryOne<{ total: number }>(sql, params);
    return result?.total ?? 0;
  }
}
