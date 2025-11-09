import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import type { Entity } from '../EntityService.types';
import type { Relation } from '../RelationshipService';
import { safeExecute } from '../../../utils/modernErrorHandling';

export interface EntityNetwork {
  central_entity: Entity;
  connected_entities: Entity[];
  relations: Relation[];
  depth: number;
}

/**
 * NetworkSearchService
 * Handles network traversal and relationship-based searches
 * Delegates complex network operations to RelationshipService
 */
export class NetworkSearchService extends BaseService {
  constructor(db: DatabaseService) {
    super('NetworkSearchService', db);
  }

  /**
   * Get full network around an entity (with connected entities)
   * This is a simple implementation that could be replaced with
   * delegation to RelationshipService.getNetwork() for more complex scenarios
   */
  async getEntityNetwork(
    entityId: string,
    depth: number = 2,
    relationTypes?: string[]
  ): Promise<ServiceResult<EntityNetwork>> {
    return safeExecute(
      async () => {
        // Get the central entity
        const entitySql = `SELECT * FROM entities WHERE id = ? AND is_current = 1`;
        const centralEntity = this.db.db
          .prepare(entitySql)
          .get(entityId) as any;

        if (!centralEntity) {
          throw new Error(`Entity ${entityId} not found`);
        }

        const connectedEntities: Entity[] = [];
        const relations: Relation[] = [];
        const visited = new Set<string>([entityId]);
        const queue: { id: string; currentDepth: number }[] = [
          { id: entityId, currentDepth: 0 },
        ];

        while (queue.length > 0) {
          const { id, currentDepth } = queue.shift()!;

          if (currentDepth >= depth) continue;

          // Get all relations for this entity
          let relationSql = `
          SELECT * FROM relations
          WHERE (from_entity_id = ? OR to_entity_id = ?)
            AND is_current = 1
        `;
          const relationParams: any[] = [id, id];

          if (relationTypes && relationTypes.length > 0) {
            relationSql += ` AND relation_type IN (${relationTypes.map(() => '?').join(',')})`;
            relationParams.push(...relationTypes);
          }

          const entityRelations = this.db.db
            .prepare(relationSql)
            .all(...relationParams) as any[];

          for (const relationRow of entityRelations) {
            const relation = this.rowToRelation(relationRow);
            relations.push(relation);

            // Add connected entity to queue if not visited
            const connectedId =
              relation.from_entity_id === id
                ? relation.to_entity_id
                : relation.from_entity_id;

            if (!visited.has(connectedId)) {
              visited.add(connectedId);
              queue.push({ id: connectedId, currentDepth: currentDepth + 1 });

              // Get the connected entity details
              const connectedEntityRow = this.db.db
                .prepare(entitySql)
                .get(connectedId) as any;
              if (connectedEntityRow) {
                connectedEntities.push(this.rowToEntity(connectedEntityRow));
              }
            }
          }
        }

        return {
          central_entity: this.rowToEntity(centralEntity),
          connected_entities: connectedEntities,
          relations,
          depth,
        };
      },
      {
        service: this.serviceName,
        operation: 'getEntityNetwork',
      }
    );
  }

  /**
   * Get network statistics for an entity
   * This could delegate to RelationshipService.getRelationshipStats()
   */
  async getNetworkStats(entityId: string): Promise<ServiceResult<{
    totalConnections: number;
    connectionsByType: Record<string, number>;
    depth1Count: number;
    depth2Count: number;
  }>> {
    return safeExecute(
      async () => {
        // Get direct connections (depth 1)
        const directRelationsSql = `
          SELECT relation_type, COUNT(*) as count
          FROM relations
          WHERE (from_entity_id = ? OR to_entity_id = ?)
            AND is_current = 1
          GROUP BY relation_type
        `;
        const directRelations = this.db.db
          .prepare(directRelationsSql)
          .all(entityId, entityId) as any[];

        const connectionsByType: Record<string, number> = {};
        let depth1Count = 0;

        for (const row of directRelations) {
          connectionsByType[row.relation_type] = row.count;
          depth1Count += row.count;
        }

        // Get second-degree connections (depth 2)
        const secondDegreeSql = `
          SELECT COUNT(DISTINCT CASE
            WHEN r2.from_entity_id = r1.to_entity_id THEN r2.to_entity_id
            WHEN r2.to_entity_id = r1.to_entity_id THEN r2.from_entity_id
            WHEN r2.from_entity_id = r1.from_entity_id THEN r2.to_entity_id
            WHEN r2.to_entity_id = r1.from_entity_id THEN r2.from_entity_id
          END) as depth2_count
          FROM relations r1
          JOIN relations r2 ON (
            (r1.to_entity_id = r2.from_entity_id OR r1.to_entity_id = r2.to_entity_id) OR
            (r1.from_entity_id = r2.from_entity_id OR r1.from_entity_id = r2.to_entity_id)
          )
          WHERE (r1.from_entity_id = ? OR r1.to_entity_id = ?)
            AND r1.is_current = 1
            AND r2.is_current = 1
            AND r2.from_entity_id != ?
            AND r2.to_entity_id != ?
        `;
        const secondDegreeResult = this.db.db
          .prepare(secondDegreeSql)
          .get(entityId, entityId, entityId, entityId) as any;

        return {
          totalConnections: depth1Count,
          connectionsByType,
          depth1Count,
          depth2Count: secondDegreeResult?.depth2_count || 0,
        };
      },
      {
        service: this.serviceName,
        operation: 'getNetworkStats',
      }
    );
  }

  /**
   * Find shortest path between two entities
   * This is a simplified implementation - could delegate to RelationshipService
   */
  async findPath(
    fromEntityId: string,
    toEntityId: string,
    maxDepth: number = 6
  ): Promise<ServiceResult<{
    path: string[];
    relations: Relation[];
    found: boolean;
  }>> {
    return safeExecute(
      async () => {
        // BFS to find shortest path
        const visited = new Set<string>();
        const queue: { id: string; path: string[]; relations: Relation[] }[] = [
          { id: fromEntityId, path: [fromEntityId], relations: [] }
        ];

        while (queue.length > 0) {
          const { id, path, relations } = queue.shift()!;

          if (path.length > maxDepth) {
            continue;
          }

          if (id === toEntityId) {
            return { path, relations, found: true };
          }

          if (visited.has(id)) {
            continue;
          }
          visited.add(id);

          // Get all connections
          const connectionsSql = `
            SELECT * FROM relations
            WHERE (from_entity_id = ? OR to_entity_id = ?)
              AND is_current = 1
          `;
          const connections = this.db.db
            .prepare(connectionsSql)
            .all(id, id) as any[];

          for (const conn of connections) {
            const nextId = conn.from_entity_id === id
              ? conn.to_entity_id
              : conn.from_entity_id;

            if (!visited.has(nextId)) {
              queue.push({
                id: nextId,
                path: [...path, nextId],
                relations: [...relations, this.rowToRelation(conn)]
              });
            }
          }
        }

        return { path: [], relations: [], found: false };
      },
      {
        service: this.serviceName,
        operation: 'findPath',
      }
    );
  }

  private rowToEntity(row: any): Entity {
    return {
      id: row.id,
      type: row.type,
      name: row.name,
      properties: JSON.parse(row.properties || '{}'),
      embedding: row.embedding,
      confidence: row.confidence,
      source: row.source,
      encrypted_properties: row.encrypted_properties,
      valid_from: row.valid_from ? new Date(row.valid_from) : undefined,
      valid_to: row.valid_to ? new Date(row.valid_to) : undefined,
      is_current: Boolean(row.is_current),
      created_at: row.created_at ? new Date(row.created_at) : undefined,
      updated_at: row.updated_at ? new Date(row.updated_at) : undefined,
      created_by: row.created_by,
      updated_by: row.updated_by,
    };
  }

  private rowToRelation(row: any): Relation {
    const properties = row.properties ? JSON.parse(row.properties) : {};

    return {
      id: row.id,
      from_entity_id: row.from_entity_id,
      to_entity_id: row.to_entity_id,
      relation_type: row.relation_type,
      properties,
      strength: properties.strength,
      confidence: row.confidence,
      source: row.source,
      source_metadata: properties.source_metadata,
      valid_from: row.valid_from ? new Date(row.valid_from) : undefined,
      valid_to: row.valid_to ? new Date(row.valid_to) : undefined,
      is_current: Boolean(row.is_current),
      created_at: row.created_at ? new Date(row.created_at) : undefined,
      updated_at: row.updated_at ? new Date(row.updated_at) : undefined,
      created_by: row.created_by,
    };
  }
}