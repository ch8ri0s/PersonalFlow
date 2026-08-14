// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration Test: 20260713010000-add-contact-interactions (Story 55.4).
 * Verifies the `contact_interactions` table shape (source_ref NOT NULL), the
 * UNIQUE dedup index that backs `ON CONFLICT … DO NOTHING`, the latest-lookup
 * index, idempotent up(), and a clean down().
 */
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3Ciphers from 'better-sqlite3-multiple-ciphers';
import {
  up,
  down,
} from '../../../../src/database/migrations/20260713010000-add-contact-interactions';

type DatabaseInstance = BetterSqlite3Ciphers.Database;

function createTestDatabase(): DatabaseInstance {
  const db = new Database(':memory:') as unknown as DatabaseInstance;
  db.exec(`CREATE TABLE entities (id TEXT PRIMARY KEY);`);
  db.prepare(`INSERT INTO entities (id) VALUES ('c1')`).run();
  return db;
}

function tableExists(db: DatabaseInstance, name: string): boolean {
  return (
    db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`
      )
      .get(name) !== undefined
  );
}

function insertInteraction(
  db: DatabaseInstance,
  opts: { id: string; sourceRef: string | null; occurredAt?: string }
): void {
  db.prepare(
    `INSERT INTO contact_interactions
       (id, contact_id, source, interaction_type, occurred_at, source_ref)
     VALUES (?, 'c1', 'gmail', 'email', ?, ?)`
  ).run(opts.id, opts.occurredAt ?? '2026-06-01T00:00:00.000Z', opts.sourceRef);
}

afterEach(() => vi.restoreAllMocks());

describe('Migration: 20260713010000-add-contact-interactions', () => {
  it('up() creates the table with source_ref NOT NULL', async () => {
    const db = createTestDatabase();
    try {
      await up(db);
      expect(tableExists(db, 'contact_interactions')).toBe(true);

      // source_ref is NOT NULL — a NULL ref (no provenance) is rejected.
      expect(() => insertInteraction(db, { id: 'i1', sourceRef: null })).toThrow(
        /NOT NULL/
      );
      insertInteraction(db, { id: 'i2', sourceRef: 'msg-1' });
    } finally {
      db.close();
    }
  });

  it('the UNIQUE (contact_id, source, source_ref) index enforces dedup and backs ON CONFLICT DO NOTHING', async () => {
    const db = createTestDatabase();
    try {
      await up(db);
      insertInteraction(db, { id: 'i1', sourceRef: 'msg-1' });

      // A plain re-insert of the same natural key violates the UNIQUE index...
      expect(() =>
        insertInteraction(db, {
          id: 'i2',
          sourceRef: 'msg-1',
          occurredAt: '2026-09-09T00:00:00.000Z',
        })
      ).toThrow(/UNIQUE/);

      // ...and the production ON CONFLICT form is a silent no-op that never
      // moves the first-seen timestamp.
      db.prepare(
        `INSERT INTO contact_interactions
           (id, contact_id, source, interaction_type, occurred_at, source_ref)
         VALUES ('i3', 'c1', 'gmail', 'email', '2026-09-09T00:00:00.000Z', 'msg-1')
         ON CONFLICT (contact_id, source, source_ref) DO NOTHING`
      ).run();

      const rows = db
        .prepare('SELECT id, occurred_at FROM contact_interactions')
        .all() as Array<{ id: string; occurred_at: string }>;
      expect(rows).toEqual([
        { id: 'i1', occurred_at: '2026-06-01T00:00:00.000Z' },
      ]);

      // A DIFFERENT source_ref is a distinct interaction.
      insertInteraction(db, { id: 'i4', sourceRef: 'msg-2' });
      expect(
        (
          db
            .prepare('SELECT COUNT(*) AS n FROM contact_interactions')
            .get() as { n: number }
        ).n
      ).toBe(2);
    } finally {
      db.close();
    }
  });

  it('creates both indexes (dedup UNIQUE + latest-per-contact)', async () => {
    const db = createTestDatabase();
    try {
      await up(db);
      const indexes = (
        db
          .prepare(`PRAGMA index_list(contact_interactions)`)
          .all() as Array<{ name: string; unique: number }>
      ).filter((r) => !r.name.startsWith('sqlite_'));
      const byName = new Map(indexes.map((r) => [r.name, r]));
      expect(byName.get('idx_contact_interactions_dedup')?.unique).toBe(1);
      expect(byName.get('idx_contact_interactions_latest')?.unique).toBe(0);
    } finally {
      db.close();
    }
  });

  it('up() is idempotent (IF NOT EXISTS)', async () => {
    const db = createTestDatabase();
    try {
      await up(db);
      insertInteraction(db, { id: 'i1', sourceRef: 'msg-1' });
      await expect(up(db)).resolves.not.toThrow();
      // The second run did not recreate/clear the table.
      expect(
        (
          db
            .prepare('SELECT COUNT(*) AS n FROM contact_interactions')
            .get() as { n: number }
        ).n
      ).toBe(1);
    } finally {
      db.close();
    }
  });

  it('down() drops the table and its indexes', async () => {
    const db = createTestDatabase();
    try {
      await up(db);
      await down(db);
      expect(tableExists(db, 'contact_interactions')).toBe(false);
      const indexRows = db
        .prepare(
          `SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_contact_interactions%'`
        )
        .all();
      expect(indexRows).toEqual([]);
    } finally {
      db.close();
    }
  });
});
