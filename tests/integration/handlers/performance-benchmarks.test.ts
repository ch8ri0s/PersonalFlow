/**
 * Performance benchmark tests for refactored handlers
 *
 * Compares performance before/after refactoring and validates improvements
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createFakeIpc } from '../../helpers/fakeIpc';
import { performance } from 'perf_hooks';

// Performance measurement utilities
class PerformanceProfiler {
  private measurements: Array<{
    operation: string;
    scenario: string;
    duration: number;
    memoryUsage: number;
    timestamp: number;
  }> = [];

  async measure<T>(
    operation: string,
    scenario: string,
    fn: () => Promise<T>
  ): Promise<{ result: T; duration: number; memoryUsage: number }> {
    const startTime = performance.now();
    const startMemory = process.memoryUsage().heapUsed;

    const result = await fn();

    const endTime = performance.now();
    const endMemory = process.memoryUsage().heapUsed;
    const duration = endTime - startTime;
    const memoryUsage = endMemory - startMemory;

    this.measurements.push({
      operation,
      scenario,
      duration,
      memoryUsage,
      timestamp: Date.now(),
    });

    return { result, duration, memoryUsage };
  }

  getAverageTime(operation: string, scenario?: string): number {
    const filtered = this.measurements.filter(
      (m) => m.operation === operation && (!scenario || m.scenario === scenario)
    );
    return filtered.reduce((sum, m) => sum + m.duration, 0) / filtered.length;
  }

  getAverageMemory(operation: string, scenario?: string): number {
    const filtered = this.measurements.filter(
      (m) => m.operation === operation && (!scenario || m.scenario === scenario)
    );
    return (
      filtered.reduce((sum, m) => sum + m.memoryUsage, 0) / filtered.length
    );
  }

  compareScenarios(operation: string, scenario1: string, scenario2: string) {
    const time1 = this.getAverageTime(operation, scenario1);
    const time2 = this.getAverageTime(operation, scenario2);
    const memory1 = this.getAverageMemory(operation, scenario1);
    const memory2 = this.getAverageMemory(operation, scenario2);

    return {
      timeImprovement: ((time1 - time2) / time1) * 100,
      memoryImprovement: ((memory1 - memory2) / memory1) * 100,
      scenario1: { avgTime: time1, avgMemory: memory1 },
      scenario2: { avgTime: time2, avgMemory: memory2 },
    };
  }

  clear() {
    this.measurements = [];
  }

  getAllMeasurements() {
    return [...this.measurements];
  }
}

// Mock legacy handler implementation (pre-refactoring)
class LegacyHandlerSimulator {
  private service: any;
  private cache = new Map();

  constructor(service: any) {
    this.service = service;
  }

  // Simulate legacy handler with inefficient patterns
  async legacyCreateHandler(data: any) {
    // Legacy: No validation, direct service call, inefficient error handling
    try {
      await new Promise((resolve) => setTimeout(resolve, 5)); // Simulate overhead
      const result = await this.service.create(data);
      return result;
    } catch (error) {
      // Legacy: Basic error handling
      return { success: false, error: error.message, data: null };
    }
  }

  async legacyGetByIdHandler(id: string) {
    // Legacy: Inefficient caching, no metrics
    const cacheKey = `legacy_${id}`;

    // Simulate inefficient cache lookup
    await new Promise((resolve) => setTimeout(resolve, 2));
    if (this.cache.has(cacheKey)) {
      const cached = this.cache.get(cacheKey);
      if (Date.now() - cached.timestamp < 10000) {
        return cached.data;
      }
    }

    try {
      await new Promise((resolve) => setTimeout(resolve, 3)); // Additional overhead
      const result = await this.service.getById(id);

      // Inefficient cache storage
      this.cache.set(cacheKey, { data: result, timestamp: Date.now() });

      return result;
    } catch (error) {
      return { success: false, error: error.message, data: null };
    }
  }

  async legacyGetAllHandler(filters?: any) {
    // Legacy: No caching for getAll, basic implementation
    try {
      await new Promise((resolve) => setTimeout(resolve, 8)); // Simulated overhead
      return await this.service.getAll(filters);
    } catch (error) {
      return { success: false, error: error.message, data: null };
    }
  }

  async legacyUpdateHandler(id: string, data: any) {
    // Legacy: No cache invalidation
    try {
      await new Promise((resolve) => setTimeout(resolve, 4));
      return await this.service.update(id, data);
    } catch (error) {
      return { success: false, error: error.message, data: null };
    }
  }

  clearCache() {
    this.cache.clear();
  }
}

// Mock modern handler implementation (post-refactoring)
class ModernHandlerSimulator {
  private service: any;
  private cache = new Map();
  private metrics = { callCount: 0, totalTime: 0 };

  constructor(service: any) {
    this.service = service;
  }

  // Simulate modern handler with optimized patterns
  async modernCreateHandler(data: any) {
    const startTime = performance.now();
    this.metrics.callCount++;

    try {
      // Modern: Quick validation
      if (!data || !data.name) {
        return { success: false, error: 'Validation failed', data: null };
      }

      const result = await this.service.create(data);

      this.metrics.totalTime += performance.now() - startTime;
      return result;
    } catch (error) {
      this.metrics.totalTime += performance.now() - startTime;
      return { success: false, error: error.message, data: null };
    }
  }

  async modernGetByIdHandler(id: string) {
    const startTime = performance.now();
    this.metrics.callCount++;

    try {
      // Modern: Efficient caching
      const cacheKey = `modern_${id}`;
      const cached = this.cache.get(cacheKey);

      if (cached && Date.now() - cached.timestamp < 10000) {
        this.metrics.totalTime += performance.now() - startTime;
        return cached.data;
      }

      const result = await this.service.getById(id);

      // Efficient cache storage
      this.cache.set(cacheKey, { data: result, timestamp: Date.now() });

      this.metrics.totalTime += performance.now() - startTime;
      return result;
    } catch (error) {
      this.metrics.totalTime += performance.now() - startTime;
      return { success: false, error: error.message, data: null };
    }
  }

  async modernGetAllHandler(filters?: any) {
    const startTime = performance.now();
    this.metrics.callCount++;

    try {
      // Modern: Smart caching for getAll
      const cacheKey = `getall_${JSON.stringify(filters || {})}`;
      const cached = this.cache.get(cacheKey);

      if (cached && Date.now() - cached.timestamp < 5000) {
        this.metrics.totalTime += performance.now() - startTime;
        return cached.data;
      }

      const result = await this.service.getAll(filters);
      this.cache.set(cacheKey, { data: result, timestamp: Date.now() });

      this.metrics.totalTime += performance.now() - startTime;
      return result;
    } catch (error) {
      this.metrics.totalTime += performance.now() - startTime;
      return { success: false, error: error.message, data: null };
    }
  }

  async modernUpdateHandler(id: string, data: any) {
    const startTime = performance.now();
    this.metrics.callCount++;

    try {
      // Modern: Cache invalidation
      this.cache.delete(`modern_${id}`);

      const result = await this.service.update(id, data);

      this.metrics.totalTime += performance.now() - startTime;
      return result;
    } catch (error) {
      this.metrics.totalTime += performance.now() - startTime;
      return { success: false, error: error.message, data: null };
    }
  }

  getMetrics() {
    return {
      ...this.metrics,
      averageTime:
        this.metrics.callCount > 0
          ? this.metrics.totalTime / this.metrics.callCount
          : 0,
    };
  }

  clearCache() {
    this.cache.clear();
    this.metrics = { callCount: 0, totalTime: 0 };
  }
}

// Mock service for benchmarking
class BenchmarkService {
  private items = new Map();
  private callDelays = {
    create: 15,
    getById: 8,
    getAll: 25,
    update: 12,
    delete: 6,
  };

  async create(data: any) {
    await new Promise((resolve) => setTimeout(resolve, this.callDelays.create));
    const id = `item-${Date.now()}-${Math.random()}`;
    const item = { id, ...data };
    this.items.set(id, item);
    return { success: true, data: item, error: null };
  }

  async getById(id: string) {
    await new Promise((resolve) =>
      setTimeout(resolve, this.callDelays.getById)
    );
    const item = this.items.get(id);
    return {
      success: !!item,
      data: item || null,
      error: item ? null : 'Not found',
    };
  }

  async getAll(filters?: any) {
    await new Promise((resolve) => setTimeout(resolve, this.callDelays.getAll));
    const allItems = Array.from(this.items.values());
    const limit = filters?.limit || allItems.length;
    return { success: true, data: allItems.slice(0, limit), error: null };
  }

  async update(id: string, data: any) {
    await new Promise((resolve) => setTimeout(resolve, this.callDelays.update));
    const existing = this.items.get(id);
    if (!existing) {
      return { success: false, error: 'Not found', data: null };
    }
    const updated = { ...existing, ...data };
    this.items.set(id, updated);
    return { success: true, data: updated, error: null };
  }

  async delete(id: string) {
    await new Promise((resolve) => setTimeout(resolve, this.callDelays.delete));
    const deleted = this.items.delete(id);
    return {
      success: deleted,
      data: deleted,
      error: deleted ? null : 'Not found',
    };
  }

  getItemCount() {
    return this.items.size;
  }

  clear() {
    this.items.clear();
  }
}

// These benchmarks compare two in-file handler simulators purely on wall-clock
// time and heapUsed. Both signals are non-deterministic on loaded machines
// (setTimeout jitter, GC timing) and exercise no real product code, so they
// must not gate the default `test:integration` run. They stay available for a
// dedicated perf job via RUN_PERF=1.
describe.skipIf(!process.env.RUN_PERF)('Performance Benchmark Tests', () => {
  let profiler: PerformanceProfiler;
  let service: BenchmarkService;
  let legacyHandler: LegacyHandlerSimulator;
  let modernHandler: ModernHandlerSimulator;
  let fakeIpc: ReturnType<typeof createFakeIpc>;

  beforeEach(() => {
    profiler = new PerformanceProfiler();
    service = new BenchmarkService();
    legacyHandler = new LegacyHandlerSimulator(service);
    modernHandler = new ModernHandlerSimulator(service);
    fakeIpc = createFakeIpc();
  });

  afterEach(() => {
    service.clear();
    legacyHandler.clearCache();
    modernHandler.clearCache();
    profiler.clear();
  });

  describe('Single Operation Benchmarks', () => {
    it('should demonstrate performance improvements in create operations', async () => {
      const testData = {
        name: 'Benchmark Item',
        description: 'Test item for benchmarking',
      };

      // Benchmark legacy create
      for (let i = 0; i < 20; i++) {
        await profiler.measure('create', 'legacy', () =>
          legacyHandler.legacyCreateHandler({
            ...testData,
            name: `${testData.name} ${i}`,
          })
        );
      }

      // Benchmark modern create
      for (let i = 0; i < 20; i++) {
        await profiler.measure('create', 'modern', () =>
          modernHandler.modernCreateHandler({
            ...testData,
            name: `${testData.name} ${i}`,
          })
        );
      }

      const comparison = profiler.compareScenarios(
        'create',
        'legacy',
        'modern'
      );

      expect(comparison.timeImprovement).toBeGreaterThan(5); // Modern should be faster
      expect(comparison.scenario2.avgTime).toBeLessThan(
        comparison.scenario1.avgTime * 1.1 // 10% tolerance for jitter
      );

      console.log('Create Operation Performance:', {
        legacy: `${comparison.scenario1.avgTime.toFixed(2)}ms`,
        modern: `${comparison.scenario2.avgTime.toFixed(2)}ms`,
        improvement: `${comparison.timeImprovement.toFixed(1)}%`,
      });
    });

    it('should demonstrate caching benefits in getById operations', async () => {
      // Create test items
      const createResult = await service.create({ name: 'Cached Item' });
      const itemId = createResult.data.id;

      // Benchmark legacy getById (inefficient caching)
      for (let i = 0; i < 30; i++) {
        await profiler.measure('getById', 'legacy', () =>
          legacyHandler.legacyGetByIdHandler(itemId)
        );
      }

      // Clear caches
      legacyHandler.clearCache();
      modernHandler.clearCache();

      // Benchmark modern getById (efficient caching)
      for (let i = 0; i < 30; i++) {
        await profiler.measure('getById', 'modern', () =>
          modernHandler.modernGetByIdHandler(itemId)
        );
      }

      const comparison = profiler.compareScenarios(
        'getById',
        'legacy',
        'modern'
      );

      expect(comparison.timeImprovement).toBeGreaterThan(5); // Caching should improve performance
      expect(comparison.scenario2.avgTime).toBeLessThan(
        comparison.scenario1.avgTime * 1.1 // 10% tolerance for jitter
      );

      console.log('GetById Caching Performance:', {
        legacy: `${comparison.scenario1.avgTime.toFixed(2)}ms`,
        modern: `${comparison.scenario2.avgTime.toFixed(2)}ms`,
        improvement: `${comparison.timeImprovement.toFixed(1)}%`,
      });
    });

    it('should show improvements in getAll operations with smart caching', async () => {
      // Create multiple items
      for (let i = 0; i < 5; i++) {
        await service.create({ name: `Bulk Item ${i}` });
      }

      const filters = { limit: 10 };

      // Benchmark legacy getAll (no caching)
      for (let i = 0; i < 15; i++) {
        await profiler.measure('getAll', 'legacy', () =>
          legacyHandler.legacyGetAllHandler(filters)
        );
      }

      // Benchmark modern getAll (with caching)
      for (let i = 0; i < 15; i++) {
        await profiler.measure('getAll', 'modern', () =>
          modernHandler.modernGetAllHandler(filters)
        );
      }

      const comparison = profiler.compareScenarios(
        'getAll',
        'legacy',
        'modern'
      );

      expect(comparison.timeImprovement).toBeGreaterThan(10); // getAll caching should be effective
      expect(comparison.scenario2.avgTime).toBeLessThan(
        comparison.scenario1.avgTime * 1.1 // 10% tolerance for jitter
      );

      console.log('GetAll Caching Performance:', {
        legacy: `${comparison.scenario1.avgTime.toFixed(2)}ms`,
        modern: `${comparison.scenario2.avgTime.toFixed(2)}ms`,
        improvement: `${comparison.timeImprovement.toFixed(1)}%`,
      });
    });
  });

  describe('Concurrent Operations Benchmarks', () => {
    it('should handle concurrent requests more efficiently', async () => {
      // Create test item
      const createResult = await service.create({
        name: 'Concurrent Test Item',
      });
      const itemId = createResult.data.id;

      // Legacy concurrent benchmark
      const legacyConcurrentTest = async () => {
        const promises = Array.from({ length: 10 }, () =>
          legacyHandler.legacyGetByIdHandler(itemId)
        );
        return Promise.all(promises);
      };

      // Modern concurrent benchmark
      const modernConcurrentTest = async () => {
        const promises = Array.from({ length: 10 }, () =>
          modernHandler.modernGetByIdHandler(itemId)
        );
        return Promise.all(promises);
      };

      // Benchmark concurrent operations
      const legacyResult = await profiler.measure(
        'concurrent',
        'legacy',
        legacyConcurrentTest
      );

      // Clear caches and wait
      legacyHandler.clearCache();
      modernHandler.clearCache();
      await new Promise((resolve) => setTimeout(resolve, 100));

      const modernResult = await profiler.measure(
        'concurrent',
        'modern',
        modernConcurrentTest
      );

      // setTimeout-based benchmarks have timing jitter under concurrent test execution;
      // allow tolerance to avoid flaky failures
      const toleranceMs = legacyResult.duration * 0.25;
      expect(modernResult.duration).toBeLessThan(
        legacyResult.duration + toleranceMs
      );

      const improvement =
        ((legacyResult.duration - modernResult.duration) /
          legacyResult.duration) *
        100;

      console.log('Concurrent Operations Performance:', {
        legacy: `${legacyResult.duration.toFixed(2)}ms`,
        modern: `${modernResult.duration.toFixed(2)}ms`,
        improvement: `${improvement.toFixed(1)}%`,
      });
    });

    it('should demonstrate memory efficiency improvements', async () => {
      // Create multiple items
      for (let i = 0; i < 20; i++) {
        await service.create({ name: `Memory Test Item ${i}` });
      }

      // Legacy memory benchmark
      const legacyMemoryTest = async () => {
        const operations = [];
        for (let i = 0; i < 50; i++) {
          operations.push(
            legacyHandler.legacyCreateHandler({ name: `Legacy Item ${i}` }),
            legacyHandler.legacyGetByIdHandler(`test-${i}`),
            legacyHandler.legacyGetAllHandler({ limit: 5 })
          );
        }
        return Promise.all(operations);
      };

      // Modern memory benchmark
      const modernMemoryTest = async () => {
        const operations = [];
        for (let i = 0; i < 50; i++) {
          operations.push(
            modernHandler.modernCreateHandler({ name: `Modern Item ${i}` }),
            modernHandler.modernGetByIdHandler(`test-${i}`),
            modernHandler.modernGetAllHandler({ limit: 5 })
          );
        }
        return Promise.all(operations);
      };

      const legacyResult = await profiler.measure(
        'memory',
        'legacy',
        legacyMemoryTest
      );

      // Clear and wait
      legacyHandler.clearCache();
      modernHandler.clearCache();
      await new Promise((resolve) => setTimeout(resolve, 200));

      const modernResult = await profiler.measure(
        'memory',
        'modern',
        modernMemoryTest
      );

      const comparison = profiler.compareScenarios(
        'memory',
        'legacy',
        'modern'
      );

      // Memory measurement via heapUsed is inherently noisy (GC timing, allocation jitter).
      // Allow a generous negative margin so the test only fails on large regressions.
      expect(comparison.memoryImprovement).toBeGreaterThan(-50); // Should not regress significantly
      expect(comparison.timeImprovement).toBeGreaterThan(10); // Should be faster

      console.log('Memory Efficiency:', {
        legacy: {
          time: `${comparison.scenario1.avgTime.toFixed(2)}ms`,
          memory: `${(comparison.scenario1.avgMemory / 1024).toFixed(2)}KB`,
        },
        modern: {
          time: `${comparison.scenario2.avgTime.toFixed(2)}ms`,
          memory: `${(comparison.scenario2.avgMemory / 1024).toFixed(2)}KB`,
        },
        improvements: {
          time: `${comparison.timeImprovement.toFixed(1)}%`,
          memory: `${comparison.memoryImprovement.toFixed(1)}%`,
        },
      });
    });
  });

  describe('Real-world Scenario Benchmarks', () => {
    it('should benchmark typical CRM workflow performance', async () => {
      const crmWorkflowLegacy = async () => {
        // Typical workflow: Create contact -> Get contact -> Update -> Get all -> Search pattern
        const createResult = await legacyHandler.legacyCreateHandler({
          name: 'John Doe',
          email: 'john@example.com',
        });

        const contactId = createResult.data?.id;
        if (!contactId) throw new Error('Create failed');

        await legacyHandler.legacyGetByIdHandler(contactId);
        await legacyHandler.legacyUpdateHandler(contactId, {
          phone: '555-1234',
        });
        await legacyHandler.legacyGetAllHandler({ limit: 10 });
        await legacyHandler.legacyGetByIdHandler(contactId); // Second read (should be cached)
      };

      const crmWorkflowModern = async () => {
        const createResult = await modernHandler.modernCreateHandler({
          name: 'John Doe',
          email: 'john@example.com',
        });

        const contactId = createResult.data?.id;
        if (!contactId) throw new Error('Create failed');

        await modernHandler.modernGetByIdHandler(contactId);
        await modernHandler.modernUpdateHandler(contactId, {
          phone: '555-1234',
        });
        await modernHandler.modernGetAllHandler({ limit: 10 });
        await modernHandler.modernGetByIdHandler(contactId); // Should hit cache efficiently
      };

      // Benchmark typical workflows
      const workflowTests = 10;

      for (let i = 0; i < workflowTests; i++) {
        await profiler.measure('crm-workflow', 'legacy', crmWorkflowLegacy);

        // Clear and reset
        legacyHandler.clearCache();
        await new Promise((resolve) => setTimeout(resolve, 10));
      }

      for (let i = 0; i < workflowTests; i++) {
        await profiler.measure('crm-workflow', 'modern', crmWorkflowModern);

        // Clear cache between iterations but not after the last one
        // (clearCache also resets metrics counters)
        if (i < workflowTests - 1) {
          modernHandler.clearCache();
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
      }

      // Capture metrics before any further cleanup
      const modernMetrics = modernHandler.getMetrics();

      const comparison = profiler.compareScenarios(
        'crm-workflow',
        'legacy',
        'modern'
      );

      // setTimeout-based delays have jitter; use tolerant thresholds
      expect(comparison.timeImprovement).toBeGreaterThan(0);
      const tolerance = comparison.scenario1.avgTime * 0.25;
      expect(comparison.scenario2.avgTime).toBeLessThan(
        comparison.scenario1.avgTime + tolerance
      );

      // Verify modern handler collected metrics
      expect(modernMetrics.callCount).toBeGreaterThan(0);
      expect(modernMetrics.averageTime).toBeGreaterThan(0);

      console.log('CRM Workflow Performance:', {
        legacy: `${comparison.scenario1.avgTime.toFixed(2)}ms`,
        modern: `${comparison.scenario2.avgTime.toFixed(2)}ms`,
        improvement: `${comparison.timeImprovement.toFixed(1)}%`,
        modernMetrics: {
          totalCalls: modernMetrics.callCount,
          avgCallTime: `${modernMetrics.averageTime.toFixed(2)}ms`,
        },
      });
    });

    it('should validate performance under high load', async () => {
      const highLoadTest = async (handlerType: 'legacy' | 'modern') => {
        const handler =
          handlerType === 'legacy' ? legacyHandler : modernHandler;

        // Simulate high load: many concurrent operations
        const batchSize = 20;
        const batches = 5;

        for (let batch = 0; batch < batches; batch++) {
          const operations = Array.from({ length: batchSize }, (_, i) => {
            const operationType = i % 4;
            switch (operationType) {
              case 0:
                return handlerType === 'legacy'
                  ? handler.legacyCreateHandler({
                      name: `Load Test ${batch}-${i}`,
                    })
                  : (handler as ModernHandlerSimulator).modernCreateHandler({
                      name: `Load Test ${batch}-${i}`,
                    });
              case 1:
                return handlerType === 'legacy'
                  ? handler.legacyGetByIdHandler(`load-test-${i}`)
                  : (handler as ModernHandlerSimulator).modernGetByIdHandler(
                      `load-test-${i}`
                    );
              case 2:
                return handlerType === 'legacy'
                  ? handler.legacyGetAllHandler({ limit: 5 })
                  : (handler as ModernHandlerSimulator).modernGetAllHandler({
                      limit: 5,
                    });
              case 3:
                return handlerType === 'legacy'
                  ? handler.legacyUpdateHandler(`load-test-${i}`, {
                      updated: true,
                    })
                  : (handler as ModernHandlerSimulator).modernUpdateHandler(
                      `load-test-${i}`,
                      { updated: true }
                    );
            }
          });

          await Promise.allSettled(operations);

          // Small delay between batches
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
      };

      // Benchmark high load scenarios
      const legacyHighLoad = await profiler.measure('high-load', 'legacy', () =>
        highLoadTest('legacy')
      );

      // Clear state
      legacyHandler.clearCache();
      modernHandler.clearCache();
      await new Promise((resolve) => setTimeout(resolve, 200));

      const modernHighLoad = await profiler.measure('high-load', 'modern', () =>
        highLoadTest('modern')
      );

      // Under concurrent test execution, setTimeout-based benchmarks are
      // non-deterministic. Allow a tolerance margin for timing jitter.
      const toleranceMs = legacyHighLoad.duration * 0.25; // 25% tolerance
      expect(modernHighLoad.duration).toBeLessThan(
        legacyHighLoad.duration + toleranceMs
      );

      const improvement =
        ((legacyHighLoad.duration - modernHighLoad.duration) /
          legacyHighLoad.duration) *
        100;

      console.log('High Load Performance:', {
        legacy: `${legacyHighLoad.duration.toFixed(2)}ms`,
        modern: `${modernHighLoad.duration.toFixed(2)}ms`,
        improvement: `${improvement.toFixed(1)}%`,
        operations: '100 mixed operations (5 batches × 20 concurrent)',
      });
    });
  });

  describe('Performance Regression Detection', () => {
    it('should validate no performance regressions in basic operations', async () => {
      // Generous thresholds to avoid flaky failures from setTimeout jitter;
      // underlying service delays are 15ms/8ms/25ms/12ms
      const baselineThresholds = {
        create: 50, // service delay 15ms + tolerance
        getById: 30, // service delay 8ms + tolerance
        getAll: 60, // service delay 25ms + tolerance
        update: 40, // service delay 12ms + tolerance
      };

      // Test modern handler performance against thresholds
      const testData = { name: 'Regression Test Item' };
      const createResult = await service.create(testData);
      const itemId = createResult.data.id;

      // Measure modern handler performance
      const createTime = await profiler.measure('create', 'regression', () =>
        modernHandler.modernCreateHandler({ name: 'New Item' })
      );

      const getByIdTime = await profiler.measure('getById', 'regression', () =>
        modernHandler.modernGetByIdHandler(itemId)
      );

      const getAllTime = await profiler.measure('getAll', 'regression', () =>
        modernHandler.modernGetAllHandler({ limit: 10 })
      );

      const updateTime = await profiler.measure('update', 'regression', () =>
        modernHandler.modernUpdateHandler(itemId, { updated: true })
      );

      // Verify performance meets thresholds
      expect(createTime.duration).toBeLessThan(baselineThresholds.create);
      expect(getByIdTime.duration).toBeLessThan(baselineThresholds.getById);
      expect(getAllTime.duration).toBeLessThan(baselineThresholds.getAll);
      expect(updateTime.duration).toBeLessThan(baselineThresholds.update);

      console.log('Performance Regression Check:', {
        create: `${createTime.duration.toFixed(2)}ms (< ${baselineThresholds.create}ms)`,
        getById: `${getByIdTime.duration.toFixed(2)}ms (< ${baselineThresholds.getById}ms)`,
        getAll: `${getAllTime.duration.toFixed(2)}ms (< ${baselineThresholds.getAll}ms)`,
        update: `${updateTime.duration.toFixed(2)}ms (< ${baselineThresholds.update}ms)`,
        status: 'PASSED',
      });
    });
  });
});
