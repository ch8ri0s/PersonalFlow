/**
 * Integration tests for DedupeKeyService hash lookup performance
 *
 * Tests O(1) lookup performance with real database operations.
 * Verifies that hash-based deduplication meets performance requirements.
 *
 * @see T018 in specs/008-golden-record-hash/tasks.md
 */

// IMPORTANT: Unmock better-sqlite3 BEFORE any imports to use real database
import {
  vi,
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
} from 'vitest';
vi.unmock('better-sqlite3');
import Database from 'better-sqlite3';
import { DedupeKeyService } from '../../src/services/kg/workflows/deduplication/DedupeKeyService';
import { v4 as uuidv4 } from 'uuid';

describe('DedupeKeyService Integration', () => {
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

  beforeAll(() => {
    // Create in-memory database
    db = new Database(':memory:');

    // Create required tables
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

      -- Create the dedupe key index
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
  });

  afterAll(() => {
    // Clean up test entities
    if (testEntityIds.length > 0) {
      const placeholders = testEntityIds.map(() => '?').join(', ');
      db.prepare(`DELETE FROM entities WHERE id IN (${placeholders})`).run(
        ...testEntityIds
      );
    }
    db.close();
  });

  beforeEach(async () => {
    await service.initialize();
  });

  /**
   * Helper to create a test contact with dedupe keys
   */
  function createTestContact(email: string, phone: string): string {
    const id = uuidv4();
    const now = new Date().toISOString();

    // Generate dedupe keys
    const keysResult = service.generateKeys({
      primaryEmail: email,
      primaryPhone: phone,
      allEmails: [email],
      allPhones: [phone],
    });

    const properties = {
      email,
      phone,
      dedupe_keys: keysResult.data,
    };

    db.prepare(
      `
      INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
    ).run(
      id,
      'Contact',
      `Test Contact ${id.slice(0, 8)}`,
      JSON.stringify(properties),
      1.0,
      'test',
      1,
      now,
      now
    );

    testEntityIds.push(id);
    return id;
  }

  /**
   * Helper to create multiple test contacts
   */
  function createTestContacts(
    count: number,
    emailPrefix: string = 'user'
  ): string[] {
    const ids: string[] = [];

    for (let i = 0; i < count; i++) {
      const id = createTestContact(
        `${emailPrefix}${i}@example.com`,
        `+4179${String(i).padStart(7, '0')}`
      );
      ids.push(id);
    }

    return ids;
  }

  // ==========================================================================
  // T018: Integration test for hash lookup performance (<100ms)
  // ==========================================================================

  describe('Hash lookup performance', () => {
    it('should find exact match in under 100ms', async () => {
      // Create a contact with known dedupe keys
      const email = 'performance-test@example.com';
      const phone = '+41791234567';
      const entityId = createTestContact(email, phone);

      // Generate keys to search for
      const searchKeys = service.generateKeys({
        primaryEmail: email,
        primaryPhone: phone,
      });

      // Measure lookup time
      const startTime = performance.now();
      const result = await service.findMatches({
        keys: searchKeys.data!,
        excludeEntityId: undefined,
      });
      const endTime = performance.now();
      const lookupTime = endTime - startTime;

      expect(result.success).toBe(true);
      expect(result.data!.matchType).toBe('exact');
      expect(result.data!.matchedEntityIds).toContain(entityId);
      expect(lookupTime).toBeLessThan(100);

      console.log(`Exact match lookup time: ${lookupTime.toFixed(2)}ms`);
    });

    it('should perform lookup in under 100ms with 100 contacts', async () => {
      // Create 100 contacts
      createTestContacts(100, 'bulk');

      // Generate keys for a new contact that matches one of the existing ones
      const searchEmail = 'bulk50@example.com';
      const searchPhone = '+41790000050';
      const searchKeys = service.generateKeys({
        primaryEmail: searchEmail,
        primaryPhone: searchPhone,
      });

      // Measure lookup time
      const startTime = performance.now();
      const result = await service.findMatches({
        keys: searchKeys.data!,
      });
      const endTime = performance.now();
      const lookupTime = endTime - startTime;

      expect(result.success).toBe(true);
      expect(result.data!.matchType).toBe('exact');
      expect(result.data!.matchedEntityIds.length).toBeGreaterThan(0);
      expect(lookupTime).toBeLessThan(100);

      console.log(`Lookup time with 100 contacts: ${lookupTime.toFixed(2)}ms`);
    });

    it('should return no match quickly when no duplicates exist', async () => {
      // Generate keys for a non-existent contact
      const searchKeys = service.generateKeys({
        primaryEmail: 'unique-nonexistent@example.com',
        primaryPhone: '+41799999999',
      });

      // Measure lookup time
      const startTime = performance.now();
      const result = await service.findMatches({
        keys: searchKeys.data!,
      });
      const endTime = performance.now();
      const lookupTime = endTime - startTime;

      expect(result.success).toBe(true);
      expect(result.data!.matchType).toBe('none');
      expect(result.data!.matchedEntityIds).toHaveLength(0);
      expect(lookupTime).toBeLessThan(100);

      console.log(`No-match lookup time: ${lookupTime.toFixed(2)}ms`);
    });
  });

  // ==========================================================================
  // Partial match tests
  // ==========================================================================

  describe('Partial match detection', () => {
    it('should find email-only match when phone differs', async () => {
      const email = 'partial-email@example.com';
      const phone1 = '+41791111111';
      const phone2 = '+41792222222';

      // Create contact with phone1
      const entityId = createTestContact(email, phone1);

      // Search with same email but different phone
      const searchKeys = service.generateKeys({
        primaryEmail: email,
        primaryPhone: phone2,
        allEmails: [email],
        allPhones: [phone2],
      });

      const result = await service.findMatches({
        keys: searchKeys.data!,
      });

      expect(result.success).toBe(true);
      expect(result.data!.matchType).toBe('email_only');
      expect(result.data!.matchedEntityIds).toContain(entityId);
      expect(result.data!.confidence).toBe(0.8);
    });

    it('should find phone-only match when email differs', async () => {
      const email1 = 'phone-match-1@example.com';
      const email2 = 'phone-match-2@example.com';
      const phone = '+41793333333';

      // Create contact with email1
      const entityId = createTestContact(email1, phone);

      // Search with different email but same phone
      const searchKeys = service.generateKeys({
        primaryEmail: email2,
        primaryPhone: phone,
        allEmails: [email2],
        allPhones: [phone],
      });

      const result = await service.findMatches({
        keys: searchKeys.data!,
      });

      expect(result.success).toBe(true);
      expect(result.data!.matchType).toBe('phone_only');
      expect(result.data!.matchedEntityIds).toContain(entityId);
      expect(result.data!.confidence).toBe(0.8);
    });
  });

  // ==========================================================================
  // generateAndSaveKeys tests
  // ==========================================================================

  describe('generateAndSaveKeys', () => {
    it('should generate and save keys to an entity', async () => {
      // Create a contact without dedupe keys
      const id = uuidv4();
      const now = new Date().toISOString();
      const email = 'save-keys@example.com';
      const phone = '+41794444444';

      db.prepare(
        `
        INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      ).run(
        id,
        'Contact',
        'Save Keys Test',
        JSON.stringify({ email, phone }),
        1.0,
        'test',
        1,
        now,
        now
      );

      testEntityIds.push(id);

      // Verify no keys exist
      let hasKeysResult = await service.hasKeys(id);
      expect(hasKeysResult.success).toBe(true);
      expect(hasKeysResult.data).toBe(false);

      // Generate and save keys
      const saveResult = await service.generateAndSaveKeys(id);
      expect(saveResult.success).toBe(true);
      expect(saveResult.data).toBeDefined();
      expect(saveResult.data!.primary_key).toHaveLength(16);

      // Verify keys now exist
      hasKeysResult = await service.hasKeys(id);
      expect(hasKeysResult.success).toBe(true);
      expect(hasKeysResult.data).toBe(true);

      // Verify the contact can be found by its keys
      const findResult = await service.findMatches({
        keys: saveResult.data!,
        excludeEntityId: undefined,
      });

      expect(findResult.success).toBe(true);
      expect(findResult.data!.matchedEntityIds).toContain(id);
    });

    it('should return 404 for non-existent entity', async () => {
      const result = await service.generateAndSaveKeys('nonexistent-uuid');

      expect(result.success).toBe(false);
      expect(result.code).toBe(404);
    });
  });

  // ==========================================================================
  // T018b: Concurrent hash key regeneration tests (FR-012)
  // ==========================================================================

  describe('Concurrent hash key regeneration', () => {
    it('should handle concurrent generateAndSaveKeys calls without data corruption', async () => {
      // Create a contact without dedupe keys
      const id = uuidv4();
      const now = new Date().toISOString();
      const email = 'concurrent-test@example.com';
      const phone = '+41797777777';

      db.prepare(
        `
        INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      ).run(
        id,
        'Contact',
        'Concurrent Test',
        JSON.stringify({ email, phone }),
        1.0,
        'test',
        1,
        now,
        now
      );

      testEntityIds.push(id);

      // Launch two concurrent generateAndSaveKeys operations
      const [result1, result2] = await Promise.all([
        service.generateAndSaveKeys(id),
        service.generateAndSaveKeys(id),
      ]);

      // Both should succeed (SQLite serializes writes)
      expect(result1.success).toBe(true);
      expect(result2.success).toBe(true);

      // Both should have generated the same keys (deterministic hashing)
      expect(result1.data!.primary_key).toBe(result2.data!.primary_key);
      expect(result1.data!.email_keys).toEqual(result2.data!.email_keys);
      expect(result1.data!.phone_keys).toEqual(result2.data!.phone_keys);

      // Verify the entity has valid keys
      const hasKeysResult = await service.hasKeys(id);
      expect(hasKeysResult.success).toBe(true);
      expect(hasKeysResult.data).toBe(true);

      // Verify the keys are findable
      const findResult = await service.findMatches({
        keys: result1.data!,
      });
      expect(findResult.success).toBe(true);
      expect(findResult.data!.matchedEntityIds).toContain(id);

      console.log(
        'Concurrent key generation completed without data corruption'
      );
    });

    it('should handle concurrent regenerateKeys calls during email update', async () => {
      // Create a contact with initial dedupe keys
      const id = uuidv4();
      const now = new Date().toISOString();
      const email = 'regen-concurrent@example.com';
      const phone = '+41798888888';

      db.prepare(
        `
        INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      ).run(
        id,
        'Contact',
        'Regen Concurrent Test',
        JSON.stringify({ email, phone }),
        1.0,
        'test',
        1,
        now,
        now
      );

      testEntityIds.push(id);

      // First generate initial keys
      const initialResult = await service.generateAndSaveKeys(id);
      expect(initialResult.success).toBe(true);

      // Launch multiple concurrent regenerateKeys operations (simulating concurrent updates)
      const results = await Promise.all([
        service.regenerateKeys(id),
        service.regenerateKeys(id),
        service.regenerateKeys(id),
      ]);

      // All should succeed
      for (const result of results) {
        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();
      }

      // All should have the same keys (same input data)
      const firstKeys = results[0].data!;
      for (const result of results) {
        expect(result.data!.primary_key).toBe(firstKeys.primary_key);
      }

      // Verify entity integrity
      const hasKeysResult = await service.hasKeys(id);
      expect(hasKeysResult.success).toBe(true);
      expect(hasKeysResult.data).toBe(true);

      console.log(
        'Concurrent regenerateKeys completed without data corruption'
      );
    });

    it('should maintain data integrity under rapid successive updates', async () => {
      // Create a contact
      const id = uuidv4();
      const now = new Date().toISOString();
      const email = 'rapid-update@example.com';
      const phone = '+41799999999';

      db.prepare(
        `
        INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      ).run(
        id,
        'Contact',
        'Rapid Update Test',
        JSON.stringify({ email, phone }),
        1.0,
        'test',
        1,
        now,
        now
      );

      testEntityIds.push(id);

      // Perform 10 rapid successive key generations
      const startTime = performance.now();
      const promises = [];
      for (let i = 0; i < 10; i++) {
        promises.push(service.generateAndSaveKeys(id));
      }

      const results = await Promise.all(promises);
      const endTime = performance.now();

      // All should succeed
      const successCount = results.filter((r) => r.success).length;
      expect(successCount).toBe(10);

      // Should complete in reasonable time (< 1 second for 10 operations)
      const totalTime = endTime - startTime;
      expect(totalTime).toBeLessThan(1000);

      // Final state should be consistent
      const finalCheck = await service.hasKeys(id);
      expect(finalCheck.success).toBe(true);
      expect(finalCheck.data).toBe(true);

      console.log(
        `Rapid successive updates: ${successCount}/10 succeeded in ${totalTime.toFixed(2)}ms`
      );
    });
  });

  // ==========================================================================
  // Cross-source deduplication tests (preview of User Story 3)
  // ==========================================================================

  describe('Cross-source matching', () => {
    it('should match same person from different sources via email', async () => {
      const sharedEmail = 'cross-source@example.com';

      // Create contact from "LinkedIn" source
      const linkedinId = createTestContact(sharedEmail, '+41795555555');

      // Simulate import from "CSV" source with same email, different phone
      const csvKeys = service.generateKeys({
        primaryEmail: sharedEmail,
        primaryPhone: '+41796666666',
        allEmails: [sharedEmail],
        allPhones: ['+41796666666'],
      });

      const result = await service.findMatches({
        keys: csvKeys.data!,
      });

      expect(result.success).toBe(true);
      expect(result.data!.matchType).toBe('email_only');
      expect(result.data!.matchedEntityIds).toContain(linkedinId);
    });
  });

  // ==========================================================================
  // T043: Batch migration tests
  // ==========================================================================

  describe('Batch migration', () => {
    it('should migrate existing contacts without dedupe keys', async () => {
      // Create contacts without dedupe keys
      const now = new Date().toISOString();
      const contactsWithoutKeys: string[] = [];

      for (let i = 0; i < 5; i++) {
        const id = uuidv4();
        const email = `migrate-test-${i}@example.com`;
        const phone = `+4179000000${i}`;

        db.prepare(
          `
          INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `
        ).run(
          id,
          'Contact',
          `Migration Test ${i}`,
          JSON.stringify({ email, phone }),
          1.0,
          'test',
          1,
          now,
          now
        );

        contactsWithoutKeys.push(id);
        testEntityIds.push(id);
      }

      // Verify none have keys
      for (const id of contactsWithoutKeys) {
        const hasKeys = await service.hasKeys(id);
        expect(hasKeys.data).toBe(false);
      }

      // Run migration
      const result = await service.migrateExistingContacts(10);

      expect(result.success).toBe(true);
      expect(result.data!.processed).toBeGreaterThanOrEqual(5);
      expect(result.data!.failed).toBe(0);

      // Verify all now have keys
      for (const id of contactsWithoutKeys) {
        const hasKeys = await service.hasKeys(id);
        expect(hasKeys.data).toBe(true);
      }
    });

    it('should skip contacts that already have dedupe keys', async () => {
      // Create a contact with existing keys
      const id = uuidv4();
      const now = new Date().toISOString();
      const email = 'already-has-keys@example.com';
      const phone = '+41791112233';

      db.prepare(
        `
        INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      ).run(
        id,
        'Contact',
        'Already Has Keys',
        JSON.stringify({ email, phone }),
        1.0,
        'test',
        1,
        now,
        now
      );

      testEntityIds.push(id);

      // Generate keys first
      const genResult = await service.generateAndSaveKeys(id);
      expect(genResult.success).toBe(true);

      // Run migration - contact with keys should not be included in the batch at all
      // (Migration only queries contacts WITHOUT keys, so this contact won't even be fetched)
      const result = await service.migrateExistingContacts(10);

      expect(result.success).toBe(true);
      // The contact with existing keys was not in the batch, so processed count won't include it
      // This confirms the optimization: only contacts without keys are processed
      expect(result.data!.failed).toBe(0);

      // Verify the contact still has its keys (untouched)
      const hasKeys = await service.hasKeys(id);
      expect(hasKeys.data).toBe(true);
    });

    it('should handle empty database gracefully', async () => {
      // Migration on empty/already-migrated data
      const result = await service.migrateExistingContacts(10);

      expect(result.success).toBe(true);
      expect(result.data!.processed).toBeGreaterThanOrEqual(0);
      expect(result.data!.failed).toBe(0);
    });
  });

  // ==========================================================================
  // SC-003: Review queue reduction metric validation
  // ==========================================================================

  describe('SC-003: Review Queue Reduction Metric', () => {
    it('should reduce manual review items by at least 50% when ≥50% of duplicates are exact matches', async () => {
      /**
       * SC-003: For imports where ≥50% of duplicates are exact matches (identical normalized email+phone),
       * the duplicate review queue contains only fuzzy matches, reducing manual review items by at least 50%.
       *
       * Test setup:
       * - Create 60 contacts forming 30 exact-match pairs (same email+phone)
       * - Create 40 contacts forming 20 fuzzy-match pairs (similar names only, different email/phone)
       * - Total: 50 duplicate pairs, 60% are exact matches
       *
       * Expected outcome:
       * - Hash-based deduplication identifies all 30 exact-match pairs
       * - Review queue contains only ~20 fuzzy-match pairs
       * - Review reduction = (50 - 20) / 50 = 60% >= 50%
       */

      const now = new Date().toISOString();
      const exactMatchPairs = 30;
      const fuzzyMatchPairs = 20;
      const createdIds: string[] = [];

      // Create exact-match pairs (same email+phone, different IDs)
      // These should be detected by hash keys and NOT require manual review
      for (let i = 0; i < exactMatchPairs; i++) {
        const sharedEmail = `exact-pair-${i}@example.com`;
        const sharedPhone = `+4179100${String(i).padStart(4, '0')}`;

        // First contact in pair
        const id1 = uuidv4();
        const keys1 = service.generateKeys({
          primaryEmail: sharedEmail,
          primaryPhone: sharedPhone,
          allEmails: [sharedEmail],
          allPhones: [sharedPhone],
        });

        db.prepare(
          `
          INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `
        ).run(
          id1,
          'Contact',
          `Exact Match ${i} A`,
          JSON.stringify({
            email: sharedEmail,
            phone: sharedPhone,
            dedupe_keys: keys1.data,
          }),
          1.0,
          'linkedin',
          1,
          now,
          now
        );
        createdIds.push(id1);
        testEntityIds.push(id1);

        // Second contact in pair (same email+phone = exact match)
        const id2 = uuidv4();
        const keys2 = service.generateKeys({
          primaryEmail: sharedEmail,
          primaryPhone: sharedPhone,
          allEmails: [sharedEmail],
          allPhones: [sharedPhone],
        });

        db.prepare(
          `
          INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `
        ).run(
          id2,
          'Contact',
          `Exact Match ${i} B`,
          JSON.stringify({
            email: sharedEmail,
            phone: sharedPhone,
            dedupe_keys: keys2.data,
          }),
          1.0,
          'csv',
          1,
          now,
          now
        );
        createdIds.push(id2);
        testEntityIds.push(id2);
      }

      // Create fuzzy-match pairs (different email+phone, would need manual review)
      // These simulate contacts that share similar names but different contact info
      for (let i = 0; i < fuzzyMatchPairs; i++) {
        // First contact in fuzzy pair
        const id1 = uuidv4();
        const email1 = `fuzzy-a-${i}@example.com`;
        const phone1 = `+4179200${String(i).padStart(4, '0')}`;
        const keys1 = service.generateKeys({
          primaryEmail: email1,
          primaryPhone: phone1,
          allEmails: [email1],
          allPhones: [phone1],
        });

        db.prepare(
          `
          INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `
        ).run(
          id1,
          'Contact',
          `John Smith ${i}`, // Similar name pattern
          JSON.stringify({
            email: email1,
            phone: phone1,
            dedupe_keys: keys1.data,
          }),
          1.0,
          'manual',
          1,
          now,
          now
        );
        createdIds.push(id1);
        testEntityIds.push(id1);

        // Second contact in fuzzy pair (different email+phone, similar name)
        const id2 = uuidv4();
        const email2 = `fuzzy-b-${i}@different.com`;
        const phone2 = `+4179300${String(i).padStart(4, '0')}`;
        const keys2 = service.generateKeys({
          primaryEmail: email2,
          primaryPhone: phone2,
          allEmails: [email2],
          allPhones: [phone2],
        });

        db.prepare(
          `
          INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `
        ).run(
          id2,
          'Contact',
          `Jon Smyth ${i}`, // Similar but not identical name
          JSON.stringify({
            email: email2,
            phone: phone2,
            dedupe_keys: keys2.data,
          }),
          1.0,
          'email_sync',
          1,
          now,
          now
        );
        createdIds.push(id2);
        testEntityIds.push(id2);
      }

      // Now verify exact match detection
      // For each exact-match pair, the hash key lookup should find the match
      let exactMatchesDetected = 0;

      for (let i = 0; i < exactMatchPairs; i++) {
        const testEmail = `exact-pair-${i}@example.com`;
        const testPhone = `+4179100${String(i).padStart(4, '0')}`;

        const searchKeys = service.generateKeys({
          primaryEmail: testEmail,
          primaryPhone: testPhone,
          allEmails: [testEmail],
          allPhones: [testPhone],
        });

        const result = await service.findMatches({
          keys: searchKeys.data!,
        });

        if (result.success && result.data!.matchType === 'exact') {
          // Found both contacts in the pair (or at least 2 matches)
          if (result.data!.matchedEntityIds.length >= 2) {
            exactMatchesDetected++;
          }
        }
      }

      // Verify fuzzy pairs are NOT detected as exact matches
      let fuzzyPairsNotExact = 0;

      for (let i = 0; i < fuzzyMatchPairs; i++) {
        const testEmail = `fuzzy-a-${i}@example.com`;
        const testPhone = `+4179200${String(i).padStart(4, '0')}`;

        const searchKeys = service.generateKeys({
          primaryEmail: testEmail,
          primaryPhone: testPhone,
          allEmails: [testEmail],
          allPhones: [testPhone],
        });

        const result = await service.findMatches({
          keys: searchKeys.data!,
        });

        // This should find the contact itself but NOT the fuzzy pair partner
        // (since they have different email+phone)
        if (result.success) {
          // matchedEntityIds should contain only 1 entity (itself)
          // The fuzzy pair partner has different keys and won't match
          const matchCount = result.data!.matchedEntityIds.length;
          if (matchCount === 1) {
            fuzzyPairsNotExact++;
          }
        }
      }

      // Calculate metrics
      const totalDuplicatePairs = exactMatchPairs + fuzzyMatchPairs; // 50
      const exactMatchesAutoResolved = exactMatchesDetected; // Should be 30
      const manualReviewRequired = fuzzyPairsNotExact; // Should be ~20

      // Review reduction formula: (total - manual_review) / total
      const reviewReduction =
        (totalDuplicatePairs - manualReviewRequired) / totalDuplicatePairs;

      console.log('SC-003 Metrics:');
      console.log(`  Total duplicate pairs: ${totalDuplicatePairs}`);
      console.log(
        `  Exact matches detected (auto-resolved): ${exactMatchesAutoResolved}`
      );
      console.log(
        `  Fuzzy pairs requiring manual review: ${manualReviewRequired}`
      );
      console.log(`  Review reduction: ${(reviewReduction * 100).toFixed(1)}%`);

      // Assertions
      expect(exactMatchesDetected).toBe(exactMatchPairs); // All 30 exact pairs detected
      expect(fuzzyPairsNotExact).toBe(fuzzyMatchPairs); // All 20 fuzzy pairs require review
      expect(reviewReduction).toBeGreaterThanOrEqual(0.5); // At least 50% reduction

      console.log('SC-003 PASSED: Review queue reduction >= 50%');
    });
  });

  // ==========================================================================
  // T048: Performance test - 1000 contacts with 10% duplicates
  // ==========================================================================

  describe('Performance with 1000 contacts', () => {
    it('should process 1000 contacts with 10% duplicates in under 5 seconds', async () => {
      const contactCount = 1000;
      const duplicateRate = 0.1; // 10% duplicates
      const duplicateCount = Math.floor(contactCount * duplicateRate);

      // Create 1000 contacts with 10% duplicates
      const now = new Date().toISOString();
      const createdIds: string[] = [];

      console.log(
        `Creating ${contactCount} contacts with ${duplicateCount} duplicates...`
      );
      const setupStart = performance.now();

      // Create base contacts (90%)
      for (let i = 0; i < contactCount - duplicateCount; i++) {
        const id = uuidv4();
        const email = `perf-test-${i}@example.com`;
        const phone = `+4179${String(i).padStart(7, '0')}`;

        db.prepare(
          `
          INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `
        ).run(
          id,
          'Contact',
          `Perf Test ${i}`,
          JSON.stringify({ email, phone }),
          1.0,
          'test',
          1,
          now,
          now
        );

        createdIds.push(id);
        testEntityIds.push(id);
      }

      // Create duplicates (10%) - using emails from existing contacts
      for (let i = 0; i < duplicateCount; i++) {
        const id = uuidv4();
        const baseContactIndex = i % (contactCount - duplicateCount);
        const email = `perf-test-${baseContactIndex}@example.com`; // Duplicate email
        const phone = `+4178${String(i).padStart(7, '0')}`; // Different phone

        db.prepare(
          `
          INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `
        ).run(
          id,
          'Contact',
          `Perf Test Dup ${i}`,
          JSON.stringify({ email, phone }),
          1.0,
          'test',
          1,
          now,
          now
        );

        createdIds.push(id);
        testEntityIds.push(id);
      }

      const setupEnd = performance.now();
      console.log(`Setup completed in ${(setupEnd - setupStart).toFixed(2)}ms`);

      // Generate keys for all contacts
      const keyGenStart = performance.now();

      for (const id of createdIds) {
        await service.generateAndSaveKeys(id);
      }

      const keyGenEnd = performance.now();
      const keyGenTime = keyGenEnd - keyGenStart;
      console.log(
        `Key generation for ${contactCount} contacts: ${keyGenTime.toFixed(2)}ms`
      );

      // Test finding duplicates
      const lookupStart = performance.now();

      // Pick a random duplicate email and find matches
      const testEmail = 'perf-test-50@example.com';
      const testKeys = service.generateKeys({
        primaryEmail: testEmail,
        primaryPhone: '+41790000099',
        allEmails: [testEmail],
        allPhones: ['+41790000099'],
      });

      const findResult = await service.findMatches({
        keys: testKeys.data!,
      });

      const lookupEnd = performance.now();
      const lookupTime = lookupEnd - lookupStart;

      console.log(`Duplicate lookup time: ${lookupTime.toFixed(2)}ms`);
      console.log(
        `Found ${findResult.data?.matchedEntityIds.length || 0} matches`
      );

      // Assertions
      expect(keyGenTime).toBeLessThan(5000); // Key generation under 5 seconds
      expect(lookupTime).toBeLessThan(100); // Lookup under 100ms
      expect(findResult.success).toBe(true);
      expect(findResult.data!.matchedEntityIds.length).toBeGreaterThanOrEqual(
        1
      ); // Should find at least 1 match

      console.log(
        `Total performance test passed: ${(keyGenTime + lookupTime).toFixed(2)}ms`
      );
    });
  });
});
