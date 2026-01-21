/**
 * Integration Tests for AppleContactsSyncService - Transaction Management
 * Validates Bug 2 fix: Transaction rollback on error
 * Validates Bug 4 fix: Foreign key validation
 * Validates Bug 5 fix: saveSyncState inside transaction scope
 *
 * CRITICAL: Tests verify database consistency and atomic operations
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import { AppleContactsSyncService } from '../../../src/services/kg/integrations/AppleContactsSyncService';
import { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../../src/services/kg/SearchServiceFacade';
import { TransactionManager } from '../../../src/services/kg/TransactionManager';
import { DatabaseService } from '../../../src/main/services/DatabaseService';
import { MockPlatformChecker } from '../../../src/utils/PlatformChecker';
import type { AppleContact } from '../../../src/services/kg/integrations/AppleContactsSyncService';

describe('AppleContactsSyncService - Transactions (Bug 2, 4, 5)', () => {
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
    db.pragma('foreign_keys = ON'); // CRITICAL for Bug 4 testing

    // Create schema with FK constraints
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
    `);

    // Initialize services
    dbService = new DatabaseService(db);
    entityService = new EntityService(dbService, null as any);
    relationshipService = new RelationshipService(dbService, null as any);
    searchService = new SearchService(dbService);
    transactionManager = new TransactionManager(dbService);

    await entityService.initialize();
    await relationshipService.initialize();
    await searchService.initialize();

    mockPlatformChecker = new MockPlatformChecker('darwin');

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

  describe('Transaction Rollback (Bug 2)', () => {
    it('should rollback entire contact creation on error', async () => {
      // Mock entityService to fail after creating contact but before email
      const originalCreateEntity = entityService.createEntity.bind(entityService);
      let createCallCount = 0;

      vi.spyOn(entityService, 'createEntity').mockImplementation(async (options: any) => {
        createCallCount++;

        // First call (Contact) succeeds
        if (createCallCount === 1) {
          return originalCreateEntity(options);
        }

        // Second call (Email) fails
        throw new Error('Simulated email creation failure');
      });

      const appleContact: AppleContact = {
        identifier: 'apple-rollback-test',
        givenName: 'Rollback',
        familyName: 'Test',
        emailAddresses: [{ value: 'rollback@test.com', label: 'work' }]
      };

      // This should fail and rollback
      const result = await syncService.mapAppleContact(appleContact);

      // Verify failure
      expect(result.success).toBe(false);

      // BUG 2 VALIDATION: Verify NOTHING was created (complete rollback)
      const contacts = db.prepare(`
        SELECT * FROM entities WHERE type = 'Contact'
      `).all();

      expect(contacts.length).toBe(0); // NO contact should exist

      const emails = db.prepare(`
        SELECT * FROM entities WHERE type = 'Email'
      `).all();

      expect(emails.length).toBe(0); // NO email should exist

      const syncStates = db.prepare(`
        SELECT * FROM apple_sync_state WHERE apple_identifier = ?
      `).all('apple-rollback-test');

      expect(syncStates.length).toBe(0); // NO sync state should exist (Bug 5)

      // Cleanup mock
      vi.restoreAllMocks();
    });

    it('should rollback on phone creation failure', async () => {
      const originalCreateEntity = entityService.createEntity.bind(entityService);
      let createCallCount = 0;

      vi.spyOn(entityService, 'createEntity').mockImplementation(async (options: any) => {
        createCallCount++;

        // Contact succeeds
        if (createCallCount === 1) {
          return originalCreateEntity(options);
        }

        // Phone fails
        if (options.type === 'Phone') {
          throw new Error('Phone creation failed');
        }

        return originalCreateEntity(options);
      });

      const appleContact: AppleContact = {
        identifier: 'apple-phone-rollback',
        givenName: 'Phone',
        familyName: 'Rollback',
        phoneNumbers: [{ value: '555-FAIL', label: 'mobile' }]
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(false);

      // Verify complete rollback
      const contacts = db.prepare(`
        SELECT * FROM entities WHERE type = 'Contact'
      `).all();

      expect(contacts.length).toBe(0);

      const phones = db.prepare(`
        SELECT * FROM entities WHERE type = 'Phone'
      `).all();

      expect(phones.length).toBe(0);

      vi.restoreAllMocks();
    });

    it('should rollback on relationship creation failure', async () => {
      const originalCreateRelation = relationshipService.createRelation.bind(relationshipService);

      vi.spyOn(relationshipService, 'createRelation').mockRejectedValue(
        new Error('Relationship creation failed')
      );

      const appleContact: AppleContact = {
        identifier: 'apple-rel-rollback',
        givenName: 'Relation',
        familyName: 'Rollback',
        emailAddresses: [{ value: 'rel@test.com', label: 'work' }]
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(false);

      // Complete rollback - no entities, no relations
      const entities = db.prepare(`
        SELECT * FROM entities
      `).all();

      expect(entities.length).toBe(0);

      const relations = db.prepare(`
        SELECT * FROM relations
      `).all();

      expect(relations.length).toBe(0);

      vi.restoreAllMocks();
    });

    it('should maintain database consistency after rollback', async () => {
      // Create a successful contact first
      const successContact: AppleContact = {
        identifier: 'apple-success',
        givenName: 'Success',
        familyName: 'Contact',
        emailAddresses: [{ value: 'success@test.com', label: 'work' }]
      };

      const successResult = await syncService.mapAppleContact(successContact);
      expect(successResult.success).toBe(true);

      // Count entities after success
      const entitiesBeforeFail = db.prepare(`
        SELECT COUNT(*) as count FROM entities
      `).get() as { count: number };

      // Now try to create a contact that will fail
      vi.spyOn(entityService, 'createEntity').mockRejectedValueOnce(
        new Error('Simulated failure')
      );

      const failContact: AppleContact = {
        identifier: 'apple-fail',
        givenName: 'Fail',
        familyName: 'Contact'
      };

      const failResult = await syncService.mapAppleContact(failContact);
      expect(failResult.success).toBe(false);

      // Count should remain unchanged (rollback successful)
      const entitiesAfterFail = db.prepare(`
        SELECT COUNT(*) as count FROM entities
      `).get() as { count: number };

      expect(entitiesAfterFail.count).toBe(entitiesBeforeFail.count);

      vi.restoreAllMocks();
    });
  });

  describe('Foreign Key Validation (Bug 4)', () => {
    it('should enforce foreign key constraints on relations', () => {
      // Try to create relation with non-existent entities
      const invalidRelation = {
        id: 'invalid-rel',
        from_entity_id: 'non-existent-contact',
        to_entity_id: 'non-existent-email',
        relation_type: 'has_email',
        properties: '{}',
        is_current: 1
      };

      // This should throw FK violation error
      expect(() => {
        db.prepare(`
          INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(
          invalidRelation.id,
          invalidRelation.from_entity_id,
          invalidRelation.to_entity_id,
          invalidRelation.relation_type,
          invalidRelation.properties,
          invalidRelation.is_current
        );
      }).toThrow();
    });

    it('should prevent orphan sync states with FK constraint', () => {
      // apple_sync_state should have FK to entities(id)
      // Try to create sync state with non-existent contact

      const invalidSyncState = {
        id: 'sync-orphan',
        contact_id: 'non-existent-contact-id',
        apple_identifier: 'apple-orphan',
        last_synced: new Date().toISOString(),
        sync_status: 'synced',
        sync_direction: 'from_apple',
        conflict_data: null,
        metadata: '{}'
      };

      // This should throw FK violation error (Bug 4 fix)
      expect(() => {
        db.prepare(`
          INSERT INTO apple_sync_state
          (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction, conflict_data, metadata)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          invalidSyncState.id,
          invalidSyncState.contact_id,
          invalidSyncState.apple_identifier,
          invalidSyncState.last_synced,
          invalidSyncState.sync_status,
          invalidSyncState.sync_direction,
          invalidSyncState.conflict_data,
          invalidSyncState.metadata
        );
      }).toThrow(/FOREIGN KEY constraint failed/);
    });

    it('should cascade delete relations when entity deleted', async () => {
      // Create contact with email
      const appleContact: AppleContact = {
        identifier: 'apple-cascade',
        givenName: 'Cascade',
        familyName: 'Test',
        emailAddresses: [{ value: 'cascade@test.com', label: 'work' }]
      };

      const result = await syncService.mapAppleContact(appleContact);
      expect(result.success).toBe(true);

      const contact = result.data!;

      // Verify relationship exists
      const relationsBeforeDelete = db.prepare(`
        SELECT * FROM relations WHERE from_entity_id = ?
      `).all(contact.id);

      expect(relationsBeforeDelete.length).toBeGreaterThan(0);

      // Delete contact
      db.prepare(`
        DELETE FROM entities WHERE id = ?
      `).run(contact.id);

      // Verify relations cascaded
      const relationsAfterDelete = db.prepare(`
        SELECT * FROM relations WHERE from_entity_id = ?
      `).all(contact.id);

      expect(relationsAfterDelete.length).toBe(0);
    });

    it('should prevent self-referential relations with CHECK constraint', () => {
      // Create an entity
      const entityId = 'self-ref-entity';
      db.prepare(`
        INSERT INTO entities (id, type, name, properties, confidence, is_current)
        VALUES (?, 'Contact', 'Self Ref', '{}', 1.0, 1)
      `).run(entityId);

      // Try to create self-referential relation
      expect(() => {
        db.prepare(`
          INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current)
          VALUES ('self-rel', ?, ?, 'knows', '{}', 1)
        `).run(entityId, entityId);
      }).toThrow(/CHECK constraint failed/);
    });
  });

  describe('Sync State in Transaction Scope (Bug 5)', () => {
    it('should rollback sync state when contact creation fails', async () => {
      // Mock to fail during sync
      vi.spyOn(entityService, 'createEntity').mockRejectedValueOnce(
        new Error('Contact creation failed')
      );

      const appleContact: AppleContact = {
        identifier: 'apple-sync-state-rollback',
        givenName: 'SyncState',
        familyName: 'Rollback'
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(false);

      // BUG 5 VALIDATION: Sync state should NOT exist (rolled back with transaction)
      const syncStates = db.prepare(`
        SELECT * FROM apple_sync_state WHERE apple_identifier = ?
      `).all('apple-sync-state-rollback');

      expect(syncStates.length).toBe(0);

      vi.restoreAllMocks();
    });

    it('should commit sync state only when entire operation succeeds', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-sync-commit',
        givenName: 'Sync',
        familyName: 'Commit',
        emailAddresses: [{ value: 'sync@commit.com', label: 'work' }]
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);

      // Sync state should exist (committed with transaction)
      const syncStates = db.prepare(`
        SELECT * FROM apple_sync_state WHERE apple_identifier = ?
      `).all('apple-sync-commit');

      expect(syncStates.length).toBe(1);

      // Sync state should reference valid contact
      const syncState = syncStates[0] as any;
      expect(syncState.contact_id).toBe(result.data!.id);

      // Verify contact exists
      const contact = db.prepare(`
        SELECT * FROM entities WHERE id = ?
      `).get(syncState.contact_id);

      expect(contact).toBeDefined();
    });

    it('should update sync state atomically on re-sync', async () => {
      // First sync
      const contact1: AppleContact = {
        identifier: 'apple-atomic-update',
        givenName: 'Original',
        familyName: 'Name'
      };

      const result1 = await syncService.mapAppleContact(contact1);
      expect(result1.success).toBe(true);

      const originalContactId = result1.data!.id;

      // Verify sync state
      const syncState1 = db.prepare(`
        SELECT * FROM apple_sync_state WHERE apple_identifier = ?
      `).get('apple-atomic-update') as any;

      expect(syncState1.contact_id).toBe(originalContactId);

      // Re-sync with updates
      const contact2: AppleContact = {
        identifier: 'apple-atomic-update',
        givenName: 'Updated',
        familyName: 'Name',
        jobTitle: 'New Title'
      };

      const result2 = await syncService.mapAppleContact(contact2);
      expect(result2.success).toBe(true);

      // Verify sync state updated atomically
      const syncState2 = db.prepare(`
        SELECT * FROM apple_sync_state WHERE apple_identifier = ?
      `).get('apple-atomic-update') as any;

      expect(syncState2.contact_id).toBe(originalContactId); // Same contact
      expect(new Date(syncState2.last_synced).getTime()).toBeGreaterThan(
        new Date(syncState1.last_synced).getTime()
      );
    });
  });

  describe('Complex Transaction Scenarios', () => {
    it('should handle partial contact data with atomic commit', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-partial',
        givenName: 'Partial',
        emailAddresses: [
          { value: 'email1@test.com', label: 'work' },
          { value: 'email2@test.com', label: 'personal' }
        ],
        phoneNumbers: [
          { value: '555-111-1111', label: 'mobile' }
        ]
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(true);

      // Verify ALL entities created atomically
      const contact = result.data!;

      const emails = db.prepare(`
        SELECT e.* FROM entities e
        JOIN relations r ON r.to_entity_id = e.id
        WHERE r.from_entity_id = ? AND e.type = 'Email'
      `).all(contact.id);

      expect(emails.length).toBe(2);

      const phones = db.prepare(`
        SELECT e.* FROM entities e
        JOIN relations r ON r.to_entity_id = e.id
        WHERE r.from_entity_id = ? AND e.type = 'Phone'
      `).all(contact.id);

      expect(phones.length).toBe(1);

      // All or nothing
      const syncState = db.prepare(`
        SELECT * FROM apple_sync_state WHERE contact_id = ?
      `).get(contact.id);

      expect(syncState).toBeDefined();
    });

    it('should rollback complex multi-entity operation on failure', async () => {
      const originalCreateRelation = relationshipService.createRelation.bind(relationshipService);
      let relationCallCount = 0;

      vi.spyOn(relationshipService, 'createRelation').mockImplementation(async (options: any) => {
        relationCallCount++;

        // Let first relation succeed
        if (relationCallCount === 1) {
          return originalCreateRelation(options);
        }

        // Fail on second relation
        throw new Error('Second relation failed');
      });

      const appleContact: AppleContact = {
        identifier: 'apple-complex-rollback',
        givenName: 'Complex',
        familyName: 'Rollback',
        emailAddresses: [
          { value: 'email1@complex.com', label: 'work' },
          { value: 'email2@complex.com', label: 'personal' }
        ]
      };

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(false);

      // Verify complete rollback (no entities, no relations, no sync state)
      const entities = db.prepare(`
        SELECT * FROM entities
      `).all();

      expect(entities.length).toBe(0);

      const relations = db.prepare(`
        SELECT * FROM relations
      `).all();

      expect(relations.length).toBe(0);

      const syncStates = db.prepare(`
        SELECT * FROM apple_sync_state
      `).all();

      expect(syncStates.length).toBe(0);

      vi.restoreAllMocks();
    });
  });

  describe('Transaction Isolation', () => {
    it('should isolate failed transaction from successful ones', async () => {
      // Successful contact 1
      const contact1: AppleContact = {
        identifier: 'apple-isolated-1',
        givenName: 'Success1',
        familyName: 'Contact'
      };

      const result1 = await syncService.mapAppleContact(contact1);
      expect(result1.success).toBe(true);

      // Failed contact (mock failure)
      vi.spyOn(entityService, 'createEntity').mockRejectedValueOnce(
        new Error('Isolated failure')
      );

      const contact2: AppleContact = {
        identifier: 'apple-isolated-fail',
        givenName: 'Fail',
        familyName: 'Contact'
      };

      const result2 = await syncService.mapAppleContact(contact2);
      expect(result2.success).toBe(false);

      // Successful contact 3
      vi.restoreAllMocks();

      const contact3: AppleContact = {
        identifier: 'apple-isolated-3',
        givenName: 'Success3',
        familyName: 'Contact'
      };

      const result3 = await syncService.mapAppleContact(contact3);
      expect(result3.success).toBe(true);

      // Verify only successful contacts exist
      const contacts = db.prepare(`
        SELECT * FROM entities WHERE type = 'Contact'
      `).all();

      expect(contacts.length).toBe(2); // Only success1 and success3

      const syncStates = db.prepare(`
        SELECT * FROM apple_sync_state
      `).all();

      expect(syncStates.length).toBe(2); // Only for successful contacts
    });
  });
});
