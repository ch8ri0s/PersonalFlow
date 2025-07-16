import { jest, describe, beforeAll, beforeEach, afterEach, it, expect } from '@jest/globals';
import { MockIpcMain, createMockServices, createMockEvent } from './setup';
import { HandlerFactory } from '../../src/electron/handlers/HandlerFactory';

// Mock HandlerFactory
jest.mock('../../src/electron/handlers/HandlerFactory', () => ({
  HandlerFactory: {
    createCustomHandler: jest.fn((ipcMain, eventName, handler, options) => {
      // Wrap the handler to strip the event parameter and handle errors like the real HandlerFactory does
      ipcMain.handle(eventName, async (event, ...args) => {
        try {
          const result = await handler(...args);
          // If the result is already a ServiceResult, return it
          if (result && typeof result === 'object' && 'success' in result) {
            return result;
          }
          // Otherwise wrap it in a success result
          return { success: true, data: result };
        } catch (error) {
          // Convert thrown errors to ServiceResult format
          const errorMessage = error instanceof Error ? error.message : String(error);
          return {
            success: false,
            message: errorMessage,
            error: errorMessage,
            code: 500
          };
        }
      });
      return eventName;
    })
  }
}));

describe('AI Handlers', () => {
  let ipcMain: MockIpcMain;
  let services: any;
  let registerAIHandlers: any;

  beforeAll(async () => {
    // Import the handler after our mocks are set up
    const module = await import('../../src/electron/handlers/aiHandlers');
    registerAIHandlers = module.registerAIHandlers;
  });

  beforeEach(() => {
    // Create fresh instances for each test
    ipcMain = new MockIpcMain();
    services = createMockServices();

    // Add db service to the services mock
    services.db = {
      dbAll: jest.fn(),
      dbGet: jest.fn(),
      dbRun: jest.fn(),
    };

    // Clear HandlerFactory mock
    jest.clearAllMocks();

    // Register handlers
    registerAIHandlers(ipcMain as any, services);
  });

  afterEach(() => {
    // Clean up handlers
    ipcMain.removeAllListeners();
    jest.clearAllMocks();
  });

  describe('HandlerFactory Integration', () => {
    it('should register handlers using HandlerFactory', () => {
      expect(HandlerFactory.createCustomHandler).toHaveBeenCalledTimes(7);
      
      // Verify key handlers are registered
      const expectedHandlers = [
        'generate-outreach-template',
        'summarize-notes', 
        'enhance-contact',
        'get-available-local-models',
        'change-local-model',
        'clear-model-cache',
        'generate-text-with-local-model'
      ];
      
      expectedHandlers.forEach(handler => {
        expect(HandlerFactory.createCustomHandler).toHaveBeenCalledWith(
          ipcMain,
          handler,
          expect.any(Function),
          expect.objectContaining({
            context: 'AI Handler',
            operation: expect.any(String)
          })
        );
      });
    });
  });

  describe('generate-outreach-template handler', () => {
    it('should generate an outreach template successfully', async () => {
      const mockContact = {
        id: '1',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        company: 'Test Co',
        job_title: 'Developer',
        notes: 'Great developer',
      };
      const mockTemplate = 'Hi John, I hope this message finds you well...';

      // Mock contactService.getById to return the contact
      services.contactService.getById.mockResolvedValue(mockContact);
      // Mock aiService.generateOutreachTemplate to return template (note: takes contact object, not ID)
      services.aiService.generateOutreachTemplate.mockResolvedValue(mockTemplate);

      const event = createMockEvent();
      const result = await ipcMain.emit('generate-outreach-template', event, '1', 'follow-up');

      expect(services.contactService.getById).toHaveBeenCalledWith('1');
      expect(services.aiService.generateOutreachTemplate).toHaveBeenCalledWith(mockContact, 'follow-up');
      expect(result).toEqual({ success: true, data: mockTemplate });
    });

    it('should handle non-existent contact', async () => {
      // Mock contactService.getById to return null (contact not found)
      services.contactService.getById.mockResolvedValue(null);

      const event = createMockEvent();
      const result = await ipcMain.emit('generate-outreach-template', event, 'non-existent', 'follow-up');

      expect(result.success).toBe(false);
      expect(result.message).toBe('Contact not found');
    });

    it('should handle AI service errors', async () => {
      const mockContact = {
        id: '1',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      };

      // Mock contactService.getById to return the contact
      services.contactService.getById.mockResolvedValue(mockContact);
      // Mock aiService.generateOutreachTemplate to throw error
      services.aiService.generateOutreachTemplate.mockRejectedValue(new Error('AI service unavailable'));

      const event = createMockEvent();
      const result = await ipcMain.emit('generate-outreach-template', event, '1', 'follow-up');

      expect(result.success).toBe(false);
      expect(result.message).toBe('AI service unavailable');
    });
  });

  describe('summarize-notes handler', () => {
    it('should summarize notes successfully', async () => {
      const mockContact = {
        id: '1',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      };
      const mockNotes = [
        { id: '1', content: 'First meeting went well', created_at: '2023-01-01' },
        { id: '2', content: 'Follow-up call scheduled', created_at: '2023-01-02' },
      ];
      const mockSummary = 'Positive initial contact with follow-up planned';

      // Mock contactService.getById to return the contact
      services.contactService.getById.mockResolvedValue(mockContact);
      // Mock database query for notes
      services.db.dbAll.mockResolvedValue(mockNotes);
      // Mock aiService.summarizeNotes to return summary (note: takes contact object and notes array)
      services.aiService.summarizeNotes.mockResolvedValue(mockSummary);

      const event = createMockEvent();
      const result = await ipcMain.emit('summarize-notes', event, '1');

      expect(services.contactService.getById).toHaveBeenCalledWith('1');
      expect(services.aiService.summarizeNotes).toHaveBeenCalledWith(mockContact, mockNotes);
      expect(result).toEqual({ success: true, data: mockSummary });
    });

    it('should handle empty notes', async () => {
      const mockContact = {
        id: '1',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      };

      // Mock contactService.getById to return the contact
      services.contactService.getById.mockResolvedValue(mockContact);
      // Mock database query for notes (empty array)
      services.db.dbAll.mockResolvedValue([]);
      // Mock aiService.summarizeNotes to return empty summary
      services.aiService.summarizeNotes.mockResolvedValue('No notes available');

      const event = createMockEvent();
      const result = await ipcMain.emit('summarize-notes', event, '1');

      expect(result).toEqual({ success: true, data: 'No notes available' });
    });

    it('should handle AI service errors', async () => {
      const mockContact = {
        id: '1',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      };

      // Mock contactService.getById to return the contact
      services.contactService.getById.mockResolvedValue(mockContact);
      // Mock database query for notes
      services.db.dbAll.mockResolvedValue([]);
      // Mock aiService.summarizeNotes to throw error
      services.aiService.summarizeNotes.mockRejectedValue(new Error('AI service unavailable'));

      const event = createMockEvent();
      const result = await ipcMain.emit('summarize-notes', event, '1');

      expect(result.success).toBe(false);
      expect(result.message).toBe('AI service unavailable');
    });
  });

  describe('enhance-contact handler', () => {
    it('should enhance a contact successfully', async () => {
      const mockContact = {
        id: '1',
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
      };
      const mockEnhancement = {
        linkedinProfile: 'https://linkedin.com/in/johndoe',
        company: 'Tech Corp',
        jobTitle: 'Senior Developer',
      };
      
      services.contactService.getById.mockResolvedValue(mockContact);
      services.aiService.enhanceContact.mockResolvedValue(mockEnhancement);

      const event = createMockEvent();
      const result = await ipcMain.emit('enhance-contact', event, '1');

      expect(services.contactService.getById).toHaveBeenCalledWith('1');
      expect(services.aiService.enhanceContact).toHaveBeenCalledWith(mockContact);
      expect(result).toEqual({ success: true, data: mockEnhancement });
    });

    it('should handle non-existent contact', async () => {
      services.contactService.getById.mockResolvedValue(null);

      const event = createMockEvent();
      const result = await ipcMain.emit('enhance-contact', event, 'non-existent');

      expect(result.success).toBe(false);
      expect(result.message).toBe('Contact not found');
    });

    it('should handle missing contact ID', async () => {
      const event = createMockEvent();
      const result = await ipcMain.emit('enhance-contact', event, '');

      expect(result.success).toBe(false);
      expect(result.message).toBe('Contact ID is required');
    });

    it('should handle enhancement errors', async () => {
      const mockContact = { id: '1', firstName: 'John' };
      services.contactService.getById.mockResolvedValue(mockContact);
      services.aiService.enhanceContact.mockRejectedValue(new Error('Enhancement failed'));

      const event = createMockEvent();
      const result = await ipcMain.emit('enhance-contact', event, '1');

      expect(result.success).toBe(false);
      expect(result.message).toBe('Enhancement failed');
    });
  });

  describe('get-available-local-models handler', () => {
    it('should get available models successfully', async () => {
      const mockModels = [
        { id: 'mistral-7b', name: 'Mistral 7B', description: 'Local AI model' },
        { id: 'gpt-3.5', name: 'GPT-3.5', description: 'OpenAI model' },
      ];
      services.transformersService.getAvailableModels.mockReturnValue(mockModels);

      const event = createMockEvent();
      const result = await ipcMain.emit('get-available-local-models', event);

      expect(services.transformersService.getAvailableModels).toHaveBeenCalled();
      expect(result).toEqual({ success: true, data: mockModels });
    });

    it('should handle errors when getting models', async () => {
      services.transformersService.getAvailableModels.mockImplementation(() => {
        throw new Error('Models unavailable');
      });

      const event = createMockEvent();
      const result = await ipcMain.emit('get-available-local-models', event);

      expect(result.success).toBe(false);
      expect(result.message).toBe('Models unavailable');
    });
  });

  describe('change-local-model handler', () => {
    it('should change model successfully', async () => {
      services.transformersService.changeModel.mockResolvedValue(true);

      const event = createMockEvent();
      const result = await ipcMain.emit('change-local-model', event, 'mistral-7b');

      expect(services.transformersService.changeModel).toHaveBeenCalledWith('mistral-7b');
      expect(result).toEqual({ success: true, data: { modelId: 'mistral-7b' } });
    });

    it('should handle model change failure', async () => {
      services.transformersService.changeModel.mockRejectedValue(new Error('Model not found'));

      const event = createMockEvent();
      const result = await ipcMain.emit('change-local-model', event, 'invalid-model');

      expect(result.success).toBe(false);
      expect(result.message).toBe('Model not found');
    });
  });

  describe('clear-model-cache handler', () => {
    it('should clear cache successfully', async () => {
      services.transformersService.clearModelCache.mockResolvedValue(true);

      const event = createMockEvent();
      const result = await ipcMain.emit('clear-model-cache', event);

      expect(services.transformersService.clearModelCache).toHaveBeenCalled();
      expect(result).toEqual({ success: true });
    });

    it('should handle cache clear errors', async () => {
      services.transformersService.clearModelCache.mockRejectedValue(new Error('Cache clear failed'));

      const event = createMockEvent();
      const result = await ipcMain.emit('clear-model-cache', event);

      expect(result.success).toBe(false);
      expect(result.message).toBe('Cache clear failed');
    });
  });

  describe('generate-text-with-local-model handler', () => {
    it('should generate text successfully', async () => {
      const mockText = 'Generated text response';
      services.transformersService.generate.mockResolvedValue(mockText);

      const event = createMockEvent();
      const result = await ipcMain.emit('generate-text-with-local-model', event, 'Test prompt');

      expect(services.transformersService.generate).toHaveBeenCalledWith('Test prompt', undefined);
      expect(result).toEqual({ success: true, data: { text: mockText } });
    });

    it('should generate text with options', async () => {
      const mockText = 'Generated text with options';
      const options = { temperature: 0.7, maxTokens: 100 };
      services.transformersService.generate.mockResolvedValue(mockText);

      const event = createMockEvent();
      const result = await ipcMain.emit('generate-text-with-local-model', event, 'Test prompt', options);

      expect(services.transformersService.generate).toHaveBeenCalledWith('Test prompt', options);
      expect(result).toEqual({ success: true, data: { text: mockText } });
    });

    it('should handle generation errors', async () => {
      services.transformersService.generate.mockRejectedValue(new Error('Generation failed'));

      const event = createMockEvent();
      const result = await ipcMain.emit('generate-text-with-local-model', event, 'Test prompt');

      expect(result.success).toBe(false);
      expect(result.message).toBe('Generation failed');
    });
  });
});
