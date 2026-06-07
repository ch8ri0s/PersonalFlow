// SPDX-License-Identifier: EUPL-1.2
vi.unmock('better-sqlite3-multiple-ciphers');
vi.unmock('better-sqlite3');
vi.unmock('fs');

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3-multiple-ciphers';
import {
  OfflineQueueRepository,
  type OfflineQueueRow,
} from '../../../src/repositories/OfflineQueueRepository';

function createTestDb() {
  const sqliteDb = new Database(':memory:');
  // Schema mirrors migration 20260218000000-add-offline-queue.
  const schemaSql = `
    CREATE TABLE offline_queue (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      payload TEXT NOT NULL,
      created_at TEXT NOT NULL,
      retry_count INTEGER NOT NULL DEFAULT 0,
      max_retries INTEGER NOT NULL DEFAULT 3,
      last_error TEXT
    );
    CREATE INDEX idx_offline_queue_created_at ON offline_queue(created_at);
  `;
  sqliteDb.exec(schemaSql);
  const dbService = {
    db: sqliteDb,
    withTransaction<R>(cb: () => R): R {
      return sqliteDb.transaction(cb)();
    },
  } as any;
  return { sqliteDb, dbService };
}

function makeRow(overrides: Partial<OfflineQueueRow> = {}): OfflineQueueRow {
  return {
    id: `op-${Math.random()}`,
    type: 'gmail_sync',
    payload: JSON.stringify({ account_id: '123' }),
    created_at: new Date().toISOString(),
    retry_count: 0,
    max_retries: 3,
    last_error: null,
    ...overrides,
  };
}

describe('OfflineQueueRepository', () => {
  let sqliteDb: Database.Database;
  let repo: OfflineQueueRepository;

  beforeEach(() => {
    const testDb = createTestDb();
    sqliteDb = testDb.sqliteDb;
    repo = new OfflineQueueRepository(testDb.dbService);
  });

  afterEach(() => {
    sqliteDb.close();
  });

  it('insertOperation then findAllOrdered returns the row with payload as stored JSON string', () => {
    const row = makeRow({
      id: 'op-1',
      payload: JSON.stringify({ account_id: 'abc' }),
    });
    repo.insertOperation(row);

    const rows = repo.findAllOrdered();
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe('op-1');
    expect(typeof rows[0].payload).toBe('string');
    expect(rows[0].payload).toBe(JSON.stringify({ account_id: 'abc' }));
    expect(JSON.parse(rows[0].payload)).toEqual({ account_id: 'abc' });
  });

  it('findAllOrdered sorts by created_at ASC', () => {
    repo.insertOperation(
      makeRow({ id: 'late', created_at: '2026-01-02T00:00:00.000Z' })
    );
    repo.insertOperation(
      makeRow({ id: 'early', created_at: '2026-01-01T00:00:00.000Z' })
    );

    const rows = repo.findAllOrdered();
    expect(rows.map((r) => r.id)).toEqual(['early', 'late']);
  });

  it('findAllOrdered returns [] for an empty table', () => {
    expect(repo.findAllOrdered()).toEqual([]);
  });

  it('updateRetryState updates only the matching id', () => {
    repo.insertOperation(makeRow({ id: 'a', retry_count: 0 }));
    repo.insertOperation(makeRow({ id: 'b', retry_count: 0 }));

    repo.updateRetryState('a', 2, 'boom');

    const byId = Object.fromEntries(
      repo.findAllOrdered().map((r) => [r.id, r])
    );
    expect(byId.a.retry_count).toBe(2);
    expect(byId.a.last_error).toBe('boom');
    expect(byId.b.retry_count).toBe(0);
    expect(byId.b.last_error).toBeNull();
  });

  it('updateRetryState with last_error=null persists NULL', () => {
    repo.insertOperation(makeRow({ id: 'a', last_error: 'previous' }));

    repo.updateRetryState('a', 1, null);

    const [row] = repo.findAllOrdered();
    expect(row.retry_count).toBe(1);
    expect(row.last_error).toBeNull();
  });

  it('removeOperation deletes the matching id and leaves others', () => {
    repo.insertOperation(makeRow({ id: 'a' }));
    repo.insertOperation(makeRow({ id: 'b' }));

    repo.removeOperation('a');

    const rows = repo.findAllOrdered();
    expect(rows.map((r) => r.id)).toEqual(['b']);
  });

  it('removeOperation on a missing id is a no-op', () => {
    repo.insertOperation(makeRow({ id: 'a' }));

    expect(() => repo.removeOperation('does-not-exist')).not.toThrow();
    expect(repo.findAllOrdered()).toHaveLength(1);
  });

  describe('unsupported CRUD stubs throw', () => {
    it('create throws', async () => {
      await expect(repo.create()).rejects.toThrow(/insertOperation/);
    });
    it('createMany throws', async () => {
      await expect(repo.createMany()).rejects.toThrow(/insertOperation/);
    });
    it('findById throws', async () => {
      await expect(repo.findById()).rejects.toThrow(/findAllOrdered/);
    });
    it('findByIds throws', async () => {
      await expect(repo.findByIds()).rejects.toThrow(/findAllOrdered/);
    });
    it('update throws', async () => {
      await expect(repo.update()).rejects.toThrow(/updateRetryState/);
    });
    it('delete throws', async () => {
      await expect(repo.delete()).rejects.toThrow(/removeOperation/);
    });
  });
});
