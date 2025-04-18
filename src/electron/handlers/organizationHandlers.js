/**
 * Organization management IPC handlers
 * Handles all IPC requests related to organizations
 */
import { logger } from '../../utils/logger';

const ORG_EVENTS = {
  CREATE: 'organization:create',
  UPDATE: 'organization:update',
  DELETE: 'organization:delete',
  GET_ALL: 'organization:getAll',
  GET_BY_ID: 'organization:getById',
  GET_BY_USER: 'organization:getByUser',
  SEARCH: 'organization:search'
};

/**
 * Register all organization-related IPC handlers
 * @param {Electron.IpcMain} ipcMain - The Electron IPC main instance
 * @param {Object} orgService - The organization service instance
 * @returns {string[]} Array of registered event names
 */
export function registerOrganizationHandlers(ipcMain, orgService) {
  if (!ipcMain) {
    throw new Error('ipcMain is required');
  }
  if (!orgService) {
    throw new Error('orgService is required');
  }

  const registeredEvents = [];

  try {
    // Create organization
    ipcMain.handle(ORG_EVENTS.CREATE, async (event, orgData) => {
      try {
        if (!orgData) {
          throw new Error('Organization data is required');
        }
        
        const { user_id } = orgData;
        if (!user_id) {
          throw new Error('user_id is required');
        }
        
        logger.info('Creating new organization:', { user_id });
        const org = await orgService.createOrganization(orgData);
        return org;
      } catch (error) {
        logger.error('Error creating organization:', error);
        throw error;
      }
    });
    registeredEvents.push(ORG_EVENTS.CREATE);

    // Update organization
    ipcMain.handle(ORG_EVENTS.UPDATE, async (event, id, orgData) => {
      try {
        if (!id) {
          throw new Error('Organization ID is required');
        }
        if (!orgData) {
          throw new Error('Organization data is required');
        }
        
        const { user_id } = orgData;
        if (!user_id) {
          throw new Error('user_id is required');
        }
        
        logger.info('Updating organization:', { id, user_id });
        const org = await orgService.updateOrganization(id, orgData);
        return org;
      } catch (error) {
        logger.error('Error updating organization:', error);
        throw error;
      }
    });
    registeredEvents.push(ORG_EVENTS.UPDATE);

    // Delete organization
    ipcMain.handle(ORG_EVENTS.DELETE, async (event, id) => {
      try {
        if (!id) {
          throw new Error('Organization ID is required');
        }
        
        logger.info('Deleting organization:', id);
        await orgService.deleteOrganization(id);
        return true;
      } catch (error) {
        logger.error('Error deleting organization:', error);
        throw error;
      }
    });
    registeredEvents.push(ORG_EVENTS.DELETE);

    // Get all organizations
    ipcMain.handle(ORG_EVENTS.GET_ALL, async () => {
      try {
        logger.info('Fetching all organizations');
        const orgs = await orgService.getAllOrganizations();
        return orgs;
      } catch (error) {
        logger.error('Error fetching all organizations:', error);
        throw error;
      }
    });
    registeredEvents.push(ORG_EVENTS.GET_ALL);

    // Get organization by ID
    ipcMain.handle(ORG_EVENTS.GET_BY_ID, async (event, id) => {
      try {
        if (!id) {
          throw new Error('Organization ID is required');
        }
        
        logger.info('Fetching organization by ID:', id);
        const org = await orgService.getOrganizationById(id);
        return org;
      } catch (error) {
        logger.error('Error fetching organization by ID:', error);
        throw error;
      }
    });
    registeredEvents.push(ORG_EVENTS.GET_BY_ID);

    // Get organizations by user ID
    ipcMain.handle(ORG_EVENTS.GET_BY_USER, async (event, userId) => {
      try {
        if (!userId) {
          throw new Error('User ID is required');
        }
        
        logger.info('Fetching organizations for user:', userId);
        const orgs = await orgService.getOrganizationsByUser(userId);
        return orgs;
      } catch (error) {
        logger.error('Error fetching organizations by user:', error);
        throw error;
      }
    });
    registeredEvents.push(ORG_EVENTS.GET_BY_USER);

    // Search organizations
    ipcMain.handle(ORG_EVENTS.SEARCH, async (event, query) => {
      try {
        if (!query) {
          throw new Error('Search query is required');
        }
        
        logger.info('Searching organizations:', query);
        const orgs = await orgService.searchOrganizations(query);
        return orgs;
      } catch (error) {
        logger.error('Error searching organizations:', error);
        throw error;
      }
    });
    registeredEvents.push(ORG_EVENTS.SEARCH);

    logger.info('Organization handlers registered successfully');
    return registeredEvents;
    
  } catch (error) {
    logger.error('Error registering organization handlers:', error);
    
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