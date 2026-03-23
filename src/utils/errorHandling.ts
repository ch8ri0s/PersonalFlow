// SPDX-License-Identifier: EUPL-1.2
/**
 * Centralized error handling utilities
 * Reduces code duplication across 976+ try-catch blocks
 */

import { logger } from './logger';

// Import setTimeout for proper global scope usage
const { setTimeout } = global;

export interface ServiceResult<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  code?: number;
}

export interface ErrorContext {
  operation: string;
  service?: string;
  userId?: string;
  additionalData?: Record<string, any>;
}

/**
 * Wraps async operations with standardized error handling
 */
export async function withServiceErrorHandling<T>(
  operation: () => Promise<T>,
  context: ErrorContext,
  fallbackValue?: T
): Promise<ServiceResult<T>> {
  try {
    const result = await operation();
    return { success: true, data: result };
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : 'Unknown error';

    logger.error(`Failed to ${context.operation}`, {
      error: errorMessage,
      service: context.service,
      userId: context.userId,
      additionalData: context.additionalData,
      stack: error instanceof Error ? error.stack : undefined,
    });

    return {
      success: false,
      error: errorMessage,
      code: getErrorCode(error),
      data: fallbackValue,
    };
  }
}

/**
 * Wraps sync operations with standardized error handling
 */
export function withSyncErrorHandling<T>(
  operation: () => T,
  context: ErrorContext,
  fallbackValue?: T
): ServiceResult<T> {
  try {
    const result = operation();
    return { success: true, data: result };
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : 'Unknown error';

    logger.error(`Failed to ${context.operation}`, {
      error: errorMessage,
      service: context.service,
      userId: context.userId,
      additionalData: context.additionalData,
      stack: error instanceof Error ? error.stack : undefined,
    });

    return {
      success: false,
      error: errorMessage,
      code: getErrorCode(error),
      data: fallbackValue,
    };
  }
}

/**
 * Database operation error handler with retry logic
 */
export async function withDatabaseErrorHandling<T>(
  operation: () => Promise<T>,
  context: ErrorContext,
  retries: number = 0
): Promise<ServiceResult<T>> {
  let lastError: any;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const result = await operation();
      if (attempt > 0) {
        logger.info(`Database operation succeeded on retry ${attempt}`, {
          operation: context.operation,
          service: context.service,
        });
      }
      return { success: true, data: result };
    } catch (error) {
      lastError = error;

      if (attempt < retries && isDatabaseRetryableError(error)) {
        const delay = Math.pow(2, attempt) * 1000; // Exponential backoff
        logger.warn(`Database operation failed, retrying in ${delay}ms`, {
          operation: context.operation,
          attempt: attempt + 1,
          maxRetries: retries,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }

      break;
    }
  }

  const errorMessage =
    lastError instanceof Error ? lastError.message : 'Unknown database error';

  logger.error(`Database operation failed after ${retries + 1} attempts`, {
    operation: context.operation,
    service: context.service,
    error: errorMessage,
    stack: lastError instanceof Error ? lastError.stack : undefined,
  });

  return {
    success: false,
    error: errorMessage,
    code: getErrorCode(lastError),
  };
}

/**
 * API call error handler with specific error categorization
 */
export async function withApiErrorHandling<T>(
  operation: () => Promise<T>,
  context: ErrorContext,
  apiName: string
): Promise<ServiceResult<T>> {
  try {
    const result = await operation();
    return { success: true, data: result };
  } catch (error) {
    const errorDetails = categorizeApiError(error, apiName);

    logger.error(`API call failed: ${apiName}`, {
      operation: context.operation,
      service: context.service,
      apiName,
      errorType: errorDetails.type,
      errorMessage: errorDetails.message,
      statusCode: errorDetails.statusCode,
      retryable: errorDetails.retryable,
    });

    return {
      success: false,
      error: errorDetails.message,
      code: errorDetails.statusCode,
    };
  }
}

/**
 * React component error handler
 */
export function withComponentErrorHandling<T>(
  operation: () => T,
  componentName: string,
  fallbackValue?: T
): T | undefined {
  try {
    return operation();
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : 'Unknown error';

    logger.error(`Component error in ${componentName}`, {
      error: errorMessage,
      component: componentName,
      stack: error instanceof Error ? error.stack : undefined,
    });

    // In development, re-throw to trigger error boundaries
    if (process.env.NODE_ENV === 'development') {
      throw error;
    }

    return fallbackValue;
  }
}

/**
 * Validation error handler
 */
export function withValidationErrorHandling<T>(
  operation: () => T,
  context: ErrorContext
): ServiceResult<T> {
  try {
    const result = operation();
    return { success: true, data: result };
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : 'Validation failed';

    logger.warn(`Validation failed: ${context.operation}`, {
      error: errorMessage,
      service: context.service,
      additionalData: context.additionalData,
    });

    return {
      success: false,
      error: errorMessage,
      code: 400, // Bad Request
    };
  }
}

// Helper functions

function getErrorCode(error: any): number {
  if (error?.code && typeof error.code === 'number') {
    return error.code;
  }
  if (error?.status && typeof error.status === 'number') {
    return error.status;
  }
  if (error?.statusCode && typeof error.statusCode === 'number') {
    return error.statusCode;
  }
  return 500; // Internal Server Error
}

function isDatabaseRetryableError(error: any): boolean {
  const retryableErrors = [
    'SQLITE_BUSY',
    'SQLITE_LOCKED',
    'ECONNRESET',
    'ETIMEDOUT',
    'ENOTFOUND',
  ];

  const errorMessage = error instanceof Error ? error.message : String(error);
  return retryableErrors.some((retryableError) =>
    errorMessage.includes(retryableError)
  );
}

interface ApiErrorDetails {
  type: 'network' | 'auth' | 'rate_limit' | 'server' | 'client' | 'unknown';
  message: string;
  statusCode: number;
  retryable: boolean;
}

/**
 * Check if error is a network error
 */
function isNetworkError(errorMessage: string): boolean {
  return (
    errorMessage.includes('ECONNREFUSED') || errorMessage.includes('ENOTFOUND')
  );
}

/**
 * Check if error is an authentication error
 */
function isAuthError(statusCode: number): boolean {
  return statusCode === 401 || statusCode === 403;
}

/**
 * Check if error is a rate limit error
 */
function isRateLimitError(statusCode: number): boolean {
  return statusCode === 429;
}

/**
 * Check if error is a server error
 */
function isServerError(statusCode: number): boolean {
  return statusCode >= 500;
}

/**
 * Check if error is a client error
 */
function isClientError(statusCode: number): boolean {
  return statusCode >= 400 && statusCode < 500;
}

function categorizeApiError(error: any, apiName: string): ApiErrorDetails {
  const errorMessage = error instanceof Error ? error.message : String(error);
  const statusCode = getErrorCode(error);

  if (isNetworkError(errorMessage)) {
    return {
      type: 'network',
      message: `Network error connecting to ${apiName}`,
      statusCode: 503,
      retryable: true,
    };
  }

  if (isAuthError(statusCode)) {
    return {
      type: 'auth',
      message: `Authentication failed for ${apiName}`,
      statusCode,
      retryable: false,
    };
  }

  if (isRateLimitError(statusCode)) {
    return {
      type: 'rate_limit',
      message: `Rate limit exceeded for ${apiName}`,
      statusCode,
      retryable: true,
    };
  }

  if (isServerError(statusCode)) {
    return {
      type: 'server',
      message: `Server error from ${apiName}: ${errorMessage}`,
      statusCode,
      retryable: true,
    };
  }

  if (isClientError(statusCode)) {
    return {
      type: 'client',
      message: `Client error for ${apiName}: ${errorMessage}`,
      statusCode,
      retryable: false,
    };
  }

  // Unknown errors
  return {
    type: 'unknown',
    message: `Unknown error from ${apiName}: ${errorMessage}`,
    statusCode: statusCode || 500,
    retryable: false,
  };
}

/**
 * Utility for creating error context objects
 */
export function createErrorContext(
  operation: string,
  service?: string,
  additionalData?: Record<string, any>
): ErrorContext {
  return {
    operation,
    service,
    additionalData,
  };
}

/**
 * Higher-order function for wrapping class methods with error handling
 */
export function withMethodErrorHandling<T extends (...args: any[]) => any>(
  target: any,
  methodName: string,
  method: T,
  serviceName: string
): T {
  return (async (...args: any[]) => {
    const context = createErrorContext(methodName, serviceName);
    if (method.constructor.name === 'AsyncFunction') {
      return withServiceErrorHandling(
        () => method.apply(target, args),
        context
      );
    } else {
      return withSyncErrorHandling(() => method.apply(target, args), context);
    }
  }) as T;
}
