// SPDX-License-Identifier: EUPL-1.2
/**
 * N-way merge-with-field-selections transaction body, extracted from
 * EntityMergeService to keep that file under the max-lines limit.
 */

import { randomUUID } from 'node:crypto';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import { logger } from '../../../../utils/logger';
import { DatabaseError } from '../../../../utils/errors';
import type { FieldProvenanceRepository } from '../../../../repositories/FieldProvenanceRepository';
import type {
  MergeWithFieldSelectionsRequest,
  MergeWithFieldSelectionsResponse,
} from '../../../../types/merge';
import type { Entity } from '../../EntityService.types';
import type { EntityServiceLike } from '../EntityMergeService.types';
import type { MergeValidationService } from './MergeValidationService';
import type { MergeSnapshotService } from './MergeSnapshotService';
import type { MergeHistoryService } from './MergeHistoryService';
import type { MergeOperationsService } from './MergeOperationsService';
import {
  buildFieldUpdateData,
  overlayFieldSelections,
} from './mergeFieldSelectionProperties';
import { persistMergedSurvivorship } from './mergeSurvivorshipTap';

export interface MergeWithFieldSelectionsDeps {
  db: IDatabaseAccess;
  entityService: EntityServiceLike;
  fieldProvenanceRepo: FieldProvenanceRepository;
  validationService: MergeValidationService;
  snapshotService: MergeSnapshotService;
  historyService: MergeHistoryService;
  operationsService: MergeOperationsService;
  deleteDuplicateEntities: (
    duplicates: Entity[],
    primaryId: string
  ) => Promise<{ deleted: string[]; warnings: string[] }>;
}

/** Execute the N-way merge-with-field-selections transaction body */
export async function performFieldSelectionsMerge(
  deps: MergeWithFieldSelectionsDeps,
  request: MergeWithFieldSelectionsRequest
): Promise<MergeWithFieldSelectionsResponse> {
  const {
    db,
    fieldProvenanceRepo,
    validationService,
    snapshotService,
    historyService,
    operationsService,
    deleteDuplicateEntities,
  } = deps;
  const { representative_entity_id, duplicate_entity_ids, field_selections } =
    request;

  const { primary: representative, duplicates } =
    await validationService.fetchAndValidateEntities(
      representative_entity_id,
      duplicate_entity_ids
    );

  const mergeHistoryId = randomUUID();

  // History stores explicit picks; the entity also gets filled
  // duplicate-only scalars the N-way UI cannot select.
  const fieldUpdateData = buildFieldUpdateData(field_selections);
  const updateData = overlayFieldSelections(
    operationsService.mergeProperties(representative, duplicates, 'properties'),
    fieldUpdateData
  );

  // Create merge history record FIRST so the FK target
  // (merge_history.id) exists before snapshot rows reference it.
  // SQLite enforces FK on INSERT, so creating snapshots first
  // would silently fail and break undo.
  await historyService.createMergeHistoryRecord({
    mergeHistoryId,
    primary: representative,
    primary_entity_id: representative_entity_id,
    duplicate_entity_ids,
    custom_properties: fieldUpdateData,
    merge_relations: true,
    merge_strategy: 'manual',
  });

  await snapshotService.createMergeSnapshots(
    representative,
    duplicates,
    mergeHistoryId
  );

  const updateResult = await deps.entityService.updateEntity({
    id: representative_entity_id,
    data: updateData,
  });
  if (!updateResult.data) {
    throw new DatabaseError('Failed to update representative entity', {
      representative_entity_id,
    });
  }

  persistMergedSurvivorship({
    db,
    fieldProvenanceRepo,
    entityId: representative_entity_id,
    originalProperties: representative.properties ?? {},
    mergedProperties: updateResult.data.properties ?? updateData,
    entities: [representative, ...duplicates],
  });

  const relationResult = await operationsService.mergeRelationsSelectively(
    representative_entity_id,
    duplicate_entity_ids,
    field_selections.selected_email_ids,
    field_selections.selected_phone_ids,
    field_selections.selected_meeting_ids ?? []
  );
  const deletedRelationCount = relationResult.data?.deleted_count || 0;
  const { deleted } = await deleteDuplicateEntities(
    duplicates,
    representative_entity_id
  );

  logger.info('Merge with field selections completed', {
    representative_entity_id,
    deletedEntityCount: deleted.length,
    mergeHistoryId,
  });
  return {
    success: true,
    merged_entity_id: representative_entity_id,
    merge_history_id: mergeHistoryId,
    deleted_entity_count: deleted.length,
    deleted_relation_count: deletedRelationCount,
  };
}
