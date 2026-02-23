// SPDX-License-Identifier: EUPL-1.2
import { ServiceResult } from '../types/services';
import { logger } from './logger';

/**
 * Interface for monitoring services
 */
export interface IMonitoringService {
  startOperation(
    _type: string,
    _metadata?: Record<string, any>
  ): Promise<string | null>;
  completeOperation(
    _operationId: string | null,
    _success: boolean,
    _result?: any,
    _error?: string,
    _metadata?: Record<string, any>
  ): Promise<void>;
}

/**
 * Monitoring decorator factory for service methods
 * Provides consistent monitoring across all services
 */
export class MonitoringDecorator {
  /**
   * Create a monitored wrapper for a service method
   */
  static monitor<T extends (...args: any[]) => Promise<ServiceResult<any>>>(
    originalMethod: T,
    operationType: string,
    monitoringService?: IMonitoringService
  ): T {
    return async function (this: any, ..._args: any[]) {
      if (!monitoringService) {
        // If no monitoring service, just execute the original method
        return originalMethod.apply(this, _args);
      }

      const operationId = await monitoringService.startOperation(
        operationType,
        {
          method: originalMethod.name,
          argsCount: _args.length,
        }
      );

      try {
        const result = await originalMethod.apply(this, _args);

        await monitoringService.completeOperation(
          operationId,
          result.success,
          result.success ? result.data : undefined,
          result.success ? undefined : result.error,
          {
            duration: Date.now(),
            success: result.success,
          }
        );

        return result;
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : 'Unknown error';

        await monitoringService.completeOperation(
          operationId,
          false,
          undefined,
          errorMessage,
          {
            duration: Date.now(),
            success: false,
            exception: true,
          }
        );

        throw error;
      }
    } as T;
  }

  /**
   * Simple monitoring wrapper that only logs performance
   */
  static logPerformance<T extends (...args: any[]) => Promise<any>>(
    originalMethod: T,
    methodName?: string
  ): T {
    return async function (this: any, ..._args: any[]) {
      const startTime = Date.now();
      const name = methodName || originalMethod.name || 'anonymous';

      try {
        logger.debug(`${name}: Starting operation`);
        const result = await originalMethod.apply(this, _args);
        const duration = Date.now() - startTime;

        logger.debug(`${name}: Operation completed`, {
          duration,
          success: result?.success !== false,
        });

        return result;
      } catch (error) {
        const duration = Date.now() - startTime;
        logger.error(`${name}: Operation failed`, {
          duration,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
        throw error;
      }
    } as T;
  }

  /**
   * Decorator that adds caching capabilities
   */
  static withCache<T extends (...args: any[]) => Promise<ServiceResult<any>>>(
    originalMethod: T,
    cacheKey: (...args: any[]) => string,
    cache: Map<string, { result: any; timestamp: number }>,
    ttlMinutes = 5
  ): T {
    return async function (this: any, ..._args: any[]) {
      const key = cacheKey(..._args);
      const cached = cache.get(key);

      if (cached && Date.now() - cached.timestamp < ttlMinutes * 60 * 1000) {
        logger.debug('Cache hit', { key: key.substring(0, 20) + '...' });
        return cached.result;
      }

      const result = await originalMethod.apply(this, _args);

      if (result.success) {
        cache.set(key, { result, timestamp: Date.now() });
        logger.debug('Result cached', { key: key.substring(0, 20) + '...' });
      }

      return result;
    } as T;
  }

  /**
   * Decorator that adds retry logic
   */
  static withRetry<T extends (...args: any[]) => Promise<ServiceResult<any>>>(
    originalMethod: T,
    maxRetries = 2,
    delayMs = 1000
  ): T {
    return async function (this: any, ..._args: any[]) {
      let lastError: any;

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          const result = await originalMethod.apply(this, _args);

          if (result.success || attempt === maxRetries) {
            return result;
          }

          lastError = new Error(result.error);
        } catch (error) {
          lastError = error;

          if (attempt === maxRetries) {
            throw error;
          }
        }

        if (attempt < maxRetries) {
          await new Promise((resolve) =>
            globalThis.setTimeout(resolve, delayMs * (attempt + 1))
          );
          logger.debug(
            `Retrying operation (attempt ${attempt + 2}/${maxRetries + 1})`
          );
        }
      }

      throw lastError;
    } as T;
  }

  /**
   * Comprehensive decorator that combines multiple features
   */
  static comprehensive<
    T extends (...args: any[]) => Promise<ServiceResult<any>>,
  >(
    originalMethod: T,
    options: {
      operationType: string;
      monitoringService?: IMonitoringService;
      enableCache?: boolean;
      cacheKey?: (...args: any[]) => string;
      cacheTtlMinutes?: number;
      enableRetry?: boolean;
      maxRetries?: number;
      retryDelayMs?: number;
    }
  ): T {
    let decoratedMethod = originalMethod;

    // Apply monitoring if available
    if (options.monitoringService) {
      decoratedMethod = MonitoringDecorator.monitor(
        decoratedMethod,
        options.operationType,
        options.monitoringService
      );
    }

    // Apply performance logging
    decoratedMethod = MonitoringDecorator.logPerformance(
      decoratedMethod,
      options.operationType
    );

    // Apply caching if enabled
    if (options.enableCache && options.cacheKey) {
      const cache = new Map<string, { result: any; timestamp: number }>();
      decoratedMethod = MonitoringDecorator.withCache(
        decoratedMethod,
        options.cacheKey,
        cache,
        options.cacheTtlMinutes || 5
      );
    }

    // Apply retry logic if enabled
    if (options.enableRetry) {
      decoratedMethod = MonitoringDecorator.withRetry(
        decoratedMethod,
        options.maxRetries || 2,
        options.retryDelayMs || 1000
      );
    }

    return decoratedMethod;
  }
}

/**
 * Method decorator for TypeScript classes
 */
export function Monitored(
  operationType: string,
  monitoringService?: IMonitoringService
) {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) {
    const originalMethod = descriptor.value;

    descriptor.value = MonitoringDecorator.monitor(
      originalMethod,
      operationType,
      monitoringService
    );

    return descriptor;
  };
}

/**
 * Performance logging decorator for TypeScript classes
 */
export function LogPerformance(methodName?: string) {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) {
    const originalMethod = descriptor.value;

    descriptor.value = MonitoringDecorator.logPerformance(
      originalMethod,
      methodName || `${target.constructor.name}.${propertyKey}`
    );

    return descriptor;
  };
}
