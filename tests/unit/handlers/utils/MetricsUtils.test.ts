/**
 * Comprehensive tests for MetricsUtils
 * Tests HandlerMetricsManager and executeWithMetrics with various scenarios
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  HandlerMetricsManager,
  executeWithMetrics,
  type MetricsContext,
  type MetricsConfig,
} from '../../../../src/electron/handlers/utils/MetricsUtils';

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

describe('MetricsUtils', () => {
  let originalDateNow: () => number;

  beforeEach(() => {
    vi.clearAllMocks();
    // Clear metrics before each test
    HandlerMetricsManager.clearMetrics();

    // Store original Date.now
    originalDateNow = Date.now;
  });

  afterEach(() => {
    // Clean up after each test
    HandlerMetricsManager.clearMetrics();

    // Restore original Date.now
    Date.now = originalDateNow;
  });

  describe('HandlerMetricsManager', () => {
    describe('recordMetrics', () => {
      it('should not record metrics when enableMetrics is false', () => {
        const context: MetricsContext = {
          eventName: 'test:event',
          entityName: 'Contact',
          operation: 'create',
          args: [],
          startTime: Date.now() - 100,
        };

        const config: MetricsConfig = { enableMetrics: false };

        HandlerMetricsManager.recordMetrics(context, { success: true }, config);

        const metrics = HandlerMetricsManager.getPerformanceMetrics();
        expect(Object.keys(metrics)).toHaveLength(0);
      });

      it('should not record metrics when config is undefined', () => {
        const context: MetricsContext = {
          eventName: 'test:event',
          entityName: 'Contact',
          operation: 'create',
          args: [],
          startTime: Date.now() - 100,
        };

        HandlerMetricsManager.recordMetrics(context, { success: true });

        const metrics = HandlerMetricsManager.getPerformanceMetrics();
        expect(Object.keys(metrics)).toHaveLength(0);
      });

      it('should record metrics for successful operation', () => {
        const startTime = 1000;
        const endTime = 1200;

        Date.now = vi.fn().mockReturnValue(endTime);

        const context: MetricsContext = {
          eventName: 'entity:create',
          entityName: 'Contact',
          operation: 'create',
          args: [{ name: 'John' }],
          startTime,
        };

        const config: MetricsConfig = { enableMetrics: true };

        HandlerMetricsManager.recordMetrics(context, { success: true }, config);

        const metrics = HandlerMetricsManager.getHandlerMetrics(
          'Contact',
          'create'
        );
        expect(metrics).toEqual({
          count: 1,
          totalTime: 200,
          avgTime: 200,
          minTime: 200,
          maxTime: 200,
          errors: 0,
        });
      });

      it('should record metrics for failed operation', () => {
        const startTime = 1000;
        const endTime = 1300;

        Date.now = vi.fn().mockReturnValue(endTime);

        const context: MetricsContext = {
          eventName: 'entity:create',
          entityName: 'Contact',
          operation: 'create',
          args: [{ name: 'Invalid' }],
          startTime,
        };

        const config: MetricsConfig = { enableMetrics: true };

        HandlerMetricsManager.recordMetrics(
          context,
          { success: false },
          config
        );

        const metrics = HandlerMetricsManager.getHandlerMetrics(
          'Contact',
          'create'
        );
        expect(metrics).toEqual({
          count: 1,
          totalTime: 300,
          avgTime: 300,
          minTime: 300,
          maxTime: 300,
          errors: 1,
        });
      });

      it('should update metrics correctly with multiple operations', () => {
        const config: MetricsConfig = { enableMetrics: true };

        // First operation: 100ms
        Date.now = vi.fn().mockReturnValue(1100);
        HandlerMetricsManager.recordMetrics(
          {
            eventName: 'entity:create',
            entityName: 'Contact',
            operation: 'create',
            args: [],
            startTime: 1000,
          },
          { success: true },
          config
        );

        // Second operation: 300ms
        Date.now = vi.fn().mockReturnValue(1400);
        HandlerMetricsManager.recordMetrics(
          {
            eventName: 'entity:create',
            entityName: 'Contact',
            operation: 'create',
            args: [],
            startTime: 1100,
          },
          { success: false },
          config
        );

        // Third operation: 200ms
        Date.now = vi.fn().mockReturnValue(1700);
        HandlerMetricsManager.recordMetrics(
          {
            eventName: 'entity:create',
            entityName: 'Contact',
            operation: 'create',
            args: [],
            startTime: 1500,
          },
          { success: true },
          config
        );

        const metrics = HandlerMetricsManager.getHandlerMetrics(
          'Contact',
          'create'
        );
        expect(metrics).toEqual({
          count: 3,
          totalTime: 600, // 100 + 300 + 200
          avgTime: 200, // 600 / 3
          minTime: 100,
          maxTime: 300,
          errors: 1,
        });
      });

      it('should log warning for slow operations', () => {
        const startTime = 1000;
        const endTime = 2500; // 1500ms duration (slow)

        Date.now = vi.fn().mockReturnValue(endTime);

        const context: MetricsContext = {
          eventName: 'contact:heavy',
          entityName: 'Contact',
          operation: 'heavy',
          args: [{ data: 'large' }],
          startTime,
        };

        const config: MetricsConfig = {
          enableMetrics: true,
          slowOperationThreshold: 1000,
        };

        HandlerMetricsManager.recordMetrics(context, { success: true }, config);

        expect(logger.warn).toHaveBeenCalledWith(
          'Slow handler operation detected',
          {
            ...context,
            duration: 1500,
            threshold: 1000,
          }
        );
      });

      it('should use default slow threshold when not specified', () => {
        const startTime = 1000;
        const endTime = 2500; // 1500ms duration (exceeds default 1000ms)

        Date.now = vi.fn().mockReturnValue(endTime);

        const context: MetricsContext = {
          eventName: 'contact:slow',
          entityName: 'Contact',
          operation: 'slow',
          args: [],
          startTime,
        };

        const config: MetricsConfig = { enableMetrics: true };

        HandlerMetricsManager.recordMetrics(context, { success: true }, config);

        expect(logger.warn).toHaveBeenCalledWith(
          'Slow handler operation detected',
          {
            ...context,
            duration: 1500,
            threshold: 1000, // DEFAULT_SLOW_THRESHOLD
          }
        );
      });

      it('should not log warning for operations under threshold', () => {
        const startTime = 1000;
        const endTime = 1500; // 500ms duration (under threshold)

        Date.now = vi.fn().mockReturnValue(endTime);

        const context: MetricsContext = {
          eventName: 'contact:fast',
          entityName: 'Contact',
          operation: 'fast',
          args: [],
          startTime,
        };

        const config: MetricsConfig = {
          enableMetrics: true,
          slowOperationThreshold: 1000,
        };

        HandlerMetricsManager.recordMetrics(context, { success: true }, config);

        expect(logger.warn).not.toHaveBeenCalled();
      });

      it('should log periodic summary every 100 operations', () => {
        const config: MetricsConfig = { enableMetrics: true };

        // Simulate 100 operations
        for (let i = 0; i < 100; i++) {
          Date.now = vi.fn().mockReturnValue(1000 + i * 10);

          HandlerMetricsManager.recordMetrics(
            {
              eventName: 'contact:batch',
              entityName: 'Contact',
              operation: 'batch',
              args: [],
              startTime: 1000 + i * 10 - 5, // 5ms each operation
            },
            { success: i < 95 },
            config
          ); // 5 failures
        }

        expect(logger.info).toHaveBeenCalledWith(
          'Handler metrics summary for Contact:batch',
          {
            count: 100,
            avgTime: 5,
            minTime: 5,
            maxTime: 5,
            errorRate: '5.00%',
          }
        );
      });

      it('should handle results without success property', () => {
        const startTime = 1000;
        const endTime = 1100;

        Date.now = vi.fn().mockReturnValue(endTime);

        const context: MetricsContext = {
          eventName: 'test:event',
          entityName: 'Test',
          operation: 'test',
          args: [],
          startTime,
        };

        const config: MetricsConfig = { enableMetrics: true };

        HandlerMetricsManager.recordMetrics(
          context,
          { data: 'result' },
          config
        );

        const metrics = HandlerMetricsManager.getHandlerMetrics('Test', 'test');
        expect(metrics?.errors).toBe(0); // Should not count as error
      });

      it('should handle null/undefined results', () => {
        const startTime = 1000;
        const endTime = 1100;

        Date.now = vi.fn().mockReturnValue(endTime);

        const context: MetricsContext = {
          eventName: 'test:event',
          entityName: 'Test',
          operation: 'test',
          args: [],
          startTime,
        };

        const config: MetricsConfig = { enableMetrics: true };

        HandlerMetricsManager.recordMetrics(context, null, config);
        HandlerMetricsManager.recordMetrics(context, undefined, config);

        const metrics = HandlerMetricsManager.getHandlerMetrics('Test', 'test');
        expect(metrics?.count).toBe(2);
        expect(metrics?.errors).toBe(0);
      });
    });

    describe('getPerformanceMetrics', () => {
      it('should return empty object when no metrics recorded', () => {
        const metrics = HandlerMetricsManager.getPerformanceMetrics();
        expect(metrics).toEqual({});
      });

      it('should return all recorded metrics', () => {
        const config: MetricsConfig = { enableMetrics: true };

        // Record metrics for different handlers
        Date.now = vi
          .fn()
          .mockReturnValueOnce(1100) // Contact:create - 100ms
          .mockReturnValueOnce(1250) // Contact:update - 150ms
          .mockReturnValueOnce(1350); // Company:create - 100ms

        HandlerMetricsManager.recordMetrics(
          {
            eventName: 'entity:create',
            entityName: 'Contact',
            operation: 'create',
            args: [],
            startTime: 1000,
          },
          { success: true },
          config
        );

        HandlerMetricsManager.recordMetrics(
          {
            eventName: 'entity:update',
            entityName: 'Contact',
            operation: 'update',
            args: [],
            startTime: 1100,
          },
          { success: false },
          config
        );

        HandlerMetricsManager.recordMetrics(
          {
            eventName: 'entity:create',
            entityName: 'Company',
            operation: 'create',
            args: [],
            startTime: 1250,
          },
          { success: true },
          config
        );

        const metrics = HandlerMetricsManager.getPerformanceMetrics();

        expect(Object.keys(metrics)).toHaveLength(3);
        expect(metrics['Contact:create']).toBeDefined();
        expect(metrics['Contact:update']).toBeDefined();
        expect(metrics['Company:create']).toBeDefined();
      });

      it('should return deep copy of metrics (not references)', () => {
        const config: MetricsConfig = { enableMetrics: true };

        Date.now = vi.fn().mockReturnValue(1100);

        HandlerMetricsManager.recordMetrics(
          {
            eventName: 'test:event',
            entityName: 'Test',
            operation: 'test',
            args: [],
            startTime: 1000,
          },
          { success: true },
          config
        );

        const metrics1 = HandlerMetricsManager.getPerformanceMetrics();
        const metrics2 = HandlerMetricsManager.getPerformanceMetrics();

        // Should be equal but not the same reference
        expect(metrics1).toEqual(metrics2);
        expect(metrics1).not.toBe(metrics2);
        expect(metrics1['Test:test']).not.toBe(metrics2['Test:test']);
      });
    });

    describe('getHandlerMetrics', () => {
      it('should return null for non-existent handler', () => {
        const metrics = HandlerMetricsManager.getHandlerMetrics(
          'NonExistent',
          'operation'
        );
        expect(metrics).toBeNull();
      });

      it('should return specific handler metrics', () => {
        const config: MetricsConfig = { enableMetrics: true };

        Date.now = vi.fn().mockReturnValue(1200);

        HandlerMetricsManager.recordMetrics(
          {
            eventName: 'entity:create',
            entityName: 'Contact',
            operation: 'create',
            args: [],
            startTime: 1000,
          },
          { success: true },
          config
        );

        const metrics = HandlerMetricsManager.getHandlerMetrics(
          'Contact',
          'create'
        );
        expect(metrics).toEqual({
          count: 1,
          totalTime: 200,
          avgTime: 200,
          minTime: 200,
          maxTime: 200,
          errors: 0,
        });
      });

      it('should return null for partial match (wrong operation)', () => {
        const config: MetricsConfig = { enableMetrics: true };

        Date.now = vi.fn().mockReturnValue(1100);

        HandlerMetricsManager.recordMetrics(
          {
            eventName: 'entity:create',
            entityName: 'Contact',
            operation: 'create',
            args: [],
            startTime: 1000,
          },
          { success: true },
          config
        );

        const metrics = HandlerMetricsManager.getHandlerMetrics(
          'Contact',
          'update'
        );
        expect(metrics).toBeNull();
      });
    });

    describe('clearMetrics', () => {
      it('should clear all metrics', () => {
        const config: MetricsConfig = { enableMetrics: true };

        // Record some metrics
        Date.now = vi.fn().mockReturnValue(1100);

        HandlerMetricsManager.recordMetrics(
          {
            eventName: 'test:event',
            entityName: 'Test',
            operation: 'test',
            args: [],
            startTime: 1000,
          },
          { success: true },
          config
        );

        let metrics = HandlerMetricsManager.getPerformanceMetrics();
        expect(Object.keys(metrics)).toHaveLength(1);

        HandlerMetricsManager.clearMetrics();

        metrics = HandlerMetricsManager.getPerformanceMetrics();
        expect(metrics).toEqual({});
        expect(logger.info).toHaveBeenCalledWith('Handler metrics cleared');
      });

      it('should be safe to call on empty metrics', () => {
        HandlerMetricsManager.clearMetrics();

        const metrics = HandlerMetricsManager.getPerformanceMetrics();
        expect(metrics).toEqual({});
        expect(logger.info).toHaveBeenCalledWith('Handler metrics cleared');
      });
    });

    describe('clearHandlerMetrics', () => {
      beforeEach(() => {
        const config: MetricsConfig = { enableMetrics: true };

        // Set up test metrics
        Date.now = vi
          .fn()
          .mockReturnValueOnce(1100) // Contact:create
          .mockReturnValueOnce(1200) // Contact:update
          .mockReturnValueOnce(1300); // Company:create

        HandlerMetricsManager.recordMetrics(
          {
            eventName: 'entity:create',
            entityName: 'Contact',
            operation: 'create',
            args: [],
            startTime: 1000,
          },
          { success: true },
          config
        );

        HandlerMetricsManager.recordMetrics(
          {
            eventName: 'entity:update',
            entityName: 'Contact',
            operation: 'update',
            args: [],
            startTime: 1100,
          },
          { success: true },
          config
        );

        HandlerMetricsManager.recordMetrics(
          {
            eventName: 'entity:create',
            entityName: 'Company',
            operation: 'create',
            args: [],
            startTime: 1200,
          },
          { success: true },
          config
        );
      });

      it('should clear specific handler operation metrics', () => {
        HandlerMetricsManager.clearHandlerMetrics('Contact', 'create');

        const metrics = HandlerMetricsManager.getPerformanceMetrics();
        expect(metrics['Contact:create']).toBeUndefined();
        expect(metrics['Contact:update']).toBeDefined();
        expect(metrics['Company:create']).toBeDefined();

        expect(logger.info).toHaveBeenCalledWith(
          'Handler metrics cleared for Contact:create'
        );
      });

      it('should clear all metrics for entity when operation not specified', () => {
        HandlerMetricsManager.clearHandlerMetrics('Contact');

        const metrics = HandlerMetricsManager.getPerformanceMetrics();
        expect(metrics['Contact:create']).toBeUndefined();
        expect(metrics['Contact:update']).toBeUndefined();
        expect(metrics['Company:create']).toBeDefined();

        expect(logger.info).toHaveBeenCalledWith(
          'All handler metrics cleared for entity: Contact'
        );
      });

      it('should handle non-existent entity gracefully', () => {
        HandlerMetricsManager.clearHandlerMetrics('NonExistent', 'operation');

        const metrics = HandlerMetricsManager.getPerformanceMetrics();
        expect(Object.keys(metrics)).toHaveLength(3); // All original metrics should remain

        expect(logger.info).toHaveBeenCalledWith(
          'Handler metrics cleared for NonExistent:operation'
        );
      });

      it('should handle non-existent entity without operation gracefully', () => {
        HandlerMetricsManager.clearHandlerMetrics('NonExistent');

        const metrics = HandlerMetricsManager.getPerformanceMetrics();
        expect(Object.keys(metrics)).toHaveLength(3); // All original metrics should remain

        expect(logger.info).toHaveBeenCalledWith(
          'All handler metrics cleared for entity: NonExistent'
        );
      });
    });

    describe('getSlowestOperations', () => {
      beforeEach(() => {
        const config: MetricsConfig = { enableMetrics: true };

        // Create operations with different average times
        const operations = [
          { entity: 'Contact', op: 'create', times: [100, 200, 300] }, // avg: 200
          { entity: 'Contact', op: 'update', times: [50, 150] }, // avg: 100
          { entity: 'Company', op: 'create', times: [400, 600] }, // avg: 500
          { entity: 'Company', op: 'update', times: [800] }, // avg: 800
        ];

        let currentTime = 1000;
        operations.forEach(({ entity, op, times }) => {
          times.forEach((duration) => {
            Date.now = vi.fn().mockReturnValue(currentTime + duration);

            HandlerMetricsManager.recordMetrics(
              {
                eventName: `${entity.toLowerCase()}:${op}`,
                entityName: entity,
                operation: op,
                args: [],
                startTime: currentTime,
              },
              { success: true },
              config
            );

            currentTime += 1000;
          });
        });
      });

      it('should return slowest operations in descending order', () => {
        const slowest = HandlerMetricsManager.getSlowestOperations();

        expect(slowest).toHaveLength(4);
        expect(slowest[0]).toEqual({
          operation: 'Company:update',
          avgTime: 800,
          maxTime: 800,
          count: 1,
        });
        expect(slowest[1]).toEqual({
          operation: 'Company:create',
          avgTime: 500,
          maxTime: 600,
          count: 2,
        });
        expect(slowest[2]).toEqual({
          operation: 'Contact:create',
          avgTime: 200,
          maxTime: 300,
          count: 3,
        });
        expect(slowest[3]).toEqual({
          operation: 'Contact:update',
          avgTime: 100,
          maxTime: 150,
          count: 2,
        });
      });

      it('should respect limit parameter', () => {
        const slowest = HandlerMetricsManager.getSlowestOperations(2);

        expect(slowest).toHaveLength(2);
        expect(slowest[0].operation).toBe('Company:update');
        expect(slowest[1].operation).toBe('Company:create');
      });

      it('should return empty array when no metrics exist', () => {
        HandlerMetricsManager.clearMetrics();

        const slowest = HandlerMetricsManager.getSlowestOperations();
        expect(slowest).toEqual([]);
      });

      it('should handle limit larger than available operations', () => {
        const slowest = HandlerMetricsManager.getSlowestOperations(10);
        expect(slowest).toHaveLength(4); // Only 4 operations available
      });
    });

    describe('getHighestErrorRates', () => {
      beforeEach(() => {
        const config: MetricsConfig = { enableMetrics: true };

        // Create operations with different error rates
        const operations = [
          { entity: 'Contact', op: 'create', successes: 8, errors: 2 }, // 20% error rate
          { entity: 'Contact', op: 'update', successes: 9, errors: 1 }, // 10% error rate
          { entity: 'Company', op: 'create', successes: 5, errors: 5 }, // 50% error rate
          { entity: 'Company', op: 'update', successes: 10, errors: 0 }, // 0% error rate
        ];

        let currentTime = 1000;
        operations.forEach(({ entity, op, successes, errors }) => {
          // Record successful operations
          for (let i = 0; i < successes; i++) {
            Date.now = vi.fn().mockReturnValue(currentTime + 100);

            HandlerMetricsManager.recordMetrics(
              {
                eventName: `${entity.toLowerCase()}:${op}`,
                entityName: entity,
                operation: op,
                args: [],
                startTime: currentTime,
              },
              { success: true },
              config
            );

            currentTime += 1000;
          }

          // Record failed operations
          for (let i = 0; i < errors; i++) {
            Date.now = vi.fn().mockReturnValue(currentTime + 100);

            HandlerMetricsManager.recordMetrics(
              {
                eventName: `${entity.toLowerCase()}:${op}`,
                entityName: entity,
                operation: op,
                args: [],
                startTime: currentTime,
              },
              { success: false },
              config
            );

            currentTime += 1000;
          }
        });
      });

      it('should return operations with highest error rates in descending order', () => {
        const highest = HandlerMetricsManager.getHighestErrorRates();

        expect(highest).toHaveLength(3); // Only operations with errors > 0
        expect(highest[0]).toEqual({
          operation: 'Company:create',
          errorRate: 50,
          errors: 5,
          count: 10,
        });
        expect(highest[1]).toEqual({
          operation: 'Contact:create',
          errorRate: 20,
          errors: 2,
          count: 10,
        });
        expect(highest[2]).toEqual({
          operation: 'Contact:update',
          errorRate: 10,
          errors: 1,
          count: 10,
        });
      });

      it('should respect limit parameter', () => {
        const highest = HandlerMetricsManager.getHighestErrorRates(1);

        expect(highest).toHaveLength(1);
        expect(highest[0].operation).toBe('Company:create');
        expect(highest[0].errorRate).toBe(50);
      });

      it('should return empty array when no operations have errors', () => {
        HandlerMetricsManager.clearMetrics();

        const config: MetricsConfig = { enableMetrics: true };
        Date.now = vi.fn().mockReturnValue(1100);

        // Record only successful operations
        HandlerMetricsManager.recordMetrics(
          {
            eventName: 'test:event',
            entityName: 'Test',
            operation: 'test',
            args: [],
            startTime: 1000,
          },
          { success: true },
          config
        );

        const highest = HandlerMetricsManager.getHighestErrorRates();
        expect(highest).toEqual([]);
      });

      it('should return empty array when no metrics exist', () => {
        HandlerMetricsManager.clearMetrics();

        const highest = HandlerMetricsManager.getHighestErrorRates();
        expect(highest).toEqual([]);
      });

      it('should calculate error rates correctly for edge cases', () => {
        HandlerMetricsManager.clearMetrics();
        const config: MetricsConfig = { enableMetrics: true };

        Date.now = vi.fn().mockReturnValue(1100);

        // Single operation that fails
        HandlerMetricsManager.recordMetrics(
          {
            eventName: 'edge:case',
            entityName: 'Edge',
            operation: 'case',
            args: [],
            startTime: 1000,
          },
          { success: false },
          config
        );

        const highest = HandlerMetricsManager.getHighestErrorRates();
        expect(highest).toHaveLength(1);
        expect(highest[0]).toEqual({
          operation: 'Edge:case',
          errorRate: 100,
          errors: 1,
          count: 1,
        });
      });
    });
  });

  describe('executeWithMetrics', () => {
    it('should execute operation and record metrics when enabled', async () => {
      const mockOperation = vi.fn().mockResolvedValue({ data: 'test result' });

      const startTime = 1000;
      const endTime = 1200;

      const context: MetricsContext = {
        eventName: 'test:operation',
        entityName: 'Test',
        operation: 'operation',
        args: [{ id: 123 }],
        startTime,
      };

      const config: MetricsConfig = { enableMetrics: true };

      Date.now = vi.fn().mockReturnValue(endTime);

      const result = await executeWithMetrics(context, config, mockOperation);

      expect(result).toEqual({ data: 'test result' });
      expect(mockOperation).toHaveBeenCalledTimes(1);

      // Verify metrics were recorded
      const metrics = HandlerMetricsManager.getHandlerMetrics(
        'Test',
        'operation'
      );
      expect(metrics).toEqual({
        count: 1,
        totalTime: 200,
        avgTime: 200,
        minTime: 200,
        maxTime: 200,
        errors: 0,
      });
    });

    it('should execute operation without recording metrics when disabled', async () => {
      const mockOperation = vi.fn().mockResolvedValue({ data: 'test result' });

      const context: MetricsContext = {
        eventName: 'test:operation',
        entityName: 'Test',
        operation: 'operation',
        args: [],
        startTime: Date.now(),
      };

      const config: MetricsConfig = { enableMetrics: false };

      const result = await executeWithMetrics(context, config, mockOperation);

      expect(result).toEqual({ data: 'test result' });
      expect(mockOperation).toHaveBeenCalledTimes(1);

      // Verify no metrics were recorded
      const metrics = HandlerMetricsManager.getPerformanceMetrics();
      expect(Object.keys(metrics)).toHaveLength(0);
    });

    it('should handle operation that throws error', async () => {
      const mockError = new Error('Operation failed');
      const mockOperation = vi.fn().mockRejectedValue(mockError);

      const startTime = 1000;
      const endTime = 1150;

      const context: MetricsContext = {
        eventName: 'test:operation',
        entityName: 'Test',
        operation: 'operation',
        args: [],
        startTime,
      };

      const config: MetricsConfig = { enableMetrics: true };

      Date.now = vi.fn().mockReturnValue(endTime);

      await expect(
        executeWithMetrics(context, config, mockOperation)
      ).rejects.toThrow('Operation failed');

      // Metrics should still be recorded for the failed operation
      const metrics = HandlerMetricsManager.getHandlerMetrics(
        'Test',
        'operation'
      );
      expect(metrics).toEqual({
        count: 1,
        totalTime: 150,
        avgTime: 150,
        minTime: 150,
        maxTime: 150,
        errors: 0, // Error thrown, not returned as result
      });
    });

    it('should handle operation returning error result', async () => {
      const mockOperation = vi
        .fn()
        .mockResolvedValue({ success: false, error: 'Validation failed' });

      const startTime = 1000;
      const endTime = 1100;

      const context: MetricsContext = {
        eventName: 'test:operation',
        entityName: 'Test',
        operation: 'operation',
        args: [],
        startTime,
      };

      const config: MetricsConfig = { enableMetrics: true };

      Date.now = vi.fn().mockReturnValue(endTime);

      const result = await executeWithMetrics(context, config, mockOperation);

      expect(result).toEqual({ success: false, error: 'Validation failed' });

      // Should record as error in metrics
      const metrics = HandlerMetricsManager.getHandlerMetrics(
        'Test',
        'operation'
      );
      expect(metrics?.errors).toBe(1);
    });

    it('should handle async operations correctly', async () => {
      const delay = (ms: number) =>
        new Promise((resolve) => setTimeout(resolve, ms));

      const mockOperation = vi.fn().mockImplementation(async () => {
        await delay(10);
        return { data: 'async result' };
      });

      const startTime = Date.now();

      const context: MetricsContext = {
        eventName: 'async:operation',
        entityName: 'Async',
        operation: 'operation',
        args: [],
        startTime,
      };

      const config: MetricsConfig = { enableMetrics: true };

      const start = Date.now();
      const result = await executeWithMetrics(context, config, mockOperation);
      const duration = Date.now() - start;

      expect(result).toEqual({ data: 'async result' });
      expect(duration).toBeGreaterThanOrEqual(10);
      expect(mockOperation).toHaveBeenCalledTimes(1);

      // Should record metrics
      const metrics = HandlerMetricsManager.getHandlerMetrics(
        'Async',
        'operation'
      );
      expect(metrics?.count).toBe(1);
    });

    it('should handle operations returning different types of results', async () => {
      const config: MetricsConfig = { enableMetrics: true };

      const operations = [
        { op: () => Promise.resolve('string result'), entity: 'String' },
        { op: () => Promise.resolve(42), entity: 'Number' },
        { op: () => Promise.resolve(true), entity: 'Boolean' },
        { op: () => Promise.resolve(null), entity: 'Null' },
        { op: () => Promise.resolve(undefined), entity: 'Undefined' },
        { op: () => Promise.resolve([1, 2, 3]), entity: 'Array' },
        { op: () => Promise.resolve({ custom: 'object' }), entity: 'Object' },
      ];

      Date.now = vi.fn().mockReturnValue(1100);

      for (const { op, entity } of operations) {
        const context: MetricsContext = {
          eventName: `${entity.toLowerCase()}:test`,
          entityName: entity,
          operation: 'test',
          args: [],
          startTime: 1000,
        };

        const result = await executeWithMetrics(context, config, op);

        // Should return the original result
        expect(result).toEqual(await op());

        // Should record metrics
        const metrics = HandlerMetricsManager.getHandlerMetrics(entity, 'test');
        expect(metrics?.count).toBe(1);
      }
    });
  });

  describe('Edge Cases and Integration', () => {
    it('should handle concurrent operations with same metrics key', async () => {
      const operation = vi.fn().mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        return { data: 'concurrent result' };
      });

      const createContext = (id: number): MetricsContext => ({
        eventName: 'concurrent:operation',
        entityName: 'Concurrent',
        operation: 'operation',
        args: [{ id }],
        startTime: Date.now(),
      });

      const config: MetricsConfig = { enableMetrics: true };

      // Start multiple concurrent operations
      const promises = Array(5)
        .fill(0)
        .map((_, i) => executeWithMetrics(createContext(i), config, operation));

      const results = await Promise.all(promises);

      // All should return the same result
      results.forEach((result) => {
        expect(result).toEqual({ data: 'concurrent result' });
      });

      // All operations should be recorded in metrics
      const metrics = HandlerMetricsManager.getHandlerMetrics(
        'Concurrent',
        'operation'
      );
      expect(metrics?.count).toBe(5);
      expect(operation).toHaveBeenCalledTimes(5);
    });

    it('should handle very large number of operations efficiently', async () => {
      const config: MetricsConfig = { enableMetrics: true };
      const operation = vi.fn().mockResolvedValue({ data: 'bulk result' });

      Date.now = vi.fn().mockReturnValue(1100);

      const startTime = Date.now();

      // Record 1000 operations
      for (let i = 0; i < 1000; i++) {
        const context: MetricsContext = {
          eventName: 'bulk:operation',
          entityName: 'Bulk',
          operation: 'operation',
          args: [{ id: i }],
          startTime: 1000,
        };

        await executeWithMetrics(context, config, operation);
      }

      const duration = Date.now() - startTime;

      const metrics = HandlerMetricsManager.getHandlerMetrics(
        'Bulk',
        'operation'
      );
      expect(metrics?.count).toBe(1000);
      expect(operation).toHaveBeenCalledTimes(1000);

      // Should complete in reasonable time (< 1 second for this test)
      expect(duration).toBeLessThan(1000);
    });

    it('should handle metrics cleanup and re-creation properly', async () => {
      const config: MetricsConfig = { enableMetrics: true };
      const operation = vi.fn().mockResolvedValue({ data: 'test' });

      Date.now = vi.fn().mockReturnValue(1100);

      const context: MetricsContext = {
        eventName: 'cleanup:test',
        entityName: 'Cleanup',
        operation: 'test',
        args: [],
        startTime: 1000,
      };

      // Record initial metrics
      await executeWithMetrics(context, config, operation);

      let metrics = HandlerMetricsManager.getHandlerMetrics('Cleanup', 'test');
      expect(metrics?.count).toBe(1);

      // Clear specific handler metrics
      HandlerMetricsManager.clearHandlerMetrics('Cleanup', 'test');

      metrics = HandlerMetricsManager.getHandlerMetrics('Cleanup', 'test');
      expect(metrics).toBeNull();

      // Record new metrics after clearing
      await executeWithMetrics(context, config, operation);

      metrics = HandlerMetricsManager.getHandlerMetrics('Cleanup', 'test');
      expect(metrics?.count).toBe(1); // Should start fresh
    });

    it('should maintain metrics accuracy with mixed success/failure operations', async () => {
      const config: MetricsConfig = { enableMetrics: true };

      const successOp = vi
        .fn()
        .mockResolvedValue({ success: true, data: 'ok' });
      const failOp = vi
        .fn()
        .mockResolvedValue({ success: false, error: 'fail' });
      const throwOp = vi.fn().mockRejectedValue(new Error('thrown'));

      Date.now = vi
        .fn()
        .mockReturnValueOnce(1100) // success: 100ms
        .mockReturnValueOnce(1250) // fail: 150ms
        .mockReturnValueOnce(1450); // throw: 200ms (but will throw)

      const context: MetricsContext = {
        eventName: 'mixed:operation',
        entityName: 'Mixed',
        operation: 'operation',
        args: [],
        startTime: 1000,
      };

      // Success operation
      await executeWithMetrics(
        { ...context, startTime: 1000 },
        config,
        successOp
      );

      // Fail operation
      await executeWithMetrics({ ...context, startTime: 1100 }, config, failOp);

      // Throwing operation
      try {
        await executeWithMetrics(
          { ...context, startTime: 1250 },
          config,
          throwOp
        );
      } catch (error) {
        // Expected to throw
      }

      const metrics = HandlerMetricsManager.getHandlerMetrics(
        'Mixed',
        'operation'
      );
      expect(metrics).toEqual({
        count: 3,
        totalTime: 450, // 100 + 150 + 200
        avgTime: 150,
        minTime: 100,
        maxTime: 200,
        errors: 1, // Only the failOp counts as error (success: false)
      });
    });
  });
});
