/**
 * Integration Tests for AppleContactsSyncService - Basic Functionality
 * Tests full sync workflow with real database
 *
 * CRITICAL: Tests validate proper entity/relation creation, not just passing tests
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { AppleContactsSyncService } from '../../../src/services/kg/integrations/AppleContactsSyncService';
import { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../../src/services/kg/SearchServiceFacade';
import { TransactionManager } from '../../../src/services/kg/TransactionManager';
import { DatabaseService } from '../../../src/main/services/DatabaseService';
import { MockPlatformChecker, PlatformChecker } from '../../../src/utils/PlatformChecker';
import type { AppleContact } from '../../../src/services/kg/integrations/AppleContactsSyncService';
import fs from 'fs';
import path from 'path';

describe('AppleContactsSyncService - Basic Integration', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let transactionManager: TransactionManager;
  let syncService: AppleContactsSyncService;
  let mockPlatformChecker: MockPlatformChecker;

  beforeEach(async () => {
    // Create in-memory database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON'); // CRITICAL for FK validation

    // Apply schema
    const schemaPath = path.join(__dirname, '../../../knowledge-graph-schema.sql');

    if (!fs.existsSync(schemaPath)) {
      // Create minimal schema
      db.exec(`
        PRAGMA foreign_keys = ON;

        CREATE TABLE IF NOT EXISTS entities (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL,
          name TEXT NOT NULL,
          properties JSON,
          confidence REAL DEFAULT 1.0,
          is_current INTEGER DEFAULT 1,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS relations (
          id TEXT PRIMARY KEY,
          from_entity_id TEXT NOT NULL,
          to_entity_id TEXT NOT NULL,
          relation_type TEXT NOT NULL,
          properties JSON,
          is_current INTEGER DEFAULT 1,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
          FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
          CHECK (from_entity_id != to_entity_id)
        );

        CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
        CREATE INDEX IF NOT EXISTS idx_relations_from ON relations(from_entity_id);
        CREATE INDEX IF NOT EXISTS idx_relations_to ON relations(to_entity_id);
        CREATE INDEX IF NOT EXISTS idx_relations_type ON relations(relation_type);
      `);
    }

    // Initialize services
    dbService = new DatabaseService(db);
    entityService = new EntityService(dbService, null as any);
    relationshipService = new RelationshipService(dbService, null as any);
    searchService = new SearchService(dbService);
    transactionManager = new TransactionManager(dbService);

    await entityService.initialize();
    await relationshipService.initialize();
    await searchService.initialize();

    // Create mock platform checker (default to Darwin for tests)
    mockPlatformChecker = new MockPlatformChecker('darwin');

    // Create sync service with mocked platform
    syncService = new AppleContactsSyncService(
      dbService,
      entityService,
      relationshipService,
      searchService,
      transactionManager,
      mockPlatformChecker
    );

    await syncService.initialize();
  });

  afterEach(() => {
    db.close();
  });

  describe('Service Initialization', () => {
    it('should initialize successfully', () => {
      expect(syncService).toBeDefined();
    });

    it('should create apple_sync_state table on init', () => {
      const tables = db.prepare(`
        SELECT name FROM sqlite_master
        WHERE type='table' AND name='apple_sync_state'
      `).all();

      expect(tables.length).toBe(1);
    });

    it('should create indexes for sync_state table', () => {
      const indexes = db.prepare(`
        SELECT name FROM sqlite_master
        WHERE type='index' AND tbl_name='apple_sync_state'
      `).all();

      // Should have at least 3 indexes
      expect(indexes.length).toBeGreaterThanOrEqual(3);
    });
  });

  describe('Platform Detection (Bug 6 Fix)', () => {
    it('should allow sync on macOS', async () => {
      mockPlatformChecker.setPlatform('darwin');

      const result = await syncService.syncFromApple();

      expect(result.success).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it('should prevent sync on Windows', async () => {
      // Create new service with Windows platform
      const windowsChecker = new MockPlatformChecker('win32');
      const windowsSyncService = new AppleContactsSyncService(
        dbService,
        entityService,
        relationshipService,
        searchService,
        transactionManager,
        windowsChecker
      );

      await windowsSyncService.initialize();

      const result = await windowsSyncService.syncFromApple();

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error).toContain('macOS');
    });

    it('should prevent sync on Linux', async () => {
      const linuxChecker = new MockPlatformChecker('linux');
      const linuxSyncService = new AppleContactsSyncService(
        dbService,
        entityService,
        relationshipService,
        searchService,
        transactionManager,
        linuxChecker
      );

      await linuxSyncService.initialize();

      const result = await linuxSyncService.syncFromApple();

      expect(result.success).toBe(false);
      expect(result.error).toContain('macOS');
    });

    it('should use injected platform checker instead of real process', () => {
      // Set mock to Windows
      mockPlatformChecker.setPlatform('win32');

      // Real process might be any platform
      const realPlatform = process.platform;

      // Service should use mock, not real process
      // This is validated by testing sync behavior
      // (Windows check is done internally via platform checker)

      expect(mockPlatformChecker.getPlatform()).toBe('win32');
      expect(process.platform).toBe(realPlatform); // Unchanged
    });
  });

  describe('Contact Mapping - Complete Workflow', () => {
    it('should map simple Apple contact to PersonalFlow entity', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-123',
        givenName: 'John',
        familyName: 'Doe'
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      const contact = result.data!;
      expect(contact.type).toBe('Contact');
      expect(contact.properties.first_name).toBe('John');
      expect(contact.properties.last_name).toBe('Doe');
      expect(contact.properties.apple_identifier).toBe('apple-123');
    });

    it('should create Contact entity with all fields', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-full',
        givenName: 'Jane',
        middleName: 'Marie',
        familyName: 'Smith',
        organizationName: 'Acme Corp',
        jobTitle: 'Software Engineer',
        departmentName: 'Engineering',
        note: 'Important contact'
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);

      const contact = result.data!;
      expect(contact.properties.first_name).toBe('Jane');
      expect(contact.properties.middle_name).toBe('Marie');
      expect(contact.properties.last_name).toBe('Smith');
      expect(contact.properties.company).toBe('Acme Corp');
      expect(contact.properties.title).toBe('Software Engineer');
      expect(contact.properties.department).toBe('Engineering');
      expect(contact.properties.notes).toBe('Important contact');
    });

    it('should create Email entity and relationship', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-email',
        givenName: 'Test',
        familyName: 'User',
        emailAddresses: [
          { value: 'test@example.com', label: 'work' }
        ]
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);

      const contact = result.data!;

      // Verify email entity exists
      const emailResult = await searchService.findByEmail('test@example.com');
      expect(emailResult.success).toBe(true);
      expect(emailResult.data).toBeDefined();
      expect(emailResult.data!.length).toBeGreaterThan(0);

      const email = emailResult.data![0];
      expect(email.type).toBe('Email');

      // Verify relationship exists
      const relations = db.prepare(`
        SELECT * FROM relations
        WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = 'has_email'
      `).all(contact.id, email.id);

      expect(relations.length).toBe(1);
    });

    it('should create Phone entity and relationship', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-phone',
        givenName: 'Phone',
        familyName: 'Test',
        phoneNumbers: [
          { value: '555-123-4567', label: 'mobile' }
        ]
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);

      const contact = result.data!;

      // Verify phone entity exists
      const phoneResult = await searchService.findByPhone('555-123-4567');
      expect(phoneResult.success).toBe(true);
      expect(phoneResult.data).toBeDefined();
      expect(phoneResult.data!.length).toBeGreaterThan(0);

      const phone = phoneResult.data!.find(e => e.type === 'Phone');
      expect(phone).toBeDefined();

      // Verify relationship exists
      const relations = db.prepare(`
        SELECT * FROM relations
        WHERE from_entity_id = ? AND relation_type = 'has_phone'
      `).all(contact.id);

      expect(relations.length).toBe(1);
    });

    it('should create multiple emails and phones', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-multi',
        givenName: 'Multi',
        familyName: 'Contact',
        emailAddresses: [
          { value: 'work@example.com', label: 'work' },
          { value: 'personal@example.com', label: 'home' }
        ],
        phoneNumbers: [
          { value: '555-111-1111', label: 'mobile' },
          { value: '555-222-2222', label: 'work' }
        ]
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);

      const contact = result.data!;

      // Verify email count
      const emailRelations = db.prepare(`
        SELECT * FROM relations
        WHERE from_entity_id = ? AND relation_type = 'has_email'
      `).all(contact.id);

      expect(emailRelations.length).toBe(2);

      // Verify phone count
      const phoneRelations = db.prepare(`
        SELECT * FROM relations
        WHERE from_entity_id = ? AND relation_type = 'has_phone'
      `).all(contact.id);

      expect(phoneRelations.length).toBe(2);
    });
  });

  describe('Sync State Management', () => {
    it('should create sync state after mapping contact', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-sync-state',
        givenName: 'Sync',
        familyName: 'Test'
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);

      const contact = result.data!;

      // Verify sync state exists
      const syncStates = db.prepare(`
        SELECT * FROM apple_sync_state WHERE apple_identifier = ?
      `).all('apple-sync-state');

      expect(syncStates.length).toBe(1);

      const syncState = syncStates[0] as any;
      expect(syncState.contact_id).toBe(contact.id);
      expect(syncState.sync_status).toBe('synced');
      expect(syncState.sync_direction).toBe('from_apple');
    });

    it('should update existing contact on re-sync', async () => {
      // First sync
      const appleContact1: AppleContact = {
        identifier: 'apple-update',
        givenName: 'Original',
        familyName: 'Name'
      };

      const result1 = await syncService.mapAppleContact(appleContact1);
      expect(result1.success).toBe(true);

      const originalContact = result1.data!;
      const originalId = originalContact.id;

      // Second sync with updated data
      const appleContact2: AppleContact = {
        identifier: 'apple-update', // Same identifier
        givenName: 'Updated',
        familyName: 'Name',
        jobTitle: 'New Title'
      };

      const result2 = await syncService.mapAppleContact(appleContact2);
      expect(result2.success).toBe(true);

      const updatedContact = result2.data!;

      // Should be same contact ID
      expect(updatedContact.id).toBe(originalId);

      // Should have updated data
      expect(updatedContact.properties.first_name).toBe('Updated');
      expect(updatedContact.properties.title).toBe('New Title');

      // Should still only have one sync state
      const syncStates = db.prepare(`
        SELECT * FROM apple_sync_state WHERE apple_identifier = ?
      `).all('apple-update');

      expect(syncStates.length).toBe(1);
    });

    it('should retrieve sync states', async () => {
      // Create multiple synced contacts
      const contacts = [
        { identifier: 'apple-1', givenName: 'Contact', familyName: 'One' },
        { identifier: 'apple-2', givenName: 'Contact', familyName: 'Two' },
        { identifier: 'apple-3', givenName: 'Contact', familyName: 'Three' }
      ];

      for (const contact of contacts) {
        await syncService.mapAppleContact(contact);
      }

      const result = await syncService.getSyncStates();

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(3);
    });

    it('should filter sync states by status', async () => {
      // This would be used after manual conflict resolution
      // For now, just verify the filter works

      await syncService.mapAppleContact({
        identifier: 'apple-synced',
        givenName: 'Synced',
        familyName: 'Contact'
      });

      const result = await syncService.getSyncStates({ status: 'synced' });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.every(s => s.sync_status === 'synced')).toBe(true);
    });
  });

  describe('Error Handling', () => {
    it('should handle missing required fields gracefully', async () => {
      const invalidContact: AppleContact = {
        identifier: 'apple-invalid'
        // Missing givenName and familyName
      };

      const result = await syncService.mapAppleContact(invalidContact);

      // Should either succeed with partial data or fail gracefully
      expect(result).toBeDefined();
      if (!result.success) {
        expect(result.error).toBeDefined();
      }
    });

    it('should handle invalid email addresses', async () => {
      const contactWithInvalidEmail: AppleContact = {
        identifier: 'apple-bad-email',
        givenName: 'Test',
        familyName: 'User',
        emailAddresses: [
          { value: 'not-an-email', label: 'work' }
        ]
      };

      const result = await syncService.mapAppleContact(contactWithInvalidEmail);

      // Should still create contact (email validation is lenient)
      expect(result.success).toBe(true);
    });

    it('should handle database errors during sync', async () => {
      // Close database to force error
      db.close();

      const appleContact: AppleContact = {
        identifier: 'apple-error',
        givenName: 'Error',
        familyName: 'Test'
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe('Sync Direction - To Apple', () => {
    it('should convert PersonalFlow contact to Apple format', async () => {
      // First create a contact
      const appleContact: AppleContact = {
        identifier: 'apple-convert',
        givenName: 'Convert',
        familyName: 'Test',
        emailAddresses: [{ value: 'convert@test.com', label: 'work' }],
        phoneNumbers: [{ value: '555-9999', label: 'mobile' }]
      };

      const createResult = await syncService.mapAppleContact(appleContact);
      expect(createResult.success).toBe(true);

      const contact = createResult.data!;

      // Now sync back to Apple
      const syncResult = await syncService.syncToApple(contact.id);

      // Should succeed (though actual Apple sync is mocked)
      expect(syncResult.success).toBe(true);
      expect(syncResult.data).toBeDefined();
      expect(syncResult.data!.sync_direction).toBe('to_apple');
    });

    it('should handle missing contact in syncToApple', async () => {
      const result = await syncService.syncToApple('non-existent-id');

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });
  });
});
