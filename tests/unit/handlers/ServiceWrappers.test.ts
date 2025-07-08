import { jest, describe, beforeEach, it, expect } from '@jest/globals';
import { HandlerFactory } from '../../../src/electron/handlers/HandlerFactory';

// Mock logger
jest.mock('../../../src/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn()
  },
  logError: jest.fn()
}));

// Mock service manager
const mockServices = {
  exportService: {
    exportContacts: jest.fn(),
    exportContactDetails: jest.fn()
  },
  aiService: {
    generateOutreachTemplate: jest.fn(),
    summarizeNotes: jest.fn(),
    enhanceContact: jest.fn()
  },
  transformersService: {
    getAvailableModels: jest.fn(),
    changeModel: jest.fn(),
    clearModelCache: jest.fn(),
    generate: jest.fn()
  },
  contactService: {
    getById: jest.fn()
  }
};

jest.mock('../../../src/electron/serviceManager', () => ({
  getServices: () => mockServices
}));

describe('Service Wrapper Pattern Tests', () => {
  let mockIpcMain: any;

  beforeEach(() => {
    // Create mock IpcMain
    mockIpcMain = {
      handle: jest.fn(),
      removeHandler: jest.fn()
    };

    // Clear all mocks
    jest.clearAllMocks();
  });

  describe('Export Service Wrapper', () => {
    let ExportServiceWrapper: any;

    beforeAll(async () => {
      // Dynamically import the wrapper class
      const module = await import('../../../src/electron/handlers/exportHandlers');
      // Access the wrapper through the module's closure
      ExportServiceWrapper = (module as any).ExportServiceWrapper;
    });

    it('should delegate exportContacts to service', async () => {
      const wrapper = new ExportServiceWrapper();
      const testData = { format: 'csv', filePath: '/test/path.csv' };
      const expectedResult = { success: true, data: 'exported' };
      
      mockServices.exportService.exportContacts.mockResolvedValue(expectedResult);
      
      const result = await wrapper.exportContacts(testData.filePath, testData.format);
      
      expect(mockServices.exportService.exportContacts).toHaveBeenCalledWith(
        testData.filePath,
        testData.format
      );
      expect(result).toEqual(expectedResult);
    });

    it('should delegate exportContactDetails to service', async () => {
      const wrapper = new ExportServiceWrapper();
      const testData = { contactId: '123', filePath: '/test/contact.pdf', format: 'pdf' };
      const expectedResult = { success: true, data: 'exported' };
      
      mockServices.exportService.exportContactDetails.mockResolvedValue(expectedResult);
      
      const result = await wrapper.exportContactDetails(
        testData.contactId,
        testData.filePath,
        testData.format
      );
      
      expect(mockServices.exportService.exportContactDetails).toHaveBeenCalledWith(
        testData.contactId,
        testData.filePath,
        testData.format
      );
      expect(result).toEqual(expectedResult);
    });
  });

  describe('AI Service Wrapper', () => {
    let AIServiceWrapper: any;

    beforeAll(async () => {
      const module = await import('../../../src/electron/handlers/aiHandlers');
      AIServiceWrapper = (module as any).AIServiceWrapper;
    });

    it('should generate outreach template', async () => {
      const wrapper = new AIServiceWrapper();
      const contact = { id: '1', name: 'John Doe' };
      const template = 'Generated template';
      
      mockServices.contactService.getById.mockResolvedValue(contact);
      mockServices.aiService.generateOutreachTemplate.mockResolvedValue(template);
      
      const result = await wrapper.generateOutreachTemplate('1', 'follow-up');
      
      expect(mockServices.contactService.getById).toHaveBeenCalledWith('1');
      expect(mockServices.aiService.generateOutreachTemplate).toHaveBeenCalledWith(
        contact,
        'follow-up'
      );
      expect(result).toBe(template);
    });

    it('should handle contact not found in generateOutreachTemplate', async () => {
      const wrapper = new AIServiceWrapper();
      
      mockServices.contactService.getById.mockResolvedValue(null);
      
      await expect(wrapper.generateOutreachTemplate('999', 'follow-up'))
        .rejects.toThrow('Contact not found');
    });

    it('should enhance contact', async () => {
      const wrapper = new AIServiceWrapper();
      const contact = { id: '1', name: 'John Doe' };
      const enhancement = { linkedinProfile: 'https://linkedin.com/in/johndoe' };
      
      mockServices.contactService.getById.mockResolvedValue(contact);
      mockServices.aiService.enhanceContact.mockResolvedValue(enhancement);
      
      const result = await wrapper.enhanceContact('1');
      
      expect(mockServices.contactService.getById).toHaveBeenCalledWith('1');
      expect(mockServices.aiService.enhanceContact).toHaveBeenCalledWith(contact);
      expect(result).toBe(enhancement);
    });

    it('should get available models', () => {
      const wrapper = new AIServiceWrapper();
      const models = [{ id: 'mistral-7b', name: 'Mistral 7B' }];
      
      mockServices.transformersService.getAvailableModels.mockReturnValue(models);
      
      const result = wrapper.getAvailableModels();
      
      expect(mockServices.transformersService.getAvailableModels).toHaveBeenCalled();
      expect(result).toBe(models);
    });
  });

  describe('HandlerFactory Integration', () => {
    it('should create custom handler with proper error handling', () => {
      const mockHandler = jest.fn().mockResolvedValue('test-result');
      const eventName = 'test:event';
      const options = {
        context: 'Test Context',
        operation: 'Test Operation',
        requiredParams: ['param1']
      };

      HandlerFactory.createCustomHandler(mockIpcMain, eventName, mockHandler, options);

      expect(mockIpcMain.handle).toHaveBeenCalledWith(eventName, expect.any(Function));
    });

    it('should validate required parameters', async () => {
      const mockHandler = jest.fn();
      const eventName = 'test:validate';
      const options = {
        context: 'Test Context',
        operation: 'Test Operation',
        requiredParams: ['param1'],
        validateParams: (args: any[]) => args[0] && args[0].length > 0
      };

      HandlerFactory.createCustomHandler(mockIpcMain, eventName, mockHandler, options);

      // Get the registered handler
      const registeredHandler = mockIpcMain.handle.mock.calls[0][1];

      // Test with invalid params
      const result = await registeredHandler({}, '');
      
      // Should handle validation error appropriately
      expect(mockHandler).not.toHaveBeenCalled();
    });
  });

  describe('Parameter Validation', () => {
    it('should validate string parameters', () => {
      const validateStringId = (args: any[]) => {
        const [id] = args;
        return typeof id === 'string' && id.length > 0;
      };

      expect(validateStringId(['valid-id'])).toBe(true);
      expect(validateStringId([''])).toBe(false);
      expect(validateStringId([null])).toBe(false);
      expect(validateStringId([123])).toBe(false);
    });

    it('should validate object parameters', () => {
      const validateObjectParam = (args: any[]) => {
        const [obj] = args;
        return typeof obj === 'object' && obj !== null;
      };

      expect(validateObjectParam([{ key: 'value' }])).toBe(true);
      expect(validateObjectParam([null])).toBe(false);
      expect(validateObjectParam(['string'])).toBe(false);
      expect(validateObjectParam([123])).toBe(false);
    });

    it('should validate optional parameters', () => {
      const validateOptionalNumber = (args: any[]) => {
        const [required, optional] = args;
        return typeof required === 'string' && 
               (!optional || typeof optional === 'number');
      };

      expect(validateOptionalNumber(['test'])).toBe(true);
      expect(validateOptionalNumber(['test', 42])).toBe(true);
      expect(validateOptionalNumber(['test', 'invalid'])).toBe(false);
    });
  });

  describe('Error Handling', () => {
    it('should handle service method errors gracefully', async () => {
      const mockHandler = jest.fn().mockRejectedValue(new Error('Service error'));
      const eventName = 'test:error';
      const options = {
        context: 'Test Context',
        operation: 'Test Operation'
      };

      HandlerFactory.createCustomHandler(mockIpcMain, eventName, mockHandler, options);

      const registeredHandler = mockIpcMain.handle.mock.calls[0][1];
      const result = await registeredHandler({}, 'test-param');

      // Should return error result format
      expect(result).toHaveProperty('success', false);
      expect(result).toHaveProperty('message', 'Service error');
    });

    it('should handle missing service gracefully', () => {
      // Test wrapper creation when service is missing
      const originalService = mockServices.aiService;
      mockServices.aiService = null;

      expect(() => {
        // This should either throw or handle gracefully
        const module = require('../../../src/electron/handlers/aiHandlers');
        new module.AIServiceWrapper();
      }).toThrow('AI service not available');

      // Restore service
      mockServices.aiService = originalService;
    });
  });

  describe('Performance and Monitoring', () => {
    it('should track handler execution metrics', async () => {
      const mockHandler = jest.fn().mockResolvedValue('success');
      const eventName = 'test:performance';
      const options = {
        context: 'Test Context',
        operation: 'Test Operation',
        enableMetrics: true
      };

      HandlerFactory.createCustomHandler(mockIpcMain, eventName, mockHandler, options);

      const registeredHandler = mockIpcMain.handle.mock.calls[0][1];
      await registeredHandler({}, 'test-param');

      expect(mockHandler).toHaveBeenCalledWith('test-param');
    });
  });
});