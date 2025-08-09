import { jest } from '@jest/globals';
import { IpcMain, IpcMainInvokeEvent } from 'electron';
import {
  HandlerFactory,
  CrudService,
  EntityConfig,
} from '../../../src/electron/handlers/HandlerFactory';
import { ServiceResult } from '../../../src/types/services';

// Mock dependencies
jest.mock('../../../src/utils/logger');
jest.mock('../../../src/utils/ipcErrorHandler', () => ({
  withErrorHandling: jest.fn((handler, options) => handler),
  withServiceCall: jest.fn((serviceName, service, operation, options) =>
    operation()
  ),
  validateRequiredParams: jest.fn(() => null),
  validateParamTypes: jest.fn(() => null),
  createSuccessResult: jest.fn((data) => ({ success: true, data })),
  createErrorResult: jest.fn((error, code, context) => ({
    success: false,
    error,
    code,
    context,
  })),
  IpcErrorCode: {
    VALIDATION_ERROR: 'VALIDATION_ERROR',
    NOT_FOUND: 'NOT_FOUND',
  },
}));

describe('HandlerFactory', () => {
  let mockIpcMain: jest.Mocked<IpcMain>;
  let mockService: jest.Mocked<CrudService<any>>;
  let mockEvent: IpcMainInvokeEvent;

  beforeEach(() => {
    // Create mock IpcMain
    mockIpcMain = {
      handle: jest.fn(),
      removeHandler: jest.fn(),
    } as any;

    // Create mock service
    mockService = {
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      getById: jest.fn(),
      getAll: jest.fn(),
    };

    // Create mock event
    mockEvent = {} as IpcMainInvokeEvent;

    // Clear all mocks
    jest.clearAllMocks();
  });

  describe('createCrudHandlers', () => {
    const testConfig: EntityConfig = {
      entityName: 'TestEntity',
      eventPrefix: 'test',
      requiredCreateFields: ['name'],
      validateCreate: jest.fn(() => true),
      validateUpdate: jest.fn(() => true),
    };

    test('should register all CRUD handlers', () => {
      const events = HandlerFactory.createCrudHandlers(
        mockIpcMain,
        mockService,
        testConfig
      );

      expect(events).toHaveLength(5);
      expect(events).toContain('test:create');
      expect(events).toContain('test:update');
      expect(events).toContain('test:delete');
      expect(events).toContain('test:getById');
      expect(events).toContain('test:getAll');

      expect(mockIpcMain.handle).toHaveBeenCalledTimes(5);
    });

    test('should handle CREATE operation successfully', async () => {
      const testData = { name: 'Test Item' };
      const expectedResult: ServiceResult<any> = {
        success: true,
        data: { id: 'test-id', ...testData },
      };

      mockService.create.mockResolvedValue(expectedResult);

      HandlerFactory.createCrudHandlers(mockIpcMain, mockService, testConfig);

      // Get the create handler
      const createHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'test:create'
      )?.[1];
      expect(createHandler).toBeDefined();

      if (createHandler) {
        const result = await createHandler(mockEvent, testData);
        expect(mockService.create).toHaveBeenCalledWith(testData);
        expect(result).toEqual(expectedResult);
      }
    });

    test('should handle UPDATE operation successfully', async () => {
      const testId = 'test-id';
      const testData = { name: 'Updated Name' };
      const expectedResult: ServiceResult<any> = {
        success: true,
        data: { id: testId, ...testData },
      };

      mockService.update.mockResolvedValue(expectedResult);

      HandlerFactory.createCrudHandlers(mockIpcMain, mockService, testConfig);

      // Get the update handler
      const updateHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'test:update'
      )?.[1];
      expect(updateHandler).toBeDefined();

      if (updateHandler) {
        const result = await updateHandler(mockEvent, testId, testData);
        expect(mockService.update).toHaveBeenCalledWith(testId, testData);
        expect(result).toEqual(expectedResult);
      }
    });

    test('should handle DELETE operation successfully', async () => {
      const testId = 'test-id';
      const expectedResult: ServiceResult<boolean> = {
        success: true,
        data: true,
      };

      mockService.delete.mockResolvedValue(expectedResult);

      HandlerFactory.createCrudHandlers(mockIpcMain, mockService, testConfig);

      // Get the delete handler
      const deleteHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'test:delete'
      )?.[1];
      expect(deleteHandler).toBeDefined();

      if (deleteHandler) {
        const result = await deleteHandler(mockEvent, testId);
        expect(mockService.delete).toHaveBeenCalledWith(testId);
        expect(result).toEqual(expectedResult);
      }
    });

    test('should handle GET_BY_ID operation successfully', async () => {
      const testId = 'test-id';
      const expectedData = { id: testId, name: 'Test Item' };

      mockService.getById.mockResolvedValue(expectedData);

      HandlerFactory.createCrudHandlers(mockIpcMain, mockService, testConfig);

      // Get the getById handler
      const getByIdHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'test:getById'
      )?.[1];
      expect(getByIdHandler).toBeDefined();

      if (getByIdHandler) {
        const result = await getByIdHandler(mockEvent, testId);
        expect(mockService.getById).toHaveBeenCalledWith(testId);
        // Should wrap result in ServiceResult format
        expect(result).toEqual({ success: true, data: expectedData });
      }
    });

    test('should handle GET_BY_ID when item not found', async () => {
      const testId = 'nonexistent-id';

      mockService.getById.mockResolvedValue(null);

      HandlerFactory.createCrudHandlers(mockIpcMain, mockService, testConfig);

      // Get the getById handler
      const getByIdHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'test:getById'
      )?.[1];
      expect(getByIdHandler).toBeDefined();

      if (getByIdHandler) {
        const result = await getByIdHandler(mockEvent, testId);
        expect(mockService.getById).toHaveBeenCalledWith(testId);
        expect(result).toEqual({
          success: false,
          error: 'TestEntity not found',
          code: 'NOT_FOUND',
          context: 'Get TestEntity',
        });
      }
    });

    test('should handle GET_ALL operation successfully', async () => {
      const expectedData = [
        { id: '1', name: 'Item 1' },
        { id: '2', name: 'Item 2' },
      ];
      const filters = { active: true };

      mockService.getAll.mockResolvedValue(expectedData);

      HandlerFactory.createCrudHandlers(mockIpcMain, mockService, testConfig);

      // Get the getAll handler
      const getAllHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'test:getAll'
      )?.[1];
      expect(getAllHandler).toBeDefined();

      if (getAllHandler) {
        const result = await getAllHandler(mockEvent, filters);
        expect(mockService.getAll).toHaveBeenCalledWith(filters);
        expect(result).toEqual({ success: true, data: expectedData });
      }
    });

    test('should handle validation errors in CREATE', async () => {
      const invalidData = {}; // Missing required name field

      // Mock validation to fail
      (testConfig.validateCreate as jest.Mock).mockReturnValue(false);

      HandlerFactory.createCrudHandlers(mockIpcMain, mockService, testConfig);

      // Get the create handler
      const createHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'test:create'
      )?.[1];
      expect(createHandler).toBeDefined();

      if (createHandler) {
        const result = await createHandler(mockEvent, invalidData);
        expect(mockService.create).not.toHaveBeenCalled();
        expect(result).toEqual({
          success: false,
          error: 'Invalid TestEntity data',
          code: 'VALIDATION_ERROR',
          context: 'TestEntity Creation',
        });
      }
    });
  });

  describe('createCustomHandler', () => {
    test('should register custom handler successfully', () => {
      const eventName = 'test:custom';
      const mockHandler = jest.fn().mockResolvedValue('success');
      const options = {
        context: 'Test Context',
        operation: 'Test Operation',
      };

      const registeredEvent = HandlerFactory.createCustomHandler(
        mockIpcMain,
        eventName,
        mockHandler,
        options
      );

      expect(registeredEvent).toBe(eventName);
      expect(mockIpcMain.handle).toHaveBeenCalledWith(
        eventName,
        expect.any(Function)
      );
    });

    test('should execute custom handler successfully', async () => {
      const eventName = 'test:custom';
      const testData = 'test-input';
      const expectedResult = 'test-output';
      const mockHandler = jest.fn().mockResolvedValue(expectedResult);
      const options = {
        context: 'Test Context',
        operation: 'Test Operation',
      };

      HandlerFactory.createCustomHandler(
        mockIpcMain,
        eventName,
        mockHandler,
        options
      );

      // Get the registered handler
      const registeredHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === eventName
      )?.[1];
      expect(registeredHandler).toBeDefined();

      if (registeredHandler) {
        const result = await registeredHandler(mockEvent, testData);
        expect(mockHandler).toHaveBeenCalledWith(testData);
        expect(result).toEqual({ success: true, data: expectedResult });
      }
    });

    test('should handle ServiceResult return values', async () => {
      const eventName = 'test:custom';
      const serviceResult: ServiceResult<string> = {
        success: true,
        data: 'test-result',
      };
      const mockHandler = jest.fn().mockResolvedValue(serviceResult);
      const options = {
        context: 'Test Context',
        operation: 'Test Operation',
      };

      HandlerFactory.createCustomHandler(
        mockIpcMain,
        eventName,
        mockHandler,
        options
      );

      // Get the registered handler
      const registeredHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === eventName
      )?.[1];
      expect(registeredHandler).toBeDefined();

      if (registeredHandler) {
        const result = await registeredHandler(mockEvent, 'input');
        expect(result).toEqual(serviceResult);
      }
    });
  });

  describe('createTagHandlers', () => {
    const testConfig: EntityConfig = {
      entityName: 'TestEntity',
      eventPrefix: 'test',
    };

    test('should register tag handlers when service methods exist', () => {
      const mockServiceWithTags = {
        ...mockService,
        addTag: jest.fn(),
        removeTag: jest.fn(),
        getTags: jest.fn(),
        updateTags: jest.fn(),
      };

      const events = HandlerFactory.createTagHandlers(
        mockIpcMain,
        mockServiceWithTags,
        testConfig
      );

      expect(events).toContain('test:addTag');
      expect(events).toContain('test:removeTag');
      expect(events).toContain('test:getTags');
      expect(events).toContain('test:updateTags');
    });

    test('should handle missing tag methods gracefully', () => {
      const events = HandlerFactory.createTagHandlers(
        mockIpcMain,
        mockService,
        testConfig
      );

      expect(events).toHaveLength(0);
    });

    test('should register getContactTags as fallback for getTags', () => {
      const mockServiceWithContactTags = {
        ...mockService,
        getContactTags: jest.fn(),
      };

      const events = HandlerFactory.createTagHandlers(
        mockIpcMain,
        mockServiceWithContactTags,
        testConfig
      );

      expect(events).toContain('test:getTags');
    });
  });

  describe('createSearchHandler', () => {
    const testConfig: EntityConfig = {
      entityName: 'TestEntity',
      eventPrefix: 'test',
    };

    test('should register search handler when service method exists', () => {
      const mockServiceWithSearch = {
        ...mockService,
        search: jest.fn(),
      };

      const events = HandlerFactory.createSearchHandler(
        mockIpcMain,
        mockServiceWithSearch,
        testConfig
      );

      expect(events).toContain('test:search');
      expect(events).toHaveLength(1);
    });

    test('should handle missing search method gracefully', () => {
      const events = HandlerFactory.createSearchHandler(
        mockIpcMain,
        mockService,
        testConfig
      );

      expect(events).toHaveLength(0);
    });
  });
});

describe('Contact Handler Factory (via UnifiedHandlerFactory)', () => {
  let mockIpcMain: jest.Mocked<IpcMain>;
  let mockContactService: any;
  let mockEvent: IpcMainInvokeEvent;

  beforeEach(() => {
    mockIpcMain = {
      handle: jest.fn(),
      removeHandler: jest.fn(),
    } as any;

    mockContactService = {
      addContactMethod: jest.fn(),
      getContactMethods: jest.fn(),
      addContactAddress: jest.fn(),
      updateLastContacted: jest.fn(),
    };

    mockEvent = {} as IpcMainInvokeEvent;
    jest.clearAllMocks();
  });

  describe('createContactSpecificHandlers', () => {
    test('should register contact-specific handlers', () => {
      const events = HandlerFactory.createContactSpecificHandlers(
        mockIpcMain,
        mockContactService,
        'contact'
      );

      expect(events).toContain('contact:addContactMethod');
      expect(events).toContain('contact:getContactMethods');
      expect(events).toContain('contact:addContactAddress');
      expect(events).toContain('contact:updateLastContacted');
    });

    test('should handle missing contact methods gracefully', () => {
      const emptyService = {};

      const events = HandlerFactory.createContactSpecificHandlers(
        mockIpcMain,
        emptyService,
        'contact'
      );

      expect(events).toHaveLength(0);
    });

    test('should execute addContactMethod handler', async () => {
      const contactId = 'contact-123';
      const methodData = { type: 'email', value: 'test@example.com' };
      const expectedResult = { success: true, data: 'method-id' };

      mockContactService.addContactMethod.mockResolvedValue(expectedResult);

      HandlerFactory.createContactSpecificHandlers(
        mockIpcMain,
        mockContactService,
        'contact'
      );

      // Get the addContactMethod handler
      const handler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'contact:addContactMethod'
      )?.[1];

      expect(handler).toBeDefined();

      if (handler) {
        const result = await handler(mockEvent, contactId, methodData);
        expect(mockContactService.addContactMethod).toHaveBeenCalledWith(
          contactId,
          methodData
        );
        expect(result).toEqual(expectedResult);
      }
    });

    test('should execute getContactMethods handler', async () => {
      const contactId = 'contact-123';
      const methodType = 'email';
      const expectedResult = {
        success: true,
        data: [{ id: '1', type: 'email', value: 'test@example.com' }],
      };

      mockContactService.getContactMethods.mockResolvedValue(expectedResult);

      HandlerFactory.createContactSpecificHandlers(
        mockIpcMain,
        mockContactService,
        'contact'
      );

      // Get the getContactMethods handler
      const handler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'contact:getContactMethods'
      )?.[1];

      expect(handler).toBeDefined();

      if (handler) {
        const result = await handler(mockEvent, contactId, methodType);
        expect(mockContactService.getContactMethods).toHaveBeenCalledWith(
          contactId,
          methodType
        );
        expect(result).toEqual(expectedResult);
      }
    });

    test('should execute updateLastContacted handler', async () => {
      const contactId = 'contact-123';
      const date = '2023-06-23T10:00:00Z';
      const expectedResult = { success: true, data: true };

      mockContactService.updateLastContacted.mockResolvedValue(expectedResult);

      HandlerFactory.createContactSpecificHandlers(
        mockIpcMain,
        mockContactService,
        'contact'
      );

      // Get the updateLastContacted handler
      const handler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'contact:updateLastContacted'
      )?.[1];

      expect(handler).toBeDefined();

      if (handler) {
        const result = await handler(mockEvent, contactId, date);
        expect(mockContactService.updateLastContacted).toHaveBeenCalledWith(
          contactId,
          date
        );
        expect(result).toEqual(expectedResult);
      }
    });
  });
});
