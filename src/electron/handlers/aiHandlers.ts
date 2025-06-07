/**
 * AI-related IPC handlers
 * Handles all IPC requests related to AI services, including outreach templates,
 * note summarization, and local AI models
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';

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
 * Register all AI-related IPC handlers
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

  // AI assistance handlers
  ipcMain.handle(
    'generate-outreach-template',
    async (_event, contactId: string, purpose: string) => {
      try {
        // Get the contact data first
        if (!services.contactService) {
          throw new Error('Contact service not available');
        }
        
        const contact = await services.contactService.getById(contactId);
        if (!contact) {
          throw new Error('Contact not found');
        }

        const template = await aiService.generateOutreachTemplate(
          contact,
          purpose
        );
        return { success: true, data: template } as AIResponse;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('Error generating outreach template:', { error: errorMessage });
        return {
          success: false,
          message: errorMessage,
        } as AIResponse;
      }
    }
  );
  registeredEvents.push('generate-outreach-template');

  ipcMain.handle('summarize-notes', async (_event, contactId: string) => {
    try {
      // Get the contact data first
      if (!services.contactService) {
        throw new Error('Contact service not available');
      }
      
      const contact = await services.contactService.getById(contactId);
      if (!contact) {
        throw new Error('Contact not found');
      }

      // Get notes for this contact
      const notes = await services.db?.dbAll(`
        SELECT id, entity_id as contact_id, content, created_at, updated_at
        FROM notes 
        WHERE entity_type = 'contact' AND entity_id = ?
        ORDER BY created_at DESC
      `, [contactId]) || [];

      const summary = await aiService.summarizeNotes(contact, notes);
      return { success: true, data: summary } as AIResponse;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error summarizing notes:', { error: errorMessage });
      return {
        success: false,
        message: errorMessage,
      } as AIResponse;
    }
  });
  registeredEvents.push('summarize-notes');

  // Local AI model handlers
  if (transformersService) {
    ipcMain.handle('get-available-local-models', async (_event) => {
      try {
        const models = transformersService.getAvailableModels();
        return { success: true, data: models } as AIResponse<AIModel[]>;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('Error getting available local models:', { error: errorMessage });
        return {
          success: false,
          message: errorMessage,
        } as AIResponse<AIModel[]>;
      }
    });
    registeredEvents.push('get-available-local-models');

    ipcMain.handle('change-local-model', async (_event, modelId: string) => {
      try {
        const success = await transformersService.changeModel(modelId);
        return { success, data: { modelId } } as AIResponse<{
          modelId: string;
        }>;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error(`Error changing local model to ${modelId}:`, { error: errorMessage });
        return {
          success: false,
          message: errorMessage,
        } as AIResponse;
      }
    });
    registeredEvents.push('change-local-model');

    ipcMain.handle('clear-model-cache', async (_event) => {
      try {
        const success = await transformersService.clearModelCache();
        return { success } as AIResponse;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('Error clearing model cache:', { error: errorMessage });
        return {
          success: false,
          message: errorMessage,
        } as AIResponse;
      }
    });
    registeredEvents.push('clear-model-cache');

    ipcMain.handle(
      'generate-text-with-local-model',
      async (_event, prompt: string, options?: GenerateOptions) => {
        try {
          const text = await transformersService.generate(prompt, options);
          return { success: true, data: { text } } as AIResponse<{
            text: string;
          }>;
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : String(error);
          logger.error('Error generating text with local model:', { error: errorMessage });
          return {
            success: false,
            message: errorMessage,
          } as AIResponse;
        }
      }
    );
    registeredEvents.push('generate-text-with-local-model');

    logger.info('Local AI model handlers registered successfully');
  } else {
    logger.info(
      'Transformers service not available, skipping local AI model handlers'
    );
  }

  // Handle contact enhancement
  ipcMain.handle('enhance-contact', async (event, contactId: string) => {
    try {
      if (!contactId) {
        throw new Error('Contact ID is required');
      }

      logger.info('Enhancing contact:', { contactId });
      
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
      logger.error('Error enhancing contact:', { error: errorMessage });
      return {
        success: false,
        message: errorMessage
      };
    }
  });
  registeredEvents.push('enhance-contact');

  logger.info('AI handlers registered successfully');
  return registeredEvents;
}
