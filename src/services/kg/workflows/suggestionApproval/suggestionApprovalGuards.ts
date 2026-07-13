// SPDX-License-Identifier: EUPL-1.2
/**
 * Type-narrowing predicates for the suggestion-approval workflow.
 *
 * Each predicate identifies a suggestion whose approval bypasses the generic
 * create-entity path (`SuggestionWorkflowService.executeApproval` checks them in
 * order). Extracted from the workflow service to keep that file focused on the
 * approval/dismiss orchestration.
 */

import type { AISuggestion } from '../../../../repositories/AISuggestionRepository';

/** Minimal shape of an Epic 46 `tag_link` suggestion payload. */
export interface TagLinkApprovalPayload {
  kind?: unknown;
  contactId?: unknown;
  tagId?: unknown;
  evidence?: Array<{ messageId?: unknown }>;
}

/** True for an email-metadata tag-link suggestion (Epic 46). */
export function isTagLinkSuggestion(suggestion: AISuggestion): boolean {
  return (
    suggestion.suggestionType === 'relationship' &&
    (suggestion.payload as TagLinkApprovalPayload | undefined)?.kind ===
      'tag_link'
  );
}

/** Minimal shape of a Story 50.5 `linkedin_field_conflict` suggestion payload. */
interface LinkedInFieldConflictApprovalPayload {
  kind?: unknown;
}

/**
 * True for a Story 50.5 LinkedIn field-conflict suggestion. Deliberately
 * narrow — ONLY `suggestionType === 'contact' && payload.kind ===
 * 'linkedin_field_conflict'` — so no other suggestion type or flow can ever be
 * routed through the field-conflict applier by accident.
 */
export function isLinkedInFieldConflictSuggestion(
  suggestion: AISuggestion
): boolean {
  return (
    suggestion.suggestionType === 'contact' &&
    (suggestion.payload as LinkedInFieldConflictApprovalPayload | undefined)
      ?.kind === 'linkedin_field_conflict'
  );
}

/**
 * True for a Story 56.3 `employment_conflict` suggestion — a `relationship`
 * suggestion whose `payload.kind` marks an extracted historical works_at that
 * overlapped a different existing employer. Approving it applies the extracted
 * value through the injected `employmentConflictApplier`, not the generic path.
 */
export function isEmploymentConflictSuggestion(
  suggestion: AISuggestion
): boolean {
  return (
    suggestion.suggestionType === 'relationship' &&
    (suggestion.payload as { kind?: unknown } | undefined)?.kind ===
      'employment_conflict'
  );
}

/** Minimal shape of a Story 55.6 `job_change` hint suggestion payload. */
export interface JobChangeHintApprovalPayload {
  contact_id?: unknown;
  sender_domain?: unknown;
}

/**
 * True for a Story 55.6 job-change hint. It links no entities and rotates no
 * `works_at` — approving it merely marks the suggestion approved (the user then
 * verifies on LinkedIn; the diff/apply engine, never this story, does any real
 * employment change).
 */
export function isJobChangeHintSuggestion(suggestion: AISuggestion): boolean {
  return suggestion.suggestionType === 'job_change';
}
