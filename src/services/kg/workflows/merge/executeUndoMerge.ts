// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge undo transaction body.
 *
 * Kept out of EntityMergeService so that file stays under the max-lines
 * gate. Restores soft-deleted losers, reverts the survivor's properties,
 * then rolls back survivorship side-effects (pins + reassigned source
 * records) that the property snapshot does not cover.
 */
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import type { Entity } from '../../EntityService.types';
import type { MergeHistoryRepository } from '../../../../repositories/MergeHistoryRepository';
import type { MergeValidationService } from './MergeValidationService';
import type { MergeSnapshotService } from './MergeSnapshotService';
import { revertMergedSurvivorshipFromSnapshots } from './mergeSurvivorshipTap';

export async function executeUndoMerge(opts: {
  db: IDatabaseAccess;
  validationService: MergeValidationService;
  snapshotService: MergeSnapshotService;
  mergeHistoryRepo: MergeHistoryRepository;
  mergeHistoryId: string;
  userId: string;
  reason?: string;
}): Promise<{ restored_entities: Entity[]; deleted_entity_id: string }> {
  const mergeHistory = await opts.validationService.validateMergeHistoryForUndo(
    opts.mergeHistoryId
  );
  const snapshots = await opts.snapshotService.loadUndoSnapshots(
    opts.mergeHistoryId
  );

  // Restore the source entities (soft-deleted by the merge) onto their
  // original IDs so cascade-restored relations come back with them.
  const restoredEntities =
    await opts.snapshotService.restoreEntitiesFromSnapshots(
      mergeHistory.source_entity_ids,
      snapshots,
      opts.userId,
      opts.mergeHistoryId
    );

  // Revert the target's properties to its pre-merge snapshot. The target
  // itself stays current — undo must not clone it under a new UUID.
  await opts.snapshotService.revertTargetPropertiesFromSnapshot(
    mergeHistory.target_entity_id,
    snapshots,
    opts.userId
  );

  // Pins + reassigned source records are not in the property snapshot.
  // Without this, applySurvivorship still shows the merge (pin always
  // wins) and Apple sync keeps both cards linked to the survivor.
  revertMergedSurvivorshipFromSnapshots({
    db: opts.db,
    targetEntityId: mergeHistory.target_entity_id,
    sourceEntityIds: Array.isArray(mergeHistory.source_entity_ids)
      ? mergeHistory.source_entity_ids
      : [],
    snapshots,
  });

  await opts.mergeHistoryRepo.markAsUndone(
    opts.mergeHistoryId,
    opts.userId,
    opts.reason
  );

  return {
    restored_entities: restoredEntities,
    // deleted_entity_id retains the API field name for callers that key
    // off it. Semantically it's the merge target whose properties were
    // reverted, not a deleted entity.
    deleted_entity_id: mergeHistory.target_entity_id,
  };
}
