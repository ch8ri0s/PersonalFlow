/**
 * Metrics IPC Handlers Unit Tests
 * Tests for metrics IPC handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerMetricsHandlers } from '../../../src/electron/handlers/migrated/metricsHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

// Mock the metrics service
vi.mock('../../../src/services/MetricsCollectionService', () => ({
  metrics: {
    getAllMetrics: vi.fn(),
    exportPrometheus: vi.fn(),
    exportJSON: vi.fn(),
    getMetric: vi.fn(),
    reset: vi.fn(),
    resetMetric: vi.fn(),
  },
}));

import { metrics } from '../../../src/services/MetricsCollectionService';

describe('Metrics IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    // Create a mock factory that stores handlers
    registeredHandlers = new Map();

    factory = {
      register: vi.fn((config) => {
        registeredHandlers.set(config.channel, config);
      }),
      handle: vi.fn(),
      unregister: vi.fn(),
      unregisterAll: vi.fn(),
      getMetrics: vi.fn(),
      resetMetrics: vi.fn(),
    } as any;

    // Create mock services (metrics handlers don't use services)
    mockServices = {} as any;

    // Reset metrics mocks
    vi.mocked(metrics.getAllMetrics).mockReset();
    vi.mocked(metrics.exportPrometheus).mockReset();
    vi.mocked(metrics.exportJSON).mockReset();
    vi.mocked(metrics.getMetric).mockReset();
    vi.mocked(metrics.reset).mockReset();
    vi.mocked(metrics.resetMetric).mockReset();

    // Register handlers
    registerMetricsHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('should register all 7 metrics handlers', () => {
      expect(factory.register).toHaveBeenCalledTimes(7);
    });

    it('should register metrics:getAll handler', () => {
      expect(registeredHandlers.has('metrics:getAll')).toBe(true);
      const handler = registeredHandlers.get('metrics:getAll');
      expect(handler.rateLimit).toEqual({
        maxRequests: 60,
        windowMs: 60000,
      });
    });

    it('should register metrics:exportPrometheus handler', () => {
      expect(registeredHandlers.has('metrics:exportPrometheus')).toBe(true);
      const handler = registeredHandlers.get('metrics:exportPrometheus');
      expect(handler.rateLimit).toEqual({
        maxRequests: 10,
        windowMs: 60000,
      });
    });

    it('should register metrics:exportJSON handler', () => {
      expect(registeredHandlers.has('metrics:exportJSON')).toBe(true);
      const handler = registeredHandlers.get('metrics:exportJSON');
      expect(handler.rateLimit).toEqual({
        maxRequests: 10,
        windowMs: 60000,
      });
    });

    it('should register metrics:get handler', () => {
      expect(registeredHandlers.has('metrics:get')).toBe(true);
      const handler = registeredHandlers.get('metrics:get');
      expect(handler.rateLimit).toEqual({
        maxRequests: 60,
        windowMs: 60000,
      });
    });

    it('should register metrics:reset handler', () => {
      expect(registeredHandlers.has('metrics:reset')).toBe(true);
      const handler = registeredHandlers.get('metrics:reset');
      expect(handler.rateLimit).toEqual({
        maxRequests: 5,
        windowMs: 60000,
      });
    });

    it('should register metrics:resetMetric handler', () => {
      expect(registeredHandlers.has('metrics:resetMetric')).toBe(true);
      const handler = registeredHandlers.get('metrics:resetMetric');
      expect(handler.rateLimit).toEqual({
        maxRequests: 10,
        windowMs: 60000,
      });
    });

    it('should register metrics:getSummary handler', () => {
      expect(registeredHandlers.has('metrics:getSummary')).toBe(true);
      const handler = registeredHandlers.get('metrics:getSummary');
      expect(handler.rateLimit).toEqual({
        maxRequests: 30,
        windowMs: 60000,
      });
    });
  });

  describe('metrics:getAll Handler', () => {
    it('should get all metrics successfully', async () => {
      const mockMetrics = [
        { name: 'http_requests_total', type: 'counter', value: 100 },
        {
          name: 'http_request_duration',
          type: 'histogram',
          count: 50,
          sum: 250,
        },
        { name: 'active_connections', type: 'gauge', value: 10 },
      ];

      vi.mocked(metrics.getAllMetrics).mockReturnValue({
        success: true,
        data: mockMetrics,
      } as any);

      const handler = registeredHandlers.get('metrics:getAll');
      const result = await handler.handler();

      expect(result).toEqual({
        success: true,
        data: mockMetrics,
      });
    });

    it('should handle failure to get metrics', async () => {
      vi.mocked(metrics.getAllMetrics).mockReturnValue({
        success: false,
        error: 'Metrics service unavailable',
      } as any);

      const handler = registeredHandlers.get('metrics:getAll');
      const result = await handler.handler();

      expect(result).toEqual({
        success: false,
        error: 'Metrics service unavailable',
      });
    });

    it('should handle exceptions', async () => {
      vi.mocked(metrics.getAllMetrics).mockImplementation(() => {
        throw new Error('Unexpected error');
      });

      const handler = registeredHandlers.get('metrics:getAll');
      const result = await handler.handler();

      expect(result).toEqual({
        success: false,
        error: 'Failed to get metrics',
      });
    });
  });

  describe('metrics:exportPrometheus Handler', () => {
    it('should export metrics in Prometheus format', async () => {
      const prometheusOutput = `# HELP http_requests_total Total HTTP requests
# TYPE http_requests_total counter
http_requests_total 100
`;

      vi.mocked(metrics.exportPrometheus).mockReturnValue({
        success: true,
        data: prometheusOutput,
      } as any);

      const handler = registeredHandlers.get('metrics:exportPrometheus');
      const result = await handler.handler();

      expect(result).toEqual({
        success: true,
        data: prometheusOutput,
      });
    });

    it('should handle export failure', async () => {
      vi.mocked(metrics.exportPrometheus).mockReturnValue({
        success: false,
        error: 'Export failed',
      } as any);

      const handler = registeredHandlers.get('metrics:exportPrometheus');
      const result = await handler.handler();

      expect(result).toEqual({
        success: false,
        error: 'Export failed',
      });
    });
  });

  describe('metrics:exportJSON Handler', () => {
    it('should export metrics as JSON', async () => {
      const jsonOutput = JSON.stringify({
        metrics: [{ name: 'http_requests_total', value: 100 }],
        timestamp: '2024-01-15T12:00:00Z',
      });

      vi.mocked(metrics.exportJSON).mockReturnValue({
        success: true,
        data: jsonOutput,
      } as any);

      const handler = registeredHandlers.get('metrics:exportJSON');
      const result = await handler.handler();

      expect(result).toEqual({
        success: true,
        data: jsonOutput,
      });
    });
  });

  describe('metrics:get Handler', () => {
    it('should get specific metric by name', async () => {
      const mockMetric = {
        name: 'http_requests_total',
        type: 'counter',
        value: 100,
        labels: { method: 'GET' },
      };

      vi.mocked(metrics.getMetric).mockReturnValue({
        success: true,
        data: mockMetric,
      } as any);

      const handler = registeredHandlers.get('metrics:get');
      const result = await handler.handler({
        name: 'http_requests_total',
        labels: { method: 'GET' },
      });

      expect(result).toEqual({
        success: true,
        data: mockMetric,
      });
      expect(metrics.getMetric).toHaveBeenCalledWith('http_requests_total', {
        method: 'GET',
      });
    });

    it('should get metric without labels', async () => {
      vi.mocked(metrics.getMetric).mockReturnValue({
        success: true,
        data: { name: 'test', value: 50 },
      } as any);

      const handler = registeredHandlers.get('metrics:get');
      await handler.handler({ name: 'test' });

      expect(metrics.getMetric).toHaveBeenCalledWith('test', {});
    });

    it('should return error for non-existent metric', async () => {
      vi.mocked(metrics.getMetric).mockReturnValue({
        success: false,
        error: 'Metric not found',
      } as any);

      const handler = registeredHandlers.get('metrics:get');
      const result = await handler.handler({ name: 'non_existent' });

      expect(result).toEqual({
        success: false,
        error: 'Metric not found',
      });
    });
  });

  describe('metrics:reset Handler', () => {
    it('should reset all metrics', async () => {
      vi.mocked(metrics.reset).mockReturnValue({
        success: true,
      } as any);

      const handler = registeredHandlers.get('metrics:reset');
      const result = await handler.handler();

      expect(result).toEqual({
        success: true,
      });
    });

    it('should handle reset failure', async () => {
      vi.mocked(metrics.reset).mockReturnValue({
        success: false,
        error: 'Reset failed',
      } as any);

      const handler = registeredHandlers.get('metrics:reset');
      const result = await handler.handler();

      expect(result).toEqual({
        success: false,
        error: 'Reset failed',
      });
    });
  });

  describe('metrics:resetMetric Handler', () => {
    it('should reset specific metric', async () => {
      vi.mocked(metrics.resetMetric).mockReturnValue({
        success: true,
      } as any);

      const handler = registeredHandlers.get('metrics:resetMetric');
      const result = await handler.handler({ name: 'http_requests_total' });

      expect(result).toEqual({
        success: true,
      });
      expect(metrics.resetMetric).toHaveBeenCalledWith('http_requests_total');
    });

    it('should handle reset metric failure', async () => {
      vi.mocked(metrics.resetMetric).mockReturnValue({
        success: false,
        error: 'Metric not found',
      } as any);

      const handler = registeredHandlers.get('metrics:resetMetric');
      const result = await handler.handler({ name: 'non_existent' });

      expect(result).toEqual({
        success: false,
        error: 'Metric not found',
      });
    });
  });

  describe('metrics:getSummary Handler', () => {
    it('should get metrics summary', async () => {
      const mockMetrics = [
        { name: 'counter1', type: 'counter', value: 100 },
        { name: 'counter2', type: 'counter', value: 50 },
        { name: 'histogram1', type: 'histogram', count: 20, sum: 100 },
        { name: 'gauge1', type: 'gauge', value: 10 },
      ];

      vi.mocked(metrics.getAllMetrics).mockReturnValue({
        success: true,
        data: mockMetrics,
      } as any);

      const handler = registeredHandlers.get('metrics:getSummary');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.totalMetrics).toBe(4);
      expect(result.data.byType.counter).toBe(2);
      expect(result.data.byType.histogram).toBe(1);
      expect(result.data.byType.gauge).toBe(1);
      expect(result.data.topCounters).toHaveLength(2);
      expect(result.data.topCounters[0].value).toBe(100);
      expect(result.data.gauges).toHaveLength(1);
    });

    it('should return top 10 counters sorted by value', async () => {
      const mockMetrics = Array(15)
        .fill(null)
        .map((_, i) => ({
          name: `counter_${i}`,
          type: 'counter',
          value: i * 10,
        }));

      vi.mocked(metrics.getAllMetrics).mockReturnValue({
        success: true,
        data: mockMetrics,
      } as any);

      const handler = registeredHandlers.get('metrics:getSummary');
      const result = await handler.handler();

      expect(result.data.topCounters).toHaveLength(10);
      expect(result.data.topCounters[0].value).toBe(140);
    });

    it('should calculate histogram averages correctly', async () => {
      const mockMetrics = [
        { name: 'hist1', type: 'histogram', count: 10, sum: 100 },
        { name: 'hist2', type: 'histogram', count: 0, sum: 0 },
      ];

      vi.mocked(metrics.getAllMetrics).mockReturnValue({
        success: true,
        data: mockMetrics,
      } as any);

      const handler = registeredHandlers.get('metrics:getSummary');
      const result = await handler.handler();

      const hist1 = result.data.topHistograms.find(
        (h: any) => h.name === 'hist1'
      );
      const hist2 = result.data.topHistograms.find(
        (h: any) => h.name === 'hist2'
      );

      expect(hist1.avg).toBe(10);
      expect(hist2.avg).toBe(0);
    });

    it('should handle failure to get metrics', async () => {
      vi.mocked(metrics.getAllMetrics).mockReturnValue({
        success: false,
        error: 'Failed',
      } as any);

      const handler = registeredHandlers.get('metrics:getSummary');
      const result = await handler.handler();

      expect(result).toEqual({
        success: false,
        error: 'Failed to get metrics',
      });
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have very strict limits for reset operations', () => {
      const resetHandler = registeredHandlers.get('metrics:reset');
      expect(resetHandler.rateLimit.maxRequests).toBe(5);

      const resetMetricHandler = registeredHandlers.get('metrics:resetMetric');
      expect(resetMetricHandler.rateLimit.maxRequests).toBe(10);
    });

    it('should have moderate limits for export operations', () => {
      const prometheusHandler = registeredHandlers.get(
        'metrics:exportPrometheus'
      );
      const jsonHandler = registeredHandlers.get('metrics:exportJSON');

      expect(prometheusHandler.rateLimit.maxRequests).toBe(10);
      expect(jsonHandler.rateLimit.maxRequests).toBe(10);
    });

    it('should have higher limits for read operations', () => {
      const getAllHandler = registeredHandlers.get('metrics:getAll');
      const getHandler = registeredHandlers.get('metrics:get');

      expect(getAllHandler.rateLimit.maxRequests).toBe(60);
      expect(getHandler.rateLimit.maxRequests).toBe(60);
    });

    it('should have moderate limits for summary', () => {
      const summaryHandler = registeredHandlers.get('metrics:getSummary');
      expect(summaryHandler.rateLimit.maxRequests).toBe(30);
    });
  });
});
