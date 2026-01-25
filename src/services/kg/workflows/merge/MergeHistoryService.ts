/**
 * Merge History Service
 * Handles merge history record creation and management
 */

import { logger } from '../../../../utils/logger';
import type { Entity } from '../../EntityService.types';
import { MergeHistoryRepository } from '../../../../repositories/MergeHistoryRepository';

export class MergeHistoryService {
  constructor(private mergeHistoryRepo: MergeHistoryRepository) {}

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
}
