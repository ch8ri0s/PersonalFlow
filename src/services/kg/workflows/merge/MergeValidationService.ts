// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge Validation Service
 * Handles validation logic for merge operations
 */

import { logger } from '../../../../utils/logger';
import { ValidationError } from '../../../../utils/errors';
import type { Entity } from '../../EntityService.types';
import type { MergeHistory } from '../../../../repositories/MergeHistoryRepository';
import { MergeHistoryRepository } from '../../../../repositories/MergeHistoryRepository';

export class MergeValidationService {
  constructor(
    private entityService: any,
    private mergeHistoryRepo: MergeHistoryRepository
  ) {}

  /**
   * Fetch and validate entities for merge operation
   */
  async fetchAndValidateEntities(
    primary_entity_id: string,
    duplicate_entity_ids: string[]
  ): Promise<{ primary: Entity; duplicates: Entity[] }> {
    const primaryResult = await this.entityService.getEntity(primary_entity_id);
    if (!primaryResult.data) {
      logger.error('Primary entity not found during merge operation', {
        primaryEntityId: primary_entity_id,
        operation: 'mergeEntities',
      });
      throw new ValidationError(
        `Primary entity ${primary_entity_id} not found`,
        {
          primaryEntityId: primary_entity_id,
          operation: 'mergeEntities',
        }
      );
    }

    const primary = primaryResult.data;
    const duplicates: Entity[] = [];

    for (const id of duplicate_entity_ids) {
      const duplicateResult = await this.entityService.getEntity(id);
      if (duplicateResult.data) {
        duplicates.push(duplicateResult.data);
      }
    }

    if (duplicates.length === 0) {
      logger.error('No duplicate entities found to merge', {
        primaryEntityId: primary_entity_id,
        duplicateEntityIds: duplicate_entity_ids,
        operation: 'mergeEntities',
      });
      throw new ValidationError('No duplicate entities found to merge', {
        primaryEntityId: primary_entity_id,
        duplicateEntityIds: duplicate_entity_ids,
        operation: 'mergeEntities',
      });
    }

    return { primary, duplicates };
  }

  /**
   * Validate merge history for undo operation
   */
  async validateMergeHistoryForUndo(
    mergeHistoryId: string
  ): Promise<MergeHistory> {
    const mergeHistory = await this.mergeHistoryRepo.findById(mergeHistoryId);
    if (!mergeHistory) {
      logger.error('Merge history not found for undo operation', {
        mergeHistoryId,
        operation: 'undoMerge',
      });
      throw new ValidationError(`Merge history ${mergeHistoryId} not found`, {
        mergeHistoryId,
        operation: 'undoMerge',
      });
    }

    if (mergeHistory.is_undone) {
      logger.error('Merge already undone', {
        mergeHistoryId,
        undoneAt: mergeHistory.undone_at,
        undoneBy: mergeHistory.undone_by,
        operation: 'undoMerge',
      });
      throw new ValidationError(
        `Merge ${mergeHistoryId} has already been undone`,
        {
          mergeHistoryId,
          undoneAt: mergeHistory.undone_at,
          undoneBy: mergeHistory.undone_by,
          operation: 'undoMerge',
        }
      );
    }

    return mergeHistory;
  }
}
