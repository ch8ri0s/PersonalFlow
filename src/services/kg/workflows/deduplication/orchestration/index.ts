// SPDX-License-Identifier: EUPL-1.2
/**
 * Orchestration Layer Exports
 *
 * Provides unified exports for all deduplication orchestration services
 */

export { PreprocessingService } from './PreprocessingService';
export { BlockingService } from './BlockingService';
export { ComparisonService, type ComparisonResult } from './ComparisonService';
export {
  MatchingService,
  type MatchResult,
  type BatchMatchOptions,
} from './MatchingService';
export { ClusteringService, type EntityCluster } from './ClusteringService';
export {
  DeduplicationOrchestrator,
  type DeduplicationConfig,
  type PipelineStage,
  type PipelineStageEvent,
  type DeduplicationPipelineResult,
  type OrchestratorDependencies,
} from './DeduplicationOrchestrator';
