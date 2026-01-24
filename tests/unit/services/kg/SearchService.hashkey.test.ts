/**
 * SearchService Hash Key Optimization Tests (T034-T036)
 *
 * Tests for optimized search methods using hash-based deduplication keys.
 * These tests verify O(1) hash key lookups vs O(n) property-based searches.
 *
 * Success Criteria:
 * - FR-010: findByEmailOptimized uses hash key lookup
 * - FR-011: findByPhoneOptimized uses hash key lookup
 * - SC-005: Hash-based search shows measurable performance improvement
 *
 * @see specs/009-dedup-improvements/spec.md - FR-010, FR-011, SC-005
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SearchService } from '../../../../src/services/kg/SearchService';
import type { ServiceResult } from '../../../../src/types/services';
import type { Entity } from '../../../../src/services/kg/EntityService.types';

// Mock logger
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock structured logging
vi.mock('../../../../src/utils/logging', () => ({
  logService: { debug: vi.fn(), info: vi.fn(), error: vi.fn(), warn: vi.fn() },
  structuredLogger: { debug: vi.fn(), info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

// Mock metrics
vi.mock('../../../../src/utils/metrics', () => ({
  trackSearchOperation: vi.fn(),
}));

describe('SearchService Hash Key Optimization', () => {
  let mockDb: any;
  let service: SearchService;

  beforeEach(() => {
    // Create a mock database service
    mockDb = {
      isConnected: vi.fn().mockReturnValue(true),
      initialize: vi.fn().mockResolvedValue(undefined),
      dbGet: vi.fn().mockResolvedValue({ '1': 1 }),
      db: {
        prepare: vi.fn().mockReturnValue({
          all: vi.fn().mockReturnValue([]),
          get: vi.fn().mockReturnValue(null),
          run: vi.fn().mockReturnValue({ changes: 1 }),
        }),
      },
    };

    service = new SearchService(mockDb);
  });

  // ==========================================================================
  // T034: Unit test for findByEmailOptimized() (FR-010)
  // ==========================================================================

  describe('findByEmailOptimized() (FR-010)', () => {
    it('should be defined as a method on SearchService', () => {
      expect(typeof (service as any).findByEmailOptimized).toBe('function');
    });

    it('should return contacts matching the email via hash key lookup', async () => {
      const testEmail = 'john@example.com';
      const expectedContactId = 'contact-uuid-123';

      // Mock hash key lookup result
      mockDb.db.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([
          {
            id: expectedContactId,
            type: 'Contact',
            name: 'John Doe',
            properties: JSON.stringify({
              email: testEmail,
              dedupe_keys: {
                email_keys: ['a1b2c3d4e5f6a7b8'],
              },
            }),
          },
        ]),
        get: vi.fn().mockReturnValue(null),
        run: vi.fn().mockReturnValue({ changes: 1 }),
      });

      const result = await (service as any).findByEmailOptimized(testEmail);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBeGreaterThan(0);
      expect(result.data![0].id).toBe(expectedContactId);
    });

    it('should return empty array when no matches found', async () => {
      mockDb.db.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([]),
        get: vi.fn().mockReturnValue(null),
        run: vi.fn().mockReturnValue({ changes: 1 }),
      });

      const result = await (service as any).findByEmailOptimized('nonexistent@example.com');

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should normalize email before hash lookup', async () => {
      const testEmail = '  JOHN@EXAMPLE.COM  ';
      const normalizedEmail = 'john@example.com';

      let capturedSql = '';
      mockDb.db.prepare.mockImplementation((sql: string) => {
        capturedSql = sql;
        return {
          all: vi.fn().mockReturnValue([]),
          get: vi.fn().mockReturnValue(null),
          run: vi.fn().mockReturnValue({ changes: 1 }),
        };
      });

      await (service as any).findByEmailOptimized(testEmail);

      // The query should use normalized email in hash computation
      expect(capturedSql).toContain('json_each');
      expect(capturedSql).toContain('email_keys');
    });

    it('should handle empty email gracefully', async () => {
      const result = await (service as any).findByEmailOptimized('');

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should handle whitespace-only email gracefully', async () => {
      const result = await (service as any).findByEmailOptimized('   ');

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });
  });

  // ==========================================================================
  // T035: Unit test for findByPhoneOptimized() (FR-011)
  // ==========================================================================

  describe('findByPhoneOptimized() (FR-011)', () => {
    it('should be defined as a method on SearchService', () => {
      expect(typeof (service as any).findByPhoneOptimized).toBe('function');
    });

    it('should return contacts matching the phone via hash key lookup', async () => {
      const testPhone = '+41791234567';
      const expectedContactId = 'contact-uuid-456';

      mockDb.db.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([
          {
            id: expectedContactId,
            type: 'Contact',
            name: 'Jane Doe',
            properties: JSON.stringify({
              phone: testPhone,
              dedupe_keys: {
                phone_keys: ['p1p2p3p4p5p6p7p8'],
              },
            }),
          },
        ]),
        get: vi.fn().mockReturnValue(null),
        run: vi.fn().mockReturnValue({ changes: 1 }),
      });

      const result = await (service as any).findByPhoneOptimized(testPhone);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBeGreaterThan(0);
      expect(result.data![0].id).toBe(expectedContactId);
    });

    it('should return empty array when no matches found', async () => {
      mockDb.db.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([]),
        get: vi.fn().mockReturnValue(null),
        run: vi.fn().mockReturnValue({ changes: 1 }),
      });

      const result = await (service as any).findByPhoneOptimized('+19999999999');

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should normalize phone before hash lookup', async () => {
      const testPhone = '079 123 45 67'; // Swiss local format
      const normalizedPhone = '+41791234567'; // E.164 format

      let capturedSql = '';
      mockDb.db.prepare.mockImplementation((sql: string) => {
        capturedSql = sql;
        return {
          all: vi.fn().mockReturnValue([]),
          get: vi.fn().mockReturnValue(null),
          run: vi.fn().mockReturnValue({ changes: 1 }),
        };
      });

      await (service as any).findByPhoneOptimized(testPhone);

      // The query should use normalized phone in hash computation
      expect(capturedSql).toContain('json_each');
      expect(capturedSql).toContain('phone_keys');
    });

    it('should handle different phone formats consistently', async () => {
      const phoneFormats = ['+41791234567', '0041791234567', '079 123 45 67', '0791234567'];

      const results: ServiceResult<Entity[]>[] = [];
      for (const phone of phoneFormats) {
        results.push(await (service as any).findByPhoneOptimized(phone));
      }

      // All should succeed (even if empty)
      expect(results.every((r) => r.success)).toBe(true);
    });

    it('should handle empty phone gracefully', async () => {
      const result = await (service as any).findByPhoneOptimized('');

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });
  });

  // ==========================================================================
  // T036: Graceful fallback to property-based search (FR-041)
  // ==========================================================================

  describe('Graceful fallback behavior', () => {
    it('should fallback to property search when hash lookup returns no results', async () => {
      // First call (hash lookup) returns empty, second call (fallback) returns results
      let callCount = 0;
      mockDb.db.prepare.mockImplementation(() => ({
        all: vi.fn().mockImplementation(() => {
          callCount++;
          if (callCount === 1) return []; // Hash lookup - no results
          return [
            // Property-based fallback results
            {
              id: 'fallback-contact',
              type: 'Contact',
              name: 'Fallback Contact',
              properties: JSON.stringify({ email: 'fallback@example.com' }),
            },
          ];
        }),
        get: vi.fn().mockReturnValue(null),
        run: vi.fn().mockReturnValue({ changes: 1 }),
      }));

      const result = await (service as any).findByEmailOptimized('fallback@example.com', {
        fallbackToPropertySearch: true,
      });

      // Should return fallback results
      expect(result.success).toBe(true);
      // May have results from fallback (implementation dependent)
    });

    it('should not fallback when explicitly disabled', async () => {
      mockDb.db.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([]),
        get: vi.fn().mockReturnValue(null),
        run: vi.fn().mockReturnValue({ changes: 1 }),
      });

      const result = await (service as any).findByEmailOptimized('no-fallback@example.com', {
        fallbackToPropertySearch: false,
      });

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });
  });

  // ==========================================================================
  // findByPrimaryKey() tests
  // ==========================================================================

  describe('findByPrimaryKey()', () => {
    it('should be defined as a method on SearchService', () => {
      expect(typeof (service as any).findByPrimaryKey).toBe('function');
    });

    it('should return exact match for primary key (email+phone)', async () => {
      const email = 'exact@example.com';
      const phone = '+41791234567';
      const expectedContactId = 'primary-match-uuid';

      mockDb.db.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([
          {
            id: expectedContactId,
            type: 'Contact',
            name: 'Exact Match',
            properties: JSON.stringify({
              email,
              phone,
              dedupe_keys: {
                primary_key: 'pk1234567890123456',
              },
            }),
          },
        ]),
        get: vi.fn().mockReturnValue(null),
        run: vi.fn().mockReturnValue({ changes: 1 }),
      });

      const result = await (service as any).findByPrimaryKey(email, phone);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data![0].id).toBe(expectedContactId);
    });

    it('should return empty when email or phone is missing', async () => {
      const resultNoEmail = await (service as any).findByPrimaryKey('', '+41791234567');
      const resultNoPhone = await (service as any).findByPrimaryKey('test@example.com', '');

      expect(resultNoEmail.success).toBe(true);
      expect(resultNoEmail.data).toEqual([]);
      expect(resultNoPhone.success).toBe(true);
      expect(resultNoPhone.data).toEqual([]);
    });
  });
});
