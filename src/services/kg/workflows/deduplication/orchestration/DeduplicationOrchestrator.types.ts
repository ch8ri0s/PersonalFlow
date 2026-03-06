// SPDX-License-Identifier: EUPL-1.2
/** Type definitions for DeduplicationOrchestrator */

import type { EntityCluster } from './ClusteringService';
import type { FieldWeights } from '../interfaces';

export interface DeduplicationConfig {
  threshold?: number;
  useBlocking?: boolean;
  fieldWeights?: FieldWeights;
  maxCandidates?: number;
  emitEvents?: boolean;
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

export interface DeduplicationPipelineResult {
  clusters: EntityCluster[];
  totalEntities: number;
  totalComparisons: number;
  duplicatesFound: number;
  executionTime: number;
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

export interface OrchestratorDependencies {
  preprocessingService: import('./PreprocessingService').PreprocessingService;
  blockingService: import('./BlockingService').BlockingService;
  comparisonService: import('./ComparisonService').ComparisonService;
  matchingService: import('./MatchingService').MatchingService;
  clusteringService: import('./ClusteringService').ClusteringService;
}

export const DEFAULT_CONFIG: Required<DeduplicationConfig> = {
  threshold: 0.8,
  useBlocking: true,
  fieldWeights: {},
  maxCandidates: Infinity,
  emitEvents: true,
};
