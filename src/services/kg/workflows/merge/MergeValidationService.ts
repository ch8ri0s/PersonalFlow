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
    private readonly entityService: any,
    private readonly mergeHistoryRepo: MergeHistoryRepository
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

    // Merging an entity into itself would soft-delete the survivor.
    if (duplicate_entity_ids.includes(primary_entity_id)) {
      throw new ValidationError('Cannot merge an entity into itself', {
        primaryEntityId: primary_entity_id,
        duplicateEntityIds: duplicate_entity_ids,
        operation: 'mergeEntities',
      });
    }

    for (const id of duplicate_entity_ids) {
      const duplicateResult = await this.entityService.getEntity(id);
      if (duplicateResult.data) {
        // A Contact must never be folded into a Company (or vice versa).
        if (duplicateResult.data.type !== primary.type) {
          throw new ValidationError(
            `Cannot merge ${duplicateResult.data.type} ${id} into ${primary.type} ${primary_entity_id}`,
            {
              primaryEntityId: primary_entity_id,
              duplicateEntityId: id,
              operation: 'mergeEntities',
            }
          );
        }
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

    // DW-1315: undo reverts the survivor to its snapshot of THIS merge, so
    // a later merge still in place would lose what it brought (or get the
    // restored loser's values back). Undo the later merge first.
    const later = await this.mergeHistoryRepo.findLaterActiveMergesInvolving(
      mergeHistoryId,
      [mergeHistory.target_entity_id, ...mergeHistory.source_entity_ids]
    );
    if (later.length > 0) {
      throw new ValidationError(LATER_MERGE_BLOCKS_UNDO, {
        mergeHistoryId,
        laterMergeHistoryIds: later.map((m) => m.id),
        operation: 'undoMerge',
      });
    }

    return mergeHistory;
  }
}

/** DW-1315: why an older merge cannot be undone while a later one stands. */
export const LATER_MERGE_BLOCKS_UNDO =
  'A later merge involves these contacts; undo that merge first';
