// SPDX-License-Identifier: EUPL-1.2
/**
 * Logging Middleware
 *
 * Decorators and middleware for automatic logging of service operations,
 * IPC handlers, and database queries with performance tracking.
 */

import { RequestContext } from '../../types/RequestContext';
import { structuredLogger } from './StructuredLogger';
import { PerformanceMetrics } from './schemas';

/**
 * Options for logging decorator
 */
export interface LogMethodOptions {
  /** Log level (default: 'debug') */
  level?: 'info' | 'warn' | 'error' | 'debug' | 'trace';
  /** Service name */
  service: string;
  /** Operation name (defaults to method name) */
  operation?: string;
  /** Whether to log parameters */
  logParams?: boolean;
  /** Whether to log result */
  logResult?: boolean;
  /** Whether to track performance */
  trackPerformance?: boolean;
  /** Custom metadata extractor */
  extractMetadata?: (args: any[]) => Record<string, any>;
}

/**
 * Decorator for automatic service method logging
 *
 * @example
 * ```typescript
 * class MyService {
 *   @LogMethod({ service: 'MyService', trackPerformance: true })
 *   async createEntity(data: any, context: RequestContext) {
 *     // method implementation
 *   }
 * }
 * ```
 */
export function LogMethod(options: LogMethodOptions) {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) {
    const originalMethod = descriptor.value;
    const operationName = options.operation || propertyKey;

     
    descriptor.value = async function (...args: any[]) {
      // Find RequestContext in arguments
      const context = args.find(
        (arg) => arg && typeof arg === 'object' && 'requestId' in arg
      ) as RequestContext | undefined;

      if (!context) {
        // If no context found, call original method without logging
        return originalMethod.apply(this, args);
      }

      const trackPerformance = options.trackPerformance !== false;
      const operationId = `${options.service}.${operationName}.${context.requestId}`;

      // Start performance tracking
      if (trackPerformance) {
        structuredLogger.startPerformanceTracking(operationId);
      }

      // Extract metadata
      const metadata: Record<string, any> = {};
      if (options.logParams) {
        metadata.params = args.filter((arg) => arg !== context);
      }
      if (options.extractMetadata) {
        Object.assign(metadata, options.extractMetadata(args));
      }

      try {
        // Execute method
        const result = await originalMethod.apply(this, args);

        // Get performance metrics
        const performance = trackPerformance
          ? structuredLogger.endPerformanceTracking(operationId)
          : undefined;

        // Log result metadata
        if (options.logResult && result) {
          if (typeof result === 'object' && result.success !== undefined) {
            metadata.success = result.success;
          }
        }

        // Log successful operation
        structuredLogger.service(
          options.level || 'debug',
          `${options.service}.${operationName} completed`,
          context,
          {
            service: options.service,
            operation: operationName,
            performance,
            metadata,
          }
        );

        return result;
      } catch (error) {
        // Get performance metrics even on error
        const performance = trackPerformance
          ? structuredLogger.endPerformanceTracking(operationId)
          : undefined;

        // Log error
        structuredLogger.error(
          `${options.service}.${operationName} failed`,
          context,
          {
            error: error as Error,
            service: options.service,
            operation: operationName,
            context: {
              ...metadata,
              performance,
            },
          }
        );

        throw error;
      }
    };

    return descriptor;
  };
}

/**
 * Performance tracking wrapper for functions
 */
export async function withPerformanceTracking<T>(
  operation: string,
  context: RequestContext,
  fn: () => Promise<T>
): Promise<{ result: T; performance: PerformanceMetrics }> {
  const operationId = `${operation}.${context.requestId}`;

  structuredLogger.startPerformanceTracking(operationId);

  try {
    const result = await fn();
    const performance = structuredLogger.endPerformanceTracking(operationId);

    return {
      result,
      performance: performance || { duration: 0 },
    };
  } catch (error) {
    structuredLogger.endPerformanceTracking(operationId);
    throw error;
  }
}

/**
 * IPC handler logging wrapper
 */
export function withIPCLogging<TParams, TResult>(
  channel: string,
  handler: (
    params: TParams,
    event: any,
    context: RequestContext
  ) => Promise<TResult>
) {
  return async (
    params: TParams,
    event: any,
    context: RequestContext
  ): Promise<TResult> => {
    const operationId = `ipc.${channel}.${context.requestId}`;

    // Log request
    structuredLogger.ipc('debug', `IPC request: ${channel}`, context, {
      channel,
      direction: 'request',
      params: params as any,
    });

    // Start performance tracking
    structuredLogger.startPerformanceTracking(operationId);

    try {
      // Execute handler
      const result = await handler(params, event, context);

      // Get performance metrics
      const performance = structuredLogger.endPerformanceTracking(operationId);

      // Log response
      structuredLogger.ipc('debug', `IPC response: ${channel}`, context, {
        channel,
        direction: 'response',
        performance,
        result,
      });

      return result;
    } catch (error) {
      // Get performance metrics
      const performance = structuredLogger.endPerformanceTracking(operationId);

      // Log error
      structuredLogger.ipc('error', `IPC error: ${channel}`, context, {
        channel,
        direction: 'error',
        performance,
      });

      throw error;
    }
  };
}

/**
 * Database query logging wrapper
 */
export async function withDatabaseLogging<T>(
  operation: 'query' | 'insert' | 'update' | 'delete' | 'transaction',
  context: RequestContext,
  options: {
    table?: string;
    sql?: string;
    params?: any[];
  },
  fn: () => Promise<T>
): Promise<T> {
  const operationId = `db.${operation}.${context.requestId}`;

  structuredLogger.startPerformanceTracking(operationId);

  try {
    const result = await fn();
    const performance = structuredLogger.endPerformanceTracking(operationId);

    // Extract row count if available
    let rowCount: number | undefined;
    if (Array.isArray(result)) {
      rowCount = result.length;
    } else if (typeof result === 'object' && result !== null) {
      if ('changes' in result) {
        rowCount = (result as any).changes;
      } else if ('rowCount' in result) {
        rowCount = (result as any).rowCount;
      }
    }

    structuredLogger.database(
      'debug',
      `Database ${operation} completed`,
      context,
      {
        operation,
        table: options.table,
        sql: options.sql,
        params: options.params,
        rowCount,
        performance,
      }
    );

    return result;
  } catch (error) {
    const performance = structuredLogger.endPerformanceTracking(operationId);

    structuredLogger.database(
      'error',
      `Database ${operation} failed`,
      context,
      {
        operation,
        table: options.table,
        sql: options.sql,
        params: options.params,
        performance,
      }
    );

    throw error;
  }
}

/**
 * Batch operation logging
 */
export async function withBatchLogging<T>(
  operation: string,
  context: RequestContext,
  batchSize: number,
  fn: () => Promise<T>
): Promise<T> {
  const operationId = `batch.${operation}.${context.requestId}`;

  structuredLogger.service(
    'info',
    `Starting batch operation: ${operation}`,
    context,
    {
      service: 'BatchOperation',
      operation,
      metadata: { batchSize },
    }
  );

  structuredLogger.startPerformanceTracking(operationId);

  try {
    const result = await fn();
    const performance = structuredLogger.endPerformanceTracking(operationId);

    structuredLogger.service(
      'info',
      `Batch operation completed: ${operation}`,
      context,
      {
        service: 'BatchOperation',
        operation,
        performance,
        metadata: {
          batchSize,
          averageTimePerItem: performance
            ? performance.duration / batchSize
            : undefined,
        },
      }
    );

    return result;
  } catch (error) {
    const performance = structuredLogger.endPerformanceTracking(operationId);

    structuredLogger.error(`Batch operation failed: ${operation}`, context, {
      error: error as Error,
      service: 'BatchOperation',
      operation,
      context: {
        batchSize,
        performance,
      },
    });

    throw error;
  }
}

/**
 * Retry operation logging
 */
export async function withRetryLogging<T>(
  operation: string,
  context: RequestContext,
  maxRetries: number,
  fn: () => Promise<T>
): Promise<T> {
  let lastError: Error | undefined;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const result = await fn();

      if (attempt > 1) {
        structuredLogger.service(
          'info',
          `Retry succeeded for ${operation}`,
          context,
          {
            service: 'RetryHandler',
            operation,
            metadata: {
              attempt,
              maxRetries,
            },
          }
        );
      }

      return result;
    } catch (error) {
      lastError = error as Error;

      if (attempt < maxRetries) {
        structuredLogger.service(
          'warn',
          `Retry attempt ${attempt} failed for ${operation}`,
          context,
          {
            service: 'RetryHandler',
            operation,
            metadata: {
              attempt,
              maxRetries,
              error: lastError.message,
            },
          }
        );
      }
    }
  }

  // All retries failed
  structuredLogger.error(`All retries exhausted for ${operation}`, context, {
    error: lastError!,
    service: 'RetryHandler',
    operation,
    context: {
      maxRetries,
    },
  });

  throw lastError;
}

/**
 * Transaction logging wrapper
 */
export async function withTransactionLogging<T>(
  context: RequestContext,
  operations: string[],
  fn: () => Promise<T>
): Promise<T> {
  const operationId = `transaction.${context.requestId}`;

  structuredLogger.database('info', 'Starting transaction', context, {
    operation: 'transaction',
    sql: `BEGIN TRANSACTION`,
  });

  structuredLogger.startPerformanceTracking(operationId);

  try {
    const result = await fn();
    const performance = structuredLogger.endPerformanceTracking(operationId);

    structuredLogger.database('info', 'Transaction committed', context, {
      operation: 'transaction',
      sql: `COMMIT`,
      performance,
      rowCount: operations.length,
    });

    return result;
  } catch (error) {
    const performance = structuredLogger.endPerformanceTracking(operationId);

    structuredLogger.database('error', 'Transaction rolled back', context, {
      operation: 'transaction',
      sql: `ROLLBACK`,
      performance,
    });

    throw error;
  }
}

/**
 * Cache operation logging
 */
export function logCacheOperation(
  operation: 'hit' | 'miss' | 'set' | 'evict',
  context: RequestContext,
  options: {
    key: string;
    service: string;
    metadata?: Record<string, any>;
  }
): void {
  structuredLogger.service(
    'trace',
    `Cache ${operation}: ${options.key}`,
    context,
    {
      service: options.service,
      operation: `cache_${operation}`,
      metadata: {
        cacheKey: options.key,
        cacheOperation: operation,
        ...options.metadata,
      },
    }
  );
}
