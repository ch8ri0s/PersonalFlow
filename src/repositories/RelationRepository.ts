/**
 * Relation Repository Implementation
 * Handles all database operations for Knowledge Graph relationships
 * Includes optimized recursive CTE traversal for multi-hop queries
 */

import { v4 as uuidv4 } from 'uuid';
import { BaseRepository } from './BaseRepository';
import {
  IRelationRepository,
  Relation,
  RelationCreateData,
  RelationUpdateData,
  RelationSearchOptions,
  EntityWithRelations
} from './interfaces/IRelationRepository';
import type { DatabaseService } from '../types/services';
import { logger } from '../utils/logger';

export class RelationRepository extends BaseRepository<Relation, RelationCreateData, RelationUpdateData>
  implements IRelationRepository {

  constructor(db: DatabaseService) {
    super(db, 'relations');
  }

  // eslint-disable-next-line complexity
  async create(data: RelationCreateData): Promise<Relation> {
    // Validate the relation data
    const validation = await this.validateRelation(data);
    if (!validation.valid) {
      throw new Error(`Relation validation failed: ${validation.errors.join(', ')}`);
    }

    // Check if entities exist
    const fromExists = await this.entityExists(data.from_entity_id);
    const toExists = await this.entityExists(data.to_entity_id);

    if (!fromExists) {
      throw new Error(`Source entity not found: ${data.from_entity_id}`);
    }
    if (!toExists) {
      throw new Error(`Target entity not found: ${data.to_entity_id}`);
    }

    const id = uuidv4();
    const now = new Date();

    const relation: Relation = {
      id,
      from_entity_id: data.from_entity_id,
      to_entity_id: data.to_entity_id,
      type: data.type,
      properties: data.properties ?? {},
      confidence: data.confidence ?? 1.0,
      source: data.source ?? 'manual',
      source_metadata: data.source_metadata ?? {},
      is_current: true,
      created_at: now,
      updated_at: now,
      created_by: data.created_by ?? '',
      updated_by: data.updated_by ?? ''
    };

    const sql = `
      INSERT INTO relations (
        id, from_entity_id, to_entity_id, type, properties,
        confidence, source, source_metadata,
        is_current, created_at, updated_at, created_by, updated_by
      ) VALUES (
        ?, ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?, ?
      )
    `;

    const params = [
      relation.id,
      relation.from_entity_id,
      relation.to_entity_id,
      relation.type,
      JSON.stringify(relation.properties),
      relation.confidence,
      relation.source,
      JSON.stringify(relation.source_metadata),
      relation.is_current ? 1 : 0,
      relation.created_at.toISOString(),
      relation.updated_at.toISOString(),
      relation.created_by,
      relation.updated_by
    ];

    this.executeStatement(sql, params);

    return relation;
  }

  async createMany(data: RelationCreateData[]): Promise<Relation[]> {
    if (data.length === 0) return [];

    return this.transaction(async () => {
      const relations: Relation[] = [];

      for (const item of data) {
        const relation = await this.create(item);
        relations.push(relation);
      }

      return relations;
    });
  }

  async findById(id: string): Promise<Relation | null> {
    const sql = `
      SELECT * FROM relations
      WHERE id = ? AND is_current = 1
    `;

    const row = this.executeQueryOne<any>(sql, [id]);
    return row ? this.mapRowToRelation(row) : null;
  }

  async findByIds(ids: string[]): Promise<Relation[]> {
    if (ids.length === 0) return [];

    const placeholders = ids.map(() => '?').join(', ');
    const sql = `
      SELECT * FROM relations
      WHERE id IN (${placeholders}) AND is_current = 1
    `;

    const rows = this.executeQuery<any>(sql, ids);
    return rows.map(row => this.mapRowToRelation(row));
  }

  async update(id: string, data: RelationUpdateData): Promise<Relation | null> {
    const existing = await this.findById(id);
    if (!existing) return null;

    // ✅ SECURITY: Allowlist of updateable fields
    const ALLOWED_FIELDS = new Set([
      'type',
      'properties',
      'confidence',
      'source',
      'source_metadata',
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
        if (field === 'properties' || field === 'source_metadata') {
          return `${field} = ?`;
        }
        return `${field} = ?`;
      })
      .join(', ');

    const updateParams = updateFields.map((field) => {
      const value = data[field as keyof RelationUpdateData];
      if (field === 'properties' || field === 'source_metadata') {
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
  }

  async delete(id: string): Promise<boolean> {
    return this.softDelete(id);
  }

  async findByEntityId(entityId: string, options?: Omit<RelationSearchOptions, 'from_entity_id' | 'to_entity_id'>): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = {
      ...options,
      bidirectional: true // Search both directions
    };

    let whereConditions: string[] = ['is_current = 1'];
    let params: any[] = [];

    // Bidirectional search
    whereConditions.push('(from_entity_id = ? OR to_entity_id = ?)');
    params.push(entityId, entityId);

    return this.executeSearch(whereConditions, params, searchOptions);
  }

  async findFromEntity(fromEntityId: string, options?: Omit<RelationSearchOptions, 'from_entity_id'>): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = {
      ...options,
      from_entity_id: fromEntityId
    };

    return this.search(searchOptions);
  }

  async findToEntity(toEntityId: string, options?: Omit<RelationSearchOptions, 'to_entity_id'>): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = {
      ...options,
      to_entity_id: toEntityId
    };

    return this.search(searchOptions);
  }

  async findBetweenEntities(entityId1: string, entityId2: string, bidirectional: boolean = true): Promise<Relation[]> {
    let whereConditions = ['is_current = 1'];
    let params: any[] = [];

    if (bidirectional) {
      whereConditions.push(
        '((from_entity_id = ? AND to_entity_id = ?) OR (from_entity_id = ? AND to_entity_id = ?))'
      );
      params.push(entityId1, entityId2, entityId2, entityId1);
    } else {
      whereConditions.push('from_entity_id = ? AND to_entity_id = ?');
      params.push(entityId1, entityId2);
    }

    const sql = `
      SELECT * FROM relations
      WHERE ${whereConditions.join(' AND ')}
      ORDER BY created_at DESC
    `;

    const rows = this.executeQuery<any>(sql, params);
    return rows.map(row => this.mapRowToRelation(row));
  }

  async findByType(type: string, options?: Omit<RelationSearchOptions, 'type'>): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = { ...options, type };
    return this.search(searchOptions);
  }

  async findByTypes(types: string[], options?: Omit<RelationSearchOptions, 'types'>): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = { ...options, types };
    return this.search(searchOptions);
  }

  async search(options: RelationSearchOptions): Promise<Relation[]> {
    let whereConditions: string[] = [];
    let params: any[] = [];

    // Always filter by is_current unless including deleted
    if (!options.include_deleted) {
      whereConditions.push('is_current = 1');
    }

    return this.executeSearch(whereConditions, params, options);
  }

  /**
   * Helper method to execute search with common logic
   */
  private executeSearch(
    baseConditions: string[],
    baseParams: any[],
    options: RelationSearchOptions
  ): Relation[]  {
    const whereConditions = [...baseConditions];
    const params = [...baseParams];

    // From entity filter
    if (options.from_entity_id) {
      whereConditions.push('from_entity_id = ?');
      params.push(options.from_entity_id);
    }

    // To entity filter
    if (options.to_entity_id) {
      whereConditions.push('to_entity_id = ?');
      params.push(options.to_entity_id);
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

    const whereClause = whereConditions.length > 0 ? `WHERE ${whereConditions.join(' AND ')}` : '';
    const orderByClause = this.buildOrderByClause(options.orderBy, options.orderDirection);
    const limitClause = this.buildLimitClause(options.limit, options.offset);

    const sql = `
      SELECT * FROM relations
      ${whereClause}
      ${orderByClause}
      ${limitClause.clause}
    `.trim();

    const allParams = [...params, ...limitClause.params];
    const rows = this.executeQuery<any>(sql, allParams);

    return rows.map(row => this.mapRowToRelation(row));
  }

  /**
   * Get entity network using optimized JOIN query
   * Much faster than recursive CTE for depth 1-2
   */
  async getEntityNetwork(
    entityId: string,
    depth: number = 1,
    relationTypes?: string[]
  ): Promise<EntityWithRelations[]> {
    // For depth > 2, use recursive CTE (see traverseFromEntity)
    if (depth > 2) {
      logger.warn('getEntityNetwork depth > 2 not optimized, consider using traverseFromEntity');
    }

    let sql: string;
    let params: any[] = [entityId];

    if (depth === 1) {
      // Single JOIN - very fast
      sql = `
        SELECT
          r.from_entity_id as entity_id,
          r.type as relation_type,
          r.properties as relation_properties,
          e.id as related_entity_id,
          e.type as related_entity_type,
          e.name as related_entity_name,
          e.properties as related_entity_properties
        FROM relations r
        JOIN entities e ON r.to_entity_id = e.id
        WHERE r.from_entity_id = ?
          AND r.is_current = 1
          AND e.is_current = 1
      `;

      if (relationTypes && relationTypes.length > 0) {
        const placeholders = relationTypes.map(() => '?').join(', ');
        sql += ` AND r.type IN (${placeholders})`;
        params.push(...relationTypes);
      }

      sql += ' ORDER BY r.created_at DESC';
    } else {
      // Depth 2: Two-hop JOIN
      sql = `
        SELECT
          r1.from_entity_id as entity_id,
          r1.type || ' -> ' || r2.type as relation_type,
          json_object('hop1', r1.properties, 'hop2', r2.properties) as relation_properties,
          e2.id as related_entity_id,
          e2.type as related_entity_type,
          e2.name as related_entity_name,
          e2.properties as related_entity_properties
        FROM relations r1
        JOIN entities e1 ON r1.to_entity_id = e1.id
        JOIN relations r2 ON e1.id = r2.from_entity_id
        JOIN entities e2 ON r2.to_entity_id = e2.id
        WHERE r1.from_entity_id = ?
          AND r1.is_current = 1
          AND e1.is_current = 1
          AND r2.is_current = 1
          AND e2.is_current = 1
      `;

      if (relationTypes && relationTypes.length > 0) {
        const placeholders = relationTypes.map(() => '?').join(', ');
        sql += ` AND (r1.type IN (${placeholders}) OR r2.type IN (${placeholders}))`;
        params.push(...relationTypes, ...relationTypes);
      }

      sql += ' ORDER BY r1.created_at DESC, r2.created_at DESC';
    }

    const rows = this.executeQuery<any>(sql, params);

    return rows.map(row => ({
      entity_id: row.entity_id,
      relation_type: row.relation_type,
      relation_properties: typeof row.relation_properties === 'string'
        ? JSON.parse(row.relation_properties)
        : row.relation_properties,
      related_entity_id: row.related_entity_id,
      related_entity_type: row.related_entity_type,
      related_entity_name: row.related_entity_name,
      related_entity_properties: typeof row.related_entity_properties === 'string'
        ? JSON.parse(row.related_entity_properties)
        : row.related_entity_properties
    }));
  }

  /**
   * Traverse relations from an entity using recursive CTE
   * Optimized for depth 3+ with cycle detection
   */
  async traverseFromEntity(
    entityId: string,
    relationTypes?: string[],
    depth: number = 3,
    visited?: Set<string>
  ): Promise<Array<{ path: string[]; relation: Relation; depth: number }>> {
    // Use recursive CTE for efficient multi-hop traversal
    let sql = `
      WITH RECURSIVE network(
        relation_id,
        from_id,
        to_id,
        type,
        properties,
        confidence,
        source,
        path,
        depth
      ) AS (
        -- Base case: direct relations from starting entity
        SELECT
          r.id,
          r.from_entity_id,
          r.to_entity_id,
          r.type,
          r.properties,
          r.confidence,
          r.source,
          json_array(r.from_entity_id, r.to_entity_id) as path,
          1 as depth
        FROM relations r
        WHERE r.from_entity_id = ?
          AND r.is_current = 1
    `;

    const params: any[] = [entityId];

    if (relationTypes && relationTypes.length > 0) {
      const placeholders = relationTypes.map(() => '?').join(', ');
      sql += ` AND r.type IN (${placeholders})`;
      params.push(...relationTypes);
    }

    sql += `
        UNION ALL

        -- Recursive case: follow relations
        SELECT
          r.id,
          r.from_entity_id,
          r.to_entity_id,
          r.type,
          r.properties,
          r.confidence,
          r.source,
          json_insert(n.path, '$[#]', r.to_entity_id) as path,
          n.depth + 1
        FROM relations r
        JOIN network n ON r.from_entity_id = n.to_id
        WHERE r.is_current = 1
          AND n.depth < ?
          -- Cycle detection: ensure we don't revisit nodes
          AND NOT EXISTS (
            SELECT 1 FROM json_each(n.path)
            WHERE json_each.value = r.to_entity_id
          )
    `;

    params.push(depth);

    if (relationTypes && relationTypes.length > 0) {
      const placeholders = relationTypes.map(() => '?').join(', ');
      sql += ` AND r.type IN (${placeholders})`;
      params.push(...relationTypes);
    }

    sql += `
      )
      SELECT * FROM network
      ORDER BY depth ASC, from_id ASC
    `;

    const rows = this.executeQuery<any>(sql, params);

    return rows.map(row => ({
      path: typeof row.path === 'string' ? JSON.parse(row.path) : row.path,
      relation: {
        id: row.relation_id,
        from_entity_id: row.from_id,
        to_entity_id: row.to_id,
        type: row.type,
        properties: typeof row.properties === 'string' ? JSON.parse(row.properties) : row.properties,
        confidence: row.confidence,
        source: row.source,
        source_metadata: {},
        is_current: true,
        created_at: new Date(),
        updated_at: new Date(),
        created_by: '',
        updated_by: ''
      },
      depth: row.depth
    }));
  }

  /**
   * Find shortest path between two entities using bidirectional BFS
   * Optimized with recursive CTE
   */
  async findShortestPath(
    fromEntityId: string,
    toEntityId: string,
    maxDepth: number = 5
  ): Promise<Relation[] | null> {
    // Use recursive CTE to find shortest path
    const sql = `
      WITH RECURSIVE paths(
        entity_id,
        path,
        depth
      ) AS (
        -- Base case: start from source entity
        SELECT
          ?,
          json_array(?),
          0

        UNION ALL

        -- Recursive case: expand path
        SELECT
          r.to_entity_id,
          json_insert(p.path, '$[#]', r.to_entity_id),
          p.depth + 1
        FROM paths p
        JOIN relations r ON r.from_entity_id = p.entity_id
        WHERE r.is_current = 1
          AND p.depth < ?
          -- Cycle detection
          AND NOT EXISTS (
            SELECT 1 FROM json_each(p.path)
            WHERE json_each.value = r.to_entity_id
          )
          -- Stop when we find target
          AND NOT EXISTS (
            SELECT 1 FROM paths found
            WHERE found.entity_id = ?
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
      toEntityId
    ]);

    if (!row) return null;

    const pathIds: string[] = typeof row.path === 'string' ? JSON.parse(row.path) : row.path;

    // Fetch all relations along the path
    const relations: Relation[] = [];
    for (let i = 0; i < pathIds.length - 1; i++) {
      const rels = await this.findBetweenEntities(pathIds[i], pathIds[i + 1], false);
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
    let whereConditions = ['is_current = 0'];
    let params: any[] = [];

    if (entityId) {
      whereConditions.push('(from_entity_id = ? OR to_entity_id = ?)');
      params.push(entityId, entityId);
    }

    const sql = `
      SELECT * FROM relations
      WHERE ${whereConditions.join(' AND ')}
      ORDER BY updated_at DESC
    `;

    const rows = this.executeQuery<any>(sql, params);
    return rows.map(row => this.mapRowToRelation(row));
  }

  async deleteAllForEntity(entityId: string): Promise<number> {
    const sql = `
      UPDATE relations
      SET is_current = 0, updated_at = ?
      WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1
    `;

    const result = this.executeStatement(sql, [new Date().toISOString(), entityId, entityId]);
    return result.changes;
  }

  async countByEntity(entityId: string): Promise<number> {
    const sql = `
      SELECT COUNT(*) as count FROM relations
      WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1
    `;

    const result = this.executeQueryOne<{ count: number }>(sql, [entityId, entityId]);
    return result?.count || 0;
  }

  async countByType(type: string): Promise<number> {
    return this.count({ type, is_current: 1 });
  }

  async getRelationTypes(): Promise<string[]> {
    const sql = `
      SELECT DISTINCT type FROM relations
      WHERE is_current = 1
      ORDER BY type
    `;

    const rows = this.executeQuery<{ type: string }>(sql);
    return rows.map(row => row.type);
  }

  async existsBetween(fromEntityId: string, toEntityId: string, type?: string): Promise<boolean> {
    let whereConditions = ['from_entity_id = ?', 'to_entity_id = ?', 'is_current = 1'];
    let params = [fromEntityId, toEntityId];

    if (type) {
      whereConditions.push('type = ?');
      params.push(type);
    }

    const sql = `
      SELECT 1 FROM relations
      WHERE ${whereConditions.join(' AND ')}
      LIMIT 1
    `;

    const result = this.executeQueryOne(sql, params);
    return result !== null;
  }

  // eslint-disable-next-line sonarjs/cognitive-complexity
  async validateRelation(data: RelationCreateData | RelationUpdateData): Promise<{ valid: boolean; errors: string[] }> {
    const errors: string[] = [];

    // UUID format validation
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    // Determine if this is create data
    const isCreateData = 'from_entity_id' in data && 'to_entity_id' in data;

    // From entity validation (required for create)
    if ('from_entity_id' in data) {
      if (!data.from_entity_id || !uuidRegex.test(data.from_entity_id)) {
        errors.push('from_entity_id must be a valid UUID');
      }
    } else if (isCreateData) {
      errors.push('from_entity_id is required and must be a valid UUID');
    }

    // To entity validation (required for create)
    if ('to_entity_id' in data) {
      if (!data.to_entity_id || !uuidRegex.test(data.to_entity_id)) {
        errors.push('to_entity_id must be a valid UUID');
      }
    } else if (isCreateData) {
      errors.push('to_entity_id is required and must be a valid UUID');
    }

    // Prevent self-referential relations
    if ('from_entity_id' in data && 'to_entity_id' in data) {
      if (data.from_entity_id === data.to_entity_id) {
        errors.push('Cannot create self-referential relation');
      }
    }

    // Type validation (required for create)
    if ('type' in data) {
      if (!data.type || typeof data.type !== 'string') {
        errors.push('Relation type is required and must be a string');
      } else if (data.type.length > 255) {
        errors.push('Relation type must be 255 characters or less');
      }
    } else if (isCreateData) {
      errors.push('Relation type is required and must be a string');
    }

    // Properties validation
    if ('properties' in data && data.properties !== undefined) {
      if (typeof data.properties !== 'object') {
        errors.push('Properties must be an object');
      } else {
        try {
          JSON.stringify(data.properties);
        } catch {
          errors.push('Properties must be JSON serializable');
        }
      }
    }

    // Source metadata validation
    if ('source_metadata' in data && data.source_metadata !== undefined) {
      if (typeof data.source_metadata !== 'object') {
        errors.push('Source metadata must be an object');
      } else {
        try {
          JSON.stringify(data.source_metadata);
        } catch {
          errors.push('Source metadata must be JSON serializable');
        }
      }
    }

    // Confidence validation
    if ('confidence' in data && data.confidence !== undefined) {
      if (typeof data.confidence !== 'number' || data.confidence < 0 || data.confidence > 1) {
        errors.push('Confidence must be a number between 0 and 1');
      }
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  /**
   * Helper to check if entity exists
   */
  private async entityExists(entityId: string): Promise<boolean> {
    const sql = `SELECT 1 FROM entities WHERE id = ? AND is_current = 1 AND deleted_at IS NULL LIMIT 1`;
    const result = this.executeQueryOne(sql, [entityId]);
    return result !== null;
  }

  /**
   * Convert database row to Relation object
   */
  private mapRowToRelation(row: any): Relation {
    return {
      id: row.id,
      from_entity_id: row.from_entity_id,
      to_entity_id: row.to_entity_id,
      type: row.type,
      properties: typeof row.properties === 'string' ? JSON.parse(row.properties) : row.properties || {},
      confidence: row.confidence,
      source: row.source,
      source_metadata: typeof row.source_metadata === 'string'
        ? JSON.parse(row.source_metadata)
        : row.source_metadata || {},
      is_current: Boolean(row.is_current),
      created_at: new Date(row.created_at),
      updated_at: new Date(row.updated_at),
      created_by: row.created_by || '',
      updated_by: row.updated_by || ''
    };
  }
}
