// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityQueryRepository — Phase 2 methods migrated from EntitySearchService:
 * findByJsonProperty, findByExactName, getCompanyDashboard. Real in-memory
 * SQLite (vi.unmock) so the json_extract semantics, boolean 1/0 coercion,
 * case-insensitive name match, and the company dashboard JOIN + GROUP BY
 * aggregation are pinned exactly as the legacy service executed them.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { EntityQueryRepository } from '../../../../src/repositories/entity/EntityQueryRepository';
import type { DatabaseService } from '../../../../src/types/services';

describe('EntityQueryRepository — Phase 2 (findByJsonProperty/findByExactName/getCompanyDashboard)', () => {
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

  const seedWorksAt = (fromId: string, toId: string): void => {
    db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, is_current, created_at, updated_at)
       VALUES (?, ?, ?, 'works_at', 1, ?, ?)`
    ).run(
      `rel-${fromId}-${toId}`,
      fromId,
      toId,
      new Date().toISOString(),
      new Date().toISOString()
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

  describe('getCompanyDashboard', () => {
    const seedCompanyWithContacts = (
      id: string,
      name: string,
      props: Record<string, unknown>,
      contactCount: number
    ): void => {
      seedEntity({ id, type: 'Company', name, properties: props });
      for (let i = 0; i < contactCount; i++) {
        const cid = `${id}-c${i}`;
        seedEntity({ id: cid, type: 'Contact', name: `c${i}` });
        seedWorksAt(cid, id);
      }
    };

    it('aggregates contact_count via the works_at JOIN and projects domain/industry', () => {
      seedCompanyWithContacts(
        'acme',
        'Acme',
        { domain: 'acme.com', industry: 'Tech' },
        3
      );
      seedCompanyWithContacts('globex', 'Globex', { domain: 'globex.com' }, 1);

      const items = repo.getCompanyDashboard({ orderBy: 'name' });
      const acme = items.find((i) => i.id === 'acme')!;
      expect(acme.contact_count).toBe(3);
      expect(acme.domain).toBe('acme.com');
      expect(acme.industry).toBe('Tech');
      const globex = items.find((i) => i.id === 'globex')!;
      expect(globex.contact_count).toBe(1);
    });

    it('sorts by contact_count DESC and honors search + pagination', () => {
      seedCompanyWithContacts('a', 'Alpha', {}, 1);
      seedCompanyWithContacts('b', 'Beta', {}, 5);
      seedCompanyWithContacts('c', 'Gamma', {}, 3);

      const ranked = repo.getCompanyDashboard({
        orderBy: 'contact_count',
        orderDirection: 'DESC',
      });
      expect(ranked.map((i) => i.id)).toEqual(['b', 'c', 'a']);

      const searched = repo.getCompanyDashboard({ search: 'Alph' });
      expect(searched.map((i) => i.id)).toEqual(['a']);

      const paged = repo.getCompanyDashboard({
        orderBy: 'contact_count',
        orderDirection: 'DESC',
        limit: 1,
        offset: 1,
      });
      expect(paged.map((i) => i.id)).toEqual(['c']);
    });
  });
});
