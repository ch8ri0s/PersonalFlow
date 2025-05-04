/**
 * AI-related IPC handlers
 * Handles all IPC requests related to AI services, including outreach templates,
 * note summarization, and local AI models
 */
import { logger } from '../../utils/logger.js';

/**
 * Register all AI-related IPC handlers
 * @param {Electron.IpcMain} ipcMain - The Electron IPC main instance
 * @param {Object} services - The services container
 */
export const registerAIHandlers = (ipcMain, services) => {
  const { aiService, transformersService } = services;

  if (!aiService) {
    logger.warn('AI service not available, skipping AI handlers registration');
    return;
  }

  // AI assistance handlers
  ipcMain.handle(
    'generate-outreach-template',
    async (event, contactId, purpose) => {
      try {
        const template = await aiService.generateOutreachTemplate(
          contactId,
          purpose
        );
        return { success: true, data: template };
      } catch (error) {
        logger.error('Error generating outreach template:', error);
        return { success: false, message: error.message };
      }
    }
  );

  ipcMain.handle('summarize-notes', async (event, contactId) => {
    try {
      const summary = await aiService.summarizeNotes(contactId);
      return { success: true, data: summary };
    } catch (error) {
      logger.error('Error summarizing notes:', error);
      return { success: false, message: error.message };
    }
  });

  // Local AI model handlers
  if (transformersService) {
    ipcMain.handle('get-available-local-models', async (event) => {
      try {
        const models = transformersService.getAvailableModels();
        return { success: true, data: models };
      } catch (error) {
        logger.error('Error getting available local models:', error);
        return { success: false, message: error.message };
      }
    });

    ipcMain.handle('change-local-model', async (event, modelId) => {
      try {
        const success = await transformersService.changeModel(modelId);
        return { success, data: { modelId } };
      } catch (error) {
        logger.error(`Error changing local model to ${modelId}:`, error);
        return { success: false, message: error.message };
      }
    });

    ipcMain.handle('clear-model-cache', async (event) => {
      try {
        const success = await transformersService.clearModelCache();
        return { success };
      } catch (error) {
        logger.error('Error clearing model cache:', error);
        return { success: false, message: error.message };
      }
    });

    ipcMain.handle(
      'generate-text-with-local-model',
      async (event, prompt, options) => {
        try {
          const text = await transformersService.generate(prompt, options);
          return { success: true, data: { text } };
        } catch (error) {
          logger.error('Error generating text with local model:', error);
          return { success: false, message: error.message };
        }
      }
    );

    logger.info('Local AI model handlers registered successfully');
  } else {
    logger.info(
      'Transformers service not available, skipping local AI model handlers'
    );
  }

  logger.info('AI handlers registered successfully');
};
