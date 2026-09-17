// SPDX-License-Identifier: EUPL-1.2
import { ContactSourceRecordRepository } from '../../../../repositories/ContactSourceRecordRepository';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';

/**
 * Re-home the loser's `contact_source_records` onto the representative
 * before soft-delete. Story 53.7's write-back tap tombstones any remaining
 * `apple` row on `deleted` and the engine then `DELETE_REMOTE`s the live
 * Apple card — merge must not look like a user deleting that contact.
 * Skips when `db.prepare` is missing (unit-test doubles).
 */
export function reassignDuplicateSourceRecords(
  db: IDatabaseAccess | undefined,
  duplicateId: string,
  primaryId: string
): void {
  if (!db || typeof db.prepare !== 'function') return;
  new ContactSourceRecordRepository(db).reassignEntityId(
    duplicateId,
    primaryId
  );
}
