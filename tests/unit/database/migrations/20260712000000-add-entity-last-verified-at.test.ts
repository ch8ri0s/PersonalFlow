/**
 * Migration Test: 20260712000000-add-entity-last-verified-at
 *
 * Story 55.1: verifies the `last_verified_at` column is added to `entities`,
 * that it is backfilled from the MAX `observed_at` of an entity's
 * `linkedin_diff_checked` / `linkedin_diff_applied` observations, that entities
 * with no such observation stay NULL, and that down() drops the column.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import {
  up,
  down,
} from '../../../../src/database/migrations/20260712000000-add-entity-last-verified-at';

type DatabaseInstance = BetterSqlite3.Database;

function createTestDatabase(): DatabaseInstance {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE entities (
      id         TEXT PRIMARY KEY,
      updated_at TEXT
    );
    CREATE TABLE observations (
      id               TEXT PRIMARY KEY,
      entity_id        TEXT NOT NULL,
      observed_at      TEXT,
      observation_type TEXT NOT NULL
    );
  `);
  return db;
}

function columnExists(
  db: DatabaseInstance,
  table: string,
  col: string
): boolean {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as {
    name: string;
  }[];
  return rows.some((r) => r.name === col);
}

function seedEntity(db: DatabaseInstance, id: string): void {
  db.prepare(`INSERT INTO entities (id, updated_at) VALUES (?, ?)`).run(
    id,
    '2020-01-01T00:00:00.000Z'
  );
}

function seedObservation(
  db: DatabaseInstance,
  entityId: string,
  type: string,
  observedAt: string
): void {
  db.prepare(
    `INSERT INTO observations (id, entity_id, observed_at, observation_type) VALUES (?, ?, ?, ?)`
  ).run(`obs-${entityId}-${observedAt}`, entityId, observedAt, type);
}

function getLastVerified(db: DatabaseInstance, id: string): string | null {
  const row = db
    .prepare(`SELECT last_verified_at FROM entities WHERE id = ?`)
    .get(id) as { last_verified_at: string | null } | undefined;
  return row?.last_verified_at ?? null;
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Migration: 20260712000000-add-entity-last-verified-at', () => {
  describe('up()', () => {
    it('adds the last_verified_at column to entities', async () => {
      const db = createTestDatabase();
      try {
        expect(columnExists(db, 'entities', 'last_verified_at')).toBe(false);
        await up(db);
        expect(columnExists(db, 'entities', 'last_verified_at')).toBe(true);
      } finally {
        db.close();
      }
    });

    it('backfills the MAX observed_at across both diff observation types', async () => {
      const db = createTestDatabase();
      try {
        seedEntity(db, 'e1');
        seedObservation(
          db,
          'e1',
          'linkedin_diff_checked',
          '2026-01-01T00:00:00.000Z'
        );
        seedObservation(
          db,
          'e1',
          'linkedin_diff_applied',
          '2026-06-01T00:00:00.000Z'
        );
        // Unrelated observation type is ignored even though it is newer.
        seedObservation(db, 'e1', 'note_added', '2026-12-01T00:00:00.000Z');

        await up(db);

        expect(getLastVerified(db, 'e1')).toBe('2026-06-01T00:00:00.000Z');
      } finally {
        db.close();
      }
    });

    it('leaves entities with no diff observations NULL (never verified)', async () => {
      const db = createTestDatabase();
      try {
        seedEntity(db, 'e-none');
        seedObservation(db, 'e-none', 'note_added', '2026-05-01T00:00:00.000Z');

        await up(db);

        expect(getLastVerified(db, 'e-none')).toBeNull();
      } finally {
        db.close();
      }
    });

    it('does not bump updated_at during backfill', async () => {
      const db = createTestDatabase();
      try {
        seedEntity(db, 'e1');
        seedObservation(
          db,
          'e1',
          'linkedin_diff_checked',
          '2026-01-01T00:00:00.000Z'
        );

        await up(db);

        const row = db
          .prepare(`SELECT updated_at FROM entities WHERE id = 'e1'`)
          .get() as { updated_at: string };
        expect(row.updated_at).toBe('2020-01-01T00:00:00.000Z');
      } finally {
        db.close();
      }
    });
  });

  describe('down()', () => {
    it('drops the last_verified_at column', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        expect(columnExists(db, 'entities', 'last_verified_at')).toBe(true);

        await down(db);
        expect(columnExists(db, 'entities', 'last_verified_at')).toBe(false);
      } finally {
        db.close();
      }
    });
  });
});
