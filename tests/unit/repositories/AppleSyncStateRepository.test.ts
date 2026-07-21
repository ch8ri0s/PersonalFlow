/**
 * Unit Tests for AppleSyncStateRepository
 *
 * Tests the repository pattern implementation for Apple Contacts sync state storage.
 * Uses in-memory SQLite database for fast, isolated testing.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Use real better-sqlite3, not the mock - needed for in-memory SQLite tests
vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import {
  AppleSyncStateRepository,
  type SyncState,
} from '../../../src/plugins/apple-contacts/repositories/AppleSyncStateRepository';
import type { DatabaseService } from '../../../src/types/services';
import { randomUUID } from 'crypto';

// Generate predictable UUIDs for test data
const TEST_UUIDS = {
  sync1: randomUUID(),
  sync2: randomUUID(),
  sync3: randomUUID(),
  sync4: randomUUID(),
  sync5: randomUUID(),
  contact1: randomUUID(),
  contact2: randomUUID(),
  contact3: randomUUID(),
};

/**
 * Create a minimal DatabaseService wrapper for AppleSyncStateRepository tests.
 *
 * Note: This uses a custom schema (apple_sync_state table) that isn't part of
 * the standard KG schema, so we can't use createTestDatabaseService() from
 * tests/helpers/test-database.ts directly.
 */
function createAppleSyncTestDbService(db: Database.Database): DatabaseService {
  return {
    db,
    prepare: (sql: string) => db.prepare(sql),
    isConnected: () => db.open,
    isInitialized: () => true,
    initialize: async () => {},
    close: async () => {},
    shutdown: async () => {
      if (db.open) db.close();
    },
    beginTransaction: async () => {
      db.prepare('BEGIN TRANSACTION').run();
    },
    commitTransaction: async () => {
      db.prepare('COMMIT').run();
    },
    rollbackTransaction: async () => {
      db.prepare('ROLLBACK').run();
    },
    dbGet: async (sql: string, params?: any[]) => {
      const stmt = db.prepare(sql);
      return params ? stmt.get(...params) : stmt.get();
    },
    dbAll: async (sql: string, params?: any[]) => {
      const stmt = db.prepare(sql);
      return params ? stmt.all(...params) : stmt.all();
    },
    dbRun: async (sql: string, params?: any[]) => {
      const stmt = db.prepare(sql);
      const result = params ? stmt.run(...params) : stmt.run();
      return {
        changes: result.changes,
        lastID: result.lastInsertRowid as number,
      };
    },
    dbExec: async (sql: string) => {
      db.exec(sql);
    },
    backup: async () => {
      throw new Error('Not implemented');
    },
    restore: async () => {
      throw new Error('Not implemented');
    },
    vacuum: async () => {
      db.exec('VACUUM');
    },
    getTableInfo: async (tableName: string) =>
      db.pragma(`table_info(${tableName})`),
    getTableNames: async () => {
      const tables = db
        .prepare("SELECT name FROM sqlite_master WHERE type='table'")
        .all() as Array<{ name: string }>;
      return tables.map((t) => t.name);
    },
    getIndexes: async (tableName: string) =>
      db.pragma(`index_list(${tableName})`),
    createIndex: async () => {},
    dropIndex: async () => {},
    getVersion: async () => {
      const result = db.prepare('SELECT sqlite_version() as version').get() as {
        version: string;
      };
      return result.version;
    },
    migrate: async () => {},
    runMigrations: async () => {},
    revertLastMigration: async () => {},
    createMigration: () => '',
    getPendingMigrations: async () => [],
    getExecutedMigrations: async () => [],
    getDatabaseStats: async () => ({
      page_count: 0,
      page_size: 4096,
      freelist_count: 0,
      schema_version: 0,
      user_version: 0,
      application_id: 0,
      auto_vacuum: 0,
      incremental_vacuum: 0,
      wal_autocheckpoint: 0,
    }),
    getRawDatabase: () => db,
    getEncryptionKeyStatus: async () => ({
      isSecureStorageAvailable: false,
      hasSecureKey: false,
      hasLegacyKey: false,
      storageMethod: 'none' as const,
    }),
    migrateLegacyEncryptionKey: async () => false,
    regenerateEncryptionKey: async () => {},
    getCurrentEncryptionKey: () => null,
  };
}

// Test database schema
const SYNC_STATE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS entities (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    name TEXT,
    properties JSON,
    is_current INTEGER DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS apple_sync_state (
    id TEXT PRIMARY KEY,
    contact_id TEXT,
    apple_identifier TEXT UNIQUE NOT NULL,
    change_token TEXT,
    last_synced DATETIME NOT NULL,
    sync_status TEXT NOT NULL CHECK(sync_status IN ('pending', 'synced', 'conflict', 'error')),
    sync_direction TEXT NOT NULL CHECK(sync_direction IN ('to_apple', 'from_apple', 'bidirectional')),
    conflict_data JSON,
    metadata JSON,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE INDEX IF NOT EXISTS idx_apple_sync_contact ON apple_sync_state(contact_id);
  CREATE INDEX IF NOT EXISTS idx_apple_sync_status ON apple_sync_state(sync_status);
  CREATE INDEX IF NOT EXISTS idx_apple_sync_identifier ON apple_sync_state(apple_identifier);
`;

describe('AppleSyncStateRepository', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repository: AppleSyncStateRepository;

  beforeEach(() => {
    // Create in-memory database for each test
    db = new Database(':memory:');
    db.exec(SYNC_STATE_SCHEMA);
    // Seed entity rows so findAll JOIN can resolve contact names
    db.prepare('INSERT INTO entities (id, type, name) VALUES (?, ?, ?)').run(
      TEST_UUIDS.contact1,
      'person',
      'Alice Smith'
    );
    db.prepare('INSERT INTO entities (id, type, name) VALUES (?, ?, ?)').run(
      TEST_UUIDS.contact2,
      'person',
      'Bob Jones'
    );
    db.prepare('INSERT INTO entities (id, type, name) VALUES (?, ?, ?)').run(
      TEST_UUIDS.contact3,
      'person',
      'Carol White'
    );
    dbService = createAppleSyncTestDbService(db);
    repository = new AppleSyncStateRepository(dbService);
  });

  afterEach(() => {
    db.close();
  });

  describe('save()', () => {
    it('should save a new sync state', async () => {
      const syncState: SyncState = {
        id: TEST_UUIDS.sync1,
        contact_id: TEST_UUIDS.contact1,
        apple_identifier: 'ABPerson:12345',
        change_token: 'token-abc',
        last_synced: new Date('2025-01-01T00:00:00Z'),
        sync_status: 'synced',
        sync_direction: 'bidirectional',
        metadata: {
          sync_started_at: '2025-01-01T00:00:00Z',
          sync_completed_at: '2025-01-01T00:01:00Z',
        },
      };

      await repository.save(syncState);

      // Verify saved
      const saved = await repository.findByAppleId('ABPerson:12345');
      expect(saved).toBeTruthy();
      expect(saved?.id).toBe(TEST_UUIDS.sync1);
      expect(saved?.contact_id).toBe(TEST_UUIDS.contact1);
      expect(saved?.apple_identifier).toBe('ABPerson:12345');
      expect(saved?.sync_status).toBe('synced');
    });

    it('should update existing sync state (INSERT OR REPLACE)', async () => {
      const syncState: SyncState = {
        id: TEST_UUIDS.sync1,
        contact_id: TEST_UUIDS.contact1,
        apple_identifier: 'ABPerson:12345',
        change_token: 'token-abc',
        last_synced: new Date('2025-01-01T00:00:00Z'),
        sync_status: 'pending',
        sync_direction: 'to_apple',
        metadata: {},
      };

      // Save initial
      await repository.save(syncState);

      // Update
      const updated: SyncState = {
        ...syncState,
        sync_status: 'synced',
        change_token: 'token-xyz',
        last_synced: new Date('2025-01-02T00:00:00Z'),
      };
      await repository.save(updated);

      // Verify updated
      const saved = await repository.findByAppleId('ABPerson:12345');
      expect(saved?.sync_status).toBe('synced');
      expect(saved?.change_token).toBe('token-xyz');
    });

    it('should validate sync state with Zod schema', async () => {
      const invalidState = {
        id: randomUUID(), // Valid UUID but invalid status
        apple_identifier: 'ABPerson:12345',
        last_synced: new Date(),
        sync_status: 'invalid_status', // Invalid enum value
        sync_direction: 'bidirectional',
        metadata: {},
      } as any;

      await expect(repository.save(invalidState)).rejects.toThrow(
        /validation failed/
      );
    });

    it('re-saves a state fetched via findByContactId without throwing (write-back bookkeeping path)', async () => {
      // Reproduces the real write-back flow (AppleContactsWriteBack.executeSyncToApple):
      // fetch the existing sync state, spread it with a few overridden fields,
      // and save it back. rowToSyncState() adds `contact_name` and converts
      // created_at/updated_at to Date objects for readers -- save() must not
      // choke on its own repository's read shape.
      const original: SyncState = {
        id: TEST_UUIDS.sync4,
        contact_id: TEST_UUIDS.contact3,
        apple_identifier: 'ABPerson:writeback-roundtrip',
        change_token: null as unknown as string,
        last_synced: new Date('2025-01-01T00:00:00Z'),
        sync_status: 'pending',
        sync_direction: 'from_apple',
        metadata: {},
      };
      await repository.save(original);

      const fetched = await repository.findByContactId(TEST_UUIDS.contact3);
      expect(fetched).toBeTruthy();
      // Confirms the read shape actually carries the extras that broke save().
      expect(fetched).toHaveProperty('contact_name');
      expect(
        fetched!.created_at === undefined || fetched!.created_at instanceof Date
      ).toBe(true);

      await expect(
        repository.save({
          ...fetched!,
          sync_direction: 'to_apple',
          sync_status: 'synced',
          last_synced: new Date(),
        })
      ).resolves.toBeUndefined();

      const resaved = await repository.findByContactId(TEST_UUIDS.contact3);
      expect(resaved?.sync_status).toBe('synced');
      expect(resaved?.sync_direction).toBe('to_apple');
    });

    it('should handle conflict data correctly', async () => {
      const syncState: SyncState = {
        id: TEST_UUIDS.sync2,
        contact_id: TEST_UUIDS.contact2,
        apple_identifier: 'ABPerson:67890',
        last_synced: new Date('2025-01-01T00:00:00Z'),
        sync_status: 'conflict',
        sync_direction: 'bidirectional',
        conflict_data: {
          local_value: { name: 'John Doe' },
          apple_value: { name: 'J. Doe' },
          field_name: 'name',
          resolution_strategy: 'manual',
        },
        metadata: {},
      };

      await repository.save(syncState);

      const saved = await repository.findByAppleId('ABPerson:67890');
      expect(saved?.conflict_data).toBeTruthy();
      expect(saved?.conflict_data?.field_name).toBe('name');
      expect(saved?.conflict_data?.resolution_strategy).toBe('manual');
    });
  });

  describe('findByAppleId()', () => {
    beforeEach(async () => {
      // Seed test data
      const syncState: SyncState = {
        id: TEST_UUIDS.sync1,
        contact_id: TEST_UUIDS.contact1,
        apple_identifier: 'ABPerson:12345',
        last_synced: new Date('2025-01-01T00:00:00Z'),
        sync_status: 'synced',
        sync_direction: 'bidirectional',
        metadata: {},
      };
      await repository.save(syncState);
    });

    it('should find sync state by Apple identifier', async () => {
      const found = await repository.findByAppleId('ABPerson:12345');

      expect(found).toBeTruthy();
      expect(found?.apple_identifier).toBe('ABPerson:12345');
      expect(found?.contact_id).toBe(TEST_UUIDS.contact1);
    });

    it('should return null for non-existent Apple identifier', async () => {
      const found = await repository.findByAppleId('ABPerson:99999');

      expect(found).toBeNull();
    });

    it('should validate Apple identifier format', async () => {
      await expect(
        repository.findByAppleId('invalid identifier!')
      ).rejects.toThrow();
    });

    it('should parse JSON fields correctly', async () => {
      const syncStateWithMetadata: SyncState = {
        id: TEST_UUIDS.sync2,
        contact_id: TEST_UUIDS.contact2,
        apple_identifier: 'ABPerson:67890',
        last_synced: new Date('2025-01-01T00:00:00Z'),
        sync_status: 'error',
        sync_direction: 'to_apple',
        metadata: {
          error_count: 3,
          last_error: 'Connection timeout',
          retry_count: 2,
        },
      };
      await repository.save(syncStateWithMetadata);

      const found = await repository.findByAppleId('ABPerson:67890');
      expect(found?.metadata.error_count).toBe(3);
      expect(found?.metadata.last_error).toBe('Connection timeout');
    });
  });

  describe('findByContactId()', () => {
    beforeEach(async () => {
      await repository.save({
        id: TEST_UUIDS.sync1,
        contact_id: TEST_UUIDS.contact1,
        apple_identifier: 'ABPerson:12345',
        last_synced: new Date(),
        sync_status: 'synced',
        sync_direction: 'bidirectional',
        metadata: {},
      });
    });

    it('should find sync state by contact ID', async () => {
      const found = await repository.findByContactId(TEST_UUIDS.contact1);

      expect(found).toBeTruthy();
      expect(found?.contact_id).toBe(TEST_UUIDS.contact1);
    });

    it('should return null for non-existent contact', async () => {
      const found = await repository.findByContactId(randomUUID());

      expect(found).toBeNull();
    });
  });

  describe('findAll()', () => {
    beforeEach(async () => {
      // Seed multiple sync states
      const states: SyncState[] = [
        {
          id: TEST_UUIDS.sync1,
          contact_id: TEST_UUIDS.contact1,
          apple_identifier: 'ABPerson:001',
          last_synced: new Date('2025-01-01T00:00:00Z'),
          sync_status: 'synced',
          sync_direction: 'bidirectional',
          metadata: {},
        },
        {
          id: TEST_UUIDS.sync2,
          contact_id: TEST_UUIDS.contact2,
          apple_identifier: 'ABPerson:002',
          last_synced: new Date('2025-01-02T00:00:00Z'),
          sync_status: 'pending',
          sync_direction: 'to_apple',
          metadata: {},
        },
        {
          id: TEST_UUIDS.sync3,
          contact_id: TEST_UUIDS.contact3,
          apple_identifier: 'ABPerson:003',
          last_synced: new Date('2025-01-03T00:00:00Z'),
          sync_status: 'conflict',
          sync_direction: 'from_apple',
          metadata: {},
        },
      ];

      for (const state of states) {
        await repository.save(state);
      }
    });

    it('should find all sync states without filter', async () => {
      const all = await repository.findAll();

      expect(all).toHaveLength(3);
      expect(all.map((s) => s.id)).toContain(TEST_UUIDS.sync1);
      expect(all.map((s) => s.id)).toContain(TEST_UUIDS.sync2);
      expect(all.map((s) => s.id)).toContain(TEST_UUIDS.sync3);
    });

    it('should filter by status', async () => {
      const pending = await repository.findAll({ status: 'pending' });

      expect(pending).toHaveLength(1);
      expect(pending[0].id).toBe(TEST_UUIDS.sync2);
      expect(pending[0].sync_status).toBe('pending');
    });

    it('should filter by direction', async () => {
      const toApple = await repository.findAll({ direction: 'to_apple' });

      expect(toApple).toHaveLength(1);
      expect(toApple[0].id).toBe(TEST_UUIDS.sync2);
    });

    it('should filter by both status and direction', async () => {
      const filtered = await repository.findAll({
        status: 'synced',
        direction: 'bidirectional',
      });

      expect(filtered).toHaveLength(1);
      expect(filtered[0].id).toBe(TEST_UUIDS.sync1);
    });

    it('should return results ordered by last_synced DESC', async () => {
      const all = await repository.findAll();

      // Most recent first
      expect(new Date(all[0].last_synced).getTime()).toBeGreaterThan(
        new Date(all[1].last_synced).getTime()
      );
    });
  });

  describe('findPendingConflicts()', () => {
    beforeEach(async () => {
      const states: SyncState[] = [
        {
          id: TEST_UUIDS.sync1,
          apple_identifier: 'ABPerson:001',
          last_synced: new Date('2025-01-01T00:00:00Z'),
          sync_status: 'synced',
          sync_direction: 'bidirectional',
          metadata: {},
        },
        {
          id: TEST_UUIDS.sync2,
          apple_identifier: 'ABPerson:002',
          last_synced: new Date('2025-01-02T00:00:00Z'),
          sync_status: 'conflict',
          sync_direction: 'bidirectional',
          conflict_data: {
            local_value: 'A',
            apple_value: 'B',
            field_name: 'name',
          },
          metadata: {},
        },
        {
          id: TEST_UUIDS.sync3,
          apple_identifier: 'ABPerson:003',
          last_synced: new Date('2025-01-03T00:00:00Z'),
          sync_status: 'conflict',
          sync_direction: 'to_apple',
          conflict_data: {
            local_value: 'X',
            apple_value: 'Y',
            field_name: 'email',
          },
          metadata: {},
        },
      ];

      for (const state of states) {
        await repository.save(state);
      }
    });

    it('should find only conflicts', async () => {
      const conflicts = await repository.findPendingConflicts();

      expect(conflicts).toHaveLength(2);
      expect(conflicts.every((c) => c.sync_status === 'conflict')).toBe(true);
    });

    it('should order conflicts by last_synced DESC', async () => {
      const conflicts = await repository.findPendingConflicts();

      expect(conflicts[0].id).toBe(TEST_UUIDS.sync3); // Most recent
      expect(conflicts[1].id).toBe(TEST_UUIDS.sync2);
    });
  });

  describe('updateStatus()', () => {
    beforeEach(async () => {
      await repository.save({
        id: TEST_UUIDS.sync1,
        apple_identifier: 'ABPerson:12345',
        last_synced: new Date(),
        sync_status: 'pending',
        sync_direction: 'bidirectional',
        metadata: {},
      });
    });

    it('should update sync status', async () => {
      await repository.updateStatus(TEST_UUIDS.sync1, 'synced');

      const updated = await repository.findByAppleId('ABPerson:12345');
      expect(updated?.sync_status).toBe('synced');
    });

    it('should update status with metadata', async () => {
      await repository.updateStatus(TEST_UUIDS.sync1, 'error', {
        error_count: 1,
        last_error: 'Network timeout',
      });

      const updated = await repository.findByAppleId('ABPerson:12345');
      expect(updated?.sync_status).toBe('error');
      expect(updated?.metadata.error_count).toBe(1);
      expect(updated?.metadata.last_error).toBe('Network timeout');
    });
  });

  describe('delete()', () => {
    beforeEach(async () => {
      await repository.save({
        id: TEST_UUIDS.sync1,
        apple_identifier: 'ABPerson:12345',
        last_synced: new Date(),
        sync_status: 'synced',
        sync_direction: 'bidirectional',
        metadata: {},
      });
    });

    it('should delete sync state by ID', async () => {
      await repository.delete(TEST_UUIDS.sync1);

      const found = await repository.findByAppleId('ABPerson:12345');
      expect(found).toBeNull();
    });

    it('should not throw error for non-existent ID', async () => {
      await expect(repository.delete(randomUUID())).resolves.not.toThrow();
    });
  });

  describe('deleteByContactId()', () => {
    beforeEach(async () => {
      await repository.save({
        id: TEST_UUIDS.sync1,
        contact_id: TEST_UUIDS.contact1,
        apple_identifier: 'ABPerson:12345',
        last_synced: new Date(),
        sync_status: 'synced',
        sync_direction: 'bidirectional',
        metadata: {},
      });
    });

    it('should delete sync state by contact ID', async () => {
      await repository.deleteByContactId(TEST_UUIDS.contact1);

      const found = await repository.findByContactId(TEST_UUIDS.contact1);
      expect(found).toBeNull();
    });
  });

  describe('getStats()', () => {
    beforeEach(async () => {
      const states: SyncState[] = [
        {
          id: TEST_UUIDS.sync1,
          apple_identifier: 'ABPerson:001',
          last_synced: new Date(),
          sync_status: 'synced',
          sync_direction: 'bidirectional',
          metadata: {},
        },
        {
          id: TEST_UUIDS.sync2,
          apple_identifier: 'ABPerson:002',
          last_synced: new Date(),
          sync_status: 'pending',
          sync_direction: 'to_apple',
          metadata: {},
        },
        {
          id: TEST_UUIDS.sync3,
          apple_identifier: 'ABPerson:003',
          last_synced: new Date(),
          sync_status: 'conflict',
          sync_direction: 'bidirectional',
          metadata: {},
        },
        {
          id: TEST_UUIDS.sync4,
          apple_identifier: 'ABPerson:004',
          last_synced: new Date(),
          sync_status: 'error',
          sync_direction: 'from_apple',
          metadata: {},
        },
        {
          id: TEST_UUIDS.sync5,
          apple_identifier: 'ABPerson:005',
          last_synced: new Date(),
          sync_status: 'synced',
          sync_direction: 'bidirectional',
          metadata: {},
        },
      ];

      for (const state of states) {
        await repository.save(state);
      }
    });

    it('should return correct statistics', async () => {
      const stats = await repository.getStats();

      expect(stats.total).toBe(5);
      expect(stats.pending).toBe(1);
      expect(stats.synced).toBe(2);
      expect(stats.conflicts).toBe(1);
      expect(stats.errors).toBe(1);
    });

    it('should return zero stats for empty table', async () => {
      // Clear all
      const all = await repository.findAll();
      for (const state of all) {
        await repository.delete(state.id);
      }

      const stats = await repository.getStats();

      expect(stats.total).toBe(0);
      expect(stats.pending).toBe(0);
      expect(stats.synced).toBe(0);
      expect(stats.conflicts).toBe(0);
      expect(stats.errors).toBe(0);
    });
  });

  describe('Performance', () => {
    it('should handle batch operations efficiently', async () => {
      const startTime = Date.now();

      // Create 100 sync states with dynamically generated UUIDs
      for (let i = 0; i < 100; i++) {
        await repository.save({
          id: randomUUID(),
          apple_identifier: `ABPerson:${i}`,
          last_synced: new Date(),
          sync_status: i % 2 === 0 ? 'synced' : 'pending',
          sync_direction: 'bidirectional',
          metadata: {},
        });
      }

      const duration = Date.now() - startTime;

      // Should complete in under 1 second (generous threshold)
      expect(duration).toBeLessThan(1000);

      // Verify all saved
      const all = await repository.findAll();
      expect(all).toHaveLength(100);
    });
  });
});
