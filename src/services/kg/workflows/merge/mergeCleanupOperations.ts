// SPDX-License-Identifier: EUPL-1.2
import type { Entity } from '../../EntityService.types';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import { DatabaseError } from '../../../../utils/errors';
import { reassignDuplicateSourceRecords } from './reassignSourceRecords';
import type { MergeOperationsService } from './MergeOperationsService';
import type { EntityServiceLike } from '../EntityMergeService.types';

/**
 * Transfer relations from duplicates to primary entity
 */
export async function transferRelationsToPrimary(
  operationsService: MergeOperationsService,
  duplicates: Entity[],
  primary_entity_id: string,
  user_id?: string
): Promise<number> {
  let transferred_relations = 0;

  for (const duplicate of duplicates) {
    const relationTransferCount =
      await operationsService.transferEntityRelations(
        duplicate.id,
        primary_entity_id,
        user_id
      );
    transferred_relations += relationTransferCount;
  }

  return transferred_relations;
}

/**
 * Delete duplicate entities after merge
 */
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
