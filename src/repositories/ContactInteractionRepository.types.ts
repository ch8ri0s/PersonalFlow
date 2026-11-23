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

/**
 * DW-54: the calendar-sync port. Extends the narrow recorder (kept narrow so
 * Gmail-side mocks need not grow) with what a cancelled event needs: drop the
 * event's rows, then recompute each affected contact's denormalized
 * `entities.last_interaction_*`.
 */
export interface CalendarInteractionStoreLike extends InteractionRecorderLike {
  /**
   * Delete every row with this `(source, source_ref)` and return the distinct
   * contact ids that lost a row.
   */
  removeBySourceRef(source: string, sourceRef: string): string[];
  recomputeLastInteraction(contactId: string): void;
}
