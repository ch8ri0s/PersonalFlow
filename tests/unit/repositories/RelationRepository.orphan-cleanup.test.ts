// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for the chunked orphan-cleanup helpers added to RelationRepository:
 *  - findToEntityIdsByFromIds
 *  - findOrphanedEntityIds
 *
 * These replace raw SQL that previously lived inside AppleContactsSyncService.
 * The tests use a fully-featured in-memory schema (entities + relations both
 * with `deleted_at`) so the helpers' soft-delete and is_current filters can
 * be exercised end-to-end.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { RelationRepository } from '../../../src/repositories/RelationRepository';
import type { DatabaseService } from '../../../src/types/services';

describe('RelationRepository — orphan cleanup helpers', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repository: RelationRepository;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    const schema = `
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        is_current INTEGER DEFAULT 1,
        deleted_at DATETIME,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX idx_entities_is_current ON entities(is_current);
      CREATE INDEX idx_entities_deleted ON entities(deleted_at);

      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        is_current INTEGER DEFAULT 1,
        deleted_at DATETIME,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (from_entity_id) REFERENCES entities(id),
        FOREIGN KEY (to_entity_id) REFERENCES entities(id)
      );
      CREATE INDEX idx_relations_from_entity ON relations(from_entity_id);
      CREATE INDEX idx_relations_to_entity ON relations(to_entity_id);
      CREATE INDEX idx_relations_type ON relations(relation_type);
      CREATE INDEX idx_relations_deleted ON relations(deleted_at);
    `;
    // Better-sqlite3 Database method for batch DDL execution
    (db as any).exec(schema);

    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      withTransaction: <T>(fn: () => T): T => db.transaction(fn)(),
      query: <T>(sql: string, params: any[] = []) =>
        db.prepare(sql).all(...params) as T[],
      get: <T>(sql: string, params: any[] = []) =>
        db.prepare(sql).get(...params) as T | undefined,
      run: (sql: string, params: any[] = []) => db.prepare(sql).run(...params),
      all: <T>(sql: string, params: any[] = []) =>
        db.prepare(sql).all(...params) as T[],
      transaction: <T>(fn: () => T): T => db.transaction(fn)(),
      prepare: (sql: string) => db.prepare(sql),
    } as DatabaseService;

    repository = new RelationRepository(dbService as any);
  });

  afterEach(() => {
    try {
      db.close();
    } catch {
      /* already closed */
    }
  });

  const insertEntity = (
    id: string,
    opts: { is_current?: number; deleted_at?: string | null } = {}
  ) => {
    db.prepare(
      `INSERT INTO entities (id, type, name, is_current, deleted_at, created_at, updated_at)
       VALUES (?, 'Contact', ?, ?, ?, datetime('now'), datetime('now'))`
    ).run(id, `entity-${id}`, opts.is_current ?? 1, opts.deleted_at ?? null);
  };

  const insertRelation = (
    id: string,
    from: string,
    to: string,
    type: string,
    opts: { deleted_at?: string | null } = {}
  ) => {
    db.prepare(
      `INSERT INTO relations
         (id, from_entity_id, to_entity_id, relation_type, deleted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
    ).run(id, from, to, type, opts.deleted_at ?? null);
  };

  describe('findToEntityIdsByFromIds', () => {
    it('returns empty Set when fromEntityIds is empty', () => {
      const result = repository.findToEntityIdsByFromIds([], 'works_at');
      expect(result.size).toBe(0);
    });

    it('returns distinct to_entity_ids reachable via the relation type', () => {
      insertEntity('contact-1');
      insertEntity('contact-2');
      insertEntity('company-A');
      insertEntity('company-B');

      insertRelation('r1', 'contact-1', 'company-A', 'works_at');
      insertRelation('r2', 'contact-2', 'company-A', 'works_at');
      insertRelation('r3', 'contact-2', 'company-B', 'works_at');

      const result = repository.findToEntityIdsByFromIds(
        ['contact-1', 'contact-2'],
        'works_at'
      );
      expect(result).toEqual(new Set(['company-A', 'company-B']));
    });

    it('filters by relation_type — does not return targets reached via other types', () => {
      insertEntity('contact-1');
      insertEntity('email-1');
      insertEntity('company-A');

      insertRelation('r1', 'contact-1', 'email-1', 'has_email');
      insertRelation('r2', 'contact-1', 'company-A', 'works_at');

      const result = repository.findToEntityIdsByFromIds(
        ['contact-1'],
        'works_at'
      );
      expect(result).toEqual(new Set(['company-A']));
      expect(result.has('email-1')).toBe(false);
    });

    it('excludes soft-deleted relations (deleted_at IS NOT NULL)', () => {
      insertEntity('contact-1');
      insertEntity('company-A');
      insertEntity('company-B');

      insertRelation('r1', 'contact-1', 'company-A', 'works_at');
      insertRelation('r2', 'contact-1', 'company-B', 'works_at', {
        deleted_at: '2026-05-03T10:00:00Z',
      });

      const result = repository.findToEntityIdsByFromIds(
        ['contact-1'],
        'works_at'
      );
      expect(result).toEqual(new Set(['company-A']));
    });

    it('handles input lists larger than one chunk (>500)', () => {
      insertEntity('company-shared');
      const fromIds: string[] = [];
      for (let i = 0; i < 750; i++) {
        const id = `contact-${i}`;
        insertEntity(id);
        insertRelation(`r-${i}`, id, 'company-shared', 'works_at');
        fromIds.push(id);
      }

      const result = repository.findToEntityIdsByFromIds(fromIds, 'works_at');
      expect(result).toEqual(new Set(['company-shared']));
    });
  });

  describe('findOrphanedEntityIds', () => {
    it('returns empty array when candidateEntityIds is empty', () => {
      const result = repository.findOrphanedEntityIds([], 'works_at');
      expect(result).toEqual([]);
    });

    it('returns candidates that have no active incoming relation of the type', () => {
      insertEntity('company-A'); // has 1 active relation → NOT orphan
      insertEntity('company-B'); // has 1 deleted relation → orphan
      insertEntity('company-C'); // has 0 relations → orphan

      insertEntity('contact-1');
      insertRelation('r1', 'contact-1', 'company-A', 'works_at');
      insertRelation('r2', 'contact-1', 'company-B', 'works_at', {
        deleted_at: '2026-05-03T10:00:00Z',
      });

      const result = repository.findOrphanedEntityIds(
        ['company-A', 'company-B', 'company-C'],
        'works_at'
      );
      expect(result.sort((a, b) => a.localeCompare(b))).toEqual([
        'company-B',
        'company-C',
      ]);
    });

    it('excludes non-current entities (is_current = 0) even if they would otherwise qualify', () => {
      insertEntity('company-deleted', { is_current: 0 });
      insertEntity('company-active');

      const result = repository.findOrphanedEntityIds(
        ['company-deleted', 'company-active'],
        'works_at'
      );
      expect(result).toEqual(['company-active']);
    });

    it('only considers relations of the requested type when deciding orphan status', () => {
      insertEntity('contact-1');
      insertEntity('company-A');
      insertRelation('r1', 'contact-1', 'company-A', 'tagged_with');

      const result = repository.findOrphanedEntityIds(
        ['company-A'],
        'works_at'
      );
      expect(result).toEqual(['company-A']);
    });

    it('handles candidate lists larger than one chunk (>500)', () => {
      const candidateIds: string[] = [];
      for (let i = 0; i < 700; i++) {
        const id = `company-${i}`;
        insertEntity(id);
        candidateIds.push(id);
      }
      const result = repository.findOrphanedEntityIds(candidateIds, 'works_at');
      expect(result.length).toBe(700);
    });
  });
});
