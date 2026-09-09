// SPDX-License-Identifier: EUPL-1.2
/**
 * Runs the duplicate-detection workflow: fetch + hydrate entities, run the
 * deduplication pipeline, optionally persist groups, and assemble the result.
 *
 * Extracted verbatim from DuplicateReviewService so the orchestrator delegates
 * the detection concern. Group persistence is handled by DuplicateGroupBuilder.
 *
 * @module duplicateReview/DetectionPipeline
 */
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { Entity } from '../../../../types/kg';
import type { EntityServiceFacade } from '../../EntityServiceFacade';
import type { ContactHydrationService } from '../../contacts/ContactHydrationService';
import type { DeduplicationService } from '../deduplication/DeduplicationService';
import type { EntityCluster } from '../deduplication/orchestration/ClusteringService';
import type { DeduplicationPipelineResult } from '../deduplication/orchestration/DeduplicationOrchestrator';
import type { DuplicateGroup } from '../../../../repositories/DuplicateGroupRepository';
import type { DetectDuplicatesResult } from './DuplicateReviewService.types';
import { DuplicateGroupBuilder } from './DuplicateGroupBuilder';
import { logger } from '../../../../utils/logger';

export class DetectionPipeline {
  private deduplicationService: DeduplicationService;
  private entityService: EntityServiceFacade;
  private contactHydrationService: ContactHydrationService;
  private groupBuilder: DuplicateGroupBuilder;

  constructor(
    deduplicationService: DeduplicationService,
    entityService: EntityServiceFacade,
    contactHydrationService: ContactHydrationService,
    groupBuilder: DuplicateGroupBuilder
  ) {
    this.deduplicationService = deduplicationService;
    this.entityService = entityService;
    this.contactHydrationService = contactHydrationService;
    this.groupBuilder = groupBuilder;
  }

  private async fetchEntitiesForDeduplication(
    entity_type: 'Contact' | 'Company'
  ): Promise<ServiceResult<Entity[]>> {
    // Full entities, embedding included: UnifiedDedupMatcher scores on
    // `originalEntity.embedding`. `searchEntities` uses the default list
    // projection (BLOB omitted) unless the caller opts in — same contract
    // as `getEntitiesByType` for the merge/intelligence candidate pool.
    const entitiesResult = await this.entityService.searchEntities(
      {
        type: entity_type,
        is_current: true,
      },
      { include_embedding: true }
    );
    if (!entitiesResult.success || !entitiesResult.data) {
      return {
        success: false,
        error: 'Failed to fetch entities for deduplication',
        data: undefined,
      };
    }

    // Hydrate contacts with their related emails and phones for accurate duplicate detection
    if (entity_type === 'Contact') {
      const hydrationResult =
        await this.contactHydrationService.hydrateContacts(
          entitiesResult.data,
          { gracefulFallback: true }
        );
      if (hydrationResult.success && hydrationResult.data) {
        return { success: true, data: hydrationResult.data };
      }
      // If hydration fails with gracefulFallback, we still get original contacts back
      logger.warn('Contact hydration failed, using original contacts', {
        error: hydrationResult.error,
      });
      return { success: true, data: entitiesResult.data };
    }

    return { success: true, data: entitiesResult.data };
  }

  private async runDeduplicationPipeline(
    entities: Entity[],
    entity_type: 'Contact' | 'Company',
    threshold: number
  ): Promise<ServiceResult<DeduplicationPipelineResult>> {
    const deduplicationResult =
      await this.deduplicationService.findAllDuplicates(
        entities,
        entity_type,
        threshold
      );
    if (!deduplicationResult.success || !deduplicationResult.data) {
      return {
        success: false,
        error: deduplicationResult.error || 'Deduplication pipeline failed',
        data: undefined,
      };
    }
    return { success: true, data: deduplicationResult.data };
  }

  private async createGroupsIfRequested(options: {
    create_groups: boolean;
    clusters: EntityCluster[];
    entity_type: 'Contact' | 'Company';
    detection_method: 'vector' | 'fuzzy';
    threshold: number;
    batch_id: string | null | undefined;
  }): Promise<DuplicateGroup[]> {
    if (!options.create_groups) return [];
    return await this.groupBuilder.createDuplicateGroups(
      options.clusters,
      options.entity_type,
      options.detection_method,
      options.threshold,
      options.batch_id
    );
  }

  async executeDetectionWorkflow(
    entity_type: 'Contact' | 'Company',
    threshold: number,
    detection_method: 'vector' | 'fuzzy',
    create_groups: boolean,
    batch_id: string | undefined
  ): Promise<ServiceResult<DetectDuplicatesResult>> {
    const entitiesResult =
      await this.fetchEntitiesForDeduplication(entity_type);
    if (!entitiesResult.success || !entitiesResult.data) {
      logger.error('Failed to fetch entities for deduplication', {
        entity_type,
        error: entitiesResult.error,
      });
      return {
        success: false,
        error: entitiesResult.error || 'Failed to fetch entities',
        data: undefined,
      };
    }
    const entities = entitiesResult.data;
    logger.info('Deduplication: fetched entities for detection', {
      entity_type,
      entity_count: entities.length,
      threshold,
      entity_names: entities.slice(0, 5).map((e) => e.name),
    });

    // Early return if not enough entities to compare
    if (entities.length < 2) {
      logger.warn('Deduplication: not enough entities to compare', {
        entity_type,
        entity_count: entities.length,
      });
      return {
        success: true,
        data: {
          duplicate_groups: [],
          total_groups: 0,
          total_entities_affected: 0,
          detection_time_ms: 0,
        },
      };
    }

    const pipelineResult = await this.runDeduplicationPipeline(
      entities,
      entity_type,
      threshold
    );
    if (!pipelineResult.success || !pipelineResult.data) {
      logger.error('Deduplication pipeline failed', {
        entity_type,
        error: pipelineResult.error,
      });
      return {
        success: false,
        error: pipelineResult.error || 'Failed to run deduplication pipeline',
        data: undefined,
      };
    }
    const { clusters, executionTime } = pipelineResult.data;
    logger.info('Deduplication: pipeline completed', {
      entity_type,
      clusters_found: clusters.length,
      execution_time_ms: executionTime,
    });
    const duplicate_groups = await this.createGroupsIfRequested({
      create_groups,
      clusters,
      entity_type,
      detection_method,
      threshold,
      batch_id,
    });
    const result = this.groupBuilder.buildDetectionResult(
      clusters,
      duplicate_groups,
      executionTime
    );
    return { success: true, data: result };
  }
}
