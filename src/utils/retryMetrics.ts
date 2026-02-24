// SPDX-License-Identifier: EUPL-1.2
import { logger } from './logger';

/**
 * Retry metrics for monitoring database lock handling
 * Tracks retry attempts, success rates, and performance
 */

export interface RetryMetrics {
  totalAttempts: number;
  successfulRetries: number;
  failedRetries: number;
  totalOperations: number;
  averageAttempts: number;
  errorsByType: Record<string, number>;
  retryDelays: {
    min: number;
    max: number;
    average: number;
    total: number;
  };
}

export interface RetryAttempt {
  operation: string;
  requestId: string;
  attempt: number;
  errorCode?: string;
  errorMessage?: string;
  delay: number;
  timestamp: number;
}

class RetryMetricsCollector {
  private metrics: RetryMetrics = {
    totalAttempts: 0,
    successfulRetries: 0,
    failedRetries: 0,
    totalOperations: 0,
    averageAttempts: 0,
    errorsByType: {},
    retryDelays: {
      min: 0,
      max: 0,
      average: 0,
      total: 0,
    },
  };

  private recentAttempts: RetryAttempt[] = [];
  private maxRecentAttempts = 100;
  private operationAttempts: Map<string, number> = new Map();

  /**
   * Record a retry attempt
   */
  recordAttempt(attempt: RetryAttempt): void {
    this.metrics.totalAttempts++;

    // Track operation attempts
    const key = `${attempt.requestId}:${attempt.operation}`;
    this.operationAttempts.set(key, attempt.attempt);

    // Track error types
    if (attempt.errorCode) {
      this.metrics.errorsByType[attempt.errorCode] =
        (this.metrics.errorsByType[attempt.errorCode] || 0) + 1;
    }

    // Track delay metrics
    if (attempt.delay > 0) {
      this.metrics.retryDelays.total += attempt.delay;

      if (
        this.metrics.retryDelays.min === 0 ||
        attempt.delay < this.metrics.retryDelays.min
      ) {
        this.metrics.retryDelays.min = attempt.delay;
      }

      if (attempt.delay > this.metrics.retryDelays.max) {
        this.metrics.retryDelays.max = attempt.delay;
      }

      // Calculate running average
      const totalDelayAttempts = this.metrics.totalAttempts;
      this.metrics.retryDelays.average =
        this.metrics.retryDelays.total / totalDelayAttempts;
    }

    // Keep recent attempts for debugging
    this.recentAttempts.push(attempt);
    if (this.recentAttempts.length > this.maxRecentAttempts) {
      this.recentAttempts.shift();
    }
  }

  /**
   * Record successful retry (operation succeeded after retries)
   */
  recordSuccess(operation: string, requestId: string): void {
    const key = `${requestId}:${operation}`;
    const attempts = this.operationAttempts.get(key) || 1;

    this.metrics.totalOperations++;

    if (attempts > 1) {
      this.metrics.successfulRetries++;
    }

    // Clean up operation tracking
    this.operationAttempts.delete(key);

    // Recalculate average
    this.recalculateAverage();
  }

  /**
   * Record failed retry (operation failed after all retries)
   */
  recordFailure(operation: string, requestId: string): void {
    const key = `${requestId}:${operation}`;
    const attempts = this.operationAttempts.get(key) || 1;

    this.metrics.totalOperations++;
    this.metrics.failedRetries++;

    // Clean up operation tracking
    this.operationAttempts.delete(key);

    // Recalculate average
    this.recalculateAverage();

    // Log failed retry for investigation
    logger.warn('Retry failed after all attempts', {
      operation,
      requestId,
      attempts,
      metrics: this.getSnapshot(),
    });
  }

  /**
   * Get current metrics snapshot
   */
  getMetrics(): Readonly<RetryMetrics> {
    return { ...this.metrics };
  }

  /**
   * Get recent retry attempts for debugging
   */
  getRecentAttempts(count?: number): RetryAttempt[] {
    if (count) {
      return this.recentAttempts.slice(-count);
    }
    return [...this.recentAttempts];
  }

  /**
   * Get metrics snapshot for logging
   */
  private getSnapshot() {
    return {
      totalOperations: this.metrics.totalOperations,
      successfulRetries: this.metrics.successfulRetries,
      failedRetries: this.metrics.failedRetries,
      successRate: this.getSuccessRate(),
      averageAttempts: this.metrics.averageAttempts,
      averageDelay: this.metrics.retryDelays.average,
    };
  }

  /**
   * Get retry success rate (0-1)
   */
  getSuccessRate(): number {
    if (this.metrics.totalOperations === 0) return 1.0;

    const totalRetryOperations =
      this.metrics.successfulRetries + this.metrics.failedRetries;
    if (totalRetryOperations === 0) return 1.0;

    return this.metrics.successfulRetries / totalRetryOperations;
  }

  /**
   * Get retry rate (percentage of operations that needed retry)
   */
  getRetryRate(): number {
    if (this.metrics.totalOperations === 0) return 0;

    const retriedOperations =
      this.metrics.successfulRetries + this.metrics.failedRetries;
    return retriedOperations / this.metrics.totalOperations;
  }

  /**
   * Reset metrics
   */
  reset(): void {
    this.metrics = {
      totalAttempts: 0,
      successfulRetries: 0,
      failedRetries: 0,
      totalOperations: 0,
      averageAttempts: 0,
      errorsByType: {},
      retryDelays: {
        min: 0,
        max: 0,
        average: 0,
        total: 0,
      },
    };
    this.recentAttempts = [];
    this.operationAttempts.clear();
  }

  /**
   * Export metrics report for monitoring
   */
  getReport(): string {
    const metrics = this.metrics;
    const successRate = (this.getSuccessRate() * 100).toFixed(2);
    const retryRate = (this.getRetryRate() * 100).toFixed(2);

    const lines = [
      '=== Retry Metrics Report ===',
      `Total Operations: ${metrics.totalOperations}`,
      `Total Retry Attempts: ${metrics.totalAttempts}`,
      `Successful Retries: ${metrics.successfulRetries}`,
      `Failed Retries: ${metrics.failedRetries}`,
      `Success Rate: ${successRate}%`,
      `Retry Rate: ${retryRate}%`,
      `Average Attempts per Operation: ${metrics.averageAttempts.toFixed(2)}`,
      '',
      '--- Delay Statistics ---',
      `Min Delay: ${metrics.retryDelays.min}ms`,
      `Max Delay: ${metrics.retryDelays.max}ms`,
      `Average Delay: ${metrics.retryDelays.average.toFixed(2)}ms`,
      `Total Delay Time: ${metrics.retryDelays.total}ms`,
      '',
      '--- Errors by Type ---',
    ];

    const sortedErrors = Object.entries(metrics.errorsByType).sort(
      ([, a], [, b]) => b - a
    );

    for (const [errorType, count] of sortedErrors) {
      lines.push(`${errorType}: ${count}`);
    }

    return lines.join('\n');
  }

  /**
   * Log current metrics
   */
  logMetrics(): void {
    logger.info('Retry metrics', this.getSnapshot());
  }

  /**
   * Recalculate average attempts per operation
   */
  private recalculateAverage(): void {
    if (this.metrics.totalOperations === 0) {
      this.metrics.averageAttempts = 0;
      return;
    }

    // Average = total attempts / total operations
    this.metrics.averageAttempts =
      this.metrics.totalAttempts / this.metrics.totalOperations;
  }
}

// Global singleton instance
export const retryMetrics = new RetryMetricsCollector();

/**
 * Get current retry metrics
 */
export function getRetryMetrics(): Readonly<RetryMetrics> {
  return retryMetrics.getMetrics();
}

/**
 * Get retry metrics report
 */
export function getRetryMetricsReport(): string {
  return retryMetrics.getReport();
}

/**
 * Reset retry metrics
 */
export function resetRetryMetrics(): void {
  retryMetrics.reset();
}

/**
 * Log current retry metrics
 */
export function logRetryMetrics(): void {
  retryMetrics.logMetrics();
}

/**
 * Get recent retry attempts
 */
export function getRecentRetryAttempts(count?: number): RetryAttempt[] {
  return retryMetrics.getRecentAttempts(count);
}
