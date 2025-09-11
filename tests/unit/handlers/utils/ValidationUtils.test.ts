/**
 * Comprehensive tests for ValidationUtils
 * Tests all validation functions with happy path, error handling, and edge cases
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  validateSchema,
  validateParameters,
  validateCrudOperation,
  validateCustomHandlerArgs,
  validateMultipleSchemas,
  mapSchemaErrorToLegacyMessage,
  type ValidationConfig,
  type SchemaValidationOptions,
  type ParamValidationOptions,
  type ZodSchemaLike,
} from '../../../../src/electron/handlers/utils/ValidationUtils';

// Mock dependencies
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('../../../../src/utils/ipcErrorHandler', () => ({
  validateRequiredParams: vi.fn(),
  validateParamTypes: vi.fn(),
  createErrorResult: vi.fn(),
  IpcErrorCode: {
    VALIDATION_ERROR: 'VALIDATION_ERROR',
    INTERNAL_ERROR: 'INTERNAL_ERROR',
  },
}));

// Import mocked functions for assertions
import { validateRequiredParams, validateParamTypes, createErrorResult } from '../../../../src/utils/ipcErrorHandler';

describe('ValidationUtils', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('mapSchemaErrorToLegacyMessage', () => {
    it('should return legacy error message', () => {
      const result = mapSchemaErrorToLegacyMessage();
      expect(result).toBe('required parameters');
    });
  });

  describe('validateSchema', () => {
    it('should return valid result for successful schema validation', () => {
      const mockSchema: ZodSchemaLike = {
        parse: vi.fn().mockReturnValue({ name: 'John', age: 30 }),
      };

      const options: SchemaValidationOptions = {
        schema: mockSchema,
        data: { name: 'John', age: 30 },
        context: 'ContactService',
        operation: 'create',
      };

      const result = validateSchema(options);

      expect(result.isValid).toBe(true);
      expect(result.error).toBeUndefined();
      expect(mockSchema.parse).toHaveBeenCalledWith(options.data);
    });

    it('should return invalid result when schema validation fails', () => {
      const mockError = new Error('Schema validation failed');
      const mockSchema: ZodSchemaLike = {
        parse: vi.fn().mockImplementation(() => {
          throw mockError;
        }),
      };

      const mockErrorResult = {
        success: false,
        error: 'required parameters',
        code: 'VALIDATION_ERROR',
      };

      vi.mocked(createErrorResult).mockReturnValue(mockErrorResult);

      const options: SchemaValidationOptions = {
        schema: mockSchema,
        data: { invalid: true },
        context: 'ContactService',
        operation: 'create',
      };

      const result = validateSchema(options);

      expect(result.isValid).toBe(false);
      expect(result.error).toEqual(mockErrorResult);
      expect(createErrorResult).toHaveBeenCalledWith(
        'required parameters',
        'VALIDATION_ERROR',
        'ContactService create'
      );
    });

    it('should handle null/undefined data gracefully', () => {
      const mockSchema: ZodSchemaLike = {
        parse: vi.fn().mockImplementation(() => {
          throw new Error('Invalid data');
        }),
      };

      const mockErrorResult = {
        success: false,
        error: 'required parameters',
        code: 'VALIDATION_ERROR',
      };

      vi.mocked(createErrorResult).mockReturnValue(mockErrorResult);

      const options: SchemaValidationOptions = {
        schema: mockSchema,
        data: null,
        context: 'TestService',
        operation: 'validate',
      };

      const result = validateSchema(options);

      expect(result.isValid).toBe(false);
      expect(mockSchema.parse).toHaveBeenCalledWith(null);
    });
  });

  describe('validateParameters', () => {
    it('should return valid result when no validation rules are provided', () => {
      const options: ParamValidationOptions = {
        data: { name: 'John' },
        context: 'TestService',
      };

      const result = validateParameters(options);

      expect(result.isValid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it('should validate required parameters successfully', () => {
      vi.mocked(validateRequiredParams).mockReturnValue(null);

      const options: ParamValidationOptions = {
        data: { firstName: 'John', lastName: 'Doe' },
        requiredFields: ['firstName', 'lastName'],
        context: 'ContactService',
      };

      const result = validateParameters(options);

      expect(result.isValid).toBe(true);
      expect(validateRequiredParams).toHaveBeenCalledWith(
        options.data,
        options.requiredFields
      );
    });

    it('should return error when required parameters are missing', () => {
      const mockError = {
        success: false,
        error: 'Missing required parameter: firstName',
        code: 'VALIDATION_ERROR',
      };

      vi.mocked(validateRequiredParams).mockReturnValue(mockError);

      const options: ParamValidationOptions = {
        data: { lastName: 'Doe' },
        requiredFields: ['firstName', 'lastName'],
        context: 'ContactService',
      };

      const result = validateParameters(options);

      expect(result.isValid).toBe(false);
      expect(result.error).toEqual(mockError);
    });

    it('should validate parameter types successfully', () => {
      vi.mocked(validateRequiredParams).mockReturnValue(null);
      vi.mocked(validateParamTypes).mockReturnValue(null);

      const options: ParamValidationOptions = {
        data: { name: 'John', age: 30 },
        paramTypes: { name: 'string', age: 'number' },
        context: 'TestService',
      };

      const result = validateParameters(options);

      expect(result.isValid).toBe(true);
      expect(validateParamTypes).toHaveBeenCalledWith(
        options.data,
        options.paramTypes
      );
    });

    it('should return error when parameter types are invalid', () => {
      vi.mocked(validateRequiredParams).mockReturnValue(null);
      
      const mockError = {
        success: false,
        error: 'Invalid parameter type: age must be number',
        code: 'VALIDATION_ERROR',
      };

      vi.mocked(validateParamTypes).mockReturnValue(mockError);

      const options: ParamValidationOptions = {
        data: { name: 'John', age: 'thirty' },
        paramTypes: { name: 'string', age: 'number' },
        context: 'TestService',
      };

      const result = validateParameters(options);

      expect(result.isValid).toBe(false);
      expect(result.error).toEqual(mockError);
    });

    it('should run custom validation successfully', () => {
      vi.mocked(validateRequiredParams).mockReturnValue(null);
      
      const customValidator = vi.fn().mockReturnValue(true);

      const options: ParamValidationOptions = {
        data: { email: 'test@example.com' },
        customValidator,
        context: 'EmailService',
      };

      const result = validateParameters(options);

      expect(result.isValid).toBe(true);
      expect(customValidator).toHaveBeenCalledWith(options.data);
    });

    it('should return error when custom validation fails', () => {
      vi.mocked(validateRequiredParams).mockReturnValue(null);

      const customValidator = vi.fn().mockReturnValue(false);
      const mockErrorResult = {
        success: false,
        error: 'Invalid EmailService data',
        code: 'VALIDATION_ERROR',
      };

      vi.mocked(createErrorResult).mockReturnValue(mockErrorResult);

      const options: ParamValidationOptions = {
        data: { email: 'invalid-email' },
        customValidator,
        context: 'EmailService',
      };

      const result = validateParameters(options);

      expect(result.isValid).toBe(false);
      expect(result.error).toEqual(mockErrorResult);
      expect(createErrorResult).toHaveBeenCalledWith(
        'Invalid EmailService data',
        'VALIDATION_ERROR',
        'EmailService'
      );
    });

    it('should handle empty data object', () => {
      const options: ParamValidationOptions = {
        data: {},
        requiredFields: [],
        context: 'TestService',
      };

      vi.mocked(validateRequiredParams).mockReturnValue(null);

      const result = validateParameters(options);

      expect(result.isValid).toBe(true);
    });

    it('should handle null data gracefully', () => {
      const options: ParamValidationOptions = {
        data: null,
        requiredFields: ['name'],
        context: 'TestService',
      };

      const mockError = {
        success: false,
        error: 'Missing required parameter: name',
        code: 'VALIDATION_ERROR',
      };

      vi.mocked(validateRequiredParams).mockReturnValue(mockError);

      const result = validateParameters(options);

      expect(result.isValid).toBe(false);
      expect(result.error).toEqual(mockError);
    });
  });

  describe('validateCrudOperation', () => {
    it('should validate with schema first, then parameters', () => {
      const mockSchema: ZodSchemaLike = {
        parse: vi.fn().mockReturnValue({ name: 'John' }),
      };

      vi.mocked(validateRequiredParams).mockReturnValue(null);

      const config: ValidationConfig = {
        schema: mockSchema,
        requiredParams: ['name'],
      };

      const result = validateCrudOperation(
        { name: 'John' },
        config,
        'ContactService',
        'create'
      );

      expect(result.isValid).toBe(true);
      expect(mockSchema.parse).toHaveBeenCalledWith({ name: 'John' });
      expect(validateRequiredParams).toHaveBeenCalledWith({ name: 'John' }, ['name']);
    });

    it('should return schema validation error immediately if schema fails', () => {
      const mockSchema: ZodSchemaLike = {
        parse: vi.fn().mockImplementation(() => {
          throw new Error('Schema error');
        }),
      };

      const mockErrorResult = {
        success: false,
        error: 'required parameters',
        code: 'VALIDATION_ERROR',
      };

      vi.mocked(createErrorResult).mockReturnValue(mockErrorResult);

      const config: ValidationConfig = {
        schema: mockSchema,
        requiredParams: ['name'],
      };

      const result = validateCrudOperation(
        { invalid: true },
        config,
        'ContactService',
        'create'
      );

      expect(result.isValid).toBe(false);
      expect(result.error).toEqual(mockErrorResult);
      // Should not proceed to parameter validation
      expect(validateRequiredParams).not.toHaveBeenCalled();
    });

    it('should validate parameters only when no schema is provided', () => {
      vi.mocked(validateRequiredParams).mockReturnValue(null);
      vi.mocked(validateParamTypes).mockReturnValue(null);

      const config: ValidationConfig = {
        requiredParams: ['name'],
        paramTypes: { name: 'string' },
      };

      const result = validateCrudOperation(
        { name: 'John' },
        config,
        'ContactService',
        'create'
      );

      expect(result.isValid).toBe(true);
      expect(validateRequiredParams).toHaveBeenCalledWith({ name: 'John' }, ['name']);
    });

    it('should handle empty config', () => {
      const config: ValidationConfig = {};

      const result = validateCrudOperation(
        { name: 'John' },
        config,
        'TestService',
        'test'
      );

      expect(result.isValid).toBe(true);
    });

    it('should propagate parameter validation errors', () => {
      const mockError = {
        success: false,
        error: 'Missing required parameter',
        code: 'VALIDATION_ERROR',
      };

      vi.mocked(validateRequiredParams).mockReturnValue(mockError);

      const config: ValidationConfig = {
        requiredParams: ['name'],
      };

      const result = validateCrudOperation(
        {},
        config,
        'TestService',
        'create'
      );

      expect(result.isValid).toBe(false);
      expect(result.error).toEqual(mockError);
    });
  });

  describe('validateCustomHandlerArgs', () => {
    it('should return valid when no required params are specified', () => {
      const result = validateCustomHandlerArgs(['arg1', 'arg2']);

      expect(result.isValid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it('should return valid when required params array is empty', () => {
      const result = validateCustomHandlerArgs(['arg1'], []);

      expect(result.isValid).toBe(true);
    });

    it('should handle single object parameter', () => {
      vi.mocked(validateRequiredParams).mockReturnValue(null);

      const args = [{ name: 'John', age: 30 }];
      const requiredParams = ['name', 'age'];

      const result = validateCustomHandlerArgs(args, requiredParams);

      expect(result.isValid).toBe(true);
      expect(validateRequiredParams).toHaveBeenCalledWith(
        { name: 'John', age: 30 },
        requiredParams
      );
    });

    it('should handle multiple parameters by mapping to object', () => {
      vi.mocked(validateRequiredParams).mockReturnValue(null);

      const args = ['John', 30, 'test@example.com'];
      const requiredParams = ['name', 'age', 'email'];

      const result = validateCustomHandlerArgs(args, requiredParams);

      expect(result.isValid).toBe(true);
      expect(validateRequiredParams).toHaveBeenCalledWith(
        { name: 'John', age: 30, email: 'test@example.com' },
        requiredParams
      );
    });

    it('should handle insufficient arguments gracefully', () => {
      const mockError = {
        success: false,
        error: 'Missing required parameter: email',
        code: 'VALIDATION_ERROR',
      };

      vi.mocked(validateRequiredParams).mockReturnValue(mockError);

      const args = ['John', 30];
      const requiredParams = ['name', 'age', 'email'];

      const result = validateCustomHandlerArgs(args, requiredParams);

      expect(result.isValid).toBe(false);
      expect(result.error).toEqual(mockError);
      expect(validateRequiredParams).toHaveBeenCalledWith(
        { name: 'John', age: 30 },
        requiredParams
      );
    });

    it('should run custom validation successfully', () => {
      vi.mocked(validateRequiredParams).mockReturnValue(null);

      const customValidator = vi.fn().mockReturnValue(true);
      const args = [{ name: 'John' }];

      const result = validateCustomHandlerArgs(args, ['name'], customValidator);

      expect(result.isValid).toBe(true);
      expect(customValidator).toHaveBeenCalledWith(args);
    });

    it('should return error when custom validation fails', () => {
      vi.mocked(validateRequiredParams).mockReturnValue(null);

      const customValidator = vi.fn().mockReturnValue(false);
      const mockErrorResult = {
        success: false,
        error: 'Invalid parameters',
        code: 'VALIDATION_ERROR',
      };

      vi.mocked(createErrorResult).mockReturnValue(mockErrorResult);

      const args = [{ name: 'John' }];

      const result = validateCustomHandlerArgs(args, ['name'], customValidator);

      expect(result.isValid).toBe(false);
      expect(result.error).toEqual(mockErrorResult);
      expect(createErrorResult).toHaveBeenCalledWith(
        'Invalid parameters',
        'VALIDATION_ERROR',
        'Custom Handler'
      );
    });

    it('should handle array as first argument', () => {
      vi.mocked(validateRequiredParams).mockReturnValue(null);

      const args = [['item1', 'item2']];
      const requiredParams = ['items'];

      const result = validateCustomHandlerArgs(args, requiredParams);

      expect(result.isValid).toBe(true);
      expect(validateRequiredParams).toHaveBeenCalledWith(
        { items: ['item1', 'item2'] },
        requiredParams
      );
    });

    it('should handle null/undefined arguments', () => {
      const mockError = {
        success: false,
        error: 'Missing required parameter: name',
        code: 'VALIDATION_ERROR',
      };

      vi.mocked(validateRequiredParams).mockReturnValue(mockError);

      const args = [null];
      const requiredParams = ['name'];

      const result = validateCustomHandlerArgs(args, requiredParams);

      expect(result.isValid).toBe(false);
      expect(result.error).toEqual(mockError);
    });
  });

  describe('validateMultipleSchemas', () => {
    it('should return valid when all schemas pass', () => {
      const schema1: ZodSchemaLike = {
        parse: vi.fn().mockReturnValue({ name: 'John' }),
      };
      const schema2: ZodSchemaLike = {
        parse: vi.fn().mockReturnValue({ age: 30 }),
      };

      const args = [{ name: 'John', age: 30 }];
      const schemas = [schema1, schema2];

      const result = validateMultipleSchemas(args, schemas, 'TestHandler');

      expect(result.isValid).toBe(true);
      expect(schema1.parse).toHaveBeenCalledWith({ name: 'John', age: 30 });
      expect(schema2.parse).toHaveBeenCalledWith({ name: 'John', age: 30 });
    });

    it('should return error when first schema fails', () => {
      const schema1: ZodSchemaLike = {
        parse: vi.fn().mockImplementation(() => {
          throw new Error('Schema 1 failed');
        }),
      };
      const schema2: ZodSchemaLike = {
        parse: vi.fn().mockReturnValue({ age: 30 }),
      };

      const mockErrorResult = {
        success: false,
        error: 'required parameters',
        code: 'VALIDATION_ERROR',
      };

      vi.mocked(createErrorResult).mockReturnValue(mockErrorResult);

      const args = [{ name: 'John', age: 30 }];
      const schemas = [schema1, schema2];

      const result = validateMultipleSchemas(args, schemas, 'TestHandler');

      expect(result.isValid).toBe(false);
      expect(result.error).toEqual(mockErrorResult);
      expect(schema1.parse).toHaveBeenCalled();
      expect(schema2.parse).not.toHaveBeenCalled(); // Should stop at first failure
    });

    it('should handle multiple arguments by treating as single array', () => {
      const mockSchema: ZodSchemaLike = {
        parse: vi.fn().mockReturnValue(['John', 30]),
      };

      const args = ['John', 30];
      const schemas = [mockSchema];

      const result = validateMultipleSchemas(args, schemas, 'TestHandler');

      expect(result.isValid).toBe(true);
      expect(mockSchema.parse).toHaveBeenCalledWith(['John', 30]);
    });

    it('should handle empty schemas array', () => {
      const args = [{ name: 'John' }];
      const schemas: ZodSchemaLike[] = [];

      const result = validateMultipleSchemas(args, schemas, 'TestHandler');

      expect(result.isValid).toBe(true);
    });

    it('should handle empty args array', () => {
      const mockSchema: ZodSchemaLike = {
        parse: vi.fn().mockReturnValue({}),
      };

      const args: any[] = [];
      const schemas = [mockSchema];

      const result = validateMultipleSchemas(args, schemas, 'TestHandler');

      expect(result.isValid).toBe(true);
      expect(mockSchema.parse).toHaveBeenCalledWith([]);
    });

    it('should propagate createErrorResult with correct context', () => {
      const mockSchema: ZodSchemaLike = {
        parse: vi.fn().mockImplementation(() => {
          throw new Error('Validation failed');
        }),
      };

      const mockErrorResult = {
        success: false,
        error: 'required parameters',
        code: 'VALIDATION_ERROR',
      };

      vi.mocked(createErrorResult).mockReturnValue(mockErrorResult);

      const args = [{ invalid: true }];
      const schemas = [mockSchema];

      const result = validateMultipleSchemas(args, schemas, 'CustomHandler');

      expect(result.isValid).toBe(false);
      expect(createErrorResult).toHaveBeenCalledWith(
        'required parameters',
        'VALIDATION_ERROR',
        'CustomHandler'
      );
    });
  });

  describe('Edge Cases', () => {
    it('should handle undefined/null inputs gracefully', () => {
      const options: ParamValidationOptions = {
        data: undefined as any,
        context: 'TestService',
      };

      vi.mocked(validateRequiredParams).mockReturnValue(null);

      const result = validateParameters(options);

      expect(result.isValid).toBe(true);
    });

    it('should handle circular references in data objects', () => {
      const circularData: any = { name: 'John' };
      circularData.self = circularData;

      const options: ParamValidationOptions = {
        data: circularData,
        context: 'TestService',
      };

      vi.mocked(validateRequiredParams).mockReturnValue(null);

      // Should not throw due to circular reference
      const result = validateParameters(options);

      expect(result.isValid).toBe(true);
    });

    it('should handle very large data objects', () => {
      const largeData: any = {};
      for (let i = 0; i < 1000; i++) {
        largeData[`field${i}`] = `value${i}`;
      }

      const options: ParamValidationOptions = {
        data: largeData,
        context: 'TestService',
      };

      vi.mocked(validateRequiredParams).mockReturnValue(null);

      const result = validateParameters(options);

      expect(result.isValid).toBe(true);
    });

    it('should handle special JavaScript values', () => {
      const specialData = {
        infinity: Infinity,
        negInfinity: -Infinity,
        nan: NaN,
        bigint: BigInt(123),
        symbol: Symbol('test'),
        date: new Date(),
        regex: /test/g,
        func: () => 'test',
      };

      const options: ParamValidationOptions = {
        data: specialData,
        context: 'TestService',
      };

      vi.mocked(validateRequiredParams).mockReturnValue(null);

      const result = validateParameters(options);

      expect(result.isValid).toBe(true);
    });
  });
});