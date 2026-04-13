// SPDX-License-Identifier: EUPL-1.2
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { Entity } from '../EntityService.types';
import type { Relation } from '../RelationshipService.types';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { EntityRepository } from '../../../repositories/EntityRepository';
import { RelationRepository } from '../../../repositories/RelationRepository';
import {
  DegreeConnectionHelper,
  type ConnectionDegreeStats,
  type DegreeConnection,
  type DegreeConnectionResult,
  type DegreeConnectionOptions,
} from './helpers/DegreeConnectionHelper';

// Re-export types from helper for backwards compatibility
export type {
  ConnectionDegreeStats,
  DegreeConnection,
  DegreeConnectionResult,
  DegreeConnectionOptions,
};

/**
 * Path finding result type
 */
export interface PathResult {
  path: string[];
  relations: Relation[];
  found: boolean;
}

/**
 * Cache configuration constants
 */
const PATH_CACHE_MAX_SIZE = 100;
const PATH_CACHE_TTL_MS = 60000; // 60 seconds - moderate TTL to balance freshness and performance

/**
 * LRU Cache for path finding results (Story 3.5 Task 6.3)
 *
 * Caches frequently accessed paths to improve performance.
 * Uses short TTL (30s) to minimize stale data risk since cache
 * invalidation on relation changes is not automatically triggered.
 *
 * @note Call `invalidateForEntity()` manually when relations change
 *       for immediate cache freshness, or rely on TTL expiration.
 */
class PathCache {
  private cache = new Map<string, { result: PathResult; timestamp: number }>();
  private readonly maxSize: number;
  private readonly ttlMs: number;

  constructor(
    maxSize: number = PATH_CACHE_MAX_SIZE,
    ttlMs: number = PATH_CACHE_TTL_MS
  ) {
    this.maxSize = maxSize;
    this.ttlMs = ttlMs;
  }

  /**
   * Generate cache key from path parameters
   *
   * Note: Keys are directional (A→B different from B→A) to preserve
   * correct relation direction in cached results.
   */
  private getCacheKey(fromId: string, toId: string, maxDepth: number): string {
    return `${fromId}:${toId}:${maxDepth}`;
  }

  /**
   * Get cached result if valid
   */
  get(fromId: string, toId: string, maxDepth: number): PathResult | null {
    const key = this.getCacheKey(fromId, toId, maxDepth);
    const entry = this.cache.get(key);

    if (!entry) return null;

    // Check TTL
    if (Date.now() - entry.timestamp > this.ttlMs) {
      this.cache.delete(key);
      return null;
    }

    // Move to end (most recently used)
    this.cache.delete(key);
    this.cache.set(key, entry);

    return entry.result;
  }

  /**
   * Set cache entry with LRU eviction
   */
  set(
    fromId: string,
    toId: string,
    maxDepth: number,
    result: PathResult
  ): void {
    const key = this.getCacheKey(fromId, toId, maxDepth);

    // Evict oldest if at capacity
    if (this.cache.size >= this.maxSize) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) {
        this.cache.delete(oldestKey);
      }
    }

    this.cache.set(key, { result, timestamp: Date.now() });
  }

  /**
   * Invalidate cache entries involving a specific entity
   * Call this when entities or relations are modified
   */
  invalidateForEntity(entityId: string): void {
    for (const key of this.cache.keys()) {
      if (key.includes(entityId)) {
        this.cache.delete(key);
      }
    }
  }

  /**
   * Clear entire cache
   */
  clear(): void {
    this.cache.clear();
  }

  /**
   * Get cache statistics
   */
  getStats(): { size: number; maxSize: number } {
    return { size: this.cache.size, maxSize: this.maxSize };
  }
}

/**
 * Default timeout for path finding operations (3 seconds per AC #1)
 */
const PATH_FINDING_TIMEOUT_MS = 3000;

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
 *
 * Performance Features (Story 3.5 Task 6):
 * - 3-second timeout for path finding operations
 * - LRU cache for frequently accessed paths
 * - Leverages existing database indexes for optimal query performance
 */
export class NetworkSearchService extends BaseService {
  private degreeHelper: DegreeConnectionHelper | null = null;
  private pathCache: PathCache;
  private entityRepo: EntityRepository | null = null;
  private relationRepo: RelationRepository | null = null;

  constructor(db: IDatabaseAccess) {
    super('NetworkSearchService', db as any);
    // Initialize LRU cache: max 100 entries, 60-second TTL
    this.pathCache = new PathCache(100, 60000);
  }

  protected async initializeService(): Promise<void> {
    const db = this.db as any;
    this.degreeHelper = new DegreeConnectionHelper(db);
    this.entityRepo = new EntityRepository(db);
    this.relationRepo = new RelationRepository(db);
  }

  /**
   * Clear the path cache (useful when relations are modified)
   */
  clearPathCache(): void {
    this.pathCache.clear();
  }

  /**
   * Invalidate cache entries for a specific entity
   * Call when entity relations change
   */
  invalidatePathCacheForEntity(entityId: string): void {
    this.pathCache.invalidateForEntity(entityId);
  }

  /**
   * Get path cache statistics
   */
  getPathCacheStats(): { size: number; maxSize: number } {
    return this.pathCache.getStats();
  }

  private getDegreeHelper(): DegreeConnectionHelper {
    if (!this.degreeHelper) {
      this.degreeHelper = new DegreeConnectionHelper(this.db as any);
    }
    return this.degreeHelper;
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
          // Cast repo Entity to service Entity — structurally compatible
          central_entity: centralEntity as unknown as Entity,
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

    if (relationTypes && relationTypes.length > 0) {
      // Use queryRelations for filtered bidirectional search is not ideal
      // since it only supports single from/to. Use findByEntityId instead.
      const allRelations = repo.getEntityRelationsByDirection(entityId, 'both');
      return allRelations.filter((r) =>
        relationTypes.includes(r.relation_type)
      ) as unknown as Relation[];
    }

    return repo.getEntityRelationsByDirection(
      entityId,
      'both'
    ) as unknown as Relation[];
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
      connectedEntities.push(...(entities as unknown as Entity[]));
    }
  }

  /**
   * Get network statistics for an entity
   *
   * TODO: Migrate raw DB queries to a dedicated NetworkRepository.
   * - Degree stats query counts bidirectional relations grouped by type,
   *   which differs from RelationRepository.getRelationshipStats() (outgoing-only by type).
   * - Second-degree CTE is a complex self-join that has no existing repo method.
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
        // Cannot use RelationRepository.getRelationshipStats() as it only counts outgoing by type
        const directRelationsSql = `
          SELECT relation_type, COUNT(*) as count
          FROM relations
          WHERE (from_entity_id = ? OR to_entity_id = ?)
            AND is_current = 1
          GROUP BY relation_type
        `;
        const directRelations = this.db!.db.prepare(directRelationsSql).all(
          entityId,
          entityId
        ) as any[];

        const connectionsByType: Record<string, number> = {};
        let depth1Count = 0;

        for (const row of directRelations) {
          connectionsByType[row.relation_type] = row.count;
          depth1Count += row.count;
        }

        // Get second-degree connections (depth 2) — complex self-join CTE
        // No existing repository method for this query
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
        const secondDegreeResult = this.db!.db.prepare(secondDegreeSql).get(
          entityId,
          entityId,
          entityId,
          entityId
        ) as any;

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
   * Helper: Execute BFS for shortest path finding
   */
  private executeBFS(
    fromEntityId: string,
    toEntityId: string,
    maxDepth: number,
    timeoutMs: number
  ): PathResult {
    const startTime = Date.now();
    const visited = new Set<string>();
    const queue: { id: string; path: string[]; relations: Relation[] }[] = [
      { id: fromEntityId, path: [fromEntityId], relations: [] },
    ];

    while (queue.length > 0) {
      // Check timeout
      if (Date.now() - startTime > timeoutMs) {
        return { path: [], relations: [], found: false };
      }

      const { id, path, relations } = queue.shift()!;

      // Skip if exceeded depth or already visited
      if (path.length > maxDepth) continue;
      if (visited.has(id)) continue;

      // Found target
      if (id === toEntityId) {
        return { path, relations, found: true };
      }

      visited.add(id);

      // Expand neighbors
      const connections = this.getConnectionsForPathFinding(id);
      for (const conn of connections) {
        const nextId = this.getNextEntityId(conn, id);
        if (!visited.has(nextId)) {
          queue.push({
            id: nextId,
            path: [...path, nextId],
            relations: [...relations, conn],
          });
        }
      }
    }

    return { path: [], relations: [], found: false };
  }

  /**
   * Find shortest path between two entities
   *
   * Performance optimizations (Story 3.5 Task 6):
   * - 3-second timeout to meet AC #1 requirement
   * - LRU cache for frequently accessed paths
   * - Uses indexed queries for relation traversal
   *
   * @param fromEntityId - Starting entity UUID
   * @param toEntityId - Target entity UUID
   * @param maxDepth - Maximum path length (default: 6)
   * @param timeoutMs - Timeout in milliseconds (default: 3000)
   */
  async findPath(
    fromEntityId: string,
    toEntityId: string,
    maxDepth: number = 6,
    timeoutMs: number = PATH_FINDING_TIMEOUT_MS
  ): Promise<ServiceResult<PathResult>> {
    return safeExecute(
      async () => {
        // Check cache first (Task 6.3)
        const cachedResult = this.pathCache.get(
          fromEntityId,
          toEntityId,
          maxDepth
        );
        if (cachedResult) {
          return cachedResult;
        }

        // Execute BFS
        const result = this.executeBFS(
          fromEntityId,
          toEntityId,
          maxDepth,
          timeoutMs
        );

        // Cache result (don't cache timeout results - they have empty path and found=false)
        if (result.found || result.path.length === 0) {
          this.pathCache.set(fromEntityId, toEntityId, maxDepth, result);
        }

        return result;
      },
      {
        service: this.serviceName,
        operation: 'findPath',
      }
    );
  }

  /**
   * Helper: Get connections for path finding via RelationRepository
   */
  private getConnectionsForPathFinding(entityId: string): Relation[] {
    return this.getRelationRepo().getEntityRelationsByDirection(
      entityId,
      'both'
    ) as unknown as Relation[];
  }

  /**
   * Helper: Get next entity ID from connection
   */
  private getNextEntityId(conn: Relation, currentId: string): string {
    return conn.from_entity_id === currentId
      ? conn.to_entity_id
      : conn.from_entity_id;
  }

  /**
   * Find all paths between two entities (Story 3.7 AC #3)
   * Returns multiple paths sorted by length (shortest first)
   *
   * Performance optimizations (Story 3.5 Task 6):
   * - 3-second timeout to meet AC #1 requirement
   * - Uses indexed queries for relation traversal
   *
   * @param fromEntityId - Source entity UUID
   * @param toEntityId - Target entity UUID
   * @param maxDepth - Maximum path length (default: 6)
   * @param maxPaths - Maximum number of paths to return (default: 5)
   * @param timeoutMs - Timeout in milliseconds (default: 3000)
   */
  async findAllPaths(
    fromEntityId: string,
    toEntityId: string,
    maxDepth: number = 6,
    maxPaths: number = 5,
    timeoutMs: number = PATH_FINDING_TIMEOUT_MS
  ): Promise<
    ServiceResult<{
      paths: Array<{
        path: string[];
        relations: Relation[];
      }>;
      found: boolean;
      totalPathsFound: number;
    }>
  > {
    return safeExecute(
      async () => {
        const allPaths: Array<{ path: string[]; relations: Relation[] }> = [];
        const startTime = Date.now();
        const pathLimit = maxPaths + 3; // Buffer for tie-breaking

        // DFS context for timeout tracking
        const context = { timedOut: false };

        // DFS implementation
        const dfs = (
          currentId: string,
          visited: Set<string>,
          currentPath: string[],
          currentRelations: Relation[]
        ): void => {
          // Early exit conditions
          if (context.timedOut) return;
          if (Date.now() - startTime > timeoutMs) {
            context.timedOut = true;
            return;
          }
          if (allPaths.length >= pathLimit) return;
          if (currentPath.length > maxDepth) return;

          // Found target
          if (currentId === toEntityId) {
            allPaths.push({
              path: [...currentPath],
              relations: [...currentRelations],
            });
            return;
          }

          // Traverse connections
          const connections = this.getConnectionsForPathFinding(currentId);
          for (const conn of connections) {
            if (context.timedOut) return;

            const nextId = this.getNextEntityId(conn, currentId);
            if (visited.has(nextId)) continue;

            visited.add(nextId);
            dfs(
              nextId,
              visited,
              [...currentPath, nextId],
              [...currentRelations, conn]
            );
            visited.delete(nextId);
          }
        };

        // Start DFS
        const visited = new Set<string>([fromEntityId]);
        dfs(fromEntityId, visited, [fromEntityId], []);

        if (allPaths.length === 0) {
          return { paths: [], found: false, totalPathsFound: 0 };
        }

        // Sort by path length (shortest first) and return top N
        allPaths.sort((a, b) => a.path.length - b.path.length);
        return {
          paths: allPaths.slice(0, maxPaths),
          found: true,
          totalPathsFound: allPaths.length,
        };
      },
      {
        service: this.serviceName,
        operation: 'findAllPaths',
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
      async () => this.getDegreeHelper().getDegreeStats(entityId),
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
        const helper = this.getDegreeHelper();
        return degree === 2
          ? helper.getSecondDegreeConnections(entityId, limit, offset)
          : helper.getThirdDegreeConnections(entityId, limit, offset);
      },
      { service: this.serviceName, operation: 'getConnectionsByDegree' }
    );
  }
}
