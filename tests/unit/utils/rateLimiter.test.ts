/**
 * Tests for Rate Limiting Utility
 */

// Mock logger before importing anything
jest.mock('../../../src/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
    error: jest.fn()
  }
}));

import {
  RateLimiter,
  RateLimiterManager,
  rateLimiterManager,
  createRateLimitMiddleware,
  RATE_LIMIT_CONFIGS,
  RateLimitConfig,
  RateLimitResult
} from '../../../src/utils/rateLimiter';

describe('Rate Limiting System', () => {
  const activeRateLimiters: RateLimiter[] = [];
  const activeManagers: RateLimiterManager[] = [];

  beforeEach(() => {
    jest.clearAllMocks();
    // Clear any existing rate limiters
    const testManager = new RateLimiterManager();
    testManager.destroy();
  });

  afterEach(() => {
    // Clean up all rate limiters created during tests
    activeRateLimiters.forEach(limiter => {
      try {
        limiter.destroy();
      } catch (error) {
        // Ignore cleanup errors
      }
    });
    activeRateLimiters.length = 0;

    // Clean up all managers created during tests
    activeManagers.forEach(manager => {
      try {
        manager.destroy();
      } catch (error) {
        // Ignore cleanup errors
      }
    });
    activeManagers.length = 0;

    jest.clearAllTimers();
  });

  describe('RateLimiter', () => {
    it('should allow requests within the rate limit', () => {
      const config: RateLimitConfig = {
        windowMs: 60000, // 1 minute
        maxRequests: 5
      };
      
      const limiter = new RateLimiter(config);
      activeRateLimiters.push(limiter);
      
      // Should allow first 5 requests
      for (let i = 0; i < 5; i++) {
        const result = limiter.check({ userId: 'test-user' });
        expect(result.allowed).toBe(true);
        expect(result.remainingRequests).toBe(4 - i);
        expect(result.totalRequests).toBe(i + 1);
      }
      
      // 6th request should be blocked
      const result = limiter.check({ userId: 'test-user' });
      expect(result.allowed).toBe(false);
      expect(result.remainingRequests).toBe(0);
      expect(result.totalRequests).toBe(5);
    });

    it('should handle different users separately', () => {
      const config: RateLimitConfig = {
        windowMs: 60000,
        maxRequests: 2,
        keyGenerator: (args) => `user:${args.userId}`
      };
      
      const limiter = new RateLimiter(config);
      activeRateLimiters.push(limiter);
      
      // User 1 makes 2 requests
      expect(limiter.check({ userId: 'user1' }).allowed).toBe(true);
      expect(limiter.check({ userId: 'user1' }).allowed).toBe(true);
      expect(limiter.check({ userId: 'user1' }).allowed).toBe(false);
      
      // User 2 should still be allowed
      expect(limiter.check({ userId: 'user2' }).allowed).toBe(true);
      expect(limiter.check({ userId: 'user2' }).allowed).toBe(true);
      expect(limiter.check({ userId: 'user2' }).allowed).toBe(false);
    });

    it('should support burst requests', () => {
      const config: RateLimitConfig = {
        windowMs: 60000,
        maxRequests: 3,
        enableBurst: true,
        burstLimit: 2
      };
      
      const limiter = new RateLimiter(config);
      activeRateLimiters.push(limiter);
      
      // Use up normal requests
      for (let i = 0; i < 3; i++) {
        expect(limiter.check().allowed).toBe(true);
      }
      
      // Should allow burst requests
      expect(limiter.check().allowed).toBe(true); // 1st burst
      expect(limiter.check().allowed).toBe(true); // 2nd burst
      
      // No more burst allowed
      expect(limiter.check().allowed).toBe(false);
    });

    it('should reset window after time expires', async () => {
      jest.useFakeTimers();
      
      const config: RateLimitConfig = {
        windowMs: 60000, // 1 minute
        maxRequests: 2
      };
      
      const limiter = new RateLimiter(config);
      activeRateLimiters.push(limiter);
      
      // Use up requests
      expect(limiter.check().allowed).toBe(true);
      expect(limiter.check().allowed).toBe(true);
      expect(limiter.check().allowed).toBe(false);
      
      // Advance time by 1 minute
      jest.advanceTimersByTime(60000);
      
      // Should allow requests again
      expect(limiter.check().allowed).toBe(true);
      expect(limiter.check().allowed).toBe(true);
      
      jest.useRealTimers();
    });

    it('should apply block duration when configured', async () => {
      jest.useFakeTimers();
      
      const config: RateLimitConfig = {
        windowMs: 60000,
        maxRequests: 1,
        blockDuration: 30000 // 30 seconds additional block
      };
      
      const limiter = new RateLimiter(config);
      activeRateLimiters.push(limiter);
      
      // Use up requests
      expect(limiter.check().allowed).toBe(true);
      const blockedResult = limiter.check();
      expect(blockedResult.allowed).toBe(false);
      expect(blockedResult.blockUntil).toBeDefined();
      
      // Even after window expires, should still be blocked
      jest.advanceTimersByTime(60000);
      expect(limiter.check().allowed).toBe(false);
      
      // After block duration, should be allowed
      jest.advanceTimersByTime(30000);
      expect(limiter.check().allowed).toBe(true);
      
      jest.useRealTimers();
    });

    it('should skip counting successful/failed requests when configured', () => {
      const config: RateLimitConfig = {
        windowMs: 60000,
        maxRequests: 2,
        skipSuccessfulRequests: true
      };
      
      const limiter = new RateLimiter(config);
      activeRateLimiters.push(limiter);
      
      // Make requests
      expect(limiter.check().allowed).toBe(true);
      expect(limiter.check().allowed).toBe(true);
      expect(limiter.check().allowed).toBe(false);
      
      // Record successful requests - should reduce count
      limiter.record({}, true);
      limiter.record({}, true);
      
      // Should allow more requests
      expect(limiter.check().allowed).toBe(true);
    });

    it('should provide accurate status information', () => {
      const config: RateLimitConfig = {
        windowMs: 60000,
        maxRequests: 5
      };
      
      const limiter = new RateLimiter(config);
      activeRateLimiters.push(limiter);
      
      // Make some requests
      limiter.check();
      limiter.check();
      limiter.check();
      
      const status = limiter.getStatus();
      expect(status.totalRequests).toBe(3);
      expect(status.remainingRequests).toBe(2);
      expect(status.allowed).toBe(true);
    });

    it('should reset specific keys', () => {
      const config: RateLimitConfig = {
        windowMs: 60000,
        maxRequests: 1,
        keyGenerator: (args) => `user:${args.userId}`
      };
      
      const limiter = new RateLimiter(config);
      activeRateLimiters.push(limiter);
      
      // User1 hits limit
      expect(limiter.check({ userId: 'user1' }).allowed).toBe(true);
      expect(limiter.check({ userId: 'user1' }).allowed).toBe(false);
      
      // Reset user1
      limiter.reset({ userId: 'user1' });
      
      // User1 should be allowed again
      expect(limiter.check({ userId: 'user1' }).allowed).toBe(true);
    });

    it('should provide statistics', () => {
      const config: RateLimitConfig = {
        windowMs: 60000,
        maxRequests: 5
      };
      
      const limiter = new RateLimiter(config);
      activeRateLimiters.push(limiter);
      
      // Make some requests
      limiter.check({ userId: 'user1' });
      limiter.check({ userId: 'user2' });
      
      const stats = limiter.getStats();
      expect(stats.totalEntries).toBe(2);
      expect(stats.activeWindows).toBe(2);
      expect(stats.blockedEntries).toBe(0);
      expect(typeof stats.memoryUsage).toBe('number');
    });

    it('should clean up expired entries', async () => {
      jest.useFakeTimers();
      
      const config: RateLimitConfig = {
        windowMs: 60000,
        maxRequests: 5
      };
      
      const limiter = new RateLimiter(config);
      activeRateLimiters.push(limiter);
      
      // Make requests to create entries
      limiter.check({ userId: 'user1' });
      limiter.check({ userId: 'user2' });
      
      expect(limiter.getStats().totalEntries).toBe(2);
      
      // Advance time past window + cleanup interval
      jest.advanceTimersByTime(65 * 60 * 1000); // 65 minutes
      
      // Since we disabled automatic cleanup in tests, manually trigger cleanup
      (limiter as any).cleanup();
      
      // Entries should be cleaned up
      expect(limiter.getStats().totalEntries).toBe(0);
      
      jest.useRealTimers();
    });

    it('should destroy properly', () => {
      const config: RateLimitConfig = {
        windowMs: 60000,
        maxRequests: 5
      };
      
      const limiter = new RateLimiter(config);
      activeRateLimiters.push(limiter);
      
      // Make requests to create entries
      limiter.check({ userId: 'user1' });
      expect(limiter.getStats().totalEntries).toBe(1);
      
      // Destroy limiter
      limiter.destroy();
      
      // Stats should be reset
      expect(limiter.getStats().totalEntries).toBe(0);
    });
  });

  describe('RateLimiterManager', () => {
    it('should create and manage multiple limiters', () => {
      const manager = new RateLimiterManager();
      activeManagers.push(manager);
      
      const config1: RateLimitConfig = {
        windowMs: 60000,
        maxRequests: 5
      };
      
      const config2: RateLimitConfig = {
        windowMs: 30000,
        maxRequests: 10
      };
      
      const limiter1 = manager.getLimiter('test1', config1);
      const limiter2 = manager.getLimiter('test2', config2);
      
      expect(limiter1).toBeDefined();
      expect(limiter2).toBeDefined();
      expect(limiter1).not.toBe(limiter2);
      
      // Getting same limiter again should return same instance
      const limiter1Again = manager.getLimiter('test1');
      expect(limiter1Again).toBe(limiter1);
    });

    it('should initialize predefined limiters', () => {
      const manager = new RateLimiterManager();
      activeManagers.push(manager);
      manager.initializePredefinedLimiters();
      
      // Check that predefined limiters exist
      const result1 = manager.checkLimit('contact_operations');
      const result2 = manager.checkLimit('linkedin_enrichment');
      const result3 = manager.checkLimit('ai_requests');
      
      expect(result1.allowed).toBe(true);
      expect(result2.allowed).toBe(true);
      expect(result3.allowed).toBe(true);
    });

    it('should handle missing limiters gracefully', () => {
      const manager = new RateLimiterManager();
      activeManagers.push(manager);
      
      const result = manager.checkLimit('nonexistent');
      expect(result.allowed).toBe(true);
      expect(result.remainingRequests).toBe(999);
    });

    it('should record results correctly', () => {
      const manager = new RateLimiterManager();
      activeManagers.push(manager);
      
      const config: RateLimitConfig = {
        windowMs: 60000,
        maxRequests: 2,
        skipSuccessfulRequests: true
      };
      
      manager.getLimiter('test', config);
      
      // Use up requests
      expect(manager.checkLimit('test').allowed).toBe(true);
      expect(manager.checkLimit('test').allowed).toBe(true);
      expect(manager.checkLimit('test').allowed).toBe(false);
      
      // Record successful results
      manager.recordResult('test', {}, true);
      manager.recordResult('test', {}, true);
      
      // Should allow more requests
      expect(manager.checkLimit('test').allowed).toBe(true);
    });

    it('should provide stats for all limiters', () => {
      const manager = new RateLimiterManager();
      activeManagers.push(manager);
      manager.initializePredefinedLimiters();
      
      // Make some requests
      manager.checkLimit('contact_operations');
      manager.checkLimit('linkedin_enrichment');
      
      const stats = manager.getAllStats();
      expect(typeof stats).toBe('object');
      expect(stats['contact_operations']).toBeDefined();
      expect(stats['linkedin_enrichment']).toBeDefined();
    });

    it('should destroy all limiters', () => {
      const manager = new RateLimiterManager();
      activeManagers.push(manager);
      manager.initializePredefinedLimiters();
      
      // Make requests to create entries
      manager.checkLimit('contact_operations');
      manager.checkLimit('linkedin_enrichment');
      
      let stats = manager.getAllStats();
      expect(Object.keys(stats).length).toBeGreaterThan(0);
      
      // Destroy all
      manager.destroy();
      
      stats = manager.getAllStats();
      expect(Object.keys(stats).length).toBe(0);
    });
  });

  describe('Rate Limit Middleware', () => {
    beforeEach(() => {
      // Clean up the global rate limiter manager before each test
      rateLimiterManager.destroy();
    });

    it('should create middleware that blocks on rate limit', async () => {
      const config: RateLimitConfig = {
        windowMs: 60000,
        maxRequests: 1
      };
      
      // Use the global rateLimiterManager that the middleware uses
      rateLimiterManager.getLimiter('test', config);
      const middleware = createRateLimitMiddleware('test');
      
      let callCount = 0;
      const mockNext = jest.fn(() => {
        callCount++;
        return Promise.resolve(`result-${callCount}`);
      });
      
      // First call should succeed
      const result1 = await middleware({}, mockNext);
      expect(result1).toBe('result-1');
      expect(mockNext).toHaveBeenCalledTimes(1);
      
      // Second call should be blocked
      await expect(middleware({}, mockNext)).rejects.toThrow('Rate limit exceeded');
      expect(mockNext).toHaveBeenCalledTimes(1); // Should not call next again
    });

    it('should record success/failure results', async () => {
      const config: RateLimitConfig = {
        windowMs: 60000,
        maxRequests: 5
      };
      
      // Use the global rateLimiterManager that the middleware uses
      rateLimiterManager.getLimiter('test', config);
      const middleware = createRateLimitMiddleware('test');
      
      const successNext = jest.fn(() => Promise.resolve('success'));
      const failNext = jest.fn(() => Promise.reject(new Error('test error')));
      
      // Use up requests
      await middleware({}, successNext);
      await expect(middleware({}, failNext)).rejects.toThrow('test error');
      
      // Failed request shouldn't count, so should allow another
      await middleware({}, successNext);
      
      expect(successNext).toHaveBeenCalledTimes(2);
      expect(failNext).toHaveBeenCalledTimes(1);
    });
  });

  describe('Rate Limit Configurations', () => {
    it('should have valid predefined configurations', () => {
      expect(RATE_LIMIT_CONFIGS.CONTACT_OPERATIONS).toBeDefined();
      expect(RATE_LIMIT_CONFIGS.CONTACT_CREATION).toBeDefined();
      expect(RATE_LIMIT_CONFIGS.LINKEDIN_ENRICHMENT).toBeDefined();
      expect(RATE_LIMIT_CONFIGS.AI_REQUESTS).toBeDefined();
      expect(RATE_LIMIT_CONFIGS.SEARCH_OPERATIONS).toBeDefined();
      expect(RATE_LIMIT_CONFIGS.CSV_IMPORT).toBeDefined();
      expect(RATE_LIMIT_CONFIGS.EMAIL_SYNC).toBeDefined();
      expect(RATE_LIMIT_CONFIGS.GENERAL_API).toBeDefined();
      
      // Check that all configs have required properties
      Object.values(RATE_LIMIT_CONFIGS).forEach(config => {
        expect(config.windowMs).toBeGreaterThan(0);
        expect(config.maxRequests).toBeGreaterThan(0);
      });
    });

    it('should have reasonable limits for different operations', () => {
      // Contact creation should be more restrictive than general operations
      expect(RATE_LIMIT_CONFIGS.CONTACT_CREATION.maxRequests)
        .toBeLessThan(RATE_LIMIT_CONFIGS.CONTACT_OPERATIONS.maxRequests);
      
      // CSV import should be the most restrictive
      expect(RATE_LIMIT_CONFIGS.CSV_IMPORT.maxRequests)
        .toBeLessThan(RATE_LIMIT_CONFIGS.CONTACT_CREATION.maxRequests);
      
      // LinkedIn enrichment should have longer block duration
      expect(RATE_LIMIT_CONFIGS.LINKEDIN_ENRICHMENT.blockDuration)
        .toBeGreaterThan(RATE_LIMIT_CONFIGS.CONTACT_OPERATIONS.blockDuration || 0);
    });
  });

  describe('Integration Tests', () => {
    it('should work with the global rate limiter manager', () => {
      // Test the global instance
      rateLimiterManager.initializePredefinedLimiters();
      
      // Test contact operations
      const result1 = rateLimiterManager.checkLimit('contact_operations');
      expect(result1.allowed).toBe(true);
      
      // Test LinkedIn enrichment
      const result2 = rateLimiterManager.checkLimit('linkedin_enrichment');
      expect(result2.allowed).toBe(true);
      
      // Record results
      rateLimiterManager.recordResult('contact_operations', {}, true);
      rateLimiterManager.recordResult('linkedin_enrichment', {}, false);
      
      // Check stats
      const stats = rateLimiterManager.getAllStats();
      expect(stats).toBeDefined();
      expect(typeof stats).toBe('object');
    });

    it('should handle high load scenarios', () => {
      const manager = new RateLimiterManager();
      activeManagers.push(manager);
      const config: RateLimitConfig = {
        windowMs: 60000,
        maxRequests: 100
      };
      
      manager.getLimiter('load-test', config);
      
      // Simulate high load with a single user to test rate limiting
      let allowedCount = 0;
      let blockedCount = 0;
      
      for (let i = 0; i < 150; i++) {
        // Use single user to trigger rate limiting after 100 requests
        const result = manager.checkLimit('load-test', { userId: 'test-user' });
        if (result.allowed) {
          allowedCount++;
        } else {
          blockedCount++;
        }
      }
      
      // Should have some blocked requests
      expect(blockedCount).toBeGreaterThan(0);
      expect(allowedCount).toBeLessThanOrEqual(100);
      
      const stats = manager.getAllStats();
      expect(stats['load-test'].totalEntries).toBeGreaterThan(0);
    });
  });
}); 