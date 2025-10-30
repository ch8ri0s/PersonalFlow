/**
 * Metrics IPC Handlers
 *
 * Expose metrics via IPC for monitoring and debugging
 */

/* eslint-disable max-lines-per-function -- Metrics handlers require comprehensive metric collection endpoints */

import { ipcMain, IpcMainInvokeEvent } from 'electron';
import { metrics } from '../../services/MetricsCollectionService';
import { logger } from '../../utils/logger';

/**
 * Register metrics IPC handlers
 */
export function registerMetricsHandlers(): void {
  /**
   * Get all metrics as JSON
   */
  ipcMain.handle('metrics:getAll', async (_event: IpcMainInvokeEvent) => {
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
  });

  /**
   * Export metrics in Prometheus format
   */
  ipcMain.handle(
    'metrics:exportPrometheus',
    async (_event: IpcMainInvokeEvent) => {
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
    }
  );

  /**
   * Export metrics as JSON
   */
  ipcMain.handle('metrics:exportJSON', async (_event: IpcMainInvokeEvent) => {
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
  });

  /**
   * Get a specific metric
   */
  ipcMain.handle(
    'metrics:get',
    async (
      _event: IpcMainInvokeEvent,
      args: { name: string; labels?: Record<string, string> }
    ) => {
      try {
        const { name, labels = {} } = args;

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
        logger.error('Error getting metric', { error, args });
        return {
          success: false,
          error: 'Failed to get metric',
        };
      }
    }
  );

  /**
   * Reset all metrics
   */
  ipcMain.handle('metrics:reset', async (_event: IpcMainInvokeEvent) => {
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
  });

  /**
   * Reset a specific metric
   */
  ipcMain.handle(
    'metrics:resetMetric',
    async (_event: IpcMainInvokeEvent, args: { name: string }) => {
      try {
        const { name } = args;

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
        logger.error('Error resetting metric', { error, args });
        return {
          success: false,
          error: 'Failed to reset metric',
        };
      }
    }
  );

  /**
   * Get metrics summary
   */
  ipcMain.handle('metrics:getSummary', async (_event: IpcMainInvokeEvent) => {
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
  });

  logger.info('Metrics IPC handlers registered');
}
