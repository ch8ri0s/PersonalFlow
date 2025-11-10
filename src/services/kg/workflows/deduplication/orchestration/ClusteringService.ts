import type { ServiceResult } from '../../../../../types/services';
import type { NormalizedEntity } from '../interfaces';
import type { MatchResult } from './MatchingService';

/**
 * ClusteringService - Phase 3.2: Grouping Duplicates into Merge Sets
 *
 * Purpose:
 * Groups duplicate entity pairs into clusters using graph algorithms to handle
 * transitive relationships. If A=B and B=C, then A, B, and C form one cluster.
 *
 * Key Features:
 * - Union-Find (Disjoint Set) algorithm for efficient clustering
 * - Transitive duplicate detection (A=B, B=C → A=B=C cluster)
 * - Filters non-duplicate pairs automatically
 * - Calculates cluster representative (entity with highest average similarity)
 * - No auto-merge logic (manual merge only)
 *
 * Architecture:
 * - Stateless service (no instance state)
 * - ServiceResult pattern for consistent error handling
 * - O(n * α(n)) time complexity (nearly linear with inverse Ackermann function)
 * - Space complexity: O(n) where n is number of entities
 *
 * Usage:
 * ```typescript
 * const clusteringService = new ClusteringService();
 *
 * // Build clusters from duplicate pairs
 * const result = clusteringService.buildClusters(matchResults);
 * for (const cluster of result.data) {
 *   console.log(`Cluster of ${cluster.size} entities:`, cluster.entityIds);
 *   console.log(`Representative:`, cluster.representative?.id);
 * }
 * ```
 */

/**
 * A cluster of duplicate entities that should be merged
 */
export interface EntityCluster {
  /** All entities in the cluster */
  entities: NormalizedEntity[];
  /** Entity IDs in the cluster (for quick lookup) */
  entityIds: string[];
  /** Number of entities in cluster */
  size: number;
  /** Representative entity (entity with highest average similarity score) */
  representative?: NormalizedEntity;
}

/**
 * Union-Find data structure for efficient clustering
 *
 * This data structure supports two operations:
 * - union(a, b): Merge sets containing a and b
 * - find(a): Find the root/representative of set containing a
 *
 * With path compression and union by rank, both operations are O(α(n))
 * where α is the inverse Ackermann function (effectively constant).
 */
class UnionFind {
  private parent: Map<string, string> = new Map();
  private rank: Map<string, number> = new Map();

  /**
   * Find the root of the set containing element x
   * Uses path compression for optimization
   */
  find(x: string): string {
    if (!this.parent.has(x)) {
      this.parent.set(x, x);
      this.rank.set(x, 0);
      return x;
    }

    const parent = this.parent.get(x)!;

    // If x is its own parent, it's the root
    if (parent === x) {
      return x;
    }

    // Path compression: recursively find root and point x directly to it
    const root = this.find(parent);
    this.parent.set(x, root);
    return root;
  }

  /**
   * Union sets containing x and y
   * Uses union by rank for balanced trees
   */
  union(x: string, y: string): void {
    const rootX = this.find(x);
    const rootY = this.find(y);

    if (rootX === rootY) {
      return; // Already in same set
    }

    // Union by rank: attach smaller tree under larger tree
    const rankX = this.rank.get(rootX) || 0;
    const rankY = this.rank.get(rootY) || 0;

    if (rankX < rankY) {
      this.parent.set(rootX, rootY);
    } else if (rankX > rankY) {
      this.parent.set(rootY, rootX);
    } else {
      this.parent.set(rootY, rootX);
      this.rank.set(rootX, rankX + 1);
    }
  }

  /**
   * Get all unique roots (cluster representatives)
   */
  getRoots(): Set<string> {
    const roots = new Set<string>();
    for (const id of Array.from(this.parent.keys())) {
      roots.add(this.find(id));
    }
    return roots;
  }

  /**
   * Get all elements in the same set as x
   */
  getSet(root: string): Set<string> {
    const set = new Set<string>();
    for (const id of Array.from(this.parent.keys())) {
      if (this.find(id) === root) {
        set.add(id);
      }
    }
    return set;
  }
}

export class ClusteringService {
  /**
   * Build clusters from match results using Union-Find algorithm
   *
   * @param matchResults - Array of match results from MatchingService
   * @returns ServiceResult with array of EntityClusters
   *
   * @example
   * ```typescript
   * const result = clusteringService.buildClusters(matchResults);
   * if (result.success) {
   *   for (const cluster of result.data) {
   *     console.log(`Found cluster of ${cluster.size} duplicates`);
   *     // Present to user for manual merge decision
   *   }
   * }
   * ```
   */
  buildClusters(matchResults: MatchResult[]): ServiceResult<EntityCluster[]> {
    try {
      // Handle empty input
      if (matchResults.length === 0) {
        return {
          success: true,
          data: [],
          message: 'No match results to cluster',
        };
      }

      // Filter to only duplicate pairs
      const duplicatePairs = matchResults.filter((match) => match.isDuplicate);

      if (duplicatePairs.length === 0) {
        return {
          success: true,
          data: [],
          message: 'No clusters formed (no duplicates found)',
        };
      }

      // Build entity map for quick lookup
      const entityMap = new Map<string, NormalizedEntity>();
      for (const match of duplicatePairs) {
        const [entity1, entity2] = match.pair;
        entityMap.set(entity1.id, entity1);
        entityMap.set(entity2.id, entity2);
      }

      // Build clusters using Union-Find
      const uf = new UnionFind();

      for (const match of duplicatePairs) {
        const [entity1, entity2] = match.pair;
        uf.union(entity1.id, entity2.id);
      }

      // Group entities by cluster root
      const clusterMap = new Map<string, Set<string>>();
      for (const root of Array.from(uf.getRoots())) {
        const members = uf.getSet(root);
        if (members.size > 1) {
          // Only include clusters with 2+ entities
          clusterMap.set(root, members);
        }
      }

      // Build score map for representative selection
      const scoreMap = this.buildScoreMap(duplicatePairs);

      // Convert to EntityCluster array
      const clusters: EntityCluster[] = [];
      for (const [_root, memberIds] of Array.from(clusterMap.entries())) {
        const entities = Array.from(memberIds)
          .map((id: string) => entityMap.get(id)!)
          .filter(Boolean);

        // Calculate representative (entity with highest average score)
        const representative = this.findRepresentative(entities, scoreMap);

        clusters.push({
          entities,
          entityIds: Array.from(memberIds),
          size: entities.length,
          representative,
        });
      }

      // Return appropriate message based on results
      if (clusters.length === 0) {
        return {
          success: true,
          data: [],
          message: 'No clusters formed (no duplicates found)',
        };
      }

      // Calculate statistics
      const totalEntities = entityMap.size;
      const averageClusterSize =
        clusters.reduce((sum, c) => sum + c.size, 0) / clusters.length;

      return {
        success: true,
        data: clusters,
        message: `${clusters.length} clusters formed from ${totalEntities} entities (avg size: ${averageClusterSize.toFixed(1)})`,
      };
    } catch (error) {
      return {
        success: false,
        error: `Clustering failed: ${error}`,
        code: 500,
      };
    }
  }

  /**
   * Build a map of entity scores for representative selection
   * Score for entity = average of all similarity scores involving that entity
   */
  private buildScoreMap(duplicatePairs: MatchResult[]): Map<string, number[]> {
    const scoreMap = new Map<string, number[]>();

    for (const match of duplicatePairs) {
      const [entity1, entity2] = match.pair;
      const score = match.score;

      if (!scoreMap.has(entity1.id)) {
        scoreMap.set(entity1.id, []);
      }
      if (!scoreMap.has(entity2.id)) {
        scoreMap.set(entity2.id, []);
      }

      scoreMap.get(entity1.id)!.push(score);
      scoreMap.get(entity2.id)!.push(score);
    }

    return scoreMap;
  }

  /**
   * Find the representative entity (one with highest average similarity score)
   */
  private findRepresentative(
    entities: NormalizedEntity[],
    scoreMap: Map<string, number[]>
  ): NormalizedEntity | undefined {
    if (entities.length === 0) {
      return undefined;
    }

    let bestEntity = entities[0];
    let bestAvgScore = 0;

    for (const entity of entities) {
      const scores = scoreMap.get(entity.id) || [];
      const avgScore =
        scores.length > 0
          ? scores.reduce((sum, s) => sum + s, 0) / scores.length
          : 0;

      if (avgScore > bestAvgScore) {
        bestAvgScore = avgScore;
        bestEntity = entity;
      }
    }

    return bestEntity;
  }
}
