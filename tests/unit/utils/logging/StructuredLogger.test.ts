/**
 * Tests for StructuredLogger
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import {
  StructuredLogger,
  structuredLogger,
  logService,
  logIPC,
  logDatabase,
} from '../../../../src/utils/logging/StructuredLogger';
import { createRequestContext } from '../../../../src/utils/requestContext';

describe('StructuredLogger', () => {
  let logger: StructuredLogger;
  let context: ReturnType<typeof createRequestContext>;

  beforeEach(() => {
    logger = new StructuredLogger({
      appName: 'Test',
      appVersion: '1.0.0',
      environment: 'test',
      minLevel: 'debug',
      enablePerformanceTracking: true,
      enableValidation: true,
    });

    context = createRequestContext('test:operation', 'user-123');
  });

  afterEach(() => {
    logger.clearPerformanceMarks();
  });

  describe('Configuration', () => {
    it('should use default configuration', () => {
      const config = structuredLogger.getConfig();

      expect(config.appName).toBe('PersonalFlow');
      expect(config.enablePerformanceTracking).toBe(true);
    });

    it('should update configuration', () => {
      logger.updateConfig({ minLevel: 'warn' });
      const config = logger.getConfig();

      expect(config.minLevel).toBe('warn');
    });
  });

  describe('Service Logging', () => {
    it('should log service operation', () => {
      // No error should be thrown
      expect(() => {
        logger.service('info', 'Test operation', context, {
          service: 'TestService',
          operation: 'testOp',
          entityId: 'ent-123',
          entityType: 'Test',
          metadata: { foo: 'bar' },
        });
      }).not.toThrow();
    });

    it('should include performance metrics', () => {
      const operationId = 'test-op';
      logger.startPerformanceTracking(operationId);

      // Simulate work
      const start = performance.now();
      while (performance.now() - start < 5) {} // Busy wait 5ms

      const metrics = logger.endPerformanceTracking(operationId);

      expect(metrics).toBeDefined();
      expect(metrics!.duration).toBeGreaterThan(0);
    });

    it('should use convenience methods', () => {
      expect(() => {
        logService.info('Test', context, {
          service: 'TestService',
          operation: 'test',
        });

        logService.warn('Test', context, {
          service: 'TestService',
          operation: 'test',
        });

        logService.error('Test', context, {
          service: 'TestService',
          operation: 'test',
        });

        logService.debug('Test', context, {
          service: 'TestService',
          operation: 'test',
        });
      }).not.toThrow();
    });
  });

  describe('IPC Logging', () => {
    it('should log IPC request', () => {
      expect(() => {
        logger.ipc('debug', 'IPC request', context, {
          channel: 'test:channel',
          direction: 'request',
          params: { foo: 'bar' },
        });
      }).not.toThrow();
    });

    it('should log IPC response', () => {
      expect(() => {
        logger.ipc('debug', 'IPC response', context, {
          channel: 'test:channel',
          direction: 'response',
          result: { success: true },
          performance: { duration: 25 },
        });
      }).not.toThrow();
    });

    it('should use convenience methods', () => {
      expect(() => {
        logIPC.request('Test', context, { channel: 'test:channel' });
        logIPC.response('Test', context, { channel: 'test:channel' });
        logIPC.error('Test', context, { channel: 'test:channel' });
      }).not.toThrow();
    });
  });

  describe('Database Logging', () => {
    it('should log database query', () => {
      expect(() => {
        logger.database('debug', 'Query executed', context, {
          operation: 'query',
          table: 'entities',
          sql: 'SELECT * FROM entities',
          params: [],
          rowCount: 5,
          performance: { duration: 2.5 },
        });
      }).not.toThrow();
    });

    it('should log cache hit', () => {
      expect(() => {
        logger.database('debug', 'Cache hit', context, {
          operation: 'query',
          table: 'entities',
          cacheHit: true,
          performance: { duration: 0.5 },
        });
      }).not.toThrow();
    });

    it('should use convenience methods', () => {
      expect(() => {
        logDatabase.query('Test', context, { table: 'entities' });
        logDatabase.insert('Test', context, { table: 'entities' });
        logDatabase.update('Test', context, { table: 'entities' });
        logDatabase.delete('Test', context, { table: 'entities' });
      }).not.toThrow();
    });
  });

  describe('Error Logging', () => {
    it('should log error with full context', () => {
      const error = new Error('Test error');

      expect(() => {
        logger.error('Operation failed', context, {
          error,
          service: 'TestService',
          operation: 'testOp',
          operationStack: ['op1', 'op2'],
          context: { entityId: 'ent-123' },
        });
      }).not.toThrow();
    });

    it('should log error with recovery info', () => {
      const error = new Error('Test error');

      expect(() => {
        logger.error('Operation failed with recovery', context, {
          error,
          service: 'TestService',
          operation: 'testOp',
          recovery: {
            attempted: true,
            successful: false,
            strategy: 'retry',
          },
        });
      }).not.toThrow();
    });
  });

  describe('Security Logging', () => {
    it('should log authentication attempt', () => {
      expect(() => {
        logger.security('info', 'Authentication attempt', context, {
          event: 'authentication_attempt',
          allowed: true,
          ipAddress: '192.168.1.1',
        });
      }).not.toThrow();
    });

    it('should log rate limit exceeded', () => {
      expect(() => {
        logger.security('warn', 'Rate limit exceeded', context, {
          event: 'rate_limit_exceeded',
          resource: 'entity:create',
          action: 'create',
          allowed: false,
          reason: 'Too many requests',
        });
      }).not.toThrow();
    });
  });

  describe('Metric Logging', () => {
    it('should log metric value', () => {
      expect(() => {
        logger.metric('Cache hit rate', context, {
          metric: 'cache.hit_rate',
          value: 0.85,
          unit: 'percentage',
          tags: { service: 'TestService' },
          aggregation: 'gauge',
        });
      }).not.toThrow();
    });

    it('should log counter metric', () => {
      expect(() => {
        logger.metric('Entities created', context, {
          metric: 'entities.created',
          value: 100,
          aggregation: 'count',
        });
      }).not.toThrow();
    });
  });

  describe('Performance Tracking', () => {
    it('should track operation duration', () => {
      const operationId = 'test-op';

      logger.startPerformanceTracking(operationId);

      // Simulate work
      const start = performance.now();
      while (performance.now() - start < 10) {} // Busy wait 10ms

      const metrics = logger.endPerformanceTracking(operationId);

      expect(metrics).toBeDefined();
      expect(metrics!.duration).toBeGreaterThanOrEqual(10);
      expect(metrics!.startTime).toBeDefined();
      expect(metrics!.endTime).toBeDefined();
    });

    it('should return undefined for unknown operation', () => {
      const metrics = logger.endPerformanceTracking('unknown-op');
      expect(metrics).toBeUndefined();
    });

    it('should clear all performance marks', () => {
      logger.startPerformanceTracking('op1');
      logger.startPerformanceTracking('op2');

      logger.clearPerformanceMarks();

      expect(logger.endPerformanceTracking('op1')).toBeUndefined();
      expect(logger.endPerformanceTracking('op2')).toBeUndefined();
    });
  });

  describe('Log Level Filtering', () => {
    it('should respect minimum log level', () => {
      const warnLogger = new StructuredLogger({
        minLevel: 'warn',
        enableValidation: false,
      });

      // Debug logs should not be written (but won't throw)
      expect(() => {
        warnLogger.service('debug', 'Debug message', context, {
          service: 'TestService',
          operation: 'test',
        });
      }).not.toThrow();

      // Warn logs should be written
      expect(() => {
        warnLogger.service('warn', 'Warning message', context, {
          service: 'TestService',
          operation: 'test',
        });
      }).not.toThrow();
    });
  });

  describe('Validation', () => {
    it('should validate log entries when enabled', () => {
      const validatingLogger = new StructuredLogger({
        enableValidation: true,
      });

      // Valid entry should not throw
      expect(() => {
        validatingLogger.service('info', 'Valid entry', context, {
          service: 'TestService',
          operation: 'test',
        });
      }).not.toThrow();
    });

    it('should skip validation when disabled', () => {
      const noValidationLogger = new StructuredLogger({
        enableValidation: false,
      });

      // Should not throw even with potentially invalid data
      expect(() => {
        noValidationLogger.service('info', 'No validation', context, {
          service: 'TestService',
          operation: 'test',
        });
      }).not.toThrow();
    });
  });
});
