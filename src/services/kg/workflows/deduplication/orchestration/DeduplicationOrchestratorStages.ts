// SPDX-License-Identifier: EUPL-1.2
/**
 * Pipeline stage runners for DeduplicationOrchestrator.
 * Each function is one stage: emit started/failed/completed, call the
 * injected service, return a typed success or ServiceResult error.
 */
import type { Entity, EntityType } from '../../../../../types/kg';
import type { ServiceResult } from '../../../../../utils/ServiceResultBuilder';
import type {
  NormalizedEntity,
  NormalizedEntityWithDedupeKeys,
} from '../interfaces';
import { logger } from '../../../../../utils/logger';
import {
  performHashMatching,
  type HashMatchResult,
} from './DeduplicationOrchestratorHelpers';
import type {
  ComparisonResult,
  DeduplicationPipelineResult,
  EntityCluster,
  MatchResult,
  OrchestratorDependencies,
  PipelineStageEvent,
  ResolvedDeduplicationConfig,
} from './DeduplicationOrchestrator.types';

type StageError = {
  success: false;
  error: ServiceResult<DeduplicationPipelineResult>;
};

function stageFailed(
  emitStageEvent: (e: PipelineStageEvent) => void,
  stage: PipelineStageEvent['stage'],
  message: string | undefined,
  label: string
): StageError {
  emitStageEvent({
    stage,
    status: 'failed',
    timestamp: new Date(),
    error: message,
  });
  return {
    success: false,
    error: {
      success: false,
      error: `${label}: ${message}`,
      code: 500,
    },
  };
}

export function runPreprocessing(
  deps: OrchestratorDependencies,
  entities: Entity[],
  entityType: EntityType,
  emitStageEvent: (e: PipelineStageEvent) => void
):
  | { success: true; normalized: NormalizedEntity[]; preprocessingTime: number }
  | StageError {
  emitStageEvent({
    stage: 'preprocessing',
    status: 'started',
    timestamp: new Date(),
  });
  const preprocessingStart = Date.now();
  const normalizedResult = deps.preprocessingService.batchNormalize(
    entities,
    entityType
  );

  if (!normalizedResult.success || !normalizedResult.data) {
    return stageFailed(
      emitStageEvent,
      'preprocessing',
      normalizedResult.error,
      'Preprocessing failed'
    );
  }

  const normalized = normalizedResult.data;
  const preprocessingTime = Date.now() - preprocessingStart;

  // Aggregates only: serializing every entity's normalized fields was O(n)
  // JSON work per scan on the main process and wrote PII (names, emails,
  // phone numbers) into the logs.
  logger.info('Deduplication: preprocessing completed', {
    entity_count: normalized.length,
    entities_with_blocking_keys: normalized.filter(
      (e) => e.blockingKeys.length > 0
    ).length,
  });

  emitStageEvent({
    stage: 'preprocessing',
    status: 'completed',
    timestamp: new Date(),
    metrics: {
      entitiesNormalized: normalized.length,
      timeMs: preprocessingTime,
    },
  });

  return { success: true, normalized, preprocessingTime };
}

export function runHashMatching(
  normalized: NormalizedEntityWithDedupeKeys[],
  emitStageEvent: (e: PipelineStageEvent) => void
): { hashMatchResult: HashMatchResult; hashMatchingTime: number } {
  emitStageEvent({
    stage: 'hash_matching',
    status: 'started',
    timestamp: new Date(),
  });
  const hashMatchingStart = Date.now();
  const hashMatchResult = performHashMatching(normalized);
  const hashMatchingTime = Date.now() - hashMatchingStart;

  logger.info('Deduplication: hash matching completed', {
    exact_match_clusters: hashMatchResult.exactMatchClusters.length,
    exact_match_entities: hashMatchResult.exactMatchEntities,
    entities_for_further_processing: hashMatchResult.remainingEntities.length,
  });

  emitStageEvent({
    stage: 'hash_matching',
    status: 'completed',
    timestamp: new Date(),
    metrics: {
      exactMatchClusters: hashMatchResult.exactMatchClusters.length,
      exactMatchEntities: hashMatchResult.exactMatchEntities,
      entitiesSkipped:
        normalized.length - hashMatchResult.remainingEntities.length,
      timeMs: hashMatchingTime,
    },
  });

  return { hashMatchResult, hashMatchingTime };
}

export interface RunBlockingOptions {
  deps: OrchestratorDependencies;
  entitiesForBlocking: NormalizedEntityWithDedupeKeys[];
  totalEntityCount: number;
  mergedConfig: ResolvedDeduplicationConfig;
  emitStageEvent: (e: PipelineStageEvent) => void;
}

export function runBlocking(
  options: RunBlockingOptions
):
  | {
      success: true;
      candidatePairs: Array<[NormalizedEntity, NormalizedEntity]>;
      blocksCreated: number;
      reductionRate: number;
      blockingTime: number;
      truncated: boolean;
      droppedPairs: number;
    }
  | StageError {
  const {
    deps,
    entitiesForBlocking,
    totalEntityCount,
    mergedConfig,
    emitStageEvent,
  } = options;
  emitStageEvent({
    stage: 'blocking',
    status: 'started',
    timestamp: new Date(),
  });
  const blockingStart = Date.now();
  const maxPossiblePairs = (totalEntityCount * (totalEntityCount - 1)) / 2;
  let candidatePairs: Array<[NormalizedEntity, NormalizedEntity]>;
  let blocksCreated = 0;
  let reductionRate = 0;

  if (mergedConfig.useBlocking) {
    const blocksResult = deps.blockingService.createBlocks(entitiesForBlocking);
    if (!blocksResult.success || !blocksResult.data) {
      return stageFailed(
        emitStageEvent,
        'blocking',
        blocksResult.error,
        'Blocking failed'
      );
    }
    blocksCreated = blocksResult.data.size;
    const pairsResult = deps.blockingService.getCandidatePairs(
      blocksResult.data
    );
    if (!pairsResult.success || !pairsResult.data) {
      return stageFailed(
        emitStageEvent,
        'blocking',
        pairsResult.error,
        'Candidate pair generation failed'
      );
    }
    candidatePairs = pairsResult.data;
    reductionRate =
      ((maxPossiblePairs - candidatePairs.length) / maxPossiblePairs) * 100;
    // Aggregates only — logging every block's key and member ids was O(n)
    // serialization per scan and leaked blocking keys (derived from
    // names/emails) into the logs.
    logger.info('Deduplication: blocking completed', {
      blocks_created: blocksResult.data.size,
      candidate_pairs: candidatePairs.length,
      largest_block: Math.max(
        0,
        ...Array.from(blocksResult.data.values(), (ents) => ents.length)
      ),
    });
  } else {
    candidatePairs = [];
    for (let i = 0; i < entitiesForBlocking.length; i++) {
      for (let j = i + 1; j < entitiesForBlocking.length; j++) {
        candidatePairs.push([entitiesForBlocking[i], entitiesForBlocking[j]]);
      }
    }
  }

  let truncated = false;
  let droppedPairs = 0;
  if (
    mergedConfig.maxCandidates &&
    candidatePairs.length > mergedConfig.maxCandidates
  ) {
    truncated = true;
    droppedPairs = candidatePairs.length - mergedConfig.maxCandidates;
    logger.warn('Deduplication: candidate pairs truncated by maxCandidates', {
      candidate_pairs_before: candidatePairs.length,
      candidate_pairs_after: mergedConfig.maxCandidates,
      max_candidates: mergedConfig.maxCandidates,
      dropped_pairs: droppedPairs,
    });
    candidatePairs = candidatePairs.slice(0, mergedConfig.maxCandidates);
  }

  const blockingTime = Date.now() - blockingStart;
  emitStageEvent({
    stage: 'blocking',
    status: 'completed',
    timestamp: new Date(),
    metrics: {
      blocksCreated,
      candidatePairs: candidatePairs.length,
      reductionRate,
      timeMs: blockingTime,
      truncated,
      droppedPairs,
    },
  });
  return {
    success: true,
    candidatePairs,
    blocksCreated,
    reductionRate,
    blockingTime,
    truncated,
    droppedPairs,
  };
}

export interface RunComparisonOptions {
  deps: OrchestratorDependencies;
  candidatePairs: Array<[NormalizedEntity, NormalizedEntity]>;
  entityType: EntityType;
  emitStageEvent: (e: PipelineStageEvent) => void;
  onProgress: (compared: number, total: number) => void;
}

export async function runComparison(
  options: RunComparisonOptions
): Promise<
  | { success: true; comparisons: ComparisonResult[]; comparisonTime: number }
  | StageError
> {
  const { deps, candidatePairs, entityType, emitStageEvent, onProgress } =
    options;
  emitStageEvent({
    stage: 'comparison',
    status: 'started',
    timestamp: new Date(),
  });
  const comparisonStart = Date.now();
  const comparisonResult = await deps.comparisonService.batchCompare(
    candidatePairs,
    entityType,
    onProgress
  );
  if (!comparisonResult.success || !comparisonResult.data) {
    return stageFailed(
      emitStageEvent,
      'comparison',
      comparisonResult.error,
      'Comparison failed'
    );
  }
  const comparisonTime = Date.now() - comparisonStart;
  emitStageEvent({
    stage: 'comparison',
    status: 'completed',
    timestamp: new Date(),
    metrics: {
      pairsCompared: comparisonResult.data.length,
      timeMs: comparisonTime,
    },
  });
  return {
    success: true,
    comparisons: comparisonResult.data,
    comparisonTime,
  };
}

export interface RunMatchingOptions {
  deps: OrchestratorDependencies;
  comparisons: ComparisonResult[];
  entityType: EntityType;
  threshold: number;
  emitStageEvent: (e: PipelineStageEvent) => void;
}

export function runMatching(
  options: RunMatchingOptions
):
  | {
      success: true;
      matches: MatchResult[];
      duplicatesIdentified: number;
      matchingTime: number;
    }
  | StageError {
  const { deps, comparisons, entityType, threshold, emitStageEvent } =
    options;
  emitStageEvent({
    stage: 'matching',
    status: 'started',
    timestamp: new Date(),
  });
  const matchingStart = Date.now();
  const matchingResult = deps.matchingService.batchMatch(
    comparisons,
    entityType,
    threshold
  );
  if (!matchingResult.success || !matchingResult.data) {
    return stageFailed(
      emitStageEvent,
      'matching',
      matchingResult.error,
      'Matching failed'
    );
  }
  const matches = matchingResult.data;
  const duplicatesIdentified = matches.filter((m) => m.isDuplicate).length;
  const matchingTime = Date.now() - matchingStart;
  emitStageEvent({
    stage: 'matching',
    status: 'completed',
    timestamp: new Date(),
    metrics: {
      pairsMatched: matches.length,
      duplicatesIdentified,
      threshold,
      timeMs: matchingTime,
    },
  });
  return { success: true, matches, duplicatesIdentified, matchingTime };
}

export function runClustering(
  deps: OrchestratorDependencies,
  matches: MatchResult[],
  emitStageEvent: (e: PipelineStageEvent) => void
):
  | { success: true; clusters: EntityCluster[]; clusteringTime: number }
  | StageError {
  emitStageEvent({
    stage: 'clustering',
    status: 'started',
    timestamp: new Date(),
  });
  const clusteringStart = Date.now();
  const clusteringResult = deps.clusteringService.buildClusters(matches);
  if (!clusteringResult.success || !clusteringResult.data) {
    return stageFailed(
      emitStageEvent,
      'clustering',
      clusteringResult.error,
      'Clustering failed'
    );
  }
  const clusters = clusteringResult.data;
  const clusteringTime = Date.now() - clusteringStart;
  const averageClusterSize =
    clusters.length > 0
      ? clusters.reduce((sum, c) => sum + c.size, 0) / clusters.length
      : 0;
  emitStageEvent({
    stage: 'clustering',
    status: 'completed',
    timestamp: new Date(),
    metrics: {
      clustersFormed: clusters.length,
      averageClusterSize,
      timeMs: clusteringTime,
    },
  });
  return { success: true, clusters, clusteringTime };
}
