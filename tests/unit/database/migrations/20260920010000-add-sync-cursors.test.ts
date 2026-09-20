// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration Test: 20260920010000-add-sync-cursors
 *
 * Story 54.0 AC3/AC4/AC5: the per-source cursor table, the carry-over of the
 * live Apple cursor out of Setting entities, and an honest down().
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import {
  up,
  down,
} from '../../../../src/database/migrations/20260920010000-add-sync-cursors';

type DatabaseInstance = BetterSqlite3.Database;

const TOKEN_KEY = 'appleSync.engine.historyToken';
const LAST_COMPLETED_KEY = 'appleSync.engine.lastSyncCompletedAt';
const CUTOVER_FLAG_KEY = 'appleSync.engine.cutoverResyncDone';

function createTestDatabase(): DatabaseInstance {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT,
      properties JSON,
      is_current INTEGER DEFAULT 1
    );
  `);
  return db;
}

function seedSetting(
  db: DatabaseInstance,
  key: string,
  value: unknown,
  isCurrent = 1,
  id?: string
): void {
  const entityId = id ?? key;
  db.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current)
     VALUES (?, 'Setting', ?, ?, ?)`
  ).run(entityId, key, JSON.stringify({ key, value }), isCurrent);
}

function settingExists(db: DatabaseInstance, key: string): boolean {
  const row = db
    .prepare(
      `SELECT id FROM entities WHERE type='Setting' AND json_extract(properties,'$.key') = ?`
    )
    .get(key) as { id: string } | undefined;
  return !!row;
}

describe('20260920010000-add-sync-cursors', () => {
  let db: DatabaseInstance;

  beforeEach(() => {
    db = createTestDatabase();
  });

  afterEach(() => {
    db.close();
  });

  it('creates sync_cursors keyed by source', async () => {
    await up(db);
    const row = db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type='table' AND name='sync_cursors'`
      )
      .get() as { name: string } | undefined;
    expect(row).toBeDefined();

    db.prepare(
      `INSERT INTO sync_cursors (source, token, last_completed_at, created_at, updated_at)
       VALUES ('outlook:a', 't1', NULL, 1, 1)`
    ).run();
    expect(() =>
      db
        .prepare(
          `INSERT INTO sync_cursors (source, token, last_completed_at, created_at, updated_at)
           VALUES ('outlook:a', 't2', NULL, 1, 1)`
        )
        .run()
    ).toThrow(/UNIQUE|PRIMARY/i);
  });

  it('carries the live Apple cursor over and removes the old settings', async () => {
    seedSetting(db, TOKEN_KEY, 'BASE64TOKEN==');
    seedSetting(db, LAST_COMPLETED_KEY, '2026-09-01T10:00:00.000Z');
    seedSetting(db, CUTOVER_FLAG_KEY, true);

    await up(db);

    const cursor = db
      .prepare(
        `SELECT source, token, last_completed_at FROM sync_cursors WHERE source='apple'`
      )
      .get() as
      | { source: string; token: string; last_completed_at: string | null }
      | undefined;
    expect(cursor).toBeDefined();
    expect(cursor!.token).toBe('BASE64TOKEN==');
    expect(cursor!.last_completed_at).toBe('2026-09-01T10:00:00.000Z');

    expect(settingExists(db, TOKEN_KEY)).toBe(false);
    expect(settingExists(db, LAST_COMPLETED_KEY)).toBe(false);
    // The cutover flag is NOT cursor state and must survive untouched.
    expect(settingExists(db, CUTOVER_FLAG_KEY)).toBe(true);
  });

  it('reads only the live Setting, ignoring a soft-deleted one', async () => {
    seedSetting(db, TOKEN_KEY, 'STALE-TOKEN', 0, TOKEN_KEY + ':stale'); // is_current = 0
    seedSetting(db, TOKEN_KEY, 'LIVE-TOKEN'); // is_current = 1
    await up(db);

    const cursor = db
      .prepare(`SELECT token FROM sync_cursors WHERE source='apple'`)
      .get() as { token: string } | undefined;
    expect(cursor?.token).toBe('LIVE-TOKEN');
  });

  it('seeds no row and does not throw when there is no token', async () => {
    await expect(up(db)).resolves.not.toThrow();
    const count = db
      .prepare(`SELECT COUNT(*) AS n FROM sync_cursors`)
      .get() as { n: number };
    expect(count.n).toBe(0);
  });

  it('ignores a null-valued token setting', async () => {
    seedSetting(db, TOKEN_KEY, null);
    await up(db);
    const count = db
      .prepare(`SELECT COUNT(*) AS n FROM sync_cursors`)
      .get() as { n: number };
    expect(count.n).toBe(0);
  });

  it('down() writes the token back to a Setting before dropping the table', async () => {
    seedSetting(db, TOKEN_KEY, 'BASE64TOKEN==');
    await up(db);
    await down(db);

    const table = db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type='table' AND name='sync_cursors'`
      )
      .get() as { name: string } | undefined;
    expect(table).toBeUndefined();

    const restored = db
      .prepare(
        `SELECT json_extract(properties,'$.value') AS value FROM entities
         WHERE type='Setting' AND json_extract(properties,'$.key') = ?`
      )
      .get(TOKEN_KEY) as { value: string } | undefined;
    expect(restored?.value).toBe('BASE64TOKEN==');
  });

  it('down() restores both the token and the last-completed timestamp', async () => {
    seedSetting(db, TOKEN_KEY, 'BASE64TOKEN==');
    seedSetting(db, LAST_COMPLETED_KEY, '2026-09-01T10:00:00.000Z');
    await up(db);
    await down(db);

    const read = (key: string) =>
      (
        db
          .prepare(
            `SELECT json_extract(properties,'$.value') AS value FROM entities
             WHERE type='Setting' AND json_extract(properties,'$.key') = ?`
          )
          .get(key) as { value: string } | undefined
      )?.value;

    expect(read(TOKEN_KEY)).toBe('BASE64TOKEN==');
    expect(read(LAST_COMPLETED_KEY)).toBe('2026-09-01T10:00:00.000Z');
  });
});
