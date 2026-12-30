// SPDX-License-Identifier: EUPL-1.2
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
 * This orchestrator delegates self-contained concerns to siblings under
 * ./duplicateReview/ to keep the public surface small and readable:
 * - DetectionPipeline   — fetch/hydrate/run-pipeline/assemble detection result
 * - DuplicateGroupBuilder — cluster -> group/member persistence + scoring math
 * - MemberHydrator      — side-by-side entity hydration for review payloads
 *
 * See: /specs/002-dedup-merge-optimization/plan.md (Service Architecture)
 *
 * @module DuplicateReviewService
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import { DeduplicationService } from './deduplication/DeduplicationService';
import { DEFAULT_DEDUP_CONFIG } from './deduplication/config/DeduplicationConfig';
import { EntityServiceFacade } from '../EntityServiceFacade';
import { ContactHydrationService } from '../contacts/ContactHydrationService';
import { DuplicateGroupRepository } from '../../../repositories/DuplicateGroupRepository';
import type {
  DuplicateGroup,
  DuplicateGroupFilter,
} from '../../../repositories/DuplicateGroupRepository';
import { AggregationRuleRepository } from '../../../repositories/AggregationRuleRepository';
import { logger } from '../../../utils/logger';
import { DetectionPipeline } from './duplicateReview/DetectionPipeline';
import { DuplicateGroupBuilder } from './duplicateReview/DuplicateGroupBuilder';
import { MemberHydrator } from './duplicateReview/MemberHydrator';
import {
  toEntityDuplicateMatches,
  type EntityDuplicateMatches,
} from './duplicateReview/entityDuplicateMatches';
import type {
  DetectDuplicatesOptions,
  DetectDuplicatesResult,
  BatchSession,
  DuplicateGroupWithEntities,
} from './duplicateReview/DuplicateReviewService.types';

// Re-export public types so existing importers keep their import paths.
export type {
  DetectDuplicatesOptions,
  DetectDuplicatesResult,
  BatchSession,
  DuplicateGroupWithEntities,
} from './duplicateReview/DuplicateReviewService.types';

/**
 * Duplicate Review Service
 *
 * Orchestrates duplicate detection and batch review workflow
 */
export class DuplicateReviewService extends BaseService {
  private readonly duplicateGroupRepo: DuplicateGroupRepository;
  private readonly entityService: EntityServiceFacade;
  private readonly groupBuilder: DuplicateGroupBuilder;
  private readonly memberHydrator: MemberHydrator;
  private readonly detectionPipeline: DetectionPipeline;
  private readonly aggregationRuleRepo?: AggregationRuleRepository;

  constructor(
    duplicateGroupRepo: DuplicateGroupRepository,
    deduplicationService: DeduplicationService,
    entityService: EntityServiceFacade,
    contactHydrationService: ContactHydrationService,
    aggregationRuleRepo?: AggregationRuleRepository
  ) {
    super('DuplicateReviewService');
    this.duplicateGroupRepo = duplicateGroupRepo;
    this.entityService = entityService;
    this.groupBuilder = new DuplicateGroupBuilder(duplicateGroupRepo);
    this.memberHydrator = new MemberHydrator(
      entityService,
      contactHydrationService
    );
    this.detectionPipeline = new DetectionPipeline(
      deduplicationService,
      entityService,
      contactHydrationService,
      this.groupBuilder,
      aggregationRuleRepo
    );
    this.aggregationRuleRepo = aggregationRuleRepo;
  }

  /**
   * Initialize service - required by BaseService
   */
  protected async initializeService(): Promise<void> {
    // No specific initialization needed for DuplicateReviewService
    // Dependencies are injected via constructor
  }

  async detectDuplicates(
    options: DetectDuplicatesOptions
  ): Promise<ServiceResult<DetectDuplicatesResult>> {
    try {
      const {
        entity_type,
        // Default comes from the single canonical config (reviewThreshold),
        // not a divergent literal — so all detection paths read one source of
        // truth. (Story 52.4 review; was a divergent 0.85.)
        threshold = DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold,
        detection_method = 'vector',
        create_groups = true,
        batch_id,
        signal,
      } = options;
      return await this.detectionPipeline.executeDetectionWorkflow({
        entity_type,
        threshold,
        detection_method,
        create_groups,
        batch_id,
        signal,
      });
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

  /**
   * DW-1318: the contacts detection pairs with `entity_id` — the other
   * members of its cluster — without creating or replacing review groups.
   */
  async findDuplicatesForEntity(options: {
    entity_id: string;
    entity_type: 'Contact' | 'Company';
    threshold?: number;
    max_results?: number;
  }): Promise<ServiceResult<EntityDuplicateMatches>> {
    const threshold =
      options.threshold ?? DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold;
    const detected = await this.detectionPipeline.detectClusters({
      entity_type: options.entity_type,
      threshold,
    });
    if (!detected.success || !detected.data) {
      return {
        success: false,
        error: detected.error || 'Failed to detect duplicates',
        code: detected.code,
        data: undefined,
      };
    }
    const matches = await toEntityDuplicateMatches({
      entityId: options.entity_id,
      clusters: detected.data.clusters,
      loadEntity: async (id) =>
        (await this.entityService.getEntity(id)).data ?? null,
      fallbackConfidence: threshold,
      maxResults: options.max_results ?? 10,
    });
    return { success: true, data: matches };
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
            const hydratedMembers = await this.memberHydrator.hydrateMembers(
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

      const existing = await this.groupBuilder.findPendingGroupWithMembers(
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
        id: this.groupBuilder.generateGroupId(),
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

  async getGroupDetails(
    group_id: string
  ): Promise<ServiceResult<DuplicateGroupWithEntities | null>> {
    try {
      const group = await this.duplicateGroupRepo.findById(group_id);
      if (!group) return { success: true, data: null };
      const members = await this.duplicateGroupRepo.getMembers(group_id);
      const hydratedMembers = await this.memberHydrator.hydrateMembers(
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

      // A 'not_duplicate' decision is a definitive "these are separate people",
      // so record keep_separate — otherwise the historical sweep (which only
      // skips *pending* groups) re-queues the pair on its next run. 'skip' is a
      // deliberate defer, so it is left to reappear. (Story 52.7 review)
      if (decision === 'not_duplicate') {
        await this.recordKeepSeparateForGroup(group_id, reviewed_by);
      }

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

      // Story 52.2 Phase B: additive side-effect tap into the
      // aggregation-rules store. Fully self-contained (never throws) — a
      // rule-write failure must never break dismiss (dual-path bridge).
      await this.recordKeepSeparateForGroup(group_id, dismissed_by);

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

  /**
   * Best-effort tap: record `keep_separate` aggregation rules for every
   * unordered pair of the dismissed group's member entities. Swallows all
   * errors — a rule-write failure must never surface to the caller of
   * `dismissGroup`. No-op when the repo wasn't injected (legacy 4-arg
   * construction).
   */
  private async recordKeepSeparateForGroup(
    group_id: string,
    dismissed_by: string
  ): Promise<void> {
    if (!this.aggregationRuleRepo) return;
    try {
      const members = await this.duplicateGroupRepo.getMembers(group_id);
      this.writeKeepSeparatePairs(
        members.map((member) => member.entity_id),
        dismissed_by
      );
    } catch (error) {
      logger.warn('DuplicateReviewService: keep_separate rule write failed', {
        group_id,
        error: (error as Error).message,
      });
    }
  }

  /** Write a `keep_separate` rule for every unordered pair in `entityIds`. */
  private writeKeepSeparatePairs(
    entityIds: string[],
    dismissed_by: string
  ): void {
    const repo = this.aggregationRuleRepo;
    if (!repo) return;
    for (let i = 0; i < entityIds.length; i++) {
      for (let j = i + 1; j < entityIds.length; j++) {
        repo.upsert({
          recordA: entityIds[i],
          recordB: entityIds[j],
          rule: 'keep_separate',
          source: 'dismiss',
          createdBy: dismissed_by,
        });
      }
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
