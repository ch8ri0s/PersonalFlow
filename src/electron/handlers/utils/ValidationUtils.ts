/**
 * Validation utilities for handler operations
 * 
 * Extracts complex validation logic to reduce handler complexity
 * and improve testability of validation rules.
 */

import { logger } from '../../../utils/logger';
import {
  validateRequiredParams,
  validateParamTypes,
  createErrorResult,
  IpcErrorCode,
} from '../../../utils/ipcErrorHandler';
import { ServiceResult } from '../../../types/services';

// Minimal schema interface compatible with Zod's `.parse()` without importing zod types
export type ZodSchemaLike = { parse: (_input: any) => any };

/**
 * Validation configuration for handlers
 */
export interface ValidationConfig {
  requiredParams?: string[];
  paramTypes?: Record<string, string>;
  customValidator?: (data: any) => boolean;
  schema?: ZodSchemaLike;
}

/**
 * Validation result
 */
export interface ValidationResult {
  isValid: boolean;
  error?: ServiceResult<any>;
}

/**
 * Schema validation options
 */
export interface SchemaValidationOptions {
  schema: ZodSchemaLike;
  data: any;
  context: string;
  operation: string;
}

/**
 * Parameter validation options
 */
export interface ParamValidationOptions {
  data: any;
  requiredFields?: string[];
  paramTypes?: Record<string, string>;
  customValidator?: (data: any) => boolean;
  context: string;
}

/**
 * Legacy mapping for validation errors expected by older tests
 */
export function mapSchemaErrorToLegacyMessage(): string {
  return 'required parameters';
}

/**
 * Validate schema using Zod-like validation
 */
export function validateSchema(options: SchemaValidationOptions): ValidationResult {
  try {
    options.schema.parse(options.data);
    return { isValid: true };
  } catch (error) {
    const errorResult = createErrorResult(
      mapSchemaErrorToLegacyMessage(),
      IpcErrorCode.VALIDATION_ERROR,
      `${options.context} ${options.operation}`
    );
    return { isValid: false, error: errorResult };
  }
}

/**
 * Validate required parameters and types
 */
export function validateParameters(options: ParamValidationOptions): ValidationResult {
  // Check required parameters
  if (options.requiredFields && options.requiredFields.length > 0) {
    const validation = validateRequiredParams(options.data, options.requiredFields);
    if (validation) {
      return { isValid: false, error: validation };
    }
  }

  // Check parameter types
  if (options.paramTypes) {
    const typeValidation = validateParamTypes(options.data, options.paramTypes);
    if (typeValidation) {
      return { isValid: false, error: typeValidation };
    }
  }

  // Run custom validation
  if (options.customValidator && !options.customValidator(options.data)) {
    const errorResult = createErrorResult(
      `Invalid ${options.context} data`,
      IpcErrorCode.VALIDATION_ERROR,
      options.context
    );
    return { isValid: false, error: errorResult };
  }

  return { isValid: true };
}

/**
 * Comprehensive validation for CRUD operations
 */
export function validateCrudOperation(
  data: any,
  config: ValidationConfig,
  context: string,
  operation: string
): ValidationResult {
  // Schema validation first (if provided)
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

  // Parameter validation
  const paramResult = validateParameters({
    data,
    requiredFields: config.requiredParams,
    paramTypes: config.paramTypes,
    customValidator: config.customValidator,
    context: `${context} ${operation}`,
  });

  return paramResult;
}

/**
 * Validate custom handler arguments
 */
export function validateCustomHandlerArgs(
  args: any[],
  requiredParams?: string[],
  customValidator?: (args: any[]) => boolean
): ValidationResult {
  if (!requiredParams || requiredParams.length === 0) {
    return { isValid: true };
  }

  let paramObj: Record<string, any>;

  // Handle single object parameter vs multiple parameters
  if (
    args.length === 1 &&
    typeof args[0] === 'object' &&
    !Array.isArray(args[0])
  ) {
    paramObj = args[0];
  } else {
    paramObj = {};
    requiredParams.forEach((paramName, index) => {
      if (index < args.length) {
        paramObj[paramName] = args[index];
      }
    });
  }

  const validation = validateRequiredParams(paramObj, requiredParams);
  if (validation) {
    return { isValid: false, error: validation };
  }

  // Custom validation
  if (customValidator && !customValidator(args)) {
    const errorResult = createErrorResult(
      'Invalid parameters',
      IpcErrorCode.VALIDATION_ERROR,
      'Custom Handler'
    );
    return { isValid: false, error: errorResult };
  }

  return { isValid: true };
}

/**
 * Validate multiple schemas for custom handlers
 */
export function validateMultipleSchemas(
  args: any[],
  schemas: ZodSchemaLike[],
  context: string
): ValidationResult {
  for (const schema of schemas) {
    try {
      if (
        args.length === 1 &&
        typeof args[0] === 'object' &&
        !Array.isArray(args[0])
      ) {
        schema.parse(args[0]);
      } else {
        schema.parse(args as unknown as any);
      }
    } catch (error) {
      const errorResult = createErrorResult(
        mapSchemaErrorToLegacyMessage(),
        IpcErrorCode.VALIDATION_ERROR,
        context
      );
      return { isValid: false, error: errorResult };
    }
  }
  return { isValid: true };
}