/**
 * Contact Handlers Index
 * Assembles all contact-related handlers into a single registration function
 */
import { IpcMain } from 'electron';
import { logger } from '../../../utils/logger';
import { Services } from '../../../types/serviceManager';
import { rateLimiterManager } from '../../../utils/rateLimiter';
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

// Enforce strict schemas (reject unknown fields)
const contactCreateSchema = ContactCreateInputSchema.strict();
const contactUpdateSchema = ContactUpdateInputSchema.strict();
const idOnlySchema = ContactIdParamSchema.strict();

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
  const registered: string[] = [];
  
  // Use the comprehensive CRUD handlers that properly handle ServiceResult format
  const crudResult = registerCrudHandlers(ipcMain, services);
  registered.push(...crudResult.events);
  
  // Register other handler modules - pass the config from CRUD handlers
  registered.push(...registerSearchHandlers(ipcMain, services, crudResult.config));
  registered.push(...registerTagHandlers(ipcMain, services, crudResult.config));
  registered.push(...registerContactSpecificHandlers(ipcMain, services));
  registered.push(...registerImportExportHandlers(ipcMain, services));
  registered.push(...registerIntelligenceHandlers(ipcMain, services));
  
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
