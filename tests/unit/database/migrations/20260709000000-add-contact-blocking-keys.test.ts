/**
 * Migration Test: 20260709000000-add-contact-blocking-keys
 *
 * Story 52.3 (Phase B): verifies the indexed blocking-keys migration
 * creates `contact_blocking_keys` with its five per-key indexes, and that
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
} from '../../../../src/database/migrations/20260709000000-add-contact-blocking-keys';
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

const EXPECTED_INDEXES = [
  'idx_cbk_email_norm',
  'idx_cbk_phone_e164',
  'idx_cbk_name_dm',
  'idx_cbk_company_domain',
  'idx_cbk_linkedin_url_norm',
];

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Migration: 20260709000000-add-contact-blocking-keys', () => {
  describe('up()', () => {
    it('creates the contact_blocking_keys table', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        expect(tableExists(db, 'contact_blocking_keys')).toBe(true);
      } finally {
        db.close();
      }
    });

    it('creates the five supporting indexes', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        for (const indexName of EXPECTED_INDEXES) {
          expect(indexExists(db, indexName)).toBe(true);
        }
      } finally {
        db.close();
      }
    });

    it('reports each index in PRAGMA index_list for the table', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        const indexes = db
          .prepare(`PRAGMA index_list(contact_blocking_keys)`)
          .all() as Array<{ name: string }>;
        const names = indexes.map((idx) => idx.name);
        for (const indexName of EXPECTED_INDEXES) {
          expect(names).toContain(indexName);
        }
      } finally {
        db.close();
      }
    });

    it('cascades entity deletion to remove the blocking-key row', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        const now = new Date().toISOString();
        db.prepare(
          `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
           VALUES ('e1', 'Contact', 'Test', '{}', 1, ?, ?)`
        ).run(now, now);
        db.prepare(
          `INSERT INTO contact_blocking_keys (entity_id, email_norm, updated_at)
           VALUES ('e1', 'test@example.com', ?)`
        ).run(Date.now());

        db.prepare(`DELETE FROM entities WHERE id = 'e1'`).run();

        const row = db
          .prepare(`SELECT * FROM contact_blocking_keys WHERE entity_id = 'e1'`)
          .get();
        expect(row).toBeUndefined();
      } finally {
        db.close();
      }
    });

    it('is idempotent when run twice', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        await expect(up(db)).resolves.not.toThrow();
        expect(tableExists(db, 'contact_blocking_keys')).toBe(true);
      } finally {
        db.close();
      }
    });
  });

  describe('down()', () => {
    it('drops the contact_blocking_keys table', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        expect(tableExists(db, 'contact_blocking_keys')).toBe(true);

        await down(db);
        expect(tableExists(db, 'contact_blocking_keys')).toBe(false);
      } finally {
        db.close();
      }
    });
  });
});
