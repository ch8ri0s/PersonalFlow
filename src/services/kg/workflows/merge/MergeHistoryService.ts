// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge History Service
 * Handles merge history record creation, querying, and management
 */

import { logger } from '../../../../utils/logger';
import type { Entity } from '../../EntityService.types';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import {
  MergeHistoryRepository,
  type MergeHistory,
} from '../../../../repositories/MergeHistoryRepository';
import { ContactSnapshotRepository } from '../../../../repositories/ContactSnapshotRepository';
import { storedTimestampToMs } from '../../../../utils/storedTimestamp';
import { LATER_MERGE_BLOCKS_UNDO } from './MergeValidationService';

/** Entity service interface for fetching target entity during canUndo check */
interface EntityServiceLike {
  getEntity(id: string): Promise<ServiceResult<Entity | null>>;
}

export class MergeHistoryService {
  private readonly snapshotRepo?: ContactSnapshotRepository;
  private readonly entityService?: EntityServiceLike;

  constructor(
    private readonly mergeHistoryRepo: MergeHistoryRepository,
    snapshotRepo?: ContactSnapshotRepository,
    entityService?: EntityServiceLike
  ) {
    this.snapshotRepo = snapshotRepo;
    this.entityService = entityService;
  }

  /**
   * Create merge history record
   */
  async createMergeHistoryRecord(options: {
    mergeHistoryId: string;
    primary: Entity;
    primary_entity_id: string;
    duplicate_entity_ids: string[];
    custom_properties?: Record<string, any>;
    merge_relations: boolean;
    merge_strategy: 'properties' | 'confidence' | 'manual';
    user_id?: string;
  }): Promise<{ merge_history_id?: string; warning?: string }> {
    const {
      mergeHistoryId,
      primary,
      primary_entity_id,
      duplicate_entity_ids,
      custom_properties,
      merge_relations,
      merge_strategy,
      user_id,
    } = options;
    try {
      const fieldSelections: Record<string, string> = {};
      if (custom_properties) {
        for (const key of Object.keys(custom_properties)) {
          fieldSelections[key] = primary_entity_id;
        }
      }

      const mergeHistory = await this.mergeHistoryRepo.create({
        id: mergeHistoryId,
        source_entity_ids: duplicate_entity_ids,
        source_entity_type: primary.type as 'Contact' | 'Company',
        target_entity_id: primary_entity_id,
        field_selections: fieldSelections,
        relationship_handling: merge_relations
          ? { default: 'transfer' }
          : { default: 'skip' },
        merged_by: user_id || 'system',
        merge_strategy:
          merge_strategy === 'manual'
            ? 'manual'
            : merge_strategy === 'confidence'
              ? 'auto'
              : 'auto',
      });

      return { merge_history_id: mergeHistory.id };
    } catch (error) {
      logger.error('Failed to create merge history record', {
        mergeHistoryId,
        primaryEntityId: primary_entity_id,
        duplicateEntityIds: duplicate_entity_ids,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return {
        warning: `Failed to create merge history: ${error instanceof Error ? error.message : 'Unknown error'}`,
      };
    }
  }

  /**
   * Check if a merge can be undone
   */
  async canUndoMerge(mergeHistoryId: string): Promise<{
    can_undo: boolean;
    reason?: string;
    expires_at?: string;
    has_modifications?: boolean;
    modified_fields?: string[];
  }> {
    const mergeHistory = await this.mergeHistoryRepo.findById(mergeHistoryId);
    if (!mergeHistory) {
      return { can_undo: false, reason: 'Merge history not found' };
    }

    if (mergeHistory.is_undone) {
      return { can_undo: false, reason: 'Merge has already been undone' };
    }

    // DW-1315: same rule as the undo itself (MergeValidationService).
    const later = await this.mergeHistoryRepo.findLaterActiveMergesInvolving(
      mergeHistoryId,
      [mergeHistory.target_entity_id, ...mergeHistory.source_entity_ids]
    );
    if (later.length > 0) {
      return { can_undo: false, reason: LATER_MERGE_BLOCKS_UNDO };
    }

    if (!this.snapshotRepo) {
      return { can_undo: true };
    }

    // Check if snapshots exist and are not expired
    const snapshots =
      await this.snapshotRepo.findByMergeHistory(mergeHistoryId);
    if (snapshots.length === 0) {
      return {
        can_undo: false,
        reason: 'Snapshots have expired or are unavailable',
      };
    }

    // Find the earliest expiration
    const expirations = snapshots
      .map((s) => s.expires_at)
      .filter((e): e is string => e !== null);
    const earliestExpiry =
      expirations.length > 0 ? expirations.sort()[0] : undefined;

    // Check if the merged entity was modified after the merge (AC #4)
    const { has_modifications, modified_fields } =
      await this.detectPostMergeModifications(mergeHistory, snapshots);

    return {
      can_undo: true,
      expires_at: earliestExpiry,
      has_modifications,
      modified_fields,
    };
  }

  /**
   * Detect if the merged entity was modified after the merge
   */
  private async detectPostMergeModifications(
    mergeHistory: MergeHistory,
    snapshots: Array<{ snapshot_data: unknown; expires_at: string | null }>
  ): Promise<{ has_modifications: boolean; modified_fields?: string[] }> {
    if (!this.entityService || !this.snapshotRepo) {
      return { has_modifications: false };
    }

    try {
      const entityResult = await this.entityService.getEntity(
        mergeHistory.target_entity_id
      );
      if (!entityResult.data) {
        return { has_modifications: false };
      }

      // DW-1314: `merged_at` is SQLite UTC text with no zone; `new Date()`
      // read it as local time, so west of UTC no edit ever looked later
      // than the merge.
      const mergedAt = storedTimestampToMs(mergeHistory.merged_at);
      // Fallback to merge time if the entity has no updated_at (synthetic
      // entities or test fixtures); means we treat "no timestamp" as
      // "not modified after merge", which is the safe default here.
      const updatedAt =
        storedTimestampToMs(entityResult.data.updated_at) ?? mergedAt;
      if (
        mergedAt === null ||
        updatedAt === null ||
        updatedAt <= mergedAt ||
        snapshots.length === 0
      ) {
        return { has_modifications: false };
      }

      // Entity was updated after merge — try to identify which fields changed
      try {
        return this.compareFieldsToSnapshot(entityResult.data, snapshots[0]);
      } catch {
        // Field comparison failed (e.g. missing snapshot_data), but we know entity was modified
        return { has_modifications: true };
      }
    } catch (err) {
      logger.warn('Failed to check post-merge modifications', {
        mergeHistoryId: mergeHistory.id,
        error: err instanceof Error ? err.message : 'Unknown error',
      });
      return { has_modifications: false };
    }
  }

  /**
   * Compare current entity fields against a snapshot to find modifications
   */
  private compareFieldsToSnapshot(
    currentEntity: Entity,
    snapshot: { snapshot_data: unknown }
  ): { has_modifications: boolean; modified_fields?: string[] } {
    const snapshotData = snapshot.snapshot_data as Record<string, unknown>;
    const fieldsToCheck = [
      'first_name',
      'last_name',
      'job_title',
      'bio',
      'linkedin_url',
    ];
    const props = (currentEntity.properties as Record<string, unknown>) ?? {};

    const changed = fieldsToCheck.filter(
      (field) => props[field] !== snapshotData[field]
    );

    if (changed.length === 0) {
      return { has_modifications: false };
    }
    return { has_modifications: true, modified_fields: changed };
  }

  /**
   * Get merge history with optional filtering and pagination
   */
  async getMergeHistory(options?: {
    entityId?: string;
    limit?: number;
    offset?: number;
  }): Promise<{
    history: MergeHistory[];
    total_count: number;
    has_more: boolean;
  }> {
    const limit = options?.limit ?? 50;
    const offset = options?.offset ?? 0;

    let allHistory: MergeHistory[];
    if (options?.entityId) {
      // Query target and source matches separately at the DB level
      const [asTarget, asSource] = await Promise.all([
        this.mergeHistoryRepo.findByTargetEntity(options.entityId),
        this.mergeHistoryRepo.findBySourceEntity(options.entityId),
      ]);
      // Combine and deduplicate
      const ids = new Set(asTarget.map((h) => h.id));
      allHistory = [...asTarget];
      for (const match of asSource) {
        if (!ids.has(match.id)) {
          allHistory.push(match);
          ids.add(match.id);
        }
      }
      // Sort by date descending
      allHistory.sort(
        (a, b) =>
          new Date(b.merged_at).getTime() - new Date(a.merged_at).getTime()
      );
    } else {
      allHistory = await this.mergeHistoryRepo.find();
    }

    const total_count = allHistory.length;
    const paginated = allHistory.slice(offset, offset + limit);
    const enriched = this.mergeHistoryRepo.enrichWithEntityNames(paginated);

    return {
      history: enriched,
      total_count,
      has_more: offset + limit < total_count,
    };
  }

  /**
   * Get recent merge operations (not undone)
   */
  async getRecentMerges(limit: number = 10): Promise<MergeHistory[]> {
    const results = await this.mergeHistoryRepo.findRecent(limit);
    return this.mergeHistoryRepo.enrichWithEntityNames(results);
  }
}
