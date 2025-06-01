import { IpcMain } from 'electron';
import { Services } from '../../types/serviceManager';
import { registerSystemHandlers } from './systemHandlers';
import { registerContactHandlers } from './contactHandlers';
import { registerOrganizationHandlers } from './organizationHandlers';
import { registerAIHandlers } from './aiHandlers';
import { registerContactEnhancementHandlers } from './contactEnhancementHandlers';
import { registerLinkedInScraperHandlers } from './LinkedInScraperHandlers';
import { registerCompanyTrackingHandlers } from './companyTrackingHandlers';
import { logger } from '../../utils/logger';

/**
 * Register all IPC handlers
 */
export function registerHandlers(ipcMain: IpcMain, services: Services): string[] {
  const registeredEvents: string[] = [];

  try {
    // Register each handler group and collect their registered events
    registeredEvents.push(...registerSystemHandlers(ipcMain, services));
    registeredEvents.push(...registerContactHandlers(ipcMain, services));
    registeredEvents.push(...registerOrganizationHandlers(ipcMain, services));
    registeredEvents.push(...registerAIHandlers(ipcMain, services));
    registeredEvents.push(...registerContactEnhancementHandlers(ipcMain, services));
    
    // Register LinkedIn scraper handlers if the service is available
    if (services.linkedInScraperService) {
      registeredEvents.push(...registerLinkedInScraperHandlers(ipcMain, services));
      logger.info('LinkedIn scraper handlers registered successfully');
    } else {
      logger.warn('LinkedIn scraper service not available, skipping handler registration');
    }

    // Register company tracking handlers if the service is available
    if (services.companyTrackingService) {
      registeredEvents.push(...registerCompanyTrackingHandlers(ipcMain, services));
      logger.info('Company tracking handlers registered successfully');
    } else {
      logger.warn('Company tracking service not available, skipping handler registration');
    }

    logger.info('All handlers registered successfully:', { events: registeredEvents });
    return registeredEvents;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error('Failed to register handlers:', { error: errorMessage });
    throw error;
  }
} 