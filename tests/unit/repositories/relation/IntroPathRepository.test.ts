// SPDX-License-Identifier: EUPL-1.2
/**
 * IntroPathRepository (Stories 95.4, 95.5, 95.6): the origin, edge, recency and type reads on
 * real in-memory SQLite — the liveness, source and type filters are SQL
 * semantics a mocked `prepare` cannot prove.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { IntroPathRepository } from '../../../../src/repositories/relation/IntroPathRepository';
import {
  createAgentReadScope,
  isAgentVisibleType,
} from '../../../../src/types/kg/agentReadScope';
import type { IDatabaseAccess } from '../../../../src/types/IDatabaseAccess';

interface RelationSeed {
  type?: string;
  source?: string | null;
  isCurrent?: number;
  deletedAt?: string | null;
  properties?: Record<string, unknown> | null;
}

describe('IntroPathRepository', () => {
  let db: Database.Database;
  let repo: IntroPathRepository;

  const entity = (
    id: string,
    type = 'Contact',
    opts: {
      isCurrent?: number;
      deletedAt?: string;
      lastInteractionAt?: string;
    } = {}
  ): void => {
    db.prepare(
      `INSERT INTO entities (id, type, name, is_current, deleted_at, last_interaction_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      type,
      id,
      opts.isCurrent ?? 1,
      opts.deletedAt ?? null,
      opts.lastInteractionAt ?? null
    );
  };

  const relate = (
    id: string,
    from: string,
    to: string,
    seed: RelationSeed = {}
  ): void => {
    db.prepare(
      `INSERT INTO relations
        (id, from_entity_id, to_entity_id, relation_type, properties, source, is_current, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      from,
      to,
      seed.type ?? 'knows',
      seed.properties === null ? null : JSON.stringify(seed.properties ?? {}),
      seed.source === undefined ? null : seed.source,
      seed.isCurrent ?? 1,
      seed.deletedAt ?? null
    );
  };

  const edgeIds = (): string[] =>
    repo
      .listPathEdges()
      .map((row) => row.id)
      .sort();

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT,
        properties JSON,
        is_current INTEGER DEFAULT 1,
        deleted_at DATETIME,
        last_interaction_at TEXT
      );
      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties JSON,
        source TEXT,
        is_current INTEGER DEFAULT 1,
        deleted_at DATETIME
      );
      CREATE TABLE entity_sensitivity (
        entity_id TEXT PRIMARY KEY,
        marked_at TEXT NOT NULL
      );
    `);
    const access = {
      db,
      prepare: (sql: string) => db.prepare(sql),
    } as unknown as IDatabaseAccess;
    repo = new IntroPathRepository(access);
  });

  afterEach(() => db.close());

  describe('listMarkedContactIds', () => {
    it('returns live contacts with a current marker from a live User', () => {
      entity('me', 'User');
      entity('ana');
      entity('ben');
      entity('ended');
      entity('deleted-contact', 'Contact', { deletedAt: '2026-01-01' });
      entity('acme', 'Company');
      entity('cleo');
      relate('m-ana', 'me', 'ana');
      relate('m-ben-dup', 'me', 'ben');
      relate('m-ended', 'me', 'ended', { isCurrent: 0 });
      relate('m-deleted-row', 'me', 'cleo', { deletedAt: '2026-01-01' });
      relate('m-dead', 'me', 'deleted-contact');
      relate('m-company', 'me', 'acme');
      // A knows row between two contacts is not a marker.
      relate('k-ana-cleo', 'ana', 'cleo');

      expect(repo.listMarkedContactIds().sort()).toEqual(['ana', 'ben']);
    });

    it('ignores markers of a deleted User', () => {
      entity('me', 'User', { deletedAt: '2026-01-01' });
      entity('ana');
      relate('m-ana', 'me', 'ana');

      expect(repo.listMarkedContactIds()).toEqual([]);
    });
  });

  describe('listPathEdges', () => {
    beforeEach(() => {
      entity('me', 'User');
      entity('ana');
      entity('ben');
      entity('acme', 'Company');
    });

    it('returns current person relations between live contacts, NULL source included', () => {
      relate('r-null', 'ana', 'ben', { type: 'colleague_of', source: null });
      relate('r-manual', 'ben', 'ana', { type: 'family_of', source: 'manual' });

      const rows = repo.listPathEdges();
      expect(rows.map((r) => r.id).sort()).toEqual(['r-manual', 'r-null']);
      expect(rows.find((r) => r.id === 'r-null')).toMatchObject({
        from_entity_id: 'ana',
        to_entity_id: 'ben',
        relation_type: 'colleague_of',
        edge_kind: 'person',
      });
    });

    it('skips ended, deleted and dead-endpoint rows', () => {
      entity('gone', 'Contact', { isCurrent: 0 });
      relate('r-ended', 'ana', 'ben', { isCurrent: 0 });
      relate('r-deleted', 'ana', 'ben', { deletedAt: '2026-01-01' });
      relate('r-dead', 'ana', 'gone');

      expect(edgeIds()).toEqual([]);
    });

    it('skips hidden-source and inferred rows', () => {
      relate('r-gmail', 'ana', 'ben', { source: 'gmail' });
      relate('r-calendar', 'ana', 'ben', { source: ' Calendar ' });
      relate('r-inferred', 'ana', 'ben', { source: 'inferred' });
      relate('r-apple', 'ana', 'ben', { source: 'apple-contacts' });

      expect(edgeIds()).toEqual(['r-apple']);
    });

    it('walks only the person types and current works_at', () => {
      entity('meeting', 'Meeting');
      relate('r-marker', 'me', 'ana');
      relate('r-met', 'ana', 'ben', { type: 'met_at' });
      relate('r-task', 'ana', 'ben', { type: 'task_for' });
      relate('r-part', 'ana', 'meeting', { type: 'participated_in' });
      relate('r-legacy', 'ana', 'ben', { type: 'colleagues' });
      relate('w-now', 'ana', 'acme', {
        type: 'works_at',
        properties: { is_current: true },
      });
      relate('w-now-int', 'ben', 'acme', {
        type: 'works_at',
        properties: { is_current: 1 },
      });
      relate('w-string', 'ben', 'acme', {
        type: 'works_at',
        properties: { is_current: 'true' },
      });
      relate('w-ended', 'ana', 'acme', {
        type: 'works_at',
        properties: { is_current: false },
      });
      relate('w-unset', 'ana', 'acme', { type: 'works_at', properties: null });
      relate('w-person', 'ana', 'ben', {
        type: 'works_at',
        properties: { is_current: true },
      });

      const rows = repo.listPathEdges();
      expect(rows.map((r) => r.id).sort()).toEqual([
        'w-now',
        'w-now-int',
        'w-string',
      ]);
      expect(rows.every((r) => r.edge_kind === 'employer')).toBe(true);
    });
  });

  describe('lastInteractionAt', () => {
    it('returns the stored recency of each existing id', () => {
      entity('ana', 'Contact', { lastInteractionAt: '2026-05-01T00:00:00Z' });
      entity('ben');

      const rows = repo
        .lastInteractionAt(['ana', 'ben', 'missing'])
        .sort((a, b) => (a.id < b.id ? -1 : 1));
      expect(rows).toEqual([
        { id: 'ana', last_interaction_at: '2026-05-01T00:00:00Z' },
        { id: 'ben', last_interaction_at: null },
      ]);
    });

    it('reads nothing for no ids', () => {
      expect(repo.lastInteractionAt([])).toEqual([]);
    });
  });

  describe('entityTypeOf (Story 95.5)', () => {
    it('returns the type of a live entity', () => {
      entity('acme', 'Company');
      entity('ana');

      expect(repo.entityTypeOf('acme')).toBe('Company');
      expect(repo.entityTypeOf('ana')).toBe('Contact');
    });

    it('returns null for a missing, ended or deleted entity', () => {
      entity('ended', 'Company', { isCurrent: 0 });
      entity('gone', 'Company', { deletedAt: '2026-01-01T00:00:00Z' });

      expect(repo.entityTypeOf('missing')).toBeNull();
      expect(repo.entityTypeOf('ended')).toBeNull();
      expect(repo.entityTypeOf('gone')).toBeNull();
    });
  });
  describe('with an agent scope (Story 95.6)', () => {
    const scope = createAgentReadScope();
    const sensitive = (...ids: string[]) =>
      ids.forEach((id) =>
        db
          .prepare(
            `INSERT INTO entity_sensitivity (entity_id, marked_at) VALUES (?, '2026-12-30')`
          )
          .run(id)
      );

    beforeEach(() => {
      entity('me', 'User');
      for (const id of ['ana', 'ben', 'cleo', 'dan']) entity(id);
      entity('acme', 'Company');
      entity('secret-note', 'Note');
      relate('m-ana', 'me', 'ana');
      relate('m-cleo', 'me', 'cleo');
      relate('ana-ben', 'ana', 'ben');
      relate('ana-cleo', 'ana', 'cleo');
      relate('dan-ben', 'dan', 'ben', { type: 'colleague_of' });
      relate('ana-acme', 'ana', 'acme', {
        type: 'works_at',
        properties: { is_current: true },
      });
      relate('ben-acme', 'ben', 'acme', {
        type: 'works_at',
        properties: { is_current: true },
      });
      relate('note-dan', 'secret-note', 'dan', { type: 'has_note' });
    });

    it('pins the edge read to agent-visible endpoint types', () => {
      // listPathEdges adds only the sensitivity part of the scope: its
      // endpoints must be types an agent may see.
      expect(isAgentVisibleType('Contact')).toBe(true);
      expect(isAgentVisibleType('Company')).toBe(true);
      expect(isAgentVisibleType('User')).toBe(false);
      expect(isAgentVisibleType('Task')).toBe(false);
      entity('task-1', 'Task');
      relate('ana-task', 'ana', 'task-1', { type: 'colleague_of' });
      relate('ben-me', 'ben', 'me', { type: 'colleague_of' });
      relate('me-acme', 'me', 'acme', {
        type: 'works_at',
        properties: { is_current: true },
      });
      const ids = repo.listPathEdges(scope).map((r) => r.id);
      expect(ids).not.toContain('ana-task');
      expect(ids).not.toContain('ben-me');
      expect(ids).not.toContain('me-acme');
      expect(ids).toContain('ana-ben');
    });

    it('reads the same as unscoped when nothing is hidden', () => {
      expect(
        repo
          .listPathEdges(scope)
          .map((r) => r.id)
          .sort()
      ).toEqual(edgeIds());
      expect(repo.listMarkedContactIds(scope).sort()).toEqual(['ana', 'cleo']);
    });

    it('drops every edge touching a sensitive contact or company', () => {
      sensitive('cleo', 'acme');
      expect(
        repo
          .listPathEdges(scope)
          .map((r) => r.id)
          .sort()
      ).toEqual(['ana-ben', 'dan-ben']);
      expect(edgeIds()).toContain('ana-cleo');
    });

    it('drops edges of a contact attached to a sensitive entity', () => {
      sensitive('secret-note');
      expect(repo.listPathEdges(scope).map((r) => r.id)).not.toContain(
        'dan-ben'
      );
    });

    it('keeps only in-scope marked contacts (the User is never scoped)', () => {
      sensitive('cleo');
      expect(repo.listMarkedContactIds(scope)).toEqual(['ana']);
      expect(repo.listMarkedContactIds().sort()).toEqual(['ana', 'cleo']);
    });

    it('reads recency only for in-scope ids', () => {
      sensitive('cleo');
      expect(
        repo.lastInteractionAt(['ana', 'cleo'], scope).map((r) => r.id)
      ).toEqual(['ana']);
    });
  });
});
