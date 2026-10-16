// SPDX-License-Identifier: EUPL-1.2
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import { describe, it, expect, beforeEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import { WriteBackQueueRepository } from '../../../src/plugins/apple-contacts/repositories/WriteBackQueueRepository';
import { randomUUID } from 'crypto';

// Mock logger
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

function createTestDb(): any {
  const db = new Database(':memory:');

  // Create the entities table (FK target)
  db.exec(`
    CREATE TABLE entities (
      id TEXT PRIMARY KEY,
      name TEXT,
      entity_type TEXT,
      is_current INTEGER DEFAULT 1,
      valid_from DATETIME DEFAULT CURRENT_TIMESTAMP,
      valid_to DATETIME
    )
  `);

  // Create the write_back_queue table
  db.exec(`
    CREATE TABLE write_back_queue (
      id TEXT PRIMARY KEY,
      contact_id TEXT NOT NULL,
      apple_identifier TEXT NOT NULL,
      field_name TEXT NOT NULL,
      old_value TEXT,
      new_value TEXT,
      queued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      processed_at DATETIME,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK(status IN ('pending', 'processing', 'completed', 'failed')),
      retry_count INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      FOREIGN KEY (contact_id) REFERENCES entities(id) ON DELETE CASCADE
    )
  `);

  db.exec(
    `CREATE INDEX idx_write_back_queue_status ON write_back_queue(status)`
  );
  db.exec(
    `CREATE INDEX idx_write_back_queue_contact ON write_back_queue(contact_id)`
  );

  // Insert test entities for FK (using UUIDs)
  db.exec(`
    INSERT INTO entities (id, name, entity_type) VALUES ('a0000000-0000-4000-a000-000000000001', 'John Doe', 'person')
  `);
  db.exec(`
    INSERT INTO entities (id, name, entity_type) VALUES ('b0000000-0000-4000-a000-000000000002', 'Jane Smith', 'person')
  `);

  // Wrap as DatabaseService-like object
  return {
    prepare: (sql: string) => db.prepare(sql),
    beginTransaction: async () => db.exec('BEGIN'),
    commitTransaction: async () => db.exec('COMMIT'),
    rollbackTransaction: async () => db.exec('ROLLBACK'),
  };
}

function makeEntry(overrides: Record<string, any> = {}) {
  return {
    id: randomUUID(),
    contact_id: 'a0000000-0000-4000-a000-000000000001',
    apple_identifier: 'APPLE-123',
    field_name: 'first_name',
    old_value: 'John',
    new_value: 'Jonathan',
    queued_at: new Date().toISOString(),
    processed_at: null,
    status: 'pending' as const,
    retry_count: 0,
    error_message: null,
    ...overrides,
  };
}

describe('WriteBackQueueRepository', () => {
  let repo: WriteBackQueueRepository;

  beforeEach(() => {
    const dbService = createTestDb();
    repo = new WriteBackQueueRepository(dbService);
  });

  describe('enqueue', () => {
    it('should insert a new entry', async () => {
      const entry = makeEntry();
      await repo.enqueue(entry);

      const stats = await repo.getQueueStats();
      expect(stats.total).toBe(1);
      expect(stats.pending).toBe(1);
    });

    it('should reject invalid entry data', async () => {
      const entry = makeEntry({ id: 'not-a-uuid' });
      await expect(repo.enqueue(entry)).rejects.toThrow(
        'Write-back entry validation failed'
      );
    });
  });

  describe('dequeue', () => {
    it('should return oldest pending entries and mark as processing', async () => {
      const entry1 = makeEntry({
        queued_at: '2026-03-01T00:00:00.000Z',
      });
      const entry2 = makeEntry({
        queued_at: '2026-03-02T00:00:00.000Z',
      });
      const entry3 = makeEntry({
        queued_at: '2026-03-03T00:00:00.000Z',
      });

      await repo.enqueue(entry1);
      await repo.enqueue(entry2);
      await repo.enqueue(entry3);

      const batch = await repo.dequeue(2);
      expect(batch).toHaveLength(2);
      expect(batch[0].id).toBe(entry1.id);
      expect(batch[1].id).toBe(entry2.id);

      // Verify they're now processing
      const stats = await repo.getQueueStats();
      expect(stats.processing).toBe(2);
      expect(stats.pending).toBe(1);
    });

    it('should return empty array when no pending entries', async () => {
      const batch = await repo.dequeue(5);
      expect(batch).toHaveLength(0);
    });
  });

  describe('markCompleted', () => {
    it('should mark entry as completed with timestamp', async () => {
      const entry = makeEntry();
      await repo.enqueue(entry);
      await repo.markCompleted(entry.id);

      const stats = await repo.getQueueStats();
      expect(stats.completed).toBe(1);
      expect(stats.pending).toBe(0);
    });
  });

  describe('markFailed', () => {
    it('should mark entry as failed with error message and increment retry_count', async () => {
      const entry = makeEntry();
      await repo.enqueue(entry);
      await repo.markFailed(entry.id, 'Permission denied');

      const entries = await repo.findByContactId(
        'a0000000-0000-4000-a000-000000000001'
      );
      const failed = entries.find((e) => e.id === entry.id);
      expect(failed).toBeDefined();
      expect(failed!.status).toBe('failed');
      expect(failed!.error_message).toBe('Permission denied');
      expect(failed!.retry_count).toBe(1);
    });
  });

  describe('requeue', () => {
    it('moves processing rows back to pending without counting a retry', async () => {
      const e1 = makeEntry();
      const e2 = makeEntry();
      await repo.enqueue(e1);
      await repo.enqueue(e2);
      await repo.dequeue(10);

      const count = await repo.requeue([e1.id, e2.id]);

      expect(count).toBe(2);
      const rows = await repo.findByContactId(
        'a0000000-0000-4000-a000-000000000001'
      );
      for (const row of rows) {
        expect(row.status).toBe('pending');
        expect(row.retry_count).toBe(0);
        expect(row.error_message).toBeNull();
      }
      // The requeued rows are dequeued again by the next drain.
      expect(await repo.dequeue(10)).toHaveLength(2);
    });

    it('leaves rows that are no longer processing alone', async () => {
      const done = makeEntry();
      const failed = makeEntry();
      await repo.enqueue(done);
      await repo.enqueue(failed);
      await repo.dequeue(10);
      await repo.markCompleted(done.id);
      await repo.markFailed(failed.id, 'boom');

      expect(await repo.requeue([done.id, failed.id])).toBe(0);

      const stats = await repo.getQueueStats();
      expect(stats.completed).toBe(1);
      expect(stats.failed).toBe(1);
      expect(stats.pending).toBe(0);
    });

    it('is a no-op for an empty id list', async () => {
      expect(await repo.requeue([])).toBe(0);
    });

    it('rethrows a database error', async () => {
      const broken = new WriteBackQueueRepository({
        prepare: () => {
          throw new Error('db closed');
        },
      } as any);

      await expect(broken.requeue(['x'])).rejects.toThrow('db closed');
    });
  });

  describe('getQueueStats', () => {
    it('should return correct counts by status', async () => {
      const e1 = makeEntry();
      const e2 = makeEntry();
      const e3 = makeEntry();

      await repo.enqueue(e1);
      await repo.enqueue(e2);
      await repo.enqueue(e3);

      await repo.markCompleted(e1.id);
      await repo.markFailed(e2.id, 'Error');

      const stats = await repo.getQueueStats();
      expect(stats.total).toBe(3);
      expect(stats.pending).toBe(1);
      expect(stats.completed).toBe(1);
      expect(stats.failed).toBe(1);
      expect(stats.processing).toBe(0);
    });

    it('should return all zeros for empty queue', async () => {
      const stats = await repo.getQueueStats();
      expect(stats).toEqual({
        total: 0,
        pending: 0,
        processing: 0,
        completed: 0,
        failed: 0,
      });
    });
  });

  describe('retryFailed', () => {
    it('should reset failed entries with retry_count below max back to pending', async () => {
      const e1 = makeEntry();
      const e2 = makeEntry();

      await repo.enqueue(e1);
      await repo.enqueue(e2);

      // Fail both once
      await repo.markFailed(e1.id, 'Error 1');
      await repo.markFailed(e2.id, 'Error 2');

      // Fail e1 two more times (total 3)
      await repo.markFailed(e1.id, 'Error 1 again');
      await repo.markFailed(e1.id, 'Error 1 third time');

      // Retry with maxRetries=3: e2 should reset (retry_count=1 < 3), e1 should not (retry_count=3)
      const count = await repo.retryFailed(3);
      expect(count).toBe(1);

      const stats = await repo.getQueueStats();
      expect(stats.pending).toBe(1);
      expect(stats.failed).toBe(1);
    });

    it('should clear error message when retrying', async () => {
      const entry = makeEntry();
      await repo.enqueue(entry);
      await repo.markFailed(entry.id, 'Some error');

      await repo.retryFailed(3);

      const entries = await repo.findByContactId(
        'a0000000-0000-4000-a000-000000000001'
      );
      const retried = entries.find((e) => e.id === entry.id);
      expect(retried!.status).toBe('pending');
      expect(retried!.error_message).toBeNull();
    });
  });

  describe('findByContactId', () => {
    it('should return entries for a specific contact', async () => {
      const e1 = makeEntry({
        contact_id: 'a0000000-0000-4000-a000-000000000001',
      });
      const e2 = makeEntry({
        contact_id: 'b0000000-0000-4000-a000-000000000002',
        apple_identifier: 'APPLE-456',
      });
      const e3 = makeEntry({
        contact_id: 'a0000000-0000-4000-a000-000000000001',
      });

      await repo.enqueue(e1);
      await repo.enqueue(e2);
      await repo.enqueue(e3);

      const results = await repo.findByContactId(
        'a0000000-0000-4000-a000-000000000001'
      );
      expect(results).toHaveLength(2);
      expect(
        results.every(
          (r) => r.contact_id === 'a0000000-0000-4000-a000-000000000001'
        )
      ).toBe(true);
    });

    it('should return empty array for unknown contact', async () => {
      const results = await repo.findByContactId('nonexistent');
      expect(results).toHaveLength(0);
    });
  });
});
