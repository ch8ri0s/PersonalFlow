// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity CRUD sub-repository — owns single-row lifecycle for the
 * `entities` table (createSync / create / createMany / findById /
 * findByIds / update / delete / softDelete / restore /
 * validateEntity). Composed by `EntityRepositoryFacade`. Phase 2.7
 * split of the legacy 726-LOC `EntityRepository`.
 */

import { v4 as uuidv4 } from 'uuid';
import { BaseRepository } from '../BaseRepository';
import type { Entity, EntityType } from '../../types/kg/entity.types';
import type {
  EntityCreateData,
  EntityUpdateData,
} from '../interfaces/IEntityRepository';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { boolToSqlite } from '../../utils/sqliteBooleans';
import { SecurityValidator } from '../../utils/securityValidation';
import { ValidationError } from '../../utils/errors';
import { mapRowToEntity } from '../helpers/EntityMapperHelper';
import * as ValidationHelper from '../helpers/EntityValidationHelper';

export class EntityCRUDRepository extends BaseRepository<
  Entity,
  EntityCreateData,
  EntityUpdateData
> {
  constructor(db: IDatabaseAccess) {
    super(db, 'entities');
  }

  /** Synchronous entity creation for use within transactions */
  private createSync(data: EntityCreateData): Entity {
    const id = uuidv4();
    const now = new Date();

    const nowIso = now.toISOString();
    const entity: Entity = {
      id,
      type: data.type as EntityType,
      name: data.name,
      properties: data.properties,
      confidence: data.confidence ?? 1,
      source: data.source ?? 'manual',
      embedding: data.embedding,
      is_current: 1,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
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
      entity.created_at!,
      entity.updated_at!,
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

  /**
   * Validate entity data for create or update operations
   * Delegates to ValidationHelper for reduced complexity
   */
  async validateEntity(
    data: EntityCreateData | EntityUpdateData
  ): Promise<{ valid: boolean; errors: string[] }> {
    return ValidationHelper.validateEntityData(data);
  }
}
