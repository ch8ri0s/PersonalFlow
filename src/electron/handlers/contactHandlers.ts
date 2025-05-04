/**
 * Contact management IPC handlers
 * Handles all IPC requests related to contacts, notes, and reminders
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Contact } from '../../types/database';
import { ContactService } from '../../types/services';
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

/**
 * Register all contact-related IPC handlers
 * @param ipcMain - The Electron IPC main instance
 * @param contactService - The contact service instance
 * @returns Array of registered event names
 */
export function registerContactHandlers(
  ipcMain: IpcMain,
  contactService: ContactService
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
        // Return the entire result object with success flag and data
        return result;
      } catch (error) {
        logger.error('Error creating contact:', {
          error: error instanceof Error ? error.message : String(error),
        });
        // Return a properly formatted error response
        return {
          success: false,
          error: error instanceof Error ? error.message : String(error),
          code: 500,
        };
      }
    });
    registeredEvents.push(CONTACT_EVENTS.CREATE);

    // Update contact
    ipcMain.handle(CONTACT_EVENTS.UPDATE, async (event, id, contactData) => {
      try {
        if (!id) {
          throw new Error('Contact ID is required');
        }
        if (!contactData) {
          throw new Error('Contact data is required');
        }

        logger.info('Updating contact:', { id, ...contactData });
        const result = await contactService.update(id, contactData);
        // Return the entire result object with success flag and data
        return result;
      } catch (error) {
        logger.error('Error updating contact:', {
          error: error instanceof Error ? error.message : String(error),
        });
        // Return a properly formatted error response
        return {
          success: false,
          error: error instanceof Error ? error.message : String(error),
          code: 500,
        };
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
        logger.error('Error deleting contact:', error);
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

          // Default to empty filter object if params is undefined
          const filters = params || {};

          // Get all contacts - don't pass filters parameter if the service doesn't accept it
          const contacts = await contactService.getAll();
          return contacts;
        } catch (error) {
          const errorMessage =
            error instanceof Error ? error.message : String(error);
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
        logger.error('Error fetching contact by ID:', error);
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
    logger.error('Error registering contact handlers:', error);

    // Clean up any registered handlers
    registeredEvents.forEach((eventName) => {
      try {
        ipcMain.removeHandler(eventName);
        logger.info(`Removed handler for event: ${eventName}`);
      } catch (cleanupError) {
        logger.error(`Error removing handler for ${eventName}:`, cleanupError);
      }
    });

    throw error;
  }
}
