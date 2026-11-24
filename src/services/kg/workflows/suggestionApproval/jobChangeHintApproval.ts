// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 55.6 job-change-hint dismiss side-effect. A `job_change` hint links no
 * entities and rotates no `works_at`; its approval applier
 * (`suggestionAppliers.ts`) changes nothing, and dismissing it persists a
 * permanent `(contact_id, sender_domain)` suppression so the mismatch never
 * re-surfaces.
 */

import type { AISuggestion } from '../../../../repositories/AISuggestionRepository';
import type { JobChangeHintApprovalPayload } from './suggestionApprovalGuards';
import type { JobChangeHintSuppressionWriterLike } from '../../../../repositories/JobChangeHintSuppressionRepository.types';

/**
 * Story 55.6 — persist a permanent `(contact_id, sender_domain)` suppression
 * from a dismissed `job_change` hint's payload. No-op when the repo is
 * unwired (tests) or the payload is malformed — a suppression is a nicety,
 * never a reason to fail the dismiss.
 */
export function suppressJobChangeHint(
  suggestion: AISuggestion,
  userId: string,
  suggestionId: string,
  jobChangeHintSuppressionRepo: JobChangeHintSuppressionWriterLike | undefined
): void {
  if (!jobChangeHintSuppressionRepo) return;
  const payload = suggestion.payload as JobChangeHintApprovalPayload;
  const contactId =
    typeof payload.contact_id === 'string' ? payload.contact_id : '';
  const senderDomain =
    typeof payload.sender_domain === 'string' ? payload.sender_domain : '';
  if (!contactId || !senderDomain) return;
  jobChangeHintSuppressionRepo.addSuppression({
    contact_id: contactId,
    sender_domain: senderDomain,
    dismissed_by: userId,
    suggestion_id: suggestionId,
  });
}
