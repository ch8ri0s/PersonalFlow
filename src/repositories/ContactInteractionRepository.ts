// SPDX-License-Identifier: EUPL-1.2
import { randomUUID } from 'node:crypto';
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import { isHiddenSource } from '../shared/hiddenSources';
import {
  HIDDEN_SOURCES_JSON,
  recordedSourceSql,
} from './helpers/recordedSources';
import { emitContactInteractionInserted } from './contactInteractionEvents';
import type {
  CalendarInteractionStoreLike,
  LatestInteraction,
  RecordInteractionInput,
} from './ContactInteractionRepository.types';

/**
 * DW-55: `getLatestInteraction` answers only for a live contact. Binds the
 * contact id once more; a PK probe, so the interaction read stays a seek.
 */
const CURRENT_CONTACT_GUARD = `EXISTS (
  SELECT 1 FROM entities e
  WHERE e.id = ? AND e.is_current = 1 AND e.deleted_at IS NULL
)`;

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
export class ContactInteractionRepository implements CalendarInteractionStoreLike {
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
    //
    // Story 89.5: a hidden-source row (Gmail scan, calendar sync) is still
    // inserted — history and idempotency — but never moves "Last contacted".
    if (info.changes > 0) {
      if (!isHiddenSource(input.source)) this.bumpLastInteraction(input, iso);
      // Story 11.2: announce the new row (relationship-score recompute).
      emitContactInteractionInserted(input.contact_id);
    }
  }

  /** The MAX-guarded `entities.last_interaction_*` bump of {@link recordInteraction}. */
  private bumpLastInteraction(
    input: RecordInteractionInput,
    iso: string
  ): void {
    const bump = this.db.prepare(`
      UPDATE entities
      SET last_interaction_at = ?, last_interaction_type = ?
      WHERE id = ?
        AND is_current = 1
        AND (last_interaction_at IS NULL OR last_interaction_at < ?)
    `);
    bump.run(iso, input.interaction_type, input.contact_id, iso);
  }

  /**
   * The most-recent recorded interaction for `contactId`, or `null` when the
   * contact has none. Story 89.5: hidden-source rows are skipped
   * ({@link recordedSourceSql}).
   *
   * `notAfter` (canonical UTC ISO, like `occurred_at`) bounds the read: rows
   * later than it are skipped, so a caller that rejects far-future values as
   * corrupt still gets the newest valid row instead of none. Still an index
   * seek: the bound is a range on the indexed `occurred_at`.
   *
   * DW-55: only a current, non-deleted contact answers — a soft-deleted or
   * merged-away contact's leftover rows return `null`. The guard is an
   * `EXISTS` probe on the `entities` PK, so the read stays a seek on
   * `idx_contact_interactions_latest`.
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
          AND ${recordedSourceSql()}
          AND ${CURRENT_CONTACT_GUARD}
        ORDER BY occurred_at DESC
        LIMIT 1
      `);
      const row = bounded.get(
        contactId,
        notAfter,
        HIDDEN_SOURCES_JSON,
        contactId
      ) as LatestInteraction | undefined;
      return row ?? null;
    }
    const stmt = this.db.prepare(`
      SELECT occurred_at, interaction_type, source
      FROM contact_interactions
      WHERE contact_id = ?
        AND ${recordedSourceSql()}
        AND ${CURRENT_CONTACT_GUARD}
      ORDER BY occurred_at DESC
      LIMIT 1
    `);
    const row = stmt.get(contactId, HIDDEN_SOURCES_JSON, contactId) as
      LatestInteraction | undefined;
    return row ?? null;
  }

  /**
   * DW-54: delete every interaction row for one upstream item — e.g. all
   * attendees' `('calendar', <externalId>)` rows when the event is cancelled —
   * and return the distinct contact ids that lost a row. Only the exact
   * `(source, source_ref)` pair is matched, so other channels are untouched.
   *
   * Announces each returned id via `emitContactInteractionInserted` (the
   * relationship-score signal). Does NOT touch `entities.last_interaction_*`;
   * callers follow up with {@link recomputeLastInteraction} per returned id.
   * Un-caught:
   * transaction-participating.
   */
  removeBySourceRef(source: string, sourceRef: string): string[] {
    const stmt = this.db.prepare(`
      DELETE FROM contact_interactions
      WHERE source = ? AND source_ref = ?
      RETURNING contact_id
    `);
    const rows = stmt.all(source, sourceRef) as Array<{ contact_id: string }>;
    const contactIds = [...new Set(rows.map((row) => row.contact_id))];
    // Story 11.2 signal, mirroring the insert choke point: each contact that
    // lost a row needs its relationship score recomputed.
    for (const contactId of contactIds) {
      emitContactInteractionInserted(contactId);
    }
    return contactIds;
  }

  /**
   * Merge re-home (DW-55/DW-59): move `fromContactId`'s interactions onto
   * `toContactId` and return the ids of exactly the rows that moved, so merge
   * undo can move those rows (and only those) back.
   *
   * `UPDATE OR IGNORE` semantics, made explicit: a row whose
   * `(source, source_ref)` the target already holds (both contacts attended
   * the same meeting) would collide on `idx_contact_interactions_dedup`, so
   * the NOT EXISTS guard leaves it on `fromContactId` — the target already
   * has that interaction. `RETURNING` reports only rows actually updated.
   * Loser rows cannot collide with each other (they share the UNIQUE key's
   * `contact_id`), so moving one never changes the guard for another.
   *
   * Does NOT touch `entities.last_interaction_*`; callers follow up with
   * {@link recomputeLastInteraction}. Un-caught: transaction-participating.
   */
  reassignContact(fromContactId: string, toContactId: string): string[] {
    if (fromContactId === toContactId) return [];
    const stmt = this.db.prepare(`
      UPDATE contact_interactions
      SET contact_id = ?
      WHERE contact_id = ?
        AND NOT EXISTS (
          SELECT 1
          FROM contact_interactions AS existing
          WHERE existing.contact_id = ?
            AND existing.source = contact_interactions.source
            AND existing.source_ref = contact_interactions.source_ref
        )
      RETURNING id
    `);
    const rows = stmt.all(toContactId, fromContactId, toContactId) as Array<{
      id: string;
    }>;
    return rows.map((row) => row.id);
  }

  /**
   * Inverse of {@link reassignContact} for merge undo: move the listed rows
   * from `currentContactId` back to `originalContactId`. Only rows still
   * owned by `currentContactId` move — a row that has since left the
   * survivor (e.g. re-homed again by a later merge) is not claimed.
   *
   * `OR IGNORE`: if the restored contact acquired the same
   * `(source, source_ref)` after the merge, that row stays on the survivor
   * instead of aborting the whole undo on the UNIQUE index. The id list is
   * bound as one JSON array (`json_each`) so a contact with thousands of
   * Gmail interactions cannot exceed SQLite's bound-parameter limit.
   *
   * @returns the number of rows moved back.
   */
  restoreReassignedContact(
    currentContactId: string,
    originalContactId: string,
    interactionIds: readonly string[]
  ): number {
    if (currentContactId === originalContactId) return 0;
    if (interactionIds.length === 0) return 0;
    const stmt = this.db.prepare(`
      UPDATE OR IGNORE contact_interactions
      SET contact_id = ?
      WHERE contact_id = ?
        AND id IN (SELECT value FROM json_each(?))
    `);
    const info = stmt.run(
      originalContactId,
      currentContactId,
      JSON.stringify(interactionIds)
    ) as { changes?: number };
    return info.changes ?? 0;
  }

  /**
   * Recompute `entities.last_interaction_at` / `last_interaction_type` for
   * one contact purely from its recorded `contact_interactions` rows — the
   * same newest-row pick (and tie-break) as the 55.5 backfill in
   * `20260713050000-add-entities-last-interaction`. A contact left with no
   * recorded rows goes back to NULL ("never interacted"); Story 89.5:
   * hidden-source rows do not count ({@link recordedSourceSql}).
   *
   * Used after merge re-homes rows onto a survivor and after undo moves them
   * back. `is_current = 1` mirrors {@link recordInteraction}'s bump: a
   * soft-deleted / merged-away row is not maintained. Un-caught:
   * transaction-participating.
   */
  recomputeLastInteraction(contactId: string): void {
    const stmt = this.db.prepare(`
      UPDATE entities
      SET (last_interaction_at, last_interaction_type) = (
        SELECT ci.occurred_at, ci.interaction_type
        FROM contact_interactions ci
        WHERE ci.contact_id = entities.id
          AND ${recordedSourceSql('ci.source')}
        ORDER BY ci.occurred_at DESC, ci.source DESC, ci.id DESC
        LIMIT 1
      )
      WHERE id = ?
        AND is_current = 1
    `);
    stmt.run(HIDDEN_SOURCES_JSON, contactId);
  }
}
