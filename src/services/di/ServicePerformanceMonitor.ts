/**
 * Service Performance Monitor
 * 
 * Provides performance monitoring, metrics collection, and progress tracking
 * for service initialization and runtime operations. Integrates with the
 * initialization performance monitoring system.
 */

import { sendProgressUpdate } from '../../electron/appSetup';
import { logger } from '../../utils/logger';
import { initPerformanceMonitor } from '../../utils/initializationPerformance';

export interface ServiceMetrics {
  initializationTime: number;
  status: 'initializing' | 'completed' | 'failed';
  dependencies: string[];
  optional: boolean;
  retryCount: number;
  lastError?: string;
}

export interface InitializationSummary {
  totalServices: number;
  successfulServices: number;
  failedServices: number;
  optionalFailures: number;
  totalDuration: number;
  parallelEfficiency: number;
  criticalFailures: string[];
}

export class ServicePerformanceMonitor {
  private serviceMetrics: Map<string, ServiceMetrics> = new Map();
  private initializationStartTime: number = 0;
  private progressCallback?: (percent: number, message: string) => void;

  constructor() {
    // Default progress callback using electron app setup
    this.progressCallback = (_percent: number, _message: string) => {
      sendProgressUpdate('init-progress', _percent, _message);
    };
  }

  /**
   * Set custom progress callback for testing or alternative UIs
   */
  setProgressCallback(callback: (_percent: number, _message: string) => void): void {
    this.progressCallback = callback;
  }

  /**
   * Start monitoring initialization performance
   */
  startInitializationMonitoring(): void {
    this.initializationStartTime = Date.now();
    this.serviceMetrics.clear();
    initPerformanceMonitor.startMonitoring();
    
    logger.debug('Service performance monitoring started');
  }

  /**
   * Record the start of a service initialization
   */
  recordServiceStart(
    serviceId: string,
    dependencies: string[] = [],
    optional: boolean = false
  ): void {
    const metrics: ServiceMetrics = {
      initializationTime: Date.now(),
      status: 'initializing',
      dependencies,
      optional,
      retryCount: 0
    };
    
    this.serviceMetrics.set(serviceId, metrics);
    
    logger.debug(`Service initialization started: ${serviceId}`, {
      dependencies: dependencies.length,
      optional
    });
  }

  /**
   * Record the completion of a service initialization
   */
  recordServiceComplete(
    serviceId: string,
    success: boolean,
    error?: string
  ): void {
    const metrics = this.serviceMetrics.get(serviceId);
    if (!metrics) {
      logger.warn(`No metrics found for service: ${serviceId}`);
      return;
    }

    const duration = Date.now() - metrics.initializationTime;
    metrics.status = success ? 'completed' : 'failed';
    if (error) {
      metrics.lastError = error;
    }

    // Update initialization time to reflect duration
    metrics.initializationTime = duration;

    // Also record in the global performance monitor
    initPerformanceMonitor.recordServiceComplete(serviceId, success, error);

    logger.debug(`Service initialization ${success ? 'completed' : 'failed'}: ${serviceId}`, {
      duration: `${duration}ms`,
      error: error || null
    });
  }

  /**
   * Record a service retry attempt
   */
  recordServiceRetry(serviceId: string, reason: string): void {
    const metrics = this.serviceMetrics.get(serviceId);
    if (metrics) {
      metrics.retryCount++;
      logger.debug(`Service retry attempt ${metrics.retryCount}: ${serviceId}`, { reason });
    }
  }

  /**
   * Update progress with automatic message generation
   */
  updateProgress(percent: number, customMessage?: string): void {
    let message = customMessage;
    
    if (!message) {
      // Generate message based on progress
      if (percent < 20) {
        message = 'Preparing services...';
      } else if (percent < 50) {
        message = 'Initializing core services...';
      } else if (percent < 70) {
        message = 'Starting business services...';
      } else if (percent < 90) {
        message = 'Finalizing setup...';
      } else {
        message = 'Services ready!';
      }
    }
    
    if (this.progressCallback) {
      this.progressCallback(percent, message);
    }
  }

  /**
   * Get metrics for a specific service
   */
  getServiceMetrics(serviceId: string): ServiceMetrics | undefined {
    return this.serviceMetrics.get(serviceId);
  }

  /**
   * Get all service metrics
   */
  getAllMetrics(): Map<string, ServiceMetrics> {
    return new Map(this.serviceMetrics);
  }

  /**
   * Generate initialization summary
   */
  generateInitializationSummary(): InitializationSummary {
    const metrics = Array.from(this.serviceMetrics.values());
    const totalServices = metrics.length;
    const successfulServices = metrics.filter(m => m.status === 'completed').length;
    const failedServices = metrics.filter(m => m.status === 'failed').length;
    const optionalFailures = metrics.filter(m => m.status === 'failed' && m.optional).length;
    const criticalFailures = Array.from(this.serviceMetrics.entries())
      .filter(([, metrics]) => metrics.status === 'failed' && !metrics.optional)
      .map(([serviceId]) => serviceId);
    
    const totalDuration = this.initializationStartTime > 0 
      ? Date.now() - this.initializationStartTime 
      : 0;

    // Get parallel efficiency from global monitor
    const globalSummary = initPerformanceMonitor.endMonitoring();
    const parallelEfficiency = globalSummary.parallelEfficiency;

    return {
      totalServices,
      successfulServices,
      failedServices,
      optionalFailures,
      totalDuration,
      parallelEfficiency,
      criticalFailures
    };
  }

  /**
   * Get services by status
   */
  getServicesByStatus(status: ServiceMetrics['status']): string[] {
    return Array.from(this.serviceMetrics.entries())
      .filter(([, metrics]) => metrics.status === status)
      .map(([serviceId]) => serviceId);
  }

  /**
   * Get slowest services (useful for optimization)
   */
  getSlowestServices(limit: number = 5): Array<{ serviceId: string; duration: number }> {
    return Array.from(this.serviceMetrics.entries())
      .filter(([, metrics]) => metrics.status === 'completed')
      .map(([serviceId, metrics]) => ({
        serviceId,
        duration: metrics.initializationTime
      }))
      .sort((a, b) => b.duration - a.duration)
      .slice(0, limit);
  }

  /**
   * Get services with the most retries
   */
  getServicesWithMostRetries(limit: number = 5): Array<{ serviceId: string; retries: number }> {
    return Array.from(this.serviceMetrics.entries())
      .filter(([, metrics]) => metrics.retryCount > 0)
      .map(([serviceId, metrics]) => ({
        serviceId,
        retries: metrics.retryCount
      }))
      .sort((a, b) => b.retries - a.retries)
      .slice(0, limit);
  }

  /**
   * Log performance summary
   */
  logPerformanceSummary(): void {
    const summary = this.generateInitializationSummary();
    const slowestServices = this.getSlowestServices(3);
    const retriedServices = this.getServicesWithMostRetries(3);

    logger.info('Service Initialization Performance Summary', {
      summary,
      slowestServices,
      retriedServices: retriedServices.length > 0 ? retriedServices : 'None'
    });

    if (summary.criticalFailures.length > 0) {
      logger.error('Critical service failures detected', {
        failedServices: summary.criticalFailures
      });
    }
  }

  /**
   * Reset all metrics (for testing or re-initialization)
   */
  reset(): void {
    this.serviceMetrics.clear();
    this.initializationStartTime = 0;
    logger.debug('Service performance monitor reset');
  }

  /**
   * Export metrics to JSON (for external analysis)
   */
  exportMetrics(): string {
    const data = {
      summary: this.generateInitializationSummary(),
      services: Object.fromEntries(this.serviceMetrics),
      exportTime: new Date().toISOString()
    };
    
    return JSON.stringify(data, null, 2);
  }

  /**
   * Check if initialization is healthy (no critical failures)
   */
  isInitializationHealthy(): boolean {
    const summary = this.generateInitializationSummary();
    return summary.criticalFailures.length === 0;
  }

  /**
   * Get initialization health report
   */
  getHealthReport(): {
    healthy: boolean;
    issues: string[];
    recommendations: string[];
  } {
    const summary = this.generateInitializationSummary();
    const issues: string[] = [];
    const recommendations: string[] = [];

    // Check for critical failures
    if (summary.criticalFailures.length > 0) {
      issues.push(`${summary.criticalFailures.length} critical services failed to initialize`);
      recommendations.push('Review error logs for critical service failures');
    }

    // Check for low success rate
    const successRate = summary.totalServices > 0 
      ? (summary.successfulServices / summary.totalServices) * 100 
      : 0;
    
    if (successRate < 90) {
      issues.push(`Low service success rate: ${successRate.toFixed(1)}%`);
      recommendations.push('Review service dependencies and optional service configurations');
    }

    // Check for low parallel efficiency
    if (summary.parallelEfficiency < 50) {
      issues.push(`Low parallel efficiency: ${summary.parallelEfficiency.toFixed(1)}%`);
      recommendations.push('Review service dependencies to improve parallelization');
    }

    // Check for excessive retries
    const servicesWithRetries = this.getServicesWithMostRetries();
    if (servicesWithRetries.length > 0) {
      issues.push(`${servicesWithRetries.length} services required retries`);
      recommendations.push('Investigate unstable services that require multiple initialization attempts');
    }

    return {
      healthy: issues.length === 0,
      issues,
      recommendations
    };
  }
}