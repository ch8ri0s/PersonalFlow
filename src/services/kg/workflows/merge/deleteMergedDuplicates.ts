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

/**
 * Re-home each duplicate's source records onto `primaryId`, then soft-delete
 * the duplicate. Throws on a failed delete so the merge transaction rolls
 * back instead of committing a live "duplicate".
 */
export async function deleteMergedDuplicates(opts: {
  db: IDatabaseAccess;
  entityService: Pick<EntityServiceLike, 'deleteEntity'>;
  duplicates: Entity[];
  primaryId: string;
}): Promise<{ deleted: string[]; warnings: string[] }> {
  const deleted: string[] = [];
  const warnings: string[] = [];

  for (const duplicate of opts.duplicates) {
    reassignDuplicateSourceRecords(opts.db, duplicate.id, opts.primaryId);
    // Sequential on purpose: this runs inside the merge's manual
    // BEGIN/ROLLBACK. With Promise.all, the first failed delete would reject
    // and roll back while sibling deletes are still pending; they would then
    // land outside the transaction and auto-commit.
    const deleteResult = await opts.entityService.deleteEntity(duplicate.id); // NOSONAR S9382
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
