/**
 * Organization management IPC handlers
 * Handles all IPC requests related to organizations
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { Organization } from '../../types/database';

export const ORG_EVENTS = {
  CREATE: 'organization:create',
  UPDATE: 'organization:update',
  DELETE: 'organization:delete',
  GET_ALL: 'organization:getAll',
  GET_BY_ID: 'organization:getById',
  GET_BY_USER: 'organization:getByUser',
  SEARCH: 'organization:search'
};

/**
 * Register organization-related IPC handlers
 */
export function registerOrganizationHandlers(ipcMain: IpcMain, services: Services): string[] {
  if (!services.organizationService) {
    throw new Error('Organization service not initialized');
  }

  const organizationService = services.organizationService;
  const registeredEvents: string[] = [];

  try {
    // Create organization
    ipcMain.handle(ORG_EVENTS.CREATE, async (_, orgData: Partial<Organization>) => {
      try {
        const user_id = orgData.user_id;
        logger.info('Creating new organization:', { user_id });
        const result = await organizationService.create(orgData);
        return result.data;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('Failed to create organization:', { error: errorMessage });
        throw error;
      }
    });
    registeredEvents.push(ORG_EVENTS.CREATE);

    // Update organization
    ipcMain.handle(ORG_EVENTS.UPDATE, async (_, id: string, orgData: Partial<Organization>) => {
      try {
        const user_id = orgData.user_id;
        logger.info('Updating organization:', { id, user_id });
        const result = await organizationService.update(id, orgData);
        return result.data;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('Failed to update organization:', { error: errorMessage });
        throw error;
      }
    });
    registeredEvents.push(ORG_EVENTS.UPDATE);

    // Delete organization
    ipcMain.handle(ORG_EVENTS.DELETE, async (_, id: string) => {
      try {
        logger.info('Deleting organization:', { id });
        const result = await organizationService.delete(id);
        return result.success;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('Failed to delete organization:', { error: errorMessage });
        throw error;
      }
    });
    registeredEvents.push(ORG_EVENTS.DELETE);

    // Get all organizations
    ipcMain.handle(ORG_EVENTS.GET_ALL, async () => {
      try {
        logger.info('Fetching all organizations');
        const orgs = await organizationService.getAll();
        return orgs;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('Failed to fetch organizations:', { error: errorMessage });
        throw error;
      }
    });
    registeredEvents.push(ORG_EVENTS.GET_ALL);

    // Get organization by ID
    ipcMain.handle(ORG_EVENTS.GET_BY_ID, async (_, id: string) => {
      try {
        logger.info('Fetching organization by ID:', { id });
        const org = await organizationService.getById(id);
        return org;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('Failed to fetch organization:', { error: errorMessage });
        throw error;
      }
    });
    registeredEvents.push(ORG_EVENTS.GET_BY_ID);

    // Get organizations by user
    ipcMain.handle(ORG_EVENTS.GET_BY_USER, async (_, userId: string) => {
      try {
        logger.info('Fetching organizations for user:', { userId });
        const orgs = await organizationService.getByUser(userId);
        return orgs;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('Failed to fetch user organizations:', { error: errorMessage });
        throw error;
      }
    });
    registeredEvents.push(ORG_EVENTS.GET_BY_USER);

    // Search organizations
    ipcMain.handle(ORG_EVENTS.SEARCH, async (_, query: string) => {
      try {
        logger.info('Searching organizations:', { query });
        const orgs = await organizationService.search(query);
        return orgs;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('Failed to search organizations:', { error: errorMessage });
        throw error;
      }
    });
    registeredEvents.push(ORG_EVENTS.SEARCH);

    logger.info('Organization handlers registered:', { events: registeredEvents });
    return registeredEvents;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error('Failed to register organization handlers:', { error: errorMessage });
    throw error;
  }
}
