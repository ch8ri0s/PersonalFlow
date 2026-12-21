// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-335 — redact a deleted Contact from the suggestion tables.
 *
 * `ai_suggestion_audit` and `ai_suggestions` keep copies of a contact's data
 * (`original_payload`, `before_json`, the suggestion `payload`) after the user
 * deletes the contact. `AISuggestionRepository.redactContact` clears them in
 * one transaction and keeps the audit trail; see it for what is matched.
 *
 * Two triggers, both best-effort (a failure is logged, never thrown):
 * - this `'deleted'` subscriber on the entity facade. The facade emits after
 *   the soft-delete committed, so the delete has already succeeded;
 * - the startup sweep (`contactSuggestionRedactionSweep.ts`), which catches
 *   contacts deleted before this shipped, while no subscriber ran, or whose
 *   redaction failed.
 *
 * A merge also retires its duplicates through `deleteEntity`, but with
 * `cause: 'merge'` (`metadata.cause` on the event): those are skipped, since
 * the duplicate's data lives on in the survivor and an undo-merge restores it.
 * A contact restored after a real delete does not get the data back (accepted).
 */
import { logger } from '../../../../utils/logger';
import type {
  EntityEventHandler,
  EntityEventPayload,
  EntityService,
} from '../../EntityService.types';

/** The one repository capability the subscriber and the sweep need. */
export interface ContactSuggestionRedactor {
  redactContact(contactId: string): unknown;
}

/** Redact one contact; returns false (and logs) when the redaction threw. */
export function redactContactSafely(
  redactor: ContactSuggestionRedactor,
  contactId: string
): boolean {
  try {
    redactor.redactContact(contactId);
    return true;
  } catch (error) {
    logger.warn('Suggestion redaction failed for a deleted contact', {
      entityId: contactId,
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

/**
 * Subscribe the redaction to Contact deletes on `entityService`. Returns the
 * handler so a caller with a teardown can remove it with `offEntityEvent`.
 */
export function registerAuditRedactionOnContactDelete(
  entityService: Pick<EntityService, 'onEntityEvent'>,
  redactor: ContactSuggestionRedactor
): EntityEventHandler {
  const handler: EntityEventHandler = (payload: EntityEventPayload) => {
    const entity = payload.oldEntity ?? payload.entity;
    if (entity?.type !== 'Contact') return;
    if (payload.metadata?.cause === 'merge') return;
    redactContactSafely(redactor, entity.id);
  };
  entityService.onEntityEvent('deleted', handler);
  return handler;
}
