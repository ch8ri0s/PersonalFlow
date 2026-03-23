// SPDX-License-Identifier: EUPL-1.2
/**
 * Initialization Performance Monitoring
 *
 * Tracks and monitors service initialization performance to optimize
 * the parallel initialization system.
 */

import { logger } from './logger';

export interface ServiceInitMetrics {
  serviceId: string;
  startTime: number;
  endTime?: number;
  duration?: number;
  success: boolean;
  error?: string;
  dependencies?: string[];
  category: 'core' | 'essential' | 'background';
  parallelGroup?: number;
}

export interface InitializationSummary {
  totalServices: number;
  successfulServices: number;
  failedServices: number;
  totalDuration: number;
  averageDuration: number;
  slowestService: ServiceInitMetrics | null;
  fastestService: ServiceInitMetrics | null;
  categoryBreakdown: {
    core: { count: number; avgDuration: number };
    essential: { count: number; avgDuration: number };
    background: { count: number; avgDuration: number };
  };
  parallelEfficiency: number; // Percentage of time saved vs sequential
}

export class InitializationPerformanceMonitor {
  private metrics: Map<string, ServiceInitMetrics> = new Map();
  private startTime: number = 0;
  private endTime: number = 0;
  private sequentialEstimate: number = 0;

  /**
   * Start monitoring initialization
   */
  startMonitoring(): void {
    this.startTime = Date.now();
    this.metrics.clear();
    logger.info('🚀 Starting initialization performance monitoring');
  }

  /**
   * Record service initialization start
   */
  recordServiceStart(
    serviceId: string,
    category: 'core' | 'essential' | 'background',
    dependencies: string[] = [],
    parallelGroup?: number
  ): void {
    this.metrics.set(serviceId, {
      serviceId,
      startTime: Date.now(),
      success: false,
      dependencies,
      category,
      parallelGroup,
    });
  }

  /**
   * Record service initialization completion
   */
  recordServiceComplete(
    serviceId: string,
    success: boolean,
    error?: string
  ): void {
    const metric = this.metrics.get(serviceId);
    if (!metric) {
      logger.warn(`No start metric found for service ${serviceId}`);
      return;
    }

    metric.endTime = Date.now();
    metric.duration = metric.endTime - metric.startTime;
    metric.success = success;
    metric.error = error;

    logger.debug(
      `📊 Service ${serviceId} initialized in ${metric.duration}ms`,
      {
        success,
        category: metric.category,
        parallelGroup: metric.parallelGroup,
      }
    );
  }

  /**
   * End monitoring and generate summary
   */
  endMonitoring(): InitializationSummary {
    this.endTime = Date.now();
    const totalDuration = this.endTime - this.startTime;

    const successfulServices = Array.from(this.metrics.values()).filter(
      (m) => m.success
    );
    const failedServices = Array.from(this.metrics.values()).filter(
      (m) => !m.success
    );

    // Calculate sequential estimate
    this.sequentialEstimate = Array.from(this.metrics.values())
      .filter((m) => m.duration)
      .reduce((sum, m) => sum + (m.duration || 0), 0);

    const averageDuration =
      successfulServices.length > 0
        ? successfulServices.reduce((sum, m) => sum + (m.duration || 0), 0) /
          successfulServices.length
        : 0;

    const slowestService =
      successfulServices.length > 0
        ? successfulServices.reduce((slowest, current) =>
            (current.duration || 0) > (slowest.duration || 0)
              ? current
              : slowest
          )
        : null;

    const fastestService =
      successfulServices.length > 0
        ? successfulServices.reduce((fastest, current) =>
            (current.duration || 0) < (fastest.duration || 0)
              ? current
              : fastest
          )
        : null;

    // Category breakdown
    const categoryBreakdown = {
      core: this.calculateCategoryMetrics('core'),
      essential: this.calculateCategoryMetrics('essential'),
      background: this.calculateCategoryMetrics('background'),
    };

    // Calculate parallel efficiency
    const parallelEfficiency =
      this.sequentialEstimate > 0
        ? ((this.sequentialEstimate - totalDuration) /
            this.sequentialEstimate) *
          100
        : 0;

    const summary: InitializationSummary = {
      totalServices: this.metrics.size,
      successfulServices: successfulServices.length,
      failedServices: failedServices.length,
      totalDuration,
      averageDuration,
      slowestService,
      fastestService,
      categoryBreakdown,
      parallelEfficiency,
    };

    this.logSummary(summary);
    return summary;
  }

  /**
   * Calculate metrics for a specific category
   */
  private calculateCategoryMetrics(
    category: 'core' | 'essential' | 'background'
  ): { count: number; avgDuration: number } {
    const categoryServices = Array.from(this.metrics.values()).filter(
      (m) => m.category === category && m.success && m.duration
    );

    return {
      count: categoryServices.length,
      avgDuration:
        categoryServices.length > 0
          ? categoryServices.reduce((sum, m) => sum + (m.duration || 0), 0) /
            categoryServices.length
          : 0,
    };
  }

  /**
   * Log performance summary
   */
  private logSummary(summary: InitializationSummary): void {
    logger.info('📊 Initialization Performance Summary', {
      totalServices: summary.totalServices,
      successful: summary.successfulServices,
      failed: summary.failedServices,
      totalDuration: `${summary.totalDuration}ms`,
      averageDuration: `${Math.round(summary.averageDuration)}ms`,
      parallelEfficiency: `${summary.parallelEfficiency.toFixed(1)}%`,
      sequentialEstimate: `${this.sequentialEstimate}ms`,
      timeSaved: `${this.sequentialEstimate - summary.totalDuration}ms`,
      categoryBreakdown: summary.categoryBreakdown,
    });

    if (summary.slowestService) {
      logger.info('🐌 Slowest service', {
        service: summary.slowestService.serviceId,
        duration: `${summary.slowestService.duration}ms`,
        category: summary.slowestService.category,
      });
    }

    if (summary.fastestService) {
      logger.info('⚡ Fastest service', {
        service: summary.fastestService.serviceId,
        duration: `${summary.fastestService.duration}ms`,
        category: summary.fastestService.category,
      });
    }

    if (summary.parallelEfficiency > 50) {
      logger.info('🎉 Excellent parallel efficiency achieved!');
    } else if (summary.parallelEfficiency > 25) {
      logger.info('👍 Good parallel efficiency achieved');
    } else {
      logger.warn(
        '⚠️ Low parallel efficiency - consider optimizing dependencies'
      );
    }
  }

  /**
   * Get current metrics for debugging
   */
  getCurrentMetrics(): ServiceInitMetrics[] {
    return Array.from(this.metrics.values());
  }

  /**
   * Reset monitoring state
   */
  reset(): void {
    this.metrics.clear();
    this.startTime = 0;
    this.endTime = 0;
    this.sequentialEstimate = 0;
  }
}

// Export singleton instance
export const initPerformanceMonitor = new InitializationPerformanceMonitor();
