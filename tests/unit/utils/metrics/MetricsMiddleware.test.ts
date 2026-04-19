// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for MetricsMiddleware
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock the metrics service before any imports that use it
vi.mock('../../../../src/services/MetricsCollectionService', () => ({
  metrics: {
    incrementCounter: vi.fn(),
    recordHistogram: vi.fn(),
    setGauge: vi.fn(),
    recordSummary: vi.fn(),
  },
}));

import {
  trackKGOperation,
  trackIPCRequest,
  trackDatabaseQuery,
  trackCacheMetrics,
  trackAIInference,
  withIPCMetrics,
  withDatabaseMetrics,
  MetricsTimer,
  startTimer,
  trackBatchOperation,
} from '../../../../src/utils/metrics/MetricsMiddleware';
import { metrics } from '../../../../src/services/MetricsCollectionService';
import { createRequestContext } from '../../../../src/utils/requestContext';

describe('MetricsMiddleware', () => {
  const mockMetrics = metrics as {
    incrementCounter: ReturnType<typeof vi.fn>;
    recordHistogram: ReturnType<typeof vi.fn>;
    setGauge: ReturnType<typeof vi.fn>;
    recordSummary: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('trackKGOperation', () => {
    it('should increment kg_entity_created_total counter for create operation', () => {
      trackKGOperation('create', 'Contact', 42);

      expect(mockMetrics.incrementCounter).toHaveBeenCalledWith(
        'kg_entity_created_total',
        { type: 'Contact' }
      );
    });

    it('should record histogram when duration is provided', () => {
      trackKGOperation('create', 'Contact', 42);

      expect(mockMetrics.recordHistogram).toHaveBeenCalledWith(
        'kg_operation_duration_ms',
        42,
        { service: 'KnowledgeGraph', operation: 'create', type: 'Contact' }
      );
    });

    it('should use kg_queries_total for query operation', () => {
      trackKGOperation('query', 'Person', 10);

      expect(mockMetrics.incrementCounter).toHaveBeenCalledWith(
        'kg_queries_total',
        { type: 'Person' }
      );
    });

    it('should use kg_entity_updated_total for update operation', () => {
      trackKGOperation('update', 'Company');

      expect(mockMetrics.incrementCounter).toHaveBeenCalledWith(
        'kg_entity_updated_total',
        { type: 'Company' }
      );
    });

    it('should use kg_entity_deleted_total for delete operation', () => {
      trackKGOperation('delete', 'Contact');

      expect(mockMetrics.incrementCounter).toHaveBeenCalledWith(
        'kg_entity_deleted_total',
        { type: 'Contact' }
      );
    });

    it('should not record histogram when duration is omitted', () => {
      trackKGOperation('create', 'Contact');

      expect(mockMetrics.recordHistogram).not.toHaveBeenCalled();
    });
  });

  describe('trackIPCRequest', () => {
    it('should track IPC counter and histogram on success', () => {
      trackIPCRequest('kg:entity:get', 15, 'success');

      expect(mockMetrics.incrementCounter).toHaveBeenCalledWith(
        'ipc_requests_total',
        { channel: 'kg:entity:get', status: 'success' }
      );
      expect(mockMetrics.recordHistogram).toHaveBeenCalledWith(
        'ipc_request_duration_ms',
        15,
        { channel: 'kg:entity:get' }
      );
    });

    it('should track IPC counter on error status', () => {
      trackIPCRequest('kg:entity:create', 5, 'error');

      expect(mockMetrics.incrementCounter).toHaveBeenCalledWith(
        'ipc_requests_total',
        { channel: 'kg:entity:create', status: 'error' }
      );
    });
  });

  describe('trackDatabaseQuery', () => {
    it('should track DB query counter and histogram', () => {
      trackDatabaseQuery('query', 'entities', 5);

      expect(mockMetrics.incrementCounter).toHaveBeenCalledWith(
        'db_queries_total',
        { operation: 'query', table: 'entities' }
      );
      expect(mockMetrics.recordHistogram).toHaveBeenCalledWith(
        'db_query_duration_ms',
        5,
        { operation: 'query' }
      );
    });

    it('should track insert operations', () => {
      trackDatabaseQuery('insert', 'entities', 2);

      expect(mockMetrics.incrementCounter).toHaveBeenCalledWith(
        'db_queries_total',
        { operation: 'insert', table: 'entities' }
      );
    });
  });

  describe('trackCacheMetrics', () => {
    it('should set cache size and hit rate gauges', () => {
      trackCacheMetrics('EntityCache', 100, 0.85);

      expect(mockMetrics.setGauge).toHaveBeenCalledWith('kg_cache_size', 100, {
        service: 'EntityCache',
      });
      expect(mockMetrics.setGauge).toHaveBeenCalledWith(
        'kg_cache_hit_rate',
        0.85,
        { service: 'EntityCache' }
      );
    });
  });

  describe('trackAIInference', () => {
    it('should track AI inference counter and histogram on success', () => {
      trackAIInference('transformers', 200, true);

      expect(mockMetrics.incrementCounter).toHaveBeenCalledWith(
        'ai_inference_total',
        { model: 'transformers', status: 'success' }
      );
      expect(mockMetrics.recordHistogram).toHaveBeenCalledWith(
        'ai_inference_duration_ms',
        200,
        { model: 'transformers' }
      );
    });

    it('should track AI inference counter with error status on failure', () => {
      trackAIInference('transformers', 50, false);

      expect(mockMetrics.incrementCounter).toHaveBeenCalledWith(
        'ai_inference_total',
        { model: 'transformers', status: 'error' }
      );
    });

    it('should default success to true', () => {
      trackAIInference('ollama', 100);

      expect(mockMetrics.incrementCounter).toHaveBeenCalledWith(
        'ai_inference_total',
        { model: 'ollama', status: 'success' }
      );
    });
  });

  describe('withIPCMetrics', () => {
    const context = createRequestContext('test', 'user-1');

    it('should call handler and record success metrics', async () => {
      const handler = vi.fn().mockResolvedValue({ data: 'ok' });
      const wrapped = withIPCMetrics('kg:test', handler);

      const result = await wrapped({}, {}, context);

      expect(result).toEqual({ data: 'ok' });
      expect(handler).toHaveBeenCalledWith({}, {}, context);
      expect(mockMetrics.incrementCounter).toHaveBeenCalledWith(
        'ipc_requests_total',
        expect.objectContaining({ channel: 'kg:test', status: 'success' })
      );
      expect(mockMetrics.recordHistogram).toHaveBeenCalledWith(
        'ipc_request_duration_ms',
        expect.any(Number),
        { channel: 'kg:test' }
      );
    });

    it('should record error metrics and re-throw on handler failure', async () => {
      const error = new Error('Handler failed');
      const handler = vi.fn().mockRejectedValue(error);
      const wrapped = withIPCMetrics('kg:test', handler);

      await expect(wrapped({}, {}, context)).rejects.toThrow('Handler failed');

      expect(mockMetrics.incrementCounter).toHaveBeenCalledWith(
        'ipc_requests_total',
        expect.objectContaining({ channel: 'kg:test', status: 'error' })
      );
      expect(mockMetrics.recordHistogram).toHaveBeenCalled();
    });
  });

  describe('withDatabaseMetrics', () => {
    it('should call fn and record metrics on success', async () => {
      const fn = vi.fn().mockResolvedValue([1, 2, 3]);

      const result = await withDatabaseMetrics('query', 'entities', fn);

      expect(result).toEqual([1, 2, 3]);
      expect(fn).toHaveBeenCalled();
      expect(mockMetrics.incrementCounter).toHaveBeenCalledWith(
        'db_queries_total',
        { operation: 'query', table: 'entities' }
      );
      expect(mockMetrics.recordHistogram).toHaveBeenCalledWith(
        'db_query_duration_ms',
        expect.any(Number),
        { operation: 'query' }
      );
    });

    it('should record error metrics and re-throw on fn failure', async () => {
      const error = new Error('DB error');
      const fn = vi.fn().mockRejectedValue(error);

      await expect(
        withDatabaseMetrics('insert', 'entities', fn)
      ).rejects.toThrow('DB error');

      // Even on error, database metrics should be recorded
      expect(mockMetrics.incrementCounter).toHaveBeenCalledWith(
        'db_queries_total',
        { operation: 'insert', table: 'entities' }
      );
    });
  });

  describe('MetricsTimer', () => {
    it('stop() should record histogram and return non-negative duration', () => {
      const timer = new MetricsTimer('test_metric', { service: 'TestService' });

      const duration = timer.stop();

      expect(duration).toBeGreaterThanOrEqual(0);
      expect(mockMetrics.recordHistogram).toHaveBeenCalledWith(
        'test_metric',
        duration,
        { service: 'TestService' }
      );
    });

    it('elapsed() should return time without stopping timer or recording', () => {
      const timer = new MetricsTimer('test_metric');

      const elapsed = timer.elapsed();

      expect(elapsed).toBeGreaterThanOrEqual(0);
      expect(mockMetrics.recordHistogram).not.toHaveBeenCalled();
    });

    it('should use empty labels by default', () => {
      const timer = new MetricsTimer('my_metric');
      timer.stop();

      expect(mockMetrics.recordHistogram).toHaveBeenCalledWith(
        'my_metric',
        expect.any(Number),
        {}
      );
    });
  });

  describe('startTimer', () => {
    it('should return a MetricsTimer that records histogram on stop', () => {
      const timer = startTimer('custom_duration', { operation: 'test' });
      const duration = timer.stop();

      expect(duration).toBeGreaterThanOrEqual(0);
      expect(mockMetrics.recordHistogram).toHaveBeenCalledWith(
        'custom_duration',
        duration,
        { operation: 'test' }
      );
    });

    it('should return a MetricsTimer instance', () => {
      const timer = startTimer('metric');
      expect(timer).toBeInstanceOf(MetricsTimer);
    });
  });

  describe('trackBatchOperation', () => {
    it('should record all batch metrics', () => {
      trackBatchOperation({
        operation: 'import',
        service: 'BulkImport',
        batchSize: 10,
        successCount: 8,
        failureCount: 2,
        duration: 100,
      });

      // Success counter
      expect(mockMetrics.incrementCounter).toHaveBeenCalledWith(
        'batch_items_processed_total',
        { service: 'BulkImport', operation: 'import', status: 'success' },
        8
      );
      // Failure counter
      expect(mockMetrics.incrementCounter).toHaveBeenCalledWith(
        'batch_items_processed_total',
        { service: 'BulkImport', operation: 'import', status: 'failure' },
        2
      );
      // Batch duration histogram
      expect(mockMetrics.recordHistogram).toHaveBeenCalledWith(
        'batch_operation_duration_ms',
        100,
        { service: 'BulkImport', operation: 'import' }
      );
      // Per-item duration histogram (100 / 10 = 10)
      expect(mockMetrics.recordHistogram).toHaveBeenCalledWith(
        'batch_item_duration_ms',
        10,
        { service: 'BulkImport', operation: 'import' }
      );
    });
  });
});
