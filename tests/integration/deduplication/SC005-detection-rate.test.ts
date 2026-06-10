/**
 * SC-005 Detection Rate Integration Test
 *
 * Validates that hash-based deduplication achieves 100% exact match
 * detection rate for identical contacts. This ensures that contacts
 * with the same normalized email/phone are always detected as duplicates.
 *
 * Success Criteria (SC-005):
 * - 100% detection rate for contacts with identical email
 * - 100% detection rate for contacts with identical phone
 * - 100% detection rate for contacts with identical email+phone
 * - Detection within O(1) time complexity (verified via hash lookup)
 *
 * @see specs/009-dedup-improvements/spec.md - SC-005
 * @see specs/009-dedup-improvements/contracts/test-contracts.ts
 */

import { describe, it, expect, beforeAll, vi, afterAll } from 'vitest';
// Unmock better-sqlite3 for real database
vi.unmock('better-sqlite3');
import Database from 'better-sqlite3';
import { DedupeKeyService } from '../../../src/services/kg/workflows/deduplication/DedupeKeyService';
import { v4 as uuidv4 } from 'uuid';

describe('SC-005: Detection Rate Test', () => {
  let db: Database.Database;
  let mockDbService: {
    isConnected: () => boolean;
    initialize: () => Promise<void>;
    dbGet: () => Promise<{ '1': number }>;
    prepare: (sql: string) => unknown;
    db: Database.Database;
  };
  let service: DedupeKeyService;
  const testEntityIds: string[] = [];

  beforeAll(async () => {
    // Create in-memory database
    db = new Database(':memory:');

    // Create required tables with indexes
    db.exec(`
      CREATE TABLE IF NOT EXISTS entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT,
        properties TEXT,
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'test',
        embedding BLOB,
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        created_by TEXT DEFAULT '',
        updated_by TEXT DEFAULT ''
      );

      CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
      CREATE INDEX IF NOT EXISTS idx_entities_current ON entities(is_current);

      -- Dedupe key indexes for O(1) lookup
      CREATE INDEX IF NOT EXISTS idx_entities_dedupe_primary_key
      ON entities((json_extract(properties, '$.dedupe_keys.primary_key')))
      WHERE type = 'Contact' AND json_extract(properties, '$.dedupe_keys.primary_key') IS NOT NULL;
    `);

    // Create mock database service
    mockDbService = {
      isConnected: () => true,
      initialize: async () => {},
      dbGet: async () => ({ '1': 1 }),
      prepare: (sql: string) => db.prepare(sql),
      db: db,
    };

    service = new DedupeKeyService(mockDbService);
    await service.initialize();
  });

  afterAll(() => {
    // Clean up test entities
    for (const id of testEntityIds) {
      db.prepare('DELETE FROM entities WHERE id = ?').run(id);
    }
    db.close();
  });

  /**
   * Helper to insert a contact with dedupe keys
   */
  function insertContactWithDedupeKeys(
    email: string,
    phone: string,
    name: string = 'Test Contact'
  ): string {
    const id = uuidv4();
    const keysResult = service.generateKeys({
      primaryEmail: email,
      primaryPhone: phone,
      allEmails: email ? [email] : [],
      allPhones: phone ? [phone] : [],
    });

    const properties = {
      email,
      phone,
      first_name: name.split(' ')[0],
      last_name: name.split(' ')[1] || '',
      dedupe_keys: keysResult.data,
    };

    const now = new Date().toISOString();
    db.prepare(
      `
      INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
      VALUES (?, 'Contact', ?, ?, 1, ?, ?)
    `
    ).run(id, name, JSON.stringify(properties), now, now);

    testEntityIds.push(id);
    return id;
  }

  describe('Primary Key Detection (Email + Phone)', () => {
    it('should achieve 100% detection for contacts with identical email+phone', async () => {
      const email = 'detect-primary@example.com';
      const phone = '+15551111111';

      // Create the first contact
      const firstContactId = insertContactWithDedupeKeys(
        email,
        phone,
        'First Contact'
      );

      // Generate keys for the "incoming" contact
      const keysResult = service.generateKeys({
        primaryEmail: email,
        primaryPhone: phone,
        allEmails: [email],
        allPhones: [phone],
      });

      expect(keysResult.success).toBe(true);
      expect(keysResult.data!.primary_key).not.toBe('');

      // Find matches - should detect the existing contact
      const matchResult = await service.findMatches({
        keys: keysResult.data!,
        excludeEntityId: undefined,
      });

      expect(matchResult.success).toBe(true);
      expect(matchResult.data!.matchType).toBe('exact');
      expect(matchResult.data!.matchedEntityIds).toContain(firstContactId);
      expect(matchResult.data!.confidence).toBe(1.0);
    });

    it('should detect all duplicates when multiple contacts share same email+phone', async () => {
      const email = 'multi-dup@example.com';
      const phone = '+15552222222';

      // Create multiple contacts with same identifiers
      const contactIds = [
        insertContactWithDedupeKeys(email, phone, 'Dup Contact 1'),
        insertContactWithDedupeKeys(email, phone, 'Dup Contact 2'),
        insertContactWithDedupeKeys(email, phone, 'Dup Contact 3'),
      ];

      const keysResult = service.generateKeys({
        primaryEmail: email,
        primaryPhone: phone,
      });

      const matchResult = await service.findMatches({ keys: keysResult.data! });

      expect(matchResult.success).toBe(true);
      expect(matchResult.data!.matchType).toBe('exact');
      expect(matchResult.data!.matchedEntityIds.length).toBe(3);

      // All three contacts should be found
      contactIds.forEach((id) => {
        expect(matchResult.data!.matchedEntityIds).toContain(id);
      });
    });
  });

  describe('Email Key Detection', () => {
    it('should achieve 100% detection for contacts with identical email', async () => {
      const email = 'email-only-detect@example.com';
      const phone = '+15553333333';

      const contactId = insertContactWithDedupeKeys(
        email,
        phone,
        'Email Match'
      );

      // Search with matching email but different phone (email-only match)
      const keysResult = service.generateKeys({
        primaryEmail: email,
        primaryPhone: '+19999999999', // Different phone
        allEmails: [email],
        allPhones: ['+19999999999'],
      });

      // Find by email key directly
      const emailMatches = service.findMatchesByEmailKey(
        keysResult.data!.email_keys[0]
      );

      expect(emailMatches.length).toBeGreaterThan(0);
      expect(emailMatches).toContain(contactId);
    });

    it('should detect contacts via any email in their collection', async () => {
      const id = uuidv4();
      const emails = ['primary@company.com', 'secondary@personal.com'];

      const keysResult = service.generateKeys({
        primaryEmail: emails[0],
        allEmails: emails,
      });

      const properties = {
        emails,
        dedupe_keys: keysResult.data,
      };

      const now = new Date().toISOString();
      db.prepare(
        `
        INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
        VALUES (?, 'Contact', ?, ?, 1, ?, ?)
      `
      ).run(id, 'Multi Email', JSON.stringify(properties), now, now);
      testEntityIds.push(id);

      // Search by secondary email
      const searchKeys = service.generateKeys({
        primaryEmail: 'secondary@personal.com',
        allEmails: ['secondary@personal.com'],
      });

      const matches = service.findMatchesByEmailKey(
        searchKeys.data!.email_keys[0]
      );
      expect(matches).toContain(id);
    });
  });

  describe('Phone Key Detection', () => {
    it('should achieve 100% detection for contacts with identical phone', async () => {
      const email = 'phone-detect@example.com';
      const phone = '+15554444444';

      const contactId = insertContactWithDedupeKeys(
        email,
        phone,
        'Phone Match'
      );

      const keysResult = service.generateKeys({
        primaryPhone: phone,
        allPhones: [phone],
      });

      const phoneMatches = service.findMatchesByPhoneKey(
        keysResult.data!.phone_keys[0]
      );

      expect(phoneMatches.length).toBeGreaterThan(0);
      expect(phoneMatches).toContain(contactId);
    });
  });

  describe('Normalization Consistency', () => {
    it('should detect duplicates regardless of email case variations', async () => {
      const baseEmail = 'CaseSensitive@Example.COM';
      const normalizedEmail = 'casesensitive@example.com';
      const phone = '+15555555555';

      // Insert with one case
      const contactId = insertContactWithDedupeKeys(
        baseEmail,
        phone,
        'Case Test'
      );

      // Search with different case
      const keysResult = service.generateKeys({
        primaryEmail: normalizedEmail,
        primaryPhone: phone,
      });

      const matchResult = await service.findMatches({ keys: keysResult.data! });

      expect(matchResult.success).toBe(true);
      expect(matchResult.data!.matchedEntityIds).toContain(contactId);
    });

    it('should detect duplicates regardless of phone format variations', async () => {
      // Swiss phone number formats
      const basePhone = '+41791234567';
      const email = 'swiss-phone@example.com';

      const contactId = insertContactWithDedupeKeys(
        email,
        basePhone,
        'Swiss Contact'
      );

      // Search with different format (local format)
      const keysResult = service.generateKeys({
        primaryEmail: email,
        primaryPhone: '0791234567', // Local format
      });

      const matchResult = await service.findMatches({ keys: keysResult.data! });

      expect(matchResult.success).toBe(true);
      // Should find the contact via primary key match (same normalized values)
      expect(matchResult.data!.matchedEntityIds).toContain(contactId);
    });
  });

  describe('Self-Exclusion', () => {
    it('should exclude specified entity from results', async () => {
      const email = 'self-exclude@example.com';
      const phone = '+15556666666';

      const contactId = insertContactWithDedupeKeys(
        email,
        phone,
        'Self Exclude'
      );

      const keysResult = service.generateKeys({
        primaryEmail: email,
        primaryPhone: phone,
      });

      // Search excluding self
      const matchResult = await service.findMatches({
        keys: keysResult.data!,
        excludeEntityId: contactId,
      });

      expect(matchResult.success).toBe(true);
      expect(matchResult.data!.matchedEntityIds).not.toContain(contactId);
    });
  });

  describe('Detection Rate Statistics', () => {
    it('should achieve 100% detection rate across test dataset', async () => {
      const testCases = 50;
      let detected = 0;

      for (let i = 0; i < testCases; i++) {
        const email = `stat-test-${i}@example.com`;
        const phone = `+1555700${String(i).padStart(4, '0')}`;

        // Insert contact
        const contactId = insertContactWithDedupeKeys(
          email,
          phone,
          `Stat Test ${i}`
        );

        // Verify detection
        const keysResult = service.generateKeys({
          primaryEmail: email,
          primaryPhone: phone,
        });

        const matchResult = await service.findMatches({
          keys: keysResult.data!,
        });

        if (
          matchResult.success &&
          matchResult.data!.matchedEntityIds.includes(contactId)
        ) {
          detected++;
        }
      }

      const detectionRate = (detected / testCases) * 100;
      expect(detectionRate).toBe(100);
    });
  });
});
