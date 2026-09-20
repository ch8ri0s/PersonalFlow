// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Story 54.0 AC3/AC4/AC5 — source scoping, phase 2 of 2.
 *
 * Introduces `sync_cursors`, a per-source cursor store replacing the fixed
 * Apple settings keys, and carries the LIVE Apple cursor over rather than
 * dropping it.
 *
 * Why carry over: dropping the cursor forces a full resync, which runs
 * `isFullResync()` — the path `deferred-work.md` flags as a mass-tombstone
 * data-loss vector with no secondary guard. That guard is a sibling story
 * (`PersonalFlow-icx`) and does not exist yet. Do not exercise an unguarded
 * data-loss path on live address-book data for convenience.
 *
 * Settings are KG entities, not a table. Keys are inlined verbatim per the
 * self-contained-migration rule — they are frozen persisted strings, mirroring
 * how `20260713010000-cutover-…` inlines the same constants.
 */

// Frozen persisted keys — inlined from AppleSyncTokenStore.ts.
const APPLE_SYNC_ENGINE_TOKEN_KEY = 'appleSync.engine.historyToken';
const APPLE_SYNC_LAST_COMPLETED_AT_KEY = 'appleSync.engine.lastSyncCompletedAt';

/** The source key the Apple connector runs under (single address book). */
const APPLE_SOURCE = 'apple';

function tableExists(db: Database.Database, name: string): boolean {
  const row = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name = ?`)
    .get(name) as { name: string } | undefined;
  return !!row;
}

/** Reads a Setting entity's value, or null when absent/soft-deleted/null. */
function readSetting(db: Database.Database, key: string): string | null {
  if (!tableExists(db, 'entities')) return null;
  const row = db
    .prepare(
      `SELECT json_extract(properties, '$.value') AS value FROM entities
       WHERE type = 'Setting' AND is_current = 1
         AND json_extract(properties, '$.key') = ?`
    )
    .get(key) as { value: unknown } | undefined;
  if (!row || typeof row.value !== 'string' || !row.value) return null;
  return row.value;
}

export async function up(db: Database.Database): Promise<void> {
  console.log('Creating sync_cursors table...');

  db.exec(`
    CREATE TABLE IF NOT EXISTS sync_cursors (
      source            TEXT PRIMARY KEY,
      token             TEXT,
      last_completed_at TEXT,
      created_at        INTEGER NOT NULL,
      updated_at        INTEGER NOT NULL
    )
  `);

  const token = readSetting(db, APPLE_SYNC_ENGINE_TOKEN_KEY);
  if (token === null) {
    console.log('No Apple engine cursor to carry over — next run resyncs.');
    return;
  }

  const lastCompletedAt = readSetting(db, APPLE_SYNC_LAST_COMPLETED_AT_KEY);
  const now = Date.now();

  db.prepare(
    `INSERT INTO sync_cursors (source, token, last_completed_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(source) DO UPDATE SET
       token = excluded.token,
       last_completed_at = excluded.last_completed_at,
       updated_at = excluded.updated_at`
  ).run(APPLE_SOURCE, token, lastCompletedAt, now, now);

  // Remove ONLY the two cursor-state keys. `cutoverResyncDone` is a one-time
  // Apple migration flag and `identMap` is deleted by PersonalFlow-tc4 —
  // neither is cursor state and neither belongs to this migration.
  db.prepare(
    `DELETE FROM entities WHERE type='Setting'
       AND json_extract(properties,'$.key') IN (?, ?)`
  ).run(APPLE_SYNC_ENGINE_TOKEN_KEY, APPLE_SYNC_LAST_COMPLETED_AT_KEY);

  console.log('Apple engine cursor carried over into sync_cursors.');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping sync_cursors (restoring the Apple cursor first)...');

  if (tableExists(db, 'sync_cursors') && tableExists(db, 'entities')) {
    const row = db
      .prepare(
        `SELECT token, last_completed_at FROM sync_cursors WHERE source = ?`
      )
      .get(APPLE_SOURCE) as
      | { token: string | null; last_completed_at: string | null }
      | undefined;

    // Write the cursor back so a rollback does not silently force a resync.
    if (row?.token) {
      db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current)
         VALUES (?, 'Setting', ?, ?, 1)
         ON CONFLICT(id) DO UPDATE SET properties = excluded.properties, is_current = 1`
      ).run(
        APPLE_SYNC_ENGINE_TOKEN_KEY,
        APPLE_SYNC_ENGINE_TOKEN_KEY,
        JSON.stringify({
          key: APPLE_SYNC_ENGINE_TOKEN_KEY,
          value: row.token,
        })
      );
      if (row.last_completed_at) {
        db.prepare(
          `INSERT INTO entities (id, type, name, properties, is_current)
           VALUES (?, 'Setting', ?, ?, 1)
           ON CONFLICT(id) DO UPDATE SET properties = excluded.properties, is_current = 1`
        ).run(
          APPLE_SYNC_LAST_COMPLETED_AT_KEY,
          APPLE_SYNC_LAST_COMPLETED_AT_KEY,
          JSON.stringify({
            key: APPLE_SYNC_LAST_COMPLETED_AT_KEY,
            value: row.last_completed_at,
          })
        );
      }
    }
  }

  db.exec(`DROP TABLE IF EXISTS sync_cursors;`);
  console.log('sync_cursors dropped');
}
