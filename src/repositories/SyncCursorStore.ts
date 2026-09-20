// SPDX-License-Identifier: EUPL-1.2
/**
 * SyncCursorStore — per-source cursor persistence over `sync_cursors`
 * (Story 54.0 AC8).
 *
 * VOCABULARY: the core speaks *cursor*, not *token*. `token` is overloaded
 * against `oauth_tokens`/`OAuthTokenStore`, and the Outlook connector will
 * hold both an OAuth token and a delta cursor in one class — they must not
 * share a noun there. The COLUMN stays `token` because that is what the value
 * is: a provider-issued opaque string. `PersonalFlow-4i6` completes the rename
 * across the `SyncConnector` surface.
 *
 * Conventions mirror `SyncStatusRepository`: synchronous
 * `this.db.prepare(sql).get/all/run`, snake_case columns, camelCase methods.
 * Errors propagate — this store participates in caller transactions and must
 * not swallow failures.
 *
 * @module repositories/SyncCursorStore
 */

import type { IDatabaseAccess } from '../types/IDatabaseAccess';

interface SyncCursorRow {
  token: string | null;
  last_completed_at: string | null;
}

export class SyncCursorStore {
  constructor(private readonly db: IDatabaseAccess) {}

  /** The persisted cursor for `source`, or null when none has been stored. */
  load(source: string): string | null {
    const row = this.db
      .prepare(
        `SELECT token, last_completed_at FROM sync_cursors WHERE source = ?`
      )
      .get(source) as SyncCursorRow | undefined;
    return row?.token ?? null;
  }

  /**
   * Persist the cursor after a fully successful, non-aborted run, stamping
   * the completion time alongside it. Callers MUST NOT call this when the run
   * aborted or had per-item failures — an undefined new cursor means "keep the
   * current one".
   */
  save(source: string, token: string): void {
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO sync_cursors (source, token, last_completed_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(source) DO UPDATE SET
           token = excluded.token,
           last_completed_at = excluded.last_completed_at,
           updated_at = excluded.updated_at`
      )
      .run(source, token, new Date(now).toISOString(), now, now);
  }

  /** Clear the cursor for `source`, driving the resync-first path. */
  clear(source: string): void {
    this.db.prepare(`DELETE FROM sync_cursors WHERE source = ?`).run(source);
  }

  /** ISO timestamp of the last fully successful run, or null if never. */
  loadLastCompletedAt(source: string): string | null {
    const row = this.db
      .prepare(
        `SELECT token, last_completed_at FROM sync_cursors WHERE source = ?`
      )
      .get(source) as SyncCursorRow | undefined;
    return row?.last_completed_at ?? null;
  }
}
