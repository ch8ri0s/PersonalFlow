// SPDX-License-Identifier: EUPL-1.2
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import { DatabaseError } from '../../../../utils/errors';
import type { Entity } from '../../EntityService.types';
import type { EntityServiceLike } from '../EntityMergeService.types';
import { reassignDuplicateSourceRecords } from './reassignSourceRecords';

/**
 * Soft delete duplicate entities after a merge, re-homing their source
 * records onto the primary first. Throws so the merge rolls back instead of
 * committing a live "duplicate" when a delete fails.
 */
export async function deleteDuplicateEntities(
  entityService: EntityServiceLike,
  db: IDatabaseAccess | undefined,
  duplicates: Entity[],
  primaryId: string
): Promise<{ deleted: string[]; warnings: string[] }> {
  const deleted: string[] = [];
  const warnings: string[] = [];

  for (const duplicate of duplicates) {
    reassignDuplicateSourceRecords(db, duplicate.id, primaryId);
    const deleteResult = await entityService.deleteEntity(duplicate.id);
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
