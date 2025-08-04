import { IpcMain } from 'electron';
import { ContactDeduplicationService } from '../../services/contact/ContactDeduplicationService';
import { PromptManager } from '../../services/PromptManager';
import AIService from '../../services/AIService';
import { ContactService } from '../../services/ContactService';
import { logger } from '../../utils/logger';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import { createSuccessResult } from '../../utils/ipcErrorHandler';
import { UnifiedContactFormData } from '../../renderer/src/types/UnifiedContactModal';

export function registerContactDeduplicationHandlers(
  ipcMain: IpcMain,
  promptManager: PromptManager,
  aiService: AIService,
  contactService: ContactService
): string[] {
  const deduplicationService = new ContactDeduplicationService(
    promptManager,
    aiService,
    contactService
  );

  const registeredEvents: string[] = [];

  // Check for duplicates
  const checkDuplicatesEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contact:checkDuplicates',
    async (formData: UnifiedContactFormData) => {
      logger.info('Checking for duplicate contacts', { 
        firstName: formData.firstName,
        lastName: formData.lastName,
        emailCount: formData.emails?.length 
      });
      
      const result = await deduplicationService.checkForDuplicates(formData);
      
      logger.info('Duplicate check completed', {
        hasDuplicates: result.hasDuplicates,
        confidence: result.confidence,
        duplicateCount: result.possibleDuplicates.length
      });
      
      return createSuccessResult(result);
    },
    {
      context: 'Contact Deduplication',
      operation: 'Check Duplicates',
      requiredParams: ['formData']
    }
  );
  registeredEvents.push(checkDuplicatesEvent);

  // Update deduplication configuration
  const updateConfigEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contact:updateDeduplicationConfig',
    async (config: any) => {
      logger.info('Updating deduplication configuration', { config });
      await deduplicationService.updateConfig(config);
      return createSuccessResult(true);
    },
    {
      context: 'Contact Deduplication',
      operation: 'Update Configuration',
      requiredParams: ['config']
    }
  );
  registeredEvents.push(updateConfigEvent);

  // Get deduplication configuration
  const getConfigEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contact:getDeduplicationConfig',
    async () => {
      logger.info('Getting deduplication configuration');
      const config = deduplicationService.getConfig();
      return createSuccessResult(config);
    },
    {
      context: 'Contact Deduplication',
      operation: 'Get Configuration'
    }
  );
  registeredEvents.push(getConfigEvent);

  // Update deduplication prompt
  const updatePromptEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contact:updateDeduplicationPrompt',
    async (prompt: string) => {
      logger.info('Updating deduplication prompt');
      await deduplicationService.updatePrompt(prompt);
      return createSuccessResult(true);
    },
    {
      context: 'Contact Deduplication',
      operation: 'Update Prompt',
      requiredParams: ['prompt']
    }
  );
  registeredEvents.push(updatePromptEvent);

  // Test deduplication with sample data
  const testDeduplicationEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contact:testDeduplication',
    async (newContact: UnifiedContactFormData, existingContact: any) => {
      logger.info('Testing deduplication with sample data');
      const result = await deduplicationService.testDeduplication(newContact, existingContact);
      return createSuccessResult(result);
    },
    {
      context: 'Contact Deduplication',
      operation: 'Test Deduplication',
      requiredParams: ['newContact', 'existingContact']
    }
  );
  registeredEvents.push(testDeduplicationEvent);

  // Clear deduplication cache
  const clearCacheEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contact:clearDeduplicationCache',
    async () => {
      logger.info('Clearing deduplication cache');
      deduplicationService.clearCache();
      return createSuccessResult(true);
    },
    {
      context: 'Contact Deduplication',
      operation: 'Clear Cache'
    }
  );
  registeredEvents.push(clearCacheEvent);

  // Get cache statistics
  const getCacheStatsEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contact:getDeduplicationCacheStats',
    async () => {
      logger.info('Getting deduplication cache statistics');
      const stats = deduplicationService.getCacheStats();
      return createSuccessResult(stats);
    },
    {
      context: 'Contact Deduplication',
      operation: 'Get Cache Stats'
    }
  );
  registeredEvents.push(getCacheStatsEvent);

  logger.info('Contact deduplication handlers registered successfully', {
    eventCount: registeredEvents.length,
    events: registeredEvents
  });

  return registeredEvents;
}