// SPDX-License-Identifier: EUPL-1.2
/**
 * Relation batch sub-repository — owns IN-clause-chunked batch
 * lookups (count by related-entity-type, fetch per-entity relation
 * arrays, orphan detection). Each query stays under SQLite's 999-
 * parameter limit via the `BATCH_CHUNK_SIZE = 499` chunking constant.
 * Composed by `RelationRepositoryFacade`. Phase 2.6 split.
 */

import { BaseRepository } from '../BaseRepository';
import type {
  Relation,
  RelationCreateData,
  RelationUpdateData,
} from '../interfaces/IRelationRepository';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { logger } from '../../utils/logger';
import { mapRowToRelation as mapRowToRelationHelper } from '../helpers/RelationMapperHelper';
import { filterCurrentRows } from '../helpers/CurrentStateFilterHelper';

export class RelationBatchRepository extends BaseRepository<
  Relation,
  RelationCreateData,
  RelationUpdateData
> {
  // Each entity ID appears twice in params (once per UNION branch),
  // so chunk at 499 to stay under SQLite's 999-parameter limit.
  private static readonly BATCH_CHUNK_SIZE = 499;

  constructor(db: IDatabaseAccess) {
    super(db, 'relations');
  }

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
        i += RelationBatchRepository.BATCH_CHUNK_SIZE
      ) {
        const chunk = entityIds.slice(
          i,
          i + RelationBatchRepository.BATCH_CHUNK_SIZE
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
