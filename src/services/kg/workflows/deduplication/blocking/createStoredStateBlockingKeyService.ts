// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-282: the one production wiring of `BlockingKeyService` that keys a
 * contact from its STORED state — its `has_email` / `has_phone` Email/Phone
 * entities, its properties and its live raw source records (precedence in
 * `BlockingKeyService.loadStoredFields`, DW-298). Both optional readers are
 * wired here so no call site can silently drop one (an Apple engine contact
 * keeps its emails/phones only in source records).
 *
 * @module deduplication/blocking/createStoredStateBlockingKeyService
 */
import type { IDatabaseAccess } from '../../../../../types/IDatabaseAccess';
import { BlockingKeyRepository } from '../../../../../repositories/BlockingKeyRepository';
import { ContactRelationRepository } from '../../../../../repositories/ContactRelationRepository';
import { ContactSourceRecordRepository } from '../../../../../repositories/ContactSourceRecordRepository';
import { BlockingKeyService } from './BlockingKeyService';

export function createStoredStateBlockingKeyService(
  db: IDatabaseAccess,
  sourceRecordRepo: ContactSourceRecordRepository = new ContactSourceRecordRepository(
    db
  )
): BlockingKeyService {
  return new BlockingKeyService({
    repo: new BlockingKeyRepository(db),
    contactRelationRepo: new ContactRelationRepository(db),
    sourceRecordRepo,
  });
}
