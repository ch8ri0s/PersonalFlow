// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge undo transaction body.
 *
 * Kept out of EntityMergeService so that file stays under the max-lines
 * gate. Restores soft-deleted losers, moves their re-homed interactions
 * back, drops custom values this merge copied onto the survivor, reverts
 * the survivor's properties and transferred relations, then rolls back
 * survivorship side-effects (pins + reassigned source records) that the
 * property snapshot does not cover, and the merge's keep_together rules.
 */
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import type { Entity } from '../../EntityService.types';
import type { MergeHistoryRepository } from '../../../../repositories/MergeHistoryRepository';
import type { MergeValidationService } from './MergeValidationService';
import type { MergeSnapshotService } from './MergeSnapshotService';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import { revertMergedSurvivorshipFromSnapshots } from './mergeSurvivorshipTap';
import {
  restoreTargetDroppedMethodRelations,
  revertTargetRelationshipsFromSnapshot,
  type RelationshipReverter,
} from './mergeRelationshipRevert';
import { restoreCarriedAttributeValues } from './carryOverAttributeValues';
import { restoreDuplicateInteractions } from './reassignInteractions';
import { restoreSensitivityFromSnapshots } from './carrySensitivity';
import { dropMergeKeepTogetherRules } from './mergeAggregationRuleTap';
import type { GraphChangePort } from '../../graphChange/GraphChangePort';
import { emitEntityChanges } from '../../graphChange/entityGraphChange';

/** Just enough of EntityService to read the survivor's live properties. */
interface EntityReader {
  getEntity(id: string): Promise<ServiceResult<Entity | null>>;
}

export async function executeUndoMerge(opts: {
  db: IDatabaseAccess;
  validationService: MergeValidationService;
  snapshotService: MergeSnapshotService;
  entityService: EntityReader;
  relationshipService: RelationshipReverter;
  mergeHistoryRepo: MergeHistoryRepository;
  mergeHistoryId: string;
  userId: string;
  reason?: string;
  /** Announces the survivor; delivered after COMMIT by the caller's scope. */
  graphChangePort?: GraphChangePort;
}): Promise<{ restored_entities: Entity[]; deleted_entity_id: string }> {
  const mergeHistory = await opts.validationService.validateMergeHistoryForUndo(
    opts.mergeHistoryId
  );
  const snapshots = await opts.snapshotService.loadUndoSnapshots(
    opts.mergeHistoryId
  );

  // Read the survivor's post-merge properties BEFORE reverting them. The pin
  // rollback needs them to tell a merge-written pin (value == merged value)
  // from a user pin that merely disagrees with the snapshot.
  const targetBeforeRevert = await opts.entityService.getEntity(
    mergeHistory.target_entity_id
  );
  const mergedProperties =
    (targetBeforeRevert.success && targetBeforeRevert.data?.properties) || {};

  // Restore the source entities (soft-deleted by the merge) onto their
  // original IDs so cascade-restored relations come back with them.
  const restoredEntities =
    await opts.snapshotService.restoreEntitiesFromSnapshots(
      mergeHistory.source_entity_ids,
      snapshots,
      opts.userId,
      opts.mergeHistoryId
    );

  // Move the interactions the merge re-homed back onto each restored loser
  // and recompute both sides' last_interaction_*. After the restore (the
  // recompute skips non-current rows) and before the target property revert,
  // whose update drops the survivor's cached row so reads see the new
  // columns. Snapshots that predate this record nothing: a no-op.
  restoreDuplicateInteractions({
    db: opts.db,
    targetEntityId: mergeHistory.target_entity_id,
    sourceEntityIds: mergeHistory.source_entity_ids,
    snapshots,
  });

  // Drop custom values this merge copied onto the survivor. The loser
  // already has its own rows (carry-over copies; it does not move).
  restoreCarriedAttributeValues({
    db: opts.db,
    primaryId: mergeHistory.target_entity_id,
    mergeHistoryId: opts.mergeHistoryId,
  });

  // Revert the target's properties to its pre-merge snapshot. The target
  // itself stays current — undo must not clone it under a new UUID.
  await opts.snapshotService.revertTargetPropertiesFromSnapshot(
    mergeHistory.target_entity_id,
    snapshots,
    opts.userId
  );

  // The revert announces the survivor through the facade, except when its
  // snapshot is missing (it then only logs) — yet its interactions were
  // still rewritten above. Announce it here too; the adapter coalesces.
  const survivorType = targetBeforeRevert.success
    ? targetBeforeRevert.data?.type
    : undefined;
  if (opts.graphChangePort && survivorType) {
    emitEntityChanges(opts.graphChangePort, 'updated', [
      { id: mergeHistory.target_entity_id, type: survivorType },
    ]);
  }

  // Transferred emails/phones/works_at live on the survivor as new
  // edges. Property revert cannot drop them; without this tap undo
  // leaves two contacts sharing the loser's methods.
  const relationRevert = {
    relationshipService: opts.relationshipService,
    targetEntityId: mergeHistory.target_entity_id,
    sourceEntityIds: mergeHistory.source_entity_ids,
    snapshots,
    userId: opts.userId,
  };
  await revertTargetRelationshipsFromSnapshot(relationRevert);
  await restoreTargetDroppedMethodRelations(relationRevert);

  // Pins + reassigned source records are not in the property snapshot.
  // Without this, applySurvivorship still shows the merge (pin always
  // wins) and Apple sync keeps both cards linked to the survivor.
  revertMergedSurvivorshipFromSnapshots({
    db: opts.db,
    targetEntityId: mergeHistory.target_entity_id,
    sourceEntityIds: mergeHistory.source_entity_ids,
    snapshots,
    currentProperties: mergedProperties,
  });

  // Story 72.1: undo never lowers privacy — every snapshotted entity whose
  // pre-merge Sensitive flag was true is re-marked and none is unmarked.
  // Snapshots older than 72.1 record no flag: left untouched.
  restoreSensitivityFromSnapshots({ db: opts.db, snapshots });

  dropMergeKeepTogetherRules(
    opts.db,
    mergeHistory.target_entity_id,
    mergeHistory.source_entity_ids
  );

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
