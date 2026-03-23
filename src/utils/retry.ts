// SPDX-License-Identifier: EUPL-1.2
/**
 * Retry Logic for Database Operations
 *
 * Implements exponential backoff retry logic for handling
 * SQLite concurrency issues (SQLITE_BUSY, SQLITE_LOCKED).
 */

import {
  RetryConfig,
  DEFAULT_RETRY_CONFIG,
  RequestContext,
} from '../types/RequestContext';
import { logger } from './logger';
import { retryMetrics } from './retryMetrics';

/**
 * SQLite error codes that indicate database lock/busy
 * Available for reference but not currently used in code
 */
// Commented out to avoid unused variable warning
// const SQLITE_ERROR_CODES = {
//   BUSY: 'SQLITE_BUSY',
//   LOCKED: 'SQLITE_LOCKED',
//   BUSY_SNAPSHOT: 'SQLITE_BUSY_SNAPSHOT',
//   BUSY_RECOVERY: 'SQLITE_BUSY_RECOVERY',
// };

/**
 * Check if error is retryable
 *
 * @param error - The error to check
 * @param retryableErrors - List of retryable error codes
 * @returns true if error should be retried
 */
export function isRetryableError(
  error: any,
  retryableErrors: string[] = DEFAULT_RETRY_CONFIG.retryableErrors
): boolean {
  if (!error) return false;

  const errorCode = error.code || error.name || '';
  const errorMessage = error.message || '';

  // Check error code
  if (retryableErrors.includes(errorCode)) {
    return true;
  }

  // Check error message for SQLite errors
  return retryableErrors.some((code) => errorMessage.includes(code));
}

/**
 * Calculate delay for retry attempt using exponential backoff
 *
 * @param attempt - Current attempt number (0-based)
 * @param config - Retry configuration
 * @returns Delay in milliseconds
 */
export function calculateRetryDelay(
  attempt: number,
  config: RetryConfig = {}
): number {
  const {
    initialDelay = 100,
    backoffMultiplier = 2,
    maxDelay = 5000,
  } = {
    ...DEFAULT_RETRY_CONFIG,
    ...config,
  };

  const delay = initialDelay * Math.pow(backoffMultiplier, attempt);
  return Math.min(delay, maxDelay);
}

/**
 * Sleep for specified milliseconds
 *
 * @param ms - Milliseconds to sleep
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Execute operation with retry logic
 *
 * @param operation - Async operation to execute
 * @param context - Request context for logging
 * @param config - Retry configuration
 * @returns Result of operation
 * @throws Last error if all retries exhausted
 */
export async function withRetry<T>(
  operation: () => Promise<T>,
  context: RequestContext,
  config: RetryConfig = {}
): Promise<T> {
  const finalConfig = { ...DEFAULT_RETRY_CONFIG, ...config };
  const { maxAttempts, retryableErrors } = finalConfig;

  let lastError: any;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const result = await operation();

      // Record success (with retries if attempt > 0)
      if (attempt > 0) {
        retryMetrics.recordSuccess(context.source, context.requestId);
      }

      return result;
    } catch (error: any) {
      lastError = error;

      // Calculate delay before recording (to track actual delay)
      const delay =
        attempt < maxAttempts - 1
          ? calculateRetryDelay(attempt, finalConfig)
          : 0;

      // Record retry attempt
      retryMetrics.recordAttempt({
        operation: context.source,
        requestId: context.requestId,
        attempt: attempt + 1,
        errorCode: error.code || 'unknown',
        errorMessage: error.message,
        delay,
        timestamp: Date.now(),
      });

      // Check if error is retryable
      if (!isRetryableError(error, retryableErrors)) {
        throw error;
      }

      // Don't retry on last attempt
      if (attempt === maxAttempts - 1) {
        // Record final failure
        retryMetrics.recordFailure(context.source, context.requestId);

        logger.warn('Max retry attempts reached', {
          requestId: context.requestId,
          attempt: attempt + 1,
          maxAttempts,
          error: error.message,
        });
        throw error;
      }

      logger.debug('Retrying operation after error', {
        requestId: context.requestId,
        attempt: attempt + 1,
        maxAttempts,
        delay,
        error: error.message,
        errorCode: error.code || 'unknown',
      });

      await sleep(delay);
    }
  }

  // Should never reach here, but TypeScript needs it
  throw lastError;
}

/**
 * Execute synchronous operation with retry logic
 *
 * @param operation - Sync operation to execute
 * @param context - Request context for logging
 * @param config - Retry configuration
 * @returns Result of operation
 * @throws Last error if all retries exhausted
 */
export function withRetrySync<T>(
  operation: () => T,
  context: RequestContext,
  config: RetryConfig = {}
): T {
  const finalConfig = { ...DEFAULT_RETRY_CONFIG, ...config };
  const { maxAttempts, retryableErrors } = finalConfig;

  let lastError: any;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return operation();
    } catch (error: any) {
      lastError = error;

      // Check if error is retryable
      if (!isRetryableError(error, retryableErrors)) {
        throw error;
      }

      // Don't retry on last attempt
      if (attempt === maxAttempts - 1) {
        logger.warn('Max retry attempts reached (sync)', {
          requestId: context.requestId,
          attempt: attempt + 1,
          maxAttempts,
          error: error.message,
        });
        throw error;
      }

      // Calculate delay and wait synchronously
      const delay = calculateRetryDelay(attempt, finalConfig);

      logger.debug('Retrying operation after error (sync)', {
        requestId: context.requestId,
        attempt: attempt + 1,
        maxAttempts,
        delay,
        error: error.message,
        errorCode: error.code || 'unknown',
      });

      // Synchronous sleep using busy wait (not ideal, but necessary for sync operations)
      const start = Date.now();
      while (Date.now() - start < delay) {
        // Busy wait
      }
    }
  }

  // Should never reach here, but TypeScript needs it
  throw lastError;
}

/**
 * Retry configuration for common scenarios
 */
export const RETRY_PRESETS = {
  /**
   * Fast retry for quick operations (3 attempts, 50ms initial delay)
   */
  FAST: {
    maxAttempts: 3,
    initialDelay: 50,
    backoffMultiplier: 2,
    maxDelay: 500,
    retryableErrors: [
      'SQLITE_BUSY',
      'SQLITE_LOCKED',
      'SQLITE_BUSY_SNAPSHOT',
      'SQLITE_BUSY_RECOVERY',
    ],
  } as RetryConfig,

  /**
   * Standard retry for normal operations (3 attempts, 100ms initial delay)
   */
  STANDARD: DEFAULT_RETRY_CONFIG,

  /**
   * Aggressive retry for critical operations (5 attempts, 200ms initial delay)
   */
  AGGRESSIVE: {
    maxAttempts: 5,
    initialDelay: 200,
    backoffMultiplier: 2,
    maxDelay: 10000,
    retryableErrors: [
      'SQLITE_BUSY',
      'SQLITE_LOCKED',
      'SQLITE_BUSY_SNAPSHOT',
      'SQLITE_BUSY_RECOVERY',
    ],
  } as RetryConfig,
};
