/**
 * Performance Tests for Authentication Services
 * 
 * Tests authentication system performance under load scenarios
 * to validate scalability and response times for PersonalFlow CRM.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { performance } from 'perf_hooks';
import { ClerkAuthenticationService } from '../../src/services/ClerkAuthenticationService';
import { SubscriptionService } from '../../src/services/SubscriptionService';
import { FeatureGatingService } from '../../src/services/FeatureGatingService';
import { DatabaseService } from '../../src/services/BaseService';
import { ClerkSDKIntegration } from '../../src/services/clerk/ClerkSDKIntegration';
import { 
  SignInCredentials, 
  SignUpData, 
  PremiumFeatureType,
  SubscriptionTier 
} from '../../src/types/ClerkTypes';

// Performance test configuration
const LOAD_TEST_CONFIG = {
  CONCURRENT_USERS: 50,
  SEQUENTIAL_OPERATIONS: 100,
  TIMEOUT_THRESHOLD_MS: 5000,
  RESPONSE_TIME_TARGET_MS: 1000,
  MEMORY_LEAK_THRESHOLD_MB: 50,
  CONCURRENT_FEATURE_CHECKS: 200
};

// Mock dependencies for consistent testing
vi.mock('../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn()
  }
}));

describe('Authentication Performance Tests', () => {
  let clerkAuthService: ClerkAuthenticationService;
  let subscriptionService: SubscriptionService;
  let featureGatingService: FeatureGatingService;
  let mockDatabase: ReturnType<typeof vi.fn>;
  let initialMemoryUsage: number;

  beforeAll(async () => {
    // Set up test environment with performance monitoring
    initialMemoryUsage = process.memoryUsage().heapUsed;
    
    // Configure services for performance testing
    mockDatabase = vi.fn().mockReturnValue({
      dbAll: vi.fn(),
      dbGet: vi.fn(),
      dbRun: vi.fn(),
      initialize: vi.fn().mockResolvedValue(undefined),
      shutdown: vi.fn().mockResolvedValue(undefined),
      isConnected: vi.fn().mockReturnValue(true),
      close: vi.fn().mockResolvedValue(undefined),
      query: vi.fn(),
      run: vi.fn(),
      prepare: vi.fn(),
      transaction: vi.fn(),
      getTableNames: vi.fn().mockResolvedValue([
        'clerk_auth_state',
        'subscription_cache', 
        'feature_usage_log',
        'privacy_consents',
        'subscription_upgrades',
        'session_audit',
        'privacy_audit'
      ])
    });

    const database = mockDatabase() as any;
    
    // Set up default mocks for initialization
    database.dbAll.mockImplementation(async (query: string, params?: any[]) => {
      if (query.includes('sqlite_master') && query.includes('type=\'table\'')) {
        // Table exists check - return success
        return [{ name: params?.[0] || 'table_exists' }];
      }
      // Default to empty results for other queries
      return [];
    });
    
    database.dbGet.mockResolvedValue({
      id: 'user-123',
      email: 'test@example.com',
      subscription_tier: 'premium',
      subscription_status: 'active'
    });
    
    clerkAuthService = new ClerkAuthenticationService(database);
    subscriptionService = new SubscriptionService(database);
    featureGatingService = new FeatureGatingService(database, clerkAuthService, subscriptionService);

    // Initialize services
    await clerkAuthService.initialize();
    await subscriptionService.initialize();
    await featureGatingService.initialize();
  });

  afterAll(async () => {
    // Cleanup and memory leak detection
    await clerkAuthService.shutdown();
    await subscriptionService.shutdown();
    await featureGatingService.shutdown();

    const finalMemoryUsage = process.memoryUsage().heapUsed;
    const memoryIncrease = (finalMemoryUsage - initialMemoryUsage) / (1024 * 1024);
    
    expect(memoryIncrease).toBeLessThan(LOAD_TEST_CONFIG.MEMORY_LEAK_THRESHOLD_MB);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    
    // Default mocks for successful operations
    const dbInstance = mockDatabase();
    dbInstance.dbGet.mockResolvedValue({
      id: 'user-123',
      email: 'test@example.com',
      subscription_tier: 'premium',
      subscription_status: 'active'
    });
    
    dbInstance.dbRun.mockResolvedValue({ changes: 1, lastID: 1 });
    
    // Mock dbAll to return successful table existence checks and empty results
    dbInstance.dbAll.mockImplementation(async (query: string, params?: any[]) => {
      if (query.includes('sqlite_master') && query.includes('type=\'table\'')) {
        // Table exists check - return success
        return [{ name: params?.[0] || 'table_exists' }];
      }
      // Default to empty results for other queries
      return [];
    });
  });

  describe('Concurrent Authentication Load Tests', () => {
    it('should handle concurrent sign-in operations under load', async () => {
      const credentials: SignInCredentials = {
        email: 'load.test@example.com',
        password: 'TestPassword123!',
        method: 'password'
      };

      const startTime = performance.now();
      const concurrentPromises: Promise<any>[] = [];

      // Simulate concurrent sign-in attempts
      for (let i = 0; i < LOAD_TEST_CONFIG.CONCURRENT_USERS; i++) {
        const userCredentials = {
          ...credentials,
          email: `user${i}@loadtest.com`
        };
        
        concurrentPromises.push(
          clerkAuthService.signIn(userCredentials)
        );
      }

      const results = await Promise.allSettled(concurrentPromises);
      const endTime = performance.now();
      const totalTime = endTime - startTime;

      // Performance assertions
      expect(totalTime).toBeLessThan(LOAD_TEST_CONFIG.TIMEOUT_THRESHOLD_MS);
      
      const averageResponseTime = totalTime / LOAD_TEST_CONFIG.CONCURRENT_USERS;
      expect(averageResponseTime).toBeLessThan(LOAD_TEST_CONFIG.RESPONSE_TIME_TARGET_MS);

      // All operations should complete (success or known failure)
      const failedOperations = results.filter(result => result.status === 'rejected');
      expect(failedOperations.length).toBe(0);

      console.log(`Concurrent Sign-in Performance:
        - Users: ${LOAD_TEST_CONFIG.CONCURRENT_USERS}
        - Total Time: ${totalTime.toFixed(2)}ms
        - Average Response: ${averageResponseTime.toFixed(2)}ms per user
        - Success Rate: ${((results.length - failedOperations.length) / results.length * 100).toFixed(2)}%`);
    });

    it('should handle concurrent sign-up operations efficiently', async () => {
      const baseUserData: SignUpData = {
        email: 'signup.test@example.com',
        password: 'TestPassword123!',
        firstName: 'Load',
        lastName: 'Test'
      };

      const startTime = performance.now();
      const concurrentPromises: Promise<any>[] = [];

      // Simulate concurrent sign-up attempts
      for (let i = 0; i < LOAD_TEST_CONFIG.CONCURRENT_USERS; i++) {
        const userData = {
          ...baseUserData,
          email: `newuser${i}@loadtest.com`,
          firstName: `User${i}`
        };
        
        concurrentPromises.push(
          clerkAuthService.signUp(userData)
        );
      }

      const results = await Promise.allSettled(concurrentPromises);
      const endTime = performance.now();
      const totalTime = endTime - startTime;

      // Performance assertions
      expect(totalTime).toBeLessThan(LOAD_TEST_CONFIG.TIMEOUT_THRESHOLD_MS);
      
      const averageResponseTime = totalTime / LOAD_TEST_CONFIG.CONCURRENT_USERS;
      expect(averageResponseTime).toBeLessThan(LOAD_TEST_CONFIG.RESPONSE_TIME_TARGET_MS);

      console.log(`Concurrent Sign-up Performance:
        - Users: ${LOAD_TEST_CONFIG.CONCURRENT_USERS}
        - Total Time: ${totalTime.toFixed(2)}ms
        - Average Response: ${averageResponseTime.toFixed(2)}ms per user`);
    });
  });

  describe('Sequential Operation Performance', () => {
    it('should maintain consistent response times under sequential load', async () => {
      const credentials: SignInCredentials = {
        email: 'sequential.test@example.com',
        password: 'TestPassword123!',
        method: 'password'
      };

      const responseTimes: number[] = [];
      
      for (let i = 0; i < LOAD_TEST_CONFIG.SEQUENTIAL_OPERATIONS; i++) {
        const startTime = performance.now();
        
        const result = await clerkAuthService.signIn({
          ...credentials,
          email: `sequential${i}@test.com`
        });
        
        const endTime = performance.now();
        const responseTime = endTime - startTime;
        responseTimes.push(responseTime);
        
        expect(result.success).toBe(true);
      }

      // Calculate performance statistics
      const averageTime = responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length;
      const maxTime = Math.max(...responseTimes);
      const minTime = Math.min(...responseTimes);
      const medianTime = responseTimes.sort((a, b) => a - b)[Math.floor(responseTimes.length / 2)];

      // Performance assertions
      expect(averageTime).toBeLessThan(LOAD_TEST_CONFIG.RESPONSE_TIME_TARGET_MS);
      expect(maxTime).toBeLessThan(LOAD_TEST_CONFIG.RESPONSE_TIME_TARGET_MS * 2);

      // Response time consistency (95% should be within 2x average)
      const consistentResponses = responseTimes.filter(
        time => time <= averageTime * 2
      ).length;
      const consistencyRate = (consistentResponses / responseTimes.length) * 100;
      expect(consistencyRate).toBeGreaterThan(95);

      console.log(`Sequential Authentication Performance:
        - Operations: ${LOAD_TEST_CONFIG.SEQUENTIAL_OPERATIONS}
        - Average: ${averageTime.toFixed(2)}ms
        - Median: ${medianTime.toFixed(2)}ms
        - Min/Max: ${minTime.toFixed(2)}ms / ${maxTime.toFixed(2)}ms
        - Consistency Rate: ${consistencyRate.toFixed(2)}%`);
    });
  });

  describe('Feature Gating Performance Under Load', () => {
    it('should handle concurrent feature access checks efficiently', async () => {
      const userId = 'performance-test-user';
      const features = [
        PremiumFeatureType.AI_COMPANY_INTELLIGENCE,
        PremiumFeatureType.ADVANCED_ANALYTICS,
        PremiumFeatureType.CLOUD_BACKUP,
        PremiumFeatureType.PRIORITY_SUPPORT,
        PremiumFeatureType.CONTACT_MANAGEMENT
      ];

      const startTime = performance.now();
      const concurrentPromises: Promise<any>[] = [];

      // Simulate concurrent feature access checks
      for (let i = 0; i < LOAD_TEST_CONFIG.CONCURRENT_FEATURE_CHECKS; i++) {
        const randomFeature = features[i % features.length];
        const testUserId = `${userId}-${i}`;
        
        concurrentPromises.push(
          featureGatingService.checkFeatureAccess(testUserId, randomFeature)
        );
      }

      const results = await Promise.allSettled(concurrentPromises);
      const endTime = performance.now();
      const totalTime = endTime - startTime;

      // Performance assertions
      expect(totalTime).toBeLessThan(LOAD_TEST_CONFIG.TIMEOUT_THRESHOLD_MS);
      
      const averageResponseTime = totalTime / LOAD_TEST_CONFIG.CONCURRENT_FEATURE_CHECKS;
      expect(averageResponseTime).toBeLessThan(100); // Feature checks should be very fast

      const successfulChecks = results.filter(
        result => result.status === 'fulfilled'
      ).length;
      expect(successfulChecks).toBe(LOAD_TEST_CONFIG.CONCURRENT_FEATURE_CHECKS);

      console.log(`Concurrent Feature Gating Performance:
        - Checks: ${LOAD_TEST_CONFIG.CONCURRENT_FEATURE_CHECKS}
        - Total Time: ${totalTime.toFixed(2)}ms
        - Average Response: ${averageResponseTime.toFixed(2)}ms per check
        - Success Rate: 100%`);
    });
  });

  describe('Subscription Service Performance', () => {
    it('should efficiently handle subscription validation under load', async () => {
      const startTime = performance.now();
      const concurrentPromises: Promise<any>[] = [];

      // Mock subscription data
      const dbInstance2 = mockDatabase();
      dbInstance2.dbGet.mockResolvedValue({
        user_id: 'test-user',
        tier: 'premium',
        status: 'active',
        valid_until: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        features: JSON.stringify(['ai_company_intelligence', 'advanced_analytics'])
      });

      // Simulate concurrent subscription checks
      for (let i = 0; i < LOAD_TEST_CONFIG.CONCURRENT_USERS; i++) {
        concurrentPromises.push(
          subscriptionService.getCurrentSubscription(`user-${i}`)
        );
      }

      const results = await Promise.allSettled(concurrentPromises);
      const endTime = performance.now();
      const totalTime = endTime - startTime;

      // Performance assertions
      expect(totalTime).toBeLessThan(LOAD_TEST_CONFIG.TIMEOUT_THRESHOLD_MS);
      
      const averageResponseTime = totalTime / LOAD_TEST_CONFIG.CONCURRENT_USERS;
      expect(averageResponseTime).toBeLessThan(500); // Subscription checks should be fast

      console.log(`Subscription Validation Performance:
        - Users: ${LOAD_TEST_CONFIG.CONCURRENT_USERS}
        - Total Time: ${totalTime.toFixed(2)}ms
        - Average Response: ${averageResponseTime.toFixed(2)}ms per user`);
    });

    it('should handle subscription upgrades efficiently in sequence', async () => {
      const responseTimes: number[] = [];

      for (let i = 0; i < 50; i++) {
        const startTime = performance.now();
        
        const result = await subscriptionService.upgradeSubscription(
          `user-${i}`,
          SubscriptionTier.PREMIUM
        );
        
        const endTime = performance.now();
        responseTimes.push(endTime - startTime);
        
        expect(result.success).toBe(true);
      }

      const averageTime = responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length;
      expect(averageTime).toBeLessThan(800);

      console.log(`Subscription Upgrade Performance:
        - Operations: 50
        - Average Time: ${averageTime.toFixed(2)}ms`);
    });
  });

  describe('Memory and Resource Management', () => {
    it('should not leak memory during extended authentication operations', async () => {
      const initialHeap = process.memoryUsage().heapUsed;
      
      // Perform many authentication operations
      for (let i = 0; i < 1000; i++) {
        const credentials: SignInCredentials = {
          email: `memory.test${i}@example.com`,
          password: 'TestPassword123!',
          method: 'password'
        };
        
        await clerkAuthService.signIn(credentials);
        
        // Force garbage collection every 100 operations
        if (i % 100 === 0 && global.gc) {
          global.gc();
        }
      }

      // Force final garbage collection
      if (global.gc) {
        global.gc();
      }

      const finalHeap = process.memoryUsage().heapUsed;
      const memoryIncrease = (finalHeap - initialHeap) / (1024 * 1024);
      
      // Should not increase by more than 10MB after GC
      expect(memoryIncrease).toBeLessThan(10);

      console.log(`Memory Usage Test:
        - Operations: 1000
        - Memory Increase: ${memoryIncrease.toFixed(2)}MB
        - Within Limits: ${memoryIncrease < 10 ? 'Yes' : 'No'}`);
    });

    it('should handle service restart efficiently', async () => {
      const restartTimes: number[] = [];

      for (let i = 0; i < 10; i++) {
        const startTime = performance.now();
        
        await clerkAuthService.shutdown();
        await clerkAuthService.initialize();
        
        const endTime = performance.now();
        restartTimes.push(endTime - startTime);
      }

      const averageRestartTime = restartTimes.reduce((a, b) => a + b, 0) / restartTimes.length;
      expect(averageRestartTime).toBeLessThan(1000); // Should restart in under 1 second

      console.log(`Service Restart Performance:
        - Restarts: 10
        - Average Time: ${averageRestartTime.toFixed(2)}ms`);
    });
  });

  describe('Stress Testing', () => {
    it('should maintain functionality under extreme load', async () => {
      // Simulate extreme load scenario
      const EXTREME_LOAD_USERS = 200;
      const batchSize = 25;
      const batches = Math.ceil(EXTREME_LOAD_USERS / batchSize);
      
      let totalSuccessful = 0;
      let totalTime = 0;

      for (let batch = 0; batch < batches; batch++) {
        const batchStartTime = performance.now();
        const batchPromises: Promise<any>[] = [];

        for (let i = 0; i < batchSize; i++) {
          const userIndex = batch * batchSize + i;
          
          batchPromises.push(
            clerkAuthService.signIn({
              email: `stress${userIndex}@test.com`,
              password: 'TestPassword123!',
              method: 'password'
            })
          );
        }

        const batchResults = await Promise.allSettled(batchPromises);
        const batchEndTime = performance.now();
        
        totalTime += (batchEndTime - batchStartTime);
        totalSuccessful += batchResults.filter(r => r.status === 'fulfilled').length;

        // Small delay between batches to prevent overwhelming
        await new Promise(resolve => setTimeout(resolve, 100));
      }

      const averageTimePerUser = totalTime / EXTREME_LOAD_USERS;
      const successRate = (totalSuccessful / EXTREME_LOAD_USERS) * 100;

      expect(successRate).toBeGreaterThan(95); // 95% success rate under stress
      expect(averageTimePerUser).toBeLessThan(2000); // Under 2s per user even under stress

      console.log(`Extreme Load Stress Test:
        - Total Users: ${EXTREME_LOAD_USERS}
        - Success Rate: ${successRate.toFixed(2)}%
        - Average Time: ${averageTimePerUser.toFixed(2)}ms per user
        - Total Time: ${totalTime.toFixed(2)}ms`);
    });
  });

  describe('Database Performance Under Load', () => {
    it('should handle database operations efficiently under concurrent load', async () => {
      let queryCount = 0;
      let totalQueryTime = 0;

      // Mock database with timing
      const dbInstance3 = mockDatabase();
      dbInstance3.dbGet.mockImplementation(async (...args) => {
        const start = performance.now();
        queryCount++;
        
        // Simulate realistic database response time
        await new Promise(resolve => setTimeout(resolve, Math.random() * 10 + 5));
        
        totalQueryTime += (performance.now() - start);
        
        return {
          id: 'user-123',
          email: 'test@example.com',
          subscription_tier: 'premium'
        };
      });

      const concurrentPromises: Promise<any>[] = [];

      // Generate concurrent database operations
      for (let i = 0; i < 100; i++) {
        concurrentPromises.push(
          subscriptionService.getCurrentSubscription(`user-${i}`)
        );
      }

      await Promise.allSettled(concurrentPromises);

      const averageQueryTime = totalQueryTime / queryCount;
      expect(averageQueryTime).toBeLessThan(100); // Queries should be fast
      expect(queryCount).toBe(100); // All queries should execute

      console.log(`Database Performance:
        - Queries: ${queryCount}
        - Average Query Time: ${averageQueryTime.toFixed(2)}ms
        - Total Query Time: ${totalQueryTime.toFixed(2)}ms`);
    });
  });
});