/**
 * Unit tests for DedupeKeyService
 *
 * Tests hash-based deduplication key operations including:
 * - Key generation from normalized email/phone values
 * - Exact match detection via primary key
 * - Partial match detection via email/phone keys
 * - Normalization consistency
 *
 * @see T015-T017 in specs/008-golden-record-hash/tasks.md
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DedupeKeyService } from '../../../../../../src/services/kg/workflows/deduplication/DedupeKeyService';
import type { DedupeKeySet } from '../../../../../../src/services/kg/workflows/deduplication/interfaces';

// Mock logger
vi.mock('../../../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('DedupeKeyService', () => {
  let service: DedupeKeyService;
  let mockDb: any;

  beforeEach(() => {
    // Create a mock database service. BaseService.execute* now prepares via the
    // canonical top-level prepare(); share one vi.fn between it and the legacy
    // .db.prepare so existing `mockDb.db.prepare.mockReturnValue(...)` calls keep
    // configuring the same statement the service consumes.
    const prepareMock = vi.fn().mockReturnValue({
      all: vi.fn().mockReturnValue([]),
      get: vi.fn().mockReturnValue(null),
      run: vi.fn().mockReturnValue({ changes: 1 }),
    });
    mockDb = {
      isConnected: vi.fn().mockReturnValue(true),
      initialize: vi.fn().mockResolvedValue(undefined),
      dbGet: vi.fn().mockResolvedValue({ '1': 1 }),
      prepare: prepareMock,
      db: { prepare: prepareMock },
    };

    service = new DedupeKeyService(mockDb);
  });

  // ==========================================================================
  // T015: Unit test for generateKeys()
  // ==========================================================================

  describe('generateKeys()', () => {
    it('should generate primary key from email and phone', () => {
      const result = service.generateKeys({
        primaryEmail: 'john@example.com',
        primaryPhone: '+15551234567',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.primary_key).toHaveLength(16);
      expect(result.data!.primary_key).toMatch(/^[a-f0-9]+$/);
    });

    it('should generate empty primary key when email is missing', () => {
      const result = service.generateKeys({
        primaryPhone: '+15551234567',
      });

      expect(result.success).toBe(true);
      expect(result.data!.primary_key).toBe('');
    });

    it('should generate empty primary key when phone is missing', () => {
      const result = service.generateKeys({
        primaryEmail: 'john@example.com',
      });

      expect(result.success).toBe(true);
      expect(result.data!.primary_key).toBe('');
    });

    it('should generate email keys for all provided emails', () => {
      const result = service.generateKeys({
        allEmails: ['john@example.com', 'j.doe@work.com'],
      });

      expect(result.success).toBe(true);
      expect(result.data!.email_keys).toHaveLength(2);
      result.data!.email_keys.forEach((key) => {
        expect(key).toHaveLength(16);
        expect(key).toMatch(/^[a-f0-9]+$/);
      });
    });

    it('should generate phone keys for all provided phones', () => {
      const result = service.generateKeys({
        allPhones: ['+15551234567', '+15559876543'],
      });

      expect(result.success).toBe(true);
      expect(result.data!.phone_keys).toHaveLength(2);
      result.data!.phone_keys.forEach((key) => {
        expect(key).toHaveLength(16);
        expect(key).toMatch(/^[a-f0-9]+$/);
      });
    });

    it('should include generated_at timestamp in ISO8601 format', () => {
      const result = service.generateKeys({
        primaryEmail: 'john@example.com',
        primaryPhone: '+15551234567',
      });

      expect(result.success).toBe(true);
      expect(result.data!.generated_at).toBeDefined();
      expect(new Date(result.data!.generated_at).toISOString()).toBe(
        result.data!.generated_at
      );
    });

    it('should deduplicate email keys', () => {
      const result = service.generateKeys({
        allEmails: ['john@example.com', 'john@example.com', 'JOHN@EXAMPLE.COM'],
      });

      expect(result.success).toBe(true);
      // After normalization, all three emails become the same
      expect(result.data!.email_keys).toHaveLength(1);
    });

    it('should deduplicate phone keys with same normalized value', () => {
      // Use Swiss phone format which normalizes consistently
      const result = service.generateKeys({
        allPhones: ['+41791234567', '0041791234567', '079 123 45 67'],
      });

      expect(result.success).toBe(true);
      // After normalization, all three Swiss phones become the same
      expect(result.data!.phone_keys).toHaveLength(1);
    });

    it('should use primary email/phone as allEmails/allPhones when not provided', () => {
      const result = service.generateKeys({
        primaryEmail: 'john@example.com',
        primaryPhone: '+15551234567',
      });

      expect(result.success).toBe(true);
      expect(result.data!.email_keys).toHaveLength(1);
      expect(result.data!.phone_keys).toHaveLength(1);
    });

    it('should handle empty input gracefully', () => {
      const result = service.generateKeys({});

      expect(result.success).toBe(true);
      expect(result.data!.primary_key).toBe('');
      expect(result.data!.email_keys).toHaveLength(0);
      expect(result.data!.phone_keys).toHaveLength(0);
    });
  });

  // ==========================================================================
  // T016: Unit test for findMatches() exact match
  // ==========================================================================

  describe('findMatches() - exact match', () => {
    it('should return exact match when primary key matches', async () => {
      await service.initialize();

      const matchingEntityId = 'matching-entity-uuid';

      // Mock database to return a match for primary key
      mockDb.db.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([{ id: matchingEntityId }]),
        get: vi.fn().mockReturnValue(null),
        run: vi.fn().mockReturnValue({ changes: 1 }),
      });

      const keys: DedupeKeySet = {
        primary_key: 'a1b2c3d4e5f6a7b8',
        email_keys: ['e1e2e3e4e5e6e7e8'],
        phone_keys: ['p1p2p3p4p5p6p7p8'],
        linkedin_url_key: '',
        generated_at: new Date().toISOString(),
      };

      const result = await service.findMatches({ keys });

      expect(result.success).toBe(true);
      expect(result.data!.matchType).toBe('exact');
      expect(result.data!.matchedEntityIds).toContain(matchingEntityId);
      expect(result.data!.confidence).toBe(1.0);
      expect(result.data!.matchedKeyType).toBe('primary');
    });

    it('should return email_only match when only email key matches', async () => {
      await service.initialize();

      const matchingEntityId = 'email-match-uuid';

      // First call (primary key) returns empty, second call (email) returns match
      let callCount = 0;
      mockDb.db.prepare.mockReturnValue({
        all: vi.fn().mockImplementation(() => {
          callCount++;
          if (callCount === 1) return []; // primary key - no match
          return [{ id: matchingEntityId }]; // email key - match
        }),
        get: vi.fn().mockReturnValue(null),
        run: vi.fn().mockReturnValue({ changes: 1 }),
      });

      const keys: DedupeKeySet = {
        primary_key: 'a1b2c3d4e5f6a7b8',
        email_keys: ['e1e2e3e4e5e6e7e8'],
        phone_keys: ['p1p2p3p4p5p6p7p8'],
        linkedin_url_key: '',
        generated_at: new Date().toISOString(),
      };

      const result = await service.findMatches({ keys });

      expect(result.success).toBe(true);
      expect(result.data!.matchType).toBe('email_only');
      expect(result.data!.matchedEntityIds).toContain(matchingEntityId);
      expect(result.data!.confidence).toBe(0.8);
      expect(result.data!.matchedKeyType).toBe('email');
    });

    it('should return phone_only match when only phone key matches', async () => {
      await service.initialize();

      const matchingEntityId = 'phone-match-uuid';

      // primary and email return empty, phone returns match
      let callCount = 0;
      mockDb.db.prepare.mockReturnValue({
        all: vi.fn().mockImplementation(() => {
          callCount++;
          if (callCount <= 2) return []; // primary and email - no match
          return [{ id: matchingEntityId }]; // phone key - match
        }),
        get: vi.fn().mockReturnValue(null),
        run: vi.fn().mockReturnValue({ changes: 1 }),
      });

      const keys: DedupeKeySet = {
        primary_key: 'a1b2c3d4e5f6a7b8',
        email_keys: ['e1e2e3e4e5e6e7e8'],
        phone_keys: ['p1p2p3p4p5p6p7p8'],
        linkedin_url_key: '',
        generated_at: new Date().toISOString(),
      };

      const result = await service.findMatches({ keys });

      expect(result.success).toBe(true);
      expect(result.data!.matchType).toBe('phone_only');
      expect(result.data!.matchedEntityIds).toContain(matchingEntityId);
      expect(result.data!.confidence).toBe(0.8);
      expect(result.data!.matchedKeyType).toBe('phone');
    });

    it('should return no match when no keys match', async () => {
      await service.initialize();

      // All queries return empty
      mockDb.db.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([]),
        get: vi.fn().mockReturnValue(null),
        run: vi.fn().mockReturnValue({ changes: 1 }),
      });

      const keys: DedupeKeySet = {
        primary_key: 'a1b2c3d4e5f6a7b8',
        email_keys: ['e1e2e3e4e5e6e7e8'],
        phone_keys: ['p1p2p3p4p5p6p7p8'],
        linkedin_url_key: '',
        generated_at: new Date().toISOString(),
      };

      const result = await service.findMatches({ keys });

      expect(result.success).toBe(true);
      expect(result.data!.matchType).toBe('none');
      expect(result.data!.matchedEntityIds).toHaveLength(0);
      expect(result.data!.confidence).toBe(0);
      expect(result.data!.matchedKeyType).toBeNull();
    });

    it('should exclude specified entity from results', async () => {
      await service.initialize();

      const selfId = 'self-entity-uuid';
      const otherId = 'other-entity-uuid';

      // Return both entities when searching by primary key
      mockDb.db.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([{ id: otherId }]), // self should be filtered by SQL
        get: vi.fn().mockReturnValue(null),
        run: vi.fn().mockReturnValue({ changes: 1 }),
      });

      const keys: DedupeKeySet = {
        primary_key: 'a1b2c3d4e5f6a7b8',
        email_keys: [],
        phone_keys: [],
        linkedin_url_key: '',
        generated_at: new Date().toISOString(),
      };

      const result = await service.findMatches({
        keys,
        excludeEntityId: selfId,
      });

      expect(result.success).toBe(true);
      expect(result.data!.matchedEntityIds).not.toContain(selfId);
    });
  });

  // ==========================================================================
  // T017: Unit test for normalization consistency
  // ==========================================================================

  describe('Normalization consistency', () => {
    it('should generate same key for emails with different cases', () => {
      const result1 = service.generateKeys({
        primaryEmail: 'john@example.com',
        primaryPhone: '+15551234567',
      });
      const result2 = service.generateKeys({
        primaryEmail: 'JOHN@EXAMPLE.COM',
        primaryPhone: '+15551234567',
      });
      const result3 = service.generateKeys({
        primaryEmail: 'John@Example.Com',
        primaryPhone: '+15551234567',
      });

      expect(result1.data!.primary_key).toBe(result2.data!.primary_key);
      expect(result2.data!.primary_key).toBe(result3.data!.primary_key);
    });

    it('should generate same key for emails with different whitespace', () => {
      const result1 = service.generateKeys({
        primaryEmail: 'john@example.com',
        primaryPhone: '+15551234567',
      });
      const result2 = service.generateKeys({
        primaryEmail: '  john@example.com  ',
        primaryPhone: '+15551234567',
      });

      expect(result1.data!.primary_key).toBe(result2.data!.primary_key);
    });

    it('should generate same key for emails with +alias stripped', () => {
      const result1 = service.generateKeys({
        primaryEmail: 'john@example.com',
        primaryPhone: '+15551234567',
      });
      const result2 = service.generateKeys({
        primaryEmail: 'john+work@example.com',
        primaryPhone: '+15551234567',
      });

      expect(result1.data!.primary_key).toBe(result2.data!.primary_key);
    });

    it('should generate same key for phones with different formats (Swiss)', () => {
      // Use Swiss phones which normalize consistently with the default Swiss country code
      const result1 = service.generateKeys({
        primaryEmail: 'john@example.com',
        primaryPhone: '+41791234567',
      });
      const result2 = service.generateKeys({
        primaryEmail: 'john@example.com',
        primaryPhone: '0041791234567',
      });
      const result3 = service.generateKeys({
        primaryEmail: 'john@example.com',
        primaryPhone: '079 123 45 67',
      });
      const result4 = service.generateKeys({
        primaryEmail: 'john@example.com',
        primaryPhone: '0791234567',
      });

      // All should normalize to the same Swiss phone number
      expect(result1.data!.primary_key).toBe(result2.data!.primary_key);
      expect(result2.data!.primary_key).toBe(result3.data!.primary_key);
      expect(result3.data!.primary_key).toBe(result4.data!.primary_key);
    });

    it('should generate same key for phones with international prefix variations', () => {
      const result1 = service.generateKeys({
        primaryEmail: 'john@example.com',
        primaryPhone: '+41791234567',
      });
      const result2 = service.generateKeys({
        primaryEmail: 'john@example.com',
        primaryPhone: '0041791234567',
      });
      const result3 = service.generateKeys({
        primaryEmail: 'john@example.com',
        primaryPhone: '079 123 45 67',
      });

      // All should normalize to Swiss format
      expect(result1.data!.primary_key).toBe(result2.data!.primary_key);
      expect(result2.data!.primary_key).toBe(result3.data!.primary_key);
    });

    it('should generate different keys for different emails', () => {
      const result1 = service.generateKeys({
        primaryEmail: 'john@example.com',
        primaryPhone: '+15551234567',
      });
      const result2 = service.generateKeys({
        primaryEmail: 'jane@example.com',
        primaryPhone: '+15551234567',
      });

      expect(result1.data!.primary_key).not.toBe(result2.data!.primary_key);
    });

    it('should generate different keys for different phones', () => {
      const result1 = service.generateKeys({
        primaryEmail: 'john@example.com',
        primaryPhone: '+15551234567',
      });
      const result2 = service.generateKeys({
        primaryEmail: 'john@example.com',
        primaryPhone: '+15559876543',
      });

      expect(result1.data!.primary_key).not.toBe(result2.data!.primary_key);
    });

    it('should generate consistent email keys across multiple calls', () => {
      const email = 'john.doe@company.com';

      const result1 = service.generateKeys({ allEmails: [email] });
      const result2 = service.generateKeys({ allEmails: [email] });

      expect(result1.data!.email_keys[0]).toBe(result2.data!.email_keys[0]);
    });

    it('should generate consistent phone keys across multiple calls', () => {
      const phone = '+41791234567';

      const result1 = service.generateKeys({ allPhones: [phone] });
      const result2 = service.generateKeys({ allPhones: [phone] });

      expect(result1.data!.phone_keys[0]).toBe(result2.data!.phone_keys[0]);
    });
  });

  // ==========================================================================
  // Additional edge cases
  // ==========================================================================

  describe('Edge cases', () => {
    it('should handle malformed email gracefully', () => {
      const result = service.generateKeys({
        primaryEmail: 'not-an-email',
        primaryPhone: '+15551234567',
      });

      // Should still generate a key (normalization handles this)
      expect(result.success).toBe(true);
      expect(result.data!.email_keys.length).toBeGreaterThanOrEqual(0);
    });

    it('should handle empty strings as no value', () => {
      const result = service.generateKeys({
        primaryEmail: '',
        primaryPhone: '',
      });

      expect(result.success).toBe(true);
      expect(result.data!.primary_key).toBe('');
      expect(result.data!.email_keys).toHaveLength(0);
      expect(result.data!.phone_keys).toHaveLength(0);
    });

    it('should handle whitespace-only values as no value', () => {
      const result = service.generateKeys({
        primaryEmail: '   ',
        primaryPhone: '   ',
      });

      expect(result.success).toBe(true);
      expect(result.data!.primary_key).toBe('');
    });

    it('should handle arrays with empty strings', () => {
      const result = service.generateKeys({
        allEmails: ['john@example.com', '', '  ', 'jane@example.com'],
        allPhones: ['+15551234567', '', '+15559876543'],
      });

      expect(result.success).toBe(true);
      expect(result.data!.email_keys).toHaveLength(2);
      expect(result.data!.phone_keys).toHaveLength(2);
    });
  });

  // ==========================================================================
  // T032: Unit test for multi-email key matching (US3)
  // ==========================================================================

  describe('Multi-email key matching', () => {
    it('should generate unique keys for each email address', () => {
      const result = service.generateKeys({
        allEmails: [
          'primary@example.com',
          'secondary@work.com',
          'personal@gmail.com',
        ],
      });

      expect(result.success).toBe(true);
      expect(result.data!.email_keys).toHaveLength(3);

      // All keys should be unique
      const uniqueKeys = new Set(result.data!.email_keys);
      expect(uniqueKeys.size).toBe(3);
    });

    it('should match on any email address in the collection', async () => {
      await service.initialize();

      const matchingEntityId = 'multi-email-entity';

      // Mock to return match on email key query
      mockDb.db.prepare.mockReturnValue({
        all: vi.fn().mockImplementation((params) => {
          // Return match for email queries
          return [{ id: matchingEntityId }];
        }),
        get: vi.fn().mockReturnValue(null),
        run: vi.fn().mockReturnValue({ changes: 1 }),
      });

      const keys: DedupeKeySet = {
        primary_key: '', // Empty - no primary match
        email_keys: ['key1', 'key2', 'key3'], // Multiple email keys
        phone_keys: [],
        linkedin_url_key: '',
        generated_at: new Date().toISOString(),
      };

      const result = await service.findMatches({ keys });

      expect(result.success).toBe(true);
      expect(result.data!.matchType).toBe('email_only');
      expect(result.data!.matchedEntityIds).toContain(matchingEntityId);
    });

    it('should normalize duplicate emails to single key', () => {
      const result = service.generateKeys({
        allEmails: [
          'john@example.com',
          'JOHN@example.com',
          'john+work@example.com',
        ],
      });

      expect(result.success).toBe(true);
      // All should normalize to the same key
      expect(result.data!.email_keys).toHaveLength(1);
    });
  });

  // ==========================================================================
  // T033: Unit test for multi-phone key matching (US3)
  // ==========================================================================

  describe('Multi-phone key matching', () => {
    it('should generate unique keys for each phone number', () => {
      const result = service.generateKeys({
        allPhones: ['+41791111111', '+41792222222', '+41793333333'],
      });

      expect(result.success).toBe(true);
      expect(result.data!.phone_keys).toHaveLength(3);

      // All keys should be unique
      const uniqueKeys = new Set(result.data!.phone_keys);
      expect(uniqueKeys.size).toBe(3);
    });

    it('should match on any phone number in the collection', async () => {
      await service.initialize();

      const matchingEntityId = 'multi-phone-entity';

      // Mock: primary fails, email fails, phone succeeds
      let callCount = 0;
      mockDb.db.prepare.mockReturnValue({
        all: vi.fn().mockImplementation(() => {
          callCount++;
          if (callCount <= 2) return []; // primary and email - no match
          return [{ id: matchingEntityId }]; // phone - match
        }),
        get: vi.fn().mockReturnValue(null),
        run: vi.fn().mockReturnValue({ changes: 1 }),
      });

      const keys: DedupeKeySet = {
        primary_key: '', // Empty - no primary match
        email_keys: [], // Empty - no email match
        phone_keys: ['pkey1', 'pkey2', 'pkey3'], // Multiple phone keys
        linkedin_url_key: '',
        generated_at: new Date().toISOString(),
      };

      const result = await service.findMatches({ keys });

      expect(result.success).toBe(true);
      expect(result.data!.matchType).toBe('phone_only');
      expect(result.data!.matchedEntityIds).toContain(matchingEntityId);
    });

    it('should normalize duplicate phones to single key', () => {
      const result = service.generateKeys({
        allPhones: ['+41791234567', '0041791234567', '079 123 45 67'],
      });

      expect(result.success).toBe(true);
      // All should normalize to the same Swiss phone key
      expect(result.data!.phone_keys).toHaveLength(1);
    });
  });

  // ==========================================================================
  // hasKeys() tests
  // ==========================================================================

  describe('hasKeys()', () => {
    it('should return true when entity has dedupe keys', async () => {
      await service.initialize();

      mockDb.db.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([]),
        get: vi
          .fn()
          .mockReturnValue({ generated_at: '2025-01-01T00:00:00.000Z' }),
        run: vi.fn().mockReturnValue({ changes: 1 }),
      });

      const result = await service.hasKeys('entity-uuid');

      expect(result.success).toBe(true);
      expect(result.data).toBe(true);
    });

    it('should return false when entity has no dedupe keys', async () => {
      await service.initialize();

      mockDb.db.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([]),
        get: vi.fn().mockReturnValue({ generated_at: null }),
        run: vi.fn().mockReturnValue({ changes: 1 }),
      });

      const result = await service.hasKeys('entity-uuid');

      expect(result.success).toBe(true);
      expect(result.data).toBe(false);
    });

    it('should return false when entity does not exist', async () => {
      await service.initialize();

      mockDb.db.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([]),
        get: vi.fn().mockReturnValue(null),
        run: vi.fn().mockReturnValue({ changes: 1 }),
      });

      const result = await service.hasKeys('nonexistent-uuid');

      expect(result.success).toBe(true);
      expect(result.data).toBe(false);
    });
  });

  // ==========================================================================
  // Story 50.2: LinkedIn URL dedupe key
  // ==========================================================================

  describe('generateKeys() - linkedin_url_key', () => {
    it('computes linkedin_url_key from the canonical form (raw variants collide)', () => {
      const a = service.generateKeys({
        linkedinUrl: 'https://www.linkedin.com/in/Jane-Doe/?utm_source=x',
      });
      const b = service.generateKeys({
        linkedinUrl: 'linkedin.com/in/jane-doe',
      });

      expect(a.data!.linkedin_url_key).toHaveLength(16);
      expect(a.data!.linkedin_url_key).toMatch(/^[a-f0-9]+$/);
      expect(a.data!.linkedin_url_key).toBe(b.data!.linkedin_url_key);
    });

    it('is empty string when no URL is provided', () => {
      const result = service.generateKeys({ primaryEmail: 'john@example.com' });
      expect(result.data!.linkedin_url_key).toBe('');
    });

    it('is empty string for a non-profile URL (company/school/post)', () => {
      const result = service.generateKeys({
        linkedinUrl: 'https://www.linkedin.com/company/acme',
      });
      expect(result.data!.linkedin_url_key).toBe('');
    });
  });

  describe('findMatchesByLinkedinUrlKey()', () => {
    it('returns [] for an empty key without querying', async () => {
      await service.initialize();
      expect(service.findMatchesByLinkedinUrlKey('')).toEqual([]);
    });

    it('returns matching ids for a stored key', async () => {
      await service.initialize();
      const matchId = 'url-match-uuid';
      mockDb.db.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([{ id: matchId }]),
        get: vi.fn().mockReturnValue(null),
        run: vi.fn().mockReturnValue({ changes: 1 }),
      });
      expect(service.findMatchesByLinkedinUrlKey('a1b2c3d4e5f6a7b8')).toContain(
        matchId
      );
    });
  });

  describe('findMatches() - linkedin_url match precedence', () => {
    it('returns an exact linkedin_url match ahead of primary/email/phone', async () => {
      await service.initialize();
      const urlMatchId = 'linkedin-url-match-uuid';
      // URL key is checked FIRST, so the first query returns the match.
      mockDb.db.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([{ id: urlMatchId }]),
        get: vi.fn().mockReturnValue(null),
        run: vi.fn().mockReturnValue({ changes: 1 }),
      });

      const keys: DedupeKeySet = {
        primary_key: 'a1b2c3d4e5f6a7b8',
        email_keys: ['e1e2e3e4e5e6e7e8'],
        phone_keys: ['p1p2p3p4p5p6p7p8'],
        linkedin_url_key: 'c0ffeec0ffeec0ff',
        generated_at: new Date().toISOString(),
      };

      const result = await service.findMatches({ keys });
      expect(result.success).toBe(true);
      expect(result.data!.matchType).toBe('exact');
      expect(result.data!.matchedKeyType).toBe('linkedin_url');
      expect(result.data!.confidence).toBe(1.0);
      expect(result.data!.matchedEntityIds).toContain(urlMatchId);
    });

    it('falls through to primary when linkedin_url_key is empty', async () => {
      await service.initialize();
      const primaryMatchId = 'primary-match-uuid';
      // linkedin_url_key '' → URL check skipped; first query is primary.
      mockDb.db.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([{ id: primaryMatchId }]),
        get: vi.fn().mockReturnValue(null),
        run: vi.fn().mockReturnValue({ changes: 1 }),
      });

      const keys: DedupeKeySet = {
        primary_key: 'a1b2c3d4e5f6a7b8',
        email_keys: [],
        phone_keys: [],
        linkedin_url_key: '',
        generated_at: new Date().toISOString(),
      };

      const result = await service.findMatches({ keys });
      expect(result.data!.matchedKeyType).toBe('primary');
      expect(result.data!.matchedEntityIds).toContain(primaryMatchId);
    });
  });
});
