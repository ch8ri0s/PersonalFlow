// SPDX-License-Identifier: EUPL-1.2
import { randomUUID } from 'node:crypto';
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import type {
  InteractionRecorderLike,
  LatestInteraction,
  RecordInteractionInput,
} from './ContactInteractionRepository.types';

/**
 * Story 55.4 (Epic 55 — Freshness Cockpit): thin store over
 * `contact_interactions`.
 *
 * `recordInteraction` is idempotent by construction — the UNIQUE index
 * `(contact_id, source, source_ref)` backs `ON CONFLICT … DO NOTHING`, so
 * re-processing an already-seen message/event neither duplicates a row nor
 * moves `occurred_at`. `getLatestInteraction` is an index seek on
 * `idx_contact_interactions_latest`.
 *
 * Transaction-participating: it holds no internal try/catch. When a caller runs
 * it inside `withTransaction`, a DB error propagates and rolls the enclosing
 * transaction back rather than being silently swallowed here.
 */
export class ContactInteractionRepository implements InteractionRecorderLike {
  constructor(private readonly db: IDatabaseAccess) {}

  /**
   * Insert one interaction row, or do nothing when a row with the same
   * `(contact_id, source, source_ref)` already exists. The freshly generated
   * `id` is discarded on conflict (the natural key, not the surrogate PK, is
   * what dedups).
   */
  recordInteraction(input: RecordInteractionInput): void {
    // Normalize `occurred_at` to canonical UTC (`…Z`) BEFORE insert so
    // `getLatestInteraction`'s lexicographic `ORDER BY occurred_at DESC` sorts
    // correctly across mixed source formats: Gmail writes `…Z`, but the
    // calendar connector stores `startAt` with a timezone offset (`+02:00`) or
    // a date-only all-day value — those sort wrong against `…Z` strings unless
    // normalized here. Interactions with an empty or unparseable timestamp are
    // NOT recorded: this is deterministic input rejection, not error-swallowing.
    // The INSERT's own errors stay un-caught so the method remains
    // transaction-participating.
    if (!input.occurred_at) return;
    let iso: string;
    try {
      iso = new Date(input.occurred_at).toISOString();
    } catch {
      // `new Date(invalid).toISOString()` throws RangeError — reject the row.
      return;
    }
    const stmt = this.db.prepare(`
      INSERT INTO contact_interactions
        (id, contact_id, source, interaction_type, occurred_at, source_ref)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(contact_id, source, source_ref) DO NOTHING
    `);
    const info = stmt.run(
      randomUUID(),
      input.contact_id,
      input.source,
      input.interaction_type,
      iso,
      input.source_ref
    );

    // Story 55.5: keep the denormalized `entities.last_interaction_*` (the LIVE
    // contact-list sort column) current from this single choke point. ONLY bump
    // when the INSERT actually created a row (`info.changes > 0`). A re-seen
    // `(contact_id, source, source_ref)` no-ops the INSERT — `contact_interactions`
    // keeps the FIRST-seen `occurred_at` — so bumping `entities` off `iso` here
    // (e.g. a calendar meeting rescheduled to a LATER date) would push the
    // denormalized column PAST the true MAX in `contact_interactions`, diverging
    // it from its source and desyncing incremental maintenance from a backfill
    // re-run. Gating on `info.changes` makes both first-write-wins per
    // (contact, source, source_ref), so `entities` mirrors `contact_interactions`
    // exactly. The MAX-guard still protects against an out-of-order NEW ref
    // (a genuinely older interaction seen later). `is_current = 1` skips a
    // soft-deleted / merged-away contact's dead row. Uses the SAME canonical-UTC
    // `iso` so the denormalized value matches `getLatestInteraction`. Left
    // un-caught to stay transaction-participating.
    if (info.changes > 0) {
      const bump = this.db.prepare(`
        UPDATE entities
        SET last_interaction_at = ?, last_interaction_type = ?
        WHERE id = ?
          AND is_current = 1
          AND (last_interaction_at IS NULL OR last_interaction_at < ?)
      `);
      bump.run(iso, input.interaction_type, input.contact_id, iso);
    }
  }

  /**
   * The most-recent interaction for `contactId` across all sources, or `null`
   * when the contact has none.
   *
   * `notAfter` (canonical UTC ISO, like `occurred_at`) bounds the read: rows
   * later than it are skipped, so a caller that rejects far-future values as
   * corrupt still gets the newest valid row instead of none. Still an index
   * seek: the bound is a range on the indexed `occurred_at`.
   */
  getLatestInteraction(
    contactId: string,
    notAfter?: string
  ): LatestInteraction | null {
    if (notAfter !== undefined) {
      const bounded = this.db.prepare(`
        SELECT occurred_at, interaction_type, source
        FROM contact_interactions
        WHERE contact_id = ? AND occurred_at <= ?
        ORDER BY occurred_at DESC
        LIMIT 1
      `);
      const row = bounded.get(contactId, notAfter) as
        LatestInteraction | undefined;
      return row ?? null;
    }
    const stmt = this.db.prepare(`
      SELECT occurred_at, interaction_type, source
      FROM contact_interactions
      WHERE contact_id = ?
      ORDER BY occurred_at DESC
      LIMIT 1
    `);
    const row = stmt.get(contactId) as LatestInteraction | undefined;
    return row ?? null;
  }
}
