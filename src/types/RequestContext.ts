// SPDX-License-Identifier: EUPL-1.2
/**
 * Request Context for distributed tracing and error tracking
 *
 * This context is passed through the entire request lifecycle:
 * IPC Handler → Service → Repository → Database
 *
 * Benefits:
 * - Distributed tracing with request IDs
 * - Error context for debugging
 * - Performance monitoring
 * - User attribution
 */

export interface RequestContext {
  /**
   * Unique identifier for this request
   * Format: req_<timestamp>_<random>
   */
  requestId: string;

  /**
   * User who initiated the request
   */
  userId?: string;

  /**
   * Source of the request (e.g., 'ipc:entity:create', 'api:contacts:update')
   */
  source: string;

  /**
   * Timestamp when request started (ISO 8601)
   */
  timestamp: string;

  /**
   * Parent request ID for nested operations
   */
  parentRequestId?: string;

  /**
   * Additional metadata for debugging
   */
  metadata?: Record<string, any>;

  /**
   * Correlation ID for tracking related requests
   */
  correlationId?: string;
}

/**
 * Error context for enhanced debugging
 */
export interface ErrorContext {
  /**
   * Request context at time of error
   */
  requestContext: RequestContext;

  /**
   * Operation that failed
   */
  operation: string;

  /**
   * Service where error occurred
   */
  service: string;

  /**
   * Original error
   */
  error: Error;

  /**
   * Additional context
   */
  context?: Record<string, any>;

  /**
   * Stack of operations leading to error
   */
  operationStack?: string[];
}

/**
 * Retry configuration for database operations
 */
export interface RetryConfig {
  /**
   * Maximum number of retry attempts
   * @default 3
   */
  maxAttempts?: number;

  /**
   * Initial delay in milliseconds
   * @default 100
   */
  initialDelay?: number;

  /**
   * Backoff multiplier
   * @default 2
   */
  backoffMultiplier?: number;

  /**
   * Maximum delay in milliseconds
   * @default 5000
   */
  maxDelay?: number;

  /**
   * SQLite error codes that should trigger retry
   * @default ['SQLITE_BUSY', 'SQLITE_LOCKED']
   */
  retryableErrors?: string[];
}

/**
 * Default retry configuration
 */
export const DEFAULT_RETRY_CONFIG: Required<RetryConfig> = {
  maxAttempts: 3,
  initialDelay: 100,
  backoffMultiplier: 2,
  maxDelay: 5000,
  retryableErrors: ['SQLITE_BUSY', 'SQLITE_LOCKED'],
};
