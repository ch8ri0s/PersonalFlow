/**
 * Global metrics utilities for the application
 * Provides performance tracking and metrics collection
 */

import { logger } from './logger';

/**
 * Metric entry
 */
interface MetricEntry {
  timestamp: number;
  duration?: number;
  success?: boolean;
  error?: string;
  metadata?: Record<string, any>;
}

/**
 * Metrics configuration
 */
export interface MetricsConfig {
  enableMetrics?: boolean;
  sampleRate?: number; // 0-1, percentage of operations to track
}

/**
 * Global metrics utility class
 */
export class MetricsUtils {
  private static metrics = new Map<string, MetricEntry[]>();
  private static maxEntriesPerMetric = 1000; // Prevent memory leaks
  private static globalEnabled = true;

  /**
   * Initialize metrics (for test environments)
   */
  static initialize(): void {
    this.metrics = new Map<string, MetricEntry[]>();
    this.globalEnabled = true;
  }

  /**
   * Enable or disable metrics globally
   */
  static setEnabled(enabled: boolean): void {
    this.globalEnabled = enabled;
  }

  /**
   * Record a metric entry
   */
  static recordMetric(name: string, data: Partial<MetricEntry>): void {
    if (!this.globalEnabled) {
      return;
    }

    const entry: MetricEntry = {
      timestamp: Date.now(),
      ...data,
    };

    if (!this.metrics.has(name)) {
      this.metrics.set(name, []);
    }

    const entries = this.metrics.get(name)!;
    entries.push(entry);

    // Limit entries to prevent memory issues
    if (entries.length > this.maxEntriesPerMetric) {
      entries.shift();
    }

    logger.debug(`Metric recorded: ${name}`, {
      success: entry.success,
      duration: entry.duration,
      error: entry.error,
    });
  }

  /**
   * Get metrics for a specific operation
   */
  static getMetrics(name: string): MetricEntry[] {
    return this.metrics.get(name) || [];
  }

  /**
   * Get all metrics
   */
  static getAllMetrics(): Record<string, any> {
    const allMetrics: Record<string, any> = {};

    for (const [name, entries] of this.metrics.entries()) {
      const successCount = entries.filter((e) => e.success === true).length;
      const failureCount = entries.filter((e) => e.success === false).length;
      const durations = entries
        .filter((e) => e.duration !== undefined)
        .map((e) => e.duration!);

      // eslint-disable-next-line security/detect-object-injection -- Safe: 'name' comes from controlled Map keys
      allMetrics[name] = {
        totalCalls: entries.length,
        successCount,
        failureCount,
        successRate: entries.length > 0 ? successCount / entries.length : 0,
        avgDuration:
          durations.length > 0
            ? durations.reduce((a, b) => a + b, 0) / durations.length
            : 0,
        minDuration: durations.length > 0 ? Math.min(...durations) : 0,
        maxDuration: durations.length > 0 ? Math.max(...durations) : 0,
        lastCall:
          entries.length > 0 ? entries[entries.length - 1].timestamp : null,
      };
    }

    return allMetrics;
  }

  /**
   * Get summary statistics for a metric
   */
  static getSummary(name: string): Record<string, any> {
    const entries = this.getMetrics(name);

    if (entries.length === 0) {
      return {
        name,
        totalCalls: 0,
        successRate: 0,
        avgDuration: 0,
      };
    }

    const successCount = entries.filter((e) => e.success === true).length;
    const durations = entries
      .filter((e) => e.duration !== undefined)
      .map((e) => e.duration!);

    return {
      name,
      totalCalls: entries.length,
      successCount,
      failureCount: entries.length - successCount,
      successRate: successCount / entries.length,
      avgDuration:
        durations.length > 0
          ? durations.reduce((a, b) => a + b, 0) / durations.length
          : 0,
      minDuration: durations.length > 0 ? Math.min(...durations) : 0,
      maxDuration: durations.length > 0 ? Math.max(...durations) : 0,
      p50Duration: this.percentile(durations, 0.5),
      p95Duration: this.percentile(durations, 0.95),
      p99Duration: this.percentile(durations, 0.99),
      errors: entries
        .filter((e) => e.error)
        .map((e) => e.error)
        .slice(-10), // Last 10 errors
    };
  }

  /**
   * Clear metrics for a specific operation or all
   */
  static clear(name?: string): void {
    if (name) {
      this.metrics.delete(name);
      logger.debug(`Metrics cleared for: ${name}`);
    } else {
      this.metrics.clear();
      logger.debug('All metrics cleared');
    }
  }

  /**
   * Export metrics as JSON
   */
  static export(): string {
    const metrics = this.getAllMetrics();
    return JSON.stringify(metrics, null, 2);
  }

  /**
   * Calculate percentile from array of numbers
   */
  private static percentile(values: number[], p: number): number {
    if (values.length === 0) return 0;

    const sorted = [...values].sort((a, b) => a - b);
    const index = Math.ceil(sorted.length * p) - 1;
    return sorted[Math.max(0, Math.min(index, sorted.length - 1))];
  }

  /**
   * Start a timer for measuring operation duration
   */
  static startTimer(): { stop: () => number } {
    const start = Date.now();
    return {
      stop: () => Date.now() - start,
    };
  }

  /**
   * Measure async function execution
   */
  static async measure<T>(name: string, fn: () => Promise<T>): Promise<T> {
    const timer = this.startTimer();
    let success = true;
    let error: string | undefined;

    try {
      return await fn();
    } catch (e) {
      success = false;
      error = e instanceof Error ? e.message : String(e);
      throw e;
    } finally {
      const duration = timer.stop();
      this.recordMetric(name, { duration, success, error });
    }
  }
}
