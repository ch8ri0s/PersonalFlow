// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 55.6 job-change-hint approve/dismiss side-effects, extracted from
 * `SuggestionWorkflowService` (which is at its max-lines cap) as free
 * functions — same rationale as `conflictApplierApproval.ts`. A `job_change`
 * hint links no entities and rotates no `works_at`; approving it only marks
 * the suggestion approved, and dismissing it persists a permanent
 * `(contact_id, sender_domain)` suppression so the mismatch never re-surfaces.
 */

import type {
  AISuggestion,
  AISuggestionRepository,
} from '../../../../repositories/AISuggestionRepository';
import type { ApprovalResult } from './SuggestionApproval.types';
import type { JobChangeHintApprovalPayload } from './suggestionApprovalGuards';
import type { JobChangeHintSuppressionWriterLike } from '../../../../repositories/JobChangeHintSuppressionRepository.types';

/**
 * Approve a Story 55.6 `job_change` hint: mark it approved and do NOTHING
 * else — no entity is created, no relation is written, `works_at` is never
 * touched. This is the whole point of the never-silent-edit guard: a
 * mismatch is a hint, not an edit. The renderer's accept action navigates
 * the user to the contact for LinkedIn verification (v1 AC5).
 */
export async function approveJobChangeHint(
  suggestionId: string,
  userId: string,
  suggestionRepo: AISuggestionRepository
): Promise<ApprovalResult> {
  const approvedSuggestion = await suggestionRepo.approve(
    suggestionId,
    userId
  );
  if (!approvedSuggestion) {
    throw new Error('Failed to update suggestion status');
  }
  // No `entity_created` audit row — nothing is created. The `approve()` call
  // already wrote the 'approved' audit entry.
  return { suggestion: approvedSuggestion };
}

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
