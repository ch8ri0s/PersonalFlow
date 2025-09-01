/**
 * Unified Knowledge Graph Error Handling System
 * 
 * Provides standardized error handling, logging, and monitoring
 * for all KG operations with consistent error codes and messages.
 */

import { logger } from '../../../utils/logger';
import { QueryResult } from '../unifiedKGHandler';

/**
 * Standardized error codes for unified KG operations
 */
/* eslint-disable no-unused-vars */
export enum KGErrorCode {
  // Validation Errors (400-499)
  VALIDATION_ERROR = 'KG_VALIDATION_ERROR',
  INVALID_ENTITY_TYPE = 'KG_INVALID_ENTITY_TYPE',
  INVALID_OPERATION = 'KG_INVALID_OPERATION', 
  MISSING_REQUIRED_PARAM = 'KG_MISSING_REQUIRED_PARAM',
  INVALID_PARAM_TYPE = 'KG_INVALID_PARAM_TYPE',
  PARAM_OUT_OF_RANGE = 'KG_PARAM_OUT_OF_RANGE',
  
  // Rate Limiting (429)
  RATE_LIMIT_EXCEEDED = 'KG_RATE_LIMIT_EXCEEDED',
  SUBSCRIPTION_LIMIT_EXCEEDED = 'KG_SUBSCRIPTION_LIMIT_EXCEEDED',
  
  // Service Errors (500-599)
  SERVICE_UNAVAILABLE = 'KG_SERVICE_UNAVAILABLE',
  DATABASE_ERROR = 'KG_DATABASE_ERROR',
  INTERNAL_ERROR = 'KG_INTERNAL_ERROR',
  TIMEOUT_ERROR = 'KG_TIMEOUT_ERROR',
  
  // Business Logic Errors (600-699) 
  ENTITY_NOT_FOUND = 'KG_ENTITY_NOT_FOUND',
  DUPLICATE_ENTITY = 'KG_DUPLICATE_ENTITY',
  OPERATION_NOT_SUPPORTED = 'KG_OPERATION_NOT_SUPPORTED',
  DEPENDENCY_MISSING = 'KG_DEPENDENCY_MISSING',
  
  // Security Errors (700-799)
  UNAUTHORIZED = 'KG_UNAUTHORIZED',
  FORBIDDEN = 'KG_FORBIDDEN',
  SECURITY_VIOLATION = 'KG_SECURITY_VIOLATION',
  INPUT_SANITIZATION_ERROR = 'KG_INPUT_SANITIZATION_ERROR'
}
/* eslint-enable no-unused-vars */

/**
 * Error context for KG operations
 */
export interface KGErrorContext {
  entityType?: string;
  operation?: string;
  queryId?: string;
  userId?: string;
  sessionId?: string;
  subscriberId?: string;
  additionalData?: Record<string, any>;
}

/**
 * Enhanced error information
 */
export interface KGError {
  code: KGErrorCode;
  message: string;
  userMessage?: string; // User-friendly message
  context?: KGErrorContext;
  timestamp: string;
  stack?: string;
  suggestions?: string[];
}

/**
 * Standard error response structure
 */
export interface KGErrorResponse<T = any> extends Omit<QueryResult<T>, 'data'> {
  success: false;
  data: null;
  error: string;
  errorCode?: KGErrorCode;
  errorDetails?: KGError;
}

/**
 * Unified KG Error Handler
 */
export class UnifiedKGErrorHandler {
  /**
   * Create standardized error response
   */
  static createError<T = any>(
    error: Error | string | KGError,
    code: KGErrorCode = KGErrorCode.INTERNAL_ERROR,
    context?: KGErrorContext
  ): KGErrorResponse<T> {
    const timestamp = new Date().toISOString();
    
    let kgError: KGError;
    
    if (typeof error === 'string') {
      kgError = {
        code,
        message: error,
        userMessage: this.getUserFriendlyMessage(code, error),
        context,
        timestamp
      };
    } else if (error instanceof Error) {
      kgError = {
        code,
        message: error.message,
        userMessage: this.getUserFriendlyMessage(code, error.message),
        context,
        timestamp,
        stack: error.stack
      };
    } else {
      // KGError object
      kgError = {
        ...error,
        timestamp,
        context: { ...error.context, ...context }
      };
    }

    // Add suggestions based on error code
    kgError.suggestions = this.getErrorSuggestions(kgError.code, kgError.message);

    // Log the error with appropriate level
    this.logError(kgError);

    return {
      success: false,
      data: null,
      error: kgError.userMessage || kgError.message,
      errorCode: kgError.code,
      errorDetails: kgError
    };
  }

  /**
   * Handle validation errors with detailed field information
   */
  static createValidationError<T = any>(
    fieldErrors: Array<{ field: string; message: string; received?: any }>,
    context?: KGErrorContext
  ): KGErrorResponse<T> {
    const errorMessage = fieldErrors.map(e => `${e.field}: ${e.message}`).join(', ');
    
    return this.createError(
      `Validation failed: ${errorMessage}`,
      KGErrorCode.VALIDATION_ERROR,
      { ...context, additionalData: { fieldErrors } }
    );
  }

  /**
   * Handle rate limit errors with remaining quota information
   */
  static createRateLimitError<T = any>(
    remaining: number,
    resetTime: number,
    context?: KGErrorContext
  ): KGErrorResponse<T> {
    const resetDate = new Date(resetTime);
    const message = `Rate limit exceeded. ${remaining} requests remaining. Resets at ${resetDate.toISOString()}`;
    
    return this.createError(
      message,
      KGErrorCode.RATE_LIMIT_EXCEEDED,
      { ...context, additionalData: { remaining, resetTime } }
    );
  }

  /**
   * Handle service unavailable errors
   */
  static createServiceUnavailableError<T = any>(
    serviceName: string,
    context?: KGErrorContext
  ): KGErrorResponse<T> {
    return this.createError(
      `${serviceName} service is not available`,
      KGErrorCode.SERVICE_UNAVAILABLE,
      { ...context, additionalData: { serviceName } }
    );
  }

  /**
   * Handle entity not found errors
   */
  static createNotFoundError<T = any>(
    entityType: string,
    entityId: string,
    context?: KGErrorContext
  ): KGErrorResponse<T> {
    return this.createError(
      `${entityType} with ID '${entityId}' not found`,
      KGErrorCode.ENTITY_NOT_FOUND,
      { ...context, entityType, additionalData: { entityId } }
    );
  }

  /**
   * Handle operation not supported errors
   */
  static createUnsupportedOperationError<T = any>(
    entityType: string,
    operation: string,
    context?: KGErrorContext
  ): KGErrorResponse<T> {
    return this.createError(
      `Operation '${operation}' is not supported for entity type '${entityType}'`,
      KGErrorCode.OPERATION_NOT_SUPPORTED,
      { ...context, entityType, operation }
    );
  }

  /**
   * Wrap async operations with standardized error handling
   */
  static async withErrorHandling<T>(
    operation: () => Promise<T>,
    context: KGErrorContext,
    defaultErrorCode: KGErrorCode = KGErrorCode.INTERNAL_ERROR
  ): Promise<{ success: true; data: T } | KGErrorResponse<T>> {
    try {
      const result = await operation();
      return { success: true, data: result };
    } catch (error) {
      return this.createError(error as Error, defaultErrorCode, context);
    }
  }

  /**
   * Convert ServiceResult to standardized KG response
   */
  static fromServiceResult<T>(
    serviceResult: { success: boolean; data?: T; error?: string },
    context?: KGErrorContext
  ): { success: true; data: T } | KGErrorResponse<T> {
    if (serviceResult.success) {
      return { success: true, data: serviceResult.data as T };
    } else {
      return this.createError(
        serviceResult.error || 'Service operation failed',
        KGErrorCode.INTERNAL_ERROR,
        context
      );
    }
  }

  /**
   * Get user-friendly error messages
   */
  private static getUserFriendlyMessage(code: KGErrorCode, originalMessage: string): string {
    const friendlyMessages: Record<KGErrorCode, string> = {
      [KGErrorCode.VALIDATION_ERROR]: 'Please check your input and try again.',
      [KGErrorCode.INVALID_ENTITY_TYPE]: 'The specified data type is not supported.',
      [KGErrorCode.INVALID_OPERATION]: 'This operation is not available.',
      [KGErrorCode.MISSING_REQUIRED_PARAM]: 'Required information is missing.',
      [KGErrorCode.INVALID_PARAM_TYPE]: 'The provided data format is incorrect.',
      [KGErrorCode.PARAM_OUT_OF_RANGE]: 'The provided values are outside the allowed range.',
      [KGErrorCode.RATE_LIMIT_EXCEEDED]: 'Too many requests. Please wait and try again.',
      [KGErrorCode.SUBSCRIPTION_LIMIT_EXCEEDED]: 'Maximum subscriptions reached. Please unsubscribe from unused data feeds.',
      [KGErrorCode.SERVICE_UNAVAILABLE]: 'This feature is temporarily unavailable. Please try again later.',
      [KGErrorCode.DATABASE_ERROR]: 'A data storage issue occurred. Please try again.',
      [KGErrorCode.INTERNAL_ERROR]: 'An unexpected error occurred. Please try again.',
      [KGErrorCode.TIMEOUT_ERROR]: 'The request timed out. Please try again.',
      [KGErrorCode.ENTITY_NOT_FOUND]: 'The requested item could not be found.',
      [KGErrorCode.DUPLICATE_ENTITY]: 'This item already exists.',
      [KGErrorCode.OPERATION_NOT_SUPPORTED]: 'This operation is not supported for this type of data.',
      [KGErrorCode.DEPENDENCY_MISSING]: 'Required dependencies are not available.',
      [KGErrorCode.UNAUTHORIZED]: 'You do not have permission to perform this action.',
      [KGErrorCode.FORBIDDEN]: 'Access to this resource is not allowed.',
      [KGErrorCode.SECURITY_VIOLATION]: 'Security policy violation detected.',
      [KGErrorCode.INPUT_SANITIZATION_ERROR]: 'Input contains invalid characters.'
    };

    return friendlyMessages[code] || originalMessage;
  }

  /**
   * Get actionable suggestions based on error code
   */
  private static getErrorSuggestions(code: KGErrorCode, _message: string): string[] {
    const suggestions: Partial<Record<KGErrorCode, string[]>> = {
      [KGErrorCode.VALIDATION_ERROR]: [
        'Check that all required fields are provided',
        'Verify data types match the expected format',
        'Review the API documentation for correct parameter structure'
      ],
      [KGErrorCode.RATE_LIMIT_EXCEEDED]: [
        'Reduce the frequency of requests',
        'Implement request batching where possible',
        'Cache results to avoid repeated requests'
      ],
      [KGErrorCode.SERVICE_UNAVAILABLE]: [
        'Check service status and retry in a few minutes',
        'Verify network connectivity',
        'Contact support if the issue persists'
      ],
      [KGErrorCode.ENTITY_NOT_FOUND]: [
        'Verify the ID is correct and the item exists',
        'Check if the item was recently deleted',
        'Try searching for the item using different criteria'
      ]
    };

    return suggestions[code] || ['Contact support if the issue persists'];
  }

  /**
   * Log errors with appropriate levels and context
   */
  private static logError(error: KGError): void {
    const logContext = {
      code: error.code,
      context: error.context,
      additionalData: error.context?.additionalData,
      stack: error.stack
    };

    // Determine log level based on error code
    if (error.code.includes('VALIDATION') || error.code.includes('RATE_LIMIT')) {
      logger.warn(error.message, logContext);
    } else if (error.code.includes('SERVICE') || error.code.includes('DATABASE')) {
      logger.error(error.message, logContext);
    } else if (error.code.includes('SECURITY')) {
      logger.error(`SECURITY ALERT: ${error.message}`, logContext);
    } else {
      logger.error(error.message, logContext);
    }
  }
}