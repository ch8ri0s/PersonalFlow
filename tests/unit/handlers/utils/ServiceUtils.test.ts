/**
 * Comprehensive tests for ServiceUtils
 * Tests all service operation functions with mocking, error handling, and edge cases
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  validateService,
  executeServiceOperation,
  executeCreateOperation,
  executeUpdateOperation,
  executeDeleteOperation,
  executeGetByIdOperation,
  executeGetAllOperation,
  type CrudService,
  type ServiceOperationContext,
  type ServiceValidationOptions,
} from '../../../../src/electron/handlers/utils/ServiceUtils';
import { ServiceResult } from '../../../../src/types/services';

// Mock dependencies
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('../../../../src/utils/modernErrorHandling', () => ({
  ErrorMigrationHelpers: {
    requireService: vi.fn(),
  },
}));

vi.mock('../../../../src/utils/ipcErrorHandler', () => ({
  createSuccessResult: vi.fn(),
  createErrorResult: vi.fn(),
  IpcErrorCode: {
    SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
    INTERNAL_ERROR: 'INTERNAL_ERROR',
    NOT_FOUND: 'NOT_FOUND',
  },
}));

// Import mocked functions for assertions
import { logger } from '../../../../src/utils/logger';
import { ErrorMigrationHelpers } from '../../../../src/utils/modernErrorHandling';
import { createSuccessResult, createErrorResult } from '../../../../src/utils/ipcErrorHandler';

describe('ServiceUtils', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('validateService', () => {
    it('should return null for valid service with required method', () => {
      const mockService = {
        create: vi.fn(),
        update: vi.fn(),
      };

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue(mockService);

      const options: ServiceValidationOptions = {
        service: mockService,
        serviceName: 'ContactService',
        operation: 'create',
        requiredMethod: 'create',
      };

      const result = validateService(options);

      expect(result).toBeNull();
      expect(ErrorMigrationHelpers.requireService).toHaveBeenCalledWith(
        mockService,
        'ContactService',
        { service: 'UnifiedHandlerFactory', operation: 'create' }
      );
    });

    it('should return error result for missing service', () => {
      const mockErrorResult = {
        success: false,
        error: 'ContactService not available',
        code: 'SERVICE_UNAVAILABLE',
      };

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue({
        error: 'ContactService not available',
      });

      vi.mocked(createErrorResult).mockReturnValue(mockErrorResult);

      const options: ServiceValidationOptions = {
        service: null,
        serviceName: 'ContactService',
        operation: 'create',
        requiredMethod: 'create',
      };

      const result = validateService(options);

      expect(result).toEqual(mockErrorResult);
      expect(createErrorResult).toHaveBeenCalledWith(
        'ContactService not available',
        'SERVICE_UNAVAILABLE',
        'create'
      );
    });

    it('should return error result for service without required method', () => {
      const mockService = {
        getAll: vi.fn(),
        // missing 'create' method
      };

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue({
        error: 'Method create not found on ContactService',
      });

      vi.mocked(createErrorResult).mockReturnValue({
        success: false,
        error: 'Method create not found on ContactService',
        code: 'SERVICE_UNAVAILABLE',
      });

      const options: ServiceValidationOptions = {
        service: mockService,
        serviceName: 'ContactService',
        operation: 'create',
        requiredMethod: 'create',
      };

      const result = validateService(options);

      expect(result).toEqual({
        success: false,
        error: 'Method create not found on ContactService',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should handle undefined service gracefully', () => {
      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue({
        error: 'Service is undefined',
      });

      vi.mocked(createErrorResult).mockReturnValue({
        success: false,
        error: 'Service is undefined',
        code: 'SERVICE_UNAVAILABLE',
      });

      const options: ServiceValidationOptions = {
        service: undefined as any,
        serviceName: 'ContactService',
        operation: 'create',
        requiredMethod: 'create',
      };

      const result = validateService(options);

      expect(result).toEqual({
        success: false,
        error: 'Service is undefined',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('executeServiceOperation', () => {
    it('should execute operation successfully and return result', async () => {
      const mockResult: ServiceResult<any> = {
        success: true,
        data: { id: '123', name: 'John' },
      };

      const mockOperation = vi.fn().mockResolvedValue(mockResult);
      const context: ServiceOperationContext = {
        entityName: 'Contact',
        operation: 'create',
        data: { name: 'John' },
      };

      const result = await executeServiceOperation(mockOperation, context);

      expect(result).toEqual(mockResult);
      expect(mockOperation).toHaveBeenCalled();
      expect(logger.debug).toHaveBeenCalledWith('Executing create for Contact', {
        data: { name: 'John' },
      });
    });

    it('should handle operation that throws error', async () => {
      const mockError = new Error('Database connection failed');
      const mockOperation = vi.fn().mockRejectedValue(mockError);

      const mockErrorResult = {
        success: false,
        error: 'Database connection failed',
        code: 'INTERNAL_ERROR',
      };

      vi.mocked(createErrorResult).mockReturnValue(mockErrorResult);

      const context: ServiceOperationContext = {
        entityName: 'Contact',
        operation: 'create',
        data: { name: 'John' },
      };

      const result = await executeServiceOperation(mockOperation, context);

      expect(result).toEqual(mockErrorResult);
      expect(logger.error).toHaveBeenCalledWith('Contact create failed:', {
        error: 'Database connection failed',
        data: { name: 'John' },
      });
      expect(createErrorResult).toHaveBeenCalledWith(
        'Database connection failed',
        'INTERNAL_ERROR',
        'Contact create'
      );
    });

    it('should handle non-Error objects thrown', async () => {
      const mockError = 'String error message';
      const mockOperation = vi.fn().mockRejectedValue(mockError);

      const mockErrorResult = {
        success: false,
        error: 'Unknown error',
        code: 'INTERNAL_ERROR',
      };

      vi.mocked(createErrorResult).mockReturnValue(mockErrorResult);

      const context: ServiceOperationContext = {
        entityName: 'Contact',
        operation: 'update',
        id: '123',
      };

      const result = await executeServiceOperation(mockOperation, context);

      expect(result).toEqual(mockErrorResult);
      expect(createErrorResult).toHaveBeenCalledWith(
        'Unknown error',
        'INTERNAL_ERROR',
        'Contact update'
      );
    });

    it('should log with id when provided in context', async () => {
      const mockResult: ServiceResult<any> = { success: true, data: {} };
      const mockOperation = vi.fn().mockResolvedValue(mockResult);

      const context: ServiceOperationContext = {
        entityName: 'Contact',
        operation: 'delete',
        id: '123',
      };

      await executeServiceOperation(mockOperation, context);

      expect(logger.debug).toHaveBeenCalledWith('Executing delete for Contact', {
        id: '123',
      });
    });

    it('should log with both data and id when provided', async () => {
      const mockResult: ServiceResult<any> = { success: true, data: {} };
      const mockOperation = vi.fn().mockResolvedValue(mockResult);

      const context: ServiceOperationContext = {
        entityName: 'Contact',
        operation: 'update',
        data: { name: 'Jane' },
        id: '123',
      };

      await executeServiceOperation(mockOperation, context);

      expect(logger.debug).toHaveBeenCalledWith('Executing update for Contact', {
        data: { name: 'Jane' },
        id: '123',
      });
    });
  });

  describe('executeCreateOperation', () => {
    let mockService: CrudService<any>;
    let context: ServiceOperationContext;

    beforeEach(() => {
      mockService = {
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
        getById: vi.fn(),
        getAll: vi.fn(),
      };

      context = {
        entityName: 'Contact',
        operation: 'create',
      };
    });

    it('should validate service and execute create operation successfully', async () => {
      const mockData = { firstName: 'John', lastName: 'Doe' };
      const mockResult: ServiceResult<any> = {
        success: true,
        data: { id: '123', ...mockData },
      };

      // Service validation passes
      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue(mockService);

      // Service operation succeeds
      vi.mocked(mockService.create).mockResolvedValue(mockResult);

      const result = await executeCreateOperation(mockService, mockData, context);

      expect(result).toEqual(mockResult);
      expect(mockService.create).toHaveBeenCalledWith(mockData);
    });

    it('should return validation error if service is invalid', async () => {
      const mockErrorResult = {
        success: false,
        error: 'ContactService not available',
        code: 'SERVICE_UNAVAILABLE',
      };

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue({
        error: 'ContactService not available',
      });

      vi.mocked(createErrorResult).mockReturnValue(mockErrorResult);

      const result = await executeCreateOperation(mockService, {}, context);

      expect(result).toEqual(mockErrorResult);
      expect(mockService.create).not.toHaveBeenCalled();
    });

    it('should handle service operation failure', async () => {
      const mockError = new Error('Validation failed');

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue(mockService);
      vi.mocked(mockService.create).mockRejectedValue(mockError);

      const mockErrorResult = {
        success: false,
        error: 'Validation failed',
        code: 'INTERNAL_ERROR',
      };

      vi.mocked(createErrorResult).mockReturnValue(mockErrorResult);

      const result = await executeCreateOperation(mockService, {}, context);

      expect(result).toEqual(mockErrorResult);
    });

    it('should pass data to context for logging', async () => {
      const mockData = { name: 'John' };

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue(mockService);
      vi.mocked(mockService.create).mockResolvedValue({ success: true, data: mockData });

      await executeCreateOperation(mockService, mockData, context);

      expect(logger.debug).toHaveBeenCalledWith('Executing create for Contact', {
        data: mockData,
      });
    });
  });

  describe('executeUpdateOperation', () => {
    let mockService: CrudService<any>;
    let context: ServiceOperationContext;

    beforeEach(() => {
      mockService = {
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
        getById: vi.fn(),
        getAll: vi.fn(),
      };

      context = {
        entityName: 'Contact',
        operation: 'update',
      };
    });

    it('should execute update operation successfully', async () => {
      const mockId = '123';
      const mockData = { firstName: 'Jane' };
      const mockResult: ServiceResult<any> = {
        success: true,
        data: { id: mockId, ...mockData },
      };

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue(mockService);
      vi.mocked(mockService.update).mockResolvedValue(mockResult);

      const result = await executeUpdateOperation(mockService, mockId, mockData, context);

      expect(result).toEqual(mockResult);
      expect(mockService.update).toHaveBeenCalledWith(mockId, mockData);
    });

    it('should return validation error if service lacks update method', async () => {
      const invalidService = { create: vi.fn() }; // missing update method

      const mockErrorResult = {
        success: false,
        error: 'Method update not found',
        code: 'SERVICE_UNAVAILABLE',
      };

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue({
        error: 'Method update not found',
      });

      vi.mocked(createErrorResult).mockReturnValue(mockErrorResult);

      const result = await executeUpdateOperation(
        invalidService as any,
        '123',
        {},
        context
      );

      expect(result).toEqual(mockErrorResult);
    });

    it('should pass both id and data to context for logging', async () => {
      const mockId = '123';
      const mockData = { name: 'Jane' };

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue(mockService);
      vi.mocked(mockService.update).mockResolvedValue({ success: true, data: {} });

      await executeUpdateOperation(mockService, mockId, mockData, context);

      expect(logger.debug).toHaveBeenCalledWith('Executing update for Contact', {
        data: mockData,
        id: mockId,
      });
    });
  });

  describe('executeDeleteOperation', () => {
    let mockService: CrudService<any>;
    let context: ServiceOperationContext;

    beforeEach(() => {
      mockService = {
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
        getById: vi.fn(),
        getAll: vi.fn(),
      };

      context = {
        entityName: 'Contact',
        operation: 'delete',
      };
    });

    it('should execute delete operation successfully', async () => {
      const mockId = '123';
      const mockResult: ServiceResult<boolean> = {
        success: true,
        data: true,
      };

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue(mockService);
      vi.mocked(mockService.delete).mockResolvedValue(mockResult);

      const result = await executeDeleteOperation(mockService, mockId, context);

      expect(result).toEqual(mockResult);
      expect(mockService.delete).toHaveBeenCalledWith(mockId);
    });

    it('should return validation error if service lacks delete method', async () => {
      const mockErrorResult = {
        success: false,
        error: 'Method delete not found',
        code: 'SERVICE_UNAVAILABLE',
      };

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue({
        error: 'Method delete not found',
      });

      vi.mocked(createErrorResult).mockReturnValue(mockErrorResult);

      const result = await executeDeleteOperation(mockService, '123', context);

      expect(result).toEqual(mockErrorResult);
    });

    it('should pass only id to context for logging', async () => {
      const mockId = '123';

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue(mockService);
      vi.mocked(mockService.delete).mockResolvedValue({ success: true, data: true });

      await executeDeleteOperation(mockService, mockId, context);

      expect(logger.debug).toHaveBeenCalledWith('Executing delete for Contact', {
        id: mockId,
      });
    });
  });

  describe('executeGetByIdOperation', () => {
    let mockService: CrudService<any>;
    let context: ServiceOperationContext;

    beforeEach(() => {
      mockService = {
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
        getById: vi.fn(),
        getAll: vi.fn(),
      };

      context = {
        entityName: 'Contact',
        operation: 'getById',
      };
    });

    it('should execute getById operation successfully with ServiceResult', async () => {
      const mockId = '123';
      const mockData = { id: mockId, name: 'John' };
      const mockResult: ServiceResult<any> = {
        success: true,
        data: mockData,
      };

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue(mockService);
      vi.mocked(mockService.getById).mockResolvedValue(mockResult);

      const result = await executeGetByIdOperation(mockService, mockId, context);

      expect(result).toEqual(mockResult);
      expect(mockService.getById).toHaveBeenCalledWith(mockId);
      expect(logger.debug).toHaveBeenCalledWith('Getting Contact by ID:', { id: mockId });
    });

    it('should handle service returning raw data (non-ServiceResult)', async () => {
      const mockId = '123';
      const mockData = { id: mockId, name: 'John' };

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue(mockService);
      vi.mocked(mockService.getById).mockResolvedValue(mockData as any); // Raw data

      const mockSuccessResult = {
        success: true,
        data: mockData,
      };

      vi.mocked(createSuccessResult).mockReturnValue(mockSuccessResult);

      const result = await executeGetByIdOperation(mockService, mockId, context);

      expect(result).toEqual(mockSuccessResult);
      expect(createSuccessResult).toHaveBeenCalledWith(mockData);
    });

    it('should return not found error when service returns null', async () => {
      const mockId = '999';

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue(mockService);
      vi.mocked(mockService.getById).mockResolvedValue(null);

      const mockNotFoundResult = {
        success: false,
        error: 'Contact not found',
        code: 'NOT_FOUND',
      };

      vi.mocked(createErrorResult).mockReturnValue(mockNotFoundResult);

      const result = await executeGetByIdOperation(mockService, mockId, context);

      expect(result).toEqual(mockNotFoundResult);
      expect(createErrorResult).toHaveBeenCalledWith(
        'Contact not found',
        'NOT_FOUND',
        'Get Contact'
      );
    });

    it('should handle service operation throwing error', async () => {
      const mockId = '123';
      const mockError = new Error('Database error');

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue(mockService);
      vi.mocked(mockService.getById).mockRejectedValue(mockError);

      const mockErrorResult = {
        success: false,
        error: 'Database error',
        code: 'INTERNAL_ERROR',
      };

      vi.mocked(createErrorResult).mockReturnValue(mockErrorResult);

      const result = await executeGetByIdOperation(mockService, mockId, context);

      expect(result).toEqual(mockErrorResult);
      expect(logger.error).toHaveBeenCalledWith('Contact get by ID failed:', {
        error: 'Database error',
        id: mockId,
      });
    });

    it('should return validation error if service lacks getById method', async () => {
      const mockErrorResult = {
        success: false,
        error: 'Method getById not found',
        code: 'SERVICE_UNAVAILABLE',
      };

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue({
        error: 'Method getById not found',
      });

      vi.mocked(createErrorResult).mockReturnValue(mockErrorResult);

      const result = await executeGetByIdOperation(mockService, '123', context);

      expect(result).toEqual(mockErrorResult);
    });
  });

  describe('executeGetAllOperation', () => {
    let mockService: CrudService<any>;
    let context: ServiceOperationContext;

    beforeEach(() => {
      mockService = {
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
        getById: vi.fn(),
        getAll: vi.fn(),
      };

      context = {
        entityName: 'Contact',
        operation: 'getAll',
      };
    });

    it('should execute getAll operation successfully with ServiceResult', async () => {
      const mockFilters = { status: 'active' };
      const mockData = [
        { id: '1', name: 'John' },
        { id: '2', name: 'Jane' },
      ];
      const mockResult: ServiceResult<any[]> = {
        success: true,
        data: mockData,
      };

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue(mockService);
      vi.mocked(mockService.getAll).mockResolvedValue(mockResult);

      const result = await executeGetAllOperation(mockService, mockFilters, context);

      expect(result).toEqual(mockResult);
      expect(mockService.getAll).toHaveBeenCalledWith(mockFilters);
      expect(logger.debug).toHaveBeenCalledWith('Getting all Contacts:', {
        filters: mockFilters,
      });
    });

    it('should handle service returning raw array (non-ServiceResult)', async () => {
      const mockFilters = {};
      const mockData = [{ id: '1', name: 'John' }];

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue(mockService);
      vi.mocked(mockService.getAll).mockResolvedValue(mockData as any); // Raw array

      const mockSuccessResult = {
        success: true,
        data: mockData,
      };

      vi.mocked(createSuccessResult).mockReturnValue(mockSuccessResult);

      const result = await executeGetAllOperation(mockService, mockFilters, context);

      expect(result).toEqual(mockSuccessResult);
      expect(createSuccessResult).toHaveBeenCalledWith(mockData);
    });

    it('should handle service returning non-array result', async () => {
      const mockFilters = {};

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue(mockService);
      vi.mocked(mockService.getAll).mockResolvedValue('invalid result' as any);

      const mockSuccessResult = {
        success: true,
        data: [],
      };

      vi.mocked(createSuccessResult).mockReturnValue(mockSuccessResult);

      const result = await executeGetAllOperation(mockService, mockFilters, context);

      expect(result).toEqual(mockSuccessResult);
      expect(createSuccessResult).toHaveBeenCalledWith([]);
    });

    it('should handle service operation throwing error', async () => {
      const mockFilters = { invalid: true };
      const mockError = new Error('Invalid filter');

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue(mockService);
      vi.mocked(mockService.getAll).mockRejectedValue(mockError);

      const mockErrorResult = {
        success: false,
        error: 'Invalid filter',
        code: 'INTERNAL_ERROR',
      };

      vi.mocked(createErrorResult).mockReturnValue(mockErrorResult);

      const result = await executeGetAllOperation(mockService, mockFilters, context);

      expect(result).toEqual(mockErrorResult);
      expect(logger.error).toHaveBeenCalledWith('Contact get all failed:', {
        error: 'Invalid filter',
        filters: mockFilters,
      });
    });

    it('should return validation error if service lacks getAll method', async () => {
      const mockErrorResult = {
        success: false,
        error: 'Method getAll not found',
        code: 'SERVICE_UNAVAILABLE',
      };

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue({
        error: 'Method getAll not found',
      });

      vi.mocked(createErrorResult).mockReturnValue(mockErrorResult);

      const result = await executeGetAllOperation(mockService, {}, context);

      expect(result).toEqual(mockErrorResult);
    });
  });

  describe('Edge Cases', () => {
    it('should handle service method returning undefined', async () => {
      const mockService = {
        getById: vi.fn().mockResolvedValue(undefined),
      } as any;

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue(mockService);

      const mockNotFoundResult = {
        success: false,
        error: 'Contact not found',
        code: 'NOT_FOUND',
      };

      vi.mocked(createErrorResult).mockReturnValue(mockNotFoundResult);

      const context = { entityName: 'Contact', operation: 'getById' };
      const result = await executeGetByIdOperation(mockService, '123', context);

      expect(result).toEqual(mockNotFoundResult);
    });

    it('should handle service method returning Promise rejection with non-Error', async () => {
      const mockService = { create: vi.fn() } as any;
      vi.mocked(mockService.create).mockRejectedValue('String rejection');

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue(mockService);

      const mockErrorResult = {
        success: false,
        error: 'Unknown error',
        code: 'INTERNAL_ERROR',
      };

      vi.mocked(createErrorResult).mockReturnValue(mockErrorResult);

      const context = { entityName: 'Contact', operation: 'create' };
      const result = await executeCreateOperation(mockService, {}, context);

      expect(result).toEqual(mockErrorResult);
    });

    it('should handle null context data gracefully', async () => {
      const mockService = { create: vi.fn() } as any;
      vi.mocked(mockService.create).mockResolvedValue({ success: true, data: {} });

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue(mockService);

      const context: ServiceOperationContext = {
        entityName: 'Contact',
        operation: 'create',
        data: null,
      };

      const result = await executeCreateOperation(mockService, null, context);

      expect(logger.debug).toHaveBeenCalledWith('Executing create for Contact', {
        data: null,
      });
    });

    it('should handle very large data objects', async () => {
      const largeData: any = {};
      for (let i = 0; i < 1000; i++) {
        largeData[`field${i}`] = `value${i}`;
      }

      const mockService = { create: vi.fn() } as any;
      vi.mocked(mockService.create).mockResolvedValue({ success: true, data: largeData });

      vi.mocked(ErrorMigrationHelpers.requireService).mockReturnValue(mockService);

      const context = { entityName: 'Contact', operation: 'create' };
      const result = await executeCreateOperation(mockService, largeData, context);

      expect(result.success).toBe(true);
      expect(mockService.create).toHaveBeenCalledWith(largeData);
    });
  });
});