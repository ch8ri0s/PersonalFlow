/**
 * Enhanced Apple Contacts Sync Service Tests
 * Comprehensive testing for AppleContactsSyncService with agents
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import { AppleContactsSyncService } from '../../../src/services/kg/integrations/AppleContactsSyncService';
import { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../../src/services/kg/SearchServiceFacade';
import { TransactionManager } from '../../../src/services/kg/TransactionManager';
import type { MainDatabaseService } from '../../../src/main/db/MainDatabaseService';

describe('AppleContactsSyncService', () => {
  let db: Database.Database;
  let dbService: MainDatabaseService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let transactionManager: TransactionManager;
  let syncService: AppleContactsSyncService;

  beforeEach(async () => {
    // Create in-memory database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Create mock database service
    dbService = {
      db,
      isConnected: () => true,
      initialize: vi.fn(),
      dbGet: (sql: string, params?: any[]) => {
        const stmt = db.prepare(sql);
        return stmt.get(...(params || []));
      },
      dbAll: (sql: string, params?: any[]) => {
        const stmt = db.prepare(sql);
        return stmt.all(...(params || []));
      },
      dbRun: (sql: string, params?: any[]) => {
        const stmt = db.prepare(sql);
        return stmt.run(...(params || []));
      },
    } as any;

    // Create KG schema
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT,
        properties JSON,
        confidence REAL DEFAULT 1.0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties JSON,
        FOREIGN KEY (from_entity_id) REFERENCES entities(id),
        FOREIGN KEY (to_entity_id) REFERENCES entities(id)
      );
    `);

    // Initialize services
    entityService = new EntityService(dbService);
    await entityService.initialize();

    relationshipService = new RelationshipService(dbService, entityService);
    await relationshipService.initialize();

    searchService = new SearchService(dbService, entityService);
    await searchService.initialize();

    transactionManager = new TransactionManager(dbService);

    syncService = new AppleContactsSyncService(
      dbService,
      entityService,
      relationshipService,
      searchService,
      transactionManager
    );

    await syncService.initialize();
  });

  afterEach(() => {
    db.close();
  });

  describe('initialization', () => {
    it('should create apple_sync_state table on initialization', () => {
      const tables = db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name='apple_sync_state'"
        )
        .all();

      expect(tables).toHaveLength(1);
    });

    it('should create required indexes', () => {
      const indexes = db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='apple_sync_state'"
        )
        .all();

      expect(indexes.length).toBeGreaterThan(0);
    });
  });

  describe('mapAppleContact', () => {
    it('should create new contact from Apple Contact', async () => {
      const appleContact = {
        identifier: 'apple-123',
        givenName: 'John',
        familyName: 'Doe',
        emailAddresses: [{ label: 'work', value: 'john@example.com' }],
        phoneNumbers: [{ label: 'mobile', value: '+1234567890' }],
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.properties.first_name).toBe('John');
      expect(result.data?.properties.last_name).toBe('Doe');
    });

    it('should update existing contact if sync state exists', async () => {
      // Create initial contact
      const contactResult = await entityService.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Doe',
      });

      expect(contactResult.success).toBe(true);

      // Create sync state
      const syncStateId = `sync-${Date.now()}`;
      db.prepare(`
        INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction, metadata)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        syncStateId,
        contactResult.data?.id,
        'apple-123',
        new Date().toISOString(),
        'synced',
        'from_apple',
        '{}'
      );

      // Map Apple contact with same identifier
      const appleContact = {
        identifier: 'apple-123',
        givenName: 'John',
        familyName: 'Smith', // Changed
        emailAddresses: [{ label: 'work', value: 'john@example.com' }],
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.last_name).toBe('Smith');
      expect(result.data?.id).toBe(contactResult.data?.id); // Same ID
    });

    it('should sync email addresses as entities and relationships', async () => {
      const appleContact = {
        identifier: 'apple-124',
        givenName: 'Jane',
        familyName: 'Doe',
        emailAddresses: [
          { label: 'work', value: 'jane@work.com' },
          { label: 'home', value: 'jane@home.com' },
        ],
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);

      // Check that email entities were created
      const emails = db
        .prepare("SELECT * FROM entities WHERE type = 'Email'")
        .all();

      expect(emails.length).toBeGreaterThanOrEqual(2);

      // Check that relationships were created
      const relations = db
        .prepare(
          "SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = 'has_email'"
        )
        .all(result.data?.id);

      expect(relations.length).toBeGreaterThanOrEqual(2);
    });

    it('should sync phone numbers as entities and relationships', async () => {
      const appleContact = {
        identifier: 'apple-125',
        givenName: 'Bob',
        familyName: 'Smith',
        phoneNumbers: [
          { label: 'mobile', value: '+1234567890' },
          { label: 'work', value: '+0987654321' },
        ],
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);

      // Check that phone entities were created
      const phones = db
        .prepare("SELECT * FROM entities WHERE type = 'Phone'")
        .all();

      expect(phones.length).toBeGreaterThanOrEqual(2);

      // Check that relationships were created
      const relations = db
        .prepare(
          "SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = 'has_phone'"
        )
        .all(result.data?.id);

      expect(relations.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('syncFromApple', () => {
    it('should return error on non-macOS platform', async () => {
      // Mock platform check
      const originalPlatform = process.platform;
      Object.defineProperty(process, 'platform', { value: 'win32' });

      const result = await syncService.syncFromApple();

      expect(result.success).toBe(false);
      expect(result.error).toContain('macOS');

      Object.defineProperty(process, 'platform', { value: originalPlatform });
    });

    it('should handle sync options correctly', async () => {
      const result = await syncService.syncFromApple({
        batch_size: 100,
        conflict_resolution: 'prefer_local',
        auto_deduplicate: false,
      });

      // Should succeed (placeholder implementation)
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.processing_time_ms).toBeGreaterThanOrEqual(0);
    });
  });

  describe('syncToApple', () => {
    it('should sync contact to Apple', async () => {
      // Create contact
      const contactResult = await entityService.createEntity('Contact', {
        first_name: 'Test',
        last_name: 'User',
      });

      expect(contactResult.success).toBe(true);

      // Create email
      const emailResult = await entityService.createEntity('Email', {
        address: 'test@example.com',
      });

      expect(emailResult.success).toBe(true);

      // Link email to contact
      await relationshipService.createRelation(
        contactResult.data!.id,
        emailResult.data!.id,
        'has_email',
        { is_primary: true }
      );

      const result = await syncService.syncToApple(contactResult.data!.id);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.sync_status).toBe('synced');
    });

    it('should return error for non-existent contact', async () => {
      const result = await syncService.syncToApple('non-existent-id');

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });
  });

  describe('getSyncStates', () => {
    it('should return all sync states', async () => {
      // Create test sync states
      const syncState1 = {
        id: 'sync-1',
        contact_id: 'contact-1',
        apple_identifier: 'apple-1',
        last_synced: new Date().toISOString(),
        sync_status: 'synced',
        sync_direction: 'from_apple',
        metadata: '{}',
      };

      const syncState2 = {
        id: 'sync-2',
        contact_id: 'contact-2',
        apple_identifier: 'apple-2',
        last_synced: new Date().toISOString(),
        sync_status: 'conflict',
        sync_direction: 'to_apple',
        metadata: '{}',
      };

      db.prepare(`
        INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction, metadata)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(Object.values(syncState1));

      db.prepare(`
        INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction, metadata)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(Object.values(syncState2));

      const result = await syncService.getSyncStates();

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(2);
    });

    it('should filter sync states by status', async () => {
      // Create states with different statuses
      db.prepare(`
        INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction, metadata)
        VALUES ('sync-1', 'contact-1', 'apple-1', '${new Date().toISOString()}', 'synced', 'from_apple', '{}')
      `).run();

      db.prepare(`
        INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction, metadata)
        VALUES ('sync-2', 'contact-2', 'apple-2', '${new Date().toISOString()}', 'conflict', 'to_apple', '{}')
      `).run();

      const result = await syncService.getSyncStates({ status: 'conflict' });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1);
      expect(result.data?.[0].sync_status).toBe('conflict');
    });
  });

  describe('deleteSyncState', () => {
    it('should delete sync state', async () => {
      const syncStateId = 'sync-to-delete';

      db.prepare(`
        INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction, metadata)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        syncStateId,
        'contact-1',
        'apple-1',
        new Date().toISOString(),
        'synced',
        'from_apple',
        '{}'
      );

      const result = await syncService.deleteSyncState(syncStateId);

      expect(result.success).toBe(true);

      // Verify deletion
      const states = await syncService.getSyncStates();
      expect(states.data?.find((s) => s.id === syncStateId)).toBeUndefined();
    });
  });
});
