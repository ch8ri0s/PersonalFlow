// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for LoggingMiddleware
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock structuredLogger (used internally by LoggingMiddleware)
vi.mock('../../../../src/utils/logging/StructuredLogger', () => ({
  structuredLogger: {
    service: vi.fn(),
    ipc: vi.fn(),
    database: vi.fn(),
    error: vi.fn(),
    startPerformanceTracking: vi.fn(),
    endPerformanceTracking: vi
      .fn()
      .mockReturnValue({ duration: 10, startTime: 0, endTime: 10 }),
  },
  logService: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
  logIPC: {
    request: vi.fn(),
    response: vi.fn(),
    error: vi.fn(),
  },
  logDatabase: {
    query: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
}));

import {
  withPerformanceTracking,
  withIPCLogging,
  withDatabaseLogging,
  withBatchLogging,
  withRetryLogging,
  logCacheOperation,
} from '../../../../src/utils/logging/LoggingMiddleware';
import { structuredLogger } from '../../../../src/utils/logging/StructuredLogger';
import { createRequestContext } from '../../../../src/utils/requestContext';

describe('LoggingMiddleware', () => {
  const mockLogger = structuredLogger as {
    service: ReturnType<typeof vi.fn>;
    ipc: ReturnType<typeof vi.fn>;
    database: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
    startPerformanceTracking: ReturnType<typeof vi.fn>;
    endPerformanceTracking: ReturnType<typeof vi.fn>;
  };

  const context = createRequestContext('test:operation', 'user-1');

  beforeEach(() => {
    vi.clearAllMocks();
    // Ensure endPerformanceTracking always returns a performance object
    mockLogger.endPerformanceTracking.mockReturnValue({
      duration: 10,
      startTime: performance.now(),
      endTime: performance.now() + 10,
    });
  });

  describe('withPerformanceTracking', () => {
    it('should call fn and return result with performance metrics', async () => {
      const fn = vi.fn().mockResolvedValue('done');

      const { result, performance: perf } = await withPerformanceTracking(
        'test-op',
        context,
        fn
      );

      expect(result).toBe('done');
      expect(fn).toHaveBeenCalled();
      expect(mockLogger.startPerformanceTracking).toHaveBeenCalledWith(
        expect.stringContaining('test-op')
      );
      expect(mockLogger.endPerformanceTracking).toHaveBeenCalled();
      expect(perf).toBeDefined();
      expect(typeof perf.duration).toBe('number');
    });

    it('should re-throw and still end tracking if fn throws', async () => {
      const error = new Error('fn failed');
      const fn = vi.fn().mockRejectedValue(error);

      await expect(
        withPerformanceTracking('test-op', context, fn)
      ).rejects.toThrow('fn failed');

      expect(mockLogger.endPerformanceTracking).toHaveBeenCalled();
    });
  });

  describe('withIPCLogging', () => {
    it('should log request, execute handler, and log response', async () => {
      const handler = vi.fn().mockResolvedValue({ data: 'result' });
      const wrapped = withIPCLogging('kg:entity:get', handler);

      const result = await wrapped({ id: '1' }, {}, context);

      expect(result).toEqual({ data: 'result' });
      expect(handler).toHaveBeenCalledWith({ id: '1' }, {}, context);
      // Should have logged both the request and the response
      expect(mockLogger.ipc).toHaveBeenCalledTimes(2);
      expect(mockLogger.ipc).toHaveBeenCalledWith(
        'debug',
        expect.stringContaining('kg:entity:get'),
        context,
        expect.objectContaining({ direction: 'request' })
      );
      expect(mockLogger.ipc).toHaveBeenCalledWith(
        'debug',
        expect.stringContaining('kg:entity:get'),
        context,
        expect.objectContaining({ direction: 'response' })
      );
    });

    it('should log error and re-throw when handler fails', async () => {
      const error = new Error('IPC handler error');
      const handler = vi.fn().mockRejectedValue(error);
      const wrapped = withIPCLogging('kg:entity:create', handler);

      await expect(wrapped({}, {}, context)).rejects.toThrow(
        'IPC handler error'
      );

      expect(mockLogger.ipc).toHaveBeenCalledWith(
        'error',
        expect.stringContaining('kg:entity:create'),
        context,
        expect.objectContaining({ direction: 'error' })
      );
    });
  });

  describe('withDatabaseLogging', () => {
    it('should log query completion on success', async () => {
      const fn = vi.fn().mockResolvedValue([{ id: 1 }, { id: 2 }]);

      const result = await withDatabaseLogging(
        'query',
        context,
        { table: 'entities', sql: 'SELECT * FROM entities' },
        fn
      );

      expect(result).toEqual([{ id: 1 }, { id: 2 }]);
      expect(mockLogger.database).toHaveBeenCalledWith(
        'debug',
        expect.stringContaining('query'),
        context,
        expect.objectContaining({
          operation: 'query',
          table: 'entities',
          rowCount: 2,
        })
      );
    });

    it('should log error and re-throw on failure', async () => {
      const error = new Error('DB query failed');
      const fn = vi.fn().mockRejectedValue(error);

      await expect(
        withDatabaseLogging('insert', context, { table: 'entities' }, fn)
      ).rejects.toThrow('DB query failed');

      expect(mockLogger.database).toHaveBeenCalledWith(
        'error',
        expect.stringContaining('insert'),
        context,
        expect.objectContaining({ operation: 'insert' })
      );
    });

    it('should extract row count from object with changes field', async () => {
      const fn = vi.fn().mockResolvedValue({ changes: 3 });

      await withDatabaseLogging('update', context, { table: 'entities' }, fn);

      expect(mockLogger.database).toHaveBeenCalledWith(
        'debug',
        expect.any(String),
        context,
        expect.objectContaining({ rowCount: 3 })
      );
    });
  });

  describe('withBatchLogging', () => {
    it('should log batch start and completion with average per-item time', async () => {
      const fn = vi.fn().mockResolvedValue('batch-done');

      const result = await withBatchLogging('import', context, 10, fn);

      expect(result).toBe('batch-done');
      // Should log "Starting batch operation" and "Batch operation completed"
      expect(mockLogger.service).toHaveBeenCalledTimes(2);
      expect(mockLogger.service).toHaveBeenCalledWith(
        'info',
        expect.stringContaining('Starting batch operation'),
        context,
        expect.objectContaining({
          metadata: expect.objectContaining({ batchSize: 10 }),
        })
      );
      expect(mockLogger.service).toHaveBeenCalledWith(
        'info',
        expect.stringContaining('Batch operation completed'),
        context,
        expect.objectContaining({
          metadata: expect.objectContaining({
            batchSize: 10,
            averageTimePerItem: expect.any(Number),
          }),
        })
      );
    });

    it('should log error and re-throw when fn fails', async () => {
      const error = new Error('Batch failed');
      const fn = vi.fn().mockRejectedValue(error);

      await expect(withBatchLogging('import', context, 5, fn)).rejects.toThrow(
        'Batch failed'
      );

      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('Batch operation failed'),
        context,
        expect.objectContaining({ error })
      );
    });
  });

  describe('withRetryLogging', () => {
    it('should succeed on first attempt without retry logging', async () => {
      const fn = vi.fn().mockResolvedValue('success');

      const result = await withRetryLogging('test-op', context, 3, fn);

      expect(result).toBe('success');
      expect(fn).toHaveBeenCalledTimes(1);
      // No retry warning logged on first attempt success
      expect(mockLogger.service).not.toHaveBeenCalled();
    });

    it('should retry on failure and log retry attempts', async () => {
      const fn = vi
        .fn()
        .mockRejectedValueOnce(new Error('fail 1'))
        .mockRejectedValueOnce(new Error('fail 2'))
        .mockResolvedValue('success on 3rd');

      const result = await withRetryLogging('test-op', context, 3, fn);

      expect(result).toBe('success on 3rd');
      expect(fn).toHaveBeenCalledTimes(3);
      // Two failures should have been logged as warn
      expect(mockLogger.service).toHaveBeenCalledWith(
        'warn',
        expect.stringContaining('Retry attempt 1 failed'),
        context,
        expect.any(Object)
      );
      expect(mockLogger.service).toHaveBeenCalledWith(
        'warn',
        expect.stringContaining('Retry attempt 2 failed'),
        context,
        expect.any(Object)
      );
    });

    it('should throw after exhausting all retries', async () => {
      const error = new Error('persistent failure');
      const fn = vi.fn().mockRejectedValue(error);

      await expect(withRetryLogging('test-op', context, 3, fn)).rejects.toThrow(
        'persistent failure'
      );

      expect(fn).toHaveBeenCalledTimes(3);
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('All retries exhausted'),
        context,
        expect.objectContaining({ error })
      );
    });

    it('should log success info when retry eventually succeeds after failure', async () => {
      const fn = vi
        .fn()
        .mockRejectedValueOnce(new Error('fail'))
        .mockResolvedValue('recovered');

      const result = await withRetryLogging('recover-op', context, 2, fn);

      expect(result).toBe('recovered');
      // Retry succeeded info log
      expect(mockLogger.service).toHaveBeenCalledWith(
        'info',
        expect.stringContaining('Retry succeeded'),
        context,
        expect.any(Object)
      );
    });
  });

  describe('logCacheOperation', () => {
    it('should log cache hit operation at trace level', () => {
      logCacheOperation('hit', context, {
        key: 'entity:123',
        service: 'EntityCache',
      });

      expect(mockLogger.service).toHaveBeenCalledWith(
        'trace',
        expect.stringContaining('hit'),
        context,
        expect.objectContaining({
          service: 'EntityCache',
          operation: 'cache_hit',
          metadata: expect.objectContaining({ cacheKey: 'entity:123' }),
        })
      );
    });

    it('should log cache miss operation', () => {
      logCacheOperation('miss', context, {
        key: 'entity:456',
        service: 'EntityCache',
      });

      expect(mockLogger.service).toHaveBeenCalledWith(
        'trace',
        expect.stringContaining('miss'),
        context,
        expect.objectContaining({ operation: 'cache_miss' })
      );
    });

    it('should log cache set operation', () => {
      logCacheOperation('set', context, {
        key: 'entity:789',
        service: 'EntityCache',
        metadata: { ttl: 300 },
      });

      expect(mockLogger.service).toHaveBeenCalledWith(
        'trace',
        expect.stringContaining('set'),
        context,
        expect.objectContaining({
          operation: 'cache_set',
          metadata: expect.objectContaining({ ttl: 300 }),
        })
      );
    });

    it('should log cache evict operation', () => {
      logCacheOperation('evict', context, {
        key: 'entity:999',
        service: 'EntityCache',
      });

      expect(mockLogger.service).toHaveBeenCalledWith(
        'trace',
        expect.stringContaining('evict'),
        context,
        expect.objectContaining({ operation: 'cache_evict' })
      );
    });
  });
});
