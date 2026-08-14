// SPDX-License-Identifier: EUPL-1.2
/**
 * Public ports + payload types for {@link JobChangeHintService} (Story 55.6).
 *
 * The service is a pure heuristic over three narrow, independently-mockable
 * ports (mirroring the Epic 46 `*Like` port style): a contact-job-context
 * reader, the AI-suggestion repo slice, and the suppression reader. No port
 * touches `works_at`/employment — this story only ever emits a review-queue
 * hint.
 */

import type {
  AISuggestion,
  AISuggestionRow,
  CreateSuggestionInput,
  SuggestionQueryOptions,
} from '../../../repositories/aiSuggestion/AISuggestion.types';

/**
 * The job-relevant context for a resolved contact, read from the denormalized
 * `contact_list_cache` (+ the current employer's Company entity). All domains
 * are canonicalized + lowercased.
 */
export interface JobChangeContactContext {
  /** Current employer name (denormalized), or null when unknown. */
  current_company: string | null;
  /** Current employer entity id, or null when unknown. */
  current_company_id: string | null;
  /**
   * Known domain(s) of the current employer — derived from the Company
   * entity's `properties.domain`, falling back to `properties.website`. This is
   * the anchor of the company→domain heuristic: a hint fires ONLY when this is
   * non-empty AND the inbound sender domain contradicts it. Empty ⇒ no hint
   * (we have no company domain to contradict).
   */
  employer_domains: string[];
}

/** Reads a resolved contact's job context for the mismatch heuristic. */
export interface ContactJobContextReaderLike {
  getContactJobContext(
    contactId: string
  ): Promise<JobChangeContactContext | null>;
}

/** The slice of the AI suggestion repository this heuristic needs. */
export interface JobChangeSuggestionRepoLike {
  create(input: CreateSuggestionInput): Promise<AISuggestionRow>;
  findWithOptions(options: SuggestionQueryOptions): Promise<AISuggestion[]>;
}

/** Read port — skip a `(contact, domain)` pair the user already dismissed. */
export interface JobChangeHintSuppressionReaderLike {
  isSuppressed(contactId: string, senderDomain: string): boolean;
}

export interface JobChangeHintServiceDeps {
  contextReader: ContactJobContextReaderLike;
  suggestionRepo: JobChangeSuggestionRepoLike;
  suppression: JobChangeHintSuppressionReaderLike;
}

/**
 * snake_case payload persisted on the `job_change` suggestion (consumed by the
 * inbox card + a future Epic-59 DMA-snapshot coalescer).
 */
export interface JobChangeHintPayload extends Record<string, unknown> {
  contact_id: string;
  sender_domain: string;
  current_company: string | null;
  current_company_id: string | null;
}
