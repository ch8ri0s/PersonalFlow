// SPDX-License-Identifier: EUPL-1.2
/**
 * Logging Service Mixin
 *
 * Extends BaseService with structured logging capabilities.
 * Provides consistent logging patterns across all services.
 */

import { RequestContext } from '../types/RequestContext';
import { createRequestContext } from '../utils/requestContext';
import { structuredLogger, PerformanceMetrics } from '../utils/logging';
import { ServiceResult } from '../types/services';

/**
 * Mixin interface for services with structured logging
 */
export interface ILoggingService {
  /**
   * Log service operation with structured context
   */
  logOperation(
    level: 'info' | 'warn' | 'error' | 'debug',
    message: string,
    context: RequestContext,
    options?: {
      operation?: string;
      entityId?: string;
      entityType?: string;
      performance?: PerformanceMetrics;
      metadata?: Record<string, any>;
    }
  ): void;

  /**
   * Log error with full context
   */
  logError(
    error: Error,
    operation: string,
    context: RequestContext,
    additionalContext?: Record<string, any>
  ): void;

  /**
   * Execute operation with automatic logging and performance tracking
   */
  executeWithLogging<T>(
    operation: string,
    context: RequestContext,
    fn: () => Promise<ServiceResult<T>>,
    options?: {
      logParams?: boolean;
      logResult?: boolean;
      metadata?: Record<string, any>;
    }
  ): Promise<ServiceResult<T>>;

  /**
   * Create default request context for operations without explicit context
   */
  createDefaultContext(operation: string, userId?: string): RequestContext;
}

/**
 * Base implementation of logging service functionality
 */
export class LoggingServiceMixin implements ILoggingService {
  protected serviceName: string;

  constructor(serviceName: string) {
    this.serviceName = serviceName;
  }

  /**
   * Log service operation with structured context
   */
  logOperation(
    level: 'info' | 'warn' | 'error' | 'debug',
    message: string,
    context: RequestContext,
    options?: {
      operation?: string;
      entityId?: string;
      entityType?: string;
      performance?: PerformanceMetrics;
      metadata?: Record<string, any>;
    }
  ): void {
    structuredLogger.service(level, message, context, {
      service: this.serviceName,
      operation: options?.operation || 'unknown',
      entityId: options?.entityId,
      entityType: options?.entityType,
      performance: options?.performance,
      metadata: options?.metadata,
    });
  }

  /**
   * Log error with full context
   */
  logError(
    error: Error,
    operation: string,
    context: RequestContext,
    additionalContext?: Record<string, any>
  ): void {
    structuredLogger.error(`${this.serviceName}.${operation} failed`, context, {
      error,
      service: this.serviceName,
      operation,
      context: additionalContext,
    });
  }

  /**
   * Execute operation with automatic logging and performance tracking
   */
  async executeWithLogging<T>(
    operation: string,
    context: RequestContext,
    fn: () => Promise<ServiceResult<T>>,
    options?: {
      logParams?: boolean;
      logResult?: boolean;
      metadata?: Record<string, any>;
    }
  ): Promise<ServiceResult<T>> {
    const operationId = `${this.serviceName}.${operation}.${context.requestId}`;

    // Log operation start
    this.logOperation(
      'debug',
      `${this.serviceName}.${operation} started`,
      context,
      {
        operation,
        metadata: options?.metadata,
      }
    );

    // Start performance tracking
    structuredLogger.startPerformanceTracking(operationId);

    try {
      // Execute operation
      const result = await fn();

      // Get performance metrics
      const performance = structuredLogger.endPerformanceTracking(operationId);

      // Prepare result metadata
      const resultMetadata: Record<string, any> = {
        ...options?.metadata,
        success: result.success,
      };

      if (options?.logResult && result.success) {
        resultMetadata.hasData = !!result.data;
      }

      // Log successful completion
      this.logOperation(
        result.success ? 'debug' : 'warn',
        `${this.serviceName}.${operation} completed`,
        context,
        {
          operation,
          performance,
          metadata: resultMetadata,
        }
      );

      return result;
    } catch (error) {
      // Get performance metrics even on error
      const performance = structuredLogger.endPerformanceTracking(operationId);

      // Log error
      this.logError(error as Error, operation, context, {
        ...options?.metadata,
        performance,
      });

      // Re-throw to maintain error flow
      throw error;
    }
  }

  /**
   * Create default request context for operations without explicit context
   */
  createDefaultContext(operation: string, userId?: string): RequestContext {
    return createRequestContext(
      `service:${this.serviceName}:${operation}`,
      userId
    );
  }
}

/**
 * Helper function to add logging capabilities to a service class
 */
export function withLogging<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base implements ILoggingService {
    private loggingMixin: LoggingServiceMixin;

    constructor(...args: any[]) {
      super(...args);
      // Assumes first parameter or serviceName property exists
      const serviceName =
        args[0] ||
        (this as any).serviceName ||
        Base.name.replace('Service', '');
      this.loggingMixin = new LoggingServiceMixin(serviceName);
    }

    logOperation(
      level: 'info' | 'warn' | 'error' | 'debug',
      message: string,
      context: RequestContext,
      options?: {
        operation?: string;
        entityId?: string;
        entityType?: string;
        performance?: PerformanceMetrics;
        metadata?: Record<string, any>;
      }
    ): void {
      this.loggingMixin.logOperation(level, message, context, options);
    }

    logError(
      error: Error,
      operation: string,
      context: RequestContext,
      additionalContext?: Record<string, any>
    ): void {
      this.loggingMixin.logError(error, operation, context, additionalContext);
    }

    async executeWithLogging<TResult>(
      operation: string,
      context: RequestContext,
      fn: () => Promise<ServiceResult<TResult>>,
      options?: {
        logParams?: boolean;
        logResult?: boolean;
        metadata?: Record<string, any>;
      }
    ): Promise<ServiceResult<TResult>> {
      return this.loggingMixin.executeWithLogging(
        operation,
        context,
        fn,
        options
      );
    }

    createDefaultContext(operation: string, userId?: string): RequestContext {
      return this.loggingMixin.createDefaultContext(operation, userId);
    }
  };
}

/**
 * Example usage:
 *
 * ```typescript
 * // Option 1: Extend LoggingServiceMixin
 * class MyService extends BaseService {
 *   private logging = new LoggingServiceMixin(this.serviceName);
 *
 *   async createEntity(data: any, context: RequestContext) {
 *     return this.logging.executeWithLogging(
 *       'createEntity',
 *       context,
 *       async () => {
 *         // Implementation
 *       },
 *       { metadata: { entityType: data.type } }
 *     );
 *   }
 * }
 *
 * // Option 2: Use withLogging mixin
 * @withLogging
 * class MyService extends BaseService {
 *   async createEntity(data: any, context: RequestContext) {
 *     return this.executeWithLogging(
 *       'createEntity',
 *       context,
 *       async () => {
 *         // Implementation
 *       }
 *     );
 *   }
 * }
 * ```
 */
