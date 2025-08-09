/**
 * Contact Handlers Index
 * Assembles all contact-related handlers into a single registration function
 */
import { IpcMain } from 'electron';
import { logger } from '../../../utils/logger';
import { Services } from '../../../types/serviceManager';
import { rateLimiterManager } from '../../../utils/rateLimiter';
import { z } from 'zod';
import {
  ContactEvents,
  ContactCreateInputSchema,
  ContactUpdateInputSchema,
  ContactIdParamSchema,
} from '../../../contracts/contacts';
import {
  UnifiedHandlerFactory as HandlerFactory,
  EntityConfig,
} from '../UnifiedHandlerFactory';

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

// Prefer contract schemas (keep permissive catchall to ease transition)
const contactCreateSchema = ContactCreateInputSchema.catchall(z.any());
const contactUpdateSchema = ContactUpdateInputSchema.catchall(z.any());
const idOnlySchema = ContactIdParamSchema.catchall(z.any());

// Export all events for external use
export const CONTACT_EVENTS = {
  ...ContactEvents,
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
  ipcMain: any,
  services: Services
) {
  const { contactService } = services as any;
  const config: EntityConfig = {
    entityName: 'Contact',
    eventPrefix: 'contact',
    service: contactService,
    schemas: {
      create: contactCreateSchema,
      update: contactUpdateSchema,
      delete: idOnlySchema,
      getById: idOnlySchema,
      custom: {},
    },
    middleware: [],
  };

  const registered: string[] = [];
  registered.push(
    ...HandlerFactory.createCrudHandlers(ipcMain, contactService, config)
  );
  registered.push(
    ...HandlerFactory.createSearchHandler(ipcMain, contactService, config)
  );
  registered.push(
    ...HandlerFactory.createTagHandlers(ipcMain, contactService, config)
  );
  return registered;
}

export default registerContactHandlers;

// Export individual modules for direct use if needed
export * from './crud';
export * from './search';
export * from './tags';
export * from './importExport';
export * from './intelligence';
export * from './types';
