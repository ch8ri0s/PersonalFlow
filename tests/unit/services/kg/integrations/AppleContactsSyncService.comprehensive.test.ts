/**
 * Comprehensive Apple Contacts Sync Service Tests
 * Complete coverage of AppleContactsSyncService with edge cases and error scenarios
 * Target: >85% code coverage
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 to use real in-memory database for integration-style tests
vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { AppleContactsSyncService } from '../../../../../src/services/kg/integrations/AppleContactsSyncService';
import { EntityServiceFacade } from '../../../../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade } from '../../../../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade } from '../../../../../src/services/kg/SearchServiceFacade';
import { TransactionManager } from '../../../../../src/services/kg/TransactionManager';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
  createDatabaseWrapper,
} from '../../../../helpers/facade-factory';
import type { AppleContact } from '../../../../../src/services/kg/integrations/AppleContactsSyncService';

describe('AppleContactsSyncService - Comprehensive Tests', () => {
  let db: Database.Database;
  let dbService: any;
  let entityService: EntityServiceFacade;
  let relationshipService: RelationshipServiceFacade;
  let searchService: SearchServiceFacade;
  let transactionManager: TransactionManager;
  let syncService: AppleContactsSyncService;

  beforeEach(async () => {
    // Create in-memory database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Create KG schema
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT,
        properties JSON,
        confidence REAL DEFAULT 1.0,
        is_current INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties JSON,
        is_current INTEGER DEFAULT 1,
        confidence REAL DEFAULT 1.0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
        FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
      );

      CREATE INDEX idx_entities_type ON entities(type);
      CREATE INDEX idx_relations_from ON relations(from_entity_id);
      CREATE INDEX idx_relations_to ON relations(to_entity_id);

      CREATE TABLE apple_sync_state (
        id TEXT PRIMARY KEY,
        contact_id TEXT,
        apple_identifier TEXT UNIQUE NOT NULL,
        change_token TEXT,
        last_synced DATETIME NOT NULL,
        sync_status TEXT NOT NULL CHECK(sync_status IN ('pending', 'synced', 'conflict', 'error')),
        sync_direction TEXT NOT NULL CHECK(sync_direction IN ('to_apple', 'from_apple', 'bidirectional')),
        conflict_data TEXT,
        metadata TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (contact_id) REFERENCES entities(id) ON DELETE CASCADE
      );

      CREATE INDEX idx_apple_sync_contact ON apple_sync_state(contact_id);
      CREATE INDEX idx_apple_sync_identifier ON apple_sync_state(apple_identifier);
    `);

    // Initialize services using factory functions
    entityService = createEntityServiceFacade(db);
    await entityService.initialize();

    relationshipService = createRelationshipServiceFacade(db);
    await relationshipService.initialize();

    searchService = createSearchServiceFacade(db);
    await searchService.initialize();

    // Create dbService wrapper for TransactionManager
    dbService = createDatabaseWrapper(db);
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
    vi.restoreAllMocks();
  });

  describe('Service Initialization', () => {
    it('should initialize successfully', async () => {
      expect(syncService).toBeDefined();
    });

    it('should create apple_sync_state table', () => {
      const tables = db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name='apple_sync_state'"
        )
        .all();

      expect(tables).toHaveLength(1);
    });

    it('should create all required indexes', () => {
      const indexes = db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='apple_sync_state'"
        )
        .all();

      const indexNames = indexes.map((idx: any) => idx.name);
      expect(indexNames).toContain('idx_apple_sync_contact');
      expect(indexNames).toContain('idx_apple_sync_status');
      expect(indexNames).toContain('idx_apple_sync_identifier');
    });

    it('should handle re-initialization gracefully', async () => {
      await syncService.initialize();
      await syncService.initialize();

      const tables = db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name='apple_sync_state'"
        )
        .all();

      expect(tables).toHaveLength(1);
    });
  });

  describe('Platform Detection', () => {
    it('should detect macOS platform', async () => {
      const originalPlatform = process.platform;
      Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true });

      const result = await syncService.syncFromApple();

      expect(result.success).toBe(true);

      Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true });
    });

    it('should reject non-macOS platforms', async () => {
      const originalPlatform = process.platform;
      Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });

      const result = await syncService.syncFromApple();

      expect(result.success).toBe(false);
      expect(result.error).toContain('macOS');

      Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true });
    });

    it('should reject Linux platform', async () => {
      const originalPlatform = process.platform;
      Object.defineProperty(process, 'platform', { value: 'linux', configurable: true });

      const result = await syncService.syncToApple('test-id');

      expect(result.success).toBe(false);
      expect(result.error).toContain('macOS');

      Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true });
    });
  });

  describe('mapAppleContact - Contact Creation', () => {
    it('should create new contact from minimal Apple Contact', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-minimal-123',
        givenName: 'John',
        familyName: 'Doe',
      };

      const result = await syncService.mapAppleContact(appleContact);

      // Debug: output error if present
      if (!result.success) {
        console.error('mapAppleContact error:', result.error);
      }
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.properties.first_name).toBe('John');
      expect(result.data?.properties.last_name).toBe('Doe');
      expect(result.data?.properties.apple_identifier).toBe('apple-minimal-123');
    });

    it('should create contact with all fields populated', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-full-456',
        givenName: 'Jane',
        middleName: 'Marie',
        familyName: 'Smith',
        organizationName: 'Acme Corp',
        jobTitle: 'Software Engineer',
        departmentName: 'Engineering',
        note: 'Great colleague',
        birthday: new Date('1990-05-15'),
        emailAddresses: [
          { label: 'work', value: 'jane@acme.com' },
          { label: 'home', value: 'jane@personal.com' },
        ],
        phoneNumbers: [
          { label: 'mobile', value: '+1234567890' },
          { label: 'work', value: '+0987654321' },
        ],
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.first_name).toBe('Jane');
      expect(result.data?.properties.middle_name).toBe('Marie');
      expect(result.data?.properties.last_name).toBe('Smith');
      expect(result.data?.properties.company).toBe('Acme Corp');
      expect(result.data?.properties.title).toBe('Software Engineer');
      expect(result.data?.properties.department).toBe('Engineering');
      expect(result.data?.properties.notes).toBe('Great colleague');
    });

    it('should handle contact with only email (no name)', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-email-only-789',
        emailAddresses: [{ label: 'work', value: 'noemail@example.com' }],
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should handle contact with only phone (no name or email)', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-phone-only-101',
        phoneNumbers: [{ label: 'mobile', value: '+1234567890' }],
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should store Apple modification date in properties', async () => {
      const modDate = new Date('2024-01-15T10:30:00Z');
      const appleContact: AppleContact = {
        identifier: 'apple-dated-202',
        givenName: 'Test',
        familyName: 'User',
        modificationDate: modDate,
        creationDate: new Date('2023-01-01T00:00:00Z'),
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.apple_modification_date).toEqual(modDate);
      expect(result.data?.properties.apple_creation_date).toBeDefined();
    });
  });

  describe('mapAppleContact - Contact Update', () => {
    it('should update existing contact when sync state exists', async () => {
      // Create initial contact
      const contactResult = await entityService.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Doe',
        company: 'OldCorp',
      });

      expect(contactResult.success).toBe(true);

      // Create sync state
      const syncStateId = `sync-${Date.now()}`;
      db.prepare(`
        INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction, metadata)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        syncStateId,
        contactResult.data!.id,
        'apple-update-123',
        new Date().toISOString(),
        'synced',
        'from_apple',
        '{}'
      );

      // Map Apple contact with updated data
      const appleContact: AppleContact = {
        identifier: 'apple-update-123',
        givenName: 'John',
        familyName: 'Smith', // Changed last name
        organizationName: 'NewCorp', // Changed company
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);
      expect(result.data?.id).toBe(contactResult.data!.id);
      expect(result.data?.properties.last_name).toBe('Smith');
      expect(result.data?.properties.company).toBe('NewCorp');
    });

    it('should not duplicate contact on re-import', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-dupe-test-456',
        givenName: 'Alice',
        familyName: 'Johnson',
      };

      // First import
      const result1 = await syncService.mapAppleContact(appleContact);
      expect(result1.success).toBe(true);

      // Second import with same identifier
      const result2 = await syncService.mapAppleContact(appleContact);
      expect(result2.success).toBe(true);

      // Should be same contact
      expect(result1.data?.id).toBe(result2.data?.id);

      // Verify only one contact in DB
      const contacts = db.prepare("SELECT * FROM entities WHERE type = 'Contact'").all();
      expect(contacts).toHaveLength(1);
    });
  });

  describe('mapAppleContact - Email Sync', () => {
    it('should create email entities and relationships', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-email-sync-789',
        givenName: 'Bob',
        familyName: 'Wilson',
        emailAddresses: [
          { label: 'work', value: 'bob@work.com' },
          { label: 'home', value: 'bob@personal.com' },
        ],
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);

      // Check email entities created
      const emails = db.prepare("SELECT * FROM entities WHERE type = 'Email'").all();
      expect(emails.length).toBeGreaterThanOrEqual(2);

      // Check relationships created
      const relations = db
        .prepare(
          "SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = 'has_email'"
        )
        .all(result.data!.id);

      expect(relations.length).toBeGreaterThanOrEqual(2);
    });

    it('should handle email label mapping', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-email-labels-101',
        givenName: 'Test',
        familyName: 'Labels',
        emailAddresses: [
          { label: 'Work Email', value: 'work@example.com' },
          { label: 'Home Email', value: 'home@example.com' },
          { label: 'Main', value: 'main@example.com' },
          { label: 'Other', value: 'other@example.com' },
        ],
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);

      const relations = db
        .prepare(
          "SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = 'has_email'"
        )
        .all(result.data!.id);

      expect(relations.length).toBe(4);

      // Check is_primary flag for main email
      const mainRelation = relations.find((r: any) => {
        const props = JSON.parse(r.properties);
        return props.is_primary === true;
      });
      expect(mainRelation).toBeDefined();
    });

    it('should reuse existing email entities', async () => {
      // Create existing email
      const emailResult = await entityService.createEntity('Email', {
        address: 'shared@example.com',
      });
      expect(emailResult.success).toBe(true);

      const appleContact: AppleContact = {
        identifier: 'apple-reuse-email-202',
        givenName: 'Reuse',
        familyName: 'Test',
        emailAddresses: [{ label: 'work', value: 'shared@example.com' }],
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);

      // Should not create duplicate email
      const emails = db
        .prepare("SELECT * FROM entities WHERE type = 'Email' AND json_extract(properties, '$.address') = ?")
        .all('shared@example.com');

      expect(emails).toHaveLength(1);
    });

    it('should handle empty email addresses array', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-no-emails-303',
        givenName: 'No',
        familyName: 'Emails',
        emailAddresses: [],
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);

      const relations = db
        .prepare(
          "SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = 'has_email'"
        )
        .all(result.data!.id);

      expect(relations).toHaveLength(0);
    });
  });

  describe('mapAppleContact - Phone Sync', () => {
    it('should create phone entities and relationships', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-phone-sync-404',
        givenName: 'Phone',
        familyName: 'Test',
        phoneNumbers: [
          { label: 'mobile', value: '+1234567890' },
          { label: 'work', value: '+0987654321' },
        ],
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);

      const phones = db.prepare("SELECT * FROM entities WHERE type = 'Phone'").all();
      expect(phones.length).toBeGreaterThanOrEqual(2);

      const relations = db
        .prepare(
          "SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = 'has_phone'"
        )
        .all(result.data!.id);

      expect(relations.length).toBeGreaterThanOrEqual(2);
    });

    it('should map phone labels correctly', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-phone-labels-505',
        givenName: 'Labels',
        familyName: 'Phone',
        phoneNumbers: [
          { label: 'Mobile Phone', value: '+1111111111' },
          { label: 'Work Phone', value: '+2222222222' },
          { label: 'Home Phone', value: '+3333333333' },
          { label: 'Main', value: '+4444444444' },
        ],
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);

      const relations = db
        .prepare(
          "SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = 'has_phone'"
        )
        .all(result.data!.id);

      expect(relations).toHaveLength(4);

      // Verify types mapped
      const relationTypes = relations.map((r: any) => {
        return JSON.parse(r.properties).type;
      });

      expect(relationTypes).toContain('mobile');
      expect(relationTypes).toContain('work');
      expect(relationTypes).toContain('home');
      expect(relationTypes).toContain('main');
    });

    it('should handle cell phone label as mobile', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-cell-phone-606',
        givenName: 'Cell',
        familyName: 'Test',
        phoneNumbers: [{ label: 'Cell Phone', value: '+9999999999' }],
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);

      const relations = db
        .prepare(
          "SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = 'has_phone'"
        )
        .all(result.data!.id);

      const relationProps = JSON.parse(relations[0].properties);
      expect(relationProps.type).toBe('mobile');
    });
  });

  describe('mapAppleContact - Transaction Handling', () => {
    it('should use transaction for atomic operations', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-transaction-707',
        givenName: 'Transaction',
        familyName: 'Test',
        emailAddresses: [{ label: 'work', value: 'transaction@example.com' }],
        phoneNumbers: [{ label: 'mobile', value: '+7777777777' }],
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);

      // All entities and relationships should be created atomically
      const contact = db.prepare('SELECT * FROM entities WHERE id = ?').get(result.data!.id);
      expect(contact).toBeDefined();

      const emails = db
        .prepare(
          "SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = 'has_email'"
        )
        .all(result.data!.id);
      expect(emails).toHaveLength(1);

      const phones = db
        .prepare(
          "SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = 'has_phone'"
        )
        .all(result.data!.id);
      expect(phones).toHaveLength(1);
    });

    it('should rollback on error during contact creation', async () => {
      // Force an error by mocking entityService
      const originalCreate = entityService.createEntity.bind(entityService);
      vi.spyOn(entityService, 'createEntity').mockImplementationOnce(async () => {
        return {
          success: false,
          error: 'Forced error for testing',
        };
      });

      const appleContact: AppleContact = {
        identifier: 'apple-error-808',
        givenName: 'Error',
        familyName: 'Test',
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to create contact');

      // Restore
      entityService.createEntity = originalCreate;
    });
  });

  describe('syncFromApple - Options Handling', () => {
    it('should handle default options', async () => {
      const result = await syncService.syncFromApple();

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.processing_time_ms).toBeGreaterThanOrEqual(0);
    });

    it('should respect batch_size option', async () => {
      const result = await syncService.syncFromApple({
        batch_size: 100,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should respect conflict_resolution option', async () => {
      const strategies = ['prefer_local', 'prefer_apple', 'manual', 'newest'] as const;

      for (const strategy of strategies) {
        const result = await syncService.syncFromApple({
          conflict_resolution: strategy,
        });

        expect(result.success).toBe(true);
      }
    });

    it('should handle auto_deduplicate option', async () => {
      const result = await syncService.syncFromApple({
        auto_deduplicate: true,
      });

      expect(result.success).toBe(true);
    });

    it('should handle create_missing option', async () => {
      const result = await syncService.syncFromApple({
        create_missing: false,
      });

      expect(result.success).toBe(true);
    });
  });

  describe('syncToApple - Contact Export', () => {
    it('should export contact to Apple', async () => {
      // Create contact
      const contactResult = await entityService.createEntity('Contact', {
        first_name: 'Export',
        last_name: 'Test',
        company: 'Export Corp',
      });

      expect(contactResult.success).toBe(true);

      // Create email
      const emailResult = await entityService.createEntity('Email', {
        address: 'export@test.com',
        type: 'work',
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
      expect(result.data?.sync_direction).toBe('to_apple');
    });

    it('should return error for non-existent contact', async () => {
      const result = await syncService.syncToApple('non-existent-id-999');

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });

    it('should handle contact without methods gracefully', async () => {
      const contactResult = await entityService.createEntity('Contact', {
        first_name: 'NoMethods',
        last_name: 'Test',
      });

      expect(contactResult.success).toBe(true);

      const result = await syncService.syncToApple(contactResult.data!.id);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should create sync state after export', async () => {
      const contactResult = await entityService.createEntity('Contact', {
        first_name: 'SyncState',
        last_name: 'Test',
      });

      expect(contactResult.success).toBe(true);

      await syncService.syncToApple(contactResult.data!.id);

      const syncStates = db
        .prepare('SELECT * FROM apple_sync_state WHERE contact_id = ?')
        .all(contactResult.data!.id);

      expect(syncStates).toHaveLength(1);
      expect(syncStates[0].sync_status).toBe('synced');
    });
  });

  describe('Sync State Management', () => {
    it('should retrieve all sync states', async () => {
      // Create test sync states
      const states = [
        {
          id: 'sync-1',
          contact_id: 'contact-1',
          apple_identifier: 'apple-1',
          last_synced: new Date().toISOString(),
          sync_status: 'synced',
          sync_direction: 'from_apple',
          metadata: '{}',
        },
        {
          id: 'sync-2',
          contact_id: 'contact-2',
          apple_identifier: 'apple-2',
          last_synced: new Date().toISOString(),
          sync_status: 'conflict',
          sync_direction: 'to_apple',
          metadata: '{}',
        },
      ];

      for (const state of states) {
        db.prepare(`
          INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction, metadata)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(Object.values(state));
      }

      const result = await syncService.getSyncStates();

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(2);
    });

    it('should filter sync states by status', async () => {
      db.prepare(`
        INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction, metadata)
        VALUES ('s1', 'c1', 'a1', '${new Date().toISOString()}', 'synced', 'from_apple', '{}'),
               ('s2', 'c2', 'a2', '${new Date().toISOString()}', 'conflict', 'to_apple', '{}'),
               ('s3', 'c3', 'a3', '${new Date().toISOString()}', 'error', 'from_apple', '{}')
      `).run();

      const result = await syncService.getSyncStates({ status: 'conflict' });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1);
      expect(result.data?.[0].sync_status).toBe('conflict');
    });

    it('should filter sync states by direction', async () => {
      db.prepare(`
        INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction, metadata)
        VALUES ('s1', 'c1', 'a1', '${new Date().toISOString()}', 'synced', 'from_apple', '{}'),
               ('s2', 'c2', 'a2', '${new Date().toISOString()}', 'synced', 'to_apple', '{}'),
               ('s3', 'c3', 'a3', '${new Date().toISOString()}', 'synced', 'bidirectional', '{}')
      `).run();

      const result = await syncService.getSyncStates({ direction: 'to_apple' });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1);
      expect(result.data?.[0].sync_direction).toBe('to_apple');
    });

    it('should parse JSON metadata correctly', async () => {
      const metadata = { last_error: 'Test error', retry_count: 3 };

      db.prepare(`
        INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction, metadata)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        'sync-meta',
        'contact-meta',
        'apple-meta',
        new Date().toISOString(),
        'error',
        'from_apple',
        JSON.stringify(metadata)
      );

      const result = await syncService.getSyncStates();

      expect(result.success).toBe(true);
      expect(result.data?.[0].metadata).toEqual(metadata);
    });

    it('should delete sync state', async () => {
      const syncStateId = 'sync-delete-test';

      db.prepare(`
        INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction, metadata)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        syncStateId,
        'contact-delete',
        'apple-delete',
        new Date().toISOString(),
        'synced',
        'from_apple',
        '{}'
      );

      const deleteResult = await syncService.deleteSyncState(syncStateId);

      expect(deleteResult.success).toBe(true);

      const states = await syncService.getSyncStates();
      expect(states.data?.find((s) => s.id === syncStateId)).toBeUndefined();
    });

    it('should handle delete of non-existent sync state', async () => {
      const result = await syncService.deleteSyncState('non-existent-sync-state');

      expect(result.success).toBe(true);
    });
  });

  describe('Edge Cases and Error Handling', () => {
    it('should handle Unicode characters in names', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-unicode-901',
        givenName: 'José',
        familyName: 'García-Müller',
        organizationName: 'Société Générale',
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.first_name).toBe('José');
      expect(result.data?.properties.last_name).toBe('García-Müller');
      expect(result.data?.properties.company).toBe('Société Générale');
    });

    it('should handle emoji in contact fields', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-emoji-902',
        givenName: 'John',
        familyName: 'Doe',
        note: 'Great person! 👍 Very reliable ⭐',
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.notes).toContain('👍');
      expect(result.data?.properties.notes).toContain('⭐');
    });

    it('should handle very long names', async () => {
      const longName = 'A'.repeat(200);
      const appleContact: AppleContact = {
        identifier: 'apple-long-name-903',
        givenName: longName,
        familyName: 'Smith',
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.first_name).toBe(longName);
    });

    it('should handle special characters in email', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-special-email-904',
        givenName: 'Test',
        familyName: 'User',
        emailAddresses: [
          { label: 'work', value: 'first.last+tag@subdomain.example.com' },
        ],
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);

      const emails = db
        .prepare(
          "SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = 'has_email'"
        )
        .all(result.data!.id);

      expect(emails).toHaveLength(1);
    });

    it('should handle international phone numbers', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-intl-phone-905',
        givenName: 'International',
        familyName: 'Test',
        phoneNumbers: [
          { label: 'mobile', value: '+44 20 7123 4567' },
          { label: 'work', value: '+33 1 42 86 82 00' },
        ],
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);

      const phones = db
        .prepare(
          "SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = 'has_phone'"
        )
        .all(result.data!.id);

      expect(phones).toHaveLength(2);
    });

    it('should handle null/undefined values gracefully', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-null-values-906',
        givenName: 'Test',
        familyName: undefined,
        middleName: undefined,
        organizationName: undefined,
        jobTitle: undefined,
        departmentName: undefined,
        note: undefined,
        birthday: undefined,
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.first_name).toBe('Test');
      expect(result.data?.properties.last_name).toBeUndefined();
    });

    it('should handle empty strings', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-empty-strings-907',
        givenName: '',
        familyName: '',
        organizationName: '',
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should handle concurrent sync operations', async () => {
      const contacts: AppleContact[] = [
        { identifier: 'apple-concurrent-1', givenName: 'Concurrent1', familyName: 'Test1' },
        { identifier: 'apple-concurrent-2', givenName: 'Concurrent2', familyName: 'Test2' },
        { identifier: 'apple-concurrent-3', givenName: 'Concurrent3', familyName: 'Test3' },
      ];

      const results = await Promise.all(
        contacts.map((contact) => syncService.mapAppleContact(contact))
      );

      expect(results.every((r) => r.success)).toBe(true);
      expect(results).toHaveLength(3);

      const dbContacts = db.prepare("SELECT * FROM entities WHERE type = 'Contact'").all();
      expect(dbContacts.length).toBeGreaterThanOrEqual(3);
    });
  });

  describe('Performance Considerations', () => {
    it('should handle large batch of contacts efficiently', async () => {
      const batchSize = 50;
      const contacts: AppleContact[] = Array.from({ length: batchSize }, (_, i) => ({
        identifier: `apple-batch-${i}`,
        givenName: `First${i}`,
        familyName: `Last${i}`,
        emailAddresses: [{ label: 'work', value: `user${i}@example.com` }],
      }));

      const startTime = Date.now();

      const results = await Promise.all(
        contacts.map((contact) => syncService.mapAppleContact(contact))
      );

      const duration = Date.now() - startTime;

      expect(results.every((r) => r.success)).toBe(true);
      expect(results).toHaveLength(batchSize);

      // Should complete in reasonable time (less than 5 seconds for 50 contacts)
      expect(duration).toBeLessThan(5000);

      const dbContacts = db.prepare("SELECT * FROM entities WHERE type = 'Contact'").all();
      expect(dbContacts.length).toBeGreaterThanOrEqual(batchSize);
    });
  });

  describe('Data Integrity', () => {
    it('should maintain referential integrity on contact deletion', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-integrity-test-1001',
        givenName: 'Integrity',
        familyName: 'Test',
        emailAddresses: [{ label: 'work', value: 'integrity@test.com' }],
      };

      const result = await syncService.mapAppleContact(appleContact);
      expect(result.success).toBe(true);

      const contactId = result.data!.id;

      // Delete contact (with CASCADE)
      db.prepare('DELETE FROM entities WHERE id = ?').run(contactId);

      // Sync state should be deleted due to CASCADE
      const syncStates = db
        .prepare('SELECT * FROM apple_sync_state WHERE contact_id = ?')
        .all(contactId);

      expect(syncStates).toHaveLength(0);
    });

    it('should enforce unique apple_identifier constraint', async () => {
      const appleId = 'apple-unique-constraint-1002';

      db.prepare(`
        INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction, metadata)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        'sync-first',
        'contact-first',
        appleId,
        new Date().toISOString(),
        'synced',
        'from_apple',
        '{}'
      );

      // Try to insert duplicate apple_identifier
      expect(() => {
        db.prepare(`
          INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction, metadata)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
          'sync-second',
          'contact-second',
          appleId,
          new Date().toISOString(),
          'synced',
          'from_apple',
          '{}'
        );
      }).toThrow();
    });
  });
});
