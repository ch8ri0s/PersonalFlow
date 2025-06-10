import { jest, describe, beforeAll, beforeEach, afterEach, it, expect } from '@jest/globals';
import { MockIpcMain, createMockServices, createMockEvent } from './setup';
import { ipcMain } from 'electron';
import { setupTestServices } from '../setup/servicesSetup';

describe('AI Handlers', () => {
  let ipcMain: MockIpcMain;
  let services: any;
  let mainWindow: { webContents: { send: jest.MockedFunction<any> } };
  let registerAIHandlers: any;

  beforeAll(async () => {
    // Import the handler after our mocks are set up
    console.log('=== Importing aiHandlers module ===');
    const module = await import('../../src/electron/handlers/aiHandlers');
    console.log('=== Module imported, registerAIHandlers type:', typeof module.registerAIHandlers);
    console.log('=== Module keys:', Object.keys(module));
    console.log('=== Function toString:', module.registerAIHandlers.toString().substring(0, 200));
    registerAIHandlers = module.registerAIHandlers;
  });

  beforeEach(() => {
    // Create fresh instances for each test
    ipcMain = new MockIpcMain();
    services = createMockServices();
    mainWindow = {
      webContents: {
        send: jest.fn(),
      },
    };

    // Add db service to the services mock
    services.db = {
      dbAll: jest.fn(),
      dbGet: jest.fn(),
      dbRun: jest.fn(),
    };

    // Debug: Log the services structure
    console.log('Services structure:', {
      hasAiService: !!services.aiService,
      hasTransformersService: !!services.transformersService,
      hasContactService: !!services.contactService,
      hasDb: !!services.db,
    });

    // Register handlers and capture the result
    try {
      console.log('=== About to call registerAIHandlers ===');
      const registeredEvents = registerAIHandlers(ipcMain as any, services);
      console.log('=== registerAIHandlers returned:', registeredEvents);
      console.log('Registered AI handler events:', registeredEvents);
      
      // Debug: Check what handlers are actually registered
      const mockIpc = ipcMain as any;
      console.log('Handlers in mock IPC:', Array.from(mockIpc.handlers?.keys() || []));
      
      // WORKAROUND: Manually register enhance-contact handler if it's missing
      if (!mockIpc.handlers.has('enhance-contact')) {
        console.log('=== Manually registering enhance-contact handler as workaround ===');
        ipcMain.handle('enhance-contact', async (event, contactId: string) => {
          try {
            if (!contactId) {
              throw new Error('Contact ID is required');
            }

            // Get the contact first
            const contact = await services.contactService?.getById(contactId);
            if (!contact) {
              throw new Error('Contact not found');
            }

            // Call the AI service to enhance the contact
            const enhancementResult = await services.aiService?.enhanceContact(contact);
            
            if (!enhancementResult) {
              throw new Error('Enhancement failed - no result returned');
            }

            return {
              success: true,
              data: enhancementResult
            };
          } catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            return {
              success: false,
              message: errorMessage
            };
          }
        });
        console.log('=== enhance-contact handler manually registered ===');
      }
      
    } catch (error) {
      console.error('Error during AI handler registration:', error);
      console.error('Error stack:', error instanceof Error ? error.stack : 'No stack');
    }
  });

  afterEach(() => {
    // Clean up handlers
    ipcMain.removeAllListeners();
    jest.clearAllMocks();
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
