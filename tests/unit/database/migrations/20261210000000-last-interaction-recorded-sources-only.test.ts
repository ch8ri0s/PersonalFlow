// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration Test: 20261210000000-last-interaction-recorded-sources-only
 * (Story 89.5, FR-L11).
 *
 * up() recomputes `entities.last_interaction_at` / `last_interaction_type`
 * from non-hidden `contact_interactions` rows only (null where none), for
 * current and soft-deleted contacts alike, and leaves every interaction row
 * in place. down() is a no-op.
 */
import { describe, it, expect, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3Ciphers from 'better-sqlite3-multiple-ciphers';
import {
  up,
  down,
} from '../../../../src/database/migrations/20261210000000-last-interaction-recorded-sources-only';
import { HIDDEN_SOURCES } from '../../../../src/shared/hiddenSources';

type DatabaseInstance = BetterSqlite3Ciphers.Database;

function createTestDatabase(): DatabaseInstance {
  const db = new Database(':memory:') as unknown as DatabaseInstance;
  db.exec(`
    CREATE TABLE entities (
      id TEXT PRIMARY KEY,
      is_current INTEGER NOT NULL DEFAULT 1,
      deleted_at TEXT,
      last_interaction_at TEXT,
      last_interaction_type TEXT
    );
    CREATE TABLE contact_interactions (
      id               TEXT PRIMARY KEY,
      contact_id       TEXT NOT NULL,
      source           TEXT NOT NULL,
      interaction_type TEXT NOT NULL,
      occurred_at      TEXT NOT NULL,
      source_ref       TEXT NOT NULL
    );
  `);
  return db;
}

function contact(
  db: DatabaseInstance,
  id: string,
  options: { isCurrent?: number; at?: string | null; type?: string | null } = {}
): void {
  db.prepare(
    `INSERT INTO entities (id, is_current, last_interaction_at, last_interaction_type)
     VALUES (?, ?, ?, ?)`
  ).run(id, options.isCurrent ?? 1, options.at ?? null, options.type ?? null);
}

function interaction(
  db: DatabaseInstance,
  row: { id: string; contact: string; source: string; type: string; at: string }
): void {
  db.prepare(
    `INSERT INTO contact_interactions
       (id, contact_id, source, interaction_type, occurred_at, source_ref)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(row.id, row.contact, row.source, row.type, row.at, `ref-${row.id}`);
}

function last(db: DatabaseInstance, id: string) {
  return db
    .prepare(
      'SELECT last_interaction_at, last_interaction_type FROM entities WHERE id = ?'
    )
    .get(id);
}

const NONE = { last_interaction_at: null, last_interaction_type: null };

describe('Migration: 20261210000000-last-interaction-recorded-sources-only', () => {
  it('only hidden rows → both columns null', () => {
    const db = createTestDatabase();
    try {
      contact(db, 'c1', { at: '2026-06-01T00:00:00.000Z', type: 'meeting' });
      interaction(db, {
        id: 'g',
        contact: 'c1',
        source: 'gmail',
        type: 'email',
        at: '2026-05-01T00:00:00.000Z',
      });
      interaction(db, {
        id: 'k',
        contact: 'c1',
        source: 'calendar',
        type: 'meeting',
        at: '2026-06-01T00:00:00.000Z',
      });
      up(db);
      expect(last(db, 'c1')).toEqual(NONE);
    } finally {
      db.close();
    }
  });

  it('mixed → the newest non-hidden row, with the 55.5 tie-break', () => {
    const db = createTestDatabase();
    try {
      contact(db, 'c1', { at: '2026-09-01T00:00:00.000Z', type: 'email' });
      interaction(db, {
        id: 'g',
        contact: 'c1',
        source: 'gmail',
        type: 'email',
        at: '2026-09-01T00:00:00.000Z',
      });
      interaction(db, {
        id: 'a-old',
        contact: 'c1',
        source: 'agent',
        type: 'email',
        at: '2026-01-01T00:00:00.000Z',
      });
      interaction(db, {
        id: 'a-1',
        contact: 'c1',
        source: 'agent',
        type: 'call',
        at: '2026-03-01T00:00:00.000Z',
      });
      interaction(db, {
        id: 'a-2',
        contact: 'c1',
        source: 'agent',
        type: 'meeting',
        at: '2026-03-01T00:00:00.000Z',
      });
      up(db);
      // Same occurred_at and source: `id DESC` picks a-2.
      expect(last(db, 'c1')).toEqual({
        last_interaction_at: '2026-03-01T00:00:00.000Z',
        last_interaction_type: 'meeting',
      });
    } finally {
      db.close();
    }
  });

  it('no rows → stays null; a stale value with no rows is cleared', () => {
    const db = createTestDatabase();
    try {
      contact(db, 'never');
      contact(db, 'stale', { at: '2026-02-01T00:00:00.000Z', type: 'email' });
      up(db);
      expect(last(db, 'never')).toEqual(NONE);
      expect(last(db, 'stale')).toEqual(NONE);
    } finally {
      db.close();
    }
  });

  it('a soft-deleted contact with a gmail row and a stale value is recomputed to null', () => {
    const db = createTestDatabase();
    try {
      contact(db, 'gone', {
        isCurrent: 0,
        at: '2026-04-01T00:00:00.000Z',
        type: 'email',
      });
      interaction(db, {
        id: 'g',
        contact: 'gone',
        source: 'gmail',
        type: 'email',
        at: '2026-04-01T00:00:00.000Z',
      });
      up(db);
      expect(last(db, 'gone')).toEqual(NONE);
    } finally {
      db.close();
    }
  });

  it('a contact whose column is null but has an agent row gets it', () => {
    const db = createTestDatabase();
    try {
      contact(db, 'c1');
      interaction(db, {
        id: 'a',
        contact: 'c1',
        source: 'agent',
        type: 'email',
        at: '2026-03-01T00:00:00.000Z',
      });
      up(db);
      expect(last(db, 'c1')).toEqual({
        last_interaction_at: '2026-03-01T00:00:00.000Z',
        last_interaction_type: 'email',
      });
    } finally {
      db.close();
    }
  });

  it('keeps every interaction row (history) and down() is a no-op', () => {
    const db = createTestDatabase();
    try {
      contact(db, 'c1', { at: '2026-04-01T00:00:00.000Z', type: 'email' });
      interaction(db, {
        id: 'g',
        contact: 'c1',
        source: 'gmail',
        type: 'email',
        at: '2026-04-01T00:00:00.000Z',
      });
      up(db);
      down(db);
      expect(
        db.prepare('SELECT COUNT(*) AS n FROM contact_interactions').get()
      ).toEqual({ n: 1 });
      expect(last(db, 'c1')).toEqual(NONE);
    } finally {
      db.close();
    }
  });

  it('excludes every source on the live HIDDEN_SOURCES list (snapshot in sync)', () => {
    const db = createTestDatabase();
    try {
      contact(db, 'c1', { at: '2026-12-01T00:00:00.000Z', type: 'email' });
      for (const source of HIDDEN_SOURCES) {
        interaction(db, {
          id: source,
          contact: 'c1',
          source,
          type: 'email',
          at: '2026-12-01T00:00:00.000Z',
        });
      }
      up(db);
      expect(last(db, 'c1')).toEqual(NONE);
    } finally {
      db.close();
    }
  });
});
