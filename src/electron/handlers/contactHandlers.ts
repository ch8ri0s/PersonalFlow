/**
 * Contact management IPC handlers
 * Handles all IPC requests related to contacts, notes, and reminders
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Contact } from '../../types/database';
import { ContactService, ServiceResult, ContactFilter } from '../../types/services';
import { IPCEvents, IPCHandler } from '../../types/ipc';
import { Services } from '../../types/serviceManager';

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

interface ContactUpdateResponse {
  success: boolean;
  data: Contact | null;
  error?: string;
}

// Extended ContactService interface to include missing methods
interface ExtendedContactService extends ContactService {
  addTag: (id: string, tag: string) => Promise<any>;
  removeTag: (id: string, tag: string) => Promise<any>;
  getContactTags: (id: string) => Promise<string[]>;
  updateLastContacted: (id: string, date?: string) => Promise<any>;
  update: (id: string, data: Partial<Contact>) => Promise<ServiceResult<Contact>>;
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

interface ContactResponse<T> {
  success: boolean;
  error?: string;
  data: T;
  total?: number;
}

export const CONTACT_EVENTS = {
  CREATE: 'contact:create',
  UPDATE: 'contact:update',
  DELETE: 'contact:delete',
  GET_ALL: 'contact:getAll',
  GET_BY_ID: 'contact:getById',
  GET_BY_USER: 'contact:getByUser',
  GET_BY_ORG: 'contact:getByOrg',
  SEARCH: 'contact:search',
  ADD_TAG: IPCEvents.CONTACT_ADD_TAG,
  REMOVE_TAG: IPCEvents.CONTACT_REMOVE_TAG,
  GET_TAGS: IPCEvents.CONTACT_GET_TAGS,
  UPDATE_TAGS: IPCEvents.CONTACT_UPDATE_TAGS,
  UPDATE_LAST_CONTACTED: IPCEvents.CONTACT_UPDATE_LAST_CONTACTED,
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
    ipcMain.handle(CONTACT_EVENTS.CREATE, async (event, contactData: Partial<Contact>) => {
      try {
        if (!contactData) {
          throw new Error('Contact data is required');
        }

        logger.info('Creating new contact:', contactData);
        const result = await contactService.create(contactData);
        return result;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('Error creating contact:', { error: errorMessage });
        return {
          success: false,
          error: errorMessage,
          code: 500,
        };
      }
    });
    registeredEvents.push(CONTACT_EVENTS.CREATE);

    // Update contact
    ipcMain.handle(CONTACT_EVENTS.UPDATE, async (event, id: string, contactData: unknown) => {
      try {
        // Basic validation
        if (!id || typeof id !== 'string') {
          return { success: false, error: 'Contact ID is required', data: null };
        }
        
        if (!contactData || typeof contactData !== 'object' || Array.isArray(contactData)) {
          return { success: false, error: 'Contact data must be an object', data: null };
        }
        
        // Since we can't access db directly, use the simpler approach:
        // Just pass through the data to the service layer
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
        
        // Call the service to handle the update
        const result = await contactService.update(id, updateData);
        return result;
      } catch (error) {
        // Catch any other errors
        const errorMsg = error instanceof Error ? error.message : String(error);
        logger.error('Error in update handler:', { message: errorMsg });
        return { success: false, error: errorMsg, data: null };
      }
    });
    registeredEvents.push(CONTACT_EVENTS.UPDATE);

    // Delete contact
    ipcMain.handle(CONTACT_EVENTS.DELETE, async (event, id) => {
      try {
        if (!id) {
          throw new Error('Contact ID is required');
        }

        logger.info('Deleting contact:', id);
        const result = await contactService.delete(id);
        return result.success;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('Error deleting contact:', { error: errorMessage });
        throw error;
      }
    });
    registeredEvents.push(CONTACT_EVENTS.DELETE);

    // Get all contacts
    ipcMain.handle(CONTACT_EVENTS.GET_ALL, async (event, filters: unknown) => {
      try {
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

        const contacts = await contactService.getAll(validatedFilters);
        return {
          success: true,
          data: contacts,
        };
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('Error getting contacts:', { error: errorMessage });
        return {
          success: false,
          error: errorMessage,
          data: [],
        };
      }
    });
    registeredEvents.push(CONTACT_EVENTS.GET_ALL);

    // Get contact by ID
    ipcMain.handle(CONTACT_EVENTS.GET_BY_ID, async (event, id: string) => {
      try {
        if (!id) {
          throw new Error('Contact ID is required');
        }

        logger.info('Fetching contact by ID:', { id });
        const contact = await contactService.getById(id);
        return contact;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('Error fetching contact by ID:', { error: errorMessage });
        throw error;
      }
    });
    registeredEvents.push(CONTACT_EVENTS.GET_BY_ID);

    // Get contacts by user
    ipcMain.handle(CONTACT_EVENTS.GET_BY_USER, async (event, userId: unknown) => {
      try {
        if (typeof userId !== 'string') {
          throw new Error('User ID must be a string');
        }

        const contacts = await contactService.getByUser(userId);
        return {
          success: true,
          data: contacts,
        };
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('Error getting contacts by user:', { error: errorMessage });
        return {
          success: false,
          error: errorMessage,
          data: [],
        };
      }
    });
    registeredEvents.push(CONTACT_EVENTS.GET_BY_USER);

    // Get contacts by organization
    ipcMain.handle(CONTACT_EVENTS.GET_BY_ORG, async (event, orgId: unknown) => {
      try {
        if (typeof orgId !== 'string') {
          throw new Error('Organization ID must be a string');
        }

        const contacts = await contactService.getByOrg(orgId);
        return {
          success: true,
          data: contacts,
        };
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('Error getting contacts by organization:', { error: errorMessage });
        return {
          success: false,
          error: errorMessage,
          data: [],
        };
      }
    });
    registeredEvents.push(CONTACT_EVENTS.GET_BY_ORG);

    // Search contacts
    ipcMain.handle(CONTACT_EVENTS.SEARCH, async (event, query: string) => {
      try {
        if (!query) {
          throw new Error('Search query is required');
        }

        logger.info('Searching contacts:', { query });
        const contacts = await contactService.search(query);
        return contacts;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('Error searching contacts:', { error: errorMessage });
        throw error;
      }
    });
    registeredEvents.push(CONTACT_EVENTS.SEARCH);

    // Add tag to contact
    ipcMain.handle(
      CONTACT_EVENTS.ADD_TAG,
      async (event, id: string, tag: string) => {
        try {
          if (!id) {
            throw new Error('Contact ID is required');
          }
          if (!tag) {
            throw new Error('Tag is required');
          }

          logger.info(`Adding tag "${tag}" to contact: ${id}`);
          const result = await contactService.addTag(id, tag);
          return result;
        } catch (err) {
          const error = err instanceof Error ? err : new Error(String(err));
          logger.error('Error adding tag to contact:', {
            message: error.message,
            id,
            tag,
          });
          throw error;
        }
      }
    );
    registeredEvents.push(CONTACT_EVENTS.ADD_TAG);

    // Remove tag from contact
    ipcMain.handle(
      CONTACT_EVENTS.REMOVE_TAG,
      async (event, id: string, tag: string) => {
        try {
          if (!id) {
            throw new Error('Contact ID is required');
          }
          if (!tag) {
            throw new Error('Tag is required');
          }

          logger.info(`Removing tag "${tag}" from contact: ${id}`);
          const result = await contactService.removeTag(id, tag);
          return result;
        } catch (err) {
          const error = err instanceof Error ? err : new Error(String(err));
          logger.error('Error removing tag from contact:', {
            message: error.message,
            id,
            tag,
          });
          throw error;
        }
      }
    );
    registeredEvents.push(CONTACT_EVENTS.REMOVE_TAG);

    // Get tags for contact
    ipcMain.handle(CONTACT_EVENTS.GET_TAGS, async (event, id: string) => {
      try {
        if (!id) {
          throw new Error('Contact ID is required');
        }

        logger.info(`Getting tags for contact: ${id}`);
        const tags = await contactService.getContactTags(id);
        return tags;
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        logger.error('Error getting tags for contact:', {
          message: error.message,
          id,
        });
        throw error;
      }
    });
    registeredEvents.push(CONTACT_EVENTS.GET_TAGS);

    // Update last contacted date
    ipcMain.handle(
      CONTACT_EVENTS.UPDATE_LAST_CONTACTED,
      async (event, id: string, date?: string) => {
        try {
          if (!id) {
            throw new Error('Contact ID is required');
          }

          logger.info(`Updating last contacted date for contact: ${id}`);
          const result = await contactService.updateLastContacted(id, date);
          return result;
        } catch (err) {
          const error = err instanceof Error ? err : new Error(String(err));
          logger.error('Error updating last contacted date:', {
            message: error.message,
            id,
          });
          throw error;
        }
      }
    );
    registeredEvents.push(CONTACT_EVENTS.UPDATE_LAST_CONTACTED);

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
