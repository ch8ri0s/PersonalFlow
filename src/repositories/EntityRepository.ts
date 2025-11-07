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
import type { DatabaseService } from '../types/services';
import { logger } from '../utils/logger';
import { SecurityValidator } from '../utils/securityValidation';
import { ValidationError } from '../utils/errors';

export class EntityRepository
  extends BaseRepository<Entity, EntityCreateData, EntityUpdateData>
  implements IEntityRepository
{
  constructor(db: DatabaseService) {
    super(db, 'entities');
  }

  /**
   * Synchronous entity creation for use within transactions
   * This method should be used when creating entities within transaction boundaries
   */
  // eslint-disable-next-line complexity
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
      encrypted_properties: data.encrypted_properties,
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
        encrypted_properties, embedding,
        is_current, created_at, updated_at, created_by, updated_by
      ) VALUES (
        ?, ?, ?, ?, ?, ?,
        ?, ?,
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
      entity.encrypted_properties,
      entity.embedding,
      entity.is_current ? 1 : 0,
      entity.created_at.toISOString(),
      entity.updated_at.toISOString(),
      entity.created_by,
      entity.updated_by,
    ];

    this.executeStatement(sql, params);

    return entity;
  }

  /**
   * Async wrapper for entity creation (for backwards compatibility)
   */
  async create(data: EntityCreateData): Promise<Entity> {
    return this.createSync(data);
  }

  /**
   * Batch create entities within a single atomic transaction
   * All entities will be created or none will be created (atomicity guarantee)
   */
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
    return row ? this.mapRowToEntity(row) : null;
  }

  async findByIds(ids: string[]): Promise<Entity[]> {
    if (ids.length === 0) return [];

    const placeholders = ids.map(() => '?').join(', ');
    const sql = `
      SELECT * FROM entities
      WHERE id IN (${placeholders}) AND is_current = 1
    `;

    const rows = this.executeQuery<any>(sql, ids);
    return rows.map((row) => this.mapRowToEntity(row));
  }

  /**
   * Update entity with SQL injection protection
   * SECURITY: Uses allowlist validation for field names
   */
  async update(id: string, data: EntityUpdateData): Promise<Entity | null> {
    const existing = await this.findById(id);
    if (!existing) return null;

    // ✅ SECURITY: Allowlist of updateable fields
    const ALLOWED_FIELDS = new Set([
      'name',
      'properties',
      'confidence',
      'source',
      'encrypted_properties',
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
    let whereConditions: string[] = [];
    let params: any[] = [];

    // Always filter by is_current unless including deleted
    if (!options.include_deleted) {
      whereConditions.push('is_current = 1');
    }

    // Type filtering
    if (options.type) {
      whereConditions.push('type = ?');
      params.push(options.type);
    } else if (options.types && options.types.length > 0) {
      const placeholders = options.types.map(() => '?').join(', ');
      whereConditions.push(`type IN (${placeholders})`);
      params.push(...options.types);
    }

    // Confidence threshold
    if (options.confidence_threshold !== undefined) {
      whereConditions.push('confidence >= ?');
      params.push(options.confidence_threshold);
    }

    // Full-text search on name and properties
    if (options.query) {
      whereConditions.push('(name LIKE ? OR properties LIKE ?)');
      const searchPattern = `%${options.query}%`;
      params.push(searchPattern, searchPattern);
    }

    const whereClause =
      whereConditions.length > 0
        ? `WHERE ${whereConditions.join(' AND ')}`
        : '';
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

    return rows.map((row) => this.mapRowToEntity(row));
  }

  async findByProperty(
    key: string,
    value: any,
    type?: string
  ): Promise<Entity[]> {
    let whereConditions = ['is_current = 1', 'JSON_EXTRACT(properties, ?) = ?'];
    let params = [`$.${key}`, value];

    if (type) {
      whereConditions.push('type = ?');
      params.push(type);
    }

    const sql = `
      SELECT * FROM entities
      WHERE ${whereConditions.join(' AND ')}
    `;

    const rows = this.executeQuery<any>(sql, params);
    return rows.map((row) => this.mapRowToEntity(row));
  }

  async findByProperties(
    properties: Record<string, any>,
    type?: string
  ): Promise<Entity[]> {
    let whereConditions = ['is_current = 1'];
    let params: any[] = [];

    // Add JSON property conditions
    Object.entries(properties).forEach(([key, value]) => {
      whereConditions.push('JSON_EXTRACT(properties, ?) = ?');
      // Convert boolean to number for SQLite JSON comparison
      const sqlValue = typeof value === 'boolean' ? (value ? 1 : 0) : value;
      params.push(`$.${key}`, sqlValue);
    });

    if (type) {
      whereConditions.push('type = ?');
      params.push(type);
    }

    const sql = `
      SELECT * FROM entities
      WHERE ${whereConditions.join(' AND ')}
    `;

    const rows = this.executeQuery<any>(sql, params);
    return rows.map((row) => this.mapRowToEntity(row));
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
    const sql = `
      UPDATE entities
      SET is_current = 0, updated_at = ?
      WHERE id = ? AND is_current = 1
    `;

    const result = this.executeStatement(sql, [new Date().toISOString(), id]);
    return result.changes > 0;
  }

  async restore(id: string): Promise<boolean> {
    const sql = `
      UPDATE entities
      SET is_current = 1, updated_at = ?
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
    return rows.map((row) => this.mapRowToEntity(row));
  }

  async getVersions(id: string): Promise<Entity[]> {
    const sql = `
      SELECT * FROM entities
      WHERE id = ?
      ORDER BY created_at ASC
    `;

    const rows = this.executeQuery<any>(sql, [id]);
    return rows.map((row) => this.mapRowToEntity(row));
  }

  /**
   * Synchronous embedding update for use within transactions
   */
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

  async findWithoutEmbeddings(
    type?: string,
    limit: number = 100
  ): Promise<Entity[]> {
    let whereConditions = ['is_current = 1', 'embedding IS NULL'];
    let params: any[] = [];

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
    return rows.map((row) => this.mapRowToEntity(row));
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

  // eslint-disable-next-line complexity, sonarjs/cognitive-complexity
  async validateEntity(
    data: EntityCreateData | EntityUpdateData
  ): Promise<{ valid: boolean; errors: string[] }> {
    const errors: string[] = [];

    // Determine if this is create data (has type and name as requirements)
    const isCreateData = 'type' in data || 'name' in data;

    // Type validation (required for create, optional for update)
    if ('type' in data) {
      if (!data.type || typeof data.type !== 'string') {
        errors.push('Entity type is required and must be a string');
      }
    } else if (isCreateData && !('type' in data)) {
      // If it looks like create data but missing type
      errors.push('Entity type is required and must be a string');
    }

    // Name validation (required for create, optional for update)
    if ('name' in data) {
      if (!data.name || typeof data.name !== 'string') {
        errors.push('Entity name is required and must be a string');
      } else if (data.name.length > 255) {
        errors.push('Entity name must be 255 characters or less');
      }
    } else if (isCreateData && !('name' in data)) {
      // If it looks like create data but missing name
      errors.push('Entity name is required and must be a string');
    }

    // Properties validation
    if ('properties' in data) {
      if (!data.properties || typeof data.properties !== 'object') {
        errors.push('Entity properties must be an object');
      } else {
        try {
          JSON.stringify(data.properties);
        } catch {
          errors.push('Entity properties must be JSON serializable');
        }
      }
    }

    // Confidence validation
    if ('confidence' in data && data.confidence !== undefined) {
      if (
        typeof data.confidence !== 'number' ||
        data.confidence < 0 ||
        data.confidence > 1
      ) {
        errors.push('Confidence must be a number between 0 and 1');
      }
    }

    return {
      valid: errors.length === 0,
      errors,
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
    const sql = `
      UPDATE entities
      SET embedding_status = ?, updated_at = ?
      WHERE id = ? AND is_current = 1
    `;

    const result = this.executeStatement(sql, [
      status,
      new Date().toISOString(),
      id,
    ]);
    return result.changes > 0;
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
    // Check if error entry already exists
    const existingSql = `
      SELECT id, attempt_count FROM embeddings_errors
      WHERE entity_id = ?
    `;

    const existing = this.executeQueryOne<{
      id: string;
      attempt_count: number;
    }>(existingSql, [entityId]);

    if (existing) {
      // Update existing error entry
      const updateSql = `
        UPDATE embeddings_errors
        SET error_message = ?,
            error_stack = ?,
            attempt_count = ?,
            last_attempt_at = CURRENT_TIMESTAMP
        WHERE entity_id = ?
      `;

      this.executeStatement(updateSql, [
        error.message,
        error.stack || null,
        existing.attempt_count + 1,
        entityId,
      ]);
    } else {
      // Create new error entry
      const insertSql = `
        INSERT INTO embeddings_errors (
          id, entity_id, entity_type, error_message, error_stack,
          attempt_count, created_at, last_attempt_at
        ) VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      `;

      const errorId = uuidv4();
      this.executeStatement(insertSql, [
        errorId,
        entityId,
        entityType,
        error.message,
        error.stack || null,
        attemptCount,
      ]);
    }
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
    const sql = `
      SELECT
        COUNT(CASE WHEN embedding_status = 'ready' THEN 1 END) as ready_count,
        COUNT(CASE WHEN embedding_status = 'failed' THEN 1 END) as failed_count,
        COUNT(CASE WHEN embedding_status = 'pending' THEN 1 END) as pending_count
      FROM entities
      WHERE type IN ('Contact', 'Company', 'Email', 'Phone', 'Meeting', 'Note')
        AND is_current = 1
    `;

    const result = this.executeQueryOne<{
      ready_count: number;
      failed_count: number;
      pending_count: number;
    }>(sql);

    if (!result) {
      return {
        totalGenerated: 0,
        totalFailed: 0,
        failureRate: 0,
        pendingCount: 0,
      };
    }

    const totalGenerated = result.ready_count || 0;
    const totalFailed = result.failed_count || 0;
    const pendingCount = result.pending_count || 0;
    const total = totalGenerated + totalFailed;

    const failureRate = total > 0 ? (totalFailed / total) * 100 : 0;

    return {
      totalGenerated,
      totalFailed,
      failureRate: Math.round(failureRate * 100) / 100,
      pendingCount,
    };
  }

  /**
   * Get entities with failed embeddings for retry
   * Part of Phase 1B: Retry mechanism
   */
  async getFailedEmbeddings(limit: number = 100): Promise<Entity[]> {
    const sql = `
      SELECT e.*
      FROM entities e
      LEFT JOIN embeddings_errors ee ON e.id = ee.entity_id
      WHERE e.embedding_status = 'failed'
        AND e.is_current = 1
        AND e.type IN ('Contact', 'Company', 'Email', 'Phone', 'Meeting', 'Note')
      ORDER BY COALESCE(ee.attempt_count, 0) ASC, e.created_at DESC
      LIMIT ?
    `;

    const rows = this.executeQuery<any>(sql, [limit]);
    return rows.map((row) => this.mapRowToEntity(row));
  }

  /**
   * Convert database row to Entity object
   */
  private mapRowToEntity(row: any): Entity {
    return {
      id: row.id,
      type: row.type,
      name: row.name,
      properties:
        typeof row.properties === 'string'
          ? JSON.parse(row.properties)
          : row.properties,
      confidence: row.confidence,
      source: row.source,
      encrypted_properties: row.encrypted_properties,
      embedding: row.embedding,
      is_current: Boolean(row.is_current),
      created_at: new Date(row.created_at),
      updated_at: new Date(row.updated_at),
      created_by: row.created_by || '',
      updated_by: row.updated_by || '',
    };
  }
}
