/**
 * Organization management IPC handlers
 * Handles all IPC requests related to organizations
 */
const logger = require('../../utils/logger');

/**
 * Register all organization-related IPC handlers
 * @param {Electron.IpcMain} ipcMain - The Electron IPC main instance
 * @param {Object} services - The services container
 */
function registerOrganizationHandlers(ipcMain, services) {
  const { organizationService } = services;
  
  if (!organizationService) {
    logger.warn('Organization service not available, skipping organization handlers registration');
    return;
  }

  // Organization management handlers
  ipcMain.handle('get-organizations', async () => {
    try {
      return { success: true, data: await organizationService.getOrganizations() };
    } catch (error) {
      logger.error('Error getting organizations:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-organization-by-id', async (_, id) => {
    try {
      return { success: true, data: await organizationService.getOrganizationById(id) };
    } catch (error) {
      logger.error('Error getting organization by id:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('save-organization', async (_, orgData) => {
    try {
      const result = await organizationService.saveOrganization(orgData);
      return { success: true, data: result };
    } catch (error) {
      logger.error('Error saving organization:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('delete-organization', async (_, id) => {
    try {
      await organizationService.deleteOrganization(id);
      return { success: true };
    } catch (error) {
      logger.error('Error deleting organization:', error);
      return { success: false, message: error.message };
    }
  });

  logger.info('Organization handlers registered successfully');
}

module.exports = {
  registerOrganizationHandlers
}; 