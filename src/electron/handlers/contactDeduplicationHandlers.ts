import { IpcMain } from 'electron';
import { PromptManager } from '../../services/ai/PromptManager';
import AIService from '../../services/ai/AIService';
import { ContactService } from '../../services/ContactService';
import { logger } from '../../utils/logger';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import { createSuccessResult, createErrorResult, IpcErrorCode } from '../../utils/ipcErrorHandler';
import { UnifiedContactFormData } from '../../renderer/src/types/UnifiedContactModal';

export async function registerContactDeduplicationHandlers(
  ipcMain: IpcMain,
  services: {
    promptManager: PromptManager;
    aiService: AIService;
    contactService: ContactService;
    embeddingsService?: any;
    vectorStoreService?: any;
    contactDeduplicationService?: any;
    contactVectorDeduplicationService?: any;
  }
): Promise<string[]> {
  logger.info('🔍 DEDUPLICATION: Starting handler registration...');
  
  const deduplicationService = services.contactDeduplicationService;
  
  // Validate that we have a properly initialized deduplication service
  if (!deduplicationService) {
    logger.error('🔍 DEDUPLICATION: No ContactDeduplicationService provided from serviceManager');
    throw new Error('No deduplication service available from serviceManager');
  }
  
  // Log which services are available for debugging
  logger.info('🔍 DEDUPLICATION: Using pre-initialized ContactDeduplicationService from serviceManager', {
    hasVectorService: !!services.contactVectorDeduplicationService,
    hasEmbeddingsService: !!services.embeddingsService,
    hasVectorStoreService: !!services.vectorStoreService
  });
  
  logger.info('🔍 DEDUPLICATION: Service created successfully');

  const registeredEvents: string[] = [];

  // Check for duplicates
  const checkDuplicatesEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contact:checkDuplicates',
    async (formData: UnifiedContactFormData) => {
      // Validate that we received valid form data
      if (!formData || typeof formData !== 'object') {
        return createErrorResult(
          'Invalid form data provided',
          IpcErrorCode.VALIDATION_ERROR,
          'Contact Deduplication'
        );
      }
      
      logger.info('🔍 DEDUPLICATION: Starting check for:', { 
        firstName: formData.firstName,
        lastName: formData.lastName,
        emailCount: formData.emails?.length,
        phoneCount: formData.phones?.length,
        company: formData.company
      });
      
      try {
        const result = await deduplicationService.checkForDuplicates(formData);
        
        logger.info('🔍 DEDUPLICATION: Check completed:', {
          hasDuplicates: result.hasDuplicates,
          confidence: result.confidence,
          duplicateCount: result.possibleDuplicates.length,
          reasoning: result.reasoning
        });
        
        return createSuccessResult(result);
      } catch (error) {
        logger.error('🔍 DEDUPLICATION: Error during check:', {
          error: error instanceof Error ? error.message : 'Unknown error',
          stack: error instanceof Error ? error.stack : undefined
        });
        
        return createErrorResult(
          `Deduplication analysis failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
          IpcErrorCode.INTERNAL_ERROR,
          'Contact Deduplication'
        );
      }
    },
    {
      context: 'Contact Deduplication',
      operation: 'Check Duplicates'
      // Removed requiredParams since we expect the entire object as first parameter
    }
  );
  registeredEvents.push(checkDuplicatesEvent);

  // Check for duplicates with backend-driven merge decision
  const checkDuplicatesWithDecisionEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contact:checkDuplicatesWithDecision',
    async (formData: UnifiedContactFormData, workflowOptions: any = {}) => {
      // Validate that we received valid form data
      if (!formData || typeof formData !== 'object') {
        return createErrorResult(
          'Invalid form data provided',
          IpcErrorCode.VALIDATION_ERROR,
          'Contact Deduplication'
        );
      }

      logger.info('🔍 DEDUPLICATION: Starting check with decision for:', {
        firstName: formData.firstName,
        lastName: formData.lastName,
        skipDuplicateCheck: workflowOptions.skipDuplicateCheck,
        backgroundMode: workflowOptions.backgroundMode
      });

      try {
        const result = await deduplicationService.checkForDuplicatesWithDecision(formData, workflowOptions);

        logger.info('🔍 DEDUPLICATION: Check with decision completed:', {
          hasDuplicates: result.hasDuplicates,
          confidence: result.confidence,
          recommendedAction: result.recommendedAction,
          shouldShowMergeScreen: result.shouldShowMergeScreen,
          duplicatesForMergeCount: result.duplicatesForMerge.length
        });

        return createSuccessResult(result);
      } catch (error) {
        logger.error('🔍 DEDUPLICATION: Error during check with decision:', {
          error: error instanceof Error ? error.message : 'Unknown error',
          stack: error instanceof Error ? error.stack : undefined
        });

        return createErrorResult(
          `Deduplication analysis with decision failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
          IpcErrorCode.INTERNAL_ERROR,
          'Contact Deduplication'
        );
      }
    },
    {
      context: 'Contact Deduplication',
      operation: 'Check Duplicates with Decision'
    }
  );
  registeredEvents.push(checkDuplicatesWithDecisionEvent);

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