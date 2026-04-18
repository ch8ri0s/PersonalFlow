// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: Add calendar_sync_state table and extend integrations CHECK
 *
 * Part of CAL-1 (Calendar Sync Epic). Adds:
 *   1. `calendar_sync_state` — per-(account, calendar) cursor + backoff state.
 *   2. `calendar_account_calendars` — which calendars the user has enabled for
 *      sync on a given account. Also stores display metadata.
 *   3. An expanded `integrations.provider` CHECK constraint that allows the
 *      three new calendar providers alongside the existing ones.
 *
 * Pattern notes:
 * - The `integrations` CHECK constraint can't be altered in-place in SQLite,
 *   so we use `safeTableRecreate` (see `migrationHelpers.ts`).
 * - Both new tables are idempotent (`CREATE TABLE IF NOT EXISTS`) so reruns
 *   after a partial failure don't corrupt state.
 * - `calendar_sync_state.cursor_data` stores a JSON-serialized SyncCursor
 *   (see `src/plugins/calendar-core/types.ts`). Don't parse it in SQL.
 *
 * IMPORTANT: Never use SELECT * in data migration queries.
 * Always list columns explicitly to prevent column count mismatches.
 */

import type Database from 'better-sqlite3-multiple-ciphers';
import { safeTableRecreate } from '../migrationHelpers';

export const id = '20260417000000-add-calendar-sync-state';

/**
 * Expanded CHECK constraint. The existing providers ('gmail', 'linkedin',
 * 'outlook', 'salesforce') stay for backwards compatibility. The three new
 * values are the calendar providers.
 */
const INTEGRATIONS_SCHEMA = `
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  user_email TEXT,
  profile_id TEXT,
  status TEXT DEFAULT 'pending',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  authorized_at DATETIME,
  expires_at DATETIME,
  metadata TEXT,
  CHECK (provider IN (
    'gmail', 'linkedin', 'outlook', 'salesforce',
    'google-calendar', 'microsoft-calendar', 'caldav'
  )),
  CHECK (status IN ('pending', 'active', 'expired', 'revoked', 'disconnected'))
`;

/** Original CHECK, used by the down migration. */
const INTEGRATIONS_SCHEMA_PREVIOUS = `
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  user_email TEXT,
  profile_id TEXT,
  status TEXT DEFAULT 'pending',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  authorized_at DATETIME,
  expires_at DATETIME,
  metadata TEXT,
  CHECK (provider IN ('gmail', 'linkedin', 'outlook', 'salesforce')),
  CHECK (status IN ('pending', 'active', 'expired', 'revoked', 'disconnected'))
`;

export function up(db: Database.Database): void {
  // 1. Widen the integrations CHECK constraint.
  // The migration that created `integrations` (20251005000000) uses
  // `CREATE TABLE IF NOT EXISTS`, so by the time this migration runs the
  // table always exists.
  safeTableRecreate(db, 'integrations', INTEGRATIONS_SCHEMA);

  // Re-create indexes that lived on the original table.
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_integrations_provider
      ON integrations(provider);
    CREATE INDEX IF NOT EXISTS idx_integrations_status
      ON integrations(status);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_integrations_provider_email
      ON integrations(provider, user_email) WHERE status = 'active';
  `);

  // 2. Per-(account, calendar) sync cursor + backoff state.
  db.exec(`
    CREATE TABLE IF NOT EXISTS calendar_sync_state (
      account_id TEXT NOT NULL,
      calendar_external_id TEXT NOT NULL,
      cursor_kind TEXT,
      cursor_data TEXT,
      last_sync_at TEXT,
      last_error TEXT,
      consecutive_failures INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (account_id, calendar_external_id),
      FOREIGN KEY (account_id) REFERENCES integrations(id) ON DELETE CASCADE,
      CHECK (cursor_kind IS NULL OR cursor_kind IN (
        'google-sync-token', 'graph-delta', 'caldav-ctag'
      )),
      CHECK (consecutive_failures >= 0)
    );

    CREATE INDEX IF NOT EXISTS idx_calendar_sync_state_account
      ON calendar_sync_state(account_id);
  `);

  // 3. User-selected calendars per account (enables/disables sync per calendar
  //    and caches display metadata returned from listCalendars()).
  db.exec(`
    CREATE TABLE IF NOT EXISTS calendar_account_calendars (
      account_id TEXT NOT NULL,
      calendar_external_id TEXT NOT NULL,
      display_name TEXT NOT NULL,
      is_primary INTEGER NOT NULL DEFAULT 0,
      access_role TEXT,
      time_zone TEXT,
      color_hex TEXT,
      sync_enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (account_id, calendar_external_id),
      FOREIGN KEY (account_id) REFERENCES integrations(id) ON DELETE CASCADE,
      CHECK (is_primary IN (0, 1)),
      CHECK (sync_enabled IN (0, 1))
    );

    CREATE INDEX IF NOT EXISTS idx_calendar_account_calendars_enabled
      ON calendar_account_calendars(account_id, sync_enabled);
  `);
}

export function down(db: Database.Database): void {
  db.exec('DROP INDEX IF EXISTS idx_calendar_account_calendars_enabled');
  db.exec('DROP TABLE IF EXISTS calendar_account_calendars');
  db.exec('DROP INDEX IF EXISTS idx_calendar_sync_state_account');
  db.exec('DROP TABLE IF EXISTS calendar_sync_state');

  // Revert the integrations CHECK constraint. Any rows with a new-only
  // provider would fail the CHECK during recreation — we delete them first
  // (they'd be orphans with the calendar tables already gone anyway).
  db.exec(`
    DELETE FROM integrations
    WHERE provider IN ('google-calendar', 'microsoft-calendar', 'caldav');
  `);

  safeTableRecreate(db, 'integrations', INTEGRATIONS_SCHEMA_PREVIOUS);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_integrations_provider
      ON integrations(provider);
    CREATE INDEX IF NOT EXISTS idx_integrations_status
      ON integrations(status);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_integrations_provider_email
      ON integrations(provider, user_email) WHERE status = 'active';
  `);
}
