// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge step: retire each duplicate after its data moved to the survivor.
 *
 * Moved verbatim out of EntityMergeService (was the private
 * `deleteDuplicateEntities`) so that file stays under the max-lines gate,
 * like `executeUndoMerge.ts`. Behaviour is unchanged.
 */
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import type { Entity } from '../../EntityService.types';
import type { EntityServiceLike } from '../EntityMergeService.types';
import { DatabaseError } from '../../../../utils/errors';
import { reassignDuplicateSourceRecords } from './reassignSourceRecords';
import { carrySensitivity } from './carrySensitivity';

/**
 * DW-335: soft-delete a merged duplicate with `cause: 'merge'`, which keeps the
 * delete subscribers (audit redaction) off a duplicate whose data lives on in
 * the survivor.
 */
function retireDuplicate(
  entityService: Pick<EntityServiceLike, 'deleteEntity'>,
  id: string
) {
  return entityService.deleteEntity(id, undefined, { cause: 'merge' });
}

/**
 * Carry the Sensitive flag onto `primaryId` (Story 72.1), then re-home each
 * duplicate's source records onto it and soft-delete the duplicate. Throws
 * on a failed delete so the merge transaction rolls back instead of
 * committing a live "duplicate".
 */
export async function deleteMergedDuplicates(opts: {
  db: IDatabaseAccess;
  entityService: Pick<EntityServiceLike, 'deleteEntity'>;
  duplicates: Entity[];
  primaryId: string;
}): Promise<{ deleted: string[]; warnings: string[] }> {
  const deleted: string[] = [];
  const warnings: string[] = [];

  // Story 72.1: the winner is Sensitive if any input was. Here, after the
  // snapshots, so the winner's snapshot keeps its own pre-merge flag.
  carrySensitivity({
    db: opts.db,
    duplicateIds: opts.duplicates.map((duplicate) => duplicate.id),
    primaryId: opts.primaryId,
  });

  const { entityService } = opts;
  for (const duplicate of opts.duplicates) {
    reassignDuplicateSourceRecords(opts.db, duplicate.id, opts.primaryId);
    // Sequential on purpose: this runs inside the merge's manual
    // BEGIN/ROLLBACK. With Promise.all, the first failed delete would reject
    // and roll back while sibling deletes are still pending; they would then
    // land outside the transaction and auto-commit.
    const deleteResult = await retireDuplicate(entityService, duplicate.id); // NOSONAR S9382
    // Throw so the merge rolls back instead of committing a live "duplicate"
    if (!deleteResult.success) {
      throw new DatabaseError(
        `Failed to delete duplicate ${duplicate.id} during merge`,
        { duplicateEntityId: duplicate.id, error: deleteResult.error }
      );
    }
    deleted.push(duplicate.id);
  }

  return { deleted, warnings };
}
