// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration Test: 20260713030000-add-job-change-hint-suppressions (Story 55.6).
 * Verifies the suppression table shape, the composite UNIQUE
 * (contact_id, sender_domain) index that backs ON CONFLICT DO NOTHING,
 * idempotent up(), and a clean down().
 */
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3Ciphers from 'better-sqlite3-multiple-ciphers';
import {
  up,
  down,
} from '../../../../src/database/migrations/20260713030000-add-job-change-hint-suppressions';

type DatabaseInstance = BetterSqlite3Ciphers.Database;

function createTestDatabase(): DatabaseInstance {
  const db = new Database(':memory:') as unknown as DatabaseInstance;
  // FK targets referenced by the suppression table's schema (FKs are enforced
  // in this environment, so the referenced contact rows must exist).
  db.exec(`
    CREATE TABLE entities (id TEXT PRIMARY KEY);
    CREATE TABLE ai_suggestions (id TEXT PRIMARY KEY);
    INSERT INTO entities (id) VALUES ('c-jane'), ('c-bob');
  `);
  return db;
}

function tableExists(db: DatabaseInstance): boolean {
  return (
    db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'job_change_hint_suppressions'`
      )
      .get() !== undefined
  );
}

function insertSuppression(
  db: DatabaseInstance,
  id: string,
  contactId: string,
  senderDomain: string
): void {
  db.prepare(
    `INSERT INTO job_change_hint_suppressions (id, contact_id, sender_domain)
     VALUES (?, ?, ?)`
  ).run(id, contactId, senderDomain);
}

afterEach(() => vi.restoreAllMocks());

describe('Migration: 20260713030000-add-job-change-hint-suppressions', () => {
  it('up() creates the table with a dismissed_at default', async () => {
    const db = createTestDatabase();
    try {
      await up(db);
      expect(tableExists(db)).toBe(true);

      insertSuppression(db, 's1', 'c-jane', 'newco.com');
      const row = db
        .prepare('SELECT * FROM job_change_hint_suppressions')
        .get() as Record<string, unknown>;
      expect(row).toMatchObject({
        id: 's1',
        contact_id: 'c-jane',
        sender_domain: 'newco.com',
        dismissed_by: null,
        suggestion_id: null,
      });
      expect(typeof row.dismissed_at).toBe('string'); // schema default stamped
    } finally {
      db.close();
    }
  });

  it('the composite UNIQUE pair index dedups and backs ON CONFLICT DO NOTHING', async () => {
    const db = createTestDatabase();
    try {
      await up(db);
      insertSuppression(db, 's1', 'c-jane', 'newco.com');

      // Plain duplicate pair violates the UNIQUE index (different surrogate id).
      expect(() => insertSuppression(db, 's2', 'c-jane', 'newco.com')).toThrow(
        /UNIQUE/
      );

      // Production's ON CONFLICT form is a silent no-op for the same pair.
      db.prepare(
        `INSERT INTO job_change_hint_suppressions (id, contact_id, sender_domain)
         VALUES ('s3', 'c-jane', 'newco.com')
         ON CONFLICT (contact_id, sender_domain) DO NOTHING`
      ).run();

      // Other pairs (same contact/other domain, other contact/same domain) fit.
      insertSuppression(db, 's4', 'c-jane', 'other.com');
      insertSuppression(db, 's5', 'c-bob', 'newco.com');

      const rows = db
        .prepare(
          'SELECT id FROM job_change_hint_suppressions ORDER BY id'
        )
        .all() as Array<{ id: string }>;
      expect(rows.map((r) => r.id)).toEqual(['s1', 's4', 's5']);
    } finally {
      db.close();
    }
  });

  it('up() is idempotent (IF NOT EXISTS)', async () => {
    const db = createTestDatabase();
    try {
      await up(db);
      insertSuppression(db, 's1', 'c-jane', 'newco.com');
      await expect(up(db)).resolves.not.toThrow();
      expect(
        (
          db
            .prepare('SELECT COUNT(*) AS n FROM job_change_hint_suppressions')
            .get() as { n: number }
        ).n
      ).toBe(1);
    } finally {
      db.close();
    }
  });

  it('down() drops the table and the pair index', async () => {
    const db = createTestDatabase();
    try {
      await up(db);
      await down(db);
      expect(tableExists(db)).toBe(false);
      expect(
        db
          .prepare(
            `SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_job_change_hint_suppressions_pair'`
          )
          .get()
      ).toBeUndefined();
    } finally {
      db.close();
    }
  });
});
