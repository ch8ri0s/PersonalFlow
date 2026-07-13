// SPDX-License-Identifier: EUPL-1.2
/**
 * Types for {@link JobChangeHintSuppressionRepository} (Story 55.6).
 *
 * snake_case is deliberate: these mirror the `job_change_hint_suppressions`
 * columns one-to-one so the repository is a thin pass-through with no
 * transformer layer.
 */

/** A single suppression write. */
export interface AddSuppressionInput {
  contact_id: string;
  /** Canonicalized, lowercased sender domain (e.g. `newco.com`). */
  sender_domain: string;
  /** User id that dismissed the hint, if known. */
  dismissed_by?: string | null;
  /** The dismissed suggestion's id, for provenance (nullable). */
  suggestion_id?: string | null;
}

/**
 * Read port consumed by the job-change heuristic to skip already-dismissed
 * `(contact, domain)` pairs before emitting a hint.
 */
export interface JobChangeHintSuppressionReaderLike {
  isSuppressed(contactId: string, senderDomain: string): boolean;
}

/**
 * Write port consumed by the dismiss side-effect in
 * `SuggestionWorkflowService.dismissSuggestion`.
 */
export interface JobChangeHintSuppressionWriterLike {
  addSuppression(input: AddSuppressionInput): void;
}
