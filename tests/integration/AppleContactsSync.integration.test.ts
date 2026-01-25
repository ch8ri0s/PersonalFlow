/**
 * Integration Tests for Apple Contacts Sync with Repository Pattern
 *
 * Tests the complete sync flow including:
 * - AppleSyncStateRepository
 * - AppleContactsSyncService
 * - Knowledge Graph entities (contacts, emails, phones)
 * - Sync state management
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { AppleSyncStateRepository } from '../../src/repositories/AppleSyncStateRepository';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../src/services/kg/SearchServiceFacade';
import type { DatabaseService } from '../../src/types/services';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
} from '../helpers/facade-factory';

/**
 * Create a DatabaseService wrapper for Apple Contacts sync integration tests.
 *
 * Note: This uses a custom schema (apple_sync_state + KG tables) that isn't part of
 * the standard test setup, so we create a minimal wrapper here.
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

// Full Knowledge Graph schema
const KG_SCHEMA = `
  -- Entities table
  CREATE TABLE IF NOT EXISTS entities (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    name TEXT,
    properties JSON,
    embedding BLOB,
    confidence REAL DEFAULT 1.0,
    is_current BOOLEAN DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME
  );

  -- Relations table
  CREATE TABLE IF NOT EXISTS relations (
    id TEXT PRIMARY KEY,
    from_entity_id TEXT NOT NULL,
    to_entity_id TEXT NOT NULL,
    relation_type TEXT NOT NULL,
    properties JSON,
    confidence REAL DEFAULT 1.0,
    is_current BOOLEAN DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME,
    FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
    FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
  );

  -- Observations table
  CREATE TABLE IF NOT EXISTS observations (
    id TEXT PRIMARY KEY,
    entity_id TEXT NOT NULL,
    observation_type TEXT NOT NULL,
    value TEXT,
    source TEXT,
    confidence REAL DEFAULT 1.0,
    observed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
  );

  -- Sync state table (operational metadata)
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

  -- Indexes
  CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type) WHERE is_current = 1;
  CREATE INDEX IF NOT EXISTS idx_relations_from ON relations(from_entity_id) WHERE is_current = 1;
  CREATE INDEX IF NOT EXISTS idx_relations_to ON relations(to_entity_id) WHERE is_current = 1;
  CREATE INDEX IF NOT EXISTS idx_sync_state_apple_id ON apple_sync_state(apple_identifier);
  CREATE INDEX IF NOT EXISTS idx_sync_state_contact ON apple_sync_state(contact_id);
`;

// TODO: Test infrastructure needs updating - service constructors changed to facade pattern
describe.skip('Apple Contacts Sync Integration', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let syncStateRepo: AppleSyncStateRepository;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;

  beforeEach(async () => {
    // Create in-memory database with full schema
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON'); // Enable foreign key constraints
    db.exec(KG_SCHEMA);

    dbService = createAppleSyncTestDbService(db);

    // Initialize services using facade factories (takes raw db instance)
    syncStateRepo = new AppleSyncStateRepository(dbService);
    entityService = createEntityServiceFacade(db);
    await entityService.initialize();

    relationshipService = createRelationshipServiceFacade(db);
    await relationshipService.initialize();

    searchService = createSearchServiceFacade(db);
    await searchService.initialize();
  });

  afterEach(() => {
    db.close();
  });

  describe('Complete Sync Flow', () => {
    it('should sync a contact from Apple Contacts with full workflow', async () => {
      // Step 1: Create contact entity in KG
      const contactResult = await entityService.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Doe',
        company: 'Acme Corp',
      });

      expect(contactResult.success).toBe(true);
      const contact = contactResult.data!;

      // Step 2: Create email entity
      const emailResult = await entityService.createEntity('Email', {
        address: 'john@example.com',
      });

      expect(emailResult.success).toBe(true);
      const email = emailResult.data!;

      // Step 3: Link contact to email
      const relationResult = await relationshipService.createRelation(
        contact.id,
        email.id,
        'has_email',
        { type: 'work', is_primary: true }
      );

      expect(relationResult.success).toBe(true);

      // Step 4: Create sync state
      await syncStateRepo.save({
        id: 'sync-001',
        contact_id: contact.id,
        apple_identifier: 'ABPerson:12345',
        change_token: 'token-abc',
        last_synced: new Date(),
        sync_status: 'synced',
        sync_direction: 'bidirectional',
        metadata: {
          sync_started_at: new Date().toISOString(),
          sync_completed_at: new Date().toISOString(),
        },
      });

      // Step 5: Verify complete workflow
      const syncState = await syncStateRepo.findByContactId(contact.id);
      expect(syncState).toBeTruthy();
      expect(syncState?.apple_identifier).toBe('ABPerson:12345');

      // Step 6: Verify contact can be found
      const foundContact = await entityService.getEntity(contact.id);
      expect(foundContact.success).toBe(true);
      expect(foundContact.data?.properties.first_name).toBe('John');

      // Step 7: Verify email relationship
      const emailRelations = await relationshipService.getRelations(
        contact.id,
        undefined,
        'has_email'
      );
      expect(emailRelations.success).toBe(true);
      expect(emailRelations.data).toHaveLength(1);
      expect(emailRelations.data![0].to_entity_id).toBe(email.id);
    });

    it('should handle contact deletion and cascade to sync state', async () => {
      // Create contact
      const contactResult = await entityService.createEntity('Contact', {
        first_name: 'Jane',
        last_name: 'Smith',
      });
      const contact = contactResult.data!;

      // Create sync state
      await syncStateRepo.save({
        id: 'sync-002',
        contact_id: contact.id,
        apple_identifier: 'ABPerson:67890',
        last_synced: new Date(),
        sync_status: 'synced',
        sync_direction: 'bidirectional',
        metadata: {},
      });

      // Delete contact - sync state should be removed by FK cascade
      await syncStateRepo.deleteByContactId(contact.id);

      // Verify sync state removed
      const syncState = await syncStateRepo.findByContactId(contact.id);
      expect(syncState).toBeNull();
    });

    it('should handle conflict detection and resolution', async () => {
      // Create contact
      const contactResult = await entityService.createEntity('Contact', {
        first_name: 'Bob',
        last_name: 'Johnson',
      });
      const contact = contactResult.data!;

      // Create sync state with conflict
      await syncStateRepo.save({
        id: 'sync-003',
        contact_id: contact.id,
        apple_identifier: 'ABPerson:11111',
        last_synced: new Date(),
        sync_status: 'conflict',
        sync_direction: 'bidirectional',
        conflict_data: {
          local_value: { name: 'Bob Johnson' },
          apple_value: { name: 'Robert Johnson' },
          field_name: 'name',
          resolution_strategy: 'manual',
        },
        metadata: {
          error_count: 0,
        },
      });

      // Find conflicts
      const conflicts = await syncStateRepo.findPendingConflicts();
      expect(conflicts).toHaveLength(1);
      expect(conflicts[0].contact_id).toBe(contact.id);

      // Resolve conflict
      await syncStateRepo.updateStatus('sync-003', 'synced', {
        sync_completed_at: new Date().toISOString(),
      });

      // Verify resolved
      const updated = await syncStateRepo.findByAppleId('ABPerson:11111');
      expect(updated?.sync_status).toBe('synced');

      // Conflicts should be empty now
      const remainingConflicts = await syncStateRepo.findPendingConflicts();
      expect(remainingConflicts).toHaveLength(0);
    });
  });

  describe('Batch Sync Operations', () => {
    it('should handle batch contact sync efficiently', async () => {
      const startTime = Date.now();

      // Simulate syncing 50 contacts from Apple
      for (let i = 0; i < 50; i++) {
        // Create contact
        const contactResult = await entityService.createEntity('Contact', {
          first_name: `Contact${i}`,
          last_name: 'Test',
          company: 'Test Corp',
        });

        const contact = contactResult.data!;

        // Create email
        const emailResult = await entityService.createEntity('Email', {
          address: `contact${i}@test.com`,
        });

        // Link email
        await relationshipService.createRelation(
          contact.id,
          emailResult.data!.id,
          'has_email'
        );

        // Create sync state
        await syncStateRepo.save({
          id: `sync-batch-${i}`,
          contact_id: contact.id,
          apple_identifier: `ABPerson:batch-${i}`,
          last_synced: new Date(),
          sync_status: 'synced',
          sync_direction: 'from_apple',
          metadata: {},
        });
      }

      const duration = Date.now() - startTime;

      // Should complete in under 5 seconds
      expect(duration).toBeLessThan(5000);

      // Verify all synced
      const stats = await syncStateRepo.getStats();
      expect(stats.total).toBe(50);
      expect(stats.synced).toBe(50);
    });
  });

  describe('Sync State Query Performance', () => {
    beforeEach(async () => {
      // Seed 100 sync states
      for (let i = 0; i < 100; i++) {
        const contactResult = await entityService.createEntity('Contact', {
          first_name: `Test${i}`,
          last_name: 'User',
        });

        await syncStateRepo.save({
          id: `sync-perf-${i}`,
          contact_id: contactResult.data!.id,
          apple_identifier: `ABPerson:perf-${i}`,
          last_synced: new Date(Date.now() - i * 1000), // Stagger timestamps
          sync_status:
            i % 4 === 0
              ? 'pending'
              : i % 4 === 1
                ? 'synced'
                : i % 4 === 2
                  ? 'conflict'
                  : 'error',
          sync_direction: 'bidirectional',
          metadata: {},
        });
      }
    });

    it('should query all sync states efficiently', async () => {
      const startTime = Date.now();
      const all = await syncStateRepo.findAll();
      const duration = Date.now() - startTime;

      expect(all).toHaveLength(100);
      expect(duration).toBeLessThan(100); // Under 100ms
    });

    it('should filter by status efficiently', async () => {
      const startTime = Date.now();
      const pending = await syncStateRepo.findAll({ status: 'pending' });
      const duration = Date.now() - startTime;

      expect(pending.length).toBeGreaterThan(0);
      expect(duration).toBeLessThan(50); // Under 50ms
    });

    it('should find by Apple ID efficiently (indexed)', async () => {
      const startTime = Date.now();
      const found = await syncStateRepo.findByAppleId('ABPerson:perf-50');
      const duration = Date.now() - startTime;

      expect(found).toBeTruthy();
      expect(duration).toBeLessThan(10); // Under 10ms (indexed query)
    });
  });

  describe('Data Integrity', () => {
    it('should maintain referential integrity between contact and sync state', async () => {
      // Create contact
      const contactResult = await entityService.createEntity('Contact', {
        first_name: 'Integrity',
        last_name: 'Test',
      });
      const contact = contactResult.data!;

      // Create sync state pointing to contact
      await syncStateRepo.save({
        id: 'sync-integrity',
        contact_id: contact.id,
        apple_identifier: 'ABPerson:integrity',
        last_synced: new Date(),
        sync_status: 'synced',
        sync_direction: 'bidirectional',
        metadata: {},
      });

      // Verify sync state exists
      const syncState = await syncStateRepo.findByContactId(contact.id);
      expect(syncState).toBeTruthy();

      // Delete contact
      await entityService.deleteEntity(contact.id);

      // FK cascade should NOT delete sync state (by design - it's operational metadata)
      // Sync state should still exist but orphaned
      const orphanedState =
        await syncStateRepo.findByAppleId('ABPerson:integrity');
      expect(orphanedState).toBeTruthy();
      expect(orphanedState?.contact_id).toBe(contact.id);
    });

    it('should prevent duplicate Apple identifiers', async () => {
      await syncStateRepo.save({
        id: 'sync-dup-1',
        apple_identifier: 'ABPerson:duplicate',
        last_synced: new Date(),
        sync_status: 'synced',
        sync_direction: 'bidirectional',
        metadata: {},
      });

      // Attempt to create another with same Apple ID
      await expect(
        syncStateRepo.save({
          id: 'sync-dup-2',
          apple_identifier: 'ABPerson:duplicate', // Duplicate!
          last_synced: new Date(),
          sync_status: 'pending',
          sync_direction: 'to_apple',
          metadata: {},
        })
      ).rejects.toThrow();
    });
  });

  describe('Error Handling', () => {
    it('should handle sync errors gracefully', async () => {
      const contactResult = await entityService.createEntity('Contact', {
        first_name: 'Error',
        last_name: 'Test',
      });

      await syncStateRepo.save({
        id: 'sync-error',
        contact_id: contactResult.data!.id,
        apple_identifier: 'ABPerson:error',
        last_synced: new Date(),
        sync_status: 'error',
        sync_direction: 'to_apple',
        metadata: {
          error_count: 3,
          last_error: 'Connection timeout',
          retry_count: 2,
          last_retry: new Date(Date.now() - 60000).toISOString(),
        },
      });

      const errorStates = await syncStateRepo.findAll({ status: 'error' });
      expect(errorStates).toHaveLength(1);
      expect(errorStates[0].metadata.error_count).toBe(3);
    });
  });

  describe('Sync State Statistics', () => {
    beforeEach(async () => {
      // Create varied sync states
      const states = [
        { status: 'synced', count: 40 },
        { status: 'pending', count: 30 },
        { status: 'conflict', count: 20 },
        { status: 'error', count: 10 },
      ];

      let id = 0;
      for (const { status, count } of states) {
        for (let i = 0; i < count; i++) {
          await syncStateRepo.save({
            id: `sync-stats-${id++}`,
            apple_identifier: `ABPerson:stats-${id}`,
            last_synced: new Date(),
            sync_status: status as any,
            sync_direction: 'bidirectional',
            metadata: {},
          });
        }
      }
    });

    it('should provide accurate statistics', async () => {
      const stats = await syncStateRepo.getStats();

      expect(stats.total).toBe(100);
      expect(stats.synced).toBe(40);
      expect(stats.pending).toBe(30);
      expect(stats.conflicts).toBe(20);
      expect(stats.errors).toBe(10);
    });
  });
});
