import { IpcMain } from 'electron';
import { Services } from '../../types/serviceManager';
import { logger } from '../../utils/logger';
import { HandlerRegistry, HandlerRegistryConfig } from './HandlerRegistry';

// Re-export legacy handler registration functions for backward compatibility
export { registerSystemHandlers } from './systemHandlers';
export { registerContactHandlers } from './contactHandlers';
export { registerOrganizationHandlers } from './organizationHandlers';
export { registerAIHandlers } from './aiHandlers';
export { registerContactEnhancementHandlers } from './contactEnhancementHandlers';
export { registerLinkedInScraperHandlers } from './LinkedInScraperHandlers';
export { registerCompanyTrackingHandlers } from './companyTrackingHandlers';
export { registerEnrichmentHandlers } from './enrichmentHandlers';
export { registerOpikHandlers } from './opikHandlers';

/**
 * Register all IPC handlers using the new dynamic registry
 * 
 * This function now uses the HandlerRegistry for automatic discovery
 * and registration of handlers, significantly reducing boilerplate code.
 */
export async function registerHandlers(
  ipcMain: IpcMain, 
  services: Services,
  config?: HandlerRegistryConfig
): Promise<string[]> {
  try {
    logger.info('Starting handler registration with dynamic registry');

    // Use the new handler registry for automatic registration
    const results = await HandlerRegistry.registerAll(ipcMain, services, config);

    // Log registration results
    if (results.errors.length > 0) {
      logger.warn('Some handlers failed to register:', { errors: results.errors });
    }

    logger.info('Handler registration completed', {
      totalHandlers: results.totalHandlers,
      totalEntities: results.totalEntities,
      registrationTime: `${results.registrationTime}ms`,
      entities: results.entities.map(e => ({
        name: e.entityName,
        handlers: e.registeredEvents.length
      }))
    });

    // Return all registered event names for backward compatibility
    return results.entities.flatMap(entity => entity.registeredEvents);

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error('Failed to register handlers:', { error: errorMessage });
    throw error;
  }
}

/**
 * Get handler performance statistics
 */
export function getHandlerStatistics() {
  return HandlerRegistry.getStatistics();
}

/**
 * Clear handler caches
 */
export function clearHandlerCaches(pattern?: string) {
  HandlerRegistry.clearAllCaches();
}

/**
 * Legacy synchronous registration function for backward compatibility
 * @deprecated Use the async registerHandlers function instead
 */
export function registerHandlersSync(ipcMain: IpcMain, services: Services): string[] {
  logger.warn('Using deprecated synchronous handler registration');
  
  const registeredEvents: string[] = [];

  try {
    // Import and register legacy handlers synchronously
    const { registerSystemHandlers } = require('./systemHandlers');
    const { registerContactHandlers } = require('./contactHandlers');
    const { registerOrganizationHandlers } = require('./organizationHandlers');
    const { registerAIHandlers } = require('./aiHandlers');
    const { registerContactEnhancementHandlers } = require('./contactEnhancementHandlers');
    const { registerOpikHandlers } = require('./opikHandlers');
    
    registeredEvents.push(...registerSystemHandlers(ipcMain, services));
    registeredEvents.push(...registerContactHandlers(ipcMain, services));
    registeredEvents.push(...registerOrganizationHandlers(ipcMain, services));
    registeredEvents.push(...registerAIHandlers(ipcMain, services));
    registeredEvents.push(...registerContactEnhancementHandlers(ipcMain, services));
    
    // Register Opik handlers if available
    if (services.opikService) {
      registerOpikHandlers();
      registeredEvents.push('opik:getConfiguration', 'opik:updateConfiguration', 'opik:setEnabled', 'opik:isEnabled', 'opik:createTrace', 'opik:completeTrace', 'opik:addFeedbackScore', 'opik:createDataset', 'opik:testConnection');
    }
    
    // Optional handlers
    if (services.linkedInScraperService) {
      const { registerLinkedInScraperHandlers } = require('./LinkedInScraperHandlers');
      registeredEvents.push(...registerLinkedInScraperHandlers(ipcMain, services));
    }

    if (services.companyTrackingService) {
      const { registerCompanyTrackingHandlers } = require('./companyTrackingHandlers');
      registeredEvents.push(...registerCompanyTrackingHandlers(ipcMain, services));
    }

    // Register enrichment handlers if contact enhancement service is available
    if (services.contactEnhancementService && services.db) {
      const { registerEnrichmentHandlers } = require('./enrichmentHandlers');
      registeredEvents.push(...registerEnrichmentHandlers());
    }

    logger.info('Legacy handler registration completed', { events: registeredEvents });
    return registeredEvents;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error('Failed to register handlers (legacy):', { error: errorMessage });
    throw error;
  }
}