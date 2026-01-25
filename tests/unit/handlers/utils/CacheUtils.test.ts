/**
 * Comprehensive tests for CacheUtils
 * Tests HandlerCacheManager and executeWithCaching with various scenarios
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  HandlerCacheManager,
  executeWithCaching,
  type CacheConfig,
  type CacheContext,
} from '../../../../src/electron/handlers/utils/CacheUtils';

// Mock dependencies
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Import mocked logger for assertions
import { logger } from '../../../../src/utils/logger';

describe('CacheUtils', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Clear cache before each test
    HandlerCacheManager.clearCache();
  });

  afterEach(() => {
    // Clean up after each test
    HandlerCacheManager.clearCache();
  });

  describe('HandlerCacheManager', () => {
    describe('getCacheKey', () => {
      it('should generate consistent cache keys for same inputs', () => {
        const eventName = 'entity:create';
        const args = [{ name: 'John', age: 30 }];

        const key1 = HandlerCacheManager.getCacheKey(eventName, args);
        const key2 = HandlerCacheManager.getCacheKey(eventName, args);

        expect(key1).toBe(key2);
        expect(key1).toBe('contact:create:[{"name":"John","age":30}]');
      });

      it('should generate different cache keys for different event names', () => {
        const args = [{ name: 'John' }];

        const key1 = HandlerCacheManager.getCacheKey('entity:create', args);
        const key2 = HandlerCacheManager.getCacheKey('entity:update', args);

        expect(key1).not.toBe(key2);
      });

      it('should generate different cache keys for different arguments', () => {
        const eventName = 'entity:create';

        const key1 = HandlerCacheManager.getCacheKey(eventName, [
          { name: 'John' },
        ]);
        const key2 = HandlerCacheManager.getCacheKey(eventName, [
          { name: 'Jane' },
        ]);

        expect(key1).not.toBe(key2);
      });

      it('should handle empty arguments array', () => {
        const key = HandlerCacheManager.getCacheKey('test:event', []);
        expect(key).toBe('test:event:[]');
      });

      it('should handle complex nested arguments', () => {
        const complexArgs = [
          {
            user: {
              id: 1,
              profile: { name: 'John', settings: { theme: 'dark' } },
            },
            metadata: { timestamp: 123456789 },
          },
        ];

        const key = HandlerCacheManager.getCacheKey(
          'complex:operation',
          complexArgs
        );
        expect(key).toContain('complex:operation:');
        expect(key).toContain('John');
        expect(key).toContain('dark');
      });

      it('should handle arguments with special characters', () => {
        const argsWithSpecialChars = [
          {
            text: 'Hello "world" with \n newlines and \t tabs',
            special: '!@#$%^&*()',
          },
        ];

        const key = HandlerCacheManager.getCacheKey(
          'special:test',
          argsWithSpecialChars
        );
        expect(key).toContain('special:test:');
        // Should not throw error with special characters
        expect(typeof key).toBe('string');
      });
    });

    describe('getCachedResult', () => {
      it('should return null when caching is disabled', () => {
        const context: CacheContext = {
          eventName: 'test:event',
          args: [{ name: 'John' }],
          config: { enableCaching: false },
        };

        const result = HandlerCacheManager.getCachedResult(context);
        expect(result).toBeNull();
      });

      it('should return null when no cache entry exists', () => {
        const context: CacheContext = {
          eventName: 'test:event',
          args: [{ name: 'John' }],
          config: { enableCaching: true },
        };

        const result = HandlerCacheManager.getCachedResult(context);
        expect(result).toBeNull();
      });

      it('should return cached data when entry exists and is not expired', () => {
        const context: CacheContext = {
          eventName: 'test:event',
          args: [{ name: 'John' }],
          config: { enableCaching: true, cacheTTL: 60000 },
        };

        const testData = { id: '123', name: 'John' };

        // First set the cache
        HandlerCacheManager.setCachedResult(context, testData);

        // Then retrieve it
        const result = HandlerCacheManager.getCachedResult(context);
        expect(result).toEqual(testData);
        expect(logger.debug).toHaveBeenCalledWith('Cache hit for test:event');
      });

      it('should return null and remove expired entry', () => {
        const context: CacheContext = {
          eventName: 'test:event',
          args: [{ name: 'John' }],
          config: { enableCaching: true, cacheTTL: -1000 }, // Already expired
        };

        const testData = { id: '123', name: 'John' };

        // Set cache with negative TTL (already expired)
        HandlerCacheManager.setCachedResult(context, testData);

        // Mock Date.now to simulate time passing
        const originalDateNow = Date.now;
        Date.now = vi.fn().mockReturnValue(originalDateNow() + 2000);

        try {
          const result = HandlerCacheManager.getCachedResult(context);
          expect(result).toBeNull();

          // Should remove the expired entry
          const stats = HandlerCacheManager.getCacheStats();
          expect(stats.totalEntries).toBe(0);
        } finally {
          Date.now = originalDateNow;
        }
      });

      it('should handle cache entries with different TTLs', () => {
        const shortContext: CacheContext = {
          eventName: 'short:event',
          args: [{ id: 1 }],
          config: { enableCaching: true, cacheTTL: 100 },
        };

        const longContext: CacheContext = {
          eventName: 'long:event',
          args: [{ id: 1 }],
          config: { enableCaching: true, cacheTTL: 60000 },
        };

        HandlerCacheManager.setCachedResult(shortContext, { data: 'short' });
        HandlerCacheManager.setCachedResult(longContext, { data: 'long' });

        // Mock time passing beyond short TTL but not long TTL
        const originalDateNow = Date.now;
        Date.now = vi.fn().mockReturnValue(originalDateNow() + 200);

        try {
          const shortResult = HandlerCacheManager.getCachedResult(shortContext);
          const longResult = HandlerCacheManager.getCachedResult(longContext);

          expect(shortResult).toBeNull(); // Expired
          expect(longResult).toEqual({ data: 'long' }); // Still valid
        } finally {
          Date.now = originalDateNow;
        }
      });
    });

    describe('setCachedResult', () => {
      it('should not cache when caching is disabled', () => {
        const context: CacheContext = {
          eventName: 'test:event',
          args: [{ name: 'John' }],
          config: { enableCaching: false },
        };

        HandlerCacheManager.setCachedResult(context, { data: 'test' });

        const stats = HandlerCacheManager.getCacheStats();
        expect(stats.totalEntries).toBe(0);
      });

      it('should cache result with default TTL when no TTL specified', () => {
        const context: CacheContext = {
          eventName: 'test:event',
          args: [{ name: 'John' }],
          config: { enableCaching: true }, // No TTL specified
        };

        const testData = { id: '123', name: 'John' };
        HandlerCacheManager.setCachedResult(context, testData);

        const result = HandlerCacheManager.getCachedResult(context);
        expect(result).toEqual(testData);

        expect(logger.debug).toHaveBeenCalledWith(
          'Cached result for test:event',
          expect.objectContaining({
            key: expect.stringContaining('test:event:'),
            ttl: '300s', // Default 5 minutes
          })
        );
      });

      it('should cache result with custom TTL', () => {
        const context: CacheContext = {
          eventName: 'test:event',
          args: [{ name: 'John' }],
          config: { enableCaching: true, cacheTTL: 10000 }, // 10 seconds
        };

        const testData = { id: '123', name: 'John' };
        HandlerCacheManager.setCachedResult(context, testData);

        expect(logger.debug).toHaveBeenCalledWith(
          'Cached result for test:event',
          expect.objectContaining({
            ttl: '10s',
          })
        );
      });

      it('should overwrite existing cache entry', () => {
        const context: CacheContext = {
          eventName: 'test:event',
          args: [{ id: 123 }],
          config: { enableCaching: true },
        };

        const firstData = { version: 1 };
        const secondData = { version: 2 };

        HandlerCacheManager.setCachedResult(context, firstData);
        HandlerCacheManager.setCachedResult(context, secondData);

        const result = HandlerCacheManager.getCachedResult(context);
        expect(result).toEqual(secondData);

        // Should still only have one entry
        const stats = HandlerCacheManager.getCacheStats();
        expect(stats.totalEntries).toBe(1);
      });

      it('should handle null and undefined values', () => {
        const nullContext: CacheContext = {
          eventName: 'null:test',
          args: [],
          config: { enableCaching: true },
        };

        const undefinedContext: CacheContext = {
          eventName: 'undefined:test',
          args: [],
          config: { enableCaching: true },
        };

        HandlerCacheManager.setCachedResult(nullContext, null);
        HandlerCacheManager.setCachedResult(undefinedContext, undefined);

        expect(HandlerCacheManager.getCachedResult(nullContext)).toBeNull();
        expect(
          HandlerCacheManager.getCachedResult(undefinedContext)
        ).toBeUndefined();
      });

      it('should handle large objects', () => {
        const largeObject: any = {};
        for (let i = 0; i < 1000; i++) {
          largeObject[`field${i}`] = `value${i}`;
        }

        const context: CacheContext = {
          eventName: 'large:object',
          args: [{ id: 1 }],
          config: { enableCaching: true },
        };

        HandlerCacheManager.setCachedResult(context, largeObject);
        const result = HandlerCacheManager.getCachedResult(context);

        expect(result).toEqual(largeObject);
      });
    });

    describe('clearCache', () => {
      beforeEach(() => {
        // Set up some cache entries
        const contexts = [
          {
            eventName: 'entity:create',
            args: [{ id: 1 }],
            config: { enableCaching: true },
          },
          {
            eventName: 'entity:update',
            args: [{ id: 2 }],
            config: { enableCaching: true },
          },
          {
            eventName: 'entity:create',
            args: [{ id: 3 }],
            config: { enableCaching: true },
          },
        ];

        contexts.forEach((context, index) => {
          HandlerCacheManager.setCachedResult(context, {
            data: `test${index}`,
          });
        });
      });

      it('should clear all cache entries when no pattern specified', () => {
        const initialStats = HandlerCacheManager.getCacheStats();
        expect(initialStats.totalEntries).toBe(3);

        HandlerCacheManager.clearCache();

        const finalStats = HandlerCacheManager.getCacheStats();
        expect(finalStats.totalEntries).toBe(0);
        expect(logger.info).toHaveBeenCalledWith('All handler cache cleared');
      });

      it('should clear cache entries matching pattern', () => {
        const initialStats = HandlerCacheManager.getCacheStats();
        expect(initialStats.totalEntries).toBe(3);

        // Note: getCacheKey normalizes 'entity:' to 'contact:' so all our test entries
        // have 'contact:' prefix. Clear entries matching 'create' pattern.
        HandlerCacheManager.clearCache('create');

        const finalStats = HandlerCacheManager.getCacheStats();
        expect(finalStats.totalEntries).toBe(1); // Only contact:update should remain

        expect(logger.info).toHaveBeenCalledWith('Handler cache cleared', {
          pattern: 'create',
        });
      });

      it('should handle pattern that matches no entries', () => {
        HandlerCacheManager.clearCache('nonexistent');

        const stats = HandlerCacheManager.getCacheStats();
        expect(stats.totalEntries).toBe(3); // All entries should remain

        expect(logger.info).toHaveBeenCalledWith('Handler cache cleared', {
          pattern: 'nonexistent',
        });
      });

      it('should handle empty pattern', () => {
        // Verify that clearCache('') with empty string pattern does NOT clear entries
        // (as per implementation: if (pattern.length === 0) return;)
        const initialStats = HandlerCacheManager.getCacheStats();
        const entriesBefore = initialStats.totalEntries;
        expect(entriesBefore).toBeGreaterThan(0); // Should have entries from beforeEach

        HandlerCacheManager.clearCache('');

        const stats = HandlerCacheManager.getCacheStats();
        // Empty pattern should leave all entries intact
        expect(stats.totalEntries).toBe(entriesBefore);
      });
    });

    describe('cleanupExpiredEntries', () => {
      it('should remove all expired entries', () => {
        const shortTTLContext: CacheContext = {
          eventName: 'short:event',
          args: [{ id: 1 }],
          config: { enableCaching: true, cacheTTL: 100 },
        };

        const longTTLContext: CacheContext = {
          eventName: 'long:event',
          args: [{ id: 2 }],
          config: { enableCaching: true, cacheTTL: 60000 },
        };

        HandlerCacheManager.setCachedResult(shortTTLContext, { data: 'short' });
        HandlerCacheManager.setCachedResult(longTTLContext, { data: 'long' });

        // Mock time to make short entry expired
        const originalDateNow = Date.now;
        Date.now = vi.fn().mockReturnValue(originalDateNow() + 200);

        try {
          HandlerCacheManager.cleanupExpiredEntries();

          const stats = HandlerCacheManager.getCacheStats();
          expect(stats.totalEntries).toBe(1); // Only long TTL entry remains
          expect(stats.activeEntries).toBe(1);
          expect(stats.expiredEntries).toBe(0);

          expect(logger.debug).toHaveBeenCalledWith(
            'Cleaned up 1 expired cache entries'
          );
        } finally {
          Date.now = originalDateNow;
        }
      });

      it('should not log when no expired entries found', () => {
        const context: CacheContext = {
          eventName: 'test:event',
          args: [{ id: 1 }],
          config: { enableCaching: true, cacheTTL: 60000 },
        };

        HandlerCacheManager.setCachedResult(context, { data: 'test' });
        HandlerCacheManager.cleanupExpiredEntries();

        // Should not log cleanup message since no entries were expired
        expect(logger.debug).not.toHaveBeenCalledWith(
          expect.stringContaining('Cleaned up')
        );
      });

      it('should handle empty cache gracefully', () => {
        HandlerCacheManager.clearCache();
        HandlerCacheManager.cleanupExpiredEntries();

        const stats = HandlerCacheManager.getCacheStats();
        expect(stats.totalEntries).toBe(0);
      });

      it('should remove multiple expired entries', () => {
        // Create multiple entries with very short TTL
        for (let i = 0; i < 5; i++) {
          const context: CacheContext = {
            eventName: `test:event:${i}`,
            args: [{ id: i }],
            config: { enableCaching: true, cacheTTL: 50 },
          };
          HandlerCacheManager.setCachedResult(context, { data: `test${i}` });
        }

        // Mock time to expire all entries
        const originalDateNow = Date.now;
        Date.now = vi.fn().mockReturnValue(originalDateNow() + 100);

        try {
          HandlerCacheManager.cleanupExpiredEntries();

          const stats = HandlerCacheManager.getCacheStats();
          expect(stats.totalEntries).toBe(0);

          expect(logger.debug).toHaveBeenCalledWith(
            'Cleaned up 5 expired cache entries'
          );
        } finally {
          Date.now = originalDateNow;
        }
      });
    });

    describe('getCacheStats', () => {
      it('should return correct stats for empty cache', () => {
        const stats = HandlerCacheManager.getCacheStats();

        expect(stats).toEqual({
          totalEntries: 0,
          expiredEntries: 0,
          activeEntries: 0,
        });
      });

      it('should return correct stats with all active entries', () => {
        const context: CacheContext = {
          eventName: 'test:event',
          args: [{ id: 1 }],
          config: { enableCaching: true, cacheTTL: 60000 },
        };

        HandlerCacheManager.setCachedResult(context, { data: 'test1' });
        HandlerCacheManager.setCachedResult(
          { ...context, eventName: 'test:event2' },
          { data: 'test2' }
        );

        const stats = HandlerCacheManager.getCacheStats();

        expect(stats).toEqual({
          totalEntries: 2,
          expiredEntries: 0,
          activeEntries: 2,
        });
      });

      it('should return correct stats with some expired entries', () => {
        const activeContext: CacheContext = {
          eventName: 'active:event',
          args: [{ id: 1 }],
          config: { enableCaching: true, cacheTTL: 60000 },
        };

        const expiredContext: CacheContext = {
          eventName: 'expired:event',
          args: [{ id: 2 }],
          config: { enableCaching: true, cacheTTL: 100 },
        };

        HandlerCacheManager.setCachedResult(activeContext, { data: 'active' });
        HandlerCacheManager.setCachedResult(expiredContext, {
          data: 'expired',
        });

        // Mock time to expire one entry
        const originalDateNow = Date.now;
        Date.now = vi.fn().mockReturnValue(originalDateNow() + 200);

        try {
          const stats = HandlerCacheManager.getCacheStats();

          expect(stats).toEqual({
            totalEntries: 2,
            expiredEntries: 1,
            activeEntries: 1,
          });
        } finally {
          Date.now = originalDateNow;
        }
      });

      it('should handle edge case where all entries are expired', () => {
        const context: CacheContext = {
          eventName: 'test:event',
          args: [{ id: 1 }],
          config: { enableCaching: true, cacheTTL: 50 },
        };

        HandlerCacheManager.setCachedResult(context, { data: 'test' });

        // Mock time to expire entry
        const originalDateNow = Date.now;
        Date.now = vi.fn().mockReturnValue(originalDateNow() + 100);

        try {
          const stats = HandlerCacheManager.getCacheStats();

          expect(stats).toEqual({
            totalEntries: 1,
            expiredEntries: 1,
            activeEntries: 0,
          });
        } finally {
          Date.now = originalDateNow;
        }
      });
    });
  });

  describe('executeWithCaching', () => {
    it('should execute operation and cache result when cache miss', async () => {
      const mockOperation = vi.fn().mockResolvedValue({ data: 'test result' });
      const context: CacheContext = {
        eventName: 'test:operation',
        args: [{ id: 123 }],
        config: { enableCaching: true },
      };

      const result = await executeWithCaching(context, mockOperation);

      expect(result).toEqual({ data: 'test result' });
      expect(mockOperation).toHaveBeenCalledTimes(1);

      // Verify result was cached
      const cachedResult = HandlerCacheManager.getCachedResult(context);
      expect(cachedResult).toEqual({ data: 'test result' });
    });

    it('should return cached result without executing operation on cache hit', async () => {
      const mockOperation = vi.fn().mockResolvedValue({ data: 'new result' });
      const context: CacheContext = {
        eventName: 'test:operation',
        args: [{ id: 123 }],
        config: { enableCaching: true },
      };

      // Pre-populate cache
      HandlerCacheManager.setCachedResult(context, { data: 'cached result' });

      const result = await executeWithCaching(context, mockOperation);

      expect(result).toEqual({ data: 'cached result' });
      expect(mockOperation).not.toHaveBeenCalled();
    });

    it('should execute operation when caching is disabled', async () => {
      const mockOperation = vi
        .fn()
        .mockResolvedValue({ data: 'uncached result' });
      const context: CacheContext = {
        eventName: 'test:operation',
        args: [{ id: 123 }],
        config: { enableCaching: false },
      };

      const result = await executeWithCaching(context, mockOperation);

      expect(result).toEqual({ data: 'uncached result' });
      expect(mockOperation).toHaveBeenCalledTimes(1);

      // Verify result was not cached
      const stats = HandlerCacheManager.getCacheStats();
      expect(stats.totalEntries).toBe(0);
    });

    it('should handle operation that throws error', async () => {
      const mockError = new Error('Operation failed');
      const mockOperation = vi.fn().mockRejectedValue(mockError);
      const context: CacheContext = {
        eventName: 'test:operation',
        args: [{ id: 123 }],
        config: { enableCaching: true },
      };

      await expect(executeWithCaching(context, mockOperation)).rejects.toThrow(
        'Operation failed'
      );
      expect(mockOperation).toHaveBeenCalledTimes(1);

      // Error should not be cached
      const stats = HandlerCacheManager.getCacheStats();
      expect(stats.totalEntries).toBe(0);
    });

    it('should cache different results for different arguments', async () => {
      const mockOperation1 = vi.fn().mockResolvedValue({ data: 'result1' });
      const mockOperation2 = vi.fn().mockResolvedValue({ data: 'result2' });

      const context1: CacheContext = {
        eventName: 'test:operation',
        args: [{ id: 1 }],
        config: { enableCaching: true },
      };

      const context2: CacheContext = {
        eventName: 'test:operation',
        args: [{ id: 2 }],
        config: { enableCaching: true },
      };

      const result1 = await executeWithCaching(context1, mockOperation1);
      const result2 = await executeWithCaching(context2, mockOperation2);

      expect(result1).toEqual({ data: 'result1' });
      expect(result2).toEqual({ data: 'result2' });

      // Both should be cached separately
      const stats = HandlerCacheManager.getCacheStats();
      expect(stats.totalEntries).toBe(2);

      // Verify separate caching
      const cachedResult1 = HandlerCacheManager.getCachedResult(context1);
      const cachedResult2 = HandlerCacheManager.getCachedResult(context2);

      expect(cachedResult1).toEqual({ data: 'result1' });
      expect(cachedResult2).toEqual({ data: 'result2' });
    });

    it('should handle async operations correctly', async () => {
      const delay = (ms: number) =>
        new Promise((resolve) => setTimeout(resolve, ms));

      const mockOperation = vi.fn().mockImplementation(async () => {
        await delay(10);
        return { data: 'async result' };
      });

      const context: CacheContext = {
        eventName: 'async:operation',
        args: [{ id: 1 }],
        config: { enableCaching: true },
      };

      const start = Date.now();
      const result = await executeWithCaching(context, mockOperation);
      const duration = Date.now() - start;

      expect(result).toEqual({ data: 'async result' });
      expect(duration).toBeGreaterThanOrEqual(10);
      expect(mockOperation).toHaveBeenCalledTimes(1);
    });

    it('should handle operations returning primitive values', async () => {
      const stringOperation = vi.fn().mockResolvedValue('string result');
      const numberOperation = vi.fn().mockResolvedValue(42);
      const booleanOperation = vi.fn().mockResolvedValue(true);

      const stringContext: CacheContext = {
        eventName: 'string:op',
        args: [],
        config: { enableCaching: true },
      };

      const numberContext: CacheContext = {
        eventName: 'number:op',
        args: [],
        config: { enableCaching: true },
      };

      const booleanContext: CacheContext = {
        eventName: 'boolean:op',
        args: [],
        config: { enableCaching: true },
      };

      const stringResult = await executeWithCaching(
        stringContext,
        stringOperation
      );
      const numberResult = await executeWithCaching(
        numberContext,
        numberOperation
      );
      const booleanResult = await executeWithCaching(
        booleanContext,
        booleanOperation
      );

      expect(stringResult).toBe('string result');
      expect(numberResult).toBe(42);
      expect(booleanResult).toBe(true);

      // All should be cached
      const stats = HandlerCacheManager.getCacheStats();
      expect(stats.totalEntries).toBe(3);
    });
  });

  describe('Integration Tests', () => {
    it('should handle complex caching workflow with cleanup', async () => {
      const shortOperation = vi.fn().mockResolvedValue({ data: 'short lived' });
      const longOperation = vi.fn().mockResolvedValue({ data: 'long lived' });

      const shortContext: CacheContext = {
        eventName: 'short:operation',
        args: [{ id: 1 }],
        config: { enableCaching: true, cacheTTL: 100 },
      };

      const longContext: CacheContext = {
        eventName: 'long:operation',
        args: [{ id: 2 }],
        config: { enableCaching: true, cacheTTL: 60000 },
      };

      // Execute operations
      await executeWithCaching(shortContext, shortOperation);
      await executeWithCaching(longContext, longOperation);

      let stats = HandlerCacheManager.getCacheStats();
      expect(stats.totalEntries).toBe(2);

      // Mock time passage to expire short-lived entry
      const originalDateNow = Date.now;
      Date.now = vi.fn().mockReturnValue(originalDateNow() + 200);

      try {
        // Cleanup expired entries
        HandlerCacheManager.cleanupExpiredEntries();

        stats = HandlerCacheManager.getCacheStats();
        expect(stats.totalEntries).toBe(1);
        expect(stats.activeEntries).toBe(1);

        // Verify only long-lived entry remains
        const longResult = HandlerCacheManager.getCachedResult(longContext);
        expect(longResult).toEqual({ data: 'long lived' });

        const shortResult = HandlerCacheManager.getCachedResult(shortContext);
        expect(shortResult).toBeNull();
      } finally {
        Date.now = originalDateNow;
      }
    });

    it('should handle concurrent operations with same cache key', async () => {
      const operation = vi.fn().mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        return { data: 'concurrent result' };
      });

      const context: CacheContext = {
        eventName: 'concurrent:operation',
        args: [{ id: 1 }],
        config: { enableCaching: true },
      };

      // Start multiple concurrent operations with same context
      const promises = Array(3)
        .fill(0)
        .map(() => executeWithCaching(context, operation));

      const results = await Promise.all(promises);

      // All should return the same result
      results.forEach((result) => {
        expect(result).toEqual({ data: 'concurrent result' });
      });

      // Operation should be called multiple times since caching happens after completion
      expect(operation).toHaveBeenCalledTimes(3);

      // But only one result should be cached (last one wins)
      const stats = HandlerCacheManager.getCacheStats();
      expect(stats.totalEntries).toBe(1);
    });
  });

  describe('Edge Cases', () => {
    it('should handle circular references in cache data', () => {
      const circularData: any = { name: 'test' };
      circularData.self = circularData;

      const context: CacheContext = {
        eventName: 'circular:test',
        args: [{ id: 1 }],
        config: { enableCaching: true },
      };

      // Should not throw error when caching circular data
      expect(() => {
        HandlerCacheManager.setCachedResult(context, circularData);
      }).not.toThrow();
    });

    it('should handle cache operations with Date objects in arguments', () => {
      const now = new Date();
      const context: CacheContext = {
        eventName: 'date:operation',
        args: [{ timestamp: now, id: 1 }],
        config: { enableCaching: true },
      };

      const testData = { result: 'success' };
      HandlerCacheManager.setCachedResult(context, testData);

      const result = HandlerCacheManager.getCachedResult(context);
      expect(result).toEqual(testData);
    });

    it('should handle very large cache entries', () => {
      const largeData: any = { items: [] };
      for (let i = 0; i < 10000; i++) {
        largeData.items.push({ id: i, data: `item-${i}` });
      }

      const context: CacheContext = {
        eventName: 'large:data',
        args: [{ id: 1 }],
        config: { enableCaching: true },
      };

      HandlerCacheManager.setCachedResult(context, largeData);
      const result = HandlerCacheManager.getCachedResult(context);

      expect(result).toEqual(largeData);
      expect(result.items).toHaveLength(10000);
    });

    it('should handle undefined TTL gracefully', () => {
      const context: CacheContext = {
        eventName: 'undefined:ttl',
        args: [{ id: 1 }],
        config: { enableCaching: true, cacheTTL: undefined },
      };

      const testData = { result: 'test' };
      HandlerCacheManager.setCachedResult(context, testData);

      const result = HandlerCacheManager.getCachedResult(context);
      expect(result).toEqual(testData);

      // Should use default TTL (300000ms)
      expect(logger.debug).toHaveBeenCalledWith(
        'Cached result for undefined:ttl',
        expect.objectContaining({ ttl: '300s' })
      );
    });
  });
});
