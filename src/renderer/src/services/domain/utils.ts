// SPDX-License-Identifier: EUPL-1.2
/**
 * Domain Service Layer - Utilities
 *
 * Common utilities for domain services including error handling,
 * response processing, and data transformation.
 */

import type { ServiceResult } from './types';
import { logger } from '../../utils/logger';

/**
 * Extract error message from various error types
 */
export const extractErrorMessage = (error: unknown): string => {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === 'string') {
    return error;
  }
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return 'An unknown error occurred';
};

/**
 * Handle API response and normalize to ServiceResult
 */
export const handleApiResponse = <T>(
  response: { success: boolean; data?: T; error?: string },
  defaultErrorMessage: string
): ServiceResult<T> => {
  if (response.success && response.data !== undefined) {
    return { success: true, data: response.data };
  }

  return {
    success: false,
    error: response.error || defaultErrorMessage,
  };
};

/**
 * Wrap an async operation with consistent error handling
 */
export const withErrorHandling = async <T>(
  operation: () => Promise<T>,
  errorContext: string
): Promise<ServiceResult<T>> => {
  try {
    const result = await operation();
    return { success: true, data: result };
  } catch (error) {
    const errorMessage = extractErrorMessage(error);
    logger.error(`${errorContext}: ${errorMessage}`, { error });
    return {
      success: false,
      error: errorMessage,
    };
  }
};

/**
 * Transform snake_case keys to camelCase
 */
export const snakeToCamel = (str: string): string => {
  return str.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
};

/**
 * Transform camelCase keys to snake_case
 */
export const camelToSnake = (str: string): string => {
  return str.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
};

/**
 * Transform object keys from snake_case to camelCase (shallow)
 */
export const transformKeysToCamel = <T extends Record<string, unknown>>(
  obj: T
): Record<string, unknown> => {
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(obj)) {
    const camelKey = snakeToCamel(key);
    // eslint-disable-next-line security/detect-object-injection
    result[camelKey] = obj[key];
  }
  return result;
};

/**
 * Transform object keys from camelCase to snake_case (shallow)
 */
export const transformKeysToSnake = <T extends Record<string, unknown>>(
  obj: T
): Record<string, unknown> => {
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(obj)) {
    const snakeKey = camelToSnake(key);
    // eslint-disable-next-line security/detect-object-injection
    result[snakeKey] = obj[key];
  }
  return result;
};

/**
 * Deep transform object keys from snake_case to camelCase
 */
export const deepTransformKeysToCamel = <T>(input: T): T => {
  if (Array.isArray(input)) {
    return input.map(deepTransformKeysToCamel) as T;
  }

  if (input !== null && typeof input === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(
      input as Record<string, unknown>
    )) {
      result[snakeToCamel(key)] = deepTransformKeysToCamel(value);
    }
    return result as T;
  }

  return input;
};

/**
 * Deep transform object keys from camelCase to snake_case
 */
export const deepTransformKeysToSnake = <T>(input: T): T => {
  if (Array.isArray(input)) {
    return input.map(deepTransformKeysToSnake) as T;
  }

  if (input !== null && typeof input === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(
      input as Record<string, unknown>
    )) {
      result[camelToSnake(key)] = deepTransformKeysToSnake(value);
    }
    return result as T;
  }

  return input;
};

/**
 * Validate that window.kg is available
 */
export const ensureKgApiAvailable = (): boolean => {
  if (typeof window === 'undefined' || !window.kg) {
    logger.error('window.kg API is not available');
    return false;
  }
  return true;
};

/**
 * Create a failed ServiceResult for when API is unavailable
 */
export const apiUnavailableResult = <T>(): ServiceResult<T> => ({
  success: false,
  error: 'Knowledge Graph API is not available',
  code: 'API_UNAVAILABLE',
});

/**
 * Log and return a service error
 */
export const serviceError = <T>(
  context: string,
  error: unknown
): ServiceResult<T> => {
  const message = extractErrorMessage(error);
  logger.error(`${context}: ${message}`, { error });
  return {
    success: false,
    error: message,
  };
};

/**
 * Extract items from various response structures
 */
export const extractItems = <T>(responseData: unknown): T[] => {
  if (!responseData) return [];

  // Handle {entities: [...]} structure
  const dataWithEntities = responseData as { entities?: T[] };
  if (dataWithEntities.entities && Array.isArray(dataWithEntities.entities)) {
    return dataWithEntities.entities;
  }

  // Handle direct array
  if (Array.isArray(responseData)) {
    return responseData as T[];
  }

  return [];
};

/**
 * Extract total count from response
 */
export const extractTotal = <T>(responseData: unknown, items: T[]): number => {
  if (!responseData) return items.length;

  const dataWithTotal = responseData as { total?: number };
  return dataWithTotal.total ?? items.length;
};
