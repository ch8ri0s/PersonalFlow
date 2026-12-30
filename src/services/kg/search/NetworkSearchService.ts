// SPDX-License-Identifier: EUPL-1.2
import { withoutHiddenRelations } from '../../../types/kg/hiddenKinds';
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { Entity } from '../EntityService.types';
import type { Relation } from '../RelationshipService.types';
import type { PathResult } from '../SearchService.types';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { EntityRepository } from '../../../repositories/EntityRepository';
import { RelationRepository } from '../../../repositories/RelationRepository';
import {
  GraphConnectionRepository,
  type ConnectionDegreeStats,
  type DegreeConnection,
  type DegreeConnectionResult,
  type DegreeConnectionOptions,
} from '../../../repositories/GraphConnectionRepository';

// Re-export types from helper for backwards compatibility
export type {
  ConnectionDegreeStats,
  DegreeConnection,
  DegreeConnectionResult,
  DegreeConnectionOptions,
};

// PathResult is defined in SearchService.types (canonical leaf home) and
// re-exported here for backward compatibility.
export type { PathResult };

export interface EntityNetwork {
  central_entity: Entity;
  connected_entities: Entity[];
  relations: Relation[];
  depth: number;
}

/**
 * NetworkSearchService
 * Network traversal around one entity, network statistics and connection
 * degrees. Intro paths live in `IntroPathService` (Story 95.4).
 */
export class NetworkSearchService extends BaseService {
  private graphConnectionRepo: GraphConnectionRepository | null = null;
  private entityRepo: EntityRepository | null = null;
  private relationRepo: RelationRepository | null = null;

  constructor(db: IDatabaseAccess) {
    super('NetworkSearchService', db as any);
  }

  protected async initializeService(): Promise<void> {
    const db = this.db as any;
    this.graphConnectionRepo = new GraphConnectionRepository(db);
    this.entityRepo = new EntityRepository(db);
    this.relationRepo = new RelationRepository(db);
  }

  private getGraphConnectionRepo(): GraphConnectionRepository {
    if (!this.graphConnectionRepo) {
      this.graphConnectionRepo = new GraphConnectionRepository(this.db as any);
    }
    return this.graphConnectionRepo;
  }

  private getEntityRepo(): EntityRepository {
    if (!this.entityRepo) {
      this.entityRepo = new EntityRepository(this.db as any);
    }
    return this.entityRepo;
  }

  private getRelationRepo(): RelationRepository {
    if (!this.relationRepo) {
      this.relationRepo = new RelationRepository(this.db as any);
    }
    return this.relationRepo;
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
        const centralEntity = await this.getEntityRepo().findById(entityId);

        if (!centralEntity) {
          throw new Error(`Entity ${entityId} not found`);
        }

        const { connectedEntities, relations } = this.traverseNetwork(
          entityId,
          depth,
          relationTypes
        );

        return {
          central_entity: centralEntity,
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

  private traverseNetwork(
    entityId: string,
    depth: number,
    relationTypes: string[] | undefined
  ): { connectedEntities: Entity[]; relations: Relation[] } {
    const connectedEntities: Entity[] = [];
    const relations: Relation[] = [];
    const visited = new Set<string>([entityId]);
    const queue: { id: string; currentDepth: number }[] = [
      { id: entityId, currentDepth: 0 },
    ];

    while (queue.length > 0) {
      const { id, currentDepth } = queue.shift()!;

      if (currentDepth >= depth) continue;

      const entityRelations = this.fetchEntityRelations(id, relationTypes);

      this.processRelations({
        entityRelations,
        currentId: id,
        currentDepth,
        visited,
        queue,
        relations,
        connectedEntities,
      });
    }

    return { connectedEntities, relations };
  }

  private fetchEntityRelations(
    entityId: string,
    relationTypes?: string[]
  ): Relation[] {
    const repo = this.getRelationRepo();

    // Hidden kinds (task_for) never take part in graph traversal.
    const allRelations = withoutHiddenRelations(
      repo.getEntityRelationsByDirection(entityId, 'both')
    );

    if (relationTypes && relationTypes.length > 0) {
      // Use queryRelations for filtered bidirectional search is not ideal
      // since it only supports single from/to. Use findByEntityId instead.
      return allRelations.filter((r) =>
        relationTypes.includes(r.relation_type)
      ) as unknown as Relation[];
    }

    return allRelations as unknown as Relation[];
  }

  private processRelations(params: {
    entityRelations: Relation[];
    currentId: string;
    currentDepth: number;
    visited: Set<string>;
    queue: { id: string; currentDepth: number }[];
    relations: Relation[];
    connectedEntities: Entity[];
  }): void {
    const {
      entityRelations,
      currentId,
      currentDepth,
      visited,
      queue,
      relations,
      connectedEntities,
    } = params;

    // Collect new entity IDs to batch-fetch
    const newEntityIds: string[] = [];

    for (const relation of entityRelations) {
      relations.push(relation);

      const connectedId =
        relation.from_entity_id === currentId
          ? relation.to_entity_id
          : relation.from_entity_id;

      if (!visited.has(connectedId)) {
        visited.add(connectedId);
        queue.push({ id: connectedId, currentDepth: currentDepth + 1 });
        newEntityIds.push(connectedId);
      }
    }

    // Batch-fetch all new entities via EntityRepository
    if (newEntityIds.length > 0) {
      const entities = this.getEntityRepo().batchGetByIds(newEntityIds);
      connectedEntities.push(...entities);
    }
  }

  /**
   * Get network statistics for an entity.
   *
   * Bidirectional depth-1 counts (grouped by type) and the second-degree
   * self-join CTE are owned by RelationStatsRepository and reached through
   * the RelationRepository facade — no direct DB access here.
   */
  async getNetworkStats(entityId: string): Promise<
    ServiceResult<{
      totalConnections: number;
      connectionsByType: Record<string, number>;
      depth1Count: number;
      depth2Count: number;
    }>
  > {
    return safeExecute(
      async () => {
        // Get direct connections (depth 1) — bidirectional grouped by type
        const directRelations =
          this.getRelationRepo().getBidirectionalCountByType(entityId);

        const connectionsByType: Record<string, number> = {};
        let depth1Count = 0;

        for (const row of directRelations) {
          connectionsByType[row.relation_type] = row.count;
          depth1Count += row.count;
        }

        // Get second-degree connections (depth 2) — complex self-join CTE
        const depth2Count =
          this.getRelationRepo().getSecondDegreeConnectionCount(entityId);

        return {
          totalConnections: depth1Count,
          connectionsByType,
          depth1Count,
          depth2Count,
        };
      },
      {
        service: this.serviceName,
        operation: 'getNetworkStats',
      }
    );
  }

  /**
   * Get counts for 1st, 2nd, and 3rd degree connections (Story 3.6 AC #1)
   */
  async getConnectionDegrees(
    entityId: string
  ): Promise<ServiceResult<ConnectionDegreeStats>> {
    return safeExecute(
      async () => this.getGraphConnectionRepo().getDegreeStats(entityId),
      { service: this.serviceName, operation: 'getConnectionDegrees' }
    );
  }

  /**
   * Get connections at a specific degree with "via" intermediary information
   * (Story 3.6 AC #2, #3, #4)
   */
  async getConnectionsByDegree(
    entityId: string,
    degree: 2 | 3,
    options: DegreeConnectionOptions
  ): Promise<ServiceResult<DegreeConnectionResult>> {
    return safeExecute(
      async () => {
        const { limit, offset } = options;
        const helper = this.getGraphConnectionRepo();
        return degree === 2
          ? helper.getSecondDegreeConnections(entityId, limit, offset)
          : helper.getThirdDegreeConnections(entityId, limit, offset);
      },
      { service: this.serviceName, operation: 'getConnectionsByDegree' }
    );
  }
}
