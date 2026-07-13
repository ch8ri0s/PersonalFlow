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
    stmt.run(
      randomUUID(),
      input.contact_id,
      input.source,
      input.interaction_type,
      iso,
      input.source_ref
    );
  }

  /**
   * The most-recent interaction for `contactId` across all sources, or `null`
   * when the contact has none.
   */
  getLatestInteraction(contactId: string): LatestInteraction | null {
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
