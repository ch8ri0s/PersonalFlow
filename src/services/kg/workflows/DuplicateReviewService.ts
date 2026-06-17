// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines */
/**
 * Duplicate Review Service
 *
 * Orchestrates batch review workflow for detected duplicate groups.
 *
 * RESPONSIBILITIES:
 * 1. Run deduplication pipeline and create duplicate groups
 * 2. Manage batch review sessions
 * 3. Provide filtered/sorted duplicate group queues
 * 4. Handle review decisions (merge, skip, dismiss)
 * 5. Track review status and metadata
 *
 * ARCHITECTURE:
 * - Wraps existing DeduplicationService (production-ready 5-stage pipeline)
 * - Stores results in duplicate_groups + duplicate_group_members tables
 * - Provides review queue management for UI workflows
 * - Integrates with EntityService for entity hydration
 *
 * See: /specs/002-dedup-merge-optimization/plan.md (Service Architecture)
 *
 * @module DuplicateReviewService
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { Entity } from '../../../types/kg';
import { DeduplicationService } from './deduplication/DeduplicationService';
import type { EntityCluster } from './deduplication/orchestration/ClusteringService';
import type { DeduplicationPipelineResult } from './deduplication/orchestration/DeduplicationOrchestrator';
import { EntityServiceFacade } from '../EntityServiceFacade';
import { ContactHydrationService } from '../contacts/ContactHydrationService';
import { DuplicateGroupRepository } from '../../../repositories/DuplicateGroupRepository';
import type {
  DuplicateGroup,
  DuplicateGroupMember,
  DuplicateGroupFilter,
} from '../../../repositories/DuplicateGroupRepository';
import { logger } from '../../../utils/logger';

/**
 * Options for duplicate detection
 */
export interface DetectDuplicatesOptions {
  entity_type: 'Contact' | 'Company';
  threshold?: number;
  detection_method?: 'vector' | 'fuzzy';
  create_groups?: boolean;
  batch_id?: string;
}

/**
 * Result of duplicate detection
 */
export interface DetectDuplicatesResult {
  duplicate_groups: DuplicateGroup[];
  total_groups: number;
  total_entities_affected: number;
  detection_time_ms: number;
}

/**
 * Batch session for review workflow
 */
export interface BatchSession {
  batch_id: string;
  entity_type: 'Contact' | 'Company';
  group_count: number;
  created_at: string;
}

/**
 * Duplicate group with hydrated entity members
 */
export interface DuplicateGroupWithEntities extends DuplicateGroup {
  members: Array<
    DuplicateGroupMember & {
      entity: Entity | null;
    }
  >;
}

/**
 * Duplicate Review Service
 *
 * Orchestrates duplicate detection and batch review workflow
 */
export class DuplicateReviewService extends BaseService {
  private duplicateGroupRepo: DuplicateGroupRepository;
  private deduplicationService: DeduplicationService;
  private entityService: EntityServiceFacade;
  private contactHydrationService: ContactHydrationService;

  constructor(
    duplicateGroupRepo: DuplicateGroupRepository,
    deduplicationService: DeduplicationService,
    entityService: EntityServiceFacade,
    contactHydrationService: ContactHydrationService
  ) {
    super('DuplicateReviewService');
    this.duplicateGroupRepo = duplicateGroupRepo;
    this.deduplicationService = deduplicationService;
    this.entityService = entityService;
    this.contactHydrationService = contactHydrationService;
  }

  /**
   * Initialize service - required by BaseService
   */
  protected async initializeService(): Promise<void> {
    // No specific initialization needed for DuplicateReviewService
    // Dependencies are injected via constructor
  }

  /**
   * Hydrate group members with their live entities. Contact entities are
   * additionally enriched with related emails/phones/company via
   * ContactHydrationService — the same data the detection pipeline scored on —
   * so the side-by-side review compares exactly what matched.
   */
  private async hydrateMembers(
    entity_type: 'Contact' | 'Company',
    members: DuplicateGroupMember[]
  ): Promise<Array<DuplicateGroupMember & { entity: Entity | null }>> {
    const withEntities = await Promise.all(
      members.map(async (member) => {
        const entityResult = await this.entityService.getEntity(
          member.entity_id
        );
        return {
          ...member,
          entity: entityResult.success ? entityResult.data || null : null,
        };
      })
    );

    if (entity_type !== 'Contact') return withEntities;

    const entities = withEntities
      .map((m) => m.entity)
      .filter((e): e is Entity => e != null);
    if (entities.length === 0) return withEntities;

    // meeting_ids are raw IDs — noise in a field-by-field review table
    const hydrationResult = await this.contactHydrationService.hydrateContacts(
      entities,
      { includeMeetingIds: false }
    );
    if (!hydrationResult.success || !hydrationResult.data) {
      return withEntities;
    }

    const hydratedById = new Map(hydrationResult.data.map((e) => [e.id, e]));
    return withEntities.map((member) =>
      member.entity
        ? {
            ...member,
            entity: hydratedById.get(member.entity.id) ?? member.entity,
          }
        : member
    );
  }

  private calculateConfidenceScore(
    threshold: number,
    clusterSize: number
  ): number {
    return Math.min(threshold + (clusterSize - 2) * 0.05, 1.0);
  }
  private generateGroupId(): string {
    return `dup_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
  private async createDuplicateGroup(
    cluster: EntityCluster,
    entity_type: 'Contact' | 'Company',
    detection_method: 'vector' | 'fuzzy',
    threshold: number,
    batch_id: string | null | undefined
  ): Promise<DuplicateGroup> {
    const confidence_score = this.calculateConfidenceScore(
      threshold,
      cluster.size
    );
    const group_id = this.generateGroupId();
    return await this.duplicateGroupRepo.create({
      id: group_id,
      entity_type,
      confidence_score,
      detection_method,
      status: 'pending',
      batch_id: batch_id || null,
      priority: Math.round(confidence_score * 100),
    });
  }
  private validateFieldScores(field_scores: Record<string, number>): boolean {
    return Object.values(field_scores).every(
      (score) => score >= 0 && score <= 1
    );
  }
  private async addGroupMembers(
    group_id: string,
    cluster: EntityCluster
  ): Promise<void> {
    if (!cluster.entities || cluster.entities.length === 0) {
      logger.warn(
        `Attempted to add members from empty cluster to group ${group_id}`
      );
      return;
    }
    for (const [index, entity] of cluster.entities.entries()) {
      const is_representative = index === 0;
      const field_scores = cluster.fieldScores?.[entity.id] || {};
      if (
        Object.keys(field_scores).length > 0 &&
        !this.validateFieldScores(field_scores)
      ) {
        logger.warn(
          `Invalid field scores for entity ${entity.id} in group ${group_id}. Scores must be between 0 and 1.`
        );
        await this.duplicateGroupRepo.addMember(
          group_id,
          entity.id,
          {},
          is_representative
        );
        continue;
      }
      await this.duplicateGroupRepo.addMember(
        group_id,
        entity.id,
        field_scores,
        is_representative
      );
    }
  }

  private async createDuplicateGroups(
    clusters: EntityCluster[],
    entity_type: 'Contact' | 'Company',
    detection_method: 'vector' | 'fuzzy',
    threshold: number,
    batch_id: string | null | undefined
  ): Promise<DuplicateGroup[]> {
    // Filter to only clusters with 2+ entities (actual duplicates)
    const validClusters = clusters.filter(
      (cluster) => cluster.entities.length >= 2
    );

    // Clean slate approach: only delete existing pending groups if we have new ones to replace them
    // This prevents data loss when the pipeline finds no duplicates
    if (validClusters.length > 0) {
      const deletedCount =
        await this.duplicateGroupRepo.deletePendingGroups(entity_type);
      if (deletedCount > 0) {
        logger.info(
          `Cleaned up ${deletedCount} existing pending ${entity_type} duplicate groups before creating ${validClusters.length} new ones`
        );
      }
    } else {
      logger.info(
        `No valid duplicate clusters found for ${entity_type}, preserving existing pending groups`
      );
    }

    const duplicate_groups: DuplicateGroup[] = [];
    for (const cluster of validClusters) {
      const group = await this.createDuplicateGroup(
        cluster,
        entity_type,
        detection_method,
        threshold,
        batch_id
      );
      await this.addGroupMembers(group.id, cluster);
      duplicate_groups.push(group);
    }
    return duplicate_groups;
  }
  private async fetchEntitiesForDeduplication(
    entity_type: 'Contact' | 'Company'
  ): Promise<ServiceResult<Entity[]>> {
    const entitiesResult = await this.entityService.searchEntities({
      type: entity_type,
      is_current: true,
    });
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
    return await this.createDuplicateGroups(
      options.clusters,
      options.entity_type,
      options.detection_method,
      options.threshold,
      options.batch_id
    );
  }
  private buildDetectionResult(
    clusters: EntityCluster[],
    duplicate_groups: DuplicateGroup[],
    executionTime: number
  ): DetectDuplicatesResult {
    const entitiesInGroups = new Set<string>();
    clusters.forEach((cluster) => {
      cluster.entityIds.forEach((entityId) => entitiesInGroups.add(entityId));
    });
    return {
      duplicate_groups,
      total_groups: clusters.length,
      total_entities_affected: entitiesInGroups.size,
      detection_time_ms: executionTime,
    };
  }

  private async executeDetectionWorkflow(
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
    const result = this.buildDetectionResult(
      clusters,
      duplicate_groups,
      executionTime
    );
    return { success: true, data: result };
  }

  async detectDuplicates(
    options: DetectDuplicatesOptions
  ): Promise<ServiceResult<DetectDuplicatesResult>> {
    try {
      const {
        entity_type,
        threshold = 0.85,
        detection_method = 'vector',
        create_groups = true,
        batch_id,
      } = options;
      return await this.executeDetectionWorkflow(
        entity_type,
        threshold,
        detection_method,
        create_groups,
        batch_id
      );
    } catch (error) {
      logger.error('Failed to detect duplicates:', error as Error);
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to detect duplicates',
        data: undefined,
      };
    }
  }
  async createBatchSession(
    entity_type: 'Contact' | 'Company'
  ): Promise<ServiceResult<BatchSession>> {
    try {
      const batch_id = `batch_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const detectResult = await this.detectDuplicates({
        entity_type,
        create_groups: true,
        batch_id,
      });
      if (!detectResult.success || !detectResult.data) {
        return {
          success: false,
          error: detectResult.error || 'Failed to create batch session',
          data: undefined,
        };
      }
      return {
        success: true,
        data: {
          batch_id,
          entity_type,
          group_count: detectResult.data.total_groups,
          created_at: new Date().toISOString(),
        },
      };
    } catch (error) {
      logger.error('Failed to create batch session:', error as Error);
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to create batch session',
        data: undefined,
      };
    }
  }

  async getDuplicateGroups(
    filter?: DuplicateGroupFilter,
    options?: { includeMembers?: boolean; limit?: number; offset?: number }
  ): Promise<
    ServiceResult<{
      groups: DuplicateGroup[];
      total_count: number;
      has_more: boolean;
    }>
  > {
    try {
      const groups = await this.duplicateGroupRepo.find(filter);
      const limit = options?.limit ?? 50;
      const offset = options?.offset ?? 0;

      // Apply pagination
      const paginatedGroups = groups.slice(offset, offset + limit);
      const totalCount = groups.length;
      const hasMore = offset + limit < totalCount;

      // Optionally hydrate members
      if (options?.includeMembers) {
        const hydratedGroups = await Promise.all(
          paginatedGroups.map(async (group) => {
            const members = await this.duplicateGroupRepo.getMembers(group.id);
            const hydratedMembers = await this.hydrateMembers(
              group.entity_type,
              members
            );
            return { ...group, members: hydratedMembers };
          })
        );
        return {
          success: true,
          data: {
            groups: hydratedGroups,
            total_count: totalCount,
            has_more: hasMore,
          },
        };
      }

      return {
        success: true,
        data: {
          groups: paginatedGroups,
          total_count: totalCount,
          has_more: hasMore,
        },
      };
    } catch (error) {
      logger.error('Failed to get duplicate groups:', error as Error);
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to get duplicate groups',
        data: undefined,
      };
    }
  }
  async getBatchQueue(
    batch_id: string
  ): Promise<ServiceResult<DuplicateGroup[]>> {
    try {
      const groups = await this.duplicateGroupRepo.find({
        batch_id,
        status: 'pending',
      });
      return { success: true, data: groups };
    } catch (error) {
      logger.error('Failed to get batch queue:', error as Error);
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to get batch queue',
        data: undefined,
      };
    }
  }

  /**
   * Create a duplicate group manually from user-selected entities (e.g. two
   * rows selected in the contacts/companies table). If a pending group
   * already covers exactly the selected entities, it is returned instead of
   * creating a duplicate-of-a-duplicate group.
   */
  async createManualGroup(
    entity_ids: string[],
    entity_type: 'Contact' | 'Company'
  ): Promise<ServiceResult<DuplicateGroupWithEntities | null>> {
    try {
      for (const entityId of entity_ids) {
        const entityResult = await this.entityService.getEntity(entityId);
        if (!entityResult.success || !entityResult.data) {
          return {
            success: false,
            error: `Entity not found: ${entityId}`,
            data: undefined,
          };
        }
        if (entityResult.data.type !== entity_type) {
          return {
            success: false,
            error: `Entity ${entityId} is a ${entityResult.data.type}, expected ${entity_type}`,
            data: undefined,
          };
        }
      }

      const existing = await this.findPendingGroupWithMembers(
        entity_ids,
        entity_type
      );
      if (existing) {
        logger.debug('Manual group request matches existing pending group', {
          group_id: existing.id,
        });
        return this.getGroupDetails(existing.id);
      }

      const group = await this.duplicateGroupRepo.create({
        id: this.generateGroupId(),
        entity_type,
        // User asserted these are duplicates — no computed similarity
        confidence_score: 1.0,
        detection_method: 'manual',
        status: 'pending',
        priority: 100,
      });

      for (let i = 0; i < entity_ids.length; i++) {
        await this.duplicateGroupRepo.addMember(
          group.id,
          entity_ids[i],
          {},
          i === 0
        );
      }

      return this.getGroupDetails(group.id);
    } catch (error) {
      logger.error('Failed to create manual duplicate group:', error as Error);
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to create manual duplicate group',
        data: undefined,
      };
    }
  }

  /**
   * Find a pending group whose member set is exactly the given entity ids
   */
  private async findPendingGroupWithMembers(
    entity_ids: string[],
    entity_type: 'Contact' | 'Company'
  ): Promise<DuplicateGroup | null> {
    const pendingGroups = await this.duplicateGroupRepo.find({
      status: 'pending',
      entity_type,
    });
    const byId = (a: string, b: string): number => a.localeCompare(b);
    const targetKey = [...entity_ids].sort(byId).join('|');
    for (const group of pendingGroups) {
      const members = await this.duplicateGroupRepo.getMembers(group.id);
      const memberKey = members
        .map((m) => m.entity_id)
        .sort(byId)
        .join('|');
      if (memberKey === targetKey) return group;
    }
    return null;
  }

  async getGroupDetails(
    group_id: string
  ): Promise<ServiceResult<DuplicateGroupWithEntities | null>> {
    try {
      const group = await this.duplicateGroupRepo.findById(group_id);
      if (!group) return { success: true, data: null };
      const members = await this.duplicateGroupRepo.getMembers(group_id);
      const hydratedMembers = await this.hydrateMembers(
        group.entity_type,
        members
      );
      const groupWithEntities: DuplicateGroupWithEntities = {
        ...group,
        members: hydratedMembers,
      };
      return { success: true, data: groupWithEntities };
    } catch (error) {
      logger.error('Failed to get group details:', error as Error);
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to get group details',
        data: undefined,
      };
    }
  }
  async markAsReviewed(
    group_id: string,
    decision: 'merge' | 'skip' | 'not_duplicate',
    reviewed_by: string,
    review_notes?: string
  ): Promise<ServiceResult<DuplicateGroup>> {
    try {
      const updated = await this.duplicateGroupRepo.update(group_id, {
        status: 'reviewed',
        reviewed_at: new Date().toISOString(),
        reviewed_by,
        review_decision: decision,
        review_notes: review_notes || null,
      });
      return { success: true, data: updated };
    } catch (error) {
      logger.error('Failed to mark group as reviewed:', error as Error);
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to mark group as reviewed',
        data: undefined,
      };
    }
  }
  async dismissGroup(
    group_id: string,
    dismissed_by: string,
    reason?: string
  ): Promise<ServiceResult<DuplicateGroup>> {
    try {
      const updated = await this.duplicateGroupRepo.update(group_id, {
        status: 'dismissed',
        reviewed_at: new Date().toISOString(),
        reviewed_by: dismissed_by,
        review_decision: 'not_duplicate',
        review_notes: reason || null,
      });
      return { success: true, data: updated };
    } catch (error) {
      logger.error('Failed to dismiss group:', error as Error);
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to dismiss group',
        data: undefined,
      };
    }
  }
  async deleteGroup(group_id: string): Promise<ServiceResult<void>> {
    try {
      await this.duplicateGroupRepo.delete(group_id);
      return { success: true, data: undefined };
    } catch (error) {
      logger.error('Failed to delete group:', error as Error);
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to delete group',
        data: undefined,
      };
    }
  }

  async getStatistics(): Promise<
    ServiceResult<{
      pending: number;
      reviewed: number;
      merged: number;
      skipped: number;
      dismissed: number;
    }>
  > {
    try {
      const [pending, reviewed, merged, skipped, dismissed] = await Promise.all(
        [
          this.duplicateGroupRepo.countByStatus('pending'),
          this.duplicateGroupRepo.countByStatus('reviewed'),
          this.duplicateGroupRepo.countByStatus('merged'),
          this.duplicateGroupRepo.countByStatus('skipped'),
          this.duplicateGroupRepo.countByStatus('dismissed'),
        ]
      );
      return {
        success: true,
        data: { pending, reviewed, merged, skipped, dismissed },
      };
    } catch (error) {
      logger.error('Failed to get statistics:', error as Error);
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to get statistics',
        data: undefined,
      };
    }
  }
}
