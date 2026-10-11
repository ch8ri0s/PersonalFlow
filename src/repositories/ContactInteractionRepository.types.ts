// SPDX-License-Identifier: EUPL-1.2
/**
 * Types for {@link ContactInteractionRepository} (Story 55.4).
 *
 * snake_case is deliberate: these mirror the `contact_interactions` columns
 * one-to-one so the repository is a thin pass-through with no transformer layer.
 */

/** A single interaction write. `source_ref` is the stable per-message/event id. */
export interface RecordInteractionInput {
  contact_id: string;
  /** Provenance channel: `'gmail'` | `'calendar'`. */
  source: string;
  /** e.g. `'email'` | `'meeting'`. */
  interaction_type: string;
  /** ISO-8601 instant the interaction occurred. */
  occurred_at: string;
  /** Opaque idempotency ref (Gmail messageId / calendar externalId). */
  source_ref: string;
}

/** The most-recent interaction for a contact, across all sources. */
export interface LatestInteraction {
  occurred_at: string;
  interaction_type: string;
  source: string;
}

/**
 * Narrow write port consumed by the ingestion paths (Gmail workflow, calendar
 * sync). Kept minimal so callers depend only on `recordInteraction`, and so
 * plugin-side consumers can accept it without importing the concrete repo.
 */
export interface InteractionRecorderLike {
  recordInteraction(input: RecordInteractionInput): void;
}
