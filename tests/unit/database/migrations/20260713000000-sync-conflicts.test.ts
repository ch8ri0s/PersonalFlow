// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration Test: 20260713000000-sync-conflicts
 *
 * Story 53.2 (FR-AR20): verifies the sync_conflicts table migration creates
 * the table with its status/resolution CHECK constraints, the partial
 * unique index enforcing one OPEN conflict per (source, ident), and the
 * supporting query indexes -- and that down() fully drops it.
 *
 * Review finding #7: this is the migration's own up()/down() under direct
 * test, complementing (not just relying on) the repository/service tests
 * that also exercise up() as their fixture setup.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import {
  up,
  down,
} from '../../../../src/database/migrations/20260713000000-sync-conflicts';

type DatabaseInstance = BetterSqlite3.Database;

function createTestDatabase(): DatabaseInstance {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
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

function insertConflict(
  db: DatabaseInstance,
  overrides: Partial<{
    id: string;
    source: string;
    ident: string;
    status: string;
  }> = {}
) {
  const row = {
    id: 'c1',
    source: 'apple:default',
    ident: 'e1',
    status: 'open',
    ...overrides,
  };
  db.prepare(
    `INSERT INTO sync_conflicts (id, source, ident, local_payload, remote_payload, status)
     VALUES (?, ?, ?, '{}', '{}', ?)`
  ).run(row.id, row.source, row.ident, row.status);
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Migration: 20260713000000-sync-conflicts', () => {
  describe('up()', () => {
    it('creates the sync_conflicts table', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        expect(tableExists(db, 'sync_conflicts')).toBe(true);
      } finally {
        db.close();
      }
    });

    it('creates the supporting indexes', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        expect(indexExists(db, 'idx_sync_conflicts_open_unique')).toBe(true);
        expect(indexExists(db, 'idx_sync_conflicts_status')).toBe(true);
        expect(indexExists(db, 'idx_sync_conflicts_source_status')).toBe(true);
      } finally {
        db.close();
      }
    });

    it('defaults status to open and enforces the status CHECK', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        insertConflict(db, { id: 'c1' });
        const row = db
          .prepare('SELECT status FROM sync_conflicts WHERE id = ?')
          .get('c1') as { status: string };
        expect(row.status).toBe('open');

        expect(() =>
          insertConflict(db, { id: 'c2', status: 'bogus' })
        ).toThrow();
      } finally {
        db.close();
      }
    });

    it('enforces the resolution CHECK constraint', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        expect(() =>
          db
            .prepare(
              `INSERT INTO sync_conflicts (id, source, ident, local_payload, remote_payload, resolution)
               VALUES ('c1', 'apple:default', 'e1', '{}', '{}', 'bogus')`
            )
            .run()
        ).toThrow();
      } finally {
        db.close();
      }
    });

    it('enforces one OPEN conflict per (source, ident) via the partial unique index', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        insertConflict(db, { id: 'c1', status: 'open' });

        expect(() =>
          insertConflict(db, { id: 'c2', status: 'open' })
        ).toThrow();

        // A resolved row for the same pair does not block a fresh open one.
        db.prepare(
          "UPDATE sync_conflicts SET status = 'resolved' WHERE id = 'c1'"
        ).run();
        expect(() =>
          insertConflict(db, { id: 'c3', status: 'open' })
        ).not.toThrow();
      } finally {
        db.close();
      }
    });

    it('is idempotent when run twice', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        await expect(up(db)).resolves.not.toThrow();
        expect(tableExists(db, 'sync_conflicts')).toBe(true);
      } finally {
        db.close();
      }
    });
  });

  describe('down()', () => {
    it('drops the sync_conflicts table', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        expect(tableExists(db, 'sync_conflicts')).toBe(true);

        await down(db);
        expect(tableExists(db, 'sync_conflicts')).toBe(false);
      } finally {
        db.close();
      }
    });
  });
});
