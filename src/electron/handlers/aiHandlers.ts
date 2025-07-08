/**
 * AI-related IPC handlers
 * Handles all IPC requests related to AI services, including outreach templates,
 * note summarization, and local AI models using HandlerFactory pattern
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { HandlerFactory } from './HandlerFactory';

interface AIResponse<T = string> {
  success: boolean;
  data?: T;
  message?: string;
}

interface GenerateOptions {
  temperature?: number;
  maxTokens?: number;
  topP?: number;
  [key: string]: any;
}

interface AIModel {
  id: string;
  name: string;
  description: string;
}

/**
 * AI service wrapper for HandlerFactory
 */
class AIServiceWrapper {
  constructor(
    private services: Services,
    private aiService: any,
    private transformersService?: any
  ) {}

  async generateOutreachTemplate(contactId: string, purpose: string): Promise<AIResponse> {
    // Get the contact data first
    if (!this.services.contactService) {
      throw new Error('Contact service not available');
    }
    
    const contact = await this.services.contactService.getById(contactId);
    if (!contact) {
      throw new Error('Contact not found');
    }

    const template = await this.aiService.generateOutreachTemplate(
      contact,
      purpose
    );
    return { success: true, data: template } as AIResponse;
  }

  async summarizeNotes(contactId: string): Promise<AIResponse> {
    // Get the contact data first
    if (!this.services.contactService) {
      throw new Error('Contact service not available');
    }
    
    const contact = await this.services.contactService.getById(contactId);
    if (!contact) {
      throw new Error('Contact not found');
    }

    // Get notes for this contact
    const notes = await this.services.db?.dbAll(`
      SELECT id, entity_id as contact_id, content, created_at, updated_at
      FROM notes 
      WHERE entity_type = 'contact' AND entity_id = ?
      ORDER BY created_at DESC
    `, [contactId]) || [];

    const summary = await this.aiService.summarizeNotes(contact, notes);
    return { success: true, data: summary } as AIResponse;
  }

  async getAvailableLocalModels(): Promise<AIResponse<AIModel[]>> {
    if (!this.transformersService) {
      throw new Error('Transformers service not available');
    }
    
    const models = this.transformersService.getAvailableModels();
    return { success: true, data: models } as AIResponse<AIModel[]>;
  }

  async changeLocalModel(modelId: string): Promise<AIResponse<{ modelId: string }>> {
    if (!this.transformersService) {
      throw new Error('Transformers service not available');
    }
    
    const success = await this.transformersService.changeModel(modelId);
    return { success, data: { modelId } } as AIResponse<{ modelId: string }>;
  }

  async clearModelCache(): Promise<AIResponse> {
    if (!this.transformersService) {
      throw new Error('Transformers service not available');
    }
    
    const success = await this.transformersService.clearModelCache();
    return { success } as AIResponse;
  }

  async generateTextWithLocalModel(prompt: string, options?: GenerateOptions): Promise<AIResponse<{ text: string }>> {
    if (!this.transformersService) {
      throw new Error('Transformers service not available');
    }
    
    const text = await this.transformersService.generate(prompt, options);
    return { success: true, data: { text } } as AIResponse<{ text: string }>;
  }

  async enhanceContact(contactId: string) {
    if (!contactId) {
      throw new Error('Contact ID is required');
    }

    logger.info('Enhancing contact:', { contactId });
    
    // Get the contact first
    const contact = await this.services.contactService?.getById(contactId);
    if (!contact) {
      throw new Error('Contact not found');
    }

    // Call the AI service to enhance the contact
    const enhancementResult = await this.services.aiService?.enhanceContact(contact);
    
    if (!enhancementResult) {
      throw new Error('Enhancement failed - no result returned');
    }

    return {
      success: true,
      data: enhancementResult
    };
  }
}

/**
 * Register all AI-related IPC handlers using HandlerFactory pattern
 * @param ipcMain - The Electron IPC main instance
 * @param services - The services container
 * @returns Array of registered event names
 */
export function registerAIHandlers(
  ipcMain: IpcMain,
  services: Services
): string[] {
  const registeredEvents: string[] = [];
  const { aiService, transformersService } = services;

  if (!aiService) {
    logger.warn('AI service not available, skipping AI handlers registration');
    return registeredEvents;
  }

  const wrapper = new AIServiceWrapper(services, aiService, transformersService);

  // AI assistance handlers
  const generateOutreachTemplateEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'generate-outreach-template',
    (contactId: string, purpose: string) => wrapper.generateOutreachTemplate(contactId, purpose),
    {
      context: 'AI Handler',
      operation: 'Generate Outreach Template',
      requiredParams: ['contactId', 'purpose'],
      validateParams: (args) => {
        const [contactId, purpose] = args;
        return typeof contactId === 'string' && contactId.length > 0 &&
               typeof purpose === 'string' && purpose.length > 0;
      }
    }
  );
  registeredEvents.push(generateOutreachTemplateEvent);

  const summarizeNotesEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'summarize-notes',
    (contactId: string) => wrapper.summarizeNotes(contactId),
    {
      context: 'AI Handler',
      operation: 'Summarize Notes',
      requiredParams: ['contactId'],
      validateParams: (args) => {
        const [contactId] = args;
        return typeof contactId === 'string' && contactId.length > 0;
      }
    }
  );
  registeredEvents.push(summarizeNotesEvent);

  // Local AI model handlers
  if (transformersService) {
    const getAvailableLocalModelsEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'get-available-local-models',
      () => wrapper.getAvailableLocalModels(),
      {
        context: 'AI Handler',
        operation: 'Get Available Local Models'
      }
    );
    registeredEvents.push(getAvailableLocalModelsEvent);

    const changeLocalModelEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'change-local-model',
      (modelId: string) => wrapper.changeLocalModel(modelId),
      {
        context: 'AI Handler',
        operation: 'Change Local Model',
        requiredParams: ['modelId'],
        validateParams: (args) => {
          const [modelId] = args;
          return typeof modelId === 'string' && modelId.length > 0;
        }
      }
    );
    registeredEvents.push(changeLocalModelEvent);

    const clearModelCacheEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'clear-model-cache',
      () => wrapper.clearModelCache(),
      {
        context: 'AI Handler',
        operation: 'Clear Model Cache'
      }
    );
    registeredEvents.push(clearModelCacheEvent);

    const generateTextWithLocalModelEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'generate-text-with-local-model',
      (prompt: string, options?: GenerateOptions) => wrapper.generateTextWithLocalModel(prompt, options),
      {
        context: 'AI Handler',
        operation: 'Generate Text with Local Model',
        requiredParams: ['prompt'],
        validateParams: (args) => {
          const [prompt, options] = args;
          return typeof prompt === 'string' && prompt.length > 0 &&
                 (!options || typeof options === 'object');
        }
      }
    );
    registeredEvents.push(generateTextWithLocalModelEvent);

    logger.info('Local AI model handlers registered successfully');
  } else {
    logger.info(
      'Transformers service not available, skipping local AI model handlers'
    );
  }

  // Handle contact enhancement
  const enhanceContactEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'enhance-contact',
    (contactId: string) => wrapper.enhanceContact(contactId),
    {
      context: 'AI Handler',
      operation: 'Enhance Contact',
      requiredParams: ['contactId'],
      validateParams: (args) => {
        const [contactId] = args;
        return typeof contactId === 'string' && contactId.length > 0;
      }
    }
  );
  registeredEvents.push(enhanceContactEvent);

  logger.info('AI handlers registered successfully using HandlerFactory:', {
    events: registeredEvents
  });
  return registeredEvents;
}
