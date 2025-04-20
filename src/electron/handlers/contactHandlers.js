/**
 * Contact management IPC handlers
 * Handles all IPC requests related to contacts, notes, and reminders
 */
import { logger } from '../../utils/logger.ts';

const CONTACT_EVENTS = {
  CREATE: 'contact:create',
  UPDATE: 'contact:update',
  DELETE: 'contact:delete',
  GET_ALL: 'contact:getAll',
  GET_BY_ID: 'contact:getById',
  GET_BY_USER: 'contact:getByUser',
  GET_BY_ORG: 'contact:getByOrg',
  SEARCH: 'contact:search',
  IMPORT: 'contact:import',
  EXPORT: 'contact:export'
};

/**
 * Register all contact-related IPC handlers
 * @param {Electron.IpcMain} ipcMain - The Electron IPC main instance
 * @param {Object} contactService - The contact service instance
 * @returns {string[]} Array of registered event names
 */
export function registerContactHandlers(ipcMain, contactService) {
  if (!ipcMain) {
    throw new Error('ipcMain is required');
  }
  if (!contactService) {
    throw new Error('contactService is required');
  }

  const registeredEvents = [];

  try {
    // Create contact
    ipcMain.handle(CONTACT_EVENTS.CREATE, async (event, contactData) => {
      try {
        if (!contactData) {
          throw new Error('Contact data is required');
        }
        
        const { user_id, org_id } = contactData;
        if (!user_id) {
          throw new Error('user_id is required');
        }
        if (!org_id) {
          throw new Error('org_id is required');
        }
        
        logger.info('Creating new contact:', { user_id, org_id });
        const contact = await contactService.createContact(contactData);
        return contact;
      } catch (error) {
        logger.error('Error creating contact:', error);
        throw error;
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
        
        const { user_id, org_id } = contactData;
        if (!user_id) {
          throw new Error('user_id is required');
        }
        if (!org_id) {
          throw new Error('org_id is required');
        }
        
        logger.info('Updating contact:', { id, user_id, org_id });
        const contact = await contactService.updateContact(id, contactData);
        return contact;
      } catch (error) {
        logger.error('Error updating contact:', error);
        throw error;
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
        await contactService.deleteContact(id);
        return true;
      } catch (error) {
        logger.error('Error deleting contact:', error);
        throw error;
      }
    });
    registeredEvents.push(CONTACT_EVENTS.DELETE);

    // Get all contacts
    ipcMain.handle(CONTACT_EVENTS.GET_ALL, async (event, { user_id, org_id }) => {
      try {
        if (!user_id) {
          throw new Error('User ID is required to get contacts');
        }
        if (!org_id) {
          throw new Error('Organization ID is required to get contacts');
        }
        
        logger.info('Fetching all contacts for', { user_id, org_id });
        const result = await contactService.getContacts({ user_id, org_id });
        return result.contacts;
      } catch (error) {
        logger.error(`Error fetching contacts for user ${user_id}, org ${org_id}:`, error);
        throw new Error(`Failed to fetch contacts: ${error.message}`);
      }
    });
    registeredEvents.push(CONTACT_EVENTS.GET_ALL);

    // Get contact by ID
    ipcMain.handle(CONTACT_EVENTS.GET_BY_ID, async (event, id) => {
      try {
        if (!id) {
          throw new Error('Contact ID is required');
        }
        
        logger.info('Fetching contact by ID:', id);
        const contact = await contactService.getContactById(id);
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
        const contacts = await contactService.getContactsByUser(userId);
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
        const contacts = await contactService.getContactsByOrg(orgId);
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
        const contacts = await contactService.searchContacts(query);
        return contacts;
      } catch (error) {
        logger.error('Error searching contacts:', error);
        throw error;
      }
    });
    registeredEvents.push(CONTACT_EVENTS.SEARCH);

    logger.info('Contact handlers registered successfully');
    return registeredEvents;
    
  } catch (error) {
    logger.error('Error registering contact handlers:', error);
    
    // Clean up any registered handlers
    registeredEvents.forEach(eventName => {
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