// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration Test: 20261125120000-add-contact-blocking-key-values
 *
 * DW-340: one child row per (contact, kind, normalised value), a candidate
 * index on (kind, value), FK cascade, idempotent and reversible.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import {
  up,
  down,
} from '../../../../src/database/migrations/20261125120000-add-contact-blocking-key-values';

function createDb(): Database.Database {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(`CREATE TABLE entities (id TEXT PRIMARY KEY, type TEXT NOT NULL);`);
  db.prepare(`INSERT INTO entities (id, type) VALUES ('c1', 'Contact')`).run();
  return db;
}

const insertValue = (
  db: Database.Database,
  kind: string,
  value: string,
  id = 'c1'
) =>
  db
    .prepare(
      `INSERT INTO contact_blocking_key_values (entity_id, kind, value)
       VALUES (?, ?, ?)`
    )
    .run(id, kind, value);

const count = (db: Database.Database) =>
  (
    db
      .prepare(`SELECT COUNT(*) AS c FROM contact_blocking_key_values`)
      .get() as { c: number }
  ).c;

describe('20261125120000-add-contact-blocking-key-values', () => {
  let db: Database.Database;
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    db = createDb();
  });
  afterEach(() => {
    db.close();
    vi.restoreAllMocks();
  });

  it('creates the table with its columns and the (kind, value) index', () => {
    up(db);
    const cols = (
      db.prepare(`PRAGMA table_info(contact_blocking_key_values)`).all() as {
        name: string;
        pk: number;
      }[]
    ).map((c) => [c.name, c.pk]);
    expect(cols).toEqual([
      ['entity_id', 1],
      ['kind', 2],
      ['value', 3],
    ]);
    const indexCols = (
      db.prepare(`PRAGMA index_info(idx_cbkv_kind_value)`).all() as {
        name: string;
      }[]
    ).map((c) => c.name);
    expect(indexCols).toEqual(['kind', 'value']);
  });

  it('keeps one row per (entity, kind, value) and rejects unknown kinds', () => {
    up(db);
    insertValue(db, 'email', 'a@y.ch');
    insertValue(db, 'email', 'b@y.ch');
    insertValue(db, 'phone', 'a@y.ch');
    expect(() => insertValue(db, 'email', 'a@y.ch')).toThrow(/UNIQUE/);
    expect(() => insertValue(db, 'name', 'x')).toThrow(/CHECK/);
    expect(count(db)).toBe(3);
  });

  it('cascades a hard-deleted contact and rejects an unknown entity', () => {
    up(db);
    insertValue(db, 'email', 'a@y.ch');
    expect(() => insertValue(db, 'email', 'x@y.ch', 'ghost')).toThrow(
      /FOREIGN KEY/
    );
    db.prepare(`DELETE FROM entities WHERE id = 'c1'`).run();
    expect(count(db)).toBe(0);
  });

  it('is idempotent and keeps existing rows on a re-run', () => {
    up(db);
    insertValue(db, 'email', 'a@y.ch');
    expect(() => up(db)).not.toThrow();
    expect(count(db)).toBe(1);
  });

  it('down() drops the table and its index', () => {
    up(db);
    down(db);
    const names = db
      .prepare(
        `SELECT name FROM sqlite_master
          WHERE name IN ('contact_blocking_key_values', 'idx_cbkv_kind_value')`
      )
      .all();
    expect(names).toEqual([]);
  });
});
