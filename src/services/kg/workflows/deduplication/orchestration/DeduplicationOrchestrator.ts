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
import type { FieldWeights, NormalizedEntityWithDedupeKeys } from '../interfaces';
import { logger } from '../../../../../utils/logger';
import type { ActivityRegistryService } from '../../../orchestration/ActivityRegistryService';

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
  | 'hash_matching'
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
    hash_matching: {
      exactMatchClusters: number;
      exactMatchEntities: number;
      entitiesSkipped: number; // Entities that don't need further comparison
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
  private activityRegistryService: ActivityRegistryService | null = null;
  private activityId: string | null = null;

  constructor(dependencies: OrchestratorDependencies) {
    super();
    this.preprocessingService = dependencies.preprocessingService;
    this.blockingService = dependencies.blockingService;
    this.comparisonService = dependencies.comparisonService;
    this.matchingService = dependencies.matchingService;
    this.clusteringService = dependencies.clusteringService;
  }

  /** Inject ActivityRegistryService (Story 15.3) */
  setActivityRegistry(registry: ActivityRegistryService): void {
    this.activityRegistryService = registry;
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

    // Story 15.3: Register activity with ActivityRegistry
    if (this.activityRegistryService) {
      const activity = this.activityRegistryService.registerActivity({
        workflow_type: 'deduplication',
        title: 'Deduplication',
        status: 'running',
        total_stages: 3,
        items_total: entities.length,
        notification_tier: 'toast',
      });
      this.activityId = activity.id;
      this.activityRegistryService.updateActivity(activity.id, { current_stage: 'Scan' });
    }

    // Map internal 6 stages → 3 display stages for activity tracking
    const stageToDisplay: Record<PipelineStage, { name: string; completed: number }> = {
      preprocessing: { name: 'Scan', completed: 0 },
      hash_matching: { name: 'Scan', completed: 0 },
      blocking: { name: 'Scan', completed: 0 },
      comparison: { name: 'Compare', completed: 1 },
      matching: { name: 'Compare', completed: 1 },
      clustering: { name: 'Group', completed: 2 },
    };

    // Helper to emit and log events
    const emitStageEvent = (event: PipelineStageEvent) => {
      eventLog.push(event);
      if (mergedConfig.emitEvents) {
        this.emit('stage', event);
      }

      // Story 15.3: Forward stage transitions to ActivityRegistry
      if (this.activityRegistryService && this.activityId && event.status === 'started') {
        const display = stageToDisplay[event.stage];
        if (display) {
          this.activityRegistryService.updateActivity(this.activityId, {
            current_stage: display.name,
            completed_stages: display.completed,
          });
        }
      }
    };

    // Track current stage for accurate error attribution
    let currentStage: PipelineStage = 'preprocessing';

    try {
      // ====================================================================
      // INPUT VALIDATION
      // ====================================================================
      // Validate all entities match the specified entityType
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

      // Validate unique entity IDs
      const idSet = new Set<string>();
      const duplicateIds: string[] = [];
      for (const entity of entities) {
        if (idSet.has(entity.id)) {
          duplicateIds.push(entity.id);
        }
        idSet.add(entity.id);
      }
      if (duplicateIds.length > 0) {
        return {
          success: false,
          error: `Duplicate entity IDs found: ${duplicateIds.slice(0, 5).join(', ')}${duplicateIds.length > 5 ? '...' : ''}`,
          code: 400,
        };
      }

      // ====================================================================
      // STAGE 1: PREPROCESSING
      // ====================================================================
      currentStage = 'preprocessing';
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

      // Debug: Log blocking keys for each normalized entity
      logger.info('Deduplication: preprocessing completed', {
        entity_count: normalized.length,
        entities_with_blocking_keys: normalized.map((e) => ({
          id: e.id.slice(0, 8),
          type: e.type,
          blocking_keys: e.blockingKeys,
          normalized_fields: e.normalizedFields,
        })),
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

      // ====================================================================
      // STAGE 0: HASH MATCHING (Exact Match Detection)
      // ====================================================================
      // Group entities by their primary hash key for O(1) exact-match detection
      currentStage = 'hash_matching';
      emitStageEvent({
        stage: 'hash_matching',
        status: 'started',
        timestamp: new Date(),
      });

      const hashMatchingStart = Date.now();
      const hashMatchResult = this.performHashMatching(
        normalized as NormalizedEntityWithDedupeKeys[]
      );
      const hashMatchingTime = Date.now() - hashMatchingStart;

      // Log hash matching results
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
          entitiesSkipped: normalized.length - hashMatchResult.remainingEntities.length,
          timeMs: hashMatchingTime,
        },
      });

      // Use remaining entities for further processing
      const entitiesForBlocking = hashMatchResult.remainingEntities;

      // ====================================================================
      // STAGE 2: BLOCKING
      // ====================================================================
      currentStage = 'blocking';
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
        // Create blocks from entities not already matched by hash
        const blocksResult = this.blockingService.createBlocks(entitiesForBlocking);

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
          ((maxPossiblePairs - candidatePairs.length) / maxPossiblePairs) * 100;

        // Debug: Log blocking details
        logger.info('Deduplication: blocking completed', {
          blocks_created: blocksResult.data.size,
          candidate_pairs: candidatePairs.length,
          block_keys: Array.from(blocksResult.data.keys()),
          block_sizes: Array.from(blocksResult.data.entries()).map(
            ([key, entities]) => ({
              key,
              size: entities.length,
              entity_ids: entities.map((e) => e.id.slice(0, 8)),
            })
          ),
        });
      } else {
        // No blocking: compare all pairs (O(n²)) for remaining entities
        candidatePairs = [];
        const remainingLength = entitiesForBlocking.length;
        for (let i = 0; i < remainingLength; i++) {
          for (let j = i + 1; j < remainingLength; j++) {
            const entity1 = entitiesForBlocking[i];

            const entity2 = entitiesForBlocking[j];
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
      currentStage = 'comparison';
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
      currentStage = 'matching';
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
      currentStage = 'clustering';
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

      // Merge hash-matched clusters with similarity-based clusters
      const allClusters = [...hashMatchResult.exactMatchClusters, ...clusters];
      const totalDuplicatesFound = duplicatesIdentified + hashMatchResult.exactMatchEntities;

      // Calculate combined average cluster size
      const combinedAverageClusterSize =
        allClusters.length > 0
          ? allClusters.reduce((sum, c) => sum + c.size, 0) / allClusters.length
          : 0;

      const result: DeduplicationPipelineResult = {
        clusters: allClusters,
        totalEntities: entities.length,
        totalComparisons: candidatePairs.length,
        duplicatesFound: totalDuplicatesFound,
        executionTime: totalTime,
        stageMetrics: {
          preprocessing: {
            entitiesNormalized: normalized.length,
            timeMs: preprocessingTime,
          },
          hash_matching: {
            exactMatchClusters: hashMatchResult.exactMatchClusters.length,
            exactMatchEntities: hashMatchResult.exactMatchEntities,
            entitiesSkipped: normalized.length - hashMatchResult.remainingEntities.length,
            timeMs: hashMatchingTime,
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
            clustersFormed: allClusters.length,
            averageClusterSize: combinedAverageClusterSize,
            timeMs: clusteringTime,
          },
        },
        config: mergedConfig,
        eventLog,
      };

      // Emit completion event
      this.emit('completed', result);

      // Story 15.3: Complete activity in registry
      if (this.activityRegistryService && this.activityId) {
        this.activityRegistryService.updateActivity(this.activityId, {
          current_stage: 'Group',
          completed_stages: 3,
          context: {
            clusters: allClusters.length,
            duplicates_found: totalDuplicatesFound,
            total_entities: entities.length,
          },
        });
        this.activityRegistryService.completeActivity(this.activityId);
        this.activityId = null;
      }

      return {
        success: true,
        data: result,
        message: `Deduplication completed: ${allClusters.length} clusters found (${hashMatchResult.exactMatchClusters.length} exact, ${clusters.length} similarity) from ${entities.length} entities`,
      };
    } catch (error) {
      // Emit error event with accurate stage attribution
      const errorEvent: PipelineStageEvent = {
        stage: currentStage,
        status: 'failed',
        timestamp: new Date(),
        error: error instanceof Error ? error.message : String(error),
      };
      emitStageEvent(errorEvent);
      this.emit('error', error);

      // Story 15.3: Fail activity in registry
      if (this.activityRegistryService && this.activityId) {
        this.activityRegistryService.failActivity(
          this.activityId,
          error instanceof Error ? error.message : 'Pipeline execution failed',
        );
        this.activityId = null;
      }

      return {
        success: false,
        error: `Pipeline execution failed: ${error instanceof Error ? error.message : String(error)}`,
        code: 500,
      };
    }
  }

  /**
   * Validate field weights configuration
   *
   * @param fieldWeights - Field weights to validate
   * @returns Array of validation error messages
   */
  private validateFieldWeights(fieldWeights: Record<string, number>): string[] {
    const errors: string[] = [];
    const weights = Object.entries(fieldWeights);

    // Validate individual weight values
    for (const [field, weight] of weights) {
      if (weight < 0 || weight > 1) {
        errors.push(`Field weight for "${field}" must be between 0 and 1`);
      }
    }

    // Validate sum equals 1.0 (only if weights are provided)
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
    if (config.maxCandidates !== undefined && config.maxCandidates < 1) {
      errors.push('maxCandidates must be at least 1');
    }

    // Validate field weights if provided
    if (config.fieldWeights) {
      errors.push(...this.validateFieldWeights(config.fieldWeights));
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

  /**
   * Perform hash-based exact match detection (Stage 0)
   *
   * Groups entities by their primary hash key to identify exact matches.
   * Entities with matching primary keys are 100% duplicates and can be
   * clustered without similarity scoring.
   *
   * @param entities - Normalized entities with dedupe keys
   * @returns Hash matching result with clusters and remaining entities
   */
  private performHashMatching(entities: NormalizedEntityWithDedupeKeys[]): {
    exactMatchClusters: EntityCluster[];
    exactMatchEntities: number;
    remainingEntities: NormalizedEntityWithDedupeKeys[];
  } {
    // Group entities by their primary_key
    const keyGroups = new Map<string, NormalizedEntityWithDedupeKeys[]>();
    const entitiesWithoutKeys: NormalizedEntityWithDedupeKeys[] = [];

    for (const entity of entities) {
      const primaryKey = entity.dedupeKeys?.primary_key;

      // Skip entities without dedupe keys or with empty primary keys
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

    // Build clusters from groups with more than one entity (exact duplicates)
    const exactMatchClusters: EntityCluster[] = [];
    const matchedEntityIds = new Set<string>();

    for (const [primaryKey, group] of keyGroups) {
      if (group.length > 1) {
        // This group contains exact duplicates
        const cluster: EntityCluster = {
          id: `hash-cluster-${primaryKey}`,
          entities: group, // Include full entities for consistency
          entityIds: group.map((e) => e.id),
          size: group.length,
          representative: group[0], // First entity as representative
          representativeId: group[0].id,
          confidence: 1.0, // 100% confidence for hash matches
          matchType: 'exact', // Mark as exact hash match
        };
        exactMatchClusters.push(cluster);
        group.forEach((e) => matchedEntityIds.add(e.id));
      }
    }

    // Remaining entities = entities without keys + singletons (no hash matches)
    const remainingEntities = [
      ...entitiesWithoutKeys,
      ...entities.filter((e) => !matchedEntityIds.has(e.id) && e.dedupeKeys?.primary_key),
    ];

    return {
      exactMatchClusters,
      exactMatchEntities: matchedEntityIds.size,
      remainingEntities,
    };
  }
}
