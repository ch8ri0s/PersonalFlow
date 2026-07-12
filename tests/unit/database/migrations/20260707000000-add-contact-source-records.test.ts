/**
 * Migration Test: 20260707000000-add-contact-source-records
 *
 * Story 52.1 (Phase A): verifies the raw source-record layer migration
 * creates `contact_source_records` with the UNIQUE(connector, remote_id)
 * constraint and its supporting indexes, and that down() fully drops it.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import {
  up,
  down,
} from '../../../../src/database/migrations/20260707000000-add-contact-source-records';
import { KG_SCHEMA } from '../../../setup/testSchema';

type DatabaseInstance = BetterSqlite3.Database;

function createTestDatabase(): DatabaseInstance {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(KG_SCHEMA);
  return db;
}

function tableExists(db: DatabaseInstance, name: string): boolean {
  const result = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name = ?`)
    .get(name) as { name: string } | undefined;
  return !!result;
}

function indexExists(db: DatabaseInstance, name: string): boolean {
  const result = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='index' AND name = ?`)
    .get(name) as { name: string } | undefined;
  return !!result;
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Migration: 20260707000000-add-contact-source-records', () => {
  describe('up()', () => {
    it('creates the contact_source_records table', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        expect(tableExists(db, 'contact_source_records')).toBe(true);
      } finally {
        db.close();
      }
    });

    it('creates the supporting indexes', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        expect(indexExists(db, 'idx_contact_source_records_entity')).toBe(true);
        expect(indexExists(db, 'idx_contact_source_records_conn_remote')).toBe(
          true
        );
      } finally {
        db.close();
      }
    });

    it('enforces UNIQUE(connector, remote_id)', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        db.prepare(
          "INSERT INTO entities VALUES ('e1', 'Contact', 'Jane', '{}', NULL, 1.0, NULL, NULL, 1, 0, '', NULL, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL, NULL, NULL)"
        ).run();

        const insert = db.prepare(`
          INSERT INTO contact_source_records
            (id, entity_id, connector, remote_id, payload, provenance, observed_at, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        const now = Date.now();
        insert.run(
          'r1',
          'e1',
          'linkedin',
          'remote-1',
          '{}',
          '{}',
          now,
          now,
          now
        );

        expect(() =>
          insert.run(
            'r2',
            'e1',
            'linkedin',
            'remote-1',
            '{}',
            '{}',
            now,
            now,
            now
          )
        ).toThrow();
      } finally {
        db.close();
      }
    });

    it('cascades delete from entities to contact_source_records', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        db.prepare(
          "INSERT INTO entities VALUES ('e1', 'Contact', 'Jane', '{}', NULL, 1.0, NULL, NULL, 1, 0, '', NULL, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL, NULL, NULL)"
        ).run();
        const now = Date.now();
        db.prepare(
          `
          INSERT INTO contact_source_records
            (id, entity_id, connector, remote_id, payload, provenance, observed_at, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `
        ).run('r1', 'e1', 'linkedin', 'remote-1', '{}', '{}', now, now, now);

        db.prepare("DELETE FROM entities WHERE id = 'e1'").run();

        const rows = db.prepare('SELECT * FROM contact_source_records').all();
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
        expect(tableExists(db, 'contact_source_records')).toBe(true);
      } finally {
        db.close();
      }
    });
  });

  describe('down()', () => {
    it('drops the contact_source_records table', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        expect(tableExists(db, 'contact_source_records')).toBe(true);

        await down(db);
        expect(tableExists(db, 'contact_source_records')).toBe(false);
      } finally {
        db.close();
      }
    });
  });
});
