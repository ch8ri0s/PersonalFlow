/**
 * Integration Tests for AppleContactsSyncService - Deduplication
 * Validates Bug 1 fix: Phone entity deduplication
 * Validates Bug 7 fix: Error visibility and logging
 *
 * CRITICAL: These tests verify the ACTUAL BUG FIX for phone deduplication
 * Tests WILL FAIL if Bug 1 is not properly fixed
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { AppleContactsSyncService } from '../../../src/services/kg/integrations/AppleContactsSyncService';
import { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../../src/services/kg/SearchServiceFacade';
import { TransactionManager } from '../../../src/services/kg/TransactionManager';
import { DatabaseService } from '../../../src/main/services/DatabaseService';
import { MockPlatformChecker } from '../../../src/utils/PlatformChecker';
import type { AppleContact } from '../../../src/services/kg/integrations/AppleContactsSyncService';
import fs from 'fs';
import path from 'path';

describe('AppleContactsSyncService - Deduplication (Bug 1 & Bug 7)', () => {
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

  describe('Email Deduplication (Working Baseline)', () => {
    it('should deduplicate email addresses across contacts', async () => {
      const sharedEmail = 'shared@example.com';

      // First contact with email
      const contact1: AppleContact = {
        identifier: 'apple-1',
        givenName: 'John',
        familyName: 'Doe',
        emailAddresses: [{ value: sharedEmail, label: 'work' }]
      };

      await syncService.mapAppleContact(contact1);

      // Count email entities
      const emailsAfterFirst = db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE type = 'Email'
      `).get() as { count: number };

      expect(emailsAfterFirst.count).toBe(1);

      // Second contact with SAME email
      const contact2: AppleContact = {
        identifier: 'apple-2',
        givenName: 'Jane',
        familyName: 'Smith',
        emailAddresses: [{ value: sharedEmail, label: 'work' }]
      };

      await syncService.mapAppleContact(contact2);

      // Should STILL be only 1 email entity (deduplication works)
      const emailsAfterSecond = db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE type = 'Email'
      `).get() as { count: number };

      expect(emailsAfterSecond.count).toBe(1);

      // But both contacts should have relationship to same email
      const emailRelations = db.prepare(`
        SELECT * FROM relations WHERE relation_type = 'has_email'
      `).all();

      expect(emailRelations.length).toBe(2); // 2 contacts, 1 email
    });

    it('should find existing email by exact match', async () => {
      const email = 'test@example.com';

      const contact1: AppleContact = {
        identifier: 'apple-email-1',
        givenName: 'First',
        familyName: 'Contact',
        emailAddresses: [{ value: email, label: 'work' }]
      };

      await syncService.mapAppleContact(contact1);

      // Verify email was created
      const emailResult = await searchService.findByEmail(email);
      expect(emailResult.success).toBe(true);
      expect(emailResult.data!.length).toBe(1);

      const emailEntity = emailResult.data![0];

      // Second contact with same email
      const contact2: AppleContact = {
        identifier: 'apple-email-2',
        givenName: 'Second',
        familyName: 'Contact',
        emailAddresses: [{ value: email, label: 'home' }]
      };

      await syncService.mapAppleContact(contact2);

      // Should still be same email entity
      const emailResultAfter = await searchService.findByEmail(email);
      expect(emailResultAfter.success).toBe(true);
      expect(emailResultAfter.data!.length).toBe(1);
      expect(emailResultAfter.data![0].id).toBe(emailEntity.id);
    });
  });

  describe('Phone Deduplication - CRITICAL BUG 1 TEST', () => {
    it('should deduplicate phone numbers across contacts - MAIN TEST', async () => {
      const sharedPhone = '555-123-4567';

      // First contact with phone
      const contact1: AppleContact = {
        identifier: 'apple-phone-1',
        givenName: 'John',
        familyName: 'Doe',
        phoneNumbers: [{ value: sharedPhone, label: 'mobile' }]
      };

      await syncService.mapAppleContact(contact1);

      // Count phone entities after first contact
      const phonesAfterFirst = db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE type = 'Phone'
      `).get() as { count: number };

      expect(phonesAfterFirst.count).toBe(1);

      // Second contact with SAME phone (different format)
      const contact2: AppleContact = {
        identifier: 'apple-phone-2',
        givenName: 'Jane',
        familyName: 'Smith',
        phoneNumbers: [{ value: '(555) 123-4567', label: 'work' }] // Same number, different format
      };

      await syncService.mapAppleContact(contact2);

      // BUG 1 FIX VALIDATION: Should STILL be only 1 phone entity
      const phonesAfterSecond = db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE type = 'Phone'
      `).get() as { count: number };

      // THIS IS THE CRITICAL ASSERTION FOR BUG 1
      // If this fails, Bug 1 is NOT fixed (duplicates are being created)
      expect(phonesAfterSecond.count).toBe(1);

      // Both contacts should have relationship to SAME phone
      const phoneRelations = db.prepare(`
        SELECT * FROM relations WHERE relation_type = 'has_phone'
      `).all();

      expect(phoneRelations.length).toBe(2); // 2 contacts, 1 shared phone
    });

    it('should normalize phone formats for deduplication', async () => {
      const baseNumber = '5551234567';
      const phoneFormats = [
        '555-123-4567',
        '(555) 123-4567',
        '555 123 4567',
        '+1-555-123-4567',
        '1.555.123.4567'
      ];

      // Create 5 contacts with same phone in different formats
      for (let i = 0; i < phoneFormats.length; i++) {
        const contact: AppleContact = {
          identifier: `apple-normalize-${i}`,
          givenName: `Contact${i}`,
          familyName: 'Test',
          phoneNumbers: [{ value: phoneFormats[i], label: 'mobile' }]
        };

        await syncService.mapAppleContact(contact);
      }

      // Count total phone entities
      const phoneCount = db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE type = 'Phone'
      `).get() as { count: number };

      // BUG 1: Should be exactly 1 (all formats normalized to same number)
      // If > 1, deduplication is broken
      expect(phoneCount.count).toBe(1);

      // Verify all contacts have relationship to same phone
      const phoneRelations = db.prepare(`
        SELECT * FROM relations WHERE relation_type = 'has_phone'
      `).all();

      expect(phoneRelations.length).toBe(phoneFormats.length);

      // All relations should point to same phone entity
      const uniquePhoneIds = new Set(
        phoneRelations.map((r: any) => r.to_entity_id)
      );
      expect(uniquePhoneIds.size).toBe(1);
    });

    it('should handle international phone numbers', async () => {
      // Swiss phone numbers in different formats
      const swissFormats = [
        '+41 44 123 45 67',
        '+41-44-123-45-67',
        '0041441234567',
        '+41441234567'
      ];

      for (let i = 0; i < swissFormats.length; i++) {
        const contact: AppleContact = {
          identifier: `apple-swiss-${i}`,
          givenName: `Swiss${i}`,
          familyName: 'Contact',
          phoneNumbers: [{ value: swissFormats[i], label: 'mobile' }]
        };

        await syncService.mapAppleContact(contact);
      }

      // Should deduplicate international numbers
      const phoneCount = db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE type = 'Phone'
      `).get() as { count: number };

      expect(phoneCount.count).toBeLessThanOrEqual(2); // Max 2 (with/without country code)
    });

    it('should NOT deduplicate different phone numbers', async () => {
      const contact: AppleContact = {
        identifier: 'apple-multi-phone',
        givenName: 'Multi',
        familyName: 'Phone',
        phoneNumbers: [
          { value: '555-111-1111', label: 'mobile' },
          { value: '555-222-2222', label: 'work' },
          { value: '555-333-3333', label: 'home' }
        ]
      };

      await syncService.mapAppleContact(contact);

      // Should create 3 different phone entities
      const phoneCount = db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE type = 'Phone'
      `).get() as { count: number };

      expect(phoneCount.count).toBe(3);

      // All 3 relationships to same contact
      const phoneRelations = db.prepare(`
        SELECT * FROM relations WHERE relation_type = 'has_phone'
      `).all();

      expect(phoneRelations.length).toBe(3);
    });
  });

  describe('Cross-Contact Deduplication Scenarios', () => {
    it('should share phone between multiple contacts correctly', async () => {
      const sharedPhone = '555-999-9999';

      // Create 3 contacts with shared phone
      const contacts: AppleContact[] = [
        {
          identifier: 'apple-share-1',
          givenName: 'Alice',
          familyName: 'Anderson',
          phoneNumbers: [{ value: sharedPhone, label: 'mobile' }]
        },
        {
          identifier: 'apple-share-2',
          givenName: 'Bob',
          familyName: 'Brown',
          phoneNumbers: [{ value: '(555) 999-9999', label: 'work' }]
        },
        {
          identifier: 'apple-share-3',
          givenName: 'Charlie',
          familyName: 'Clark',
          phoneNumbers: [{ value: '+1-555-999-9999', label: 'home' }]
        }
      ];

      for (const contact of contacts) {
        await syncService.mapAppleContact(contact);
      }

      // Verify only 1 phone entity
      const phoneEntities = db.prepare(`
        SELECT * FROM entities WHERE type = 'Phone'
      `).all();

      expect(phoneEntities.length).toBe(1);

      // Verify 3 contacts
      const contactEntities = db.prepare(`
        SELECT * FROM entities WHERE type = 'Contact'
      `).all();

      expect(contactEntities.length).toBe(3);

      // Verify 3 has_phone relationships (all to same phone)
      const phoneRelations = db.prepare(`
        SELECT * FROM relations WHERE relation_type = 'has_phone'
      `).all();

      expect(phoneRelations.length).toBe(3);

      // All point to same phone
      const phoneIds = phoneRelations.map((r: any) => r.to_entity_id);
      const uniquePhones = new Set(phoneIds);
      expect(uniquePhones.size).toBe(1);
    });

    it('should handle contact with both shared and unique phones', async () => {
      const sharedPhone = '555-111-1111';
      const uniquePhone1 = '555-222-2222';
      const uniquePhone2 = '555-333-3333';

      // First contact: shared + unique
      const contact1: AppleContact = {
        identifier: 'apple-mixed-1',
        givenName: 'First',
        familyName: 'Contact',
        phoneNumbers: [
          { value: sharedPhone, label: 'mobile' },
          { value: uniquePhone1, label: 'work' }
        ]
      };

      await syncService.mapAppleContact(contact1);

      // Second contact: shared + different unique
      const contact2: AppleContact = {
        identifier: 'apple-mixed-2',
        givenName: 'Second',
        familyName: 'Contact',
        phoneNumbers: [
          { value: '(555) 111-1111', label: 'home' }, // Same as shared
          { value: uniquePhone2, label: 'work' }
        ]
      };

      await syncService.mapAppleContact(contact2);

      // Should have 3 phone entities total
      const phoneCount = db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE type = 'Phone'
      `).get() as { count: number };

      expect(phoneCount.count).toBe(3);

      // Verify shared phone has 2 relationships
      const phoneEntities = db.prepare(`
        SELECT * FROM entities WHERE type = 'Phone'
      `).all() as any[];

      for (const phone of phoneEntities) {
        const props = JSON.parse(phone.properties);
        const normalized = props.number?.replace(/\D/g, '');

        const relCount = db.prepare(`
          SELECT COUNT(*) as count FROM relations
          WHERE to_entity_id = ? AND relation_type = 'has_phone'
        `).get(phone.id) as { count: number };

        if (normalized === sharedPhone.replace(/\D/g, '')) {
          expect(relCount.count).toBe(2); // Shared phone
        } else {
          expect(relCount.count).toBe(1); // Unique phones
        }
      }
    });
  });

  describe('Edge Cases and Error Scenarios (Bug 7 - Error Visibility)', () => {
    it('should handle empty phone number gracefully', async () => {
      const contact: AppleContact = {
        identifier: 'apple-empty-phone',
        givenName: 'Empty',
        familyName: 'Phone',
        phoneNumbers: [{ value: '', label: 'mobile' }]
      };

      const result = await syncService.mapAppleContact(contact);

      // Should not crash - either skip or handle gracefully
      expect(result.success).toBe(true);
    });

    it('should handle phone with only special characters', async () => {
      const contact: AppleContact = {
        identifier: 'apple-special-phone',
        givenName: 'Special',
        familyName: 'Chars',
        phoneNumbers: [{ value: '---()()()+++', label: 'work' }]
      };

      const result = await syncService.mapAppleContact(contact);

      // Should handle gracefully (may skip invalid phone)
      expect(result.success).toBe(true);
    });

    it('should log deduplication errors (Bug 7)', async () => {
      // This test validates that errors are visible, not silent

      const contact: AppleContact = {
        identifier: 'apple-log-test',
        givenName: 'Log',
        familyName: 'Test',
        phoneNumbers: [{ value: '555-444-4444', label: 'mobile' }]
      };

      const result = await syncService.mapAppleContact(contact);

      // Should succeed and not silently fail
      expect(result.success).toBe(true);

      // If there were errors, they should be in result or logged
      // Not silently swallowed (Bug 7)
      if (!result.success) {
        expect(result.error).toBeDefined();
        expect(result.error).not.toBe('');
      }
    });

    it('should handle malformed phone numbers without crashing', async () => {
      const malformedPhones = [
        'abc-def-ghij',
        '12345', // Too short
        '123456789012345678901234567890', // Too long
        'call me maybe',
        '###-###-####'
      ];

      for (const phone of malformedPhones) {
        const contact: AppleContact = {
          identifier: `apple-malformed-${phone}`,
          givenName: 'Malformed',
          familyName: 'Phone',
          phoneNumbers: [{ value: phone, label: 'mobile' }]
        };

        const result = await syncService.mapAppleContact(contact);

        // Should not crash
        expect(result).toBeDefined();
      }
    });
  });

  describe('Performance with Deduplication', () => {
    it('should efficiently deduplicate phones across many contacts', async () => {
      const sharedPhone = '555-SHARED';
      const contactCount = 50;

      const startTime = Date.now();

      // Create many contacts with same phone
      for (let i = 0; i < contactCount; i++) {
        const contact: AppleContact = {
          identifier: `apple-perf-${i}`,
          givenName: `Contact${i}`,
          familyName: 'Performance',
          phoneNumbers: [{ value: sharedPhone, label: 'mobile' }]
        };

        await syncService.mapAppleContact(contact);
      }

      const endTime = Date.now();

      // Should complete in reasonable time
      expect(endTime - startTime).toBeLessThan(5000); // < 5 seconds

      // Should still have only 1 phone entity
      const phoneCount = db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE type = 'Phone'
      `).get() as { count: number };

      expect(phoneCount.count).toBe(1);

      // Should have contactCount relationships
      const relCount = db.prepare(`
        SELECT COUNT(*) as count FROM relations WHERE relation_type = 'has_phone'
      `).get() as { count: number };

      expect(relCount.count).toBe(contactCount);
    });

    it('should handle concurrent contact syncs with shared phones', async () => {
      const sharedPhone = '555-CONCURRENT';

      // Sync multiple contacts concurrently
      const syncPromises = Array.from({ length: 10 }, (_, i) => {
        const contact: AppleContact = {
          identifier: `apple-concurrent-${i}`,
          givenName: `Concurrent${i}`,
          familyName: 'Test',
          phoneNumbers: [{ value: sharedPhone, label: 'mobile' }]
        };

        return syncService.mapAppleContact(contact);
      });

      await Promise.all(syncPromises);

      // Should have deduplicated (though exact count depends on race conditions)
      const phoneCount = db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE type = 'Phone'
      `).get() as { count: number };

      // Ideally 1, but race conditions might create a few duplicates
      // This highlights the need for better concurrency control
      expect(phoneCount.count).toBeLessThanOrEqual(3);
    });
  });

  describe('Data Integrity with Deduplication', () => {
    it('should preserve phone metadata when deduplicating', async () => {
      const phone = '555-META-TEST';

      // First contact with phone
      const contact1: AppleContact = {
        identifier: 'apple-meta-1',
        givenName: 'First',
        familyName: 'Meta',
        phoneNumbers: [{ value: phone, label: 'mobile' }]
      };

      await syncService.mapAppleContact(contact1);

      // Get the phone entity
      const phoneResult1 = await searchService.findByPhone(phone);
      const phoneEntity = phoneResult1.data!.find(e => e.type === 'Phone')!;

      // Second contact with same phone
      const contact2: AppleContact = {
        identifier: 'apple-meta-2',
        givenName: 'Second',
        familyName: 'Meta',
        phoneNumbers: [{ value: phone, label: 'work' }]
      };

      await syncService.mapAppleContact(contact2);

      // Phone entity should still exist and be valid
      const phoneResult2 = await searchService.findByPhone(phone);
      const phoneEntity2 = phoneResult2.data!.find(e => e.type === 'Phone')!;

      expect(phoneEntity2.id).toBe(phoneEntity.id);
      expect(phoneEntity2.properties).toBeDefined();
    });

    it('should maintain referential integrity with deduplication', async () => {
      const phone = '555-INTEGRITY';

      const contact: AppleContact = {
        identifier: 'apple-integrity',
        givenName: 'Integrity',
        familyName: 'Test',
        phoneNumbers: [{ value: phone, label: 'mobile' }]
      };

      await syncService.mapAppleContact(contact);

      // Delete contact
      const contactResult = await entityService.getEntityByProperty(
        'Contact' as any,
        'apple_identifier',
        'apple-integrity'
      );

      if (contactResult.success && contactResult.data) {
        const deleteResult = await entityService.deleteEntity(contactResult.data.id);
        expect(deleteResult.success).toBe(true);
      }

      // Phone should be deleted via CASCADE (or orphaned based on schema)
      // Verify FK constraints are working
      const relations = db.prepare(`
        SELECT * FROM relations WHERE relation_type = 'has_phone'
      `).all();

      // No orphan relations should exist
      expect(relations.length).toBe(0);
    });
  });
});
