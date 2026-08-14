// SPDX-License-Identifier: EUPL-1.2
/**
 * RelationQueryRepository.findActiveForEntity — real in-memory SQLite.
 *
 * Replaces EntitySearchService.fetchEntityRelations. Resolves the non-existent
 * `strength` column: ordering is performed in JS on `properties.strength ?? 0`
 * DESC, capped at the limit. Covers both-direction + is_current filtering.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { RelationQueryRepository } from '../../../../src/repositories/relation/RelationQueryRepository';
import type { DatabaseService } from '../../../../src/types/services';

describe('RelationQueryRepository.findActiveForEntity', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repo: RelationQueryRepository;

  const seedRelation = (r: {
    id: string;
    from: string;
    to: string;
    type?: string;
    strength?: number;
    is_current?: number;
  }): void => {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, confidence, source, is_current, created_at, updated_at, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, 1.0, 'manual', ?, ?, ?, '', '')`
    ).run(
      r.id,
      r.from,
      r.to,
      r.type ?? 'knows',
      JSON.stringify(r.strength !== undefined ? { strength: r.strength } : {}),
      r.is_current ?? 1,
      now,
      now
    );
  };

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(`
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

    repo = new RelationQueryRepository(dbService);
  });

  afterEach(() => {
    try {
      db.close();
    } catch {
      // already closed
    }
  });

  it('returns only active relations (excludes is_current = 0)', () => {
    seedRelation({ id: 'active', from: 'E', to: 'X', is_current: 1 });
    seedRelation({ id: 'deleted', from: 'E', to: 'Y', is_current: 0 });

    const result = repo.findActiveForEntity('E');

    expect(result.map((r) => r.id)).toEqual(['active']);
  });

  it('includes relations in both directions', () => {
    seedRelation({ id: 'out', from: 'E', to: 'A' });
    seedRelation({ id: 'in', from: 'B', to: 'E' });
    seedRelation({ id: 'other', from: 'C', to: 'D' });

    const result = repo.findActiveForEntity('E');

    expect(result.map((r) => r.id).sort()).toEqual(['in', 'out']);
  });

  it('sorts by properties.strength DESC', () => {
    seedRelation({ id: 'weak', from: 'E', to: 'A', strength: 0.2 });
    seedRelation({ id: 'strong', from: 'E', to: 'B', strength: 0.9 });
    seedRelation({ id: 'mid', from: 'E', to: 'C', strength: 0.5 });
    seedRelation({ id: 'none', from: 'E', to: 'D' }); // no strength -> 0

    const result = repo.findActiveForEntity('E');

    expect(result.map((r) => r.id)).toEqual(['strong', 'mid', 'weak', 'none']);
  });

  it('caps the result count at the limit', () => {
    for (let i = 0; i < 15; i++) {
      seedRelation({ id: `r${i}`, from: 'E', to: `T${i}`, strength: i / 100 });
    }

    const result = repo.findActiveForEntity('E');

    expect(result).toHaveLength(10);
    // Highest strength first (r14 strongest)
    expect(result[0].id).toBe('r14');
  });

  it('returns an empty array for an unknown entity', () => {
    seedRelation({ id: 'r', from: 'E', to: 'X' });

    expect(repo.findActiveForEntity('UNKNOWN')).toEqual([]);
  });
});
