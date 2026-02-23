// SPDX-License-Identifier: EUPL-1.2
/**
 * Validation utilities for IPC handlers
 * Provides schema validation, parameter validation, and CRUD operation validation
 */

import {
  validateRequiredParams,
  validateParamTypes,
  createErrorResult,
  IpcErrorCode,
} from '../../../utils/ipcErrorHandler';
import { convertArgsToObject } from './helpers/argConversion';

// Type definitions
export interface ZodSchemaLike {
  parse: (data: any) => any;
}

export interface SchemaValidationOptions {
  schema: ZodSchemaLike;
  data: any;
  context: string;
  operation: string;
}

export interface ParamValidationOptions {
  data: any;
  requiredFields?: string[];
  paramTypes?: Record<string, string>;
  customValidator?: (data: any) => boolean;
  context: string;
}

export interface ValidationConfig {
  schema?: ZodSchemaLike;
  requiredParams?: string[];
  paramTypes?: Record<string, string>;
  customValidator?: (data: any) => boolean;
}

export interface ValidationResult {
  isValid: boolean;
  error?: any;
}

/**
 * Maps schema validation errors to legacy error messages
 * @returns Legacy error message string
 */
export function mapSchemaErrorToLegacyMessage(): string {
  return 'required parameters';
}

/**
 * Validates data against a Zod-like schema
 * @param options - Schema validation options
 * @returns Validation result with isValid flag and optional error
 */
export function validateSchema(
  options: SchemaValidationOptions
): ValidationResult {
  try {
    options.schema.parse(options.data);
    return { isValid: true };
  } catch {
    const errorMessage = mapSchemaErrorToLegacyMessage();
    const errorContext = `${options.context} ${options.operation}`;

    return {
      isValid: false,
      error: createErrorResult(
        errorMessage,
        IpcErrorCode.VALIDATION_ERROR,
        errorContext
      ),
    };
  }
}

/**
 * Validates parameters using required fields, types, and custom validators
 * @param options - Parameter validation options
 * @returns Validation result with isValid flag and optional error
 */
export function validateParameters(
  options: ParamValidationOptions
): ValidationResult {
  // Check required fields
  if (options.requiredFields && options.requiredFields.length > 0) {
    const requiredError = validateRequiredParams(
      options.data,
      options.requiredFields
    );
    if (requiredError) {
      return { isValid: false, error: requiredError };
    }
  }

  // Check parameter types
  if (options.paramTypes) {
    const typeError = validateParamTypes(options.data, options.paramTypes);
    if (typeError) {
      return { isValid: false, error: typeError };
    }
  }

  // Run custom validation
  if (options.customValidator) {
    const isValid = options.customValidator(options.data);
    if (!isValid) {
      return {
        isValid: false,
        error: createErrorResult(
          `Invalid ${options.context} data`,
          IpcErrorCode.VALIDATION_ERROR,
          options.context
        ),
      };
    }
  }

  return { isValid: true };
}

/**
 * Validates CRUD operation data with schema and parameter validation
 * Schema validation runs first, then parameter validation
 * @param data - Data to validate
 * @param config - Validation configuration
 * @param context - Service/handler context
 * @param operation - Operation name (create, update, etc.)
 * @returns Validation result
 */
export function validateCrudOperation(
  data: any,
  config: ValidationConfig,
  context: string,
  operation: string
): ValidationResult {
  // Schema validation first
  if (config.schema) {
    const schemaResult = validateSchema({
      schema: config.schema,
      data,
      context,
      operation,
    });

    if (!schemaResult.isValid) {
      return schemaResult;
    }
  }

  // Parameter validation second
  return validateParameters({
    data,
    requiredFields: config.requiredParams,
    paramTypes: config.paramTypes,
    customValidator: config.customValidator,
    context,
  });
}

/**
 * Validates custom handler arguments
 * Handles single object parameter or multiple parameters mapped to an object
 * @param args - Handler arguments array
 * @param requiredParams - Optional required parameter names
 * @param customValidator - Optional custom validation function
 * @returns Validation result
 */
export function validateCustomHandlerArgs(
  args: any[],
  requiredParams?: string[],
  customValidator?: (args: any[]) => boolean
): ValidationResult {
  // No validation needed if no required params
  if (!requiredParams || requiredParams.length === 0) {
    return { isValid: true };
  }

  // Convert args to object for validation
  const dataObj = convertArgsToObject(args, requiredParams);

  // Validate required params
  const requiredError = validateRequiredParams(dataObj, requiredParams);
  if (requiredError) {
    return { isValid: false, error: requiredError };
  }

  // Run custom validation
  if (customValidator) {
    const isValid = customValidator(args);
    if (!isValid) {
      return {
        isValid: false,
        error: createErrorResult(
          'Invalid parameters',
          IpcErrorCode.VALIDATION_ERROR,
          'Custom Handler'
        ),
      };
    }
  }

  return { isValid: true };
}

/**
 * Validates data against multiple schemas
 * Stops at first validation failure
 * @param args - Arguments to validate
 * @param schemas - Array of Zod-like schemas
 * @param handlerName - Handler name for error context
 * @returns Validation result
 */
export function validateMultipleSchemas(
  args: any[],
  schemas: ZodSchemaLike[],
  handlerName: string
): ValidationResult {
  // No validation needed if no schemas
  if (!schemas || schemas.length === 0) {
    return { isValid: true };
  }

  // Determine data to validate
  const data = args.length === 1 ? args[0] : args;

  // Validate against each schema
  for (const schema of schemas) {
    try {
      schema.parse(data);
    } catch {
      const errorMessage = mapSchemaErrorToLegacyMessage();
      return {
        isValid: false,
        error: createErrorResult(
          errorMessage,
          IpcErrorCode.VALIDATION_ERROR,
          handlerName
        ),
      };
    }
  }

  return { isValid: true };
}
