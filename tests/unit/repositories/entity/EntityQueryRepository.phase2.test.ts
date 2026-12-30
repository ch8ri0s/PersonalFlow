// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityQueryRepository — Phase 2 methods migrated from EntitySearchService:
 * findByJsonProperty, findByExactName. Real in-memory SQLite (vi.unmock) so
 * the json_extract semantics, boolean 1/0 coercion and case-insensitive name
 * match are pinned exactly as the legacy service executed them.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { EntityQueryRepository } from '../../../../src/repositories/entity/EntityQueryRepository';
import type { DatabaseService } from '../../../../src/types/services';

describe('EntityQueryRepository — Phase 2 (findByJsonProperty/findByExactName)', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repo: EntityQueryRepository;

  const seedEntity = (e: {
    id: string;
    type?: string;
    name?: string;
    properties?: Record<string, unknown>;
    is_current?: number;
    created_at?: string;
  }): void => {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at, deleted_at, created_by, updated_by)
       VALUES (?, ?, ?, ?, 1.0, 'manual', ?, ?, ?, NULL, '', '')`
    ).run(
      e.id,
      e.type ?? 'Contact',
      e.name ?? '',
      JSON.stringify(e.properties ?? {}),
      e.is_current ?? 1,
      e.created_at ?? now,
      now
    );
  };

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT,
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        embedding BLOB,
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at DATETIME,
        created_by TEXT DEFAULT '',
        updated_by TEXT DEFAULT ''
      );
      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);

    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      withTransaction: <T>(cb: () => T): T => db.transaction(() => cb())(),
    } as DatabaseService;

    repo = new EntityQueryRepository(dbService);
  });

  afterEach(() => {
    db.close();
  });

  describe('getTypesByIds', () => {
    it('returns the stored type of current entities and omits missing or soft-deleted ids', () => {
      seedEntity({ id: 'c1', type: 'Contact' });
      seedEntity({ id: 'co1', type: 'Company' });
      seedEntity({ id: 'gone', type: 'Contact', is_current: 0 });

      const types = repo.getTypesByIds(['c1', 'co1', 'gone', 'missing', 'c1']);

      expect([...types.entries()]).toEqual([
        ['c1', 'Contact'],
        ['co1', 'Company'],
      ]);
    });

    it('returns an empty map for no ids', () => {
      expect(repo.getTypesByIds([]).size).toBe(0);
    });
  });

  describe('findByJsonProperty', () => {
    it('matches an exact json_extract path value and filters by type + is_current', () => {
      seedEntity({
        id: 'e1',
        type: 'Email',
        properties: { address: 'a@acme.com' },
      });
      seedEntity({
        id: 'e2',
        type: 'Email',
        properties: { address: 'b@acme.com' },
      });
      // Wrong type — excluded.
      seedEntity({
        id: 'e3',
        type: 'Contact',
        properties: { address: 'a@acme.com' },
      });
      // Soft-deleted — excluded.
      seedEntity({
        id: 'e4',
        type: 'Email',
        properties: { address: 'a@acme.com' },
        is_current: 0,
      });

      const rows = repo.findByJsonProperty('Email', 'address', 'a@acme.com');
      expect(rows.map((r) => r.id)).toEqual(['e1']);
      expect(rows[0].properties).toEqual({ address: 'a@acme.com' });
    });

    it('coerces JS booleans to SQLite 1/0', () => {
      seedEntity({
        id: 't1',
        type: 'Contact',
        properties: { vip: true },
      });
      seedEntity({
        id: 't2',
        type: 'Contact',
        properties: { vip: false },
      });

      const trueRows = repo.findByJsonProperty('Contact', 'vip', true);
      expect(trueRows.map((r) => r.id)).toEqual(['t1']);

      const falseRows = repo.findByJsonProperty('Contact', 'vip', false);
      expect(falseRows.map((r) => r.id)).toEqual(['t2']);
    });

    it('orders matches by created_at DESC', () => {
      seedEntity({
        id: 'old',
        type: 'Email',
        properties: { address: 'x@acme.com' },
        created_at: '2020-01-01T00:00:00.000Z',
      });
      seedEntity({
        id: 'new',
        type: 'Email',
        properties: { address: 'x@acme.com' },
        created_at: '2024-01-01T00:00:00.000Z',
      });

      const rows = repo.findByJsonProperty('Email', 'address', 'x@acme.com');
      expect(rows.map((r) => r.id)).toEqual(['new', 'old']);
    });
  });

  describe('findByExactName', () => {
    it('matches case-insensitively and trims whitespace', () => {
      seedEntity({
        id: 'jd',
        type: 'Contact',
        properties: { first_name: 'John', last_name: 'Doe' },
      });

      const rows = repo.findByExactName('  jOhN ', ' DOE  ', 'Contact');
      expect(rows.map((r) => r.id)).toEqual(['jd']);
    });

    it('does not match a different last name or wrong type', () => {
      seedEntity({
        id: 'jd',
        type: 'Contact',
        properties: { first_name: 'John', last_name: 'Doe' },
      });
      seedEntity({
        id: 'company-john',
        type: 'Company',
        properties: { first_name: 'John', last_name: 'Doe' },
      });

      expect(repo.findByExactName('John', 'Smith', 'Contact')).toEqual([]);
      expect(
        repo.findByExactName('John', 'Doe', 'Contact').map((r) => r.id)
      ).toEqual(['jd']);
    });
  });
});
