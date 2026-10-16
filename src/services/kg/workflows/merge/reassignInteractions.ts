// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge-time re-homing of `contact_interactions` (DW-55 / DW-59).
 *
 * Merge soft-deletes the loser, and `ON DELETE CASCADE` never fires on a soft
 * delete, so without this the loser's Gmail/calendar history stays on a dead
 * id: the survivor's `entities.last_interaction_at`, gap analysis and the gap
 * rollup all miss it. Decision 2026-10-16: move the interactions to the
 * survivor; undo moves them back.
 *
 * Unlike source records (which stamp `provenance.reassigned_from` on the row
 * itself), interaction rows carry no provenance column, so the moved ids are
 * recorded on the loser's pre-merge snapshot (`moved_interaction_ids`) and
 * undo restores exactly that set.
 *
 * Both helpers skip when `db.prepare` is missing (unit-test doubles), like
 * `reassignSourceRecords.ts`. Errors are not caught: they abort the enclosing
 * merge/undo transaction.
 */
import { logger } from '../../../../utils/logger';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import type { ContactSnapshot } from '../../../../repositories/ContactSnapshotRepository';
import { ContactInteractionRepository } from '../../../../repositories/ContactInteractionRepository';

/** Interaction row ids moved onto the survivor, keyed by loser entity id. */
export type MovedInteractionIds = Map<string, string[]>;

function canPrepare(db: IDatabaseAccess | undefined): db is IDatabaseAccess {
  return !!db && typeof db.prepare === 'function';
}

/**
 * Move every duplicate's interactions onto `primaryId` (rows the survivor
 * already holds under the same `(source, source_ref)` stay on the loser),
 * then recompute the survivor's `last_interaction_*` from its rows.
 *
 * Runs before the merge snapshots are written so each loser snapshot can
 * record exactly which rows it gave up, and before the survivor's property
 * update so the merged entity the update returns already carries the
 * recomputed columns.
 *
 * @returns only losers that actually moved at least one row.
 */
export function reassignDuplicateInteractions(
  db: IDatabaseAccess | undefined,
  duplicateIds: readonly string[],
  primaryId: string
): MovedInteractionIds {
  const moved: MovedInteractionIds = new Map();
  if (!canPrepare(db)) return moved;

  const repo = new ContactInteractionRepository(db);
  for (const duplicateId of duplicateIds) {
    const ids = repo.reassignContact(duplicateId, primaryId);
    if (ids.length > 0) moved.set(duplicateId, ids);
  }
  if (moved.size > 0) {
    repo.recomputeLastInteraction(primaryId);
  }
  return moved;
}

/**
 * Undo counterpart of {@link reassignDuplicateInteractions}: for each restored
 * loser, move the interaction ids its snapshot recorded back from the
 * survivor, then recompute `last_interaction_*` for the survivor and every
 * loser that had recorded ids. Must run after the losers are restored
 * (`is_current = 1`), or their recompute is skipped.
 *
 * Snapshots written before this existed have no `moved_interaction_ids`;
 * they are a no-op here (the interactions stay on the survivor).
 *
 * @returns the total number of rows moved back.
 */
export function restoreDuplicateInteractions(opts: {
  db: IDatabaseAccess | undefined;
  targetEntityId: string;
  sourceEntityIds: readonly string[];
  snapshots: ReadonlyArray<
    Pick<ContactSnapshot, 'entity_id' | 'moved_interaction_ids'>
  >;
}): number {
  if (!canPrepare(opts.db)) return 0;

  const repo = new ContactInteractionRepository(opts.db);
  const touched: string[] = [];
  let restored = 0;
  for (const sourceId of opts.sourceEntityIds) {
    const ids =
      opts.snapshots.find((snapshot) => snapshot.entity_id === sourceId)
        ?.moved_interaction_ids ?? [];
    if (ids.length === 0) continue;

    const count = repo.restoreReassignedContact(
      opts.targetEntityId,
      sourceId,
      ids
    );
    // Fewer than recorded means rows left the survivor after the merge (a
    // later merge re-homed them) or collided with a row the restored contact
    // gained since. Both stay where they are; log so it is not silent.
    if (count < ids.length) {
      logger.debug('Merge undo moved back fewer interactions than recorded', {
        targetEntityId: opts.targetEntityId,
        sourceEntityId: sourceId,
        recorded: ids.length,
        restored: count,
        operation: 'undoMerge',
      });
    }
    restored += count;
    touched.push(sourceId);
  }

  if (touched.length > 0) {
    repo.recomputeLastInteraction(opts.targetEntityId);
    for (const sourceId of touched) repo.recomputeLastInteraction(sourceId);
  }
  return restored;
}
