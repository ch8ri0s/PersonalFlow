// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 54.0 AC8 — per-source cursor persistence. The isolation test is the
 * point: two sources must never see each other's cursor.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import { SyncCursorStore } from '../../../src/repositories/SyncCursorStore';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';

type DatabaseInstance = BetterSqlite3.Database;

function createDb(): DatabaseInstance {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE sync_cursors (
      source            TEXT PRIMARY KEY,
      token             TEXT,
      last_completed_at TEXT,
      created_at        INTEGER NOT NULL,
      updated_at        INTEGER NOT NULL
    )
  `);
  return db;
}

describe('SyncCursorStore', () => {
  let db: DatabaseInstance;
  let store: SyncCursorStore;

  beforeEach(() => {
    db = createDb();
    store = new SyncCursorStore(db as unknown as IDatabaseAccess);
  });

  afterEach(() => {
    db.close();
  });

  it('returns null for a source that has never synced', () => {
    expect(store.load('apple')).toBeNull();
    expect(store.loadLastCompletedAt('apple')).toBeNull();
  });

  it('round-trips a cursor and stamps a completion time', () => {
    store.save('apple', 'TOKEN-1');
    expect(store.load('apple')).toBe('TOKEN-1');
    expect(store.loadLastCompletedAt('apple')).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('overwrites the cursor for the same source', () => {
    store.save('apple', 'TOKEN-1');
    store.save('apple', 'TOKEN-2');
    expect(store.load('apple')).toBe('TOKEN-2');
  });

  it('keeps two sources completely isolated', () => {
    store.save('outlook:acct-a', 'A-TOKEN');
    store.save('outlook:acct-b', 'B-TOKEN');

    expect(store.load('outlook:acct-a')).toBe('A-TOKEN');
    expect(store.load('outlook:acct-b')).toBe('B-TOKEN');

    store.clear('outlook:acct-a');
    expect(store.load('outlook:acct-a')).toBeNull();
    expect(store.load('outlook:acct-b')).toBe('B-TOKEN');
  });

  it('clear() on an unknown source is a no-op, not an error', () => {
    expect(() => store.clear('never-synced')).not.toThrow();
  });

  // Regression: clear() used to DELETE the whole row, taking
  // last_completed_at with it -- the health readout then reported "never
  // synced" for a connector that had, in fact, synced successfully
  // (Story 53.6 Patch J's marker). clear() must null only the token.
  it('clear() nulls the token but preserves the last-completed-at marker', () => {
    store.save('apple', 'TOKEN-1');
    const completedAt = store.loadLastCompletedAt('apple');
    expect(completedAt).not.toBeNull();

    store.clear('apple');

    expect(store.load('apple')).toBeNull();
    expect(store.loadLastCompletedAt('apple')).toBe(completedAt);
  });
});
