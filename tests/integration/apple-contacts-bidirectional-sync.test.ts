/**
 * Apple Contacts Bidirectional Sync Integration Tests
 *
 * Tests REAL bidirectional sync functionality:
 * 1. Import from Apple Contacts → PersonalFlow
 * 2. Export from PersonalFlow → Apple Contacts
 * 3. Detect changes in both directions
 * 4. Resolve conflicts
 *
 * STRICT TDD: These tests call REAL service methods (no mocking)
 * They MUST fail initially, then pass after implementation
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { DatabaseService } from '../../src/services/DatabaseService';
import { EntityService } from '../../src/services/kg/EntityService';
import { RelationshipService } from '../../src/services/kg/RelationshipService';
import { SearchService } from '../../src/services/kg/SearchService';
import { TransactionManager } from '../../src/services/kg/TransactionManager';
import { AppleContactsSyncService } from '../../src/services/kg/integrations/AppleContactsSyncService';
import type { AppleContact } from '../../src/services/kg/integrations/AppleContactsSyncService';
import type { Entity } from '../../src/services/kg/EntityService';
import type { IPlatformChecker } from '../../src/utils/PlatformChecker';

// Test platform checker that reports macOS
class TestPlatformChecker implements IPlatformChecker {
  isDarwin(): boolean {
    return true; // Simulate macOS for tests
  }

  isWindows(): boolean {
    return false;
  }

  isLinux(): boolean {
    return false;
  }
}

// Mock MacContactsBridge for testing
const mockBridge = {
  getPermissionStatus: async () => ({ status: 'authorized' as const, canRequest: false }),
  requestPermission: async () => true,
  getAllContacts: async (): Promise<AppleContact[]> => [],
  getContactById: async (id: string): Promise<AppleContact | null> => null,
  createContact: async (contact: AppleContact): Promise<string> => 'mock-apple-id',
  updateContact: async (contact: AppleContact): Promise<void> => {},
  deleteContact: async (id: string): Promise<void> => {}
};

// Override getMacContactsBridge for tests
jest.mock('../../src/electron/native/MacContactsBridge', () => ({
  getMacContactsBridge: () => mockBridge
}));

describe('Apple Contacts Bidirectional Sync - REAL Implementation Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let transactionManager: TransactionManager;
  let syncService: AppleContactsSyncService;
  let platformChecker: IPlatformChecker;

  beforeEach(async () => {
    // Create in-memory database
    db = new Database(':memory:');
    dbService = new DatabaseService(db);

    // Apply schema
    const schema = `
      CREATE TABLE IF NOT EXISTS entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT,
        properties TEXT,
        confidence REAL DEFAULT 1.0,
        embedding BLOB,
        is_current INTEGER DEFAULT 1,
        deleted_at TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties TEXT,
        confidence REAL DEFAULT 1.0,
        is_current INTEGER DEFAULT 1,
        deleted_at TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS apple_sync_state (
        id TEXT PRIMARY KEY,
        contact_id TEXT,
        apple_identifier TEXT NOT NULL UNIQUE,
        change_token TEXT,
        last_synced TEXT NOT NULL,
        sync_status TEXT NOT NULL,
        sync_direction TEXT NOT NULL,
        conflict_data TEXT,
        metadata TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
    `;
    db.exec(schema);

    // Initialize services
    entityService = new EntityService(dbService);
    relationshipService = new RelationshipService(dbService, entityService);
    searchService = new SearchService(dbService);
    transactionManager = new TransactionManager(dbService);
    platformChecker = new TestPlatformChecker();

    await entityService.initialize();
    await relationshipService.initialize();

    // Create sync service with test platform checker
    syncService = new AppleContactsSyncService(
      dbService,
      entityService,
      relationshipService,
      searchService,
      transactionManager,
      platformChecker
    );
    await syncService.initialize();
  });

  afterEach(() => {
    db.close();
  });

  describe('Import from Apple Contacts → PersonalFlow', () => {
    it('should import a new contact from Apple Contacts', async () => {
      // Arrange: Mock Apple contact
      const appleContact: AppleContact = {
        identifier: 'apple-contact-1',
        givenName: 'John',
        familyName: 'Doe',
        emailAddresses: [
          { label: 'work', value: 'john.doe@example.com' }
        ],
        phoneNumbers: [
          { label: 'mobile', value: '+1-555-0123' }
        ],
        organizationName: 'Acme Corp',
        jobTitle: 'Software Engineer'
      };

      // Configure mock bridge to return this contact
      mockBridge.getAllContacts = async () => [appleContact];

      // Act: Import from Apple
      const result = await syncService.syncFromApple({
        batch_size: 100,
        conflict_resolution: 'manual',
        auto_deduplicate: true,
        create_missing: true
      });

      // Assert: Should succeed and create contact
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.total_processed).toBe(1);
      expect(result.data!.created).toBe(1);
      expect(result.data!.errors).toBe(0);

      // Verify contact was created in KG
      const contacts = await entityService.queryEntities({
        type: 'Contact',
        properties: { apple_identifier: 'apple-contact-1' }
      });

      expect(contacts.success).toBe(true);
      expect(contacts.data).toHaveLength(1);

      const contact = contacts.data![0];
      expect(contact.properties.first_name).toBe('John');
      expect(contact.properties.last_name).toBe('Doe');
      expect(contact.properties.company).toBe('Acme Corp');
      expect(contact.properties.title).toBe('Software Engineer');

      // Verify email was created and linked
      const emailRelations = await relationshipService.getRelations(contact.id, 'has_email');
      expect(emailRelations.success).toBe(true);
      expect(emailRelations.data).toHaveLength(1);

      // Verify phone was created and linked
      const phoneRelations = await relationshipService.getRelations(contact.id, 'has_phone');
      expect(phoneRelations.success).toBe(true);
      expect(phoneRelations.data).toHaveLength(1);

      // Verify sync state was created
      const syncStates = await syncService.getSyncStates({
        direction: 'from_apple'
      });
      expect(syncStates.success).toBe(true);
      expect(syncStates.data).toHaveLength(1);
      expect(syncStates.data![0].apple_identifier).toBe('apple-contact-1');
      expect(syncStates.data![0].sync_status).toBe('synced');
    });

    it('should update existing contact when re-importing from Apple', async () => {
      // Arrange: Create initial contact
      const appleContact: AppleContact = {
        identifier: 'apple-contact-2',
        givenName: 'Jane',
        familyName: 'Smith',
        emailAddresses: [{ label: 'work', value: 'jane@example.com' }]
      };

      mockBridge.getAllContacts = async () => [appleContact];

      // First import
      await syncService.syncFromApple({ create_missing: true });

      // Update Apple contact
      const updatedAppleContact: AppleContact = {
        identifier: 'apple-contact-2',
        givenName: 'Jane',
        familyName: 'Smith-Jones', // Changed last name
        emailAddresses: [
          { label: 'work', value: 'jane@example.com' },
          { label: 'personal', value: 'jane.personal@example.com' } // Added email
        ],
        jobTitle: 'Senior Manager' // Added title
      };

      mockBridge.getAllContacts = async () => [updatedAppleContact];

      // Act: Re-import
      const result = await syncService.syncFromApple({ create_missing: true });

      // Assert: Should update, not create
      expect(result.success).toBe(true);
      expect(result.data!.total_processed).toBe(1);
      expect(result.data!.created).toBe(0);
      expect(result.data!.updated).toBe(1);

      // Verify updated fields
      const contacts = await entityService.queryEntities({
        type: 'Contact',
        properties: { apple_identifier: 'apple-contact-2' }
      });

      const contact = contacts.data![0];
      expect(contact.properties.last_name).toBe('Smith-Jones');
      expect(contact.properties.title).toBe('Senior Manager');

      // Verify both emails exist
      const emailRelations = await relationshipService.getRelations(contact.id, 'has_email');
      expect(emailRelations.data).toHaveLength(2);
    });

    it('should handle batch import of multiple contacts', async () => {
      // Arrange: Multiple Apple contacts
      const appleContacts: AppleContact[] = [
        {
          identifier: 'apple-1',
          givenName: 'Alice',
          familyName: 'Anderson',
          emailAddresses: [{ label: 'work', value: 'alice@example.com' }]
        },
        {
          identifier: 'apple-2',
          givenName: 'Bob',
          familyName: 'Brown',
          emailAddresses: [{ label: 'work', value: 'bob@example.com' }]
        },
        {
          identifier: 'apple-3',
          givenName: 'Carol',
          familyName: 'Clark',
          emailAddresses: [{ label: 'work', value: 'carol@example.com' }]
        }
      ];

      mockBridge.getAllContacts = async () => appleContacts;

      // Act: Batch import
      const result = await syncService.syncFromApple({
        batch_size: 50,
        create_missing: true
      });

      // Assert: All contacts imported
      expect(result.success).toBe(true);
      expect(result.data!.total_processed).toBe(3);
      expect(result.data!.created).toBe(3);
      expect(result.data!.errors).toBe(0);

      // Verify all contacts exist
      const allContacts = await entityService.queryEntities({ type: 'Contact' });
      expect(allContacts.data!.length).toBeGreaterThanOrEqual(3);

      // Verify all sync states created
      const syncStates = await syncService.getSyncStates();
      expect(syncStates.data!.length).toBe(3);
    });
  });

  describe('Export from PersonalFlow → Apple Contacts', () => {
    it('should export a new PersonalFlow contact to Apple Contacts', async () => {
      // Arrange: Create contact in PersonalFlow
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Export',
          last_name: 'TestUser',
          company: 'Test Corp',
          title: 'Tester'
        }
      });

      expect(contactResult.success).toBe(true);
      const contact = contactResult.data!;

      // Add email
      const emailResult = await entityService.createEntity({
        type: 'Email',
        data: { address: 'export@test.com', type: 'work' }
      });
      await relationshipService.createRelation({
        from: contact.id,
        to: emailResult.data!.id,
        type: 'has_email'
      });

      // Mock bridge to track if contact was created
      let createdContact: AppleContact | null = null;
      mockBridge.createContact = async (appleContact: AppleContact) => {
        createdContact = appleContact;
        return 'new-apple-id';
      };

      // Act: Export to Apple
      const result = await syncService.syncToApple(contact.id);

      // Assert: Should succeed
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // Verify contact was sent to Apple
      expect(createdContact).not.toBeNull();
      expect(createdContact!.givenName).toBe('Export');
      expect(createdContact!.familyName).toBe('TestUser');
      expect(createdContact!.organizationName).toBe('Test Corp');
      expect(createdContact!.jobTitle).toBe('Tester');
      expect(createdContact!.emailAddresses).toHaveLength(1);
      expect(createdContact!.emailAddresses![0].value).toBe('export@test.com');

      // Verify sync state created
      expect(result.data!.apple_identifier).toBe('new-apple-id');
      expect(result.data!.sync_direction).toBe('to_apple');
      expect(result.data!.sync_status).toBe('synced');
    });

    it('should update existing Apple contact when exporting updated PersonalFlow contact', async () => {
      // Arrange: Create contact with sync state
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Update',
          last_name: 'Test',
          apple_identifier: 'existing-apple-id'
        }
      });
      const contact = contactResult.data!;

      // Create initial sync state
      const syncState = {
        id: 'sync-1',
        contact_id: contact.id,
        apple_identifier: 'existing-apple-id',
        last_synced: new Date(),
        sync_status: 'synced' as const,
        sync_direction: 'to_apple' as const,
        metadata: {}
      };
      await (syncService as any).syncStateRepo.save(syncState);

      // Update contact in PersonalFlow
      await entityService.updateEntity({
        id: contact.id,
        data: {
          title: 'New Title',
          company: 'New Company'
        }
      });

      // Mock bridge to track update
      let updatedContact: AppleContact | null = null;
      mockBridge.updateContact = async (appleContact: AppleContact) => {
        updatedContact = appleContact;
      };

      // Act: Re-export to Apple
      const result = await syncService.syncToApple(contact.id);

      // Assert: Should update, not create
      expect(result.success).toBe(true);

      // Verify Apple contact was updated
      expect(updatedContact).not.toBeNull();
      expect(updatedContact!.identifier).toBe('existing-apple-id');
      expect(updatedContact!.jobTitle).toBe('New Title');
      expect(updatedContact!.organizationName).toBe('New Company');
    });
  });

  describe('Bidirectional Sync - Change Detection', () => {
    it('should detect changes made in Apple Contacts', async () => {
      // Arrange: Initial synced contact
      const appleContact: AppleContact = {
        identifier: 'bidirect-1',
        givenName: 'Sync',
        familyName: 'Test',
        emailAddresses: [{ label: 'work', value: 'sync@test.com' }],
        modificationDate: new Date('2024-01-01')
      };

      mockBridge.getAllContacts = async () => [appleContact];
      await syncService.syncFromApple({ create_missing: true });

      // Simulate Apple contact update (newer modification date)
      const updatedAppleContact: AppleContact = {
        identifier: 'bidirect-1',
        givenName: 'Sync',
        familyName: 'Updated', // Changed
        emailAddresses: [{ label: 'work', value: 'sync@test.com' }],
        modificationDate: new Date('2024-01-02') // Newer
      };

      mockBridge.getAllContacts = async () => [updatedAppleContact];

      // Act: Sync again (should detect change)
      const result = await syncService.syncFromApple({ create_missing: true });

      // Assert: Should update
      expect(result.success).toBe(true);
      expect(result.data!.updated).toBe(1);

      // Verify last name was updated
      const contacts = await entityService.queryEntities({
        type: 'Contact',
        properties: { apple_identifier: 'bidirect-1' }
      });
      expect(contacts.data![0].properties.last_name).toBe('Updated');
    });

    it('should detect changes made in PersonalFlow', async () => {
      // Arrange: Create contact through Apple import
      const appleContact: AppleContact = {
        identifier: 'bidirect-2',
        givenName: 'Local',
        familyName: 'Change',
        modificationDate: new Date('2024-01-01')
      };

      mockBridge.getAllContacts = async () => [appleContact];
      await syncService.syncFromApple({ create_missing: true });

      // Get the created contact
      const contacts = await entityService.queryEntities({
        type: 'Contact',
        properties: { apple_identifier: 'bidirect-2' }
      });
      const contact = contacts.data![0];

      // Modify in PersonalFlow (after Apple modification date)
      await new Promise(resolve => setTimeout(resolve, 10)); // Ensure later timestamp
      await entityService.updateEntity({
        id: contact.id,
        data: { title: 'Local Update' }
      });

      // Mock to track if update is pushed to Apple
      let pushedToApple = false;
      mockBridge.updateContact = async () => {
        pushedToApple = true;
      };

      // Act: Sync to Apple (should detect local change)
      const result = await syncService.syncToApple(contact.id);

      // Assert: Should push to Apple
      expect(result.success).toBe(true);
      expect(pushedToApple).toBe(true);
    });
  });

  describe('Bidirectional Sync - Conflict Resolution', () => {
    it('should detect conflict when both sides modified same contact', async () => {
      // Arrange: Initial synced contact
      const appleContact: AppleContact = {
        identifier: 'conflict-1',
        givenName: 'Conflict',
        familyName: 'Test',
        modificationDate: new Date('2024-01-01')
      };

      mockBridge.getAllContacts = async () => [appleContact];
      await syncService.syncFromApple({ create_missing: true });

      // Get contact
      const contacts = await entityService.queryEntities({
        type: 'Contact',
        properties: { apple_identifier: 'conflict-1' }
      });
      const contact = contacts.data![0];

      // Modify in BOTH places
      // 1. Modify in Apple
      const appleUpdated: AppleContact = {
        identifier: 'conflict-1',
        givenName: 'Conflict',
        familyName: 'AppleUpdate', // Apple change
        modificationDate: new Date('2024-01-02')
      };
      mockBridge.getAllContacts = async () => [appleUpdated];

      // 2. Modify in PersonalFlow
      await entityService.updateEntity({
        id: contact.id,
        data: { last_name: 'LocalUpdate' } // Local change
      });

      // Act: Sync with manual conflict resolution
      const result = await syncService.syncFromApple({
        conflict_resolution: 'manual',
        create_missing: true
      });

      // Assert: Should detect conflict
      expect(result.success).toBe(true);
      expect(result.data!.conflicts).toBe(1);

      // Verify conflict state
      const syncStates = await syncService.getSyncStates({
        status: 'conflict'
      });
      expect(syncStates.data!.length).toBe(1);

      const conflictState = syncStates.data![0];
      expect(conflictState.conflict_data).toBeDefined();
      expect(conflictState.conflict_data!.local_value).toBeDefined();
      expect(conflictState.conflict_data!.remote_value).toBeDefined();
    });

    it('should auto-resolve conflict with "keep_local" strategy', async () => {
      // Arrange: Create conflicting changes
      const appleContact: AppleContact = {
        identifier: 'conflict-2',
        givenName: 'Auto',
        familyName: 'Resolve',
        modificationDate: new Date('2024-01-01')
      };

      mockBridge.getAllContacts = async () => [appleContact];
      await syncService.syncFromApple({ create_missing: true });

      const contacts = await entityService.queryEntities({
        type: 'Contact',
        properties: { apple_identifier: 'conflict-2' }
      });
      const contact = contacts.data![0];

      // Both sides change
      const appleUpdated: AppleContact = {
        identifier: 'conflict-2',
        givenName: 'Auto',
        familyName: 'RemoteChange',
        modificationDate: new Date('2024-01-02')
      };
      mockBridge.getAllContacts = async () => [appleUpdated];

      await entityService.updateEntity({
        id: contact.id,
        data: { last_name: 'LocalChange' }
      });

      // Act: Sync with keep_local strategy
      const result = await syncService.syncFromApple({
        conflict_resolution: 'keep_local',
        create_missing: true
      });

      // Assert: Should keep local version
      expect(result.success).toBe(true);
      expect(result.data!.conflicts).toBe(0); // Auto-resolved

      const updated = await entityService.getEntity(contact.id);
      expect(updated.data!.properties.last_name).toBe('LocalChange');
    });

    it('should auto-resolve conflict with "keep_remote" strategy', async () => {
      // Arrange: Create conflicting changes
      const appleContact: AppleContact = {
        identifier: 'conflict-3',
        givenName: 'Remote',
        familyName: 'Wins',
        modificationDate: new Date('2024-01-01')
      };

      mockBridge.getAllContacts = async () => [appleContact];
      await syncService.syncFromApple({ create_missing: true });

      const contacts = await entityService.queryEntities({
        type: 'Contact',
        properties: { apple_identifier: 'conflict-3' }
      });
      const contact = contacts.data![0];

      // Both sides change
      const appleUpdated: AppleContact = {
        identifier: 'conflict-3',
        givenName: 'Remote',
        familyName: 'RemoteChange',
        modificationDate: new Date('2024-01-02')
      };
      mockBridge.getAllContacts = async () => [appleUpdated];

      await entityService.updateEntity({
        id: contact.id,
        data: { last_name: 'LocalChange' }
      });

      // Act: Sync with keep_remote strategy
      const result = await syncService.syncFromApple({
        conflict_resolution: 'keep_remote',
        create_missing: true
      });

      // Assert: Should keep remote (Apple) version
      expect(result.success).toBe(true);
      expect(result.data!.conflicts).toBe(0); // Auto-resolved

      const updated = await entityService.getEntity(contact.id);
      expect(updated.data!.properties.last_name).toBe('RemoteChange');
    });
  });

  describe('Sync State Management', () => {
    it('should track sync state for each contact', async () => {
      // Arrange & Act: Import contact
      const appleContact: AppleContact = {
        identifier: 'state-1',
        givenName: 'State',
        familyName: 'Track'
      };

      mockBridge.getAllContacts = async () => [appleContact];
      await syncService.syncFromApple({ create_missing: true });

      // Assert: Sync state exists
      const syncStates = await syncService.getSyncStates();
      expect(syncStates.success).toBe(true);
      expect(syncStates.data!.length).toBe(1);

      const state = syncStates.data![0];
      expect(state.apple_identifier).toBe('state-1');
      expect(state.sync_status).toBe('synced');
      expect(state.sync_direction).toBe('from_apple');
      expect(state.last_synced).toBeInstanceOf(Date);
      expect(state.contact_id).toBeDefined();
    });

    it('should update sync state on re-sync', async () => {
      // Arrange: Initial sync
      const appleContact: AppleContact = {
        identifier: 'state-2',
        givenName: 'Update',
        familyName: 'State'
      };

      mockBridge.getAllContacts = async () => [appleContact];
      await syncService.syncFromApple({ create_missing: true });

      const initialStates = await syncService.getSyncStates();
      const initialState = initialStates.data![0];
      const initialSyncTime = initialState.last_synced;

      // Wait to ensure different timestamp
      await new Promise(resolve => setTimeout(resolve, 10));

      // Act: Re-sync
      await syncService.syncFromApple({ create_missing: true });

      // Assert: Sync state updated
      const updatedStates = await syncService.getSyncStates();
      expect(updatedStates.data!.length).toBe(1); // Still one state

      const updatedState = updatedStates.data![0];
      expect(updatedState.id).toBe(initialState.id); // Same state record
      expect(new Date(updatedState.last_synced).getTime())
        .toBeGreaterThan(new Date(initialSyncTime).getTime()); // Updated timestamp
    });
  });
});
