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

/** Minimal shape of the Story 59.3 `linkedin_dma` evidence block, as it
 * appears (standalone OR coalesced into a 55.6 hint) under
 * `payload.linkedin_dma`. */
interface LinkedInDmaEvidenceShape {
  new_company?: unknown;
  new_position?: unknown;
}

/**
 * True for a `job_change` suggestion carrying Story 59.3 LinkedIn-DMA
 * evidence — covers BOTH a standalone `linkedin_dma_job_change` payload and
 * a Story 55.6 hint the DMA diff coalesced evidence into (same
 * `suggestionType: 'job_change'`, `payload.linkedin_dma` present either
 * way). Checked BEFORE {@link isJobChangeHintSuggestion} in
 * `SuggestionWorkflowService.executeApproval` — that guard is otherwise true
 * for ANY `job_change` suggestion, which would silently no-op a coalesced
 * DMA event instead of routing it through the apply engine. Requires a
 * non-empty string `new_company` or `new_position` so a malformed/incomplete
 * evidence block never routes through the DMA applier.
 */
export function isLinkedInDmaJobChangeSuggestion(
  suggestion: AISuggestion
): boolean {
  if (suggestion.suggestionType !== 'job_change') return false;
  const evidence = (suggestion.payload as { linkedin_dma?: unknown })
    ?.linkedin_dma;
  if (typeof evidence !== 'object' || evidence === null) return false;
  const e = evidence as LinkedInDmaEvidenceShape;
  return (
    (typeof e.new_company === 'string' && e.new_company.trim() !== '') ||
    (typeof e.new_position === 'string' && e.new_position.trim() !== '')
  );
}
