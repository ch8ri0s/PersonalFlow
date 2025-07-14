/**
 * Standardized IPC Error Handling Utility
 * 
 * This utility provides consistent error handling patterns for all IPC handlers,
 * ensuring they return ServiceResult objects and handle errors uniformly.
 */

import { ServiceResult } from '../types/services';
import { logError } from './logger';

/**
 * Standard error codes for IPC operations
 */
export enum IpcErrorCode {
  VALIDATION_ERROR = 400,
  NOT_FOUND = 404,
  RATE_LIMIT_EXCEEDED = 429,
  INTERNAL_ERROR = 500,
  SERVICE_UNAVAILABLE = 503,
  UNKNOWN_ERROR = 520
}

/**
 * Options for error handling
 */
interface ErrorHandlingOptions {
  context?: string;
  operation?: string;
  logLevel?: 'error' | 'warn' | 'info';
  includeStack?: boolean;
}

/**
 * Creates a standardized success ServiceResult
 */
export function createSuccessResult<T>(data: T, message?: string): ServiceResult<T> {
  return {
    success: true,
    data,
    message,
    code: 200
  };
}

/**
 * Creates a standardized error ServiceResult
 */
export function createErrorResult<T>(
  error: unknown,
  code: IpcErrorCode = IpcErrorCode.INTERNAL_ERROR,
  context?: string
): ServiceResult<T> {
  const errorMessage = extractErrorMessage(error);
  
  return {
    success: false,
    error: errorMessage,
    code,
    message: context ? `${context}: ${errorMessage}` : errorMessage
  };
}

/**
 * Wraps an async handler function with standardized error handling
 */
export function withErrorHandling<TArgs extends any[], TResult>(
  handler: (...args: TArgs) => Promise<ServiceResult<TResult>>,
  options: ErrorHandlingOptions = {}
): (...args: TArgs) => Promise<ServiceResult<TResult>> {
  return async (...args: TArgs): Promise<ServiceResult<TResult>> => {
    try {
      return await handler(...args);
    } catch (error) {
      return handleIpcError<TResult>(error, options);
    }
  };
}

/**
 * Handles IPC errors consistently across all handlers
 */
export function handleIpcError<T>(
  error: unknown,
  options: ErrorHandlingOptions = {}
): ServiceResult<T> {
  const {
    context = 'IPC Handler',
    operation = 'Unknown operation',
    logLevel = 'error',
    includeStack = true
  } = options;

  const errorMessage = extractErrorMessage(error);
  const errorCode = determineErrorCode(error, errorMessage);
  
  // Log the error with appropriate context
  const logContext = {
    operation,
    context,
    errorCode,
    ...(includeStack && error instanceof Error && { stack: error.stack })
  };

  if (logLevel === 'error') {
    logError(`${context} - ${operation} failed`, error as Error, logContext);
  }

  return createErrorResult<T>(error, errorCode, context);
}

/**
 * Validates required parameters and creates appropriate error if validation fails
 */
export function validateRequiredParams(
  params: Record<string, any>,
  requiredFields: string[]
): ServiceResult<null> | null {
  const missingFields = requiredFields.filter(field => {
    const value = params[field];
    return value === undefined || value === null || value === '';
  });

  if (missingFields.length > 0) {
    return createErrorResult<null>(
      new Error(`Missing required parameters: ${missingFields.join(', ')}`),
      IpcErrorCode.VALIDATION_ERROR,
      'Parameter Validation'
    );
  }

  return null; // No validation errors
}

/**
 * Validates parameter types and creates appropriate error if validation fails
 */
export function validateParamTypes(
  params: Record<string, any>,
  typeChecks: Record<string, string>
): ServiceResult<null> | null {
  const typeErrors: string[] = [];

  for (const [field, expectedType] of Object.entries(typeChecks)) {
    const value = params[field];
    const actualType = typeof value;
    
    if (value !== undefined && value !== null && actualType !== expectedType) {
      typeErrors.push(`${field} expected ${expectedType}, got ${actualType}`);
    }
  }

  if (typeErrors.length > 0) {
    return createErrorResult<null>(
      new Error(`Type validation failed: ${typeErrors.join('; ')}`),
      IpcErrorCode.VALIDATION_ERROR,
      'Type Validation'
    );
  }

  return null; // No type errors
}

/**
 * Wraps a service call with error handling and service availability check
 */
export async function withServiceCall<T>(
  serviceName: string,
  service: any,
  operation: () => Promise<ServiceResult<T> | T>,
  options: ErrorHandlingOptions = {}
): Promise<ServiceResult<T>> {
  if (!service) {
    return createErrorResult<T>(
      new Error(`${serviceName} is not available`),
      IpcErrorCode.SERVICE_UNAVAILABLE,
      'Service Check'
    );
  }

  try {
    const result = await operation();
    
    // If the service returns a ServiceResult, use it directly
    if (result && typeof result === 'object' && 'success' in result) {
      return result as ServiceResult<T>;
    }
    
    // If the service returns raw data, wrap it in a success result
    return createSuccessResult(result as T);
  } catch (error) {
    return handleIpcError<T>(error, {
      ...options,
      context: `${serviceName} Service`,
      operation: options.operation || 'Service Operation'
    });
  }
}

/**
 * Helper to extract error message from various error types
 */
function extractErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  
  if (typeof error === 'string') {
    return error;
  }
  
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as any).message);
  }
  
  return 'Unknown error occurred';
}

/**
 * Determines appropriate error code based on error type and message
 */
function determineErrorCode(error: unknown, errorMessage: string): IpcErrorCode {
  // Check for validation errors
  if (errorMessage.toLowerCase().includes('required') ||
      errorMessage.toLowerCase().includes('invalid') ||
      errorMessage.toLowerCase().includes('validation')) {
    return IpcErrorCode.VALIDATION_ERROR;
  }
  
  // Check for not found errors
  if (errorMessage.toLowerCase().includes('not found') ||
      errorMessage.toLowerCase().includes('does not exist')) {
    return IpcErrorCode.NOT_FOUND;
  }
  
  // Check for service unavailable
  if (errorMessage.toLowerCase().includes('not available') ||
      errorMessage.toLowerCase().includes('service') ||
      errorMessage.toLowerCase().includes('unavailable')) {
    return IpcErrorCode.SERVICE_UNAVAILABLE;
  }
  
  // Default to internal error
  return IpcErrorCode.INTERNAL_ERROR;
}

/**
 * Helper for handlers that need to return arrays with error handling
 */
export function createEmptyArrayResult<T>(): ServiceResult<T[]> {
  return createSuccessResult<T[]>([]);
}

/**
 * Helper for handlers that need to return boolean results
 */
export function createBooleanResult(success: boolean, message?: string): ServiceResult<boolean> {
  return success 
    ? createSuccessResult(true, message || 'Operation completed successfully')
    : createErrorResult<boolean>(new Error(message || 'Operation failed'));
}