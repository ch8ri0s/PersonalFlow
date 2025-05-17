/**
 * Contact management IPC handlers
 * Handles all IPC requests related to contacts, notes, and reminders
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Contact } from '../../types/database';
import { ContactService, ServiceResult } from '../../types/services';
import { IPCEvents, IPCHandler } from '../../types/ipc';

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
  UPDATE_LAST_CONTACTED: IPCEvents.CONTACT_UPDATE_LAST_CONTACTED,
  IMPORT: 'contact:import',
  EXPORT: 'contact:export',
};

interface ContactFilter {
  user_id?: string;
  org_id?: string;
  search?: string;
  sort?: string;
  order?: 'ASC' | 'DESC';
  limit?: number;
  offset?: number;
}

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
    logger.error('Error in validateAndTransformContactData:', err);
    return null;
  }
}

/*
 * Contact management IPC handlers
 *
 * Pattern: All IPC handlers for contacts are registered here. This function should be called ONCE from the main process entry (e.g., main.ts) after services are initialized. Do not register handlers for this domain anywhere else.
 */
/**
 * Register all contact-related IPC handlers
 * @param ipcMain - The Electron IPC main instance
 * @param contactService - The contact service instance
 * @returns Array of registered event names
 */
export function registerContactHandlers(
  ipcMain: IpcMain,
  contactService: ExtendedContactService
): string[] {
  if (!ipcMain) {
    throw new Error('ipcMain is required');
  }
  if (!contactService) {
    throw new Error('contactService is required');
  }

  const registeredEvents: string[] = [];

  try {
    // Create contact
    ipcMain.handle(CONTACT_EVENTS.CREATE, async (event, contactData) => {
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
      logger.debug('Contact update requested:', { id });
      
      try {
        // Basic validation
        if (!id || typeof id !== 'string') {
          logger.error('Invalid contact ID:', { id });
          return { success: false, error: 'Contact ID is required and must be a string', data: null };
        }
        
        if (!contactData || typeof contactData !== 'object' || Array.isArray(contactData)) {
          logger.error('Invalid contact data:', { type: typeof contactData });
          return { success: false, error: 'Contact data must be an object', data: null };
        }
        
        // Check the database schema to get actual columns
        const tableInfo = await contactService['#db'].dbAll("PRAGMA table_info(people)");
        const validColumns = tableInfo.map(col => col.name);
        logger.debug('Available columns in people table:', validColumns);
        
        // Only include fields that exist in the database
        const filteredData: Record<string, any> = {};
        const inputData = contactData as Record<string, any>;
        
        for (const [key, value] of Object.entries(inputData)) {
          if (validColumns.includes(key)) {
            filteredData[key] = value;
          } else {
            logger.debug(`Skipping non-existent column: ${key}`);
          }
        }
        
        if (Object.keys(filteredData).length === 0) {
          return { success: false, error: 'No valid fields to update', data: null };
        }
        
        // Always include updated_at
        if (!filteredData.updated_at) {
          filteredData.updated_at = new Date().toISOString();
        }
        
        const result = await contactService.update(id, filteredData);
        return result;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('Error in contact update handler:', { error: errorMessage });
        return { success: false, error: errorMessage, data: null };
      }
    });
      } catch (error) {
        logger.error('Error updating contact:', { id, error });
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
          data: null
        } as ContactUpdateResponse;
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
    ipcMain.handle(
      CONTACT_EVENTS.GET_ALL,
      async (event, params?: ContactFilter) => {
        try {
          logger.info('Fetching all contacts with params:', params || {});
          const contacts = await contactService.getAll();
          return contacts;
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : String(error);
          logger.error('Error fetching contacts:', { error: errorMessage });
          throw new Error(`Failed to fetch contacts: ${errorMessage}`);
        }
      }
    );
    registeredEvents.push(CONTACT_EVENTS.GET_ALL);

    // Get contact by ID
    ipcMain.handle(CONTACT_EVENTS.GET_BY_ID, async (event, id) => {
      try {
        if (!id) {
          throw new Error('Contact ID is required');
        }

        logger.info('Fetching contact by ID:', id);
        const contact = await contactService.getById(id);
        return contact;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('Error fetching contact by ID:', { error: errorMessage });
        throw error;
      }
    });
    registeredEvents.push(CONTACT_EVENTS.GET_BY_ID);

    // Get contacts by user ID
    ipcMain.handle(CONTACT_EVENTS.GET_BY_USER, async (event, userId) => {
      try {
        if (!userId) {
          throw new Error('User ID is required');
        }

        logger.info('Fetching contacts for user:', userId);
        const contacts = await contactService.getByUser(userId);
        return contacts;
      } catch (error) {
        logger.error('Error fetching contacts by user:', error);
        throw error;
      }
    });
    registeredEvents.push(CONTACT_EVENTS.GET_BY_USER);

    // Get contacts by organization ID
    ipcMain.handle(CONTACT_EVENTS.GET_BY_ORG, async (event, orgId) => {
      try {
        if (!orgId) {
          throw new Error('Organization ID is required');
        }

        logger.info('Fetching contacts for organization:', orgId);
        const contacts = await contactService.getByOrg(orgId);
        return contacts;
      } catch (error) {
        logger.error('Error fetching contacts by organization:', error);
        throw error;
      }
    });
    registeredEvents.push(CONTACT_EVENTS.GET_BY_ORG);

    // Search contacts
    ipcMain.handle(CONTACT_EVENTS.SEARCH, async (event, query) => {
      try {
        if (!query) {
          throw new Error('Search query is required');
        }

        logger.info('Searching contacts:', query);
        const contacts = await contactService.search(query);
        return contacts;
      } catch (error) {
        logger.error('Error searching contacts:', error);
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
