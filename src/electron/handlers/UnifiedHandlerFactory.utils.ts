/**
 * Utility functions for UnifiedHandlerFactory
 * Extracted to reduce file complexity and improve maintainability
 */

import { logger } from '../../utils/logger';
import { createSuccessResult, createErrorResult, IpcErrorCode } from '../../utils/ipcErrorHandler';
import { ServiceResult } from '../../types/services';
import {
  HandlerMiddleware,
  MiddlewareContext,
} from './middlewares/standardMiddlewares';
// Cache and Metrics types are used in handler options
import type { CacheConfig } from './utils/CacheUtils';
import type { MetricsConfig } from './utils/MetricsUtils';
import { HandlerCacheManager } from './utils/CacheUtils';
import { HandlerMetricsManager } from './utils/MetricsUtils';

/**
 * Validate custom handler arguments
 */
export async function validateCustomHandlerArguments<TParams extends any[]>(
  args: TParams,
  options: {
    validateParams?: (args: TParams) => boolean;
    requiredParams?: string[];
    context: string;
    operation: string;
  }
): Promise<ServiceResult<any> | null> {
  // Custom validation function
  if (options.validateParams && !options.validateParams(args)) {
    return createErrorResult(
      `Invalid parameters for ${options.operation}`,
      IpcErrorCode.VALIDATION_ERROR,
      options.context
    );
  }

  // Required params check
  if (options.requiredParams && options.requiredParams.length > 0) {
    const missingParams = options.requiredParams.filter((_, index) => args[index] === undefined);
    if (missingParams.length > 0) {
      return createErrorResult(
        `Missing required parameters: ${missingParams.join(', ')}`,
        IpcErrorCode.VALIDATION_ERROR,
        options.context
      );
    }
  }

  return null;
}

/**
 * Execute handler with middleware chain
 */
export async function executeHandlerWithMiddleware<TParams extends any[], TResult>(
  handler: (...args: TParams) => Promise<TResult>,
  args: TParams,
  context: MiddlewareContext,
  middleware: HandlerMiddleware[] = []
): Promise<TResult> {
  let currentIndex = 0;

  const next = async (): Promise<any> => {
    if (currentIndex >= middleware.length) {
      return handler(...args);
    }

    const currentMiddleware = middleware[currentIndex++];
    return currentMiddleware(context, next);
  };

  return next();
}

/**
 * Format handler result to ensure consistent ServiceResult format
 */
export function formatHandlerResult(result: any): ServiceResult<any> {
  // If already a ServiceResult, return as-is
  if (result && typeof result === 'object' && 'success' in result) {
    return result;
  }

  // Convert raw result to ServiceResult
  return createSuccessResult(result);
}

/**
 * Handle custom handler errors with proper formatting
 */
export function handleCustomHandlerError(
  error: unknown,
  context: string,
  operation: string,
  enableMetrics?: boolean
): ServiceResult<any> {
  logger.error(`${context} - ${operation} failed:`, { error });

  if (enableMetrics) {
    HandlerMetricsManager.recordMetrics(
      {
        eventName: `${context}.${operation}`,
        entityName: context,
        operation: operation,
        args: [],
        startTime: Date.now()
      },
      { success: false, error: String(error) },
      { enableMetrics: true }
    );
  }

  const errorMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
      ? error
      : 'Unknown error occurred';

  return createErrorResult(errorMessage, IpcErrorCode.INTERNAL_ERROR, context);
}

/**
 * Execute middleware chain for any handler
 */
export async function executeWithMiddleware(
  handler: (...args: any[]) => Promise<any>,
  middleware: HandlerMiddleware[] = [],
  context: MiddlewareContext,
  ...args: any[]
): Promise<any> {
  let currentIndex = 0;

  const next = async (): Promise<any> => {
    if (currentIndex >= middleware.length) {
      return handler(...args);
    }

    const currentMiddleware = middleware[currentIndex++];
    return currentMiddleware(context, next);
  };

  return next();
}

/**
 * Get cache key for handler invocation
 */
export function getCacheKey(eventName: string, args: any[]): string {
  return `${eventName}:${JSON.stringify(args)}`;
}

/**
 * Record metrics for handler execution
 */
export function recordMetrics(context: MiddlewareContext, result: any): void {
  HandlerMetricsManager.recordMetrics(
    {
      eventName: context.eventName,
      entityName: context.entityName,
      operation: context.operation,
      args: context.args,
      startTime: context.startTime
    },
    result,
    { enableMetrics: true }
  );
}