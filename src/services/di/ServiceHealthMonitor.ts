/**
 * Service Health Monitor
 *
 * Monitors the health and performance of services in the DI container.
 * Provides circuit breaker functionality and health reporting.
 */

import { logger } from '../../utils/logger';
import { Services } from '../../types/services';

export interface ServiceHealth {
  id: string;
  status: 'healthy' | 'degraded' | 'unhealthy' | 'unknown';
  lastCheck: Date;
  failureCount: number;
  successCount: number;
  averageResponseTime: number;
  lastError?: string;
  isCircuitOpen: boolean;
  metadata?: Record<string, any>;
}

export interface HealthCheckResult {
  healthy: boolean;
  message?: string;
  metadata?: Record<string, any>;
}

export interface CircuitBreakerConfig {
  failureThreshold: number;
  resetTimeout: number;
  halfOpenRequests: number;
}

export class ServiceHealthMonitor {
  private healthData = new Map<string, ServiceHealth>();
  private circuitBreakers = new Map<string, CircuitBreaker>();
  private healthCheckInterval: NodeJS.Timeout | null = null;

  private readonly DEFAULT_CIRCUIT_CONFIG: CircuitBreakerConfig = {
    failureThreshold: 5,
    resetTimeout: 60000, // 1 minute
    halfOpenRequests: 3
  };

  constructor(private services: Partial<Services>) {}

  /**
   * Start monitoring services
   */
  startMonitoring(intervalMs: number = 30000): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
    }

    this.healthCheckInterval = setInterval(() => {
      this.performHealthChecks().catch(error => {
        logger.error('Error performing health checks', { error });
      });
    }, intervalMs);

    // Perform initial health check
    this.performHealthChecks().catch(error => {
      logger.error('Error performing initial health checks', { error });
    });

    logger.info('Service health monitoring started', { intervalMs });
  }

  /**
   * Stop monitoring services
   */
  stopMonitoring(): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
      this.healthCheckInterval = null;
    }
    logger.info('Service health monitoring stopped');
  }

  /**
   * Get health status for a specific service
   */
  getServiceHealth(serviceId: string): ServiceHealth | undefined {
    return this.healthData.get(serviceId);
  }

  /**
   * Get health status for all services
   */
  getAllServiceHealth(): ServiceHealth[] {
    return Array.from(this.healthData.values());
  }

  /**
   * Get overall system health
   */
  getSystemHealth(): {
    status: 'healthy' | 'degraded' | 'unhealthy';
    healthyServices: number;
    degradedServices: number;
    unhealthyServices: number;
    totalServices: number;
  } {
    const allHealth = this.getAllServiceHealth();
    const healthy = allHealth.filter(h => h.status === 'healthy').length;
    const degraded = allHealth.filter(h => h.status === 'degraded').length;
    const unhealthy = allHealth.filter(h => h.status === 'unhealthy').length;

    let status: 'healthy' | 'degraded' | 'unhealthy';
    if (unhealthy > 0) {
      status = 'unhealthy';
    } else if (degraded > 0) {
      status = 'degraded';
    } else {
      status = 'healthy';
    }

    return {
      status,
      healthyServices: healthy,
      degradedServices: degraded,
      unhealthyServices: unhealthy,
      totalServices: allHealth.length
    };
  }

  /**
   * Record a successful service operation
   */
  recordSuccess(serviceId: string, responseTimeMs: number): void {
    const health = this.getOrCreateHealth(serviceId);
    health.successCount++;

    // Update average response time
    const totalResponses = health.successCount + health.failureCount;
    health.averageResponseTime =
      (health.averageResponseTime * (totalResponses - 1) + responseTimeMs) / totalResponses;

    // Update status based on response time
    if (responseTimeMs > 5000) {
      health.status = 'degraded';
    } else {
      health.status = 'healthy';
    }

    health.lastCheck = new Date();
    this.healthData.set(serviceId, health);

    // Notify circuit breaker
    const breaker = this.circuitBreakers.get(serviceId);
    if (breaker) {
      breaker.recordSuccess();
    }
  }

  /**
   * Record a failed service operation
   */
  recordFailure(serviceId: string, error: string): void {
    const health = this.getOrCreateHealth(serviceId);
    health.failureCount++;
    health.lastError = error;
    health.status = 'unhealthy';
    health.lastCheck = new Date();
    this.healthData.set(serviceId, health);

    // Notify circuit breaker
    const breaker = this.circuitBreakers.get(serviceId);
    if (breaker) {
      breaker.recordFailure();
      health.isCircuitOpen = breaker.isOpen();
    }

    logger.warn(`Service ${serviceId} recorded failure`, {
      error,
      failureCount: health.failureCount,
      circuitOpen: health.isCircuitOpen
    });
  }

  /**
   * Check if a service is healthy enough to use
   */
  canUseService(serviceId: string): boolean {
    const breaker = this.circuitBreakers.get(serviceId);
    if (breaker && breaker.isOpen()) {
      return false;
    }

    const health = this.healthData.get(serviceId);
    if (!health) {
      return true; // Unknown service, allow usage
    }

    return health.status !== 'unhealthy';
  }

  /**
   * Enable circuit breaker for a service
   */
  enableCircuitBreaker(
    serviceId: string,
    config: Partial<CircuitBreakerConfig> = {}
  ): void {
    const finalConfig = { ...this.DEFAULT_CIRCUIT_CONFIG, ...config };
    const breaker = new CircuitBreaker(serviceId, finalConfig);
    this.circuitBreakers.set(serviceId, breaker);

    logger.info(`Circuit breaker enabled for service ${serviceId}`, finalConfig);
  }

  /**
   * Perform health checks on all services
   */
  private async performHealthChecks(): Promise<void> {
    const serviceKeys = Object.keys(this.services) as Array<keyof Services>;

    for (const key of serviceKeys) {
      const service = this.services[key];
      if (!service) continue;

      try {
        const startTime = Date.now();
        const result = await this.checkServiceHealth(key, service);
        const responseTime = Date.now() - startTime;

        if (result.healthy) {
          this.recordSuccess(key, responseTime);
        } else {
          this.recordFailure(key, result.message || 'Health check failed');
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        this.recordFailure(key, errorMessage);
      }
    }
  }

  /**
   * Check health of a specific service
   */
  private async checkServiceHealth(
    serviceId: string,
    service: any
  ): Promise<HealthCheckResult> {
    // Check if service has a health check method
    if (typeof service.healthCheck === 'function') {
      try {
        const result = await service.healthCheck();
        return {
          healthy: result.healthy || result.success || false,
          message: result.message,
          metadata: result.metadata
        };
      } catch (error) {
        return {
          healthy: false,
          message: error instanceof Error ? error.message : 'Health check failed'
        };
      }
    }

    // Check if service is initialized
    if (typeof service.isInitialized === 'function') {
      const initialized = service.isInitialized();
      return {
        healthy: initialized,
        message: initialized ? 'Service initialized' : 'Service not initialized'
      };
    }

    // Default to healthy if no health check available
    return {
      healthy: true,
      message: 'No health check available'
    };
  }

  /**
   * Get or create health data for a service
   */
  private getOrCreateHealth(serviceId: string): ServiceHealth {
    let health = this.healthData.get(serviceId);
    if (!health) {
      health = {
        id: serviceId,
        status: 'unknown',
        lastCheck: new Date(),
        failureCount: 0,
        successCount: 0,
        averageResponseTime: 0,
        isCircuitOpen: false
      };
      this.healthData.set(serviceId, health);
    }
    return health;
  }
}

/**
 * Circuit Breaker implementation
 */
class CircuitBreaker {
  private state: 'closed' | 'open' | 'half-open' = 'closed';
  private failureCount = 0;
  private successCount = 0;
  private lastFailureTime: Date | null = null;
  private halfOpenTests = 0;

  constructor(
    private serviceId: string,
    private config: CircuitBreakerConfig
  ) {}

  isOpen(): boolean {
    if (this.state === 'open') {
      // Check if we should transition to half-open
      if (this.lastFailureTime) {
        const timeSinceFailure = Date.now() - this.lastFailureTime.getTime();
        if (timeSinceFailure > this.config.resetTimeout) {
          this.state = 'half-open';
          this.halfOpenTests = 0;
          logger.info(`Circuit breaker for ${this.serviceId} entering half-open state`);
        }
      }
    }
    return this.state === 'open';
  }

  recordSuccess(): void {
    this.successCount++;

    if (this.state === 'half-open') {
      this.halfOpenTests++;
      if (this.halfOpenTests >= this.config.halfOpenRequests) {
        this.state = 'closed';
        this.failureCount = 0;
        logger.info(`Circuit breaker for ${this.serviceId} closed`);
      }
    } else if (this.state === 'closed') {
      this.failureCount = Math.max(0, this.failureCount - 1);
    }
  }

  recordFailure(): void {
    this.failureCount++;
    this.lastFailureTime = new Date();

    if (this.state === 'half-open') {
      this.state = 'open';
      logger.warn(`Circuit breaker for ${this.serviceId} reopened`);
    } else if (this.state === 'closed' && this.failureCount >= this.config.failureThreshold) {
      this.state = 'open';
      logger.warn(`Circuit breaker for ${this.serviceId} opened after ${this.failureCount} failures`);
    }
  }

  getState(): 'closed' | 'open' | 'half-open' {
    return this.state;
  }

  reset(): void {
    this.state = 'closed';
    this.failureCount = 0;
    this.successCount = 0;
    this.lastFailureTime = null;
    this.halfOpenTests = 0;
  }
}