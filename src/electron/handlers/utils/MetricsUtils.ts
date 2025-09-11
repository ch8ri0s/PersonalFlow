/**
 * Metrics utilities for handler operations
 * 
 * Extracts performance monitoring logic to reduce handler complexity
 * and provide reusable metrics collection functionality.
 */

import { logger } from '../../../utils/logger';

/**
 * Performance metrics data
 */
interface PerformanceMetrics {
  count: number;
  totalTime: number;
  avgTime: number;
  minTime: number;
  maxTime: number;
  errors: number;
}

/**
 * Metrics context for operations
 */
export interface MetricsContext {
  eventName: string;
  entityName: string;
  operation: string;
  args: any[];
  startTime: number;
}

/**
 * Metrics configuration
 */
export interface MetricsConfig {
  enableMetrics?: boolean;
  slowOperationThreshold?: number; // Threshold in ms for slow operation warnings
}

/**
 * Performance metrics manager for handler operations
 */
export class HandlerMetricsManager {
  private static metrics = new Map<string, PerformanceMetrics>();
  private static readonly DEFAULT_SLOW_THRESHOLD = 1000; // 1 second

  /**
   * Record performance metrics for an operation
   */
  static recordMetrics(
    context: MetricsContext, 
    result: any, 
    config?: MetricsConfig
  ): void {
    if (!config?.enableMetrics) {
      return;
    }

    const duration = Date.now() - context.startTime;
    const metricsKey = `${context.entityName}:${context.operation}`;

    // Initialize metrics if not exists
    if (!this.metrics.has(metricsKey)) {
      this.metrics.set(metricsKey, {
        count: 0,
        totalTime: 0,
        avgTime: 0,
        minTime: Infinity,
        maxTime: 0,
        errors: 0,
      });
    }

    const metrics = this.metrics.get(metricsKey)!;
    
    // Update metrics
    metrics.count++;
    metrics.totalTime += duration;
    metrics.avgTime = metrics.totalTime / metrics.count;
    metrics.minTime = Math.min(metrics.minTime, duration);
    metrics.maxTime = Math.max(metrics.maxTime, duration);

    // Track errors
    if (result && result.success === false) {
      metrics.errors++;
    }

    // Log slow operations
    const threshold = config?.slowOperationThreshold || this.DEFAULT_SLOW_THRESHOLD;
    if (duration > threshold) {
      logger.warn(`Slow handler operation detected`, {
        ...context,
        duration,
        threshold,
      });
    }

    // Log periodic summary for high-traffic operations
    if (metrics.count % 100 === 0) {
      logger.info(`Handler metrics summary for ${metricsKey}`, {
        count: metrics.count,
        avgTime: Math.round(metrics.avgTime),
        minTime: metrics.minTime,
        maxTime: metrics.maxTime,
        errorRate: ((metrics.errors / metrics.count) * 100).toFixed(2) + '%',
      });
    }
  }

  /**
   * Get performance metrics for all handlers
   */
  static getPerformanceMetrics(): Record<string, PerformanceMetrics> {
    const metricsSnapshot: Record<string, PerformanceMetrics> = {};

    for (const [key, value] of this.metrics.entries()) {
      metricsSnapshot[key] = { ...value };
    }

    return metricsSnapshot;
  }

  /**
   * Get metrics for a specific handler
   */
  static getHandlerMetrics(entityName: string, operation: string): PerformanceMetrics | null {
    const key = `${entityName}:${operation}`;
    return this.metrics.get(key) || null;
  }

  /**
   * Clear all metrics
   */
  static clearMetrics(): void {
    this.metrics.clear();
    logger.info('Handler metrics cleared');
  }

  /**
   * Clear metrics for a specific handler
   */
  static clearHandlerMetrics(entityName: string, operation?: string): void {
    if (operation) {
      const key = `${entityName}:${operation}`;
      this.metrics.delete(key);
      logger.info(`Handler metrics cleared for ${key}`);
    } else {
      const keysToDelete = Array.from(this.metrics.keys())
        .filter(key => key.startsWith(`${entityName}:`));
      
      keysToDelete.forEach(key => this.metrics.delete(key));
      logger.info(`All handler metrics cleared for entity: ${entityName}`);
    }
  }

  /**
   * Get top slowest operations
   */
  static getSlowestOperations(limit: number = 10): Array<{
    operation: string;
    avgTime: number;
    maxTime: number;
    count: number;
  }> {
    return Array.from(this.metrics.entries())
      .map(([operation, metrics]) => ({
        operation,
        avgTime: metrics.avgTime,
        maxTime: metrics.maxTime,
        count: metrics.count,
      }))
      .sort((a, b) => b.avgTime - a.avgTime)
      .slice(0, limit);
  }

  /**
   * Get operations with highest error rates
   */
  static getHighestErrorRates(limit: number = 10): Array<{
    operation: string;
    errorRate: number;
    errors: number;
    count: number;
  }> {
    return Array.from(this.metrics.entries())
      .map(([operation, metrics]) => ({
        operation,
        errorRate: (metrics.errors / metrics.count) * 100,
        errors: metrics.errors,
        count: metrics.count,
      }))
      .filter(item => item.errors > 0)
      .sort((a, b) => b.errorRate - a.errorRate)
      .slice(0, limit);
  }
}

/**
 * Execute operation with metrics tracking
 */
export async function executeWithMetrics<T>(
  context: MetricsContext,
  config: MetricsConfig,
  operation: () => Promise<T>
): Promise<T> {
  try {
    const result = await operation();

    // Record metrics for successful operations
    HandlerMetricsManager.recordMetrics(context, result, config);

    return result;
  } catch (error) {
    // Record metrics for operations that throw (timing only, not errors)
    // Use a synthetic successful result so it doesn't count as an error
    const metricsResult = { success: true } as T;
    HandlerMetricsManager.recordMetrics(context, metricsResult, config);
    
    // Re-throw the original error
    throw error;
  }
}