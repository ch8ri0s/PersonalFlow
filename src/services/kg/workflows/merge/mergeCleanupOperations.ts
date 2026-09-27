// SPDX-License-Identifier: EUPL-1.2
/**
 * Post-merge cleanup: transferring relations from duplicates to the primary
 * entity and soft-deleting the duplicates once a merge has completed.
 */

import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import type { Entity } from '../../EntityService.types';
import { DatabaseError } from '../../../../utils/errors';
import { reassignDuplicateSourceRecords } from './reassignSourceRecords';
import type { EntityServiceLike } from '../EntityMergeService.types';
import type { MergeOperationsService } from './MergeOperationsService';

/** Transfer relations from duplicates to primary entity */
export async function transferRelationsToPrimary(
  operationsService: MergeOperationsService,
  duplicates: Entity[],
  primaryEntityId: string,
  userId?: string
): Promise<number> {
  let transferredRelations = 0;

  for (const duplicate of duplicates) {
    transferredRelations += await operationsService.transferEntityRelations(
      duplicate.id,
      primaryEntityId,
      userId
    );
  }

  return transferredRelations;
}

/** Delete duplicate entities after merge */
export async function deleteDuplicateEntities(
  db: IDatabaseAccess,
  entityService: EntityServiceLike,
  duplicates: Entity[],
  primaryId: string
): Promise<{ deleted: string[]; warnings: string[] }> {
  const deleted: string[] = [];
  const warnings: string[] = [];

  for (const duplicate of duplicates) {
    reassignDuplicateSourceRecords(db, duplicate.id, primaryId);
    const deleteResult = await entityService.deleteEntity(duplicate.id);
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
