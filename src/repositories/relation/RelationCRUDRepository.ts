// SPDX-License-Identifier: EUPL-1.2
/**
 * Relation CRUD sub-repository — owns single-row lifecycle for the
 * `relations` table (create / createSync / createMany / findById /
 * findByIds / update / delete / softDelete / restore /
 * validateRelation). Composed by `RelationRepositoryFacade`.
 *
 * Phase 2.6 split — extracted verbatim from the monolithic
 * `RelationRepository` class. The legacy public name remains as a
 * one-line re-export shim, so existing import sites and the
 * `RepositoryManager` instantiation continue to resolve unchanged.
 */

import { v4 as uuidv4 } from 'uuid';
import { BaseRepository } from '../BaseRepository';
import type {
  Relation,
  RelationCreateData,
  RelationUpdateData,
} from '../interfaces/IRelationRepository';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { boolToSqlite } from '../../utils/sqliteBooleans';
import { validateRelationData } from '../helpers/RelationValidationHelper';
import { validateBothEntitiesExist } from '../helpers/RelationEntityHelper';
import { mapRowToRelation as mapRowToRelationHelper } from '../helpers/RelationMapperHelper';

export class RelationCRUDRepository extends BaseRepository<
  Relation,
  RelationCreateData,
  RelationUpdateData
> {
  constructor(db: IDatabaseAccess) {
    super(db, 'relations');
  }

  /**
   * Create a new relation between two entities with foreign key validation
   *
   * Validates that both entities exist before creating the relation to ensure referential integrity.
   *
   * @param data - Relation creation data including entity IDs and relation type
   * @returns Promise resolving to the created relation
   * @throws Error if validation fails or entities don't exist
   *
   * @example
   * ```typescript
   * const relation = await repository.create({
   *   from_entity_id: '123',
   *   to_entity_id: '456',
   *   relation_type: 'works_at',
   *   properties: { position: 'Engineer' },
   *   confidence: 0.95
   * });
   * ```
   */
  async create(data: RelationCreateData): Promise<Relation> {
    // ✅ VALIDATION: Check data validity
    const validation = validateRelationData(data);
    if (!validation.valid) {
      throw new Error(
        `Relation validation failed: ${validation.errors.join(', ')}`
      );
    }

    // ✅ FOREIGN KEY VALIDATION: Ensure both entities exist
    validateBothEntitiesExist(
      this.executeQueryOne.bind(this),
      data.from_entity_id,
      data.to_entity_id
    );

    const id = uuidv4();
    const now = new Date();

    const relation: Relation = {
      id,
      from_entity_id: data.from_entity_id,
      to_entity_id: data.to_entity_id,
      relation_type: data.relation_type,
      properties: data.properties ?? {},
      confidence: data.confidence ?? 1.0,
      source: data.source ?? 'manual',
      is_current: true,
      created_at: now,
      updated_at: now,
      created_by: data.created_by ?? '',
      updated_by: data.updated_by ?? '',
    };

    const sql = `
      INSERT INTO relations (
        id, from_entity_id, to_entity_id, relation_type, properties,
        confidence, source, is_current,
        created_at, updated_at, created_by, updated_by
      ) VALUES (
        ?, ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?
      )
    `;

    const params = [
      relation.id,
      relation.from_entity_id,
      relation.to_entity_id,
      relation.relation_type,
      JSON.stringify(relation.properties),
      relation.confidence,
      relation.source,
      boolToSqlite(relation.is_current),
      relation.created_at.toISOString(),
      relation.updated_at.toISOString(),
      relation.created_by,
      relation.updated_by,
    ];

    try {
      this.executeStatement(sql, params);
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to create relation: ${errorMessage}`);
    }

    return relation;
  }

  /**
   * Internal synchronous create method for use within transactions
   */
  private createSync(data: RelationCreateData): Relation {
    // ✅ VALIDATION: Check data validity
    const validation = validateRelationData(data);
    if (!validation.valid) {
      throw new Error(
        `Relation validation failed: ${validation.errors.join(', ')}`
      );
    }

    // ✅ FOREIGN KEY VALIDATION: Ensure both entities exist
    validateBothEntitiesExist(
      this.executeQueryOne.bind(this),
      data.from_entity_id,
      data.to_entity_id
    );

    const id = uuidv4();
    const now = new Date();

    const relation: Relation = {
      id,
      from_entity_id: data.from_entity_id,
      to_entity_id: data.to_entity_id,
      relation_type: data.relation_type,
      properties: data.properties ?? {},
      confidence: data.confidence ?? 1.0,
      source: data.source ?? 'manual',
      is_current: true,
      created_at: now,
      updated_at: now,
      created_by: data.created_by ?? '',
      updated_by: data.updated_by ?? '',
    };

    const sql = `
      INSERT INTO relations (
        id, from_entity_id, to_entity_id, relation_type, properties,
        confidence, source, is_current,
        created_at, updated_at, created_by, updated_by
      ) VALUES (
        ?, ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?
      )
    `;

    const params = [
      relation.id,
      relation.from_entity_id,
      relation.to_entity_id,
      relation.relation_type,
      JSON.stringify(relation.properties),
      relation.confidence,
      relation.source,
      boolToSqlite(relation.is_current),
      relation.created_at.toISOString(),
      relation.updated_at.toISOString(),
      relation.created_by,
      relation.updated_by,
    ];

    this.executeStatement(sql, params);
    return relation;
  }

  /**
   * Create multiple relations in a single transaction with automatic rollback on failure
   *
   * @param data - Array of relation creation data
   * @returns Promise resolving to array of created relations
   * @throws Error if any relation creation fails (transaction is rolled back)
   *
   * @example
   * ```typescript
   * const relations = await repository.createMany([
   *   { from_entity_id: contactId, to_entity_id: email1Id, relation_type: 'has_email' },
   *   { from_entity_id: contactId, to_entity_id: email2Id, relation_type: 'has_email' }
   * ]);
   * ```
   */
  async createMany(data: RelationCreateData[]): Promise<Relation[]> {
    if (data.length === 0) return [];

    try {
      return this.transaction(() => {
        const relations: Relation[] = [];

        for (const item of data) {
          const relation = this.createSync(item);
          relations.push(relation);
        }

        return relations;
      });
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to create multiple relations: ${errorMessage}`);
    }
  }

  async findById(id: string): Promise<Relation | null> {
    try {
      if (!id || typeof id !== 'string') {
        throw new Error(`Invalid relation ID: ${id || '(empty)'}`);
      }

      const sql = `
        SELECT * FROM relations
        WHERE id = ? AND is_current = 1
      `;

      const row = this.executeQueryOne<any>(sql, [id]);
      return row ? this.mapRowToRelation(row) : null;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to find relation by ID '${id}': ${errorMessage}`);
    }
  }

  async findByIds(ids: string[]): Promise<Relation[]> {
    if (ids.length === 0) return [];

    const placeholders = ids.map(() => '?').join(', ');
    const sql = `
      SELECT * FROM relations
      WHERE id IN (${placeholders}) AND is_current = 1
    `;

    const rows = this.executeQuery<any>(sql, ids);
    return rows.map((row) => this.mapRowToRelation(row));
  }

  async update(id: string, data: RelationUpdateData): Promise<Relation | null> {
    try {
      if (!id || typeof id !== 'string') {
        throw new Error(`Invalid relation ID: ${id || '(empty)'}`);
      }

      const existing = await this.findById(id);
      if (!existing) return null;

      // ✅ SECURITY: Allowlist of updateable fields
      const ALLOWED_FIELDS = new Set([
        'relation_type',
        'properties',
        'confidence',
        'source',
      ]);

      const updateFields = Object.keys(data).filter(
        (key) => data[key as keyof RelationUpdateData] !== undefined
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
        const value = data[field as keyof RelationUpdateData];
        if (field === 'properties') {
          return JSON.stringify(value);
        }
        return value;
      });

      const sql = `
        UPDATE relations
        SET ${setClause}, updated_at = ?
        WHERE id = ? AND is_current = 1
      `;

      const params = [...updateParams, new Date().toISOString(), id];
      const result = this.executeStatement(sql, params);

      if (result.changes > 0) {
        return this.findById(id);
      }

      return null;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to update relation '${id}': ${errorMessage}`);
    }
  }

  async delete(id: string): Promise<boolean> {
    return this.softDelete(id);
  }

  async softDelete(id: string): Promise<boolean> {
    const sql = `
      UPDATE relations
      SET is_current = 0, updated_at = ?
      WHERE id = ? AND is_current = 1
    `;

    const result = this.executeStatement(sql, [new Date().toISOString(), id]);
    return result.changes > 0;
  }

  async restore(id: string): Promise<boolean> {
    const sql = `
      UPDATE relations
      SET is_current = 1, updated_at = ?
      WHERE id = ? AND is_current = 0
    `;

    const result = this.executeStatement(sql, [new Date().toISOString(), id]);
    return result.changes > 0;
  }

  /**
   * Validate relation data before creation or update
   *
   * Performs comprehensive validation including:
   * - Required fields (from_entity_id, to_entity_id, relation_type for create)
   * - Type checking for all fields
   * - Confidence range validation (0-1)
   * - JSON serializability of properties
   *
   * @param data - Relation creation or update data to validate
   * @returns Promise resolving to validation result with errors array
   *
   * @example
   * ```typescript
   * const validation = await repository.validateRelation({
   *   from_entity_id: '123',
   *   to_entity_id: '456',
   *   relation_type: 'has_email'
   * });
   *
   * if (!validation.valid) {
   *   console.error('Validation errors:', validation.errors);
   * }
   * ```
   */
  async validateRelation(
    data: RelationCreateData | RelationUpdateData
  ): Promise<{ valid: boolean; errors: string[] }> {
    return validateRelationData(data);
  }

  private mapRowToRelation(row: any): Relation {
    return mapRowToRelationHelper(row);
  }
}
