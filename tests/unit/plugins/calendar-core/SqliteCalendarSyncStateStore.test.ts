// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for SqliteCalendarSyncStateStore — the production impl of
 * CalendarSyncStateStore backed by the `calendar_sync_state` table.
 *
 * Uses a real in-memory better-sqlite3 database so we cover the actual
 * CHECK constraints and JSON round-trip of the cursor payload.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import { SqliteCalendarSyncStateStore } from '../../../../src/plugins/calendar-core/SqliteCalendarSyncStateStore';
import type { SyncCursor } from '../../../../src/plugins/calendar-core/types';

type DB = BetterSqlite3.Database;

function createTestDatabase(): DB {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');

  // Minimal `integrations` table stub so the FK on calendar_sync_state
  // has something to reference — we don't need the full CHECK here.
  db.exec(`
    CREATE TABLE integrations (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL
    );
  `);
  db.prepare(`INSERT INTO integrations (id, provider) VALUES (?, ?)`).run(
    'acct-1',
    'google-calendar'
  );

  // Same shape as migration 20260417000000.
  db.exec(`
    CREATE TABLE calendar_sync_state (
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
  `);
  return db;
}

describe('SqliteCalendarSyncStateStore', () => {
  let db: DB;
  let store: SqliteCalendarSyncStateStore;

  beforeEach(() => {
    db = createTestDatabase();
    store = new SqliteCalendarSyncStateStore(db);
  });

  describe('getCursor', () => {
    it('returns null when no row exists yet', async () => {
      const result = await store.getCursor('acct-1', 'cal-primary');
      expect(result).toBeNull();
    });

    it('returns null when a row exists but cursor_kind is null', async () => {
      db.prepare(
        `INSERT INTO calendar_sync_state
           (account_id, calendar_external_id, cursor_kind, cursor_data)
         VALUES (?, ?, NULL, NULL)`
      ).run('acct-1', 'cal-primary');
      const result = await store.getCursor('acct-1', 'cal-primary');
      expect(result).toBeNull();
    });

    it('round-trips a google-sync-token cursor', async () => {
      const cursor: SyncCursor = {
        kind: 'google-sync-token',
        token: 'CAIAAhDGABgB',
      };
      await store.saveCursor('acct-1', 'cal-primary', cursor);
      const loaded = await store.getCursor('acct-1', 'cal-primary');
      expect(loaded).toEqual(cursor);
    });

    it('round-trips a caldav-ctag cursor with etags map', async () => {
      const cursor: SyncCursor = {
        kind: 'caldav-ctag',
        ctag: 'abc-123',
        etags: { '/ev/1.ics': 'e1', '/ev/2.ics': 'e2' },
      };
      await store.saveCursor('acct-1', 'cal-primary', cursor);
      const loaded = await store.getCursor('acct-1', 'cal-primary');
      expect(loaded).toEqual(cursor);
    });
  });

  describe('saveCursor', () => {
    it('inserts a new row on first save and resets failure counters', async () => {
      // Pre-existing failure state
      db.prepare(
        `INSERT INTO calendar_sync_state
           (account_id, calendar_external_id, last_error, consecutive_failures)
         VALUES (?, ?, ?, ?)`
      ).run('acct-1', 'cal-primary', 'boom', 3);

      await store.saveCursor('acct-1', 'cal-primary', {
        kind: 'google-sync-token',
        token: 't1',
      });

      const row = db
        .prepare(
          `SELECT last_error, consecutive_failures, last_sync_at
             FROM calendar_sync_state
             WHERE account_id = ? AND calendar_external_id = ?`
        )
        .get('acct-1', 'cal-primary') as {
        last_error: string | null;
        consecutive_failures: number;
        last_sync_at: string | null;
      };
      expect(row.last_error).toBeNull();
      expect(row.consecutive_failures).toBe(0);
      expect(row.last_sync_at).not.toBeNull();
    });

    it('overwrites the cursor on subsequent saves for the same key', async () => {
      await store.saveCursor('acct-1', 'cal-primary', {
        kind: 'google-sync-token',
        token: 'old',
      });
      await store.saveCursor('acct-1', 'cal-primary', {
        kind: 'google-sync-token',
        token: 'new',
      });
      const loaded = await store.getCursor('acct-1', 'cal-primary');
      expect(loaded).toEqual({ kind: 'google-sync-token', token: 'new' });

      const rowCount = db
        .prepare(
          `SELECT COUNT(*) AS n FROM calendar_sync_state WHERE account_id = ?`
        )
        .get('acct-1') as { n: number };
      expect(rowCount.n).toBe(1);
    });
  });

  describe('recordFailure', () => {
    it('creates a row with consecutive_failures=1 on first failure', async () => {
      await store.recordFailure('acct-1', 'cal-primary', 'network error');
      const row = db
        .prepare(
          `SELECT last_error, consecutive_failures, cursor_kind, cursor_data
             FROM calendar_sync_state
             WHERE account_id = ? AND calendar_external_id = ?`
        )
        .get('acct-1', 'cal-primary') as {
        last_error: string;
        consecutive_failures: number;
        cursor_kind: string | null;
        cursor_data: string | null;
      };
      expect(row.last_error).toBe('network error');
      expect(row.consecutive_failures).toBe(1);
      expect(row.cursor_kind).toBeNull();
      expect(row.cursor_data).toBeNull();
    });

    it('increments consecutive_failures on subsequent failures without touching the cursor', async () => {
      await store.saveCursor('acct-1', 'cal-primary', {
        kind: 'google-sync-token',
        token: 'keep-me',
      });
      await store.recordFailure('acct-1', 'cal-primary', 'fail 1');
      await store.recordFailure('acct-1', 'cal-primary', 'fail 2');

      const row = db
        .prepare(
          `SELECT last_error, consecutive_failures, cursor_kind, cursor_data
             FROM calendar_sync_state
             WHERE account_id = ? AND calendar_external_id = ?`
        )
        .get('acct-1', 'cal-primary') as {
        last_error: string;
        consecutive_failures: number;
        cursor_kind: string;
        cursor_data: string;
      };
      expect(row.last_error).toBe('fail 2');
      expect(row.consecutive_failures).toBe(2);
      expect(row.cursor_kind).toBe('google-sync-token');
      // Cursor payload must remain intact so the next retry uses the
      // last-known-good token.
      expect(JSON.parse(row.cursor_data)).toEqual({
        kind: 'google-sync-token',
        token: 'keep-me',
      });
    });
  });

  describe('getLastSyncAt', () => {
    it('returns null when the account has never synced', async () => {
      expect(await store.getLastSyncAt('acct-1')).toBeNull();
    });

    it('returns a timestamp after a successful cursor save', async () => {
      await store.saveCursor('acct-1', 'cal-primary', {
        kind: 'google-sync-token',
        token: 't1',
      });
      expect(await store.getLastSyncAt('acct-1')).not.toBeNull();
    });

    it("returns the most recent sync across the account's calendars", async () => {
      db.prepare(
        `INSERT INTO calendar_sync_state
           (account_id, calendar_external_id, last_sync_at)
         VALUES (?, ?, ?)`
      ).run('acct-1', 'cal-a', '2026-05-01T10:00:00Z');
      db.prepare(
        `INSERT INTO calendar_sync_state
           (account_id, calendar_external_id, last_sync_at)
         VALUES (?, ?, ?)`
      ).run('acct-1', 'cal-b', '2026-06-15T09:00:00Z');
      expect(await store.getLastSyncAt('acct-1')).toBe('2026-06-15T09:00:00Z');
    });

    it('ignores rows whose last_sync_at is null', async () => {
      db.prepare(
        `INSERT INTO calendar_sync_state
           (account_id, calendar_external_id, last_sync_at)
         VALUES (?, ?, NULL)`
      ).run('acct-1', 'cal-x');
      expect(await store.getLastSyncAt('acct-1')).toBeNull();
    });
  });
});
