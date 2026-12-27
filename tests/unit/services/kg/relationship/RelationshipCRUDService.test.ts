// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for RelationshipCRUDService — create / read / update / soft-delete
 * / endRelation paths, run against a REAL in-memory SQLite (better-sqlite3,
 * unmocked in this file) wrapped in the same IDatabaseAccess adapter the
 * repository unit tests use. This exercises the actual helpers, real SQL, and
 * the real lifecycle-event emitter end to end.
 *
 * Load-bearing invariants pinned here:
 *   - Mutations broadcast a lifecycle event with the EXACT payload shape
 *     ({ relation, userId, timestamp }); a typo'd/dropped field is silent.
 *   - Soft delete = is_current flag flipped to 0 + valid_to + deleted_at stamped
 *     atomically, created_by preserved (audit trail), updated_by = deleter.
 *   - updateRelation writes valid_to WITHOUT flipping is_current; endRelation
 *     flips is_current AND stamps valid_to.
 *   - `valid_from` is never written (column dropped, Story 56.1) — the schema
 *     below deliberately omits it, so any INSERT/UPDATE touching it would throw.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import Database from 'better-sqlite3';
import { RelationshipCRUDService } from '../../../../../src/services/kg/relationship/RelationshipCRUDService';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';
import type { RelationshipEventPayload } from '../../../../../src/services/kg/events/RelationshipEventEmitter';
import { logger } from '../../../../../src/utils/logger';

function makeDbAccess(rawDb: Database.Database): IDatabaseAccess {
  return {
    db: rawDb,
    prepare: (sql: string) => rawDb.prepare(sql),
    all: async (sql, params) =>
      rawDb.prepare(sql).all(...(params ?? [])) as any[],
    get: async (sql, params) => rawDb.prepare(sql).get(...(params ?? [])),
    run: async (sql, params) =>
      rawDb.prepare(sql).run(...(params ?? [])) as any,
    exec: (sql: string) => rawDb.exec(sql),
    withTransaction: (cb) => rawDb.transaction(cb as any)(),
    beginTransaction: () => rawDb.prepare('BEGIN').run(),
    commit: () => rawDb.prepare('COMMIT').run(),
    commitTransaction: () => rawDb.prepare('COMMIT').run(),
    rollback: () => rawDb.prepare('ROLLBACK').run(),
    rollbackTransaction: () => rawDb.prepare('ROLLBACK').run(),
    isConnected: () => true,
    initialize: async () => {},
  } as IDatabaseAccess;
}

// NOTE: `valid_from` is intentionally ABSENT — the live schema dropped it. If
// production code ever writes it again, these tests fail with a SQLite error.
function createSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT,
      properties TEXT,
      is_current INTEGER NOT NULL DEFAULT 1,
      created_at TEXT,
      updated_at TEXT,
      deleted_at TEXT
    );
    CREATE TABLE relations (
      id TEXT PRIMARY KEY,
      from_entity_id TEXT NOT NULL,
      to_entity_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      properties TEXT,
      confidence REAL DEFAULT 1.0,
      source TEXT,
      is_current INTEGER NOT NULL DEFAULT 1,
      valid_to TEXT,
      created_at TEXT,
      updated_at TEXT,
      deleted_at TEXT,
      created_by TEXT,
      updated_by TEXT
    );
    CREATE INDEX idx_relations_from ON relations(from_entity_id);
    CREATE INDEX idx_relations_to ON relations(to_entity_id);
  `);
}

function seedEntity(db: Database.Database, id: string, type = 'Contact'): void {
  db.prepare(
    'INSERT INTO entities (id, type, name, is_current, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)'
  ).run(id, type, id, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
}

function rawRelationRow(db: Database.Database, id: string): any {
  return db.prepare('SELECT * FROM relations WHERE id = ?').get(id);
}

describe('RelationshipCRUDService', () => {
  let db: Database.Database;
  let service: RelationshipCRUDService;

  beforeEach(() => {
    db = new Database(':memory:');
    createSchema(db);
    seedEntity(db, 'contact-1');
    seedEntity(db, 'company-1', 'Company');
    seedEntity(db, 'email-1', 'Email');
    service = new RelationshipCRUDService(makeDbAccess(db));
    // Isolate CRUD behaviour from relationship-type validation (covered
    // separately); FK existence checks (verifyEntitiesExist) still run.
    service.setValidationEnabled(false);
  });

  afterEach(() => {
    db.close();
  });

  describe('createRelation', () => {
    it('inserts an active row with defaults and returns the built relation', async () => {
      const result = await service.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
        userId: 'user-1',
      });

      expect(result.success).toBe(true);
      const rel = result.data!;
      expect(rel.from_entity_id).toBe('contact-1');
      expect(rel.to_entity_id).toBe('company-1');
      expect(rel.relation_type).toBe('works_at');
      expect(rel.confidence).toBe(1.0);
      expect(rel.source).toBe('manual');
      expect(rel.created_by).toBe('user-1');

      const row = rawRelationRow(db, rel.id);
      expect(row.is_current).toBe(1);
      expect(row.valid_to).toBeNull();
      expect(row.deleted_at).toBeNull();
    });

    it('stores strength inside the properties JSON, not as a column', async () => {
      const result = await service.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
        strength: 0.7,
      });

      const row = rawRelationRow(db, result.data!.id);
      expect(JSON.parse(row.properties)).toMatchObject({ strength: 0.7 });
    });

    it('emits afterCreate with the exact { relation, userId, timestamp } payload', async () => {
      const handler = vi.fn();
      service.getEventEmitter().on('afterCreate', handler);

      const result = await service.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
        userId: 'user-42',
      });

      expect(handler).toHaveBeenCalledTimes(1);
      const p = handler.mock.calls[0][0] as RelationshipEventPayload;
      expect(p.relation.id).toBe(result.data!.id);
      expect(p.userId).toBe('user-42');
      expect(p.timestamp).toBeInstanceOf(Date);
    });

    it('does NOT emit when events are disabled', async () => {
      const handler = vi.fn();
      service.getEventEmitter().on('afterCreate', handler);
      service.setEventsEnabled(false);

      await service.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
      });

      expect(handler).not.toHaveBeenCalled();
    });

    it('fails and inserts nothing when a referenced entity does not exist', async () => {
      const result = await service.createRelation({
        from: 'contact-1',
        to: 'ghost-entity',
        type: 'works_at',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain(
        'to_entity_id ghost-entity does not exist'
      );
      const count = db.prepare('SELECT COUNT(*) as c FROM relations').get() as {
        c: number;
      };
      expect(count.c).toBe(0);
    });
  });

  describe('getRelation', () => {
    it('returns an active relation and null once it is soft-deleted', async () => {
      const created = await service.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
      });
      const id = created.data!.id;

      const found = await service.getRelation(id);
      expect(found.data?.id).toBe(id);

      await service.deleteRelation(id, 'user-1');
      const afterDelete = await service.getRelation(id);
      expect(afterDelete.data).toBeNull();
    });
  });

  describe('deleteRelation (soft delete)', () => {
    it('flips is_current to 0 and stamps valid_to + deleted_at atomically', async () => {
      const created = await service.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
        userId: 'creator-1',
      });
      const id = created.data!.id;

      await service.deleteRelation(id, 'deleter-9');

      const row = rawRelationRow(db, id);
      expect(row.is_current).toBe(0);
      expect(row.valid_to).not.toBeNull();
      expect(row.deleted_at).not.toBeNull();
      // Audit trail: created_by is never overwritten; updated_by = the deleter.
      expect(row.created_by).toBe('creator-1');
      expect(row.updated_by).toBe('deleter-9');
    });

    it('emits afterDelete carrying the pre-delete relation', async () => {
      const created = await service.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
      });
      const handler = vi.fn();
      service.getEventEmitter().on('afterDelete', handler);

      await service.deleteRelation(created.data!.id, 'user-1');

      expect(handler).toHaveBeenCalledTimes(1);
      const p = handler.mock.calls[0][0] as RelationshipEventPayload;
      expect(p.relation.id).toBe(created.data!.id);
      // The relation passed to afterDelete is the row as it was BEFORE delete.
      expect(p.relation.is_current).toBe(true);
      expect(p.userId).toBe('user-1');
    });

    it('fails for an unknown relation id', async () => {
      const result = await service.deleteRelation('nope', 'user-1');
      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });
  });

  describe('updateRelation', () => {
    it('merges properties and writes valid_to WITHOUT flipping is_current', async () => {
      const created = await service.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
        properties: { role: 'engineer' },
      });
      const id = created.data!.id;

      const updated = await service.updateRelation(
        id,
        {
          properties: { role: 'lead', team: 'core' },
          valid_to: '2026-09-01T00:00:00.000Z',
        },
        'editor-1'
      );

      expect(updated.success).toBe(true);
      expect(updated.data!.properties).toMatchObject({
        role: 'lead',
        team: 'core',
      });
      const row = rawRelationRow(db, id);
      // updateRelation must NOT soft-delete: the row stays current.
      expect(row.is_current).toBe(1);
      expect(row.valid_to).toBe('2026-09-01T00:00:00.000Z');
      expect(row.deleted_at).toBeNull();
    });

    it('emits afterUpdate with the reloaded relation', async () => {
      const created = await service.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
      });
      const handler = vi.fn();
      service.getEventEmitter().on('afterUpdate', handler);

      await service.updateRelation(created.data!.id, { confidence: 0.5 });

      expect(handler).toHaveBeenCalledTimes(1);
      const p = handler.mock.calls[0][0] as RelationshipEventPayload;
      expect(p.relation.id).toBe(created.data!.id);
      expect(p.relation.confidence).toBe(0.5);
    });
  });

  describe('endRelation', () => {
    it('sets valid_to = asOfDate AND flips is_current to 0 in one write', async () => {
      const created = await service.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
        properties: { is_current: true },
      });
      const id = created.data!.id;

      const ended = await service.endRelation(
        id,
        '2026-06-30T00:00:00.000Z',
        'sync-user'
      );

      expect(ended.success).toBe(true);
      expect(ended.data!.is_current).toBe(false);
      const row = rawRelationRow(db, id);
      expect(row.is_current).toBe(0);
      expect(row.valid_to).toBe('2026-06-30T00:00:00.000Z');
      // Not a tombstone — endRelation must not set deleted_at.
      expect(row.deleted_at).toBeNull();
    });

    it('keeps the stored created_by when no user is given (Story 95.2)', async () => {
      const created = await service.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
        userId: 'creator-1',
      });
      const id = created.data!.id;
      expect(rawRelationRow(db, id).created_by).toBe('creator-1');

      const ended = await service.endRelation(id, '2026-12-27');

      expect(ended.success).toBe(true);
      expect(rawRelationRow(db, id).created_by).toBe('creator-1');
    });

    it('fails for an unknown relation id', async () => {
      const result = await service.endRelation(
        'nope',
        '2026-06-30T00:00:00.000Z'
      );
      expect(result.success).toBe(false);
    });
  });

  describe('query paths', () => {
    it('getEntityRelations honours direction for one-way stored edges', async () => {
      // works_at is stored contact→company (company is only ever to_entity_id).
      await service.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
      });

      const outgoingFromCompany = await service.getEntityRelations(
        'company-1',
        'outgoing'
      );
      const incomingToCompany = await service.getEntityRelations(
        'company-1',
        'incoming'
      );
      const bothForCompany = await service.getEntityRelations(
        'company-1',
        'both'
      );

      // Company has no outgoing edge, but IS reachable via its incoming edge.
      expect(outgoingFromCompany.data).toHaveLength(0);
      expect(incomingToCompany.data).toHaveLength(1);
      expect(bothForCompany.data).toHaveLength(1);
      expect(incomingToCompany.data![0].from_entity_id).toBe('contact-1');
    });

    it('relationExists is true while active and false after soft delete', async () => {
      const created = await service.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
      });

      const before = await service.relationExists(
        'contact-1',
        'email-1',
        'has_email'
      );
      expect(before.data).toBe(true);

      await service.deleteRelation(created.data!.id, 'user-1');
      const after = await service.relationExists(
        'contact-1',
        'email-1',
        'has_email'
      );
      expect(after.data).toBe(false);
    });

    it('getBatchRelationships groups relations by source entity', async () => {
      await service.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
      });
      await service.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
      });

      const batch = await service.getBatchRelationships(
        ['contact-1'],
        ['works_at', 'has_email']
      );

      expect(batch.success).toBe(true);
      expect(batch.data!['contact-1']).toHaveLength(2);
    });
  });

  describe('valid_from is never written (dropped column)', () => {
    it('create → update → end all succeed against a schema with no valid_from column', async () => {
      // If any of these SQL paths referenced valid_from, better-sqlite3 would
      // throw "no such column: valid_from" and fail this test.
      const created = await service.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
      });
      expect(created.success).toBe(true);

      const updated = await service.updateRelation(created.data!.id, {
        confidence: 0.9,
      });
      expect(updated.success).toBe(true);

      const ended = await service.endRelation(
        created.data!.id,
        '2026-06-30T00:00:00.000Z'
      );
      expect(ended.success).toBe(true);
    });
  });

  // Story 95.1: a person-relation refusal names both contacts. It goes back
  // to the caller, but must never reach a log line (PII) — so it is returned
  // before the generic handleError path, which logs error.message.
  describe('createRelation validation refusal', () => {
    it('returns the naming message without logging any name', async () => {
      db.prepare(
        "INSERT INTO entities (id, type, name, is_current) VALUES ('ana', 'Contact', 'Ana Ruiz', 1), ('ben', 'Contact', 'Ben Ortiz', 1)"
      ).run();
      db.prepare(
        "INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, is_current) VALUES ('r1', 'ben', 'ana', 'knows', 1)"
      ).run();
      service.setValidationEnabled(true);
      await service.initialize(); // registers the validator's default rules
      vi.mocked(logger.error).mockClear();
      vi.mocked(logger.warn).mockClear();
      vi.mocked(logger.info).mockClear();
      vi.mocked(logger.debug).mockClear();

      const result = await service.createRelation({
        from: 'ana',
        to: 'ben',
        type: 'knows',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe(
        'Ana Ruiz and Ben Ortiz are already recorded: Ben Ortiz knows Ana Ruiz'
      );
      // Story 95.2: the stored relation, for the app to word the refusal.
      expect(result.code).toBe('DUPLICATE_RELATION');
      expect(result.details).toEqual({
        from_entity_id: 'ben',
        from_name: 'Ben Ortiz',
        to_entity_id: 'ana',
        to_name: 'Ana Ruiz',
        relation_type: 'knows',
        is_ended: false,
      });
      const logged = (['error', 'warn', 'info', 'debug'] as const).flatMap(
        (level) =>
          vi
            .mocked(logger[level])
            .mock.calls.map((call) => JSON.stringify(call))
      );
      expect(logged).toContainEqual(
        expect.stringContaining('Relationship create refused by validation')
      );
      for (const line of logged) {
        expect(line).not.toMatch(/Ana|Ruiz|Ben|Ortiz/);
      }
    });
  });
});
