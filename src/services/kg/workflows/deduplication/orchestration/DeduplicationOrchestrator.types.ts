// SPDX-License-Identifier: EUPL-1.2
/** Type definitions for DeduplicationOrchestrator */

import type {
  NormalizedEntity,
  SimilarityScore,
  FieldWeights,
} from '../interfaces';
import type { Entity, EntityType } from '../../../../../types/kg/entity.types';
import type { ServiceResult } from '../../../../../utils/ServiceResultBuilder';
// Value-only import: the canonical `DeduplicationConfig` (thresholds/weights/
// etc.) is a differently-shaped type from the local `DeduplicationConfig`
// interface defined below (per-call pipeline options), so only the default
// VALUE is imported here — no type name collision.
import { DEFAULT_DEDUP_CONFIG } from '../config/DeduplicationConfig';

export interface DeduplicationConfig {
  threshold?: number;
  useBlocking?: boolean;
  fieldWeights?: FieldWeights;
  maxCandidates?: number;
  emitEvents?: boolean;
  /**
   * Optional abort signal — checked between pipeline stages so a long scan
   * can be cancelled without waiting for the full run (PERF-02).
   */
  signal?: AbortSignal;
}

export type PipelineStage =
  | 'preprocessing'
  | 'hash_matching'
  | 'blocking'
  | 'comparison'
  | 'matching'
  | 'clustering';

export interface PipelineStageEvent {
  stage: PipelineStage;
  status: 'started' | 'completed' | 'failed';
  timestamp: Date;
  metrics?: Record<string, any>;
  error?: string;
}

/**
 * Determinate progress tick for a running scan (PERF-02). `percent` is the
 * whole-pipeline 0–100 value; `completed`/`total` describe the sub-stage work
 * that produced it (pairs compared, for the comparison stage) and are 0 for
 * stage-boundary ticks that carry no sub-stage counter.
 */
export interface DeduplicationProgressEvent {
  stage: PipelineStage;
  percent: number;
  completed: number;
  total: number;
}

export interface DeduplicationPipelineResult {
  clusters: EntityCluster[];
  totalEntities: number;
  totalComparisons: number;
  duplicatesFound: number;
  executionTime: number;
  /**
   * True when the candidate-pair count exceeded `maxCandidates` and was
   * silently sliced down during the Blocking stage. When true, some
   * candidate pairs were never compared and duplicates among them may be
   * missed — see `droppedPairs` for how many.
   */
  truncated: boolean;
  /** Number of candidate pairs dropped by the `maxCandidates` cap (0 if not truncated). */
  droppedPairs: number;
  stageMetrics: {
    preprocessing: { entitiesNormalized: number; timeMs: number };
    hash_matching: {
      exactMatchClusters: number;
      exactMatchEntities: number;
      entitiesSkipped: number;
      timeMs: number;
    };
    blocking: {
      blocksCreated: number;
      candidatePairs: number;
      reductionRate: number;
      timeMs: number;
      /** True when candidatePairs exceeded maxCandidates and was sliced down. */
      truncated: boolean;
      /** Number of candidate pairs dropped by the maxCandidates cap. */
      droppedPairs: number;
    };
    comparison: { pairsCompared: number; timeMs: number };
    matching: {
      pairsMatched: number;
      duplicatesIdentified: number;
      threshold: number;
      timeMs: number;
    };
    clustering: {
      clustersFormed: number;
      averageClusterSize: number;
      timeMs: number;
    };
  };
  config: DeduplicationConfig;
  eventLog: PipelineStageEvent[];
}

// ── Pipeline data types — relocated here from the implementation services
// (ClusteringService / ComparisonService / MatchingService) so this module and
// the dependency interfaces below stay free of implementation imports. Those
// services re-import these types from here.
export interface ComparisonResult {
  pair: [NormalizedEntity, NormalizedEntity];
  score: SimilarityScore;
}

export interface MatchResult {
  /** The entity pair that was matched */
  pair: [NormalizedEntity, NormalizedEntity];
  /** The overall similarity score (for backward compatibility) */
  score: number;
  /** The complete similarity score with field-level breakdown */
  similarityScore: SimilarityScore;
  /** Whether the pair is a duplicate (score >= threshold) */
  isDuplicate: boolean;
}

export interface EntityCluster {
  /** Cluster ID (optional, for hash-matched clusters) */
  id?: string;
  /** All entities in the cluster */
  entities: NormalizedEntity[];
  /** Entity IDs in the cluster (for quick lookup) */
  entityIds: string[];
  /** Number of entities in cluster */
  size: number;
  /** Representative entity (entity with highest average similarity score) */
  representative?: NormalizedEntity;
  /** Representative entity ID (for hash-matched clusters without full entity) */
  representativeId?: string;
  /** Field-level similarity scores for each entity in the cluster */
  fieldScores?: Record<string, Record<string, number>>;
  /** Confidence level for the cluster (1.0 for hash matches) */
  confidence?: number;
  /** Type of match that created this cluster */
  matchType?: 'exact' | 'high' | 'medium' | 'similarity';
}

// ── Minimal structural interfaces for the injected stage services. Typing the
// dependencies by these (instead of the concrete service classes) keeps this
// types module a dependency leaf and breaks the orchestration import cycle.
export interface PreprocessingServiceLike {
  batchNormalize(
    entities: Entity[],
    type: EntityType
  ): ServiceResult<NormalizedEntity[]>;
}

export interface BlockingServiceLike {
  createBlocks(
    entities: NormalizedEntity[]
  ): ServiceResult<Map<string, NormalizedEntity[]>>;
  getCandidatePairs(
    blocks: Map<string, NormalizedEntity[]>
  ): ServiceResult<Array<[NormalizedEntity, NormalizedEntity]>>;
}

export interface ComparisonServiceLike {
  batchCompare(
    pairs: Array<[NormalizedEntity, NormalizedEntity]>,
    type: EntityType,
    /** PERF-02: sub-stage progress ticks — (pairs compared, pairs total). */
    onProgress?: (compared: number, total: number) => void
  ): Promise<ServiceResult<ComparisonResult[]>>;
}

export interface MatchingServiceLike {
  batchMatch(
    comparisonResults: ComparisonResult[],
    entityType: EntityType,
    threshold?: number
  ): ServiceResult<MatchResult[]>;
}

export interface ClusteringServiceLike {
  buildClusters(matchResults: MatchResult[]): ServiceResult<EntityCluster[]>;
}

export interface OrchestratorDependencies {
  preprocessingService: PreprocessingServiceLike;
  blockingService: BlockingServiceLike;
  comparisonService: ComparisonServiceLike;
  matchingService: MatchingServiceLike;
  clusteringService: ClusteringServiceLike;
}

export const DEFAULT_CONFIG: Required<Omit<DeduplicationConfig, 'signal'>> = {
  // Story 52.4 Phase 2 (AC2): single source of truth — traces to
  // `DeduplicationConfig.thresholds.reviewThreshold`, never a hardcoded
  // literal duplicated here.
  threshold: DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold,
  useBlocking: true,
  fieldWeights: {},
  maxCandidates: Infinity,
  emitEvents: true,
};

/** Defaults filled in; `signal` remains optional (caller-only). */
export type ResolvedDeduplicationConfig = typeof DEFAULT_CONFIG &
  Pick<DeduplicationConfig, 'signal'>;

/**
 * State threaded through a single `deduplicate()` run. `stage` is mutated as
 * the pipeline advances so a throw from any stage can be attributed to the
 * stage that was executing.
 */
export interface PipelineRunContext {
  entities: Entity[];
  entityType: EntityType;
  config: ResolvedDeduplicationConfig;
  /** Activity registry id for progress reporting; null when no registry is wired. */
  activityId: string | null;
  eventLog: PipelineStageEvent[];
  startTime: number;
  stage: PipelineStage;
  emitStageEvent: (event: PipelineStageEvent) => void;
  /**
   * Publish a determinate progress tick (PERF-02). Called on stage
   * boundaries and, inside the comparison stage, per chunk of pairs scored.
   */
  reportProgress: (
    stage: PipelineStage,
    completed: number,
    total: number
  ) => void;
}
