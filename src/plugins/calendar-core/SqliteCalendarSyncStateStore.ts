// SPDX-License-Identifier: EUPL-1.2
/**
 * SQLite-backed implementation of `CalendarSyncStateStore`.
 *
 * Targets the `calendar_sync_state` table (see migration
 * `20260417000000-add-calendar-sync-state.ts`). All writes are idempotent at
 * the (account_id, calendar_external_id) primary key — the store upserts so
 * callers don't have to worry about first-run vs subsequent-run differences.
 *
 * The store intentionally takes the raw `Database` handle rather than a
 * service wrapper: it's a thin persistence seam, not a service in its own
 * right, and `CalendarSyncService` already depends on the KG service layer.
 */

import type BetterSqlite3 from 'better-sqlite3';
import type { CalendarSyncStateStore } from './calendarSyncStateStore';
import type { SyncCursor } from './types';

// Type alias against the regular better-sqlite3 package — the store only uses
// the common API surface (prepare/exec/run), so it doesn't need the
// cipher-specific methods (key/rekey) added by better-sqlite3-multiple-ciphers.
// This lets the plugin pass `ctx.db.db` from IDatabaseAccess directly without
// a cast (Sonar S4325 fix at calendar/index.ts:91).
type DatabaseLike = BetterSqlite3.Database;

/** Shape of one `calendar_sync_state` row (only the columns we read). */
interface SyncStateRow {
  cursor_kind: string | null;
  cursor_data: string | null;
}

export class SqliteCalendarSyncStateStore implements CalendarSyncStateStore {
  constructor(private readonly db: DatabaseLike) {}

  async getCursor(
    accountId: string,
    calendarExternalId: string
  ): Promise<SyncCursor | null> {
    const row = this.db
      .prepare(
        `SELECT cursor_kind, cursor_data
           FROM calendar_sync_state
           WHERE account_id = ? AND calendar_external_id = ?`
      )
      .get(accountId, calendarExternalId) as SyncStateRow | undefined;

    if (!row) return null;
    if (!row.cursor_kind || !row.cursor_data) return null;

    try {
      const parsed = JSON.parse(row.cursor_data) as SyncCursor;
      // Sanity: JSON kind must match the column kind. If they disagree the
      // row is corrupt — treat as missing so the next sync falls back to a
      // full pull rather than handing garbage to the provider.
      if (parsed?.kind !== row.cursor_kind) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  /**
   * Most recent successful sync timestamp across all of an account's
   * calendars (ISO-8601 UTC string, or null if never synced). Read-only helper
   * outside the {@link CalendarSyncStateStore} write contract — the coordinator
   * surfaces it as `lastSyncAt` in calendar status.
   */
  async getLastSyncAt(accountId: string): Promise<string | null> {
    const row = this.db
      .prepare(
        `SELECT MAX(last_sync_at) AS last_sync_at
           FROM calendar_sync_state
           WHERE account_id = ? AND last_sync_at IS NOT NULL`
      )
      .get(accountId) as { last_sync_at: string | null } | undefined;
    return row?.last_sync_at ?? null;
  }

  async saveCursor(
    accountId: string,
    calendarExternalId: string,
    cursor: SyncCursor
  ): Promise<void> {
    const cursorData = JSON.stringify(cursor);

    // Upsert — on conflict reset failure state, because a successful save
    // means the prior errors no longer apply.
    this.db
      .prepare(
        `INSERT INTO calendar_sync_state (
           account_id, calendar_external_id,
           cursor_kind, cursor_data,
           last_sync_at, last_error, consecutive_failures,
           updated_at
         )
         VALUES (?, ?, ?, ?, datetime('now'), NULL, 0, datetime('now'))
         ON CONFLICT(account_id, calendar_external_id) DO UPDATE SET
           cursor_kind = excluded.cursor_kind,
           cursor_data = excluded.cursor_data,
           last_sync_at = excluded.last_sync_at,
           last_error = NULL,
           consecutive_failures = 0,
           updated_at = excluded.updated_at`
      )
      .run(accountId, calendarExternalId, cursor.kind, cursorData);
  }

  async recordFailure(
    accountId: string,
    calendarExternalId: string,
    error: string
  ): Promise<void> {
    // INSERT-or-UPDATE that preserves the existing cursor (and bumps the
    // failure counter). We don't write a cursor on the INSERT path because
    // there isn't one yet — the first failure is "no cursor, just an error".
    this.db
      .prepare(
        `INSERT INTO calendar_sync_state (
           account_id, calendar_external_id,
           cursor_kind, cursor_data,
           last_error, consecutive_failures, updated_at
         )
         VALUES (?, ?, NULL, NULL, ?, 1, datetime('now'))
         ON CONFLICT(account_id, calendar_external_id) DO UPDATE SET
           last_error = excluded.last_error,
           consecutive_failures = calendar_sync_state.consecutive_failures + 1,
           updated_at = excluded.updated_at`
      )
      .run(accountId, calendarExternalId, error);
  }
}
