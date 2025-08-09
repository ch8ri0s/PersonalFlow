/**
 * Contact Handlers Index
 * Assembles all contact-related handlers into a single registration function
 */
import { IpcMain } from 'electron';
import { logger } from '../../../utils/logger';
import { Services } from '../../../types/serviceManager';
import { rateLimiterManager } from '../../../utils/rateLimiter';

// Import individual handler modules
import { registerCrudHandlers, CRUD_EVENTS } from './crud';
import { registerSearchHandlers, SEARCH_EVENTS } from './search';
import {
  registerTagHandlers,
  registerContactSpecificHandlers,
  TAG_EVENTS,
} from './tags';
import {
  registerImportExportHandlers,
  IMPORT_EXPORT_EVENTS,
} from './importExport';
import {
  registerIntelligenceHandlers,
  INTELLIGENCE_EVENTS,
} from './intelligence';

// Export all events for external use
export const CONTACT_EVENTS = {
  ...CRUD_EVENTS,
  ...SEARCH_EVENTS,
  ...TAG_EVENTS,
  ...IMPORT_EXPORT_EVENTS,
  ...INTELLIGENCE_EVENTS,
  // Contact method events
  ADD_CONTACT_METHOD: 'contact:addContactMethod',
  GET_CONTACT_METHODS: 'contact:getContactMethods',
  UPDATE_CONTACT_METHOD: 'contact:updateContactMethod',
  REMOVE_CONTACT_METHOD: 'contact:removeContactMethod',
  // Address events
  ADD_CONTACT_ADDRESS: 'contact:addContactAddress',
  UPDATE_CONTACT_ADDRESS: 'contact:updateContactAddress',
  REMOVE_CONTACT_ADDRESS: 'contact:removeContactAddress',
  GET_CONTACT_ADDRESSES: 'contact:getContactAddresses',
  // Last contacted event
  UPDATE_LAST_CONTACTED: 'contact:updateLastContacted',
};

/**
 * Register all contact-related IPC handlers
 * Assembles handlers from all contact modules
 */
export async function registerContactHandlers(
  ipcMain: IpcMain,
  services: Services
): Promise<string[]> {
  const registeredEvents: string[] = [];
  const { contactService } = services;

  if (!contactService) {
    throw new Error('Contact service is required');
  }

  try {
    // Initialize rate limiters for contact operations
    rateLimiterManager.initializePredefinedLimiters();

    logger.info('Registering contact handlers...');

    // 1. CRUD Operations
    const { events: crudEvents, config: contactCrudConfig } =
      registerCrudHandlers(ipcMain, services);
    registeredEvents.push(...crudEvents);
    logger.info(`✅ CRUD handlers registered: ${crudEvents.length} events`);

    // 2. Search Operations
    const searchEvents = registerSearchHandlers(
      ipcMain,
      services,
      contactCrudConfig
    );
    registeredEvents.push(...searchEvents);
    logger.info(`✅ Search handlers registered: ${searchEvents.length} events`);

    // 3. Tag Management
    const tagEvents = registerTagHandlers(ipcMain, services, contactCrudConfig);
    registeredEvents.push(...tagEvents);
    logger.info(`✅ Tag handlers registered: ${tagEvents.length} events`);

    // 4. Contact-Specific Handlers (methods, addresses, last contacted)
    const contactSpecificEvents = registerContactSpecificHandlers(
      ipcMain,
      services
    );
    registeredEvents.push(...contactSpecificEvents);
    logger.info(
      `✅ Contact-specific handlers registered: ${contactSpecificEvents.length} events`
    );

    // 5. Import/Export Operations
    const importExportEvents = registerImportExportHandlers(ipcMain, services);
    registeredEvents.push(...importExportEvents);
    logger.info(
      `✅ Import/Export handlers registered: ${importExportEvents.length} events`
    );

    // 6. Intelligence Operations
    const intelligenceEvents = registerIntelligenceHandlers(ipcMain, services);
    registeredEvents.push(...intelligenceEvents);
    logger.info(
      `✅ Intelligence handlers registered: ${intelligenceEvents.length} events`
    );

    logger.info('✅ All contact handlers registered successfully', {
      totalHandlers: registeredEvents.length,
      breakdown: {
        crud: crudEvents.length,
        search: searchEvents.length,
        tags: tagEvents.length,
        contactSpecific: contactSpecificEvents.length,
        importExport: importExportEvents.length,
        intelligence: intelligenceEvents.length,
      },
      events: registeredEvents,
    });

    return registeredEvents;
  } catch (error) {
    logger.error('❌ Failed to register contact handlers', error as Error);
    throw error;
  }
}

export default registerContactHandlers;

// Export individual modules for direct use if needed
export * from './crud';
export * from './search';
export * from './tags';
export * from './importExport';
export * from './intelligence';
export * from './types';
