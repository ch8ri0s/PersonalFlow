// SPDX-License-Identifier: EUPL-1.2
/**
 * Calendar Sync State Store — persistence seam for the `calendar_sync_state`
 * table (see migration `20260417000000-add-calendar-sync-state.ts`).
 *
 * The interface is intentionally narrow so `CalendarSyncService` can be
 * exercised with in-memory fakes in unit tests. A SQLite-backed impl lives
 * in `calendarSyncStateStore.sqlite.ts` and is wired up by the plugin host.
 *
 * All methods are async so the SQLite impl can wrap synchronous
 * better-sqlite3 calls behind a consistent contract.
 */
import type { SyncCursor } from './types';

export interface CalendarSyncStateStore {
  /**
   * Load the most recently persisted cursor for a given (account, calendar).
   * Returns `null` when there is no prior state (first sync) or when the
   * cursor was explicitly cleared.
   */
  getCursor(
    accountId: string,
    calendarExternalId: string
  ): Promise<SyncCursor | null>;

  /**
   * Persist the cursor returned by a successful pull. Implementations MUST
   * also reset `consecutive_failures` to 0 and clear `last_error`, because
   * a successful cursor save means the previous failures no longer apply.
   */
  saveCursor(
    accountId: string,
    calendarExternalId: string,
    cursor: SyncCursor
  ): Promise<void>;

  /**
   * Record a failed sync attempt. Implementations increment
   * `consecutive_failures` by 1 and store `error` on `last_error`. The
   * cursor itself MUST NOT be mutated here — callers rely on keeping the
   * last-known-good cursor for the next retry.
   */
  recordFailure(
    accountId: string,
    calendarExternalId: string,
    error: string
  ): Promise<void>;
}
