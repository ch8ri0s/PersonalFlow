import { IpcMain } from 'electron';
import { Services } from '../../types/serviceManager';
import { logger } from '../../utils/logger';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';

/**
 * Prompt service wrapper for HandlerFactory
 */
class PromptServiceWrapper {
  constructor(private services: Services) {}

  async getAvailablePrompts() {
    try {
      logger.info('getAvailablePrompts called');
      
      const promptManager = this.services.promptManager;
      if (!promptManager) {
        logger.warn('PromptManager not available, returning empty prompts');
        return { success: true, data: [] };
      }
      
      // Initialize prompt manager if not already done
      try {
        await promptManager.initialize();
        logger.info('PromptManager initialized');
      } catch (initError) {
        logger.error('Failed to initialize PromptManager:', { error: initError });
        return { success: true, data: [] };
      }

      const configs = promptManager.getAvailableConfigs();
      logger.info('Available configs:', configs);
      const promptCategories: any[] = [];

      for (const configName of configs) {
        try {
          const prompts = promptManager.getAvailablePrompts(configName);
          const category = {
            name: configName.replace('-', ' ').replace(/\b\w/g, l => l.toUpperCase()),
            description: `Prompts for ${configName}`,
            prompts: {} as Record<string, any>
          };

          for (const promptKey of prompts) {
            try {
              const metadata = promptManager.getPromptMetadata(configName, promptKey);
              if (metadata) {
                category.prompts[promptKey] = metadata;
              }
            } catch (metadataError) {
              logger.warn(`Failed to get metadata for ${configName}:${promptKey}:`, { error: metadataError });
            }
          }

          promptCategories.push(category);
        } catch (configError) {
          logger.warn(`Failed to process config ${configName}:`, { error: configError });
        }
      }

      return { success: true, data: promptCategories };
    } catch (error) {
      logger.error('Failed to get available prompts:', { error });
      return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
    }
  }

  async saveCustomPrompt(category: string, key: string, template: string) {
    try {
      if (!this.services.settingsService) {
        logger.error('Settings service not available for saving custom prompt');
        return { success: false, error: 'Settings service not available' };
      }

      // Get existing custom prompts
      const existingPrompts = (await this.services.settingsService.get('customPrompts', {})) as Record<string, any>;
      
      // Create the prompt key
      const promptKey = `${category}:${key}`;
      
      // Save the custom prompt
      const updatedPrompts = {
        ...existingPrompts,
        [promptKey]: template
      };

      // Save to settings
      await this.services.settingsService.set('customPrompts', updatedPrompts);

      logger.info('Custom prompt saved:', { category, key, promptKey });
      return { success: true };
    } catch (error) {
      logger.error('Failed to save custom prompt:', { error });
      return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
    }
  }

  async resetPrompts() {
    try {
      if (!this.services.settingsService) {
        logger.error('Settings service not available for resetting prompts');
        return { success: false, error: 'Settings service not available' };
      }

      // Clear all custom prompts
      await this.services.settingsService.set('customPrompts', {});

      logger.info('All prompts reset to defaults');
      return { success: true };
    } catch (error) {
      logger.error('Failed to reset prompts:', { error });
      return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
    }
  }
}

/**
 * Register prompt-related IPC handlers
 */
export function registerPromptHandlers(ipcMain: IpcMain, services: Services): string[] {
  const registeredEvents: string[] = [];

  logger.info('Starting prompt handlers registration...');

  try {
    const wrapper = new PromptServiceWrapper(services);

    logger.info('Created PromptServiceWrapper, registering handlers...');

    // Get available prompts
    const getAvailablePromptsEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'getAvailablePrompts',
      () => wrapper.getAvailablePrompts(),
      {
        context: 'Prompt Handler',
        operation: 'Get Available Prompts'
      }
    );
    registeredEvents.push(getAvailablePromptsEvent);
    logger.info('Registered getAvailablePrompts handler');

    // Save a custom prompt
    const saveCustomPromptEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'saveCustomPrompt',
      (category: string, key: string, template: string) => wrapper.saveCustomPrompt(category, key, template),
      {
        context: 'Prompt Handler',
        operation: 'Save Custom Prompt',
        requiredParams: ['category', 'key', 'template'],
        validateParams: (args) => {
          const [category, key, template] = args;
          return typeof category === 'string' && typeof key === 'string' && typeof template === 'string';
        }
      }
    );
    registeredEvents.push(saveCustomPromptEvent);
    logger.info('Registered saveCustomPrompt handler');

    // Reset all prompts to defaults
    const resetPromptsEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'resetPrompts',
      () => wrapper.resetPrompts(),
      {
        context: 'Prompt Handler',
        operation: 'Reset Prompts'
      }
    );
    registeredEvents.push(resetPromptsEvent);
    logger.info('Registered resetPrompts handler');

    logger.info('Prompt handlers registered using HandlerFactory:', {
      events: registeredEvents
    });

  } catch (error) {
    logger.error('Error registering prompt handlers:', { error });
  }
  
  return registeredEvents;
}