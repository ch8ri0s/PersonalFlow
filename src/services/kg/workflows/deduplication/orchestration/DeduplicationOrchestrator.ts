// SPDX-License-Identifier: EUPL-1.2
/**
 * DeduplicationOrchestrator - Phase 6: Pipeline Coordination
 *
 * Sequences the 5-stage deduplication pipeline. Stage bodies live in
 * DeduplicationOrchestratorStages; activity-registry wiring lives in
 * DeduplicationOrchestratorActivity.
 */

import { EventEmitter } from 'node:events';
import type { Entity, EntityType } from '../../../../../types/kg';
import type { ServiceResult } from '../../../../../utils/ServiceResultBuilder';
import type { NormalizedEntityWithDedupeKeys } from '../interfaces';
import type { ActivityRegistryService } from '../../../orchestration/ActivityRegistryService';
import type {
  DeduplicationConfig,
  DeduplicationProgressEvent,
  PipelineStage,
  PipelineStageEvent,
  PipelineRunContext,
  DeduplicationPipelineResult,
  OrchestratorDependencies,
  ResolvedDeduplicationConfig,
} from './DeduplicationOrchestrator.types';
import { DEFAULT_CONFIG } from './DeduplicationOrchestrator.types';
import { computeDeduplicationProgressPercent } from '../progress/deduplicationProgress';
import {
  buildPipelineResult,
  validateInputEntities,
  validateFieldWeights,
  abortIfRequested,
} from './DeduplicationOrchestratorHelpers';
import {
  cancelDeduplicationActivity,
  completeDeduplicationActivity,
  failDeduplicationActivity,
  forwardStageToActivity,
  registerDeduplicationActivity,
  updateDeduplicationProgress,
} from './DeduplicationOrchestratorActivity';
import {
  runBlocking,
  runClustering,
  runComparison,
  runHashMatching,
  runMatching,
  runPreprocessing,
} from './DeduplicationOrchestratorStages';

export type {
  DeduplicationConfig,
  DeduplicationProgressEvent,
  PipelineStage,
  PipelineStageEvent,
  DeduplicationPipelineResult,
  OrchestratorDependencies,
} from './DeduplicationOrchestrator.types';

export class DeduplicationOrchestrator extends EventEmitter {
  private readonly deps: OrchestratorDependencies;
  private activityRegistryService: ActivityRegistryService | null = null;

  constructor(dependencies: OrchestratorDependencies) {
    super();
    this.deps = dependencies;
  }

  setActivityRegistry(registry: ActivityRegistryService): void {
    this.activityRegistryService = registry;
  }

  async deduplicate(
    entities: Entity[],
    entityType: EntityType,
    config: DeduplicationConfig = {}
  ): Promise<ServiceResult<DeduplicationPipelineResult>> {
    const context = this.createRunContext(entities, entityType, config);
    try {
      return await this.runPipeline(context);
    } catch (error) {
      return this.handlePipelineFailure(context, error);
    }
  }

  private createRunContext(
    entities: Entity[],
    entityType: EntityType,
    config: DeduplicationConfig
  ): PipelineRunContext {
    const mergedConfig: ResolvedDeduplicationConfig = {
      ...DEFAULT_CONFIG,
      ...config,
    };
    const eventLog: PipelineStageEvent[] = [];
    const activityId = registerDeduplicationActivity(
      this.activityRegistryService,
      entities.length
    );

    return {
      entities,
      entityType,
      config: mergedConfig,
      activityId,
      eventLog,
      startTime: Date.now(),
      stage: 'preprocessing',
      emitStageEvent: (event: PipelineStageEvent) => {
        eventLog.push(event);
        if (mergedConfig.emitEvents) this.emit('stage', event);
        forwardStageToActivity(this.activityRegistryService, activityId, event);
        if (event.status === 'started') {
          // The registry update above already carries the stage-boundary
          // percentage; this only fans the same value out to in-process
          // 'progress' subscribers.
          this.emitProgressEvent(mergedConfig, event.stage, 0, 0);
        }
      },
      reportProgress: (stage, completed, total) => {
        const percent = computeDeduplicationProgressPercent(
          stage,
          completed,
          total
        );
        updateDeduplicationProgress(
          this.activityRegistryService,
          activityId,
          percent
        );
        this.emitProgressEvent(mergedConfig, stage, completed, total);
      },
    };
  }

  /** Fan a determinate progress tick out to in-process subscribers. */
  private emitProgressEvent(
    config: ResolvedDeduplicationConfig,
    stage: PipelineStage,
    completed: number,
    total: number
  ): void {
    if (!config.emitEvents) return;
    const event: DeduplicationProgressEvent = {
      stage,
      percent: computeDeduplicationProgressPercent(stage, completed, total),
      completed,
      total,
    };
    this.emit('progress', event);
  }

  /**
   * Advance the pipeline to `stage`. Returns a CANCELLED result instead when
   * the caller's AbortSignal fired since the previous stage, so a long scan
   * stops between stages rather than running to completion (PERF-02).
   */
  private beginStage(
    ctx: PipelineRunContext,
    stage: PipelineStage
  ): ServiceResult<DeduplicationPipelineResult> | null {
    const aborted = abortIfRequested(ctx.config.signal);
    if (aborted) {
      cancelDeduplicationActivity(this.activityRegistryService, ctx.activityId);
      return aborted;
    }
    ctx.stage = stage;
    return null;
  }

  private async runPipeline(
    ctx: PipelineRunContext
  ): Promise<ServiceResult<DeduplicationPipelineResult>> {
    const beforePreprocessing = this.beginStage(ctx, 'preprocessing');
    if (beforePreprocessing) return beforePreprocessing;

    const validationError = validateInputEntities(ctx.entities, ctx.entityType);
    if (validationError) return validationError;

    const preprocessingResult = runPreprocessing(
      this.deps,
      ctx.entities,
      ctx.entityType,
      ctx.emitStageEvent
    );
    if (!preprocessingResult.success) return preprocessingResult.error;
    const { normalized, preprocessingTime } = preprocessingResult;

    const beforeHashMatching = this.beginStage(ctx, 'hash_matching');
    if (beforeHashMatching) return beforeHashMatching;

    const { hashMatchResult, hashMatchingTime } = runHashMatching(
      normalized as NormalizedEntityWithDedupeKeys[],
      ctx.emitStageEvent
    );

    const beforeBlocking = this.beginStage(ctx, 'blocking');
    if (beforeBlocking) return beforeBlocking;

    const blockingResult = runBlocking({
      deps: this.deps,
      entitiesForBlocking: hashMatchResult.remainingEntities,
      totalEntityCount: ctx.entities.length,
      mergedConfig: ctx.config,
      emitStageEvent: ctx.emitStageEvent,
    });
    if (!blockingResult.success) return blockingResult.error;

    const beforeComparison = this.beginStage(ctx, 'comparison');
    if (beforeComparison) return beforeComparison;

    const compResult = await runComparison({
      deps: this.deps,
      candidatePairs: blockingResult.candidatePairs,
      entityType: ctx.entityType,
      emitStageEvent: ctx.emitStageEvent,
      onProgress: (compared, total) =>
        ctx.reportProgress('comparison', compared, total),
    });
    if (!compResult.success) return compResult.error;

    const beforeMatching = this.beginStage(ctx, 'matching');
    if (beforeMatching) return beforeMatching;

    const matchResult = runMatching({
      deps: this.deps,
      comparisons: compResult.comparisons,
      entityType: ctx.entityType,
      threshold: ctx.config.threshold,
      emitStageEvent: ctx.emitStageEvent,
    });
    if (!matchResult.success) return matchResult.error;

    const beforeClustering = this.beginStage(ctx, 'clustering');
    if (beforeClustering) return beforeClustering;

    const clusterResult = runClustering(
      this.deps,
      matchResult.matches,
      ctx.emitStageEvent
    );
    if (!clusterResult.success) return clusterResult.error;

    const result = buildPipelineResult({
      entities: ctx.entities,
      hashMatchResult,
      blockingResult,
      compResult,
      matchResult,
      clusterResult,
      preprocessingTime,
      hashMatchingTime,
      normalizedCount: normalized.length,
      mergedConfig: ctx.config,
      eventLog: ctx.eventLog,
      startTime: ctx.startTime,
    });

    this.emit('completed', result);
    completeDeduplicationActivity(
      this.activityRegistryService,
      ctx.activityId,
      result
    );

    return {
      success: true,
      data: result,
      message: `Deduplication completed: ${result.clusters.length} clusters found (${hashMatchResult.exactMatchClusters.length} exact, ${clusterResult.clusters.length} similarity) from ${ctx.entities.length} entities`,
    };
  }

  private handlePipelineFailure(
    ctx: PipelineRunContext,
    error: unknown
  ): ServiceResult<DeduplicationPipelineResult> {
    const message = error instanceof Error ? error.message : String(error);
    ctx.emitStageEvent({
      stage: ctx.stage,
      status: 'failed',
      timestamp: new Date(),
      error: message,
    });
    this.emit('error', error);
    failDeduplicationActivity(
      this.activityRegistryService,
      ctx.activityId,
      error
    );
    return {
      success: false,
      error: `Pipeline execution failed: ${message}`,
      code: 500,
    };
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
