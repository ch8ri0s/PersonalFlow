// SPDX-License-Identifier: EUPL-1.2
/** Helper functions extracted from DeduplicationOrchestrator to reduce file size */

import type { Entity, EntityType } from '../../../../../types/kg';
import type { ServiceResult } from '../../../../../utils/ServiceResultBuilder';
import type { EntityCluster } from './ClusteringService';
import type { NormalizedEntityWithDedupeKeys } from '../interfaces';
import type {
  DeduplicationPipelineResult,
  PipelineStageEvent,
  ResolvedDeduplicationConfig,
} from './DeduplicationOrchestrator.types';

export interface HashMatchResult {
  exactMatchClusters: EntityCluster[];
  exactMatchEntities: number;
  remainingEntities: NormalizedEntityWithDedupeKeys[];
}

/**
 * Perform hash-based exact match detection (Stage 0).
 * Groups entities by primary hash key to identify exact matches.
 */
export function performHashMatching(
  entities: NormalizedEntityWithDedupeKeys[]
): HashMatchResult {
  const keyGroups = new Map<string, NormalizedEntityWithDedupeKeys[]>();
  const entitiesWithoutKeys: NormalizedEntityWithDedupeKeys[] = [];

  for (const entity of entities) {
    const primaryKey = entity.dedupeKeys?.primary_key;
    if (!primaryKey) {
      entitiesWithoutKeys.push(entity);
      continue;
    }
    const group = keyGroups.get(primaryKey);
    if (group) {
      group.push(entity);
    } else {
      keyGroups.set(primaryKey, [entity]);
    }
  }

  const exactMatchClusters: EntityCluster[] = [];
  const matchedEntityIds = new Set<string>();

  for (const [primaryKey, group] of keyGroups) {
    if (group.length > 1) {
      const cluster: EntityCluster = {
        id: `hash-cluster-${primaryKey}`,
        entities: group,
        entityIds: group.map((e) => e.id),
        size: group.length,
        representative: group[0],
        representativeId: group[0].id,
        confidence: 1.0,
        matchType: 'exact',
      };
      exactMatchClusters.push(cluster);
      group.forEach((e) => matchedEntityIds.add(e.id));
    }
  }

  const remainingEntities = [
    ...entitiesWithoutKeys,
    ...entities.filter(
      (e) => !matchedEntityIds.has(e.id) && e.dedupeKeys?.primary_key
    ),
  ];

  return {
    exactMatchClusters,
    exactMatchEntities: matchedEntityIds.size,
    remainingEntities,
  };
}

/** Build the final pipeline result from all stage outputs. */
export function buildPipelineResult(opts: {
  entities: Entity[];
  hashMatchResult: HashMatchResult;
  blockingResult: {
    candidatePairs: Array<[any, any]>;
    blocksCreated: number;
    reductionRate: number;
    blockingTime: number;
    truncated: boolean;
    droppedPairs: number;
  };
  compResult: { comparisons: any[]; comparisonTime: number };
  matchResult: {
    matches: any[];
    duplicatesIdentified: number;
    matchingTime: number;
  };
  clusterResult: { clusters: EntityCluster[]; clusteringTime: number };
  preprocessingTime: number;
  hashMatchingTime: number;
  normalizedCount: number;
  mergedConfig: ResolvedDeduplicationConfig;
  eventLog: PipelineStageEvent[];
  startTime: number;
}): DeduplicationPipelineResult {
  const {
    entities,
    hashMatchResult,
    blockingResult,
    compResult,
    matchResult,
    clusterResult,
    preprocessingTime,
    hashMatchingTime,
    normalizedCount,
    mergedConfig,
    eventLog,
    startTime,
  } = opts;
  const totalTime = Date.now() - startTime;
  const allClusters = [
    ...hashMatchResult.exactMatchClusters,
    ...clusterResult.clusters,
  ];
  const totalDuplicatesFound =
    matchResult.duplicatesIdentified + hashMatchResult.exactMatchEntities;
  const combinedAverageClusterSize =
    allClusters.length > 0
      ? allClusters.reduce((sum, c) => sum + c.size, 0) / allClusters.length
      : 0;

  return {
    clusters: allClusters,
    totalEntities: entities.length,
    totalComparisons: blockingResult.candidatePairs.length,
    duplicatesFound: totalDuplicatesFound,
    executionTime: totalTime,
    truncated: blockingResult.truncated,
    droppedPairs: blockingResult.droppedPairs,
    stageMetrics: {
      preprocessing: {
        entitiesNormalized: normalizedCount,
        timeMs: preprocessingTime,
      },
      hash_matching: {
        exactMatchClusters: hashMatchResult.exactMatchClusters.length,
        exactMatchEntities: hashMatchResult.exactMatchEntities,
        entitiesSkipped:
          normalizedCount - hashMatchResult.remainingEntities.length,
        timeMs: hashMatchingTime,
      },
      blocking: {
        blocksCreated: blockingResult.blocksCreated,
        candidatePairs: blockingResult.candidatePairs.length,
        reductionRate: blockingResult.reductionRate,
        timeMs: blockingResult.blockingTime,
        truncated: blockingResult.truncated,
        droppedPairs: blockingResult.droppedPairs,
      },
      comparison: {
        pairsCompared: compResult.comparisons.length,
        timeMs: compResult.comparisonTime,
      },
      matching: {
        pairsMatched: matchResult.matches.length,
        duplicatesIdentified: matchResult.duplicatesIdentified,
        threshold: mergedConfig.threshold,
        timeMs: matchResult.matchingTime,
      },
      clustering: {
        clustersFormed: allClusters.length,
        averageClusterSize: combinedAverageClusterSize,
        timeMs: clusterResult.clusteringTime,
      },
    },
    config: mergedConfig,
    eventLog,
  };
}

/** Validate input entities for type consistency and unique IDs. */
export function validateInputEntities(
  entities: Entity[],
  entityType: EntityType
): ServiceResult<DeduplicationPipelineResult> | null {
  const mismatchedEntities = entities.filter((e) => e.type !== entityType);
  if (mismatchedEntities.length > 0) {
    const mismatchedIds = mismatchedEntities
      .slice(0, 5)
      .map((e) => e.id)
      .join(', ');
    return {
      success: false,
      error: `Entity type mismatch: ${mismatchedEntities.length} entities have type different from '${entityType}'. IDs: ${mismatchedIds}${mismatchedEntities.length > 5 ? '...' : ''}`,
      code: 400,
    };
  }

  const idSet = new Set<string>();
  const duplicateIds: string[] = [];
  for (const entity of entities) {
    if (idSet.has(entity.id)) duplicateIds.push(entity.id);
    idSet.add(entity.id);
  }
  if (duplicateIds.length > 0) {
    return {
      success: false,
      error: `Duplicate entity IDs found: ${duplicateIds.slice(0, 5).join(', ')}${duplicateIds.length > 5 ? '...' : ''}`,
      code: 400,
    };
  }

  return null;
}

/** Validate field weights configuration. */
export function validateFieldWeights(
  fieldWeights: Record<string, number>
): string[] {
  const errors: string[] = [];
  const weights = Object.entries(fieldWeights);
  for (const [field, weight] of weights) {
    if (weight < 0 || weight > 1) {
      errors.push(`Field weight for "${field}" must be between 0 and 1`);
    }
  }
  if (weights.length > 0) {
    const sum = weights.reduce((total, [, weight]) => total + weight, 0);
    if (Math.abs(sum - 1.0) > 0.01) {
      errors.push(
        `Field weights must sum to 1.0 (currently ${sum.toFixed(2)})`
      );
    }
  }
  return errors;
}

/** ServiceResult returned when an AbortSignal cancels the pipeline (PERF-02). */
export function cancelledPipelineResult<T = never>(): ServiceResult<T> {
  return {
    success: false,
    error: 'Deduplication cancelled',
    code: 'CANCELLED',
  };
}

/**
 * Returns a cancelled result when `signal` is aborted; otherwise null.
 * Call between pipeline stages so long scans can stop without finishing.
 */
export function abortIfRequested(
  signal: AbortSignal | undefined
): ServiceResult<never> | null {
  if (signal?.aborted) {
    return cancelledPipelineResult();
  }
  return null;
}
