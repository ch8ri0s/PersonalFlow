import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { ServiceResult } from '../../types/services';

/**
 * Register contact enhancement IPC handlers
 */
export function registerContactEnhancementHandlers(ipcMain: IpcMain, services: Services): string[] {
  if (!services.contactEnhancementService) {
    throw new Error('Contact enhancement service not initialized');
  }

  const registeredEvents = ['contact:enhance'];

  // Enhance a contact using AI and LinkedIn data
  ipcMain.handle('contact:enhance', async (_, contactId: string) => {
    try {
      logger.info(`Enhancing contact: ${contactId}`);
      const result = await services.contactEnhancementService!.enhanceContact(contactId);
      
      if (!result.success) {
        logger.warn('Contact enhancement failed:', { error: result.message });
      } else {
        logger.info(`Successfully enhanced contact: ${contactId}`);
      }
      
      return result;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error enhancing contact:', { error: errorMessage });
      return {
        success: false,
        message: 'Failed to enhance contact',
        error: errorMessage
      } as ServiceResult<any>;
    }
  });

  return registeredEvents;
} 