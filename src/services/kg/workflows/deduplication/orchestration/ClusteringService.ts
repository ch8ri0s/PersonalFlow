// SPDX-License-Identifier: EUPL-1.2
import type { ServiceResult } from '../../../../../utils/ServiceResultBuilder';
import type { NormalizedEntity } from '../interfaces';
import { UnionFind } from '../clustering/UnionFind';
import type {
  EntityCluster,
  MatchResult,
} from './DeduplicationOrchestrator.types';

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

// EntityCluster is defined in DeduplicationOrchestrator.types (relocated to
// break an import cycle) and re-exported here for backward compatibility.
export type { EntityCluster };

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
      const duplicatePairs = this.filterDuplicatePairs(matchResults);
      if (duplicatePairs.length === 0) {
        return {
          success: true,
          data: [],
          message: 'No clusters formed (no duplicates found)',
        };
      }

      const { entityMap, fieldScoresMap } =
        this.buildEntityMaps(duplicatePairs);
      const uf = this.buildUnionFind(duplicatePairs);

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
      for (const memberIds of Array.from(clusterMap.values())) {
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
          fieldScores: fieldScoresMap,
          // Real cluster confidence: average of the intra-cluster pair
          // scores. Persisted as the duplicate group's confidence_score —
          // it must reflect the actual match strength, NOT the scan
          // threshold (the old behavior pinned every 2-entity group at
          // reviewThreshold, below the duplicates page's 0.7 default
          // confidence filter, hiding all detected duplicates).
          confidence: this.averageIntraClusterScore(memberIds, duplicatePairs),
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
   * Average similarity score across the duplicate pairs whose BOTH endpoints
   * belong to the cluster. Undefined when no intra-cluster pair exists
   * (defensive — union-find clusters are built from these pairs, so at
   * least one always should).
   */
  private averageIntraClusterScore(
    memberIds: Set<string>,
    duplicatePairs: MatchResult[]
  ): number | undefined {
    const scores = duplicatePairs
      .filter(
        (match) =>
          memberIds.has(match.pair[0].id) && memberIds.has(match.pair[1].id)
      )
      .map((match) => match.score);
    if (scores.length === 0) return undefined;
    return scores.reduce((sum, score) => sum + score, 0) / scores.length;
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

  /**
   * Filter duplicate pairs from match results
   */
  private filterDuplicatePairs(matchResults: MatchResult[]): MatchResult[] {
    if (matchResults.length === 0) {
      return [];
    }
    return matchResults.filter((match) => match.isDuplicate);
  }

  /**
   * Build entity and field scores maps
   */
  private buildEntityMaps(duplicatePairs: MatchResult[]): {
    entityMap: Map<string, NormalizedEntity>;
    fieldScoresMap: Record<string, Record<string, number>>;
  } {
    const entityMap = new Map<string, NormalizedEntity>();
    const fieldScoresMap: Record<string, Record<string, number>> = {};

    for (const match of duplicatePairs) {
      const [entity1, entity2] = match.pair;
      entityMap.set(entity1.id, entity1);
      entityMap.set(entity2.id, entity2);

      if (match.similarityScore?.fieldScores) {
        this.updateFieldScores(
          entity1.id,
          match.similarityScore.fieldScores,
          fieldScoresMap
        );
        this.updateFieldScores(
          entity2.id,
          match.similarityScore.fieldScores,
          fieldScoresMap
        );
      }
    }

    return { entityMap, fieldScoresMap };
  }

  /**
   * Update field scores for an entity
   */
  private updateFieldScores(
    entityId: string,
    fieldScores: Record<string, number>,
    fieldScoresMap: Record<string, Record<string, number>>
  ): void {
    if (!fieldScoresMap[entityId]) {
      fieldScoresMap[entityId] = {};
    }

    Object.entries(fieldScores).forEach(([field, score]) => {
      fieldScoresMap[entityId][field] = Math.max(
        fieldScoresMap[entityId][field] || 0,
        score
      );
    });
  }

  /**
   * Build union-find structure from duplicate pairs
   */
  private buildUnionFind(duplicatePairs: MatchResult[]): UnionFind {
    const uf = new UnionFind();

    for (const match of duplicatePairs) {
      const [entity1, entity2] = match.pair;
      uf.union(entity1.id, entity2.id);
    }

    return uf;
  }
}
