/**
 * Integration Tests for AppleContactsSyncService - Contact-Level Deduplication
 * Tests the new DeduplicationService integration that prevents duplicate contacts
 *
 * This validates the fix for duplicate contact creation when syncing Apple Contacts
 * with existing PersonalFlow contacts (same person, different sources)
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { AppleContactsSyncService } from '../../../src/services/kg/integrations/AppleContactsSyncService';
import { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import { RelationshipService } from '../../../src/services/kg/RelationshipService';
import { SearchService } from '../../../src/services/kg/SearchService';
import { TransactionManager } from '../../../src/services/kg/TransactionManager';
import { DeduplicationService } from '../../../src/services/kg/workflows/deduplication/DeduplicationService';
import { DatabaseService } from '../../../src/main/services/DatabaseService';
import { MockPlatformChecker } from '../../../src/utils/PlatformChecker';
import type { AppleContact } from '../../../src/services/kg/integrations/AppleContactsSyncService';

describe('AppleContactsSyncService - Contact-Level Deduplication Integration', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let transactionManager: TransactionManager;
  let deduplicationService: DeduplicationService;
  let syncService: AppleContactsSyncService;
  let mockPlatformChecker: MockPlatformChecker;

  beforeEach(async () => {
    // Create in-memory database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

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
        FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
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

    // Initialize DeduplicationService with Contact strategy
    deduplicationService = new DeduplicationService(dbService as any, {
      entityConfigs: {
        Contact: {
          defaultThreshold: 0.8,
          useBlocking: true,
          maxCandidates: 1000,
        },
      },
      globalDefaultThreshold: 0.8,
      enableEvents: true,
    });
    await deduplicationService.initialize();

    mockPlatformChecker = new MockPlatformChecker('darwin');

    // Create sync service WITH DeduplicationService
    syncService = new AppleContactsSyncService(
      dbService,
      entityService,
      relationshipService,
      searchService,
      transactionManager,
      deduplicationService, // ← NEW: Pass deduplication service
      mockPlatformChecker
    );

    await syncService.initialize();
  });

  afterEach(() => {
    db.close();
  });

  describe('Email-Based Contact Deduplication', () => {
    it('should link to existing contact when email matches (exact)', async () => {
      // Create existing contact in PersonalFlow
      const existingContact = await entityService.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@example.com',
      });
      expect(existingContact.success).toBe(true);

      // Count contacts before sync
      const contactsBefore = db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE type = 'Contact'
      `).get() as { count: number };
      expect(contactsBefore.count).toBe(1);

      // Sync Apple contact with same email
      const appleContact: AppleContact = {
        identifier: 'apple-john-doe',
        givenName: 'John',
        familyName: 'Doe',
        emailAddresses: [{ value: 'john.doe@example.com', label: 'work' }],
      };

      const result = await syncService.mapAppleContact(appleContact);
      expect(result.success).toBe(true);

      // Should NOT create duplicate contact
      const contactsAfter = db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE type = 'Contact'
      `).get() as { count: number };
      expect(contactsAfter.count).toBe(1);

      // Verify sync state created with 'linked_to_existing' status
      const syncStates = db.prepare(`
        SELECT * FROM entities
        WHERE type = 'AppleSyncState'
        AND properties->>'apple_identifier' = ?
      `).all('apple-john-doe');

      expect(syncStates.length).toBe(1);
      const syncState = syncStates[0] as any;
      const props = JSON.parse(syncState.properties);
      expect(props.sync_status).toBe('linked_to_existing');
      expect(props.metadata?.duplicate_confidence).toBeGreaterThan(0.8);
    });

    it('should create new contact when email does not match', async () => {
      // Create existing contact
      await entityService.createEntity('Contact', {
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane.smith@example.com',
      });

      const contactsBefore = db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE type = 'Contact'
      `).get() as { count: number };
      expect(contactsBefore.count).toBe(1);

      // Sync Apple contact with different email
      const appleContact: AppleContact = {
        identifier: 'apple-john-doe',
        givenName: 'John',
        familyName: 'Doe',
        emailAddresses: [{ value: 'john.doe@example.com', label: 'work' }],
      };

      const result = await syncService.mapAppleContact(appleContact);
      expect(result.success).toBe(true);

      // Should create new contact (no duplicate)
      const contactsAfter = db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE type = 'Contact'
      `).get() as { count: number };
      expect(contactsAfter.count).toBe(2);
    });
  });

  describe('Name-Based Contact Deduplication (Fuzzy Match)', () => {
    it('should link to existing contact when name matches closely + phone matches', async () => {
      // Create existing contact with phone
      const existingContact = await entityService.createEntity('Contact', {
        first_name: 'Robert',
        last_name: 'Smith',
        phone: '555-123-4567',
      });
      expect(existingContact.success).toBe(true);

      // Sync Apple contact with similar name (Bob vs Robert) + same phone
      const appleContact: AppleContact = {
        identifier: 'apple-bob-smith',
        givenName: 'Bob',
        familyName: 'Smith',
        phoneNumbers: [{ value: '(555) 123-4567', label: 'mobile' }],
      };

      const result = await syncService.mapAppleContact(appleContact);
      expect(result.success).toBe(true);

      // Should link to existing (name 40% + phone 15% = 55%+ threshold)
      const contactsAfter = db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE type = 'Contact'
      `).get() as { count: number };

      // Depending on fuzzy matching, this might be 1 (linked) or 2 (created)
      // With phone match, should be 1
      expect(contactsAfter.count).toBeLessThanOrEqual(1);
    });

    it('should create new contact when name similarity is too low', async () => {
      // Create existing contact
      await entityService.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Smith',
      });

      // Sync Apple contact with very different name
      const appleContact: AppleContact = {
        identifier: 'apple-alice-jones',
        givenName: 'Alice',
        familyName: 'Jones',
      };

      const result = await syncService.mapAppleContact(appleContact);
      expect(result.success).toBe(true);

      // Should create new contact (names too different)
      const contactsAfter = db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE type = 'Contact'
      `).get() as { count: number };
      expect(contactsAfter.count).toBe(2);
    });
  });

  describe('Company-Based Contact Deduplication', () => {
    it('should consider company in duplicate detection (ensemble scoring)', async () => {
      // Create existing contact with company
      const existingContact = await entityService.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@acme.com',
        company: 'Acme Corporation',
      });
      expect(existingContact.success).toBe(true);

      // Sync Apple contact with same email + company
      const appleContact: AppleContact = {
        identifier: 'apple-john-acme',
        givenName: 'John',
        familyName: 'Doe',
        emailAddresses: [{ value: 'john@acme.com', label: 'work' }],
        organizationName: 'Acme Corp',
      };

      const result = await syncService.mapAppleContact(appleContact);
      expect(result.success).toBe(true);

      // Should link (email 35% + name 40% + company 10% = 85%+)
      const contactsAfter = db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE type = 'Contact'
      `).get() as { count: number };
      expect(contactsAfter.count).toBe(1);
    });
  });

  describe('Threshold Behavior (80% Confidence)', () => {
    it('should link when confidence >= 80%', async () => {
      // Create existing contact
      await entityService.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      });

      // Sync with same email (email weight 35% + name weight 40% = 75%+)
      // With email exact match, should exceed 80%
      const appleContact: AppleContact = {
        identifier: 'apple-john',
        givenName: 'John',
        familyName: 'Doe',
        emailAddresses: [{ value: 'john@example.com', label: 'work' }],
      };

      await syncService.mapAppleContact(appleContact);

      const contactsAfter = db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE type = 'Contact'
      `).get() as { count: number };
      expect(contactsAfter.count).toBe(1); // Linked
    });

    it('should create new contact when confidence < 80%', async () => {
      // Create existing contact
      await entityService.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Smith',
      });

      // Sync with slightly different name, no email/phone match
      const appleContact: AppleContact = {
        identifier: 'apple-jon',
        givenName: 'Jon',
        familyName: 'Smith',
      };

      await syncService.mapAppleContact(appleContact);

      const contactsAfter = db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE type = 'Contact'
      `).get() as { count: number };
      expect(contactsAfter.count).toBe(2); // Created new
    });
  });

  describe('Multiple Candidates (Best Match Selection)', () => {
    it('should link to highest confidence match when multiple candidates exist', async () => {
      // Create 2 similar contacts
      const contact1 = await entityService.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@work.com',
      });

      const contact2 = await entityService.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@personal.com',
      });

      expect(contact1.success && contact2.success).toBe(true);

      // Sync with email matching contact1 exactly
      const appleContact: AppleContact = {
        identifier: 'apple-john',
        givenName: 'John',
        familyName: 'Doe',
        emailAddresses: [{ value: 'john.doe@work.com', label: 'work' }],
      };

      const result = await syncService.mapAppleContact(appleContact);
      expect(result.success).toBe(true);

      // Should link to contact1 (exact email match)
      expect(result.data?.id).toBe(contact1.data!.id);
    });
  });

  describe('Edge Cases', () => {
    it('should handle contact with no email or phone (name-only)', async () => {
      // Create existing contact
      await entityService.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Doe',
      });

      // Sync Apple contact with same name, no email/phone
      const appleContact: AppleContact = {
        identifier: 'apple-john-nameonly',
        givenName: 'John',
        familyName: 'Doe',
      };

      const result = await syncService.mapAppleContact(appleContact);
      expect(result.success).toBe(true);

      // Name-only might not exceed 80% threshold (depends on fuzzy matching)
      // This test validates graceful handling
      const contactsAfter = db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE type = 'Contact'
      `).get() as { count: number };
      expect(contactsAfter.count).toBeGreaterThanOrEqual(1);
    });

    it('should handle DeduplicationService failure gracefully', async () => {
      // Create a sync service WITHOUT DeduplicationService
      const syncServiceNoDedup = new AppleContactsSyncService(
        dbService,
        entityService,
        relationshipService,
        searchService,
        transactionManager,
        null, // ← No deduplication service
        mockPlatformChecker
      );

      await syncServiceNoDedup.initialize();

      const appleContact: AppleContact = {
        identifier: 'apple-fallback',
        givenName: 'Fallback',
        familyName: 'Test',
        emailAddresses: [{ value: 'fallback@example.com', label: 'work' }],
      };

      // Should not crash - should create contact without deduplication
      const result = await syncServiceNoDedup.mapAppleContact(appleContact);
      expect(result.success).toBe(true);
    });

    it('should sync contact methods to linked contact', async () => {
      // Create existing contact without phone
      const existingContact = await entityService.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      });
      expect(existingContact.success).toBe(true);

      // Sync Apple contact with same email + phone
      const appleContact: AppleContact = {
        identifier: 'apple-john-phone',
        givenName: 'John',
        familyName: 'Doe',
        emailAddresses: [{ value: 'john@example.com', label: 'work' }],
        phoneNumbers: [{ value: '555-123-4567', label: 'mobile' }],
      };

      await syncService.mapAppleContact(appleContact);

      // Verify phone was synced to existing contact
      const phoneRelations = db.prepare(`
        SELECT * FROM relations
        WHERE from_entity_id = ? AND relation_type = 'has_phone'
      `).all(existingContact.data!.id);

      expect(phoneRelations.length).toBe(1);
    });
  });

  describe('Performance with Deduplication', () => {
    it('should efficiently check duplicates for batch sync', async () => {
      // Create 10 existing contacts
      for (let i = 0; i < 10; i++) {
        await entityService.createEntity('Contact', {
          first_name: `Contact${i}`,
          last_name: 'Existing',
          email: `contact${i}@example.com`,
        });
      }

      const startTime = Date.now();

      // Sync 10 new contacts (no duplicates)
      for (let i = 10; i < 20; i++) {
        const appleContact: AppleContact = {
          identifier: `apple-${i}`,
          givenName: `Contact${i}`,
          familyName: 'New',
          emailAddresses: [{ value: `contact${i}@example.com`, label: 'work' }],
        };

        await syncService.mapAppleContact(appleContact);
      }

      const endTime = Date.now();

      // Should complete in reasonable time
      expect(endTime - startTime).toBeLessThan(3000); // < 3 seconds for 10 contacts

      // Verify 20 contacts total
      const contactCount = db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE type = 'Contact'
      `).get() as { count: number };
      expect(contactCount.count).toBe(20);
    });
  });
});
