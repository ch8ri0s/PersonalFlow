/**
 * DeduplicationOrchestrator - Phase 6: Pipeline Coordination
 *
 * Purpose:
 * Coordinates the full 5-stage deduplication pipeline, wiring together all
 * specialized services into a unified workflow.
 *
 * Pipeline Stages:
 * 1. Preprocessing: Entity normalization (PreprocessingService)
 * 2. Blocking: Candidate pair generation (BlockingService)
 * 3. Comparison: Similarity calculation (ComparisonService)
 * 4. Matching: Threshold-based identification (MatchingService)
 * 5. Clustering: Group duplicates into merge sets (ClusteringService)
 *
 * Key Features:
 * - Single entry point for deduplication workflow
 * - Configurable thresholds, weights, and blocking strategies
 * - Event emission for monitoring and audit trail
 * - Comprehensive error handling with stage-specific context
 * - Performance metrics and statistics
 * - GDPR-compliant audit logging preparation
 *
 * Architecture:
 * - Stateless orchestration (services injected via DI)
 * - ServiceResult pattern for consistent error handling
 * - EventEmitter for monitoring/observability
 * - Configurable per entity type
 *
 * Usage:
 * ```typescript
 * const orchestrator = new DeduplicationOrchestrator({
 *   preprocessingService,
 *   blockingService,
 *   comparisonService,
 *   matchingService,
 *   clusteringService
 * });
 *
 * const result = await orchestrator.deduplicate(entities, 'Contact', {
 *   threshold: 0.8,
 *   useBlocking: true
 * });
 *
 * if (result.success) {
 *   console.log(`Found ${result.data.clusters.length} clusters`);
 * }
 * ```
 */

import { EventEmitter } from 'events';
import type { Entity, EntityType } from '../../../../../types/kg';
import type { ServiceResult } from '../../../../../types/services';
import { PreprocessingService } from './PreprocessingService';
import { BlockingService } from './BlockingService';
import { ComparisonService } from './ComparisonService';
import { MatchingService } from './MatchingService';
import { ClusteringService, type EntityCluster } from './ClusteringService';
import type { FieldWeights } from '../interfaces';

/**
 * Configuration for deduplication orchestration
 */
export interface DeduplicationConfig {
  /** Similarity threshold for duplicate identification (0-1) */
  threshold?: number;

  /** Enable blocking optimization (default: true) */
  useBlocking?: boolean;

  /** Custom field weights (optional, uses strategy defaults if not provided) */
  fieldWeights?: FieldWeights;

  /** Maximum number of candidate pairs to evaluate (optional) */
  maxCandidates?: number;

  /** Enable event emission for monitoring (default: true) */
  emitEvents?: boolean;
}

/**
 * Pipeline stage names for event tracking
 */
export type PipelineStage =
  | 'preprocessing'
  | 'blocking'
  | 'comparison'
  | 'matching'
  | 'clustering';

/**
 * Event emitted at pipeline stage transitions
 */
export interface PipelineStageEvent {
  stage: PipelineStage;
  status: 'started' | 'completed' | 'failed';
  timestamp: Date;
  metrics?: Record<string, any>;
  error?: string;
}

/**
 * Comprehensive deduplication result with audit trail
 */
export interface DeduplicationPipelineResult {
  /** Clusters of duplicate entities */
  clusters: EntityCluster[];

  /** Total number of entities processed */
  totalEntities: number;

  /** Total number of comparisons performed */
  totalComparisons: number;

  /** Number of duplicates identified */
  duplicatesFound: number;

  /** Pipeline execution time in milliseconds */
  executionTime: number;

  /** Stage-specific performance metrics */
  stageMetrics: {
    preprocessing: {
      entitiesNormalized: number;
      timeMs: number;
    };
    blocking: {
      blocksCreated: number;
      candidatePairs: number;
      reductionRate: number; // % reduction from O(n²)
      timeMs: number;
    };
    comparison: {
      pairsCompared: number;
      timeMs: number;
    };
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

  /** Configuration used for this run */
  config: DeduplicationConfig;

  /** Event log for audit trail */
  eventLog: PipelineStageEvent[];
}

/**
 * Dependencies for DeduplicationOrchestrator
 */
export interface OrchestratorDependencies {
  preprocessingService: PreprocessingService;
  blockingService: BlockingService;
  comparisonService: ComparisonService;
  matchingService: MatchingService;
  clusteringService: ClusteringService;
}

/**
 * Default configuration values
 */
const DEFAULT_CONFIG: Required<DeduplicationConfig> = {
  threshold: 0.8,
  useBlocking: true,
  fieldWeights: {},
  maxCandidates: Infinity,
  emitEvents: true,
};

/**
 * DeduplicationOrchestrator - Coordinates the full deduplication pipeline
 */
export class DeduplicationOrchestrator extends EventEmitter {
  private readonly preprocessingService: PreprocessingService;
  private readonly blockingService: BlockingService;
  private readonly comparisonService: ComparisonService;
  private readonly matchingService: MatchingService;
  private readonly clusteringService: ClusteringService;

  constructor(dependencies: OrchestratorDependencies) {
    super();
    this.preprocessingService = dependencies.preprocessingService;
    this.blockingService = dependencies.blockingService;
    this.comparisonService = dependencies.comparisonService;
    this.matchingService = dependencies.matchingService;
    this.clusteringService = dependencies.clusteringService;
  }

  /**
   * Execute the full deduplication pipeline
   *
   * @param entities - Entities to deduplicate
   * @param entityType - Type of entities ('Contact' or 'Company')
   * @param config - Optional configuration
   * @returns ServiceResult with DeduplicationPipelineResult
   *
   * @example
   * ```typescript
   * const result = await orchestrator.deduplicate(contacts, 'Contact', {
   *   threshold: 0.85,
   *   useBlocking: true
   * });
   *
   * if (result.success) {
   *   for (const cluster of result.data.clusters) {
   *     console.log(`Cluster of ${cluster.size} duplicates`);
   *   }
   * }
   * ```
   */
  /* eslint-disable max-lines-per-function, complexity, sonarjs/cognitive-complexity */
  async deduplicate(
    entities: Entity[],
    entityType: EntityType,
    config: DeduplicationConfig = {}
  ): Promise<ServiceResult<DeduplicationPipelineResult>> {
    // Merge with defaults
    const mergedConfig = { ...DEFAULT_CONFIG, ...config };

    // Initialize result tracking
    const eventLog: PipelineStageEvent[] = [];
    const startTime = Date.now();

    // Helper to emit and log events
    const emitStageEvent = (event: PipelineStageEvent) => {
      eventLog.push(event);
      if (mergedConfig.emitEvents) {
        this.emit('stage', event);
      }
    };

    try {
      // ====================================================================
      // STAGE 1: PREPROCESSING
      // ====================================================================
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
          error: `Preprocessing failed: ${normalizedResult.error}`,
          code: 500,
        };
      }

      const normalized = normalizedResult.data;
      const preprocessingTime = Date.now() - preprocessingStart;

      emitStageEvent({
        stage: 'preprocessing',
        status: 'completed',
        timestamp: new Date(),
        metrics: {
          entitiesNormalized: normalized.length,
          timeMs: preprocessingTime,
        },
      });

      // ====================================================================
      // STAGE 2: BLOCKING
      // ====================================================================
      emitStageEvent({
        stage: 'blocking',
        status: 'started',
        timestamp: new Date(),
      });

      const blockingStart = Date.now();

      // Calculate theoretical max pairs without blocking
      const maxPossiblePairs = (entities.length * (entities.length - 1)) / 2;

      let candidatePairs: Array<[any, any]>;
      let blocksCreated = 0;
      let reductionRate = 0;

      if (mergedConfig.useBlocking) {
        // Create blocks
        const blocksResult = this.blockingService.createBlocks(normalized);

        if (!blocksResult.success || !blocksResult.data) {
          emitStageEvent({
            stage: 'blocking',
            status: 'failed',
            timestamp: new Date(),
            error: blocksResult.error,
          });
          return {
            success: false,
            error: `Blocking failed: ${blocksResult.error}`,
            code: 500,
          };
        }

        blocksCreated = blocksResult.data.size;

        // Generate candidate pairs from blocks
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
            error: `Candidate pair generation failed: ${pairsResult.error}`,
            code: 500,
          };
        }

        candidatePairs = pairsResult.data;
        reductionRate =
          ((maxPossiblePairs - candidatePairs.length) / maxPossiblePairs) *
          100;
      } else {
        // No blocking: compare all pairs (O(n²))
        candidatePairs = [];
        const normalizedLength = normalized.length;
        for (let i = 0; i < normalizedLength; i++) {
          for (let j = i + 1; j < normalizedLength; j++) {
            // eslint-disable-next-line security/detect-object-injection
            const entity1 = normalized[i];
            // eslint-disable-next-line security/detect-object-injection
            const entity2 = normalized[j];
            candidatePairs.push([entity1, entity2]);
          }
        }
        reductionRate = 0;
      }

      // Apply maxCandidates limit if configured
      if (
        mergedConfig.maxCandidates &&
        candidatePairs.length > mergedConfig.maxCandidates
      ) {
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
        },
      });

      // ====================================================================
      // STAGE 3: COMPARISON
      // ====================================================================
      emitStageEvent({
        stage: 'comparison',
        status: 'started',
        timestamp: new Date(),
      });

      const comparisonStart = Date.now();

      const comparisonResult = this.comparisonService.batchCompare(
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
          error: `Comparison failed: ${comparisonResult.error}`,
          code: 500,
        };
      }

      const comparisons = comparisonResult.data;
      const comparisonTime = Date.now() - comparisonStart;

      emitStageEvent({
        stage: 'comparison',
        status: 'completed',
        timestamp: new Date(),
        metrics: {
          pairsCompared: comparisons.length,
          timeMs: comparisonTime,
        },
      });

      // ====================================================================
      // STAGE 4: MATCHING
      // ====================================================================
      emitStageEvent({
        stage: 'matching',
        status: 'started',
        timestamp: new Date(),
      });

      const matchingStart = Date.now();

      const matchingResult = this.matchingService.batchMatch(
        comparisons,
        entityType,
        mergedConfig.threshold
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
          error: `Matching failed: ${matchingResult.error}`,
          code: 500,
        };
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
          threshold: mergedConfig.threshold,
          timeMs: matchingTime,
        },
      });

      // ====================================================================
      // STAGE 5: CLUSTERING
      // ====================================================================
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
          error: `Clustering failed: ${clusteringResult.error}`,
          code: 500,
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

      // ====================================================================
      // BUILD RESULT
      // ====================================================================
      const totalTime = Date.now() - startTime;

      const result: DeduplicationPipelineResult = {
        clusters,
        totalEntities: entities.length,
        totalComparisons: candidatePairs.length,
        duplicatesFound: duplicatesIdentified,
        executionTime: totalTime,
        stageMetrics: {
          preprocessing: {
            entitiesNormalized: normalized.length,
            timeMs: preprocessingTime,
          },
          blocking: {
            blocksCreated,
            candidatePairs: candidatePairs.length,
            reductionRate,
            timeMs: blockingTime,
          },
          comparison: {
            pairsCompared: comparisons.length,
            timeMs: comparisonTime,
          },
          matching: {
            pairsMatched: matches.length,
            duplicatesIdentified,
            threshold: mergedConfig.threshold,
            timeMs: matchingTime,
          },
          clustering: {
            clustersFormed: clusters.length,
            averageClusterSize,
            timeMs: clusteringTime,
          },
        },
        config: mergedConfig,
        eventLog,
      };

      // Emit completion event
      this.emit('completed', result);

      return {
        success: true,
        data: result,
        message: `Deduplication completed: ${clusters.length} clusters found from ${entities.length} entities`,
      };
    } catch (error) {
      // Emit error event
      const errorEvent: PipelineStageEvent = {
        stage: 'preprocessing', // Default to first stage
        status: 'failed',
        timestamp: new Date(),
        error: error instanceof Error ? error.message : String(error),
      };
      emitStageEvent(errorEvent);
      this.emit('error', error);

      return {
        success: false,
        error: `Pipeline execution failed: ${error instanceof Error ? error.message : String(error)}`,
        code: 500,
      };
    }
  }
  /* eslint-enable max-lines-per-function, complexity, sonarjs/cognitive-complexity */

  /**
   * Validate deduplication configuration
   *
   * @param config - Configuration to validate
   * @returns ServiceResult indicating if config is valid
   */
  validateConfig(config: DeduplicationConfig): ServiceResult<void> {
    const errors: string[] = [];

    // Validate threshold
    if (
      config.threshold !== undefined &&
      (config.threshold < 0 || config.threshold > 1)
    ) {
      errors.push('Threshold must be between 0 and 1');
    }

    // Validate maxCandidates
    if (
      config.maxCandidates !== undefined &&
      config.maxCandidates < 1
    ) {
      errors.push('maxCandidates must be at least 1');
    }

    // Validate field weights if provided
    if (config.fieldWeights) {
      const sum = Object.values(config.fieldWeights).reduce(
        (total, weight) => total + weight,
        0
      );
      if (Math.abs(sum - 1.0) > 0.01) {
        errors.push('Field weights must sum to 1.0');
      }
    }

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
