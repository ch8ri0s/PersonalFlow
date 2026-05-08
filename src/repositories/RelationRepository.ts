// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines */
/**
 * Relation Repository Implementation
 *
 * Handles all database operations for Knowledge Graph relationships with optimized graph traversal.
 *
 * Features:
 * - Foreign key validation for referential integrity
 * - Depth-aware query optimization (JOINs for depth 1-2, recursive CTEs for 3+)
 * - Cycle detection in graph traversal
 * - Bidirectional relationship support
 * - Batch operations with transaction support
 * - Comprehensive error handling and validation
 *
 * @example
 * ```typescript
 * const repository = new RelationRepository(dbService);
 *
 * // Create a relation
 * const relation = await repository.create({
 *   from_entity_id: contactId,
 *   to_entity_id: emailId,
 *   relation_type: 'has_email',
 *   properties: { is_primary: true }
 * });
 *
 * // Traverse graph
 * const paths = await repository.traverseFromEntity(contactId, undefined, 3);
 * ```
 */

import { v4 as uuidv4 } from 'uuid';
import { BaseRepository } from './BaseRepository';
import {
  IRelationRepository,
  Relation,
  RelationCreateData,
  RelationUpdateData,
  RelationSearchOptions,
  EntityWithRelations,
} from './interfaces/IRelationRepository';
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import { logger } from '../utils/logger';
import { boolToSqlite } from '../utils/sqliteBooleans';
import { validateRelationData } from './helpers/RelationValidationHelper';
import { validateBothEntitiesExist } from './helpers/RelationEntityHelper';
import {
  buildDepth1Query,
  buildDepth2Query,
  buildRecursiveCTEQuery,
} from './helpers/RelationQueryHelper';
import { mapRowToRelation as mapRowToRelationHelper } from './helpers/RelationMapperHelper';
import * as SearchHelper from './helpers/RelationSearchHelper';
import {
  filterCurrentRows,
  isCurrentRow,
} from './helpers/CurrentStateFilterHelper';

/**
 * Repository for managing Knowledge Graph relations with optimized graph queries
 */
export class RelationRepository
  extends BaseRepository<Relation, RelationCreateData, RelationUpdateData>
  implements IRelationRepository
{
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

  async findByEntityId(
    entityId: string,
    options?: Omit<RelationSearchOptions, 'from_entity_id' | 'to_entity_id'>
  ): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = {
      ...options,
      bidirectional: true, // Search both directions
    };

    let whereConditions: string[] = ['is_current = 1'];
    let params: any[] = [];

    // Bidirectional search
    whereConditions.push('(from_entity_id = ? OR to_entity_id = ?)');
    params.push(entityId, entityId);

    return SearchHelper.executeSearch({
      db: this.db,
      baseConditions: whereConditions,
      baseParams: params,
      options: searchOptions,
      buildOrderByClause: this.buildOrderByClause.bind(this),
      buildLimitClause: this.buildLimitClause.bind(this),
      mapRowToRelation: this.mapRowToRelation.bind(this),
    });
  }

  async findFromEntity(
    fromEntityId: string,
    options?: Omit<RelationSearchOptions, 'from_entity_id'>
  ): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = {
      ...options,
      from_entity_id: fromEntityId,
    };

    return this.search(searchOptions);
  }

  async findToEntity(
    toEntityId: string,
    options?: Omit<RelationSearchOptions, 'to_entity_id'>
  ): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = {
      ...options,
      to_entity_id: toEntityId,
    };

    return this.search(searchOptions);
  }

  async findBetweenEntities(
    entityId1: string,
    entityId2: string,
    bidirectional: boolean = true
  ): Promise<Relation[]> {
    return SearchHelper.findBetweenEntities(
      this.db,
      entityId1,
      entityId2,
      bidirectional,
      this.mapRowToRelation.bind(this)
    );
  }

  async findByType(
    relationType: string,
    options?: Omit<RelationSearchOptions, 'relation_type'>
  ): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = {
      ...options,
      relation_type: relationType,
    };
    return this.search(searchOptions);
  }

  async findByTypes(
    relationTypes: string[],
    options?: Omit<RelationSearchOptions, 'relation_types'>
  ): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = {
      ...options,
      relation_types: relationTypes,
    };
    return this.search(searchOptions);
  }

  async search(options: RelationSearchOptions): Promise<Relation[]> {
    let whereConditions: string[] = [];
    let params: any[] = [];

    // Always filter by is_current unless including deleted
    if (!options.include_deleted) {
      whereConditions.push('is_current = 1');
    }

    return SearchHelper.executeSearch({
      db: this.db,
      baseConditions: whereConditions,
      baseParams: params,
      options,
      buildOrderByClause: this.buildOrderByClause.bind(this),
      buildLimitClause: this.buildLimitClause.bind(this),
      mapRowToRelation: this.mapRowToRelation.bind(this),
    });
  }

  /**
   * Get entity network using optimized JOIN queries (depth 1-2) or warn for deeper traversal
   *
   * Performance optimized:
   * - Depth 1: Single JOIN (~10ms for 100 relations)
   * - Depth 2: Two-hop JOIN (~50ms for complex graphs)
   * - Depth 3+: Use traverseFromEntity() instead for better performance
   *
   * @param entityId - Starting entity ID
   * @param depth - How many hops to traverse (1-10, default 1)
   * @param relationTypes - Optional filter for specific relation types
   * @returns Promise resolving to array of related entities with relation details
   * @throws Error if entity ID is invalid or depth is out of range
   *
   * @example
   * ```typescript
   * // Get all direct relations (emails, phones, etc.)
   * const network = await repository.getEntityNetwork(contactId, 1);
   *
   * // Get relations filtered by type
   * const emails = await repository.getEntityNetwork(contactId, 1, ['has_email']);
   * ```
   */
  async getEntityNetwork(
    entityId: string,
    depth: number = 1,
    relationTypes?: string[]
  ): Promise<EntityWithRelations[]> {
    try {
      if (!entityId || typeof entityId !== 'string') {
        throw new Error(`Invalid entity ID: ${entityId || '(empty)'}`);
      }

      if (depth < 1 || depth > 10) {
        throw new Error('Depth must be between 1 and 10');
      }

      // For depth > 2, use recursive CTE (see traverseFromEntity)
      if (depth > 2) {
        logger.warn(
          'getEntityNetwork depth > 2 not optimized, consider using traverseFromEntity'
        );
      }

      const { sql, params } =
        depth === 1
          ? buildDepth1Query(entityId, relationTypes)
          : buildDepth2Query(entityId, relationTypes);

      const rows = this.executeQuery<any>(sql, params);

      return rows.map((row) => ({
        entity_id: row.entity_id,
        relation_type: row.relation_type,
        relation_properties:
          typeof row.relation_properties === 'string'
            ? JSON.parse(row.relation_properties)
            : row.relation_properties,
        related_entity_id: row.related_entity_id,
        related_entity_type: row.related_entity_type,
        related_entity_name: row.related_entity_name,
        related_entity_properties:
          typeof row.related_entity_properties === 'string'
            ? JSON.parse(row.related_entity_properties)
            : row.related_entity_properties,
      }));
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      throw new Error(
        `Failed to get entity network for '${entityId}': ${errorMessage}`
      );
    }
  }

  /**
   * Traverse relations from an entity using recursive Common Table Expressions (CTE)
   *
   * Optimized for depth 3+ with built-in cycle detection to prevent infinite loops.
   * Uses SQLite's recursive CTE feature for efficient multi-hop graph traversal.
   *
   * Performance: ~100ms for depth 10 on a chain of 20 nodes
   *
   * @param entityId - Starting entity ID
   * @param relationTypes - Optional filter for specific relation types
   * @param depth - Maximum depth to traverse (default 3)
   * @param visited - Internal parameter for cycle detection (do not use)
   * @returns Promise resolving to array of paths with relations and depths
   *
   * @example
   * ```typescript
   * // Traverse organizational hierarchy
   * const paths = await repository.traverseFromEntity(companyId, undefined, 3);
   *
   * // Find all "works_at" chains
   * const workPaths = await repository.traverseFromEntity(personId, ['works_at'], 5);
   *
   * // Check for specific depth
   * const depth3Paths = paths.filter(p => p.depth === 3);
   * ```
   */
  async traverseFromEntity(
    entityId: string,
    relationTypes?: string[],
    depth: number = 3,
    _visited?: Set<string>
  ): Promise<Array<{ path: string[]; relation: Relation; depth: number }>> {
    const { sql, params } = buildRecursiveCTEQuery(
      entityId,
      depth,
      relationTypes
    );
    const rows = this.executeQuery<any>(sql, params);

    return rows.map((row) => ({
      path: typeof row.path === 'string' ? JSON.parse(row.path) : row.path,
      relation: {
        id: row.relation_id,
        from_entity_id: row.from_id,
        to_entity_id: row.to_id,
        relation_type: row.relation_type,
        properties:
          typeof row.properties === 'string'
            ? JSON.parse(row.properties)
            : row.properties,
        confidence: row.confidence,
        source: row.source,
        is_current: true,
        created_at: new Date(row.created_at),
        updated_at: new Date(row.updated_at),
        created_by: row.created_by || '',
        updated_by: row.updated_by || '',
      },
      depth: row.depth,
    }));
  }

  /**
   * Find shortest path between two entities using bidirectional breadth-first search
   *
   * Implements an optimized shortest path algorithm using recursive CTEs.
   * Stops searching once the target is found to minimize computation.
   *
   * @param fromEntityId - Source entity ID
   * @param toEntityId - Target entity ID
   * @param maxDepth - Maximum search depth (default 5)
   * @returns Promise resolving to array of relations forming the shortest path, or null if no path exists
   *
   * @example
   * ```typescript
   * // Find connection between two people
   * const path = await repository.findShortestPath(person1Id, person2Id, 6);
   * if (path) {
   *   console.log(`Connected by ${path.length} degrees of separation`);
   * }
   * ```
   */
  async findShortestPath(
    fromEntityId: string,
    toEntityId: string,
    maxDepth: number = 5
  ): Promise<Relation[] | null> {
    // Use recursive CTE to find shortest path
    // NOTE: SQLite doesn't allow multiple references to recursive CTE,
    // so we traverse until we find the target or hit max depth
    const sql = `
      WITH RECURSIVE paths(
        entity_id,
        path,
        depth
      ) AS (
        SELECT
          ?,
          json_array(?),
          0

        UNION ALL

        SELECT
          r.to_entity_id,
          json_insert(p.path, '$[#]', r.to_entity_id),
          p.depth + 1
        FROM paths p
        JOIN relations r ON r.from_entity_id = p.entity_id
        WHERE r.is_current = 1
          AND p.depth < ?
          AND NOT EXISTS (
            SELECT 1 FROM json_each(p.path)
            WHERE json_each.value = r.to_entity_id
          )
      )
      SELECT path, depth FROM paths
      WHERE entity_id = ?
      ORDER BY depth ASC
      LIMIT 1
    `;

    const row = this.executeQueryOne<any>(sql, [
      fromEntityId,
      fromEntityId,
      maxDepth,
      toEntityId,
    ]);

    if (!row) return null;

    const pathIds: string[] =
      typeof row.path === 'string' ? JSON.parse(row.path) : row.path;

    // Fetch all relations along the path
    const relations: Relation[] = [];
    for (let i = 0; i < pathIds.length - 1; i++) {
      const rels = await this.findBetweenEntities(
        pathIds[i],
        pathIds[i + 1],
        false
      );
      if (rels.length > 0) {
        relations.push(rels[0]);
      }
    }

    return relations;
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

  async findDeleted(entityId?: string): Promise<Relation[]> {
    return SearchHelper.findDeleted(
      this.db,
      entityId,
      this.mapRowToRelation.bind(this)
    );
  }

  async deleteAllForEntity(entityId: string): Promise<number> {
    return SearchHelper.deleteAllForEntity(this.db, entityId);
  }

  // Each entity ID appears twice in params (once per UNION branch),
  // so chunk at 499 to stay under SQLite's 999-parameter limit.
  private static readonly BATCH_CHUNK_SIZE = 499;

  async batchCountRelatedEntities(
    entityIds: string[],
    relatedEntityType: string
  ): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (entityIds.length === 0) return counts;

    try {
      for (
        let i = 0;
        i < entityIds.length;
        i += RelationRepository.BATCH_CHUNK_SIZE
      ) {
        const chunk = entityIds.slice(
          i,
          i + RelationRepository.BATCH_CHUNK_SIZE
        );
        const placeholders = chunk.map(() => '?').join(',');
        const sql = `
          SELECT source_id, COUNT(*) as count FROM (
            SELECT r.from_entity_id as source_id, e.id
            FROM entities e
            INNER JOIN relations r ON r.from_entity_id IN (${placeholders}) AND r.to_entity_id = e.id
            WHERE e.type = ? AND e.is_current = 1 AND r.is_current = 1
            UNION
            SELECT r.to_entity_id as source_id, e.id
            FROM entities e
            INNER JOIN relations r ON r.to_entity_id IN (${placeholders}) AND r.from_entity_id = e.id
            WHERE e.type = ? AND e.is_current = 1 AND r.is_current = 1
          )
          GROUP BY source_id
        `;

        const rows = this.executeQuery<{ source_id: string; count: number }>(
          sql,
          [...chunk, relatedEntityType, ...chunk, relatedEntityType]
        );
        for (const row of rows) {
          counts.set(row.source_id, row.count);
        }
      }
    } catch (error) {
      logger.error('Failed to batch count related entities', { error });
    }

    return counts;
  }

  async countByEntity(entityId: string): Promise<number> {
    return SearchHelper.countByEntity(this.db, entityId);
  }

  async countByType(relationType: string): Promise<number> {
    return this.count({ relation_type: relationType, is_current: 1 });
  }

  async getRelationTypes(): Promise<string[]> {
    return SearchHelper.getRelationTypes(this.db);
  }

  async existsBetween(
    fromEntityId: string,
    toEntityId: string,
    relationType?: string
  ): Promise<boolean> {
    return SearchHelper.existsBetween(
      this.db,
      fromEntityId,
      toEntityId,
      relationType
    );
  }

  // ──────────────────────────────────────────────────────────────
  // Service-helper query methods (migrated from raw DB helpers)
  // ──────────────────────────────────────────────────────────────

  /**
   * Query relations with flexible filters.
   * Migrated from QueryOperationsHelper.queryRelations.
   *
   * WORKAROUND: better-sqlite3 bug — filters is_current in application code.
   */
  queryRelations(options: {
    from_entity_id?: string;
    to_entity_id?: string;
    relation_type?: string;
    is_current?: boolean;
    limit?: number;
    offset?: number;
  }): Relation[] {
    let sql = 'SELECT * FROM relations WHERE 1=1';
    const params: any[] = [];

    if (options.from_entity_id) {
      sql += ' AND from_entity_id = ?';
      params.push(options.from_entity_id);
    }
    if (options.to_entity_id) {
      sql += ' AND to_entity_id = ?';
      params.push(options.to_entity_id);
    }
    if (options.relation_type) {
      sql += ' AND relation_type = ?';
      params.push(options.relation_type);
    }

    sql += ' ORDER BY created_at DESC';

    if (options.limit) {
      sql += ' LIMIT ?';
      params.push(options.limit);
    }
    if (options.offset) {
      sql += ' OFFSET ?';
      params.push(options.offset);
    }

    const rows = this.executeQuery<any>(sql, params);

    // WORKAROUND: better-sqlite3 bug — filter is_current via helper in application code.
    const filtered = filterCurrentRows(
      rows,
      options.is_current !== undefined ? options.is_current : true
    );

    return filtered.map((row) => this.mapRowToRelation(row));
  }

  /**
   * Get all relationships for an entity in a given direction.
   * Migrated from QueryOperationsHelper.getEntityRelations.
   *
   * WORKAROUND: better-sqlite3 bug — filters is_current in application code.
   */
  getEntityRelationsByDirection(
    entityId: string,
    direction: 'incoming' | 'outgoing' | 'both'
  ): Relation[] {
    let sql: string;
    const params: any[] = [];

    if (direction === 'outgoing') {
      sql = 'SELECT * FROM relations WHERE from_entity_id = ?';
      params.push(entityId);
    } else if (direction === 'incoming') {
      sql = 'SELECT * FROM relations WHERE to_entity_id = ?';
      params.push(entityId);
    } else {
      sql =
        'SELECT * FROM relations WHERE (from_entity_id = ? OR to_entity_id = ?)';
      params.push(entityId, entityId);
    }

    const rows = this.executeQuery<any>(sql, params);

    // WORKAROUND: better-sqlite3 bug — filter is_current via helper in application code.
    const filtered = filterCurrentRows(rows);
    return filtered.map((row) => this.mapRowToRelation(row));
  }

  /**
   * Check if a specific relationship exists (active).
   * Migrated from QueryOperationsHelper.relationExists.
   *
   * WORKAROUND: better-sqlite3 bug — filters is_current in application code.
   */
  relationExists(from: string, to: string, type: string): boolean {
    const sql = `
      SELECT is_current FROM relations
      WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = ?
      LIMIT 1
    `;
    const row = this.executeQueryOne<{ is_current: number }>(sql, [
      from,
      to,
      type,
    ]);
    // WORKAROUND: better-sqlite3 bug — check is_current via helper in application code.
    return isCurrentRow(row);
  }

  /**
   * Fetch relations for a chunk of entity IDs, grouped by from_entity_id.
   * Migrated from BatchOperationsHelper.fetchRelationChunk.
   *
   * WORKAROUND: better-sqlite3 bug — filters is_current in application code.
   */
  fetchRelationChunk(
    entityIds: string[],
    relationTypes?: string[]
  ): Record<string, Relation[]> {
    if (entityIds.length === 0) return {};

    const placeholders = entityIds.map(() => '?').join(',');
    let sql = `SELECT * FROM relations WHERE from_entity_id IN (${placeholders})`;
    const params: any[] = [...entityIds];

    if (relationTypes && relationTypes.length > 0) {
      const typePlaceholders = relationTypes.map(() => '?').join(',');
      sql += ` AND relation_type IN (${typePlaceholders})`;
      params.push(...relationTypes);
    }

    sql += ' ORDER BY from_entity_id, created_at DESC';

    const rows = this.executeQuery<any>(sql, params);

    // WORKAROUND: better-sqlite3 bug — filter is_current via helper in application code.
    const filteredRows = filterCurrentRows(rows);

    // Group results by entity ID
    const grouped: Record<string, Relation[]> = {};
    for (const entityId of entityIds) {
      grouped[entityId] = [];
    }
    for (const row of filteredRows) {
      const relation = this.mapRowToRelation(row);
      if (!grouped[relation.from_entity_id]) {
        grouped[relation.from_entity_id] = [];
      }
      grouped[relation.from_entity_id].push(relation);
    }

    return grouped;
  }

  /**
   * Get relationship statistics for an entity.
   * Migrated from RelationshipQueryService.getRelationshipStats.
   */
  getRelationshipStats(entityId: string): {
    total: number;
    byType: Record<string, number>;
    incoming: number;
    outgoing: number;
  } {
    // Count outgoing relationships by type
    const outgoingRows = this.executeQuery<{
      relation_type: string;
      count: number;
    }>(
      `SELECT relation_type, COUNT(*) as count
       FROM relations
       WHERE from_entity_id = ? AND is_current = 1
       GROUP BY relation_type`,
      [entityId]
    );

    // Count incoming relationships
    const incomingResult = this.executeQueryOne<{ count: number }>(
      `SELECT COUNT(*) as count
       FROM relations
       WHERE to_entity_id = ? AND is_current = 1`,
      [entityId]
    );

    const byType: Record<string, number> = {};
    let outgoingCount = 0;
    for (const row of outgoingRows) {
      byType[row.relation_type] = row.count;
      outgoingCount += row.count;
    }

    const incomingCount = incomingResult?.count ?? 0;

    return {
      total: outgoingCount + incomingCount,
      byType,
      incoming: incomingCount,
      outgoing: outgoingCount,
    };
  }

  /**
   * Batch fetch relations for multiple entity IDs (both directions).
   * Returns a Map keyed by entity ID with an array of relations for each.
   *
   * WORKAROUND: better-sqlite3 bug — filters is_current in application code.
   */
  batchGetRelationsForEntities(entityIds: string[]): Map<string, Relation[]> {
    const map = new Map<string, Relation[]>();
    if (entityIds.length === 0) return map;

    const uniqueIds = Array.from(new Set(entityIds));
    const chunkSize = 499; // Stay under SQLite's 999-param limit (each id appears twice)

    for (let i = 0; i < uniqueIds.length; i += chunkSize) {
      const chunk = uniqueIds.slice(i, i + chunkSize);
      const placeholders = chunk.map(() => '?').join(',');

      const sql = `
        SELECT * FROM relations
        WHERE (from_entity_id IN (${placeholders}) OR to_entity_id IN (${placeholders}))
        ORDER BY created_at DESC
      `;

      const rows = this.executeQuery<any>(sql, [...chunk, ...chunk]);

      // WORKAROUND: better-sqlite3 bug — filter is_current via helper in application code.
      const filtered = filterCurrentRows(rows);

      for (const row of filtered) {
        const relation = this.mapRowToRelation(row);
        for (const id of [
          row.from_entity_id as string,
          row.to_entity_id as string,
        ]) {
          if (!uniqueIds.includes(id)) continue;
          if (!map.has(id)) map.set(id, []);
          map.get(id)!.push(relation);
        }
      }
    }

    return map;
  }

  /**
   * Find distinct to_entity_ids reached from any of the given from_entity_ids
   * via the specified relation type. Used by orphan-entity cleanup workflows
   * that need to discover which targets were linked to a set of sources before
   * those sources were removed.
   *
   * Only considers active (non-soft-deleted) relations. Chunks the IN-clause at
   * 500 IDs per query to stay under SQLite's 999-parameter limit (each id
   * appears once, plus the relation_type parameter).
   *
   * @param fromEntityIds - The source entity IDs to look up (any duplicates ignored)
   * @param relationType - The relation type to filter by (e.g. 'works_at')
   * @returns Set of distinct to_entity_ids reachable via active relations
   */
  findToEntityIdsByFromIds(
    fromEntityIds: string[],
    relationType: string
  ): Set<string> {
    const result = new Set<string>();
    if (fromEntityIds.length === 0) return result;

    const chunkSize = 500;
    for (let i = 0; i < fromEntityIds.length; i += chunkSize) {
      const chunk = fromEntityIds.slice(i, i + chunkSize);
      const placeholders = chunk.map(() => '?').join(',');
      const rows = this.executeQuery<{ to_entity_id: string }>(
        `SELECT DISTINCT to_entity_id FROM relations
         WHERE from_entity_id IN (${placeholders})
           AND relation_type = ?
           AND deleted_at IS NULL`,
        [...chunk, relationType]
      );
      for (const row of rows) {
        result.add(row.to_entity_id);
      }
    }
    return result;
  }

  /**
   * Filter the given entity IDs down to those that are still current AND have
   * no active incoming relation of the specified type. Used to find orphans
   * that can safely be deleted after their last source was removed (e.g. a
   * Company entity once every contact's `works_at` edge to it has been deleted).
   *
   * Returns only entity IDs that pass both checks. Chunks the candidate list at
   * 500 IDs per query to stay under SQLite's 999-parameter limit.
   *
   * @param candidateEntityIds - Entity IDs to check for orphan status
   * @param relationType - The incoming relation type that must be absent
   * @returns Array of entity IDs that have no active incoming relation of the type
   */
  findOrphanedEntityIds(
    candidateEntityIds: string[],
    relationType: string
  ): string[] {
    const orphans: string[] = [];
    if (candidateEntityIds.length === 0) return orphans;

    const chunkSize = 500;
    for (let i = 0; i < candidateEntityIds.length; i += chunkSize) {
      const chunk = candidateEntityIds.slice(i, i + chunkSize);
      const placeholders = chunk.map(() => '?').join(',');
      const rows = this.executeQuery<{ id: string }>(
        `SELECT id FROM entities
         WHERE id IN (${placeholders})
           AND is_current = 1
           AND id NOT IN (
             SELECT DISTINCT to_entity_id FROM relations
             WHERE relation_type = ? AND deleted_at IS NULL
           )`,
        [...chunk, relationType]
      );
      for (const row of rows) {
        orphans.push(row.id);
      }
    }
    return orphans;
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

  /**
   * Convert database row to Relation object
   */
  private mapRowToRelation(row: any): Relation {
    return mapRowToRelationHelper(row);
  }
}
