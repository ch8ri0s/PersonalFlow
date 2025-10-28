/* eslint-disable max-lines */
/**
 * Relation Repository Implementation
 * Handles all database operations for Knowledge Graph relationships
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
import type { DatabaseService } from '../types/services';

export class RelationRepository
  extends BaseRepository<Relation, RelationCreateData, RelationUpdateData>
  implements IRelationRepository
{
  constructor(db: DatabaseService) {
    super(db, 'relations');
  }

  /**
   * Synchronous relation creation for use within transactions
   * This method should be used when creating relations within transaction boundaries
   */
  private createSync(data: RelationCreateData): Relation {
    const id = uuidv4();
    const now = new Date();

    const relation: Relation = {
      id,
      from_entity_id: data.from_entity_id,
      to_entity_id: data.to_entity_id,
      type: data.type,
      properties: data.properties || {},
      confidence: data.confidence ?? 1.0,
      source: data.source ?? 'manual',
      source_metadata: data.source_metadata || {},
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
      relation.type, // Maps to relation_type column
      JSON.stringify(relation.properties),
      relation.confidence,
      relation.source,
      relation.is_current ? 1 : 0,
      relation.created_at.toISOString(),
      relation.updated_at.toISOString(),
      relation.created_by,
      relation.updated_by,
    ];

    this.executeStatement(sql, params);

    return relation;
  }

  /**
   * Async wrapper for relation creation (for backwards compatibility)
   */
  async create(data: RelationCreateData): Promise<Relation> {
    return this.createSync(data);
  }

  /**
   * Batch create relations within a single atomic transaction
   * All relations will be created or none will be created (atomicity guarantee)
   */
  async createMany(data: RelationCreateData[]): Promise<Relation[]> {
    if (data.length === 0) return [];

    // Use synchronous transaction for proper atomicity
    return this.transactionBatch(
      data.map((item) => () => this.createSync(item))
    );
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
    return rows.map((row) => this.mapRowToRelation(row));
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
        if (field === 'properties') {
          return `${field} = ?`;
        }
        // Map 'type' to relation_type column
        if (field === 'type') {
          return 'relation_type = ?';
        }
        return `${field} = ?`;
      })
      .join(', ');

    const updateParams: any[] = [];
    updateFields.forEach((field) => {
      const value = data[field as keyof RelationUpdateData];
      if (field === 'properties') {
        updateParams.push(JSON.stringify(value));
      } else {
        updateParams.push(value);
      }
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

  async findByEntityId(
    entityId: string,
    options?: Omit<RelationSearchOptions, 'from_entity_id' | 'to_entity_id'>
  ): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = {
      ...options,
      from_entity_id: entityId,
      bidirectional: true,
    };
    return this.search(searchOptions);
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
    return rows.map((row) => this.mapRowToRelation(row));
  }

  async findByType(
    type: string,
    options?: Omit<RelationSearchOptions, 'type'>
  ): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = { ...options, type };
    return this.search(searchOptions);
  }

  async findByTypes(
    types: string[],
    options?: Omit<RelationSearchOptions, 'types'>
  ): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = { ...options, types };
    return this.search(searchOptions);
  }

  // eslint-disable-next-line complexity, sonarjs/cognitive-complexity
  async search(options: RelationSearchOptions): Promise<Relation[]> {
    let whereConditions: string[] = [];
    let params: any[] = [];

    // Always filter by is_current unless including deleted
    if (!options.include_deleted) {
      whereConditions.push('is_current = 1');
    }

    // Entity filtering (bidirectional support)
    if (options.from_entity_id && options.to_entity_id) {
      if (options.bidirectional) {
        whereConditions.push(
          '((from_entity_id = ? AND to_entity_id = ?) OR (from_entity_id = ? AND to_entity_id = ?))'
        );
        params.push(
          options.from_entity_id,
          options.to_entity_id,
          options.to_entity_id,
          options.from_entity_id
        );
      } else {
        whereConditions.push('from_entity_id = ? AND to_entity_id = ?');
        params.push(options.from_entity_id, options.to_entity_id);
      }
    } else if (options.from_entity_id) {
      if (options.bidirectional) {
        whereConditions.push('(from_entity_id = ? OR to_entity_id = ?)');
        params.push(options.from_entity_id, options.from_entity_id);
      } else {
        whereConditions.push('from_entity_id = ?');
        params.push(options.from_entity_id);
      }
    } else if (options.to_entity_id) {
      if (options.bidirectional) {
        whereConditions.push('(from_entity_id = ? OR to_entity_id = ?)');
        params.push(options.to_entity_id, options.to_entity_id);
      } else {
        whereConditions.push('to_entity_id = ?');
        params.push(options.to_entity_id);
      }
    }

    // Type filtering
    if (options.type) {
      whereConditions.push('relation_type = ?');
      params.push(options.type);
    } else if (options.types && options.types.length > 0) {
      const placeholders = options.types.map(() => '?').join(', ');
      whereConditions.push(`relation_type IN (${placeholders})`);
      params.push(...options.types);
    }

    // Confidence threshold
    if (options.confidence_threshold !== undefined) {
      whereConditions.push('confidence >= ?');
      params.push(options.confidence_threshold);
    }

    const whereClause =
      whereConditions.length > 0
        ? `WHERE ${whereConditions.join(' AND ')}`
        : '';
    const orderByClause = this.buildOrderByClause(
      options.orderBy || 'created_at',
      options.orderDirection || 'DESC'
    );
    const limitClause = this.buildLimitClause(options.limit, options.offset);

    const sql = `
      SELECT * FROM relations
      ${whereClause}
      ${orderByClause}
      ${limitClause.clause}
    `.trim();

    const allParams = [...params, ...limitClause.params];
    const rows = this.executeQuery<any>(sql, allParams);

    return rows.map((row) => this.mapRowToRelation(row));
  }

  async getEntityNetwork(
    entityId: string,
    _depth: number = 1,
    relationTypes?: string[]
  ): Promise<EntityWithRelations[]> {
    let whereConditions = [
      'r.is_current = 1',
      'e.is_current = 1',
      '(r.from_entity_id = ? OR r.to_entity_id = ?)',
    ];
    let params: any[] = [entityId, entityId];

    if (relationTypes && relationTypes.length > 0) {
      const placeholders = relationTypes.map(() => '?').join(', ');
      whereConditions.push(`r.relation_type IN (${placeholders})`);
      params.push(...relationTypes);
    }

    const sql = `
      SELECT
        CASE
          WHEN r.from_entity_id = ? THEN r.from_entity_id
          ELSE r.to_entity_id
        END as entity_id,
        r.relation_type as relation_type,
        r.properties as relation_properties,
        CASE
          WHEN r.from_entity_id = ? THEN r.to_entity_id
          ELSE r.from_entity_id
        END as related_entity_id,
        e.type as related_entity_type,
        e.name as related_entity_name,
        e.properties as related_entity_properties
      FROM relations r
      JOIN entities e ON (
        CASE
          WHEN r.from_entity_id = ? THEN e.id = r.to_entity_id
          ELSE e.id = r.from_entity_id
        END
      )
      WHERE ${whereConditions.join(' AND ')}
      ORDER BY r.created_at DESC
    `;

    // Add entity_id three more times for the CASE statements
    const finalParams = [entityId, entityId, entityId, ...params];

    const rows = this.executeQuery<any>(sql, finalParams);

    return rows.map((row) => ({
      entity_id: row.entity_id,
      relation_type: row.relation_type,
      relation_properties:
        typeof row.relation_properties === 'string'
          ? JSON.parse(row.relation_properties)
          : row.relation_properties || {},
      related_entity_id: row.related_entity_id,
      related_entity_type: row.related_entity_type,
      related_entity_name: row.related_entity_name,
      related_entity_properties:
        typeof row.related_entity_properties === 'string'
          ? JSON.parse(row.related_entity_properties)
          : row.related_entity_properties || {},
    }));
  }

  async traverseFromEntity(
    entityId: string,
    relationTypes?: string[],
    depth: number = 1,
    visited: Set<string> = new Set()
  ): Promise<Array<{ path: string[]; relation: Relation; depth: number }>> {
    if (depth <= 0 || visited.has(entityId)) {
      return [];
    }

    visited.add(entityId);

    const searchOptions: RelationSearchOptions = {
      from_entity_id: entityId,
      types: relationTypes,
      include_deleted: false,
    };

    const relations = await this.search(searchOptions);
    const results: Array<{
      path: string[];
      relation: Relation;
      depth: number;
    }> = [];

    for (const relation of relations) {
      results.push({
        path: [entityId, relation.to_entity_id],
        relation,
        depth: 1,
      });

      // Recursively traverse deeper
      if (depth > 1) {
        const deeper = await this.traverseFromEntity(
          relation.to_entity_id,
          relationTypes,
          depth - 1,
          new Set(visited)
        );

        for (const item of deeper) {
          results.push({
            path: [entityId, ...item.path],
            relation: item.relation,
            depth: item.depth + 1,
          });
        }
      }
    }

    return results;
  }

  async findShortestPath(
    fromEntityId: string,
    toEntityId: string,
    maxDepth: number = 5
  ): Promise<Relation[] | null> {
    // BFS implementation for shortest path
    const queue: Array<{ entityId: string; path: Relation[] }> = [
      { entityId: fromEntityId, path: [] },
    ];
    const visited = new Set<string>([fromEntityId]);

    while (queue.length > 0) {
      const current = queue.shift()!;

      if (current.path.length >= maxDepth) {
        continue;
      }

      const relations = await this.findFromEntity(current.entityId);

      for (const relation of relations) {
        if (relation.to_entity_id === toEntityId) {
          return [...current.path, relation];
        }

        if (!visited.has(relation.to_entity_id)) {
          visited.add(relation.to_entity_id);
          queue.push({
            entityId: relation.to_entity_id,
            path: [...current.path, relation],
          });
        }
      }
    }

    return null;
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
    return rows.map((row) => this.mapRowToRelation(row));
  }

  async deleteAllForEntity(entityId: string): Promise<number> {
    const sql = `
      UPDATE relations
      SET is_current = 0, updated_at = ?
      WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1
    `;

    const result = this.executeStatement(sql, [
      new Date().toISOString(),
      entityId,
      entityId,
    ]);
    return result.changes;
  }

  async countByEntity(entityId: string): Promise<number> {
    const sql = `
      SELECT COUNT(*) as count FROM relations
      WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1
    `;

    const result = this.executeQueryOne<{ count: number }>(sql, [
      entityId,
      entityId,
    ]);
    return result?.count || 0;
  }

  async countByType(type: string): Promise<number> {
    const sql = `
      SELECT COUNT(*) as count FROM relations
      WHERE relation_type = ? AND is_current = 1
    `;

    const result = this.executeQueryOne<{ count: number }>(sql, [type]);
    return result?.count || 0;
  }

  async getRelationTypes(): Promise<string[]> {
    const sql = `
      SELECT DISTINCT relation_type as type FROM relations
      WHERE is_current = 1
      ORDER BY type
    `;

    const rows = this.executeQuery<{ type: string }>(sql);
    return rows.map((row) => row.type);
  }

  async existsBetween(
    fromEntityId: string,
    toEntityId: string,
    type?: string
  ): Promise<boolean> {
    let whereConditions = [
      'is_current = 1',
      'from_entity_id = ?',
      'to_entity_id = ?',
    ];
    let params: any[] = [fromEntityId, toEntityId];

    if (type) {
      whereConditions.push('relation_type = ?');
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

  // eslint-disable-next-line complexity, sonarjs/cognitive-complexity
  async validateRelation(
    data: RelationCreateData | RelationUpdateData
  ): Promise<{ valid: boolean; errors: string[] }> {
    const errors: string[] = [];

    // Check if we have any of the three required create fields
    const hasFromEntity = 'from_entity_id' in data;
    const hasToEntity = 'to_entity_id' in data;
    const hasType = 'type' in data;

    // Incomplete create: has from_entity_id or to_entity_id but not all three
    // Updates can have 'type' alone (changing relation type) without entity IDs
    const isIncompleteCreate =
      (hasFromEntity || hasToEntity) &&
      !(hasFromEntity && hasToEntity && hasType);

    // From entity ID validation (required for create)
    if ('from_entity_id' in data) {
      if (!data.from_entity_id || typeof data.from_entity_id !== 'string') {
        errors.push('from_entity_id is required and must be a string');
      }
    } else if (isIncompleteCreate) {
      errors.push('from_entity_id is required and must be a string');
    }

    // To entity ID validation (required for create)
    if ('to_entity_id' in data) {
      if (!data.to_entity_id || typeof data.to_entity_id !== 'string') {
        errors.push('to_entity_id is required and must be a string');
      }
    } else if (isIncompleteCreate) {
      errors.push('to_entity_id is required and must be a string');
    }

    // Type validation (required for create)
    if ('type' in data) {
      if (!data.type || typeof data.type !== 'string') {
        errors.push('Relation type is required and must be a string');
      }
    } else if (isIncompleteCreate) {
      errors.push('Relation type is required and must be a string');
    }

    // Self-referencing check
    if ('from_entity_id' in data && 'to_entity_id' in data) {
      if (data.from_entity_id === data.to_entity_id) {
        errors.push('self-referencing relations are not allowed');
      }
    }

    // Properties validation
    if ('properties' in data && data.properties !== undefined) {
      if (typeof data.properties !== 'object') {
        errors.push('Relation properties must be an object');
      } else {
        try {
          JSON.stringify(data.properties);
        } catch {
          errors.push('Relation properties must be JSON serializable');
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
   * Convert database row to Relation object
   */
  private mapRowToRelation(row: any): Relation {
    return {
      id: row.id,
      from_entity_id: row.from_entity_id,
      to_entity_id: row.to_entity_id,
      type: row.relation_type,
      properties:
        typeof row.properties === 'string'
          ? JSON.parse(row.properties)
          : row.properties || {},
      confidence: row.confidence,
      source: row.source || 'manual',
      source_metadata: {},
      is_current: Boolean(row.is_current),
      created_at: new Date(row.created_at),
      updated_at: new Date(row.updated_at),
      created_by: row.created_by || '',
      updated_by: row.updated_by || '',
    };
  }
}
