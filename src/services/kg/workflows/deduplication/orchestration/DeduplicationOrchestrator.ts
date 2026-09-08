// SPDX-License-Identifier: EUPL-1.2
/**
 * DeduplicationOrchestrator - Phase 6: Pipeline Coordination
 *
 * Coordinates the full 5-stage deduplication pipeline, wiring together all
 * specialized services into a unified workflow.
 */

import { EventEmitter } from 'node:events';
import type { Entity, EntityType } from '../../../../../types/kg';
import type { ServiceResult } from '../../../../../utils/ServiceResultBuilder';
import type { EntityCluster } from './ClusteringService';
import type { NormalizedEntityWithDedupeKeys } from '../interfaces';
import { logger } from '../../../../../utils/logger';
import type { ActivityRegistryService } from '../../../orchestration/ActivityRegistryService';
import type {
  DeduplicationConfig,
  PipelineStage,
  PipelineStageEvent,
  DeduplicationPipelineResult,
  OrchestratorDependencies,
  ResolvedDeduplicationConfig,
} from './DeduplicationOrchestrator.types';
import { DEFAULT_CONFIG } from './DeduplicationOrchestrator.types';
import {
  performHashMatching,
  buildPipelineResult,
  validateInputEntities,
  validateFieldWeights,
  abortIfRequested,
  type HashMatchResult,
} from './DeduplicationOrchestratorHelpers';

export type {
  DeduplicationConfig,
  PipelineStage,
  PipelineStageEvent,
  DeduplicationPipelineResult,
  OrchestratorDependencies,
} from './DeduplicationOrchestrator.types';

export class DeduplicationOrchestrator extends EventEmitter {
  private readonly preprocessingService: OrchestratorDependencies['preprocessingService'];
  private readonly blockingService: OrchestratorDependencies['blockingService'];
  private readonly comparisonService: OrchestratorDependencies['comparisonService'];
  private readonly matchingService: OrchestratorDependencies['matchingService'];
  private readonly clusteringService: OrchestratorDependencies['clusteringService'];
  private activityRegistryService: ActivityRegistryService | null = null;

  constructor(dependencies: OrchestratorDependencies) {
    super();
    this.preprocessingService = dependencies.preprocessingService;
    this.blockingService = dependencies.blockingService;
    this.comparisonService = dependencies.comparisonService;
    this.matchingService = dependencies.matchingService;
    this.clusteringService = dependencies.clusteringService;
  }

  setActivityRegistry(registry: ActivityRegistryService): void {
    this.activityRegistryService = registry;
  }

  async deduplicate(
    entities: Entity[],
    entityType: EntityType,
    config: DeduplicationConfig = {}
  ): Promise<ServiceResult<DeduplicationPipelineResult>> {
    const mergedConfig = { ...DEFAULT_CONFIG, ...config };
    const eventLog: PipelineStageEvent[] = [];
    const startTime = Date.now();
    const activityId = this.registerDeduplicationActivity(entities.length);

    const emitStageEvent = (event: PipelineStageEvent) => {
      eventLog.push(event);
      if (mergedConfig.emitEvents) this.emit('stage', event);
      this.forwardStageToActivity(activityId, event);
    };

    let currentStage: PipelineStage = 'preprocessing';

    try {
      const earlyAbort = abortIfRequested(mergedConfig.signal);
      if (earlyAbort) {
        this.failActivityCancelled(activityId);
        return earlyAbort;
      }

      const validationError = validateInputEntities(entities, entityType);
      if (validationError) return validationError;

      // Stage 1: Preprocessing
      currentStage = 'preprocessing';
      const preprocessingResult = this.runPreprocessing(
        entities,
        entityType,
        emitStageEvent
      );
      if (!preprocessingResult.success) return preprocessingResult.error!;
      const { normalized, preprocessingTime } = preprocessingResult;

      const afterPreprocess = abortIfRequested(mergedConfig.signal);
      if (afterPreprocess) {
        this.failActivityCancelled(activityId);
        return afterPreprocess;
      }

      // Stage 0: Hash Matching
      currentStage = 'hash_matching';
      const { hashMatchResult, hashMatchingTime } = this.runHashMatching(
        normalized as NormalizedEntityWithDedupeKeys[],
        emitStageEvent
      );

      const afterHash = abortIfRequested(mergedConfig.signal);
      if (afterHash) {
        this.failActivityCancelled(activityId);
        return afterHash;
      }

      // Stage 2: Blocking
      currentStage = 'blocking';
      const blockingResult = this.runBlocking(
        hashMatchResult.remainingEntities,
        entities.length,
        mergedConfig,
        emitStageEvent
      );
      if (!blockingResult.success) return blockingResult.error!;

      const afterBlocking = abortIfRequested(mergedConfig.signal);
      if (afterBlocking) {
        this.failActivityCancelled(activityId);
        return afterBlocking;
      }

      // Stage 3: Comparison
      currentStage = 'comparison';
      const compResult = await this.runComparison(
        blockingResult.candidatePairs,
        entityType,
        emitStageEvent
      );
      if (!compResult.success) return compResult.error!;

      const afterComparison = abortIfRequested(mergedConfig.signal);
      if (afterComparison) {
        this.failActivityCancelled(activityId);
        return afterComparison;
      }

      // Stage 4: Matching
      currentStage = 'matching';
      const matchResult = this.runMatching(
        compResult.comparisons,
        entityType,
        mergedConfig.threshold,
        emitStageEvent
      );
      if (!matchResult.success) return matchResult.error!;

      const afterMatching = abortIfRequested(mergedConfig.signal);
      if (afterMatching) {
        this.failActivityCancelled(activityId);
        return afterMatching;
      }

      // Stage 5: Clustering
      currentStage = 'clustering';
      const clusterResult = this.runClustering(
        matchResult.matches,
        emitStageEvent
      );
      if (!clusterResult.success) return clusterResult.error!;

      const result = buildPipelineResult({
        entities,
        hashMatchResult,
        blockingResult,
        compResult,
        matchResult,
        clusterResult,
        preprocessingTime,
        hashMatchingTime,
        normalizedCount: normalized.length,
        mergedConfig,
        eventLog,
        startTime,
      });

      this.emit('completed', result);
      this.completeDeduplicationActivity(activityId, result);

      return {
        success: true,
        data: result,
        message: `Deduplication completed: ${result.clusters.length} clusters found (${hashMatchResult.exactMatchClusters.length} exact, ${clusterResult.clusters.length} similarity) from ${entities.length} entities`,
      };
    } catch (error) {
      const errorEvent: PipelineStageEvent = {
        stage: currentStage,
        status: 'failed',
        timestamp: new Date(),
        error: error instanceof Error ? error.message : String(error),
      };
      emitStageEvent(errorEvent);
      this.emit('error', error);
      if (this.activityRegistryService && activityId) {
        this.activityRegistryService.failActivity(
          activityId,
          error instanceof Error ? error.message : 'Pipeline execution failed'
        );
      }
      return {
        success: false,
        error: `Pipeline execution failed: ${error instanceof Error ? error.message : String(error)}`,
        code: 500,
      };
    }
  }

  private failActivityCancelled(activityId: string | null): void {
    if (this.activityRegistryService && activityId) {
      this.activityRegistryService.failActivity(
        activityId,
        'Deduplication cancelled'
      );
    }
  }

  private registerDeduplicationActivity(entityCount: number): string | null {
    if (!this.activityRegistryService) return null;
    const activity = this.activityRegistryService.registerActivity({
      workflow_type: 'deduplication',
      title: 'Deduplication',
      status: 'running',
      total_stages: 3,
      items_total: entityCount,
      notification_tier: 'toast',
    });
    this.activityRegistryService.updateActivity(activity.id, {
      current_stage: 'Scan',
    });
    return activity.id;
  }

  private static readonly STAGE_TO_DISPLAY: Record<
    PipelineStage,
    { name: string; completed: number }
  > = {
    preprocessing: { name: 'Scan', completed: 0 },
    hash_matching: { name: 'Scan', completed: 0 },
    blocking: { name: 'Scan', completed: 0 },
    comparison: { name: 'Compare', completed: 1 },
    matching: { name: 'Compare', completed: 1 },
    clustering: { name: 'Group', completed: 2 },
  };

  private forwardStageToActivity(
    activityId: string | null,
    event: PipelineStageEvent
  ): void {
    if (
      !this.activityRegistryService ||
      !activityId ||
      event.status !== 'started'
    )
      return;
    const display = DeduplicationOrchestrator.STAGE_TO_DISPLAY[event.stage];
    if (display) {
      this.activityRegistryService.updateActivity(activityId, {
        current_stage: display.name,
        completed_stages: display.completed,
      });
    }
  }

  private completeDeduplicationActivity(
    activityId: string | null,
    result: DeduplicationPipelineResult
  ): void {
    if (!this.activityRegistryService || !activityId) return;
    this.activityRegistryService.updateActivity(activityId, {
      current_stage: 'Group',
      completed_stages: 3,
      context: {
        clusters: result.clusters.length,
        duplicates_found: result.duplicatesFound,
        total_entities: result.totalEntities,
        truncated: result.truncated,
        dropped_pairs: result.droppedPairs,
      },
    });
    this.activityRegistryService.completeActivity(activityId);
  }

  private runPreprocessing(
    entities: Entity[],
    entityType: EntityType,
    emitStageEvent: (e: PipelineStageEvent) => void
  ):
    | { success: true; normalized: any[]; preprocessingTime: number }
    | { success: false; error: ServiceResult<DeduplicationPipelineResult> } {
    emitStageEvent({
      stage: 'preprocessing',
      status: 'started',
      timestamp: new Date(),
    });
    const preprocessingStart = Date.now();
    const normalizedResult = this.preprocessingService.batchNormalize(
      entities,
      entityType
    );

    if (!normalizedResult.success || !normalizedResult.data) {
      emitStageEvent({
        stage: 'preprocessing',
        status: 'failed',
        timestamp: new Date(),
        error: normalizedResult.error,
      });
      return {
        success: false,
        error: {
          success: false,
          error: `Preprocessing failed: ${normalizedResult.error}`,
          code: 500,
        },
      };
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

  private runHashMatching(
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

  private runBlocking(
    entitiesForBlocking: NormalizedEntityWithDedupeKeys[],
    totalEntityCount: number,
    mergedConfig: ResolvedDeduplicationConfig,
    emitStageEvent: (e: PipelineStageEvent) => void
  ):
    | {
        success: true;
        candidatePairs: Array<[any, any]>;
        blocksCreated: number;
        reductionRate: number;
        blockingTime: number;
        truncated: boolean;
        droppedPairs: number;
      }
    | { success: false; error: ServiceResult<DeduplicationPipelineResult> } {
    emitStageEvent({
      stage: 'blocking',
      status: 'started',
      timestamp: new Date(),
    });
    const blockingStart = Date.now();
    const maxPossiblePairs = (totalEntityCount * (totalEntityCount - 1)) / 2;
    let candidatePairs: Array<[any, any]>;
    let blocksCreated = 0;
    let reductionRate = 0;

    if (mergedConfig.useBlocking) {
      const blocksResult =
        this.blockingService.createBlocks(entitiesForBlocking);
      if (!blocksResult.success || !blocksResult.data) {
        emitStageEvent({
          stage: 'blocking',
          status: 'failed',
          timestamp: new Date(),
          error: blocksResult.error,
        });
        return {
          success: false,
          error: {
            success: false,
            error: `Blocking failed: ${blocksResult.error}`,
            code: 500,
          },
        };
      }
      blocksCreated = blocksResult.data.size;
      const pairsResult = this.blockingService.getCandidatePairs(
        blocksResult.data
      );
      if (!pairsResult.success || !pairsResult.data) {
        emitStageEvent({
          stage: 'blocking',
          status: 'failed',
          timestamp: new Date(),
          error: pairsResult.error,
        });
        return {
          success: false,
          error: {
            success: false,
            error: `Candidate pair generation failed: ${pairsResult.error}`,
            code: 500,
          },
        };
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

  private async runComparison(
    candidatePairs: Array<[any, any]>,
    entityType: EntityType,
    emitStageEvent: (e: PipelineStageEvent) => void
  ): Promise<
    | { success: true; comparisons: any[]; comparisonTime: number }
    | { success: false; error: ServiceResult<DeduplicationPipelineResult> }
  > {
    emitStageEvent({
      stage: 'comparison',
      status: 'started',
      timestamp: new Date(),
    });
    const comparisonStart = Date.now();
    const comparisonResult = await this.comparisonService.batchCompare(
      candidatePairs,
      entityType
    );
    if (!comparisonResult.success || !comparisonResult.data) {
      emitStageEvent({
        stage: 'comparison',
        status: 'failed',
        timestamp: new Date(),
        error: comparisonResult.error,
      });
      return {
        success: false,
        error: {
          success: false,
          error: `Comparison failed: ${comparisonResult.error}`,
          code: 500,
        },
      };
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

  private runMatching(
    comparisons: any[],
    entityType: EntityType,
    threshold: number,
    emitStageEvent: (e: PipelineStageEvent) => void
  ):
    | {
        success: true;
        matches: any[];
        duplicatesIdentified: number;
        matchingTime: number;
      }
    | { success: false; error: ServiceResult<DeduplicationPipelineResult> } {
    emitStageEvent({
      stage: 'matching',
      status: 'started',
      timestamp: new Date(),
    });
    const matchingStart = Date.now();
    const matchingResult = this.matchingService.batchMatch(
      comparisons,
      entityType,
      threshold
    );
    if (!matchingResult.success || !matchingResult.data) {
      emitStageEvent({
        stage: 'matching',
        status: 'failed',
        timestamp: new Date(),
        error: matchingResult.error,
      });
      return {
        success: false,
        error: {
          success: false,
          error: `Matching failed: ${matchingResult.error}`,
          code: 500,
        },
      };
    }
    const matches = matchingResult.data;
    const duplicatesIdentified = matches.filter(
      (m: any) => m.isDuplicate
    ).length;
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

  private runClustering(
    matches: any[],
    emitStageEvent: (e: PipelineStageEvent) => void
  ):
    | { success: true; clusters: EntityCluster[]; clusteringTime: number }
    | { success: false; error: ServiceResult<DeduplicationPipelineResult> } {
    emitStageEvent({
      stage: 'clustering',
      status: 'started',
      timestamp: new Date(),
    });
    const clusteringStart = Date.now();
    const clusteringResult = this.clusteringService.buildClusters(matches);
    if (!clusteringResult.success || !clusteringResult.data) {
      emitStageEvent({
        stage: 'clustering',
        status: 'failed',
        timestamp: new Date(),
        error: clusteringResult.error,
      });
      return {
        success: false,
        error: {
          success: false,
          error: `Clustering failed: ${clusteringResult.error}`,
          code: 500,
        },
      };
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

  validateConfig(config: DeduplicationConfig): ServiceResult<void> {
    const errors: string[] = [];
    if (
      config.threshold !== undefined &&
      (config.threshold < 0 || config.threshold > 1)
    ) {
      errors.push('Threshold must be between 0 and 1');
    }
    if (config.maxCandidates !== undefined && config.maxCandidates < 1) {
      errors.push('maxCandidates must be at least 1');
    }
    if (config.fieldWeights)
      errors.push(...validateFieldWeights(config.fieldWeights));
    if (errors.length > 0) {
      return {
        success: false,
        error: `Invalid configuration: ${errors.join('; ')}`,
        code: 400,
      };
    }
    return { success: true };
  }
}
