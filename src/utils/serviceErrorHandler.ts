// SPDX-License-Identifier: EUPL-1.2
/**
 * Service Error Handler Utility
 *
 * Provides consistent error handling and context creation for services
 */

import { logger } from './logger';
import { ServiceResult } from '../types/services';
import { ServiceResultBuilder } from './ServiceResultBuilder';

export interface ErrorContext {
  operation: string;
  service: string;
  details?: any;
}

/**
 * Create error context for logging
 */
export function createErrorContext(
  operation: string,
  service: string,
  details?: any
): ErrorContext {
  return {
    operation,
    service,
    details,
  };
}

/**
 * Wrap service operations with consistent error handling
 */
export async function withServiceErrorHandling<T>(
  operation: () => Promise<ServiceResult<T>>,
  context: ErrorContext,
  category?: string
): Promise<ServiceResult<T>> {
  try {
    return await operation();
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);

    logger.error(`${context.service}.${context.operation} failed`, {
      error: errorMessage,
      context,
      category,
    });

    return ServiceResultBuilder.error(
      `${category || 'Operation'} failed: ${errorMessage}`
    );
  }
}
