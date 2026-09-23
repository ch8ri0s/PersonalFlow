// SPDX-License-Identifier: EUPL-1.2
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import { DatabaseError } from '../../../../utils/errors';
import type { Entity } from '../../EntityService.types';
import type { EntityServiceLike } from '../EntityMergeService.types';
import { reassignDuplicateSourceRecords } from './reassignSourceRecords';

/**
 * Delete duplicate entities after merge, re-homing each loser's
 * `contact_source_records` onto the primary first (see
 * `reassignDuplicateSourceRecords`). Throws on failure so the enclosing
 * merge transaction rolls back instead of committing a live "duplicate".
 */
export async function deleteDuplicateEntities(options: {
  db: IDatabaseAccess;
  entityService: EntityServiceLike;
  duplicates: Entity[];
  primaryId: string;
}): Promise<{ deleted: string[]; warnings: string[] }> {
  const { db, entityService, duplicates, primaryId } = options;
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
