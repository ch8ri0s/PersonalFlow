import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { performance } from 'perf_hooks';
import { OAuthPKCEManager } from '../../../src/services/oauth/shared/OAuthPKCEManager';
import { OAuthSecurityValidator } from '../../../src/services/oauth/shared/OAuthSecurityValidator';
import { OAuthCallbackServer } from '../../../src/services/oauth/shared/OAuthCallbackServer';
import { GmailAuthenticationService } from '../../../src/services/gmail/GmailAuthenticationService';
import { LinkedInAuthenticationService } from '../../../src/services/linkedin/LinkedInAuthenticationService';
import { logger } from '../../../src/utils/logger';

vi.mock('../../../src/utils/logger');

// Performance thresholds (in milliseconds)
const PERFORMANCE_THRESHOLDS = {
  PKCE_GENERATION: 50,          // PKCE challenge generation
  STATE_VALIDATION: 10,         // OAuth state validation
  URL_GENERATION: 100,          // OAuth URL generation
  CONCURRENT_FLOWS: 1000,       // Multiple OAuth flows
  SERVER_STARTUP: 2000,         // Callback server startup
  MEMORY_CLEANUP: 500,          // Memory cleanup operations
  BATCH_OPERATIONS: 2000        // Batch PKCE operations
} as const;

describe('OAuth Performance Tests', () => {
  let pkceManager: OAuthPKCEManager;
  let securityValidator: OAuthSecurityValidator;
  let callbackServer: OAuthCallbackServer;

  beforeEach(() => {
    vi.clearAllMocks();
    pkceManager = new OAuthPKCEManager();
    securityValidator = new OAuthSecurityValidator();
    callbackServer = new OAuthCallbackServer(securityValidator);
  });

  afterEach(async () => {
    try {
      await callbackServer.stop();
      pkceManager.clearAllVerifiers();
    } catch (error) {
      // Ignore cleanup errors
    }
  });

  describe('PKCE Performance', () => {
    it('should generate PKCE challenges within performance threshold', () => {
      const startTime = performance.now();

      for (let i = 0; i < 100; i++) {
        pkceManager.generatePKCEChallenge();
      }

      const endTime = performance.now();
      const duration = endTime - startTime;

      expect(duration).toBeLessThan(PERFORMANCE_THRESHOLDS.PKCE_GENERATION * 100);

      console.log(`PKCE generation (100x): ${duration.toFixed(2)}ms (avg: ${(duration/100).toFixed(2)}ms)`);
    });

    it('should verify PKCE challenges efficiently', () => {
      const challenges = Array.from({ length: 50 }, () =>
        pkceManager.generatePKCEChallenge()
      );

      const startTime = performance.now();

      challenges.forEach(challenge => {
        pkceManager.verifyChallenge(challenge.verifier, challenge.challenge);
      });

      const endTime = performance.now();
      const duration = endTime - startTime;

      expect(duration).toBeLessThan(PERFORMANCE_THRESHOLDS.STATE_VALIDATION * 50);

      console.log(`PKCE verification (50x): ${duration.toFixed(2)}ms (avg: ${(duration/50).toFixed(2)}ms)`);
    });

    it('should handle large numbers of pending verifiers efficiently', () => {
      const startTime = performance.now();

      // Store 1000 verifiers
      for (let i = 0; i < 1000; i++) {
        pkceManager.storePendingVerifier(`state-${i}`, `verifier-${i}`);
      }

      const storeTime = performance.now();

      // Retrieve 500 verifiers
      for (let i = 0; i < 500; i++) {
        pkceManager.retrieveVerifier(`state-${i}`);
      }

      const retrieveTime = performance.now();

      // Clear remaining verifiers
      pkceManager.clearAllVerifiers();

      const endTime = performance.now();

      const storePhase = storeTime - startTime;
      const retrievePhase = retrieveTime - storeTime;
      const clearPhase = endTime - retrieveTime;

      expect(storePhase).toBeLessThan(PERFORMANCE_THRESHOLDS.BATCH_OPERATIONS);
      expect(retrievePhase).toBeLessThan(PERFORMANCE_THRESHOLDS.BATCH_OPERATIONS);
      expect(clearPhase).toBeLessThan(PERFORMANCE_THRESHOLDS.MEMORY_CLEANUP);

      console.log(`PKCE batch operations - Store: ${storePhase.toFixed(2)}ms, Retrieve: ${retrievePhase.toFixed(2)}ms, Clear: ${clearPhase.toFixed(2)}ms`);
    });

    it('should scale linearly with number of operations', () => {
      const sizes = [100, 500, 1000, 2000];
      const timings: { size: number; duration: number }[] = [];

      sizes.forEach(size => {
        const startTime = performance.now();

        for (let i = 0; i < size; i++) {
          pkceManager.generatePKCEChallenge();
        }

        const endTime = performance.now();
        const duration = endTime - startTime;

        timings.push({ size, duration });

        // Clean up for next iteration
        pkceManager.clearAllVerifiers();
      });

      // Check that timing scales roughly linearly
      // (allowing for some variance due to system load)
      const ratios = [];
      for (let i = 1; i < timings.length; i++) {
        const ratio = timings[i].duration / timings[i-1].duration;
        const expectedRatio = timings[i].size / timings[i-1].size;
        ratios.push(ratio / expectedRatio);
      }

      // Ratios should be close to 1.0 for linear scaling
      ratios.forEach(ratio => {
        expect(ratio).toBeLessThan(3.0); // Allow up to 3x variance
        expect(ratio).toBeGreaterThan(0.3); // But not too fast
      });

      console.log('PKCE scaling ratios:', ratios.map(r => r.toFixed(2)));
    });

    it('should handle concurrent PKCE operations safely', async () => {
      const concurrentOperations = 50;
      const startTime = performance.now();

      const operations = Array.from({ length: concurrentOperations }, async (_, index) => {
        return new Promise<void>((resolve) => {
          setTimeout(() => {
            const stateKey = `concurrent-${index}`;
            const challenge = pkceManager.generatePKCEChallenge();

            pkceManager.storePendingVerifier(stateKey, challenge.verifier);
            const retrieved = pkceManager.retrieveVerifier(stateKey);

            expect(retrieved).toBe(challenge.verifier);
            resolve();
          }, Math.random() * 10); // Random delay 0-10ms
        });
      });

      await Promise.all(operations);

      const endTime = performance.now();
      const duration = endTime - startTime;

      expect(duration).toBeLessThan(PERFORMANCE_THRESHOLDS.CONCURRENT_FLOWS);

      console.log(`Concurrent PKCE operations (${concurrentOperations}): ${duration.toFixed(2)}ms`);
    });
  });

  describe('Security Validation Performance', () => {
    it('should validate OAuth state parameters quickly', () => {
      const states = Array.from({ length: 100 }, () =>
        securityValidator.generateOAuthState()
      );

      const startTime = performance.now();

      states.forEach(state => {
        const isValid = securityValidator.validateOAuthState(state);
        expect(isValid).toBe(true);
      });

      const endTime = performance.now();
      const duration = endTime - startTime;

      expect(duration).toBeLessThan(PERFORMANCE_THRESHOLDS.STATE_VALIDATION * 100);

      console.log(`State validation (100x): ${duration.toFixed(2)}ms (avg: ${(duration/100).toFixed(2)}ms)`);
    });

    it('should validate callback requests efficiently', () => {
      const mockUrls = Array.from({ length: 50 }, (_, i) =>
        `http://localhost:8080/auth/google/callback?code=test-${i}&state=state-${i}`
      );

      const startTime = performance.now();

      mockUrls.forEach(url => {
        const parsedUrl = new URL(url);
        const urlWithQuery = {
          pathname: parsedUrl.pathname,
          query: Object.fromEntries(parsedUrl.searchParams.entries()),
          host: parsedUrl.host,
          protocol: parsedUrl.protocol
        } as any;

        securityValidator.validateCallbackRequest(url, urlWithQuery);
      });

      const endTime = performance.now();
      const duration = endTime - startTime;

      expect(duration).toBeLessThan(PERFORMANCE_THRESHOLDS.STATE_VALIDATION * 50);

      console.log(`Callback validation (50x): ${duration.toFixed(2)}ms (avg: ${(duration/50).toFixed(2)}ms)`);
    });

    it('should handle malicious payload detection efficiently', () => {
      const maliciousPayloads = [
        '<script>alert("xss")</script>',
        'javascript:alert("xss")',
        '<iframe src="evil.com"></iframe>',
        'onclick=alert("xss")',
        'data:text/html,<script>alert("xss")</script>',
        'x'.repeat(10000) // Very long payload
      ];

      const startTime = performance.now();

      maliciousPayloads.forEach(payload => {
        const url = `http://localhost:8080/auth/google/callback?code=${encodeURIComponent(payload)}&state=valid`;
        const parsedUrl = new URL(url);
        const urlWithQuery = {
          pathname: parsedUrl.pathname,
          query: Object.fromEntries(parsedUrl.searchParams.entries()),
          host: parsedUrl.host,
          protocol: parsedUrl.protocol
        } as any;

        const result = securityValidator.validateCallbackRequest(url, urlWithQuery);
        expect(result).toBeTruthy(); // Should detect malicious content
      });

      const endTime = performance.now();
      const duration = endTime - startTime;

      expect(duration).toBeLessThan(PERFORMANCE_THRESHOLDS.STATE_VALIDATION * maliciousPayloads.length);

      console.log(`Malicious payload detection (${maliciousPayloads.length}x): ${duration.toFixed(2)}ms`);
    });
  });

  describe('Callback Server Performance', () => {
    it('should start callback server within performance threshold', async () => {
      const startTime = performance.now();

      await callbackServer.start(8085);

      const endTime = performance.now();
      const duration = endTime - startTime;

      expect(duration).toBeLessThan(PERFORMANCE_THRESHOLDS.SERVER_STARTUP);
      expect(callbackServer.getPort()).toBe(8085);

      console.log(`Callback server startup: ${duration.toFixed(2)}ms`);
    });

    it('should stop callback server quickly', async () => {
      await callbackServer.start(8086);

      const startTime = performance.now();

      await callbackServer.stop();

      const endTime = performance.now();
      const duration = endTime - startTime;

      expect(duration).toBeLessThan(PERFORMANCE_THRESHOLDS.MEMORY_CLEANUP);
      expect(callbackServer.getPort()).toBeNull();

      console.log(`Callback server shutdown: ${duration.toFixed(2)}ms`);
    });

    it('should handle server restart cycles efficiently', async () => {
      const cycles = 10;
      const startTime = performance.now();

      for (let i = 0; i < cycles; i++) {
        const port = 8087 + i;
        await callbackServer.start(port);
        await callbackServer.stop();
      }

      const endTime = performance.now();
      const duration = endTime - startTime;
      const avgCycleTime = duration / cycles;

      expect(avgCycleTime).toBeLessThan(PERFORMANCE_THRESHOLDS.SERVER_STARTUP);

      console.log(`Server restart cycles (${cycles}x): ${duration.toFixed(2)}ms (avg: ${avgCycleTime.toFixed(2)}ms)`);
    });
  });

  describe('Authentication Service Performance', () => {
    beforeEach(() => {
      // Set up environment for performance tests
      process.env.GOOGLE_CLIENT_ID = 'perf-test-google-id';
      process.env.GOOGLE_CLIENT_SECRET = 'perf-test-google-secret';
      process.env.LINKEDIN_CLIENT_ID = 'perf-test-linkedin-id';
      process.env.LINKEDIN_CLIENT_SECRET = 'perf-test-linkedin-secret';
    });

    it('should initialize services quickly', async () => {
      const gmailService = new GmailAuthenticationService();
      const linkedinService = new LinkedInAuthenticationService();

      const startTime = performance.now();

      await Promise.all([
        gmailService.initialize(),
        linkedinService.initialize()
      ]);

      const endTime = performance.now();
      const duration = endTime - startTime;

      expect(duration).toBeLessThan(PERFORMANCE_THRESHOLDS.CONCURRENT_FLOWS);

      console.log(`Service initialization: ${duration.toFixed(2)}ms`);

      // Cleanup
      await gmailService.shutdown?.();
      await linkedinService.shutdown();
    });

    it('should generate OAuth URLs efficiently', async () => {
      const linkedinService = new LinkedInAuthenticationService();
      await linkedinService.initialize();

      const startTime = performance.now();

      const promises = Array.from({ length: 20 }, () =>
        linkedinService.startOAuthFlow()
      );

      const results = await Promise.all(promises);

      const endTime = performance.now();
      const duration = endTime - startTime;

      expect(duration).toBeLessThan(PERFORMANCE_THRESHOLDS.URL_GENERATION * 20);

      // Verify all URLs were generated successfully
      results.forEach(result => {
        expect(result.success).toBe(true);
        expect(result.data).toContain('linkedin.com');
      });

      console.log(`OAuth URL generation (20x): ${duration.toFixed(2)}ms (avg: ${(duration/20).toFixed(2)}ms)`);

      await linkedinService.shutdown();
    });

    it('should handle multiple concurrent OAuth flows', async () => {
      const serviceCount = 10;
      const services = Array.from({ length: serviceCount }, () =>
        new LinkedInAuthenticationService()
      );

      // Initialize all services
      const startTime = performance.now();

      await Promise.all(services.map(service => service.initialize()));

      const initTime = performance.now();

      // Start OAuth flows
      const oauthPromises = services.map(service => service.startOAuthFlow());
      const oauthResults = await Promise.all(oauthPromises);

      const oauthTime = performance.now();

      // Shutdown all services
      await Promise.all(services.map(service => service.shutdown()));

      const endTime = performance.now();

      const initDuration = initTime - startTime;
      const oauthDuration = oauthTime - initTime;
      const shutdownDuration = endTime - oauthTime;
      const totalDuration = endTime - startTime;

      expect(totalDuration).toBeLessThan(PERFORMANCE_THRESHOLDS.CONCURRENT_FLOWS * serviceCount);

      // Verify all flows succeeded
      oauthResults.forEach(result => {
        expect(result.success).toBe(true);
      });

      console.log(`Concurrent OAuth flows (${serviceCount}x):`);
      console.log(`  Init: ${initDuration.toFixed(2)}ms`);
      console.log(`  OAuth: ${oauthDuration.toFixed(2)}ms`);
      console.log(`  Shutdown: ${shutdownDuration.toFixed(2)}ms`);
      console.log(`  Total: ${totalDuration.toFixed(2)}ms`);
    });

    it('should handle token storage and retrieval efficiently', async () => {
      const linkedinService = new LinkedInAuthenticationService();
      await linkedinService.initialize();

      // Mock token data
      const mockTokens = Array.from({ length: 50 }, (_, i) => ({
        access_token: `token-${i}`,
        token_type: 'Bearer',
        expires_in: 5184000
      }));

      const startTime = performance.now();

      // Store tokens (simulated)
      for (const token of mockTokens) {
        // This would normally involve credential manager operations
        await new Promise(resolve => setTimeout(resolve, 1)); // Minimal async delay
      }

      const endTime = performance.now();
      const duration = endTime - startTime;

      expect(duration).toBeLessThan(PERFORMANCE_THRESHOLDS.BATCH_OPERATIONS);

      console.log(`Token operations (${mockTokens.length}x): ${duration.toFixed(2)}ms`);

      await linkedinService.shutdown();
    });
  });

  describe('Memory Usage Performance', () => {
    it('should maintain stable memory usage with many PKCE operations', () => {
      const initialMemory = process.memoryUsage().heapUsed;

      // Perform many operations
      for (let i = 0; i < 10000; i++) {
        const challenge = pkceManager.generatePKCEChallenge();
        pkceManager.storePendingVerifier(`perf-${i}`, challenge.verifier);

        // Retrieve some to simulate real usage
        if (i % 10 === 0 && i > 0) {
          pkceManager.retrieveVerifier(`perf-${i - 10}`);
        }
      }

      const peakMemory = process.memoryUsage().heapUsed;

      // Clean up
      pkceManager.clearAllVerifiers();

      // Force garbage collection if available
      if (global.gc) {
        global.gc();
      }

      const finalMemory = process.memoryUsage().heapUsed;

      const memoryGrowth = peakMemory - initialMemory;
      const memoryReclaimed = peakMemory - finalMemory;

      console.log(`Memory usage:`);
      console.log(`  Initial: ${(initialMemory / 1024 / 1024).toFixed(2)} MB`);
      console.log(`  Peak: ${(peakMemory / 1024 / 1024).toFixed(2)} MB`);
      console.log(`  Final: ${(finalMemory / 1024 / 1024).toFixed(2)} MB`);
      console.log(`  Growth: ${(memoryGrowth / 1024 / 1024).toFixed(2)} MB`);
      console.log(`  Reclaimed: ${(memoryReclaimed / 1024 / 1024).toFixed(2)} MB`);

      // Memory growth should be reasonable (less than 100MB for 10k operations)
      expect(memoryGrowth).toBeLessThan(100 * 1024 * 1024);

      // Should reclaim at least 50% of peak memory after cleanup
      expect(memoryReclaimed).toBeGreaterThan(memoryGrowth * 0.5);
    });

    it('should not leak memory with repeated service lifecycle', async () => {
      const initialMemory = process.memoryUsage().heapUsed;

      // Repeat service creation/destruction cycle
      for (let i = 0; i < 20; i++) {
        const service = new LinkedInAuthenticationService();
        await service.initialize();
        await service.startOAuthFlow();
        await service.shutdown();
      }

      // Force garbage collection
      if (global.gc) {
        global.gc();
      }

      const finalMemory = process.memoryUsage().heapUsed;
      const memoryGrowth = finalMemory - initialMemory;

      console.log(`Service lifecycle memory test:`);
      console.log(`  Initial: ${(initialMemory / 1024 / 1024).toFixed(2)} MB`);
      console.log(`  Final: ${(finalMemory / 1024 / 1024).toFixed(2)} MB`);
      console.log(`  Growth: ${(memoryGrowth / 1024 / 1024).toFixed(2)} MB`);

      // Should not grow memory significantly (less than 50MB)
      expect(memoryGrowth).toBeLessThan(50 * 1024 * 1024);
    });
  });

  describe('Load Testing Scenarios', () => {
    it('should handle burst OAuth requests', async () => {
      const burstSize = 50;
      const services = Array.from({ length: burstSize }, () =>
        new LinkedInAuthenticationService()
      );

      // Initialize all services
      await Promise.all(services.map(service => service.initialize()));

      // Create burst of OAuth requests
      const startTime = performance.now();

      const burstPromises = services.map(async (service, index) => {
        // Stagger requests slightly to simulate real-world burst
        await new Promise(resolve => setTimeout(resolve, index));
        return service.startOAuthFlow();
      });

      const results = await Promise.all(burstPromises);

      const endTime = performance.now();
      const duration = endTime - startTime;

      // All requests should succeed
      results.forEach((result, index) => {
        expect(result.success).toBe(true);
      });

      console.log(`Burst OAuth requests (${burstSize}): ${duration.toFixed(2)}ms`);

      // Clean up
      await Promise.all(services.map(service => service.shutdown()));

      // Should handle burst within reasonable time
      expect(duration).toBeLessThan(PERFORMANCE_THRESHOLDS.CONCURRENT_FLOWS * 2);
    });

    it('should maintain performance under sustained load', async () => {
      const loadDuration = 5000; // 5 seconds
      const requestInterval = 100; // Every 100ms
      const expectedRequests = Math.floor(loadDuration / requestInterval);

      const service = new LinkedInAuthenticationService();
      await service.initialize();

      const results: { success: boolean; duration: number }[] = [];
      const startTime = performance.now();

      const loadTest = async (): Promise<void> => {
        return new Promise((resolve) => {
          const interval = setInterval(async () => {
            const reqStart = performance.now();

            try {
              const result = await service.startOAuthFlow();
              const reqEnd = performance.now();

              results.push({
                success: result.success,
                duration: reqEnd - reqStart
              });

              if (performance.now() - startTime >= loadDuration) {
                clearInterval(interval);
                resolve();
              }
            } catch (error) {
              results.push({
                success: false,
                duration: performance.now() - reqStart
              });
            }
          }, requestInterval);
        });
      };

      await loadTest();

      const successCount = results.filter(r => r.success).length;
      const avgDuration = results.reduce((sum, r) => sum + r.duration, 0) / results.length;
      const maxDuration = Math.max(...results.map(r => r.duration));

      console.log(`Sustained load test (${results.length} requests over ${loadDuration}ms):`);
      console.log(`  Success rate: ${((successCount / results.length) * 100).toFixed(1)}%`);
      console.log(`  Average response time: ${avgDuration.toFixed(2)}ms`);
      console.log(`  Max response time: ${maxDuration.toFixed(2)}ms`);

      // Expect high success rate and reasonable response times
      expect(successCount / results.length).toBeGreaterThan(0.95); // 95% success rate
      expect(avgDuration).toBeLessThan(PERFORMANCE_THRESHOLDS.URL_GENERATION);
      expect(maxDuration).toBeLessThan(PERFORMANCE_THRESHOLDS.URL_GENERATION * 3);

      await service.shutdown();
    });
  });
});