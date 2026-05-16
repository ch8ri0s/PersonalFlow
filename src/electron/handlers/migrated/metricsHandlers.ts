// SPDX-License-Identifier: EUPL-1.2
/**
 * Metrics IPC Handlers using Factory Pattern
 * Expose metrics via IPC for monitoring and debugging
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { MetricsHandlerServices } from './metrics-services.types';
import { schemas } from '../../validation/schemas';
import { metrics } from '../../../services/MetricsCollectionService';
import { logger } from '../../../utils/logger';

export function registerMetricsHandlers(
  factory: IPCHandlerFactory,
  _services: MetricsHandlerServices
): void {
  // ===== GET ALL METRICS =====
  factory.register({
    channel: 'metrics:getAll',
    schema: schemas.metrics.getAll,
    rateLimit: { maxRequests: 60, windowMs: 60000 }, // 60 per minute
    handler: async () => {
      try {
        const result = metrics.getAllMetrics();

        if (!result.success) {
          logger.warn('Failed to get metrics', { error: result.error });
          return {
            success: false,
            error: result.error,
          };
        }

        return {
          success: true,
          data: result.data,
        };
      } catch (error) {
        logger.error('Error getting metrics', { error });
        return {
          success: false,
          error: 'Failed to get metrics',
        };
      }
    },
  });

  // ===== EXPORT METRICS IN PROMETHEUS FORMAT =====
  factory.register({
    channel: 'metrics:exportPrometheus',
    schema: schemas.metrics.exportPrometheus,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 per minute
    handler: async () => {
      try {
        const result = metrics.exportPrometheus();

        if (!result.success) {
          logger.warn('Failed to export Prometheus metrics', {
            error: result.error,
          });
          return {
            success: false,
            error: result.error,
          };
        }

        return {
          success: true,
          data: result.data,
        };
      } catch (error) {
        logger.error('Error exporting Prometheus metrics', { error });
        return {
          success: false,
          error: 'Failed to export metrics',
        };
      }
    },
  });

  // ===== EXPORT METRICS AS JSON =====
  factory.register({
    channel: 'metrics:exportJSON',
    schema: schemas.metrics.exportJSON,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 per minute
    handler: async () => {
      try {
        const result = metrics.exportJSON();

        if (!result.success) {
          logger.warn('Failed to export JSON metrics', { error: result.error });
          return {
            success: false,
            error: result.error,
          };
        }

        return {
          success: true,
          data: result.data,
        };
      } catch (error) {
        logger.error('Error exporting JSON metrics', { error });
        return {
          success: false,
          error: 'Failed to export metrics',
        };
      }
    },
  });

  // ===== GET SPECIFIC METRIC =====
  factory.register({
    channel: 'metrics:get',
    schema: schemas.metrics.get,
    rateLimit: { maxRequests: 60, windowMs: 60000 }, // 60 per minute
    handler: async (params: any) => {
      try {
        const { name, labels = {} } = params;

        const result = metrics.getMetric(name, labels);

        if (!result.success) {
          return {
            success: false,
            error: result.error,
          };
        }

        return {
          success: true,
          data: result.data,
        };
      } catch (error) {
        logger.error('Error getting metric', { error, params });
        return {
          success: false,
          error: 'Failed to get metric',
        };
      }
    },
  });

  // ===== RESET ALL METRICS =====
  factory.register({
    channel: 'metrics:reset',
    schema: schemas.metrics.reset,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    handler: async () => {
      try {
        const result = metrics.reset();

        if (!result.success) {
          logger.warn('Failed to reset metrics', { error: result.error });
          return {
            success: false,
            error: result.error,
          };
        }

        logger.info('Metrics reset successfully');

        return {
          success: true,
        };
      } catch (error) {
        logger.error('Error resetting metrics', { error });
        return {
          success: false,
          error: 'Failed to reset metrics',
        };
      }
    },
  });

  // ===== RESET SPECIFIC METRIC =====
  factory.register({
    channel: 'metrics:resetMetric',
    schema: schemas.metrics.resetMetric,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 per minute
    handler: async (params: any) => {
      try {
        const { name } = params;

        const result = metrics.resetMetric(name);

        if (!result.success) {
          logger.warn('Failed to reset metric', { name, error: result.error });
          return {
            success: false,
            error: result.error,
          };
        }

        logger.info('Metric reset successfully', { name });

        return {
          success: true,
        };
      } catch (error) {
        logger.error('Error resetting metric', { error, params });
        return {
          success: false,
          error: 'Failed to reset metric',
        };
      }
    },
  });

  // ===== GET METRICS SUMMARY =====
  factory.register({
    channel: 'metrics:getSummary',
    schema: schemas.metrics.getSummary,
    rateLimit: { maxRequests: 30, windowMs: 60000 }, // 30 per minute
    handler: async () => {
      try {
        const allMetricsResult = metrics.getAllMetrics();

        if (!allMetricsResult.success || !allMetricsResult.data) {
          return {
            success: false,
            error: 'Failed to get metrics',
          };
        }

        const allMetrics = allMetricsResult.data;

        // Calculate summary statistics
        const summary = {
          totalMetrics: allMetrics.length,
          byType: {
            counter: 0,
            histogram: 0,
            gauge: 0,
            summary: 0,
          },
          topCounters: [] as Array<{ name: string; value: number }>,
          topHistograms: [] as Array<{
            name: string;
            count: number;
            avg: number;
          }>,
          gauges: [] as Array<{ name: string; value: number }>,
        };

        // Count by type
        for (const metric of allMetrics) {
          summary.byType[metric.type]++;
        }

        // Top counters (by value)
        const counters = allMetrics
          .filter((m) => m.type === 'counter')
          .map((m: any) => ({ name: m.name, value: m.value }))
          .sort((a, b) => b.value - a.value)
          .slice(0, 10);
        summary.topCounters = counters;

        // Top histograms (by count)
        const histograms = allMetrics
          .filter((m) => m.type === 'histogram')
          .map((m: any) => ({
            name: m.name,
            count: m.count,
            avg: m.count > 0 ? m.sum / m.count : 0,
          }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 10);
        summary.topHistograms = histograms;

        // All gauges
        const gauges = allMetrics
          .filter((m) => m.type === 'gauge')
          .map((m: any) => ({ name: m.name, value: m.value }));
        summary.gauges = gauges;

        return {
          success: true,
          data: summary,
        };
      } catch (error) {
        logger.error('Error getting metrics summary', { error });
        return {
          success: false,
          error: 'Failed to get metrics summary',
        };
      }
    },
  });

  logger.info('✅ Metrics handlers registered with factory pattern');
}
