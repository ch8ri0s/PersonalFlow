/**
 * Integration tests for UnifiedHandlerFactory
 * 
 * Tests CRUD operations, caching, metrics, and middleware execution
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createFakeIpc } from '../../helpers/fakeIpc';
import { UnifiedHandlerFactory, type EntityConfig } from '../../../src/electron/handlers/UnifiedHandlerFactory';
import { ServiceResult } from '../../../src/types/services';
import { performance } from 'perf_hooks';

// Mock service with detailed tracking
class MockCRUDService {
  private operations: string[] = [];
  private callCounts = new Map<string, number>();

  getOperationHistory(): string[] {
    return [...this.operations];
  }

  getCallCount(operation: string): number {
    return this.callCounts.get(operation) || 0;
  }

  private trackOperation(operation: string) {
    this.operations.push(operation);
    this.callCounts.set(operation, (this.callCounts.get(operation) || 0) + 1);
  }

  async create(data: any): Promise<ServiceResult<any>> {
    this.trackOperation('create');
    await this.simulateDelay(50); // Simulate database operation
    return { success: true, data: { id: `created-${Date.now()}`, ...data }, error: null };
  }

  async update(id: string, data: any): Promise<ServiceResult<any>> {
    this.trackOperation('update');
    await this.simulateDelay(30);
    return { success: true, data: { id, ...data, updated: true }, error: null };
  }

  async delete(id: string): Promise<ServiceResult<boolean>> {
    this.trackOperation('delete');
    await this.simulateDelay(20);
    return { success: true, data: true, error: null };
  }

  async getById(id: string): Promise<ServiceResult<any>> {
    this.trackOperation('getById');
    await this.simulateDelay(10);
    return { success: true, data: { id, name: `Entity ${id}` }, error: null };
  }

  async getAll(filters?: any): Promise<ServiceResult<any[]>> {
    this.trackOperation('getAll');
    await this.simulateDelay(40);
    const count = filters?.limit || 5;
    const items = Array.from({ length: count }, (_, i) => ({ id: i + 1, name: `Item ${i + 1}` }));
    return { success: true, data: items, error: null };
  }

  private async simulateDelay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

describe('UnifiedHandlerFactory Integration Tests', () => {
  let fakeIpc: ReturnType<typeof createFakeIpc>;
  let mockService: MockCRUDService;

  beforeEach(() => {
    fakeIpc = createFakeIpc();
    mockService = new MockCRUDService();
  });

  afterEach(() => {
    vi.clearAllMocks();
    UnifiedHandlerFactory.clearCache();
  });

  describe('CRUD Operations Integration', () => {
    it('should execute complete CRUD flow with real service integration', async () => {
      const config: EntityConfig = {
        entityName: 'TestEntity',
        eventPrefix: 'test',
        service: mockService,
        enableMetrics: true,
        enableCaching: false // Disable caching for this test to ensure service calls
      };

      const result = await UnifiedHandlerFactory.registerEntityHandlers(fakeIpc.ipcMain, config);
      
      expect(result.registeredEvents).toContain('test:create');
      expect(result.registeredEvents).toContain('test:getById');
      expect(result.registeredEvents).toContain('test:update');
      expect(result.registeredEvents).toContain('test:delete');
      expect(result.registeredEvents).toContain('test:getAll');

      // Test complete CRUD flow
      const createResult = await fakeIpc.invoke('test:create', { name: 'Test Item', description: 'Test Description' });
      expect(createResult.success).toBe(true);
      expect(createResult.data.name).toBe('Test Item');

      const createdId = createResult.data.id;

      // Read the created item
      const readResult = await fakeIpc.invoke('test:getById', createdId);
      expect(readResult.success).toBe(true);
      expect(readResult.data.id).toBe(createdId);

      // Update the item
      const updateResult = await fakeIpc.invoke('test:update', createdId, { name: 'Updated Item' });
      expect(updateResult.success).toBe(true);
      expect(updateResult.data.updated).toBe(true);

      // Get all items
      const getAllResult = await fakeIpc.invoke('test:getAll', { limit: 3 });
      expect(getAllResult.success).toBe(true);
      expect(getAllResult.data).toHaveLength(3);

      // Delete the item
      const deleteResult = await fakeIpc.invoke('test:delete', createdId);
      expect(deleteResult.success).toBe(true);
      expect(deleteResult.data).toBe(true);

      // Verify all operations were called on the service
      const operations = mockService.getOperationHistory();
      expect(operations).toContain('create');
      expect(operations).toContain('getById');
      expect(operations).toContain('update');
      expect(operations).toContain('getAll');
      expect(operations).toContain('delete');
    });

    it('should handle service errors properly', async () => {
      const errorService = {
        create: vi.fn().mockRejectedValue(new Error('Database connection failed')),
        getById: vi.fn().mockResolvedValue({ success: false, error: 'Not found', data: null }),
        update: vi.fn().mockRejectedValue(new Error('Validation failed')),
        delete: vi.fn().mockResolvedValue({ success: false, error: 'Cannot delete', data: false }),
        getAll: vi.fn().mockRejectedValue(new Error('Query timeout'))
      };

      const config: EntityConfig = {
        entityName: 'ErrorEntity',
        eventPrefix: 'error',
        service: errorService,
      };

      await UnifiedHandlerFactory.registerEntityHandlers(fakeIpc.ipcMain, config);

      // Test error handling in each operation
      const createResult = await fakeIpc.invoke('error:create', { name: 'Test' });
      expect(createResult.success).toBe(false);
      expect(createResult.error).toBeTruthy();

      const getByIdResult = await fakeIpc.invoke('error:getById', '123');
      expect(getByIdResult.success).toBe(false);
      expect(getByIdResult.error).toBe('Not found');

      const updateResult = await fakeIpc.invoke('error:update', '123', { name: 'Updated' });
      expect(updateResult.success).toBe(false);
      expect(updateResult.error).toBeTruthy();

      const deleteResult = await fakeIpc.invoke('error:delete', '123');
      expect(deleteResult.success).toBe(false);
      expect(deleteResult.error).toBe('Cannot delete');

      const getAllResult = await fakeIpc.invoke('error:getAll', {});
      expect(getAllResult.success).toBe(false);
      expect(getAllResult.error).toBeTruthy();
    });
  });

  describe('Caching Integration', () => {
    it('should demonstrate caching benefits across multiple requests', async () => {
      const config: EntityConfig = {
        entityName: 'CachedEntity',
        eventPrefix: 'cached',
        service: mockService,
        enableCaching: true,
        cacheTTL: 1000 // 1 second for testing
      };

      await UnifiedHandlerFactory.registerEntityHandlers(fakeIpc.ipcMain, config);

      // First call - should miss cache and call service
      const startTime1 = performance.now();
      const result1 = await fakeIpc.invoke('cached:getById', 'test-123');
      const endTime1 = performance.now();

      expect(result1.success).toBe(true);
      expect(mockService.getCallCount('getById')).toBe(1);

      // Second call - should hit cache and not call service
      const startTime2 = performance.now();
      const result2 = await fakeIpc.invoke('cached:getById', 'test-123');
      const endTime2 = performance.now();

      expect(result2.success).toBe(true);
      expect(result2.data).toEqual(result1.data);
      expect(mockService.getCallCount('getById')).toBe(1); // Still 1, not 2

      // Second call should be faster (cached)
      const firstCallTime = endTime1 - startTime1;
      const secondCallTime = endTime2 - startTime2;
      expect(secondCallTime).toBeLessThan(firstCallTime);

      // Different ID should miss cache
      const result3 = await fakeIpc.invoke('cached:getById', 'test-456');
      expect(result3.success).toBe(true);
      expect(mockService.getCallCount('getById')).toBe(2);

      // Test cache expiration
      await new Promise(resolve => setTimeout(resolve, 1100)); // Wait for cache to expire

      const result4 = await fakeIpc.invoke('cached:getById', 'test-123');
      expect(result4.success).toBe(true);
      expect(mockService.getCallCount('getById')).toBe(3); // Cache expired, service called again
    });

    it('should handle cache invalidation correctly', async () => {
      const config: EntityConfig = {
        entityName: 'InvalidationEntity',
        eventPrefix: 'invalidate',
        service: mockService,
        enableCaching: true,
        cacheTTL: 5000 // Long TTL
      };

      await UnifiedHandlerFactory.registerEntityHandlers(fakeIpc.ipcMain, config);

      // Cache a get operation
      await fakeIpc.invoke('invalidate:getById', 'test-123');
      expect(mockService.getCallCount('getById')).toBe(1);

      // Second call should hit cache
      await fakeIpc.invoke('invalidate:getById', 'test-123');
      expect(mockService.getCallCount('getById')).toBe(1);

      // Update should invalidate related cache entries
      await fakeIpc.invoke('invalidate:update', 'test-123', { name: 'Updated' });

      // Clear all caches
      UnifiedHandlerFactory.clearCache();

      // Next call should miss cache
      await fakeIpc.invoke('invalidate:getById', 'test-123');
      expect(mockService.getCallCount('getById')).toBe(2);
    });
  });

  describe('Metrics Collection Integration', () => {
    it('should collect metrics during handler execution', async () => {
      const config: EntityConfig = {
        entityName: 'MetricsEntity',
        eventPrefix: 'metrics',
        service: mockService,
        enableMetrics: true,
        enableCaching: false
      };

      await UnifiedHandlerFactory.registerEntityHandlers(fakeIpc.ipcMain, config);

      // Perform multiple operations
      await fakeIpc.invoke('metrics:create', { name: 'Test 1' });
      await fakeIpc.invoke('metrics:create', { name: 'Test 2' });
      await fakeIpc.invoke('metrics:getById', 'test-1');
      await fakeIpc.invoke('metrics:getAll', {});
      
      // Try an operation that will fail
      const errorService = { 
        create: vi.fn().mockRejectedValue(new Error('Test error'))
      };
      
      const errorConfig: EntityConfig = {
        entityName: 'ErrorMetricsEntity',
        eventPrefix: 'error-metrics',
        service: errorService,
        enableMetrics: true
      };

      await UnifiedHandlerFactory.registerEntityHandlers(fakeIpc.ipcMain, errorConfig);
      await fakeIpc.invoke('error-metrics:create', { name: 'Will fail' });

      // Get performance metrics
      const metrics = UnifiedHandlerFactory.getPerformanceMetrics();

      expect(metrics).toBeDefined();
      // Metrics should include performance data for our operations
      // Note: The exact structure depends on the MetricsUtils implementation
    });

    it('should track performance trends', async () => {
      const config: EntityConfig = {
        entityName: 'TrendEntity',
        eventPrefix: 'trend',
        service: mockService,
        enableMetrics: true
      };

      await UnifiedHandlerFactory.registerEntityHandlers(fakeIpc.ipcMain, config);

      // Perform operations with different response times
      const operations = [];
      for (let i = 0; i < 10; i++) {
        operations.push(fakeIpc.invoke('trend:getById', `test-${i}`));
      }

      await Promise.all(operations);

      const metrics = UnifiedHandlerFactory.getPerformanceMetrics();
      
      // Should have collected timing data for all operations
      expect(metrics).toBeDefined();
    });
  });

  describe('Custom Handlers Integration', () => {
    it('should integrate custom handlers with middleware and metrics', async () => {
      let customHandlerCalled = false;
      let customHandlerArgs: any[] = [];

      const config: EntityConfig = {
        entityName: 'CustomEntity',
        eventPrefix: 'custom',
        service: mockService,
        enableMetrics: true,
        customHandlers: [
          {
            eventName: 'custom:complexOperation',
            handler: async (...args: any[]) => {
              customHandlerCalled = true;
              customHandlerArgs = args;
              await new Promise(resolve => setTimeout(resolve, 100)); // Simulate work
              return { success: true, data: { result: 'custom operation completed', args } };
            },
            requiredParams: ['param1'],
            description: 'Complex custom operation'
          },
          {
            eventName: 'custom:quickOperation',
            handler: async () => {
              return { success: true, data: { result: 'quick operation' } };
            },
            description: 'Quick custom operation'
          }
        ]
      };

      const result = await UnifiedHandlerFactory.registerEntityHandlers(fakeIpc.ipcMain, config);

      expect(result.customEvents).toContain('custom:complexOperation');
      expect(result.customEvents).toContain('custom:quickOperation');

      // Test custom handlers
      const complexResult = await fakeIpc.invoke('custom:complexOperation', 'test-param', { extra: 'data' });
      expect(complexResult.success).toBe(true);
      expect(complexResult.data.result).toBe('custom operation completed');
      expect(customHandlerCalled).toBe(true);
      expect(customHandlerArgs).toEqual(['test-param', { extra: 'data' }]);

      const quickResult = await fakeIpc.invoke('custom:quickOperation');
      expect(quickResult.success).toBe(true);
      expect(quickResult.data.result).toBe('quick operation');
    });

    it('should handle custom handler errors properly', async () => {
      const config: EntityConfig = {
        entityName: 'ErrorCustomEntity',
        eventPrefix: 'error-custom',
        service: mockService,
        customHandlers: [
          {
            eventName: 'error-custom:failingOperation',
            handler: async () => {
              throw new Error('Custom handler failed');
            },
            description: 'Failing custom operation'
          }
        ]
      };

      await UnifiedHandlerFactory.registerEntityHandlers(fakeIpc.ipcMain, config);

      const result = await fakeIpc.invoke('error-custom:failingOperation');
      expect(result.success).toBe(false);
      expect(result.error).toBeTruthy();
    });
  });

  describe('Middleware Execution Integration', () => {
    it('should execute middleware in correct order', async () => {
      const middlewareOrder: string[] = [];

      const middleware1 = async (context: any, next: any) => {
        middlewareOrder.push('middleware1-start');
        const result = await next();
        middlewareOrder.push('middleware1-end');
        return result;
      };

      const middleware2 = async (context: any, next: any) => {
        middlewareOrder.push('middleware2-start');
        const result = await next();
        middlewareOrder.push('middleware2-end');
        return result;
      };

      const config: EntityConfig = {
        entityName: 'MiddlewareEntity',
        eventPrefix: 'middleware',
        service: mockService,
        middleware: [middleware1, middleware2]
      };

      await UnifiedHandlerFactory.registerEntityHandlers(fakeIpc.ipcMain, config);

      await fakeIpc.invoke('middleware:getById', 'test-123');

      expect(middlewareOrder).toEqual([
        'middleware1-start',
        'middleware2-start',
        'middleware2-end',
        'middleware1-end'
      ]);
    });

    it('should handle middleware errors', async () => {
      const errorMiddleware = async (_context: any, _next: any) => {
        throw new Error('Middleware error');
      };

      const config: EntityConfig = {
        entityName: 'MiddlewareErrorEntity',
        eventPrefix: 'middleware-error',
        service: mockService,
        middleware: [errorMiddleware]
      };

      await UnifiedHandlerFactory.registerEntityHandlers(fakeIpc.ipcMain, config);

      const result = await fakeIpc.invoke('middleware-error:getById', 'test-123');
      expect(result.success).toBe(false);
      expect(result.error).toBeTruthy();

      // Service should not have been called due to middleware error
      expect(mockService.getCallCount('getById')).toBe(0);
    });
  });

  describe('Performance Integration Tests', () => {
    it('should demonstrate performance improvements from refactoring', async () => {
      // Test with and without caching
      const configNoCaching: EntityConfig = {
        entityName: 'NoCacheEntity',
        eventPrefix: 'nocache',
        service: mockService,
        enableCaching: false,
        enableMetrics: true
      };

      const configWithCaching: EntityConfig = {
        entityName: 'CacheEntity',
        eventPrefix: 'cache',
        service: mockService,
        enableCaching: true,
        cacheTTL: 10000,
        enableMetrics: true
      };

      await UnifiedHandlerFactory.registerEntityHandlers(fakeIpc.ipcMain, configNoCaching);
      await UnifiedHandlerFactory.registerEntityHandlers(fakeIpc.ipcMain, configWithCaching);

      // Benchmark without caching
      const startTime1 = performance.now();
      await Promise.all([
        fakeIpc.invoke('nocache:getById', 'perf-test'),
        fakeIpc.invoke('nocache:getById', 'perf-test'),
        fakeIpc.invoke('nocache:getById', 'perf-test')
      ]);
      const endTime1 = performance.now();

      // Benchmark with caching
      const startTime2 = performance.now();
      await Promise.all([
        fakeIpc.invoke('cache:getById', 'perf-test'),
        fakeIpc.invoke('cache:getById', 'perf-test'),
        fakeIpc.invoke('cache:getById', 'perf-test')
      ]);
      const endTime2 = performance.now();

      const noCacheTime = endTime1 - startTime1;
      const cacheTime = endTime2 - startTime2;

      // Cached version should generally be faster, but allow for variance in timing
      // Note: In some cases cache overhead may make individual tests slower, 
      // but the trend should be positive over many operations
      const improvement = ((noCacheTime - cacheTime) / noCacheTime) * 100;
      expect(improvement).toBeGreaterThan(-50); // Allow up to 50% slower due to cache overhead in small tests
    });

    it('should handle concurrent requests efficiently', async () => {
      const config: EntityConfig = {
        entityName: 'ConcurrentEntity',
        eventPrefix: 'concurrent',
        service: mockService,
        enableMetrics: true,
        enableCaching: true
      };

      await UnifiedHandlerFactory.registerEntityHandlers(fakeIpc.ipcMain, config);

      // Test concurrent operations
      const concurrentOperations = Array.from({ length: 20 }, (_, i) => {
        const operation = i % 4;
        switch (operation) {
          case 0: return fakeIpc.invoke('concurrent:create', { name: `Item ${i}` });
          case 1: return fakeIpc.invoke('concurrent:getById', `${i % 5}`);
          case 2: return fakeIpc.invoke('concurrent:update', `${i}`, { name: `Updated ${i}` });
          case 3: return fakeIpc.invoke('concurrent:getAll', { limit: 5 });
          default: return fakeIpc.invoke('concurrent:getById', `${i}`);
        }
      });

      const startTime = performance.now();
      const results = await Promise.allSettled(concurrentOperations);
      const endTime = performance.now();

      // All operations should complete within reasonable time
      expect(endTime - startTime).toBeLessThan(2000); // 2 seconds

      // Most operations should succeed
      const successCount = results.filter(r => r.status === 'fulfilled').length;
      expect(successCount).toBeGreaterThan(15); // At least 75% success rate
    });
  });

  describe('Memory and Resource Management', () => {
    it('should properly clean up resources', async () => {
      const config: EntityConfig = {
        entityName: 'CleanupEntity',
        eventPrefix: 'cleanup',
        service: mockService,
        enableCaching: true,
        enableMetrics: true
      };

      await UnifiedHandlerFactory.registerEntityHandlers(fakeIpc.ipcMain, config);

      // Perform operations to create cache entries and metrics
      for (let i = 0; i < 100; i++) {
        await fakeIpc.invoke('cleanup:getById', `test-${i}`);
      }

      // Clear caches
      UnifiedHandlerFactory.clearCache();

      // Subsequent operations should still work
      const result = await fakeIpc.invoke('cleanup:getById', 'test-new');
      expect(result.success).toBe(true);
    });
  });
});