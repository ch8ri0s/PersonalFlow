// SPDX-License-Identifier: EUPL-1.2
/**
 * Modern Error Handling Utilities
 * Provides easy migration from legacy error patterns to ServiceResult patterns
 */

import { ServiceResult } from '../types/services';
import { logger } from './logger';

export interface ErrorOptions {
  code?: number | string;
  context?: string;
  service?: string;
  operation?: string;
  additionalData?: Record<string, any>;
  logLevel?: 'debug' | 'info' | 'warn' | 'error';
}

/**
 * Log error with appropriate level
 */
function logOperationFailure(
  service: string,
  operation: string,
  message: string,
  logLevel: 'debug' | 'info' | 'warn' | 'error',
  logData: Record<string, any>
): void {
  const logMessage = `${service} operation failed: ${operation}`;
  const fullLogData = { service, operation, error: message, ...logData };

  switch (logLevel) {
    case 'debug':
      logger.debug(logMessage, fullLogData);
      break;
    case 'info':
      logger.info(logMessage, fullLogData);
      break;
    case 'warn':
      logger.warn(logMessage, fullLogData);
      break;
    case 'error':
      logger.error(logMessage, fullLogData);
      break;
  }
}

/**
 * Create a failure ServiceResult instead of throwing an error
 * Use this to replace: throw new Error(message)
 * With: return createFailureResult(message)
 */
export function createFailureResult<T = any>(
  message: string,
  options: ErrorOptions = {}
): ServiceResult<T> {
  const {
    code,
    context = 'Unknown Operation',
    service = 'Unknown Service',
    operation = context,
    additionalData = {},
    logLevel = 'error',
  } = options;

  // Log the error with appropriate level
  const logData = { code, ...additionalData };
  logOperationFailure(service, operation, message, logLevel, logData);

  return {
    success: false,
    error: message,
    code: typeof code === 'number' ? code : undefined,
  };
}

/**
 * Create a success ServiceResult
 * Use this to replace: return data
 * With: return createSuccessResult(data)
 */
export function createSuccessResult<T>(
  data: T,
  options: Partial<ErrorOptions> = {}
): ServiceResult<T> {
  const { context, service, operation, logLevel = 'debug' } = options;

  // Log success if context provided
  if (context && service) {
    const logData = {
      service,
      operation: operation || context,
    };

    if (logLevel === 'info') {
      logger.info(
        `${service} operation succeeded: ${operation || context}`,
        logData
      );
    } else if (logLevel === 'debug') {
      logger.debug(
        `${service} operation succeeded: ${operation || context}`,
        logData
      );
    }
  }

  return {
    success: true,
    data,
  };
}

/**
 * Safely execute an operation and return ServiceResult
 * Use this to replace try-catch blocks that throw errors
 */
export async function safeExecute<T>(
  operation: () => Promise<T> | T,
  options: ErrorOptions
): Promise<ServiceResult<T>> {
  const {
    context = 'Operation',
    service = 'Service',
    operation: operationName = context,
    logLevel = 'error',
  } = options;

  try {
    const result = await operation();
    return createSuccessResult(result, {
      context,
      service,
      operation: operationName,
      logLevel: 'debug',
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return createFailureResult<T>(errorMessage, {
      ...options,
      context,
      service,
      operation: operationName,
      logLevel,
    });
  }
}

/**
 * Conditional error result - returns failure if condition is true
 * Use this to replace: if (condition) throw new Error(message)
 */
export function failIf<T = any>(
  condition: boolean,
  message: string,
  options: ErrorOptions = {}
): ServiceResult<T> | null {
  if (condition) {
    return createFailureResult<T>(message, options);
  }
  return null;
}

/**
 * Require a value to be truthy or return failure
 * Use this to replace: if (!value) throw new Error(message)
 */
export function requireValue<T>(
  value: T | null | undefined,
  message: string,
  options: ErrorOptions = {}
): T | ServiceResult<never> {
  if (!value) {
    return createFailureResult(message, options);
  }
  return value;
}

/**
 * Migration helpers for common patterns
 */
export class ErrorMigrationHelpers {
  /**
   * Replace: if (!param) throw new Error('Param required')
   * With: const paramCheck = requireParam(param, 'Param required', options);
   *       if (!paramCheck.success) return paramCheck;
   */
  static requireParam<T>(
    param: T | null | undefined,
    paramName: string,
    options: ErrorOptions = {}
  ): T | ServiceResult<never> {
    return requireValue(param, `${paramName} is required`, {
      code: 400,
      ...options,
    });
  }

  /**
   * Replace: if (invalid) throw new Error('Validation failed')
   * With: const validationCheck = validateCondition(!invalid, 'Validation failed', options);
   *       if (!validationCheck.success) return validationCheck;
   */
  static validateCondition(
    isValid: boolean,
    message: string,
    options: ErrorOptions = {}
  ): ServiceResult<boolean> | null {
    if (!isValid) {
      return createFailureResult<boolean>(message, {
        code: 400,
        ...options,
      });
    }
    return null;
  }

  /**
   * Replace: if (!service) throw new Error('Service not available')
   * With: const serviceCheck = requireService(service, 'ServiceName', options);
   *       if (!serviceCheck.success) return serviceCheck;
   */
  static requireService<T>(
    service: T | null | undefined,
    serviceName: string,
    options: ErrorOptions = {}
  ): T | ServiceResult<never> {
    return requireValue(service, `${serviceName} service not available`, {
      code: 503,
      ...options,
    });
  }
}

/**
 * TypeScript utility to check if a value is a ServiceResult
 */
export function isServiceResult<T>(value: any): value is ServiceResult<T> {
  return (
    value !== null &&
    typeof value === 'object' &&
    'success' in value &&
    typeof value.success === 'boolean'
  );
}

/**
 * Utility to extract data from ServiceResult or throw if failed
 * Use this when you need to unwrap a ServiceResult in legacy code
 */
export function unwrapResult<T>(result: ServiceResult<T>): T {
  if (result.success) {
    return result.data!;
  }
  throw new Error(result.error || 'Operation failed');
}

/**
 * Chain multiple ServiceResult operations
 * Use this to replace nested try-catch chains
 */
export async function chainResults<T1, T2>(
  first: Promise<ServiceResult<T1>> | ServiceResult<T1>,
  second: (data: T1) => Promise<ServiceResult<T2>> | ServiceResult<T2>
): Promise<ServiceResult<T2>> {
  const firstResult = await first;
  if (!firstResult.success) {
    return createFailureResult<T2>(
      firstResult.error || 'First operation failed'
    );
  }

  return await second(firstResult.data!);
}

/**
 * Examples and migration patterns
 */
export const MigrationExamples = {
  // Basic error throwing
  before: `
if (!data) {
  throw new Error('Data is required');
}
  `,
  after: `
const dataCheck = requireValue(data, 'Data is required', {
  service: 'MyService',
  operation: 'processData'
});
if (isServiceResult(dataCheck)) return dataCheck;
  `,

  // Service method with try-catch
  beforeMethod: `
async method(param: string): Promise<any> {
  try {
    if (!param) {
      throw new Error('Param required');
    }
    const result = await this.doSomething(param);
    return result;
  } catch (error) {
    logger.error('Method failed:', error);
    throw error;
  }
}
  `,
  afterMethod: `
async method(param: string): Promise<ServiceResult<any>> {
  return safeExecute(async () => {
    const paramCheck = requireValue(param, 'Param required');
    if (isServiceResult(paramCheck)) throw new Error(paramCheck.error!);
    
    return await this.doSomething(param);
  }, {
    service: 'MyService',
    operation: 'method'
  });
}
  `,

  // Multiple validation checks
  beforeValidation: `
if (!email) throw new Error('Email required');
if (!password) throw new Error('Password required');
if (password.length < 8) throw new Error('Password too short');
  `,
  afterValidation: `
const emailCheck = requireParam(email, 'Email', { service: 'AuthService' });
if (isServiceResult(emailCheck)) return emailCheck;

const passwordCheck = requireParam(password, 'Password', { service: 'AuthService' });
if (isServiceResult(passwordCheck)) return passwordCheck;

const lengthCheck = failIf(
  password.length < 8, 
  'Password too short',
  { service: 'AuthService', operation: 'validatePassword' }
);
if (lengthCheck) return lengthCheck;
  `,
};

export default {
  createFailureResult,
  createSuccessResult,
  safeExecute,
  failIf,
  requireValue,
  ErrorMigrationHelpers,
  isServiceResult,
  unwrapResult,
  chainResults,
  MigrationExamples,
};
