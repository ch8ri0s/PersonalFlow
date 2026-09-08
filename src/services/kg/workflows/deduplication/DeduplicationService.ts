// SPDX-License-Identifier: EUPL-1.2
/**
 * DeduplicationService — Canonical duplicate detection API.
 *
 * This is the production-ready 5-stage pipeline for finding duplicate entities.
 * All new code should use this service. DuplicateSearchService and
 * DuplicateDetectionService are deprecated.
 *
 * Features:
 * - Simple findDuplicates() API
 * - Per-entity-type configuration
 * - Configurable thresholds and weights
 * - Event emission for monitoring
 * - Integration with existing service architecture
 *
 * Usage:
 * ```typescript
 * const deduplicationService = new DeduplicationService(db, config);
 *
 * // Find duplicates for a new contact
 * const result = await deduplicationService.findDuplicates({
 *   entity,
 *   entityType: 'Contact',
 *   threshold: 0.8
 * });
 *
 * if (result.success && result.data.clusters.length > 0) {
 *   console.log('Found duplicate clusters:', result.data.clusters);
 * }
 * ```
 *
 * @see Epic A3.1 — Domain Ownership Decision D1
 */

import { BaseService } from '../../../BaseService';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { Entity, EntityType } from '../../../../types/kg';
import {
  DeduplicationOrchestrator,
  PreprocessingService,
  BlockingService,
  ComparisonService,
  MatchingService,
  ClusteringService,
  type DeduplicationConfig,
  type DeduplicationPipelineResult,
  type EntityCluster,
} from './orchestration';
import { ContactDeduplicationStrategy } from './ContactDeduplicationStrategy';
import { CompanyDeduplicationStrategy } from './CompanyDeduplicationStrategy';
import { DEFAULT_DEDUP_CONFIG } from './config/DeduplicationConfig';
import type { UnifiedDedupMatcher } from './scoring/UnifiedDedupMatcher';

/**
 * Configuration for entity-specific deduplication
 */
export interface EntityTypeConfig {
  /** Default similarity threshold for this entity type */
  defaultThreshold: number;

  /** Whether to use blocking optimization */
  useBlocking: boolean;

  /** Custom field weights (optional) */
  fieldWeights?: Record<string, number>;

  /** Maximum candidates to evaluate */
  maxCandidates?: number;
}

/**
 * Deduplication service configuration
 */
export interface DeduplicationServiceConfig {
  /** Per-entity-type configuration */
  entityConfigs: {
    Contact: EntityTypeConfig;
    Company: EntityTypeConfig;
  };

  /** Global default threshold (fallback) */
  globalDefaultThreshold: number;

  /** Enable event emission */
  enableEvents: boolean;
}

/**
 * Options for finding duplicates
 */
export interface FindDuplicatesOptions {
  /** The entity to check for duplicates */
  entity: Entity;

  /** Type of entity */
  entityType: EntityType;

  /** Override threshold (optional) */
  threshold?: number;

  /** Candidate entities to compare against (optional, otherwise searches all) */
  candidates?: Entity[];

  /** Override blocking setting (optional) */
  useBlocking?: boolean;

  /** Maximum candidates to check (optional) */
  maxCandidates?: number;

  /** Optional abort signal forwarded to the pipeline (PERF-02) */
  signal?: AbortSignal;
}

/**
 * Result of finding duplicates for a single entity
 */
export interface FindDuplicatesResult {
  /** The entity that was checked */
  entity: Entity;

  /** Clusters found (entity will be in one of these clusters if duplicates exist) */
  clusters: EntityCluster[];

  /** Whether any duplicates were found */
  hasDuplicates: boolean;

  /** The cluster containing this entity (if any) */
  entityCluster?: EntityCluster;

  /** Pipeline execution metrics */
  metrics: {
    totalComparisons: number;
    executionTimeMs: number;
    blockingReduction?: number;
    /** True when candidate pairs were dropped due to the maxCandidates cap. */
    truncated: boolean;
    /** Number of candidate pairs dropped by the maxCandidates cap. */
    droppedPairs: number;
  };
}

/**
 * Default configuration
 *
 * Story 52.4 Phase 2 (AC2): all three thresholds trace to the single
 * `DeduplicationConfig.thresholds.reviewThreshold` source — no divergent
 * 0.8/0.85 literals remain. Company no longer gets its own stricter default;
 * both entity types and the global fallback share the one canonical value.
 */
const DEFAULT_CONFIG: DeduplicationServiceConfig = {
  entityConfigs: {
    Contact: {
      defaultThreshold: DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold,
      useBlocking: true,
      maxCandidates: 1000,
    },
    Company: {
      defaultThreshold: DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold,
      useBlocking: true,
      maxCandidates: 1000,
    },
  },
  globalDefaultThreshold: DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold,
  enableEvents: true,
};

/**
 * DeduplicationService - High-level API for duplicate detection
 */
export class DeduplicationService extends BaseService {
  private readonly orchestrator: DeduplicationOrchestrator;
  private readonly config: DeduplicationServiceConfig;
  private readonly contactStrategy: ContactDeduplicationStrategy;
  private readonly companyStrategy: CompanyDeduplicationStrategy;

  /**
   * @param unifiedMatcher - Story 52.4 Phase 2: optional `UnifiedDedupMatcher`
   * forwarded to the internal `ComparisonService`. When provided, Contact
   * comparisons route through it (Fellegi-Sunter); Company comparisons are
   * unaffected either way. Composition roots wire a real instance in
   * production; tests that omit it keep the legacy strategy-based scoring.
   */
  constructor(
    db: any,
    config: Partial<DeduplicationServiceConfig> = {},
    unifiedMatcher?: UnifiedDedupMatcher
  ) {
    super('DeduplicationService', db);

    // Merge with defaults
    this.config = {
      ...DEFAULT_CONFIG,
      ...config,
      entityConfigs: {
        Contact: {
          ...DEFAULT_CONFIG.entityConfigs.Contact,
          ...(config.entityConfigs?.Contact || {}),
        },
        Company: {
          ...DEFAULT_CONFIG.entityConfigs.Company,
          ...(config.entityConfigs?.Company || {}),
        },
      },
    };

    // Initialize strategies
    this.contactStrategy = new ContactDeduplicationStrategy();
    this.companyStrategy = new CompanyDeduplicationStrategy();

    // Initialize orchestration services
    const preprocessingService = new PreprocessingService(
      this.contactStrategy,
      this.companyStrategy
    );
    const blockingService = new BlockingService();
    const comparisonService = new ComparisonService(
      this.contactStrategy,
      this.companyStrategy,
      unifiedMatcher
    );
    const matchingService = new MatchingService();
    const clusteringService = new ClusteringService();

    // Initialize orchestrator
    this.orchestrator = new DeduplicationOrchestrator({
      preprocessingService,
      blockingService,
      comparisonService,
      matchingService,
      clusteringService,
    });
  }

  /** Inject ActivityRegistryService (Story 15.3) — forwards to orchestrator */
  setActivityRegistry(
    registry: import('../../orchestration/ActivityRegistryService').ActivityRegistryService
  ): void {
    this.orchestrator.setActivityRegistry(registry);
  }

  /**
   * Initialize service (required by BaseService)
   * DeduplicationService is stateless and doesn't require initialization
   */
  protected async initializeService(): Promise<void> {
    // No initialization needed - service is ready immediately
    return Promise.resolve();
  }

  /**
   * Find duplicates for a single entity
   *
   * Checks if the given entity has duplicates among the candidate entities.
   * If no candidates are provided, searches against all entities of the same type.
   *
   * @param options - Find duplicates options
   * @returns ServiceResult with duplicate clusters
   *
   * @example
   * ```typescript
   * const result = await deduplicationService.findDuplicates({
   *   entity: newContact,
   *   entityType: 'Contact',
   *   threshold: 0.85
   * });
   *
   * if (result.success && result.data.hasDuplicates) {
   *   console.log('Found duplicates in cluster:', result.data.entityCluster);
   * }
   * ```
   */
  async findDuplicates(
    options: FindDuplicatesOptions
  ): Promise<ServiceResult<FindDuplicatesResult>> {
    const startTime = Date.now();

    try {
      const { entity, entityType } = options;

      // Build configuration and entity list
      const { pipelineConfig, entitiesToCheck } =
        this.buildPipelineConfig(options);

      // Run deduplication pipeline
      const pipelineResult = await this.orchestrator.deduplicate(
        entitiesToCheck,
        entityType,
        pipelineConfig
      );

      if (!pipelineResult.success || !pipelineResult.data) {
        return {
          success: false,
          error: `Deduplication failed: ${pipelineResult.error}`,
          code: pipelineResult.code === 'CANCELLED' ? 'CANCELLED' : 500,
        };
      }

      // Build result from pipeline output
      return this.buildFindDuplicatesResult(
        entity,
        pipelineResult.data,
        startTime
      );
    } catch (error) {
      return {
        success: false,
        error: `Find duplicates failed: ${error instanceof Error ? error.message : String(error)}`,
        code: 500,
      };
    }
  }

  /**
   * Build pipeline configuration from options
   *
   * @param options - Find duplicates options
   * @returns Pipeline config and entities to check
   */
  private buildPipelineConfig(options: FindDuplicatesOptions): {
    pipelineConfig: DeduplicationConfig;
    entitiesToCheck: Entity[];
  } {
    const { entity, candidates } = options;
    const entityConfig = this.getEntityConfig(options.entityType);

    // Determine configuration values
    const threshold =
      options.threshold ??
      entityConfig.defaultThreshold ??
      this.config.globalDefaultThreshold;
    const useBlocking = options.useBlocking ?? entityConfig.useBlocking;
    const maxCandidates = options.maxCandidates ?? entityConfig.maxCandidates;

    // Build entity list to check
    const entitiesToCheck =
      candidates && candidates.length > 0 ? [entity, ...candidates] : [entity];

    const pipelineConfig: DeduplicationConfig = {
      threshold,
      useBlocking,
      maxCandidates,
      fieldWeights: entityConfig.fieldWeights,
      emitEvents: this.config.enableEvents,
      signal: options.signal,
    };

    return { pipelineConfig, entitiesToCheck };
  }

  /**
   * Build FindDuplicatesResult from pipeline output
   *
   * @param entity - The entity that was checked
   * @param pipeline - Pipeline result
   * @param startTime - Start time for metrics
   * @returns ServiceResult with FindDuplicatesResult
   */
  private buildFindDuplicatesResult(
    entity: Entity,
    pipeline: DeduplicationPipelineResult,
    startTime: number
  ): ServiceResult<FindDuplicatesResult> {
    // Find the cluster containing this entity
    const entityCluster = pipeline.clusters.find((cluster) =>
      cluster.entityIds.includes(entity.id)
    );

    const result: FindDuplicatesResult = {
      entity,
      clusters: pipeline.clusters,
      hasDuplicates: !!entityCluster && entityCluster.size > 1,
      entityCluster,
      metrics: {
        totalComparisons: pipeline.totalComparisons,
        executionTimeMs: Date.now() - startTime,
        blockingReduction: pipeline.stageMetrics.blocking.reductionRate,
        truncated: pipeline.truncated,
        droppedPairs: pipeline.droppedPairs,
      },
    };

    return {
      success: true,
      data: result,
      message: entityCluster
        ? `Found ${entityCluster.size} duplicates in cluster`
        : 'No duplicates found',
    };
  }

  /**
   * Find duplicates and return a flat list of candidate entities.
   * Convenience wrapper for callers that need Entity[] instead of clustered results.
   * @see findDuplicates for the full pipeline result
   */
  async findDuplicatesFlat(
    entity: Entity,
    options?: {
      threshold?: number;
      entityType?: string;
      maxCandidates?: number;
      candidates?: Entity[];
    }
  ): Promise<ServiceResult<Entity[]>> {
    const result = await this.findDuplicates({
      entity,
      entityType: (options?.entityType || entity.type) as EntityType,
      threshold: options?.threshold,
      maxCandidates: options?.maxCandidates,
      candidates: options?.candidates,
    });

    if (!result.success || !result.data?.hasDuplicates) {
      return { success: true, data: [] };
    }

    // Flatten all clusters, extract original entities, exclude the input entity
    const duplicates = result.data.clusters
      .flatMap((cluster) => cluster.entities)
      .filter((ne) => ne.id !== entity.id)
      .map(
        (ne) =>
          ne.originalEntity ||
          ({
            id: ne.id,
            // NormalizedEntity.type is a plain string (it accepts any
            // pre-canonical entity type label). At this call site the
            // values originate from rows whose type is always a valid
            // canonical EntityType.
            type: ne.type as EntityType,
            name: ne.normalizedFields?.name || '',
            properties: ne.normalizedFields,
            confidence: 1,
            is_current: 1,
            deleted_at: null,
          } satisfies Entity)
      )
      .filter((e): e is Entity => e != null);

    return { success: true, data: duplicates };
  }

  /**
   * Find all duplicate clusters in a batch of entities
   *
   * Runs the full deduplication pipeline on all entities and returns
   * all clusters found.
   *
   * @param entities - Entities to deduplicate
   * @param entityType - Type of entities
   * @param threshold - Optional threshold override
   * @returns ServiceResult with all clusters
   *
   * @example
   * ```typescript
   * const result = await deduplicationService.findAllDuplicates(
   *   allContacts,
   *   'Contact',
   *   0.8
   * );
   *
   * for (const cluster of result.data.clusters) {
   *   console.log(`Cluster of ${cluster.size} duplicates:`, cluster.entityIds);
   * }
   * ```
   */
  async findAllDuplicates(
    entities: Entity[],
    entityType: EntityType,
    threshold?: number,
    signal?: AbortSignal
  ): Promise<ServiceResult<DeduplicationPipelineResult>> {
    try {
      // Get configuration
      const entityConfig = this.getEntityConfig(entityType);
      const finalThreshold =
        threshold ??
        entityConfig.defaultThreshold ??
        this.config.globalDefaultThreshold;

      // Run pipeline
      const config: DeduplicationConfig = {
        threshold: finalThreshold,
        useBlocking: entityConfig.useBlocking,
        maxCandidates: entityConfig.maxCandidates,
        fieldWeights: entityConfig.fieldWeights,
        emitEvents: this.config.enableEvents,
        signal,
      };

      const pipelineResult = await this.orchestrator.deduplicate(
        entities,
        entityType,
        config
      );

      if (!pipelineResult.success && pipelineResult.code === 'CANCELLED') {
        return {
          success: false,
          error: pipelineResult.error ?? 'Deduplication cancelled',
          code: 'CANCELLED',
        };
      }

      return pipelineResult;
    } catch (error) {
      return {
        success: false,
        error: `Batch deduplication failed: ${error instanceof Error ? error.message : String(error)}`,
        code: 500,
      };
    }
  }

  /**
   * Get configuration for an entity type
   *
   * @param entityType - Entity type
   * @returns Entity type configuration
   */
  private getEntityConfig(entityType: EntityType): EntityTypeConfig {
    if (entityType === 'Contact') {
      return this.config.entityConfigs.Contact;
    } else if (entityType === 'Company') {
      return this.config.entityConfigs.Company;
    }

    // Fallback to Contact config
    return this.config.entityConfigs.Contact;
  }

  /**
   * Update configuration for an entity type
   *
   * @param entityType - Entity type
   * @param config - New configuration
   */
  updateEntityConfig(
    entityType: 'Contact' | 'Company',
    config: Partial<EntityTypeConfig>
  ): void {
    const currentConfig = this.config.entityConfigs[entityType];

    this.config.entityConfigs[entityType] = {
      ...currentConfig,
      ...config,
    };
  }

  /**
   * Get the orchestrator instance for advanced usage
   *
   * @returns DeduplicationOrchestrator instance
   */
  getOrchestrator(): DeduplicationOrchestrator {
    return this.orchestrator;
  }

  /**
   * Subscribe to deduplication events
   *
   * @param event - Event name ('stage', 'completed', 'error')
   * @param callback - Event callback
   */
  on(event: string, callback: (...args: any[]) => void): void {
    this.orchestrator.on(event, callback);
  }

  /**
   * Unsubscribe from deduplication events
   *
   * @param event - Event name
   * @param callback - Event callback
   */
  off(event: string, callback: (...args: any[]) => void): void {
    this.orchestrator.off(event, callback);
  }
}
