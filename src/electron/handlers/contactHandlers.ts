/**
 * Contact management IPC handlers
 * Handles all IPC requests related to contacts, notes, and reminders
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Contact } from '../../types/database';
import { ContactService, ServiceResult, ContactFilter } from '../../types/services';
import { IpcEvents } from '../../types/ipc';
import { Services } from '../../types/serviceManager';
import {
  withErrorHandling,
  withServiceCall,
  validateRequiredParams,
  validateParamTypes,
  createSuccessResult,
  createErrorResult,
  createEmptyArrayResult,
  IpcErrorCode
} from '../../utils/ipcErrorHandler';

interface ContactUpdateData {
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string;
  company?: string;
  job_title?: string;
  notes?: string[];
  linkedin?: string;
  twitter?: string;
  website?: string;
  description?: string;
  tags?: string[];
  updated_at?: string | number;
  [key: string]: any;
}


// Extended ContactService interface to include missing methods
interface ExtendedContactService extends ContactService {
  addTag: (id: string, tag: string) => Promise<any>;
  removeTag: (id: string, tag: string) => Promise<any>;
  getContactTags: (id: string) => Promise<string[]>;
  updateLastContacted: (id: string, date?: string) => Promise<any>;
  update: (id: string, data: Partial<Contact>) => Promise<ServiceResult<Contact>>;
  addContactAddress: (contactId: string, addressData: any) => Promise<any>;
  updateContactAddress: (addressId: string, updates: any) => Promise<any>;
  removeContactAddress: (addressId: string) => Promise<any>;
  getContactAddresses: (contactId: string) => Promise<any>;
}

// Validate and transform contact data
function validateAndTransformContactData(data: unknown): Partial<Contact> | null {
  // First, just log the raw input
  logger.debug('Raw input to validateAndTransformContactData:', {
    data: JSON.stringify(data),
    type: typeof data,
    isNull: data === null,
    isArray: Array.isArray(data)
  });

  // Handle basic validation
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    logger.debug('Data is not a valid object');
    return null;
  }

  // Try to safely access properties
  try {
    const record = data as Record<string, any>;
    const keys = Object.keys(record);
    logger.debug('Data keys:', keys);

    // Accept any data as long as it has at least one field and is an object
    // Don't filter by allowed fields - this may be causing issues
    if (keys.length === 0) {
      logger.debug('Data has no keys');
      return null;
    }

    // Convert to a simple record with only primitive values
    const result: Partial<Contact> = {};
    
    // Whitelist of valid fields
    const validFields = [
      'first_name', 'last_name', 'email', 'phone', 'company', 
      'job_title', 'notes', 'description', 'linkedin', 
      'twitter', 'website', 'updated_at'
    ];
    
    for (const key of validFields) {
      if (key in record && (
        typeof record[key] === 'string' || 
        typeof record[key] === 'number' || 
        record[key] === null ||
        record[key] === undefined
      )) {
        result[key as keyof Contact] = record[key];
      }
    }
    
    logger.debug('Filtered data:', {
      keysFound: Object.keys(result),
      result: JSON.stringify(result)
    });
    
    return Object.keys(result).length > 0 ? result : null;
  } catch (err) {
    const error = err as Error;
    logger.error('Error in validateAndTransformContactData:', { message: error.message, stack: error.stack });
    return null;
  }
}


export const CONTACT_EVENTS = {
  CREATE: 'contact:create',
  UPDATE: 'contact:update',
  DELETE: 'contact:delete',
  GET_ALL: 'contact:getAll',
  GET_RECENT: 'contact:getRecent',
  GET_BY_ID: 'contact:getById',
  GET_BY_USER: 'contact:getByUser',
  GET_BY_ORG: 'contact:getByOrg',
  SEARCH: 'contact:search',
  ADD_TAG: 'contact:addTag',
  REMOVE_TAG: 'contact:removeTag',
  GET_TAGS: 'contact:getTags',
  UPDATE_TAGS: 'contact:updateTags',
  UPDATE_LAST_CONTACTED: 'contact:updateLastContacted',
  IMPORT: 'contact:import',
  EXPORT: 'contact:export',
};

/**
 * Register contact-related IPC handlers
 */
export function registerContactHandlers(ipcMain: IpcMain, services: Services): string[] {
  const registeredEvents: string[] = [];
  const { contactService } = services;

  if (!contactService) {
    throw new Error('Contact service is required');
  }

  try {
    // Create contact
    ipcMain.handle(CONTACT_EVENTS.CREATE, withErrorHandling(async (event, contactData: Partial<Contact>) => {
      const validation = validateRequiredParams({ contactData }, ['contactData']);
      if (validation) return validation;

      logger.info('Creating new contact:', contactData);
      return await withServiceCall(
        'ContactService',
        contactService,
        () => contactService.create(contactData),
        { operation: 'create contact' }
      );
    }, { context: 'Contact Handler', operation: 'Create Contact' }));
    registeredEvents.push(CONTACT_EVENTS.CREATE);

    // Update contact
    ipcMain.handle(CONTACT_EVENTS.UPDATE, withErrorHandling(async (event, id: string, contactData: unknown) => {
      const validation = validateRequiredParams({ id, contactData }, ['id', 'contactData']);
      if (validation) return validation;

      const typeValidation = validateParamTypes({ id }, { id: 'string' });
      if (typeValidation) return typeValidation;

      if (typeof contactData !== 'object' || Array.isArray(contactData) || contactData === null) {
        return createErrorResult(new Error('Contact data must be an object'), IpcErrorCode.VALIDATION_ERROR);
      }
        
      const updateData = contactData as Partial<Contact>;
      
      // Ensure updated_at is properly formatted
      if (!updateData.updated_at) {
        updateData.updated_at = new Date().toISOString();
      } else if (typeof updateData.updated_at === 'number') {
        updateData.updated_at = new Date(updateData.updated_at).toISOString();
      }
      
      logger.debug('Updating contact with data:', {
        id,
        fields: Object.keys(updateData)
      });
      
      return await withServiceCall(
        'ContactService',
        contactService,
        () => contactService.update(id, updateData),
        { operation: 'update contact' }
      );
    }, { context: 'Contact Handler', operation: 'Update Contact' }));
    registeredEvents.push(CONTACT_EVENTS.UPDATE);

    // Delete contact
    ipcMain.handle(CONTACT_EVENTS.DELETE, withErrorHandling(async (event, id: string) => {
      const validation = validateRequiredParams({ id }, ['id']);
      if (validation) return validation;

      logger.info('Deleting contact:', { id });
      const result = await withServiceCall(
        'ContactService',
        contactService,
        () => contactService.delete(id),
        { operation: 'delete contact' }
      );
      
      // For backwards compatibility, return just the success value
      return createSuccessResult(result.data || false);
    }, { context: 'Contact Handler', operation: 'Delete Contact' }));
    registeredEvents.push(CONTACT_EVENTS.DELETE);

    // Get all contacts
    ipcMain.handle(CONTACT_EVENTS.GET_ALL, withErrorHandling(async (event, filters: unknown) => {
      // Validate and transform filters
      const validatedFilters: ContactFilter = {};
      
      if (filters && typeof filters === 'object' && !Array.isArray(filters)) {
        const rawFilters = filters as Record<string, unknown>;
        
        // Only copy known filter properties with correct types
        if (typeof rawFilters.user_id === 'string') validatedFilters.user_id = rawFilters.user_id;
        if (typeof rawFilters.org_id === 'string') validatedFilters.org_id = rawFilters.org_id;
        if (typeof rawFilters.search === 'string') validatedFilters.search = rawFilters.search;
        if (typeof rawFilters.sort === 'string') validatedFilters.sort = rawFilters.sort;
        if (rawFilters.order === 'ASC' || rawFilters.order === 'DESC') validatedFilters.order = rawFilters.order;
        if (typeof rawFilters.limit === 'number') validatedFilters.limit = rawFilters.limit;
        if (typeof rawFilters.offset === 'number') validatedFilters.offset = rawFilters.offset;
      }

      return await withServiceCall(
        'ContactService',
        contactService,
        async () => {
          const contacts = await contactService.getAll(validatedFilters);
          return createSuccessResult(contacts);
        },
        { operation: 'get all contacts' }
      );
    }, { context: 'Contact Handler', operation: 'Get All Contacts' }));
    registeredEvents.push(CONTACT_EVENTS.GET_ALL);

    // Get recent contacts
    ipcMain.handle(CONTACT_EVENTS.GET_RECENT, withErrorHandling(async (event, limit?: number) => {
      const recentLimit = typeof limit === 'number' && limit > 0 ? limit : 10;
      
      return await withServiceCall(
        'ContactService',
        contactService,
        async () => {
          const contacts = await contactService.getAll({
            sort: 'updated_at',
            order: 'DESC',
            limit: recentLimit
          });
          return createSuccessResult(contacts);
        },
        { operation: 'get recent contacts' }
      );
    }, { context: 'Contact Handler', operation: 'Get Recent Contacts' }));
    registeredEvents.push(CONTACT_EVENTS.GET_RECENT);

    // Get contact by ID
    ipcMain.handle(CONTACT_EVENTS.GET_BY_ID, withErrorHandling(async (event, id: string) => {
      const validation = validateRequiredParams({ id }, ['id']);
      if (validation) return validation;

      logger.info('Fetching contact by ID:', { id });
      return await withServiceCall(
        'ContactService',
        contactService,
        async () => {
          const contact = await contactService.getById(id);
          return createSuccessResult(contact);
        },
        { operation: 'get contact by ID' }
      );
    }, { context: 'Contact Handler', operation: 'Get Contact By ID' }));
    registeredEvents.push(CONTACT_EVENTS.GET_BY_ID);

    // Get contacts by user
    ipcMain.handle(CONTACT_EVENTS.GET_BY_USER, withErrorHandling(async (event, userId: unknown) => {
      const typeValidation = validateParamTypes({ userId }, { userId: 'string' });
      if (typeValidation) return typeValidation;

      return await withServiceCall(
        'ContactService',
        contactService,
        async () => {
          const contacts = await contactService.getByUser(userId as string);
          return createSuccessResult(contacts);
        },
        { operation: 'get contacts by user' }
      );
    }, { context: 'Contact Handler', operation: 'Get Contacts By User' }));
    registeredEvents.push(CONTACT_EVENTS.GET_BY_USER);

    // Get contacts by organization
    ipcMain.handle(CONTACT_EVENTS.GET_BY_ORG, withErrorHandling(async (event, orgId: unknown) => {
      const typeValidation = validateParamTypes({ orgId }, { orgId: 'string' });
      if (typeValidation) return typeValidation;

      return await withServiceCall(
        'ContactService',
        contactService,
        async () => {
          const contacts = await contactService.getByOrg(orgId as string);
          return createSuccessResult(contacts);
        },
        { operation: 'get contacts by organization' }
      );
    }, { context: 'Contact Handler', operation: 'Get Contacts By Organization' }));
    registeredEvents.push(CONTACT_EVENTS.GET_BY_ORG);

    // Search contacts
    ipcMain.handle(CONTACT_EVENTS.SEARCH, withErrorHandling(async (event, query: string) => {
      const validation = validateRequiredParams({ query }, ['query']);
      if (validation) return validation;

      logger.info('Searching contacts:', { query });
      return await withServiceCall(
        'ContactService',
        contactService,
        async () => {
          const contacts = await contactService.search(query);
          return createSuccessResult(contacts);
        },
        { operation: 'search contacts' }
      );
    }, { context: 'Contact Handler', operation: 'Search Contacts' }));
    registeredEvents.push(CONTACT_EVENTS.SEARCH);

    // Add tag to contact
    ipcMain.handle(
      CONTACT_EVENTS.ADD_TAG,
      withErrorHandling(async (event, id: string, tag: string) => {
        const validation = validateRequiredParams({ id, tag }, ['id', 'tag']);
        if (validation) return validation;

        logger.info(`Adding tag "${tag}" to contact: ${id}`);
        return await withServiceCall(
          'ContactService',
          contactService,
          () => contactService.addTag(id, tag),
          { operation: 'add tag to contact' }
        );
      }, { context: 'Contact Handler', operation: 'Add Tag To Contact' })
    );
    registeredEvents.push(CONTACT_EVENTS.ADD_TAG);

    // Remove tag from contact
    ipcMain.handle(
      CONTACT_EVENTS.REMOVE_TAG,
      withErrorHandling(async (event, id: string, tag: string) => {
        const validation = validateRequiredParams({ id, tag }, ['id', 'tag']);
        if (validation) return validation;

        logger.info(`Removing tag "${tag}" from contact: ${id}`);
        return await withServiceCall(
          'ContactService',
          contactService,
          () => contactService.removeTag(id, tag),
          { operation: 'remove tag from contact' }
        );
      }, { context: 'Contact Handler', operation: 'Remove Tag From Contact' })
    );
    registeredEvents.push(CONTACT_EVENTS.REMOVE_TAG);

    // Get tags for contact
    ipcMain.handle(CONTACT_EVENTS.GET_TAGS, withErrorHandling(async (event, id: string) => {
      const validation = validateRequiredParams({ id }, ['id']);
      if (validation) return validation;

      logger.info(`Getting tags for contact: ${id}`);
      return await withServiceCall(
        'ContactService',
        contactService,
        async () => {
          const tags = await contactService.getContactTags(id);
          return createSuccessResult(tags);
        },
        { operation: 'get contact tags' }
      );
    }, { context: 'Contact Handler', operation: 'Get Contact Tags' }));
    registeredEvents.push(CONTACT_EVENTS.GET_TAGS);

    // Update last contacted date
    ipcMain.handle(
      CONTACT_EVENTS.UPDATE_LAST_CONTACTED,
      withErrorHandling(async (event, id: string, date?: string) => {
        const validation = validateRequiredParams({ id }, ['id']);
        if (validation) return validation;

        logger.info(`Updating last contacted date for contact: ${id}`);
        return await withServiceCall(
          'ContactService',
          contactService,
          () => contactService.updateLastContacted(id, date),
          { operation: 'update last contacted date' }
        );
      }, { context: 'Contact Handler', operation: 'Update Last Contacted' })
    );
    registeredEvents.push(CONTACT_EVENTS.UPDATE_LAST_CONTACTED);

    // ===== ADDRESS MANAGEMENT HANDLERS =====
    
    // Add address to contact
    ipcMain.handle('contact:add-address', withErrorHandling(async (event, contactId: string, addressData: any) => {
      const validation = validateRequiredParams({ contactId, addressData }, ['contactId', 'addressData']);
      if (validation) return validation;

      logger.info('Adding address to contact:', { contactId, type: addressData.type });
      return await withServiceCall(
        'ContactService',
        contactService,
        () => (contactService as ExtendedContactService).addContactAddress(contactId, addressData),
        { operation: 'add contact address' }
      );
    }, { context: 'Contact Handler', operation: 'Add Contact Address' }));
    registeredEvents.push('contact:add-address');

    // Update contact address
    ipcMain.handle('contact:update-address', withErrorHandling(async (event, addressId: string, updates: any) => {
      const validation = validateRequiredParams({ addressId, updates }, ['addressId', 'updates']);
      if (validation) return validation;

      logger.info('Updating contact address:', { addressId });
      return await withServiceCall(
        'ContactService',
        contactService,
        () => (contactService as ExtendedContactService).updateContactAddress(addressId, updates),
        { operation: 'update contact address' }
      );
    }, { context: 'Contact Handler', operation: 'Update Contact Address' }));
    registeredEvents.push('contact:update-address');

    // Remove contact address
    ipcMain.handle('contact:remove-address', withErrorHandling(async (event, addressId: string) => {
      const validation = validateRequiredParams({ addressId }, ['addressId']);
      if (validation) return validation;

      logger.info('Removing contact address:', { addressId });
      return await withServiceCall(
        'ContactService',
        contactService,
        () => (contactService as ExtendedContactService).removeContactAddress(addressId),
        { operation: 'remove contact address' }
      );
    }, { context: 'Contact Handler', operation: 'Remove Contact Address' }));
    registeredEvents.push('contact:remove-address');

    // Get contact addresses
    ipcMain.handle('contact:get-addresses', withErrorHandling(async (event, contactId: string) => {
      const validation = validateRequiredParams({ contactId }, ['contactId']);
      if (validation) return validation;

      logger.info('Getting contact addresses:', { contactId });
      return await withServiceCall(
        'ContactService',
        contactService,
        () => (contactService as ExtendedContactService).getContactAddresses(contactId),
        { operation: 'get contact addresses' }
      );
    }, { context: 'Contact Handler', operation: 'Get Contact Addresses' }));
    registeredEvents.push('contact:get-addresses');

    logger.info('Contact handlers registered successfully');
    return registeredEvents;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error('Error registering contact handlers:', { error: errorMessage });

    // Clean up any registered handlers
    registeredEvents.forEach((eventName) => {
      try {
        ipcMain.removeHandler(eventName);
        logger.info(`Removed handler for event: ${eventName}`);
      } catch (cleanupError) {
        const cleanupErrorMessage = cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
        logger.error(`Error removing handler for ${eventName}:`, { error: cleanupErrorMessage });
      }
    });

    throw error;
  }
}
