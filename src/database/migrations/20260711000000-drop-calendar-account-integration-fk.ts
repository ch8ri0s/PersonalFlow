// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: Drop the dead `integrations(id)` foreign key from the calendar
 * sync tables.
 *
 * Why (see calendar multi-provider review): `calendar_sync_state.account_id`
 * and `calendar_account_calendars.account_id` were declared with
 * `FOREIGN KEY (account_id) REFERENCES integrations(id) ON DELETE CASCADE`
 * in `20260417000000-add-calendar-sync-state.ts`. But nothing in production
 * ever writes to the `integrations` TABLE — the runtime "calendar account" is
 * the Knowledge-Graph `Integration` ENTITY (stored in `entities`), whose id is
 * what the plugin passes as `account_id`. The FK only ever resolves because
 * `PRAGMA foreign_keys` is off by default; if enforcement is ever switched on,
 * every calendar sync-state upsert would fail (no matching `integrations` row).
 *
 * This drops the FK from both tables while preserving every column, the
 * composite primary keys, the CHECK constraints, all data, and the indexes.
 * The account id remains the KG entity id it already de-facto is; account
 * lifecycle cleanup is handled at the app layer, not by an inert cascade.
 *
 * Loader note: migrations run via native ESM dynamic import without a bundler
 * in dev, so relative imports to `../migrationHelpers` fail to resolve at
 * runtime. `safeTableRecreate` / `getColumns` are inlined here, mirroring
 * `20260417000000-add-calendar-sync-state.ts` and
 * `20260424120000-normalize-phone-entities.ts`.
 */

import type Database from 'better-sqlite3-multiple-ciphers';

export const id = '20260711000000-drop-calendar-account-integration-fk';

// --- Inlined helpers (canonical versions live in migrationHelpers.ts; kept in
//     sync manually because of the dev-loader limitation described above) -----
const SAFE_IDENTIFIER = /^[a-zA-Z_]\w*$/;

function getColumns(db: Database.Database, table: string): string[] {
  if (!SAFE_IDENTIFIER.test(table)) {
    throw new Error(`Invalid table name: ${table}`);
  }
  const rows = db.pragma(`table_info("${table}")`) as Array<{ name: string }>;
  return rows.map((r) => r.name);
}

function tableExists(db: Database.Database, table: string): boolean {
  const row = db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`)
    .get(table) as { name: string } | undefined;
  return !!row;
}

function safeTableRecreate(
  db: Database.Database,
  tableName: string,
  newSchema: string
): void {
  if (!SAFE_IDENTIFIER.test(tableName)) {
    throw new Error(`Invalid table name: ${tableName}`);
  }
  const tempName = `${tableName}_new`;
  db.exec(`DROP TABLE IF EXISTS "${tempName}";`);
  db.exec(`CREATE TABLE "${tempName}" (${newSchema});`);
  const sourceColumns = getColumns(db, tableName);
  const targetColumns = getColumns(db, tempName);
  const shared = targetColumns.filter((c) => sourceColumns.includes(c));
  if (shared.length > 0) {
    const cols = shared.map((c) => `"${c}"`).join(', ');
    db.exec(`
      INSERT OR IGNORE INTO "${tempName}" (${cols})
      SELECT ${cols} FROM "${tableName}";
    `);
  }
  db.exec(`DROP TABLE IF EXISTS "${tableName}";`);
  db.exec(`ALTER TABLE "${tempName}" RENAME TO "${tableName}";`);
}

// --- Schemas -----------------------------------------------------------------

/** `calendar_sync_state` WITHOUT the integrations FK (everything else intact). */
const SYNC_STATE_SCHEMA_NO_FK = `
  account_id TEXT NOT NULL,
  calendar_external_id TEXT NOT NULL,
  cursor_kind TEXT,
  cursor_data TEXT,
  last_sync_at TEXT,
  last_error TEXT,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (account_id, calendar_external_id),
  CHECK (cursor_kind IS NULL OR cursor_kind IN (
    'google-sync-token', 'graph-delta', 'caldav-ctag'
  )),
  CHECK (consecutive_failures >= 0)
`;

/** `calendar_sync_state` WITH the original integrations FK (down migration). */
const SYNC_STATE_SCHEMA_WITH_FK = `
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
`;

/** `calendar_account_calendars` WITHOUT the integrations FK. */
const ACCOUNT_CALENDARS_SCHEMA_NO_FK = `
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
  CHECK (is_primary IN (0, 1)),
  CHECK (sync_enabled IN (0, 1))
`;

/** `calendar_account_calendars` WITH the original integrations FK (down). */
const ACCOUNT_CALENDARS_SCHEMA_WITH_FK = `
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
`;

function recreateIndexes(db: Database.Database): void {
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_calendar_sync_state_account
      ON calendar_sync_state(account_id);
    CREATE INDEX IF NOT EXISTS idx_calendar_account_calendars_enabled
      ON calendar_account_calendars(account_id, sync_enabled);
  `);
}

export function up(db: Database.Database): void {
  if (tableExists(db, 'calendar_sync_state')) {
    safeTableRecreate(db, 'calendar_sync_state', SYNC_STATE_SCHEMA_NO_FK);
  }
  if (tableExists(db, 'calendar_account_calendars')) {
    safeTableRecreate(
      db,
      'calendar_account_calendars',
      ACCOUNT_CALENDARS_SCHEMA_NO_FK
    );
  }
  recreateIndexes(db);
}

export function down(db: Database.Database): void {
  if (tableExists(db, 'calendar_sync_state')) {
    safeTableRecreate(db, 'calendar_sync_state', SYNC_STATE_SCHEMA_WITH_FK);
  }
  if (tableExists(db, 'calendar_account_calendars')) {
    safeTableRecreate(
      db,
      'calendar_account_calendars',
      ACCOUNT_CALENDARS_SCHEMA_WITH_FK
    );
  }
  recreateIndexes(db);
}
