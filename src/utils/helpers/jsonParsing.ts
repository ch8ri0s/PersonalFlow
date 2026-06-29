// SPDX-License-Identifier: EUPL-1.2
/**
 * JSON parsing helpers
 * Extracted from jsonValidation.ts to reduce complexity
 */

import { z } from 'zod';
import { logger } from '../logger';

/**
 * Error thrown when JSON parsing fails
 */
export class JsonParseError extends Error {
  constructor(
    message: string,
    public readonly originalError?: Error,
    public readonly invalidData?: string
  ) {
    super(message);
    this.name = 'JsonParseError';
  }
}

/**
 * Error thrown when JSON schema validation fails
 */
export class JsonValidationError extends Error {
  constructor(
    message: string,
    public readonly validationErrors: z.ZodError,
    public readonly invalidData?: unknown
  ) {
    super(message);
    this.name = 'JsonValidationError';
  }
}

/**
 * Handle null/undefined input with appropriate defaults
 */
export function handleNullInput<T>(
  jsonString: string | null | undefined,
  schema: z.ZodSchema<T> | undefined,
  defaultValue: unknown | undefined
): T | null {
  if (!jsonString) {
    if (defaultValue !== undefined) {
      return defaultValue as T;
    }
    if (schema) {
      try {
        return schema.parse({});
      } catch (error) {
        throw new JsonValidationError(
          'Failed to create default value',
          error as z.ZodError,
          {}
        );
      }
    }
    return {} as T;
  }
  return null;
}

/**
 * Validate JSON string length to prevent DoS attacks
 */
export function validateStringLength(
  jsonString: string,
  maxLength: number,
  logErrors: boolean,
  context: string,
  defaultValue: unknown | undefined
): void {
  if (jsonString.length > maxLength) {
    const error = new JsonParseError(
      `JSON string too long (${jsonString.length} > ${maxLength}) in ${context}`,
      undefined,
      jsonString.substring(0, 100) + '...'
    );

    if (logErrors) {
      logger.error('JSON string too long', {
        context,
        length: jsonString.length,
        maxLength,
      });
    }

    if (defaultValue === undefined) {
      throw error;
    }
  }
}

/**
 * Parse JSON string to object
 */
export function parseJsonString(
  jsonString: string,
  logErrors: boolean,
  context: string,
  defaultValue: unknown | undefined
): unknown {
  try {
    return JSON.parse(jsonString);
  } catch (error) {
    const parseError = createParseError(error, context, jsonString);

    if (logErrors) {
      logParseError(error, context, jsonString);
    }

    if (defaultValue === undefined) {
      throw parseError;
    }

    // Return defaultValue will be handled by caller
    throw parseError;
  }
}

/**
 * Create parse error with truncated data
 */
function createParseError(
  error: unknown,
  context: string,
  jsonString: string
): JsonParseError {
  return new JsonParseError(
    `Failed to parse JSON in ${context}: ${error instanceof Error ? error.message : 'Unknown error'}`,
    error instanceof Error ? error : new Error(String(error)),
    jsonString.length > 200 ? jsonString.substring(0, 200) + '...' : jsonString
  );
}

/**
 * Log parse error with context
 */
function logParseError(
  error: unknown,
  context: string,
  jsonString: string
): void {
  logger.error('JSON parse error', {
    context,
    error: error instanceof Error ? error.message : String(error),
    jsonString:
      jsonString.length > 200
        ? jsonString.substring(0, 200) + '...'
        : jsonString,
  });
}

/**
 * Validate parsed data against schema
 */
export function validateWithSchema<T>(
  parsed: unknown,
  schema: z.ZodSchema<T>,
  logErrors: boolean,
  context: string,
  defaultValue: unknown | undefined
): T {
  try {
    return schema.parse(parsed);
  } catch (error) {
    const validationError = new JsonValidationError(
      `JSON validation failed in ${context}: ${error instanceof z.ZodError ? error.message : 'Unknown validation error'}`,
      error as z.ZodError,
      parsed
    );

    if (logErrors) {
      logger.error('JSON validation error', {
        context,
        validationErrors: error instanceof z.ZodError ? error.issues : [],
        parsedData: parsed,
      });
    }

    if (defaultValue === undefined) {
      throw validationError;
    }

    // Return defaultValue will be handled by caller
    throw validationError;
  }
}
