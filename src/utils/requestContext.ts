// SPDX-License-Identifier: EUPL-1.2
/**
 * Request Context Utilities
 *
 * Helper functions for creating and managing request contexts
 * throughout the application lifecycle.
 */

import { RequestContext, ErrorContext } from '../types/RequestContext';
import { v4 as uuidv4 } from 'uuid';

/**
 * Generate a unique request ID
 * Format: req_<timestamp>_<uuid>
 */
export function generateRequestId(): string {
  const timestamp = Date.now().toString(36);
  const random = uuidv4().split('-')[0];
  return `req_${timestamp}_${random}`;
}

/**
 * Create a new request context
 *
 * @param source - Source of the request (e.g., 'ipc:entity:create')
 * @param userId - Optional user ID
 * @param parentContext - Optional parent context for nested operations
 * @returns New RequestContext
 */
export function createRequestContext(
  source: string,
  userId?: string,
  parentContext?: RequestContext
): RequestContext {
  const requestId = generateRequestId();

  return {
    requestId,
    userId,
    source,
    timestamp: new Date().toISOString(),
    parentRequestId: parentContext?.requestId,
    correlationId: parentContext?.correlationId || requestId,
    metadata: {},
  };
}

/**
 * Create a child request context for nested operations
 *
 * @param parentContext - Parent request context
 * @param source - Source of the child operation
 * @returns Child RequestContext
 */
export function createChildContext(
  parentContext: RequestContext,
  source: string
): RequestContext {
  return createRequestContext(source, parentContext.userId, parentContext);
}

/**
 * Add metadata to request context
 *
 * @param context - Request context
 * @param key - Metadata key
 * @param value - Metadata value
 * @returns Updated context (immutable)
 */
export function addContextMetadata(
  context: RequestContext,
  key: string,
  value: any
): RequestContext {
  return {
    ...context,
    metadata: {
      ...context.metadata,
      [key]: value,
    },
  };
}

/**
 * Create error context from request context and error
 *
 * @param requestContext - Current request context
 * @param operation - Operation that failed
 * @param service - Service where error occurred
 * @param error - The error
 * @param additionalContext - Additional context
 * @returns ErrorContext
 */
export function createErrorContext(
  requestContext: RequestContext,
  operation: string,
  service: string,
  error: Error,
  additionalContext?: Record<string, any>
): ErrorContext {
  return {
    requestContext,
    operation,
    service,
    error,
    context: additionalContext,
    operationStack: [operation],
  };
}

/**
 * Add operation to error context stack
 *
 * @param errorContext - Error context
 * @param operation - Operation to add
 * @returns Updated error context
 */
export function addOperationToStack(
  errorContext: ErrorContext,
  operation: string
): ErrorContext {
  return {
    ...errorContext,
    operationStack: [operation, ...(errorContext.operationStack || [])],
  };
}

/**
 * Format error context for logging
 *
 * @param errorContext - Error context
 * @returns Formatted error message
 */
export function formatErrorContext(errorContext: ErrorContext): string {
  const { requestContext, operation, service, error, context, operationStack } =
    errorContext;

  const parts = [
    `[${requestContext.requestId}]`,
    `${service}.${operation}`,
    `failed: ${error.message}`,
  ];

  if (operationStack && operationStack.length > 1) {
    parts.push(`(stack: ${operationStack.join(' → ')})`);
  }

  if (context && Object.keys(context).length > 0) {
    parts.push(`context: ${JSON.stringify(context)}`);
  }

  if (requestContext.userId) {
    parts.push(`userId: ${requestContext.userId}`);
  }

  return parts.join(' | ');
}

/**
 * Extract request context from IPC event
 *
 * @param event - Electron IPC event
 * @param source - Source identifier
 * @returns RequestContext
 */
export function extractRequestContextFromIPC(
  event: any,
  source: string
): RequestContext {
  // Check if sender has context already
  const existingContext = event.sender?.requestContext;

  if (existingContext) {
    return createChildContext(existingContext, source);
  }

  // Create new context
  return createRequestContext(source);
}

/**
 * Serialize request context for IPC
 *
 * @param context - Request context
 * @returns Serialized context
 */
export function serializeRequestContext(context: RequestContext): string {
  return JSON.stringify(context);
}

/**
 * Deserialize request context from IPC
 *
 * @param serialized - Serialized context
 * @returns RequestContext
 */
export function deserializeRequestContext(serialized: string): RequestContext {
  return JSON.parse(serialized);
}
