// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityQueryRepository.searchScored — real in-memory SQLite.
 *
 * Pins the scored keyword search migrated from
 * EntitySearchService.executeSearchQuery: 10/5/1 scoring, ORDER BY
 * score DESC then name ASC, confidence threshold, entity_types IN-list,
 * limit/offset pagination, and is_current exclusion.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 — repository tests need the real implementation.
vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { EntityQueryRepository } from '../../../../src/repositories/entity/EntityQueryRepository';
import type { DatabaseService } from '../../../../src/types/services';

interface SeedEntity {
  id: string;
  type?: string;
  name?: string;
  properties?: Record<string, any>;
  confidence?: number;
  is_current?: number;
}

describe('EntityQueryRepository.searchScored', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repo: EntityQueryRepository;

  const seed = (entity: SeedEntity): void => {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at, deleted_at, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, 'manual', ?, ?, ?, NULL, '', '')`
    ).run(
      entity.id,
      entity.type ?? 'Contact',
      entity.name ?? '',
      JSON.stringify(entity.properties ?? {}),
      entity.confidence ?? 1.0,
      entity.is_current ?? 1,
      now,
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
    try {
      db.close();
    } catch {
      // already closed
    }
  });

  it('scores exact name match 10, properties-only match 5, baseline 1', () => {
    seed({ id: 'name', name: 'Acme Corp' }); // name LIKE -> 10
    seed({ id: 'prop', name: 'Other', properties: { note: 'acme deal' } }); // props LIKE -> 5

    const results = repo.searchScored({ query: 'acme' });
    const byId = new Map(results.map((r) => [r.entity.id, r.score]));

    expect(byId.get('name')).toBe(10);
    expect(byId.get('prop')).toBe(5);
  });

  it('orders by score DESC then name ASC', () => {
    seed({ id: 'p1', name: 'Zeta', properties: { note: 'acme' } }); // 5
    seed({ id: 'p2', name: 'Alpha', properties: { note: 'acme' } }); // 5
    seed({ id: 'n1', name: 'acme widget' }); // 10

    const results = repo.searchScored({ query: 'acme' });

    expect(results.map((r) => r.entity.id)).toEqual(['n1', 'p2', 'p1']);
  });

  it('filters out rows below the confidence threshold', () => {
    seed({ id: 'low', name: 'acme low', confidence: 0.05 });
    seed({ id: 'high', name: 'acme high', confidence: 0.9 });

    const results = repo.searchScored({
      query: 'acme',
      confidence_threshold: 0.1,
    });

    expect(results.map((r) => r.entity.id)).toEqual(['high']);
  });

  it('restricts to the listed entity_types', () => {
    seed({ id: 'c', type: 'Contact', name: 'acme contact' });
    seed({ id: 'co', type: 'Company', name: 'acme company' });

    const results = repo.searchScored({
      query: 'acme',
      entity_types: ['Company'],
    });

    expect(results.map((r) => r.entity.id)).toEqual(['co']);
  });

  it('paginates with limit and offset', () => {
    seed({ id: 'a', name: 'acme a' });
    seed({ id: 'b', name: 'acme b' });
    seed({ id: 'c', name: 'acme c' });

    const page = repo.searchScored({ query: 'acme', limit: 1, offset: 1 });

    expect(page).toHaveLength(1);
    expect(page[0].entity.id).toBe('b'); // score 10, name ASC -> a,b,c ; offset 1 -> b
  });

  it('excludes is_current = 0 rows', () => {
    seed({ id: 'active', name: 'acme active', is_current: 1 });
    seed({ id: 'deleted', name: 'acme deleted', is_current: 0 });

    const results = repo.searchScored({ query: 'acme' });

    expect(results.map((r) => r.entity.id)).toEqual(['active']);
  });
});
