// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration Test: 20260920000000-add-source-to-contact-source-records
 *
 * Story 54.0 AC1/AC2: verifies the table rebuild adds `source`, swaps the
 * uniqueness constraint to (source, remote_id), backfills source = connector,
 * and that the backfill provably cannot violate the new constraint.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import {
  up,
  down,
} from '../../../../src/database/migrations/20260920000000-add-source-to-contact-source-records';

type DatabaseInstance = BetterSqlite3.Database;

function createTestDatabase(): DatabaseInstance {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT,
      properties JSON,
      is_current INTEGER DEFAULT 1
    );
    CREATE TABLE contact_source_records (
      id           TEXT PRIMARY KEY,
      entity_id    TEXT NOT NULL,
      connector    TEXT NOT NULL,
      remote_id    TEXT,
      payload      TEXT NOT NULL,
      provenance   TEXT NOT NULL,
      observed_at  INTEGER NOT NULL,
      created_at   INTEGER NOT NULL,
      updated_at   INTEGER NOT NULL,
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE,
      UNIQUE (connector, remote_id)
    );
    CREATE INDEX idx_contact_source_records_entity
      ON contact_source_records(entity_id);
    CREATE INDEX idx_contact_source_records_conn_remote
      ON contact_source_records(connector, remote_id);
  `);
  return db;
}

function seedEntity(db: DatabaseInstance, id: string): void {
  db.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current) VALUES (?, 'Contact', ?, '{}', 1)`
  ).run(id, id);
}

function seedRecord(
  db: DatabaseInstance,
  opts: {
    id: string;
    entityId: string;
    connector: string;
    remoteId: string | null;
  }
): void {
  db.prepare(
    `INSERT INTO contact_source_records
       (id, entity_id, connector, remote_id, payload, provenance, observed_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, '{"a":1}', '{}', 1, 1, 1)`
  ).run(opts.id, opts.entityId, opts.connector, opts.remoteId);
}

function columnNames(db: DatabaseInstance, table: string): string[] {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{
    name: string;
  }>;
  return rows.map((r) => r.name);
}

function indexExists(db: DatabaseInstance, name: string): boolean {
  const row = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='index' AND name = ?`)
    .get(name) as { name: string } | undefined;
  return !!row;
}

describe('20260920000000-add-source-to-contact-source-records', () => {
  let db: DatabaseInstance;

  beforeEach(() => {
    db = createTestDatabase();
    seedEntity(db, 'e1');
    seedEntity(db, 'e2');
  });

  afterEach(() => {
    db.close();
  });

  it('adds source and backfills it from connector for every row', async () => {
    seedRecord(db, {
      id: 'r1',
      entityId: 'e1',
      connector: 'apple',
      remoteId: 'a1',
    });
    seedRecord(db, {
      id: 'r2',
      entityId: 'e2',
      connector: 'linkedin',
      remoteId: 'l1',
    });
    seedRecord(db, {
      id: 'r3',
      entityId: 'e1',
      connector: 'unknown',
      remoteId: null,
    });

    await up(db);

    expect(columnNames(db, 'contact_source_records')).toContain('source');
    const rows = db
      .prepare(
        `SELECT id, connector, source FROM contact_source_records ORDER BY id`
      )
      .all() as Array<{ id: string; connector: string; source: string }>;
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.source).toBe(row.connector);
    }
  });

  it('cannot violate the new constraint on a database at the old constraint limit', async () => {
    // Same remote_id under two different connectors — legal before, and must
    // stay legal after, because (source, remote_id) is byte-identical to the
    // old (connector, remote_id) once source = connector.
    seedRecord(db, {
      id: 'r1',
      entityId: 'e1',
      connector: 'apple',
      remoteId: 'shared',
    });
    seedRecord(db, {
      id: 'r2',
      entityId: 'e2',
      connector: 'gmail',
      remoteId: 'shared',
    });

    await expect(up(db)).resolves.not.toThrow();
    const count = db
      .prepare(`SELECT COUNT(*) AS n FROM contact_source_records`)
      .get() as { n: number };
    expect(count.n).toBe(2);
  });

  it('keys uniqueness on (source, remote_id) after migrating', async () => {
    seedRecord(db, {
      id: 'r1',
      entityId: 'e1',
      connector: 'apple',
      remoteId: 'x',
    });
    await up(db);

    // Same remote_id under a DIFFERENT source is now allowed.
    expect(() =>
      db
        .prepare(
          `INSERT INTO contact_source_records
             (id, entity_id, connector, source, remote_id, payload, provenance, observed_at, created_at, updated_at)
           VALUES ('r2','e2','outlook','outlook:acct-b','x','{}','{}',1,1,1)`
        )
        .run()
    ).not.toThrow();

    // A duplicate within one source is rejected.
    expect(() =>
      db
        .prepare(
          `INSERT INTO contact_source_records
             (id, entity_id, connector, source, remote_id, payload, provenance, observed_at, created_at, updated_at)
           VALUES ('r3','e1','apple','apple','x','{}','{}',1,1,1)`
        )
        .run()
    ).toThrow(/UNIQUE/i);
  });

  it('preserves NULL remote_id rows as mutually non-colliding', async () => {
    seedRecord(db, {
      id: 'r1',
      entityId: 'e1',
      connector: 'apple',
      remoteId: null,
    });
    seedRecord(db, {
      id: 'r2',
      entityId: 'e2',
      connector: 'apple',
      remoteId: null,
    });
    await expect(up(db)).resolves.not.toThrow();
    const count = db
      .prepare(`SELECT COUNT(*) AS n FROM contact_source_records`)
      .get() as { n: number };
    expect(count.n).toBe(2);
  });

  it('recreates both supporting indexes', async () => {
    await up(db);
    expect(indexExists(db, 'idx_contact_source_records_entity')).toBe(true);
    expect(indexExists(db, 'idx_contact_source_records_conn_remote')).toBe(
      true
    );
  });

  it('down() drops source and restores the connector-keyed constraint', async () => {
    seedRecord(db, {
      id: 'r1',
      entityId: 'e1',
      connector: 'apple',
      remoteId: 'x',
    });
    await up(db);
    await down(db);

    expect(columnNames(db, 'contact_source_records')).not.toContain('source');
    expect(() =>
      db
        .prepare(
          `INSERT INTO contact_source_records
             (id, entity_id, connector, remote_id, payload, provenance, observed_at, created_at, updated_at)
           VALUES ('r9','e2','apple','x','{}','{}',1,1,1)`
        )
        .run()
    ).toThrow(/UNIQUE/i);
  });
});
