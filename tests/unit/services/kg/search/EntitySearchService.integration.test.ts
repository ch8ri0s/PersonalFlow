// SPDX-License-Identifier: EUPL-1.2
/**
 * EntitySearchService integration — real in-memory SQLite.
 *
 * Exercises the delegation wrappers introduced by the DB-harmonization slice
 * so the changed service lines (executeSearchQuery / buildSearchResults /
 * fetchEntityRelations / searchEntities) execute against real SQL and route
 * through EntityQueryRepository / RelationQueryRepository.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { EntitySearchService } from '../../../../../src/services/kg/search/EntitySearchService';
import type { DatabaseService } from '../../../../../src/types/services';

describe('EntitySearchService (real SQLite delegation)', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let service: EntitySearchService;

  const seedEntity = (e: {
    id: string;
    type?: string;
    name?: string;
    properties?: Record<string, any>;
  }): void => {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at, deleted_at, created_by, updated_by)
       VALUES (?, ?, ?, ?, 1.0, 'manual', 1, ?, ?, NULL, '', '')`
    ).run(
      e.id,
      e.type ?? 'Contact',
      e.name ?? '',
      JSON.stringify(e.properties ?? {}),
      now,
      now
    );
  };

  const seedRelation = (r: {
    id: string;
    from: string;
    to: string;
    strength?: number;
  }): void => {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, confidence, source, is_current, created_at, updated_at, created_by, updated_by)
       VALUES (?, ?, ?, 'knows', ?, 1.0, 'manual', 1, ?, ?, '', '')`
    ).run(
      r.id,
      r.from,
      r.to,
      JSON.stringify(r.strength !== undefined ? { strength: r.strength } : {}),
      now,
      now
    );
  };

  beforeEach(async () => {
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
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        created_by TEXT DEFAULT '',
        updated_by TEXT DEFAULT ''
      );
    `);

    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      withTransaction: <T>(cb: () => T): T => db.transaction(() => cb())(),
    } as DatabaseService;

    service = new EntitySearchService(dbService);
    await service.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
    try {
      db.close();
    } catch {
      // already closed
    }
  });

  it('search() returns scored SearchResult[] via EntityQueryRepository.searchScored', async () => {
    seedEntity({ id: 'name', name: 'Acme Corp' });
    seedEntity({ id: 'prop', name: 'Other', properties: { note: 'acme' } });

    const result = await service.search({ query: 'acme' });

    expect(result.success).toBe(true);
    const scores = new Map(result.data!.map((r) => [r.entity.id, r.score]));
    expect(scores.get('name')).toBe(10);
    expect(scores.get('prop')).toBe(5);
  });

  it('search({ include_relations: true }) populates .relations via relationQueryRepo', async () => {
    seedEntity({ id: 'e', name: 'Acme' });
    seedEntity({ id: 'other', name: 'Friend' });
    seedRelation({ id: 'rel', from: 'e', to: 'other', strength: 0.8 });

    const result = await service.search({
      query: 'acme',
      include_relations: true,
    });

    expect(result.success).toBe(true);
    const target = result.data!.find((r) => r.entity.id === 'e');
    expect(target?.relations?.map((rel) => rel.id)).toEqual(['rel']);
  });

  it('searchEntities() returns a successful ServiceResult on a typed query', async () => {
    seedEntity({ id: 'c1', type: 'Contact', name: 'John' });
    seedEntity({ id: 'co1', type: 'Company', name: 'Johnson Inc' });

    const result = await service.searchEntities({
      type: 'Contact',
      name_contains: 'John',
    });

    expect(result.success).toBe(true);
    expect(result.data!.map((e) => e.id)).toEqual(['c1']);
  });

  it('searchByName() delegates through searchEntities unchanged', async () => {
    seedEntity({ id: 'c1', type: 'Contact', name: 'Jane Doe' });
    seedEntity({ id: 'c2', type: 'Contact', name: 'Bob Roe' });

    const result = await service.searchByName('Jane', 'Contact');

    expect(result.success).toBe(true);
    expect(result.data!.map((e) => e.id)).toEqual(['c1']);
  });
});
