/**
 * Migration Test: 20260710000000-add-contact-field-pins
 *
 * Story 52.5 (Phase A): verifies the per-field pin store migration creates
 * `contact_field_pins` with the PRIMARY KEY(entity_id, field), and that
 * down() fully drops it.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import {
  up,
  down,
} from '../../../../src/database/migrations/20260710000000-add-contact-field-pins';

type DatabaseInstance = BetterSqlite3.Database;

function createTestDatabase(): DatabaseInstance {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(`CREATE TABLE entities (id TEXT PRIMARY KEY);`);
  return db;
}

function tableExists(db: DatabaseInstance, name: string): boolean {
  const result = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name = ?`)
    .get(name) as { name: string } | undefined;
  return !!result;
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Migration: 20260710000000-add-contact-field-pins', () => {
  describe('up()', () => {
    it('creates the contact_field_pins table', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        expect(tableExists(db, 'contact_field_pins')).toBe(true);
      } finally {
        db.close();
      }
    });

    it('enforces PRIMARY KEY(entity_id, field): re-inserting the same pair without REPLACE throws', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        db.prepare(`INSERT INTO entities (id) VALUES ('e1')`).run();
        db.prepare(
          `INSERT INTO contact_field_pins (entity_id, field, value, pinned_at) VALUES (?, ?, ?, ?)`
        ).run('e1', 'company', '"Acme"', Date.now());

        expect(() =>
          db
            .prepare(
              `INSERT INTO contact_field_pins (entity_id, field, value, pinned_at) VALUES (?, ?, ?, ?)`
            )
            .run('e1', 'company', '"Other"', Date.now())
        ).toThrow();
      } finally {
        db.close();
      }
    });

    it('cascades delete when the parent entity is removed', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        db.prepare(`INSERT INTO entities (id) VALUES ('e1')`).run();
        db.prepare(
          `INSERT INTO contact_field_pins (entity_id, field, value, pinned_at) VALUES (?, ?, ?, ?)`
        ).run('e1', 'company', '"Acme"', Date.now());

        db.prepare(`DELETE FROM entities WHERE id = 'e1'`).run();

        const rows = db.prepare(`SELECT * FROM contact_field_pins`).all();
        expect(rows).toHaveLength(0);
      } finally {
        db.close();
      }
    });

    it('is idempotent when run twice', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        await expect(up(db)).resolves.not.toThrow();
        expect(tableExists(db, 'contact_field_pins')).toBe(true);
      } finally {
        db.close();
      }
    });
  });

  describe('down()', () => {
    it('drops the contact_field_pins table', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        expect(tableExists(db, 'contact_field_pins')).toBe(true);

        await down(db);
        expect(tableExists(db, 'contact_field_pins')).toBe(false);
      } finally {
        db.close();
      }
    });
  });
});
