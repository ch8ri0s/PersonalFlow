import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { ServiceResult } from '../../types/services';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';

/**
 * Contact enhancement service wrapper for HandlerFactory
 */
class ContactEnhancementServiceWrapper {
  constructor(private contactEnhancementService: any) {}

  async enhanceContact(contactId: string): Promise<ServiceResult<any>> {
    logger.info(`Enhancing contact: ${contactId}`);
    const result = await this.contactEnhancementService.enhanceContact(contactId);
    
    if (!result.success) {
      logger.warn('Contact enhancement failed:', { error: result.message });
    } else {
      logger.info(`Successfully enhanced contact: ${contactId}`);
    }
    
    return result;
  }
}

/**
 * Register contact enhancement IPC handlers using HandlerFactory pattern
 */
export function registerContactEnhancementHandlers(ipcMain: IpcMain, services: Services): string[] {
  if (!services.contactEnhancementService) {
    throw new Error('Contact enhancement service not initialized');
  }

  const registeredEvents: string[] = [];
  const wrapper = new ContactEnhancementServiceWrapper(services.contactEnhancementService);

  // Enhance a contact using AI and LinkedIn data
  const enhanceContactEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'contact:enhance',
    (contactId: string) => wrapper.enhanceContact(contactId),
    {
      context: 'Contact Enhancement Handler',
      operation: 'Enhance Contact',
      requiredParams: ['contactId'],
      validateParams: (args) => {
        const [contactId] = args;
        return typeof contactId === 'string' && contactId.length > 0;
      }
    }
  );
  registeredEvents.push(enhanceContactEvent);

  logger.info('Contact enhancement handlers registered successfully using HandlerFactory:', {
    events: registeredEvents
  });
  return registeredEvents;
} 