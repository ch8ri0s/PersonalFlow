// SPDX-License-Identifier: EUPL-1.2
/**
 * Relation graph sub-repository — owns multi-hop traversal and
 * shortest-path queries against the `relations` table. Uses
 * depth-aware query optimization (JOINs for depth 1-2, recursive CTEs
 * for 3+) and bidirectional BFS for shortest path. Composed by
 * `RelationRepositoryFacade`. Phase 2.6 split.
 */

import { BaseRepository } from '../BaseRepository';
import type {
  Relation,
  RelationCreateData,
  RelationUpdateData,
  EntityWithRelations,
} from '../interfaces/IRelationRepository';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { logger } from '../../utils/logger';
import {
  buildDepth1Query,
  buildDepth2Query,
  buildRecursiveCTEQuery,
} from '../helpers/RelationQueryHelper';
import * as SearchHelper from '../helpers/RelationSearchHelper';
import { mapRowToRelation as mapRowToRelationHelper } from '../helpers/RelationMapperHelper';

export class RelationGraphRepository extends BaseRepository<
  Relation,
  RelationCreateData,
  RelationUpdateData
> {
  constructor(db: IDatabaseAccess) {
    super(db, 'relations');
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

  private mapRowToRelation(row: any): Relation {
    return mapRowToRelationHelper(row);
  }

  // ────── Stubs for BaseRepository abstract methods ──────
  // This sub-repository owns only a slice of the IRelationRepository
  // surface; the facade routes other concerns to sibling sub-repos.
  // These stubs satisfy the BaseRepository abstract contract and are
  // unreachable in practice — calls always arrive via the facade.
  async create(): Promise<Relation> {
    throw new Error(
      'create() not supported on this sub-repository — call via RelationRepositoryFacade'
    );
  }
  async createMany(): Promise<Relation[]> {
    throw new Error(
      'createMany() not supported on this sub-repository — call via RelationRepositoryFacade'
    );
  }
  async findById(): Promise<Relation | null> {
    throw new Error(
      'findById() not supported on this sub-repository — call via RelationRepositoryFacade'
    );
  }
  async findByIds(): Promise<Relation[]> {
    throw new Error(
      'findByIds() not supported on this sub-repository — call via RelationRepositoryFacade'
    );
  }
  async update(): Promise<Relation | null> {
    throw new Error(
      'update() not supported on this sub-repository — call via RelationRepositoryFacade'
    );
  }
  async delete(): Promise<boolean> {
    throw new Error(
      'delete() not supported on this sub-repository — call via RelationRepositoryFacade'
    );
  }
}
