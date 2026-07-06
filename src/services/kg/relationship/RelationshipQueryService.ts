// SPDX-License-Identifier: EUPL-1.2
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { sqliteToBool } from '../../../utils/sqliteBooleans';
import { RelationRepository } from '../../../repositories/RelationRepository';

// Import types from RelationshipService.types
import type {
  RelationType,
  GraphEdgeRelation,
} from '../RelationshipService.types';

/**
 * Handles advanced query operations for relationships and entities.
 * Extracted from RelationshipService following the facade pattern.
 */
export class RelationshipQueryService extends BaseService {
  private relationRepo: RelationRepository;

  constructor(db: IDatabaseAccess) {
    super('RelationshipQueryService', db as any);
    this.relationRepo = new RelationRepository(db);
  }

  protected async initializeService(): Promise<void> {
    // No special initialization needed
  }

  /**
   * Get relationship statistics and aggregations
   *
   * @example
   * const stats = await relationshipService.getRelationshipStats(contactId);
   * // { total: 15, byType: { has_email: 3, has_phone: 2, works_at: 1, ... }}
   */
  async getRelationshipStats(entityId: string): Promise<
    ServiceResult<{
      total: number;
      byType: Record<string, number>;
      incoming: number;
      outgoing: number;
    }>
  > {
    return safeExecute(
      async () => {
        return this.relationRepo.getRelationshipStats(entityId);
      },
      {
        service: this.serviceName,
        operation: 'getRelationshipStats',
      }
    );
  }

  /**
   * Find entities that have no relationships (orphaned)
   *
   * @example
   * // Find orphaned emails (not connected to any contact)
   * const orphans = await relationshipService.findOrphanedEntities('Email');
   */
  /**
   * Find distinct to_entity_ids reached from any of the given from_entity_ids
   * via the specified relation type. Used for orphan-cleanup workflows that
   * need to discover targets linked to a set of sources before those sources
   * are removed (e.g. discovering Company entities linked to a set of Contacts
   * before deleting the Contacts).
   *
   * Chunks the IN-clause inside RelationRepository to stay under SQLite's
   * 999-parameter limit.
   */
  async findToEntityIdsByFromIds(
    fromEntityIds: string[],
    relationType: string
  ): Promise<ServiceResult<string[]>> {
    return safeExecute(
      async () => {
        const ids = this.relationRepo.findToEntityIdsByFromIds(
          fromEntityIds,
          relationType
        );
        return [...ids];
      },
      {
        service: this.serviceName,
        operation: 'findToEntityIdsByFromIds',
      }
    );
  }

  /**
   * Filter the given entity IDs down to those still current AND with no
   * active incoming relation of the specified type. Returns the IDs that
   * are now orphans and can safely be deleted.
   */
  async findOrphanedEntityIds(
    candidateEntityIds: string[],
    relationType: string
  ): Promise<ServiceResult<string[]>> {
    return safeExecute(
      async () => {
        return this.relationRepo.findOrphanedEntityIds(
          candidateEntityIds,
          relationType
        );
      },
      {
        service: this.serviceName,
        operation: 'findOrphanedEntityIds',
      }
    );
  }

  async findOrphanedEntities(
    entityType?: string
  ): Promise<ServiceResult<any[]>> {
    return safeExecute(
      async () => {
        let query = `
          SELECT e.*
          FROM entities e
          WHERE e.is_current = 1
            AND e.deleted_at IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM relations r
              WHERE (r.from_entity_id = e.id OR r.to_entity_id = e.id)
                AND r.is_current = 1
                AND r.deleted_at IS NULL
            )
        `;

        const params: any[] = [];

        if (entityType) {
          query += ' AND e.type = ?';
          params.push(entityType);
        }

        query += ' ORDER BY e.created_at DESC';

        // Canonical IDatabaseAccess primitive — no raw better-sqlite3 handle.
        const rows = await this.db!.all(query, params);

        return rows.map((row) => this.rowToEntity(row));
      },
      {
        service: this.serviceName,
        operation: 'findOrphanedEntities',
      }
    );
  }

  /**
   * Find common connections between two entities
   * (Mutual friends, shared companies, etc.)
   *
   * @example
   * const common = await relationshipService.findCommonConnections(
   *   contact1Id,
   *   contact2Id,
   *   ['works_at', 'tagged_with']
   * );
   */
  async findCommonConnections(
    entity1Id: string,
    entity2Id: string,
    relationTypes?: (RelationType | string)[]
  ): Promise<ServiceResult<any[]>> {
    return safeExecute(
      async () => {
        let query = `
          SELECT DISTINCT
            e.id,
            e.type,
            e.name,
            r1.relation_type as relation_type
          FROM relations r1
          JOIN relations r2 ON r1.to_entity_id = r2.to_entity_id AND r1.relation_type = r2.relation_type
          JOIN entities e ON e.id = r1.to_entity_id
          WHERE r1.from_entity_id = ?
            AND r2.from_entity_id = ?
            AND r1.is_current = 1
            AND r2.is_current = 1
            AND r1.deleted_at IS NULL
            AND r2.deleted_at IS NULL
            AND e.is_current = 1
            AND e.deleted_at IS NULL
        `;

        const params: any[] = [entity1Id, entity2Id];

        if (relationTypes && relationTypes.length > 0) {
          const placeholders = relationTypes.map(() => '?').join(',');
          query += ` AND r1.relation_type IN (${placeholders})`;
          params.push(...relationTypes);
        }

        // Canonical IDatabaseAccess primitive — no raw better-sqlite3 handle.
        return await this.db!.all(query, params);
      },
      {
        service: this.serviceName,
        operation: 'findCommonConnections',
      }
    );
  }

  /**
   * Lean edge-list query for the "show all" relationship graph view.
   *
   * Returns active relations touching any of the given entity ids (either
   * direction), projected down to only the fields the graph renderer
   * consumes — replaces the previous unbounded `relationDirectClient.query({})`
   * "load the entire relations table" pattern.
   *
   * @param entityIds - Entity ids (contacts/companies/tags) currently loaded
   *   by the graph view. Chunked internally to stay under SQLite's
   *   999-parameter limit.
   * @param limit - Hard cap on returned edges (default:
   *   RelationQueryRepository.GRAPH_EDGE_DEFAULT_LIMIT).
   */
  async getGraphEdges(
    entityIds: string[],
    limit?: number
  ): Promise<ServiceResult<GraphEdgeRelation[]>> {
    return safeExecute(
      async () => {
        return this.relationRepo.getGraphEdgesForEntities(entityIds, limit);
      },
      {
        service: this.serviceName,
        operation: 'getGraphEdges',
      }
    );
  }

  /**
   * Batch check if relationships exist (prevents N+1 queries)
   *
   * Uses new idx_relations_unique_active index for fast lookups.
   *
   * @param checks - Array of relationship triplets to check
   * @returns Set of existing relationship keys (format: "from:to:type")
   */
  async batchCheckRelationExists(
    checks: Array<{ from: string; to: string; type: string }>
  ): Promise<Set<string>> {
    if (checks.length === 0) return new Set();

    const existingSet = new Set<string>();

    // Chunk into groups of 300 to avoid SQLite parameter limit (999 / 3 params)
    const chunkSize = 300;

    for (let i = 0; i < checks.length; i += chunkSize) {
      const chunk = checks.slice(i, i + chunkSize);

      // Build UNION ALL query for batch checking
      const queries = chunk
        .map(
          () => `
        SELECT from_entity_id, to_entity_id, relation_type
        FROM relations
        WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = ?
          AND is_current = 1 AND deleted_at IS NULL
      `
        )
        .join(' UNION ALL ');

      const params = chunk.flatMap((c) => [c.from, c.to, c.type]);
      // Canonical IDatabaseAccess primitive — no raw better-sqlite3 handle.
      const rows = await this.db!.all(queries, params);

      // Add to set
      for (const row of rows) {
        existingSet.add(
          `${row.from_entity_id}:${row.to_entity_id}:${row.relation_type}`
        );
      }
    }

    return existingSet;
  }

  /**
   * Convert database row to Entity object
   */
  private rowToEntity(row: any): any {
    const properties = row.properties ? JSON.parse(row.properties) : {};

    return {
      id: row.id,
      type: row.type,
      name: row.name,
      properties,
      embedding: row.embedding,
      confidence: row.confidence,
      source: row.source,
      source_metadata: properties.source_metadata,
      is_encrypted: Boolean(row.is_encrypted),
      encryption_key_id: row.encryption_key_id,
      valid_from: row.valid_from ? new Date(row.valid_from) : undefined,
      valid_to: row.valid_to ? new Date(row.valid_to) : undefined,
      is_current: sqliteToBool(row.is_current),
      created_at: row.created_at ? new Date(row.created_at) : undefined,
      updated_at: row.updated_at ? new Date(row.updated_at) : undefined,
      created_by: row.created_by,
      updated_by: row.updated_by,
    };
  }
}
