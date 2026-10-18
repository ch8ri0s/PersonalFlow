// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityBatchService Unit Tests
 *
 * Uses real SQLite (:memory:) so batchCreate / batchUpdate / batchDelete
 * exercise the actual SQL statements and transaction wrappers.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import { EntityBatchService } from '../../../../../src/services/kg/batch/EntityBatchService';
import { EntityEventEmitter } from '../../../../../src/services/kg/events/EntityEventEmitter';
import { createTransactionEnabledDatabaseWrapper } from '../../../../helpers/facade-factory';

const MINIMAL_SCHEMA = `
  CREATE TABLE IF NOT EXISTS entities (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    name TEXT,
    properties JSON DEFAULT '{}',
    confidence REAL DEFAULT 1.0,
    source TEXT,
    source_metadata TEXT DEFAULT '{}',
    is_current INTEGER DEFAULT 1,
    valid_from DATETIME,
    valid_to DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME,
    created_by TEXT,
    updated_by TEXT
  );

  CREATE TABLE IF NOT EXISTS relations (
    id TEXT PRIMARY KEY,
    from_entity_id TEXT NOT NULL,
    to_entity_id TEXT NOT NULL,
    relation_type TEXT NOT NULL,
    properties JSON DEFAULT '{}',
    confidence REAL DEFAULT 1.0,
    source TEXT,
    is_current INTEGER DEFAULT 1,
    valid_to DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME,
    created_by TEXT,
    updated_by TEXT
  );

  -- Canonical shape (20251001000000-create-kg-core-tables): the batch update
  -- path writes field_update observations (Story 40.2).
  CREATE TABLE IF NOT EXISTS observations (
    id TEXT PRIMARY KEY,
    entity_id TEXT NOT NULL,
    observed_at DATETIME NOT NULL,
    observer_type TEXT NOT NULL,
    observation_type TEXT NOT NULL,
    data JSON,
    confidence REAL DEFAULT 1.0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`;

describe('EntityBatchService', () => {
  let db: Database.Database;
  let dbWrapper: any;
  let service: EntityBatchService;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(MINIMAL_SCHEMA);
    dbWrapper = createTransactionEnabledDatabaseWrapper(db);
    service = new EntityBatchService(dbWrapper);
    (service as any).initialized = true;
  });

  afterEach(() => {
    if (db.open) db.close();
    vi.clearAllMocks();
  });

  function insertEntity(
    id: string,
    type = 'Contact',
    name = 'Test Entity',
    properties: Record<string, unknown> = {}
  ): void {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?)`
    ).run(id, type, name, JSON.stringify(properties), now, now);
  }

  // ── batchCreate ──────────────────────────────────────────────────────────────

  describe('batchCreate', () => {
    it('returns zero counts for an empty input', async () => {
      const result = await service.batchCreate([]);
      expect(result.success).toBe(true);
      const data = result.data!;
      expect(data.total).toBe(0);
      expect(data.successful).toBe(0);
      expect(data.failed).toBe(0);
      expect(data.errors).toHaveLength(0);
      expect(data.entities).toHaveLength(0);
    });

    it('creates a valid entity and returns it in the entities array', async () => {
      const result = await service.batchCreate([
        { type: 'Contact', data: { first_name: 'Alice', last_name: 'Smith' } },
      ]);
      expect(result.success).toBe(true);
      const data = result.data!;
      expect(data.total).toBe(1);
      expect(data.successful).toBe(1);
      expect(data.failed).toBe(0);
      expect(data.entities).toHaveLength(1);
      expect(data.entities[0].name).toBe('Alice Smith');
      expect(data.entities[0].type).toBe('Contact');
    });

    it('does not insert an entity that fails validation', async () => {
      const validationService = (service as any).validationService;
      vi.spyOn(validationService, 'validateEntity').mockResolvedValue({
        success: false,
        error: 'Required field missing',
      });

      const result = await service.batchCreate([{ type: 'Contact', data: {} }]);
      expect(result.success).toBe(true);
      const data = result.data!;
      expect(data.total).toBe(1);
      expect(data.failed).toBe(1);
      expect(data.successful).toBe(0);
      expect(data.entities).toHaveLength(0);
      expect(data.errors).toHaveLength(1);
      expect(data.errors[0].index).toBe(0);
      expect(data.errors[0].error).toContain('Validation failed');

      const rows = db.prepare('SELECT COUNT(*) AS c FROM entities').get() as {
        c: number;
      };
      expect(rows.c).toBe(0);
    });

    it('inserts only the entities that pass validation in a mixed batch', async () => {
      const validationService = (service as any).validationService;
      let callCount = 0;
      vi.spyOn(validationService, 'validateEntity').mockImplementation(
        async () => {
          callCount++;
          if (callCount === 1) return { success: true };
          return { success: false, error: 'Bad data' };
        }
      );

      const result = await service.batchCreate([
        { type: 'Contact', data: { first_name: 'Alice', last_name: 'Smith' } },
        { type: 'Contact', data: {} },
      ]);
      expect(result.success).toBe(true);
      const data = result.data!;
      expect(data.total).toBe(2);
      expect(data.failed).toBe(1);
      expect(data.successful).toBe(1);
      // Counts must add up — the old code double-counted failed rows
      expect(data.successful + data.failed).toBe(data.total);
      expect(data.entities).toHaveLength(1);
      expect(data.entities[0].name).toBe('Alice Smith');
      expect(data.errors).toHaveLength(1);
      expect(data.errors[0].index).toBe(1);
      expect(data.errors[0].error).toContain('Validation failed');

      const rows = db.prepare('SELECT COUNT(*) AS c FROM entities').get() as {
        c: number;
      };
      expect(rows.c).toBe(1);
    });

    it('emits one "created" event per successfully-created entity after batch commit (Story 45.1)', async () => {
      const emitter = new EntityEventEmitter();
      const batchService = new EntityBatchService(dbWrapper, emitter);
      (batchService as any).initialized = true;
      const handler = vi.fn();
      emitter.on('created', handler);

      const result = await batchService.batchCreate([
        { type: 'Contact', data: { first_name: 'A', last_name: 'One' } },
        { type: 'Contact', data: { first_name: 'B', last_name: 'Two' } },
        { type: 'Contact', data: { first_name: 'C', last_name: 'Three' } },
      ]);

      expect(result.success).toBe(true);
      expect(result.data!.successful).toBe(3);
      await new Promise(setImmediate);

      expect(handler).toHaveBeenCalledTimes(3);
      // Verify each emitted entity matches a row in result.entities
      const emittedIds = handler.mock.calls
        .map((c: any[]) => c[0].entity.id)
        .sort();
      const resultIds = result.data!.entities.map((e) => e.id).sort();
      expect(emittedIds).toEqual(resultIds);
    });

    it('emits ZERO events if the batch transaction throws / rolls back (Story 45.1)', async () => {
      const emitter = new EntityEventEmitter();
      const batchService = new EntityBatchService(dbWrapper, emitter);
      (batchService as any).initialized = true;
      const handler = vi.fn();
      emitter.on('created', handler);

      // Trigger failure by stubbing withTransaction to throw, simulating a
      // full transaction rollback where nothing lands in result.entities.
      const originalDb = (batchService as any).db;
      const faultyDb = {
        ...originalDb,
        withTransaction: () => {
          throw new Error('Simulated transaction failure');
        },
      };
      (batchService as any).db = faultyDb;

      const result = await batchService.batchCreate([
        { type: 'Contact', data: { first_name: 'D', last_name: 'Four' } },
      ]);

      await new Promise(setImmediate);

      // safeExecute catches the throw → result.success is false, handler never called
      expect(result.success).toBe(false);
      expect(handler).not.toHaveBeenCalled();
    });
  });

  // ── batchUpdate ──────────────────────────────────────────────────────────────

  describe('batchUpdate', () => {
    it('returns zero counts for an empty input', async () => {
      const result = await service.batchUpdate([]);
      expect(result.success).toBe(true);
      const data = result.data!;
      expect(data.total).toBe(0);
      expect(data.successful).toBe(0);
      expect(data.failed).toBe(0);
    });

    it('records a failure when the entity id does not exist', async () => {
      const result = await service.batchUpdate([
        { id: 'nonexistent-id', data: { first_name: 'New' } },
      ]);
      expect(result.success).toBe(true);
      const data = result.data!;
      expect(data.total).toBe(1);
      expect(data.failed).toBe(1);
      expect(data.successful).toBe(0);
      expect(data.errors[0].error).toBe('Entity not found');
    });

    it('returns the newly-written confidence, not the stale one', async () => {
      insertEntity('upd-conf', 'Contact', 'Conf Test', { first_name: 'A' });

      const result = await service.batchUpdate([
        { id: 'upd-conf', data: { first_name: 'B' }, confidence: 0.42 },
      ]);
      expect(result.success).toBe(true);
      // The returned entity must report what was written to the DB
      expect(result.data!.entities[0].confidence).toBe(0.42);
      const row = db
        .prepare('SELECT confidence FROM entities WHERE id = ?')
        .get('upd-conf') as any;
      expect(row.confidence).toBe(0.42);
    });

    it('merges incoming data with existing properties', async () => {
      insertEntity('upd-1', 'Contact', 'Old Name', {
        first_name: 'Old',
        last_name: 'Name',
      });

      const result = await service.batchUpdate([
        { id: 'upd-1', data: { first_name: 'New' } },
      ]);
      expect(result.success).toBe(true);
      const data = result.data!;
      expect(data.successful).toBe(1);
      expect(data.failed).toBe(0);
      expect(data.entities[0].id).toBe('upd-1');
      expect(data.entities[0].properties.first_name).toBe('New');
      expect(data.entities[0].properties.last_name).toBe('Name');
    });
  });

  // ── batchDelete ──────────────────────────────────────────────────────────────

  describe('batchDelete', () => {
    it('returns zero counts for an empty input', async () => {
      const result = await service.batchDelete([]);
      expect(result.success).toBe(true);
      const data = result.data!;
      expect(data.total).toBe(0);
      expect(data.successful).toBe(0);
      expect(data.failed).toBe(0);
    });

    it('soft-deletes an existing entity (is_current becomes 0)', async () => {
      insertEntity('del-1', 'Contact', 'Delete Me');

      const result = await service.batchDelete(['del-1']);
      expect(result.success).toBe(true);
      const data = result.data!;
      expect(data.total).toBe(1);
      expect(data.successful).toBe(1);
      expect(data.failed).toBe(0);

      const row = db
        .prepare('SELECT is_current FROM entities WHERE id = ?')
        .get('del-1') as any;
      expect(row).not.toBeNull();
      expect(row.is_current).toBe(0);
    });

    it('writes the full tombstone (deleted_at, valid_to) like single delete', async () => {
      insertEntity('del-2');

      const result = await service.batchDelete(['del-2']);
      expect(result.success).toBe(true);

      const row = db
        .prepare(
          'SELECT is_current, deleted_at, valid_to FROM entities WHERE id = ?'
        )
        .get('del-2') as any;
      expect(row.is_current).toBe(0);
      expect(row.deleted_at).not.toBeNull();
      expect(row.valid_to).not.toBeNull();
    });

    it('cascades the soft delete to the entity relations', async () => {
      insertEntity('del-3');
      insertEntity('email-1', 'Email', 'a@b.c');
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, created_at, updated_at)
         VALUES ('rel-1', 'del-3', 'email-1', 'has_email', ?, ?)`
      ).run(now, now);

      const result = await service.batchDelete(['del-3']);
      expect(result.success).toBe(true);

      const rel = db
        .prepare('SELECT is_current, deleted_at FROM relations WHERE id = ?')
        .get('rel-1') as any;
      expect(rel.is_current).toBe(0);
      expect(rel.deleted_at).not.toBeNull();
    });

    it('records a failure when the entity id does not exist', async () => {
      const result = await service.batchDelete(['ghost-id']);
      expect(result.success).toBe(true);
      const data = result.data!;
      expect(data.total).toBe(1);
      expect(data.failed).toBe(1);
      expect(data.successful).toBe(0);
      expect(data.errors[0].error).toBe('Entity not found');
    });
  });

  // ── batchGet ─────────────────────────────────────────────────────────────────

  describe('batchGet', () => {
    it('returns an empty array for empty input', async () => {
      const result = await service.batchGet([]);
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('returns a parsed entity for an existing id', async () => {
      insertEntity('get-1', 'Company', 'Acme Corp', { name: 'Acme Corp' });

      const result = await service.batchGet(['get-1']);
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      const entity = result.data![0];
      expect(entity.id).toBe('get-1');
      expect(entity.type).toBe('Company');
      expect(entity.name).toBe('Acme Corp');
      expect(typeof entity.properties).toBe('object');
      expect(entity.properties.name).toBe('Acme Corp');
    });

    it('returns only entities that exist (ignores unknown ids)', async () => {
      insertEntity('get-2', 'Contact', 'Known');

      const result = await service.batchGet(['get-2', 'unknown-999']);
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data![0].id).toBe('get-2');
    });

    it('excludes soft-deleted entities', async () => {
      insertEntity('del-soft', 'Contact', 'Soft Deleted');
      db.prepare('UPDATE entities SET is_current = 0 WHERE id = ?').run(
        'del-soft'
      );

      const result = await service.batchGet(['del-soft']);
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(0);
    });
  });
});
