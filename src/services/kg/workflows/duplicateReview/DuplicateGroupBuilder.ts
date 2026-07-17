// SPDX-License-Identifier: EUPL-1.2
/**
 * Builds and persists duplicate groups from detection clusters.
 *
 * Extracted verbatim from DuplicateReviewService: cluster -> group/member
 * persistence, confidence/priority math, field-score validation, the
 * detection-result aggregation and the pending-group de-dup lookup.
 *
 * @module duplicateReview/DuplicateGroupBuilder
 */
import type { EntityCluster } from '../deduplication/orchestration/ClusteringService';
import type { DuplicateGroupRepository } from '../../../../repositories/DuplicateGroupRepository';
import type { DuplicateGroup } from '../../../../repositories/DuplicateGroupRepository';
import type { DetectDuplicatesResult } from './DuplicateReviewService.types';
import { randomUUID } from 'node:crypto';
import { logger } from '../../../../utils/logger';

export class DuplicateGroupBuilder {
  private readonly duplicateGroupRepo: DuplicateGroupRepository;

  constructor(duplicateGroupRepo: DuplicateGroupRepository) {
    this.duplicateGroupRepo = duplicateGroupRepo;
  }

  calculateConfidenceScore(threshold: number, clusterSize: number): number {
    return Math.min(threshold + (clusterSize - 2) * 0.05, 1.0);
  }

  generateGroupId(): string {
    return `dup_${randomUUID()}`;
  }

  private async createDuplicateGroup(
    cluster: EntityCluster,
    entity_type: 'Contact' | 'Company',
    detection_method: 'vector' | 'fuzzy',
    threshold: number,
    batch_id: string | null | undefined
  ): Promise<DuplicateGroup> {
    // Prefer the cluster's REAL confidence (average intra-cluster pair score
    // from ClusteringService; 1.0 for hash-matched clusters). The threshold
    // formula is only a fallback for callers that build clusters without
    // scores — persisting the scan threshold pinned every 2-entity group at
    // reviewThreshold (0.65), below the duplicates page's default 0.7
    // confidence filter, which hid all detected duplicates in the UI.
    const confidence_score =
      cluster.confidence ??
      this.calculateConfidenceScore(threshold, cluster.size);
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

  async addGroupMembers(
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

  async createDuplicateGroups(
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

  buildDetectionResult(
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

  /**
   * Find a pending group whose member set is exactly the given entity ids
   */
  async findPendingGroupWithMembers(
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
}
