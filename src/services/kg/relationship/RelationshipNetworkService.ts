// SPDX-License-Identifier: EUPL-1.2
import { withoutHiddenRelations } from '../../../types/kg/hiddenKinds';
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { AgentReadScope } from '../../../types/kg/agentReadScopeToken';
import { safeExecute } from '../../../utils/modernErrorHandling';
import {
  KNOWN_PERSONALLY_RELATION_TYPE,
  USER_ENTITY_TYPE,
} from '../validation/personRelationRules';
import { yieldToEventLoop } from '../../../utils/yieldToEventLoop';

// Import types from RelationshipService.types
import type {
  Relation,
  NetworkQueryOptions,
  NetworkGraph,
  NetworkNode,
  NetworkEdge,
  NetworkTraversalOptions,
} from '../RelationshipService.types';

// Import RelationshipCRUDService for basic operations
import { RelationshipCRUDService } from './RelationshipCRUDService';

// Import helper modules
import {
  buildNetworkCTEQuery,
  buildEntityNetworkQuery,
  processQueryResults,
  buildEntityLookup,
  extractEntityIdsToFetch,
  batchGetEntities,
  validateEntityId,
  validateDepth,
  validateAndGetEntity,
  rowToEntity,
  rowToRelation,
  createSingleNodeResult,
} from './helpers';

/**
 * Story 70.4: `findPath` hands the event loop a turn every this many
 * dequeued nodes, so a deep traversal never runs as one long stretch on
 * main. Each node's relations are read in full when it is dequeued; no yield
 * falls inside a statement or a transaction.
 */
export const FIND_PATH_YIELD_CHUNK_NODES = 64;

/**
 * Handles network traversal and graph operations for relationships.
 * Extracted from RelationshipService following the facade pattern.
 * Refactored to use helper modules for reduced complexity.
 */
export class RelationshipNetworkService extends BaseService {
  private readonly crudService: RelationshipCRUDService;
  private readonly stmtCache: Map<string, any> = new Map();

  constructor(db: IDatabaseAccess) {
    super('RelationshipNetworkService', db);
    this.crudService = new RelationshipCRUDService(db);
  }

  protected async initializeService(): Promise<void> {
    await this.crudService.initialize();
  }

  /**
   * Prepare a statement with caching
   */
  private prepare(sql: string): any {
    if (!this.stmtCache.has(sql)) {
      // Single-hop IDatabaseAccess.prepare — no raw better-sqlite3 handle.
      this.stmtCache.set(sql, this.db!.prepare(sql));
    }
    const stmt = this.stmtCache.get(sql);
    if (!stmt) {
      throw new Error(
        `Failed to retrieve prepared statement for query: ${sql.substring(0, 50)}...`
      );
    }
    return stmt;
  }

  /**
   * Clear prepared statement cache
   */
  clearStatementCache(): void {
    this.stmtCache.clear();
  }

  /**
   * Traverse relationships from an entity and return related entities
   * Used by the kg:relation:traverse IPC handler
   *
   * @param entityId - Starting entity ID
   * @param _depth - Maximum depth to traverse (not used, kept for API compatibility)
   * @param relationType - Optional filter for specific relation type
   * @param direction - Direction to traverse: 'incoming', 'outgoing', or 'both'
   * @returns Array of related entities with their relationships
   */
  async traverseRelations(
    entityId: string,
    _depth: number = 1,
    relationType?: string,
    direction: 'incoming' | 'outgoing' | 'both' = 'both'
  ): Promise<ServiceResult<any[]>> {
    return safeExecute(
      async () => {
        const relationsResult = await this.crudService.getEntityRelations(
          entityId,
          direction
        );

        if (!relationsResult.success || !relationsResult.data) {
          return [];
        }

        const filteredRelations = await this.withoutKnownPersonallyMarkers(
          this.filterRelationsByType(
            withoutHiddenRelations(relationsResult.data),
            relationType
          )
        );
        const relatedEntityIds = this.extractRelatedEntityIds(
          filteredRelations,
          direction,
          entityId
        );

        return await batchGetEntities(
          this.db!,
          Array.from(relatedEntityIds),
          rowToEntity
        );
      },
      {
        service: this.serviceName,
        operation: 'traverseRelations',
      }
    );
  }

  /**
   * Story 95.3: drop the User → contact `knows` marker ("I know them") so a
   * traversal never walks through the user. Reads the `knows` sources' types
   * only when such a row is present.
   */
  private async withoutKnownPersonallyMarkers(
    relations: Relation[]
  ): Promise<Relation[]> {
    const knowsSources = new Set(
      relations
        .filter((r) => r.relation_type === KNOWN_PERSONALLY_RELATION_TYPE)
        .map((r) => r.from_entity_id)
    );
    if (knowsSources.size === 0) {
      return relations;
    }
    const sources: Array<{ id: string; type?: string }> =
      await batchGetEntities(this.db!, Array.from(knowsSources), rowToEntity);
    const userIds = new Set(
      sources.filter((e) => e.type === USER_ENTITY_TYPE).map((e) => e.id)
    );
    return relations.filter(
      (r) =>
        !(
          r.relation_type === KNOWN_PERSONALLY_RELATION_TYPE &&
          userIds.has(r.from_entity_id)
        )
    );
  }

  /**
   * Filters relations by type if specified
   */
  private filterRelationsByType(
    relations: Relation[],
    relationType?: string
  ): Relation[] {
    if (!relationType) {
      return relations;
    }
    return relations.filter((r) => r.relation_type === relationType);
  }

  /**
   * Extracts related entity IDs based on direction
   */
  private extractRelatedEntityIds(
    relations: Relation[],
    direction: 'incoming' | 'outgoing' | 'both',
    entityId: string
  ): Set<string> {
    const entityIds = new Set<string>();

    for (const relation of relations) {
      if (direction === 'incoming') {
        entityIds.add(relation.from_entity_id);
      } else if (direction === 'outgoing') {
        entityIds.add(relation.to_entity_id);
      } else {
        entityIds.add(relation.from_entity_id);
        entityIds.add(relation.to_entity_id);
      }
    }

    entityIds.delete(entityId);
    return entityIds;
  }

  /**
   * Find path between two entities (graph traversal)
   */
  async findPath(
    fromEntityId: string,
    toEntityId: string,
    maxDepth: number = 3,
    agent_scope?: AgentReadScope
  ): Promise<ServiceResult<Relation[][]>> {
    return safeExecute(
      async () => {
        const visited = new Set<string>();
        const queue: { entityId: string; path: Relation[] }[] = [
          { entityId: fromEntityId, path: [] },
        ];
        const paths: Relation[][] = [];
        let dequeued = 0;

        while (queue.length > 0 && paths.length < 10) {
          const current = queue.shift()!;
          dequeued += 1;
          if (dequeued % FIND_PATH_YIELD_CHUNK_NODES === 0) {
            await yieldToEventLoop();
          }

          if (this.shouldSkipNode(current, maxDepth, visited)) {
            continue;
          }

          visited.add(current.entityId);

          if (this.isTargetReached(current, toEntityId)) {
            paths.push(current.path);
            continue;
          }

          await this.exploreNeighbors(current, visited, queue, agent_scope);
        }

        return paths;
      },
      {
        service: this.serviceName,
        operation: 'findPath',
      }
    );
  }

  /**
   * Checks if node should be skipped during path finding
   */
  private shouldSkipNode(
    current: { entityId: string; path: Relation[] },
    maxDepth: number,
    visited: Set<string>
  ): boolean {
    return current.path.length > maxDepth || visited.has(current.entityId);
  }

  /**
   * Checks if target entity is reached
   */
  private isTargetReached(
    current: { entityId: string; path: Relation[] },
    toEntityId: string
  ): boolean {
    return current.entityId === toEntityId && current.path.length > 0;
  }

  /**
   * Explores neighbors and adds them to queue
   */
  private async exploreNeighbors(
    current: { entityId: string; path: Relation[] },
    visited: Set<string>,
    queue: { entityId: string; path: Relation[] }[],
    agent_scope?: AgentReadScope
  ): Promise<void> {
    // Story 72.5: with a scope, a hidden node is never expanded.
    const relationsResult = await this.crudService.getEntityRelations(
      current.entityId,
      'outgoing',
      agent_scope
    );

    if (!relationsResult.success || !relationsResult.data) {
      return;
    }

    for (const relation of withoutHiddenRelations(relationsResult.data)) {
      if (!visited.has(relation.to_entity_id)) {
        queue.push({
          entityId: relation.to_entity_id,
          path: [...current.path, relation],
        });
      }
    }
  }

  /**
   * Get network around an entity (subgraph)
   * OPTIMIZED: Uses recursive CTE for 10-100x performance improvement
   * Replaces BFS implementation that caused N+1 query problem
   *
   * Performance comparison:
   * - Old BFS: Depth 3 = 1 + 10 + 100 + 1,000 = 1,111 queries
   * - New CTE: Depth 3 = 1 query (all depths in single pass)
   *
   * @param options - Network query options (entity_id, depth, direction, relation_types)
   * @returns Set of entity IDs and array of relations
   */
  async getNetwork(
    options: NetworkQueryOptions
  ): Promise<ServiceResult<{ entities: Set<string>; relations: Relation[] }>> {
    return safeExecute(
      async () => {
        const maxDepth = options.depth || 1;
        const direction = options.direction || 'both';

        const { cteQuery, params } = buildNetworkCTEQuery(
          options,
          maxDepth,
          direction
        );

        // Canonical IDatabaseAccess primitive — no raw better-sqlite3 handle.
        const rows = await this.db!.all(cteQuery, params);

        const entities = new Set<string>();
        const relations: Relation[] = [];

        entities.add(options.entity_id);

        for (const row of rows) {
          entities.add(row.from_id);
          entities.add(row.to_id);
          relations.push(rowToRelation(row));
        }

        return { entities, relations };
      },
      {
        service: this.serviceName,
        operation: 'getNetwork',
      }
    );
  }

  /**
   * Get network graph for an entity using options object
   * Unified API for network traversal with flexible options
   *
   * @param options - Network graph options (entity_id, depth, direction, relation_types)
   * @returns ServiceResult with NetworkGraph structure
   */
  async getNetworkGraph(
    options: NetworkQueryOptions
  ): Promise<ServiceResult<NetworkGraph>> {
    return safeExecute(
      async () => {
        const startTime = Date.now();
        const maxDepth = options.depth || 1;
        const direction = options.direction || 'both';

        const rootEntity = this.getRootEntity(options.entity_id);

        if (maxDepth === 0) {
          return createSingleNodeResult(
            rootEntity,
            options.entity_id,
            startTime
          );
        }

        const { cteQuery, params } = buildNetworkCTEQuery(
          options,
          maxDepth,
          direction
        );

        // Canonical IDatabaseAccess primitive — no raw better-sqlite3 handle.
        const rows = await this.db!.all(cteQuery, params);

        const nodeMap = new Map<string, NetworkNode>();
        nodeMap.set(rootEntity.id, {
          entity: rootEntity,
          depth: 0,
          path: [rootEntity.id],
        });

        const entityIdsToFetch = extractEntityIdsToFetch(rows, nodeMap);
        const fetchedEntities = await batchGetEntities(
          this.db!,
          Array.from(entityIdsToFetch),
          rowToEntity
        );
        const entityLookup = buildEntityLookup(fetchedEntities);

        const { edges, cyclesDetected } = this.processNetworkRows(
          rows,
          nodeMap,
          entityLookup,
          rootEntity
        );

        return this.buildNetworkGraphResult({
          rootEntity,
          nodeMap,
          edges,
          maxDepth,
          cyclesDetected,
          startTime,
        });
      },
      {
        service: this.serviceName,
        operation: 'getNetworkGraph',
      }
    );
  }

  /**
   * Gets and validates root entity
   */
  private getRootEntity(entityId: string): any {
    // Single-hop IDatabaseAccess.prepare — no raw better-sqlite3 handle.
    const stmt = this.db!.prepare(
      'SELECT * FROM entities WHERE id = ? AND is_current = 1'
    );
    const rootRow = stmt.get(entityId) as any;

    if (!rootRow) {
      throw new Error(`Entity ${entityId} not found`);
    }

    return rowToEntity(rootRow);
  }

  /**
   * Processes network query rows into nodes and edges
   */
  private processNetworkRows(
    rows: any[],
    nodeMap: Map<string, NetworkNode>,
    entityLookup: Map<string, any>,
    rootEntity: any
  ): { edges: NetworkEdge[]; cyclesDetected: number } {
    const edgeSet = new Set<string>();
    const edges: NetworkEdge[] = [];
    const visitedNodes = new Set<string>();
    let cyclesDetected = 0;

    visitedNodes.add(rootEntity.id);

    for (const row of rows) {
      this.addNodeIfMissing(row.from_id, nodeMap, entityLookup, rootEntity.id);
      this.addNodeIfMissing(row.to_id, nodeMap, entityLookup, rootEntity.id);

      const edgeKey = `${row.from_id}->${row.to_id}`;
      if (!edgeSet.has(edgeKey)) {
        edges.push({
          from: row.from_id,
          to: row.to_id,
          relationType: row.type,
          properties: row.props ? JSON.parse(row.props) : undefined,
        });
        edgeSet.add(edgeKey);

        if (visitedNodes.has(row.to_id)) {
          cyclesDetected++;
        }
      }

      visitedNodes.add(row.from_id);
      visitedNodes.add(row.to_id);
    }

    return { edges, cyclesDetected };
  }

  /**
   * Adds node to map if missing
   */
  private addNodeIfMissing(
    entityId: string,
    nodeMap: Map<string, NetworkNode>,
    entityLookup: Map<string, any>,
    rootEntityId: string
  ): void {
    if (!entityId || nodeMap.has(entityId)) {
      return;
    }

    const entity = entityLookup.get(entityId);
    if (entity) {
      nodeMap.set(entityId, {
        entity,
        depth: 1,
        path: [rootEntityId, entityId],
      });
    }
  }

  /**
   * Builds final network graph result
   */
  private buildNetworkGraphResult(params: {
    rootEntity: any;
    nodeMap: Map<string, NetworkNode>;
    edges: NetworkEdge[];
    maxDepth: number;
    cyclesDetected: number;
    startTime: number;
  }): NetworkGraph {
    const nodes = Array.from(params.nodeMap.values());
    const endTime = Date.now();

    return {
      rootEntity: params.rootEntity,
      nodes,
      edges: params.edges,
      metadata: {
        totalNodes: nodes.length,
        totalEdges: params.edges.length,
        maxDepth: params.maxDepth,
        cyclesDetected: params.cyclesDetected,
        executionTimeMs: endTime - params.startTime,
      },
    };
  }

  /**
   * Get entity network using recursive CTE for optimal performance
   * Replaces BFS implementation with single query for 10x speedup
   *
   * @param entityId - Starting entity ID for network traversal
   * @param maxDepth - Maximum depth to traverse (default: 3, max: 5)
   * @param options - Additional filtering and traversal options
   * @returns NetworkGraph with entities, relations, and metadata
   */
  async getEntityNetwork(
    entityId: string,
    maxDepth: number = 3,
    options?: NetworkTraversalOptions
  ): Promise<ServiceResult<NetworkGraph>> {
    return safeExecute(
      async () => {
        const startTime = Date.now();

        validateEntityId(entityId);
        validateDepth(maxDepth);

        const rootEntity = validateAndGetEntity(
          entityId,
          this.prepare.bind(this),
          rowToEntity
        );

        if (maxDepth === 0) {
          return createSingleNodeResult(rootEntity, entityId, startTime);
        }

        const { query, params } = buildEntityNetworkQuery(
          entityId,
          maxDepth,
          options
        );
        const stmt = this.prepare(query);
        const rows = stmt.all(...params);

        const { nodes, edges, cyclesDetected } = processQueryResults(
          rows,
          entityId,
          rowToEntity
        );

        const endTime = Date.now();
        return {
          rootEntity,
          nodes,
          edges,
          metadata: {
            totalNodes: nodes.length,
            totalEdges: edges.length,
            maxDepth,
            cyclesDetected,
            executionTimeMs: endTime - startTime,
          },
        };
      },
      {
        service: this.serviceName,
        operation: 'getEntityNetwork',
      }
    );
  }
}
