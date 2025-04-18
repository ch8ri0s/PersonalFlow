/**
 * IPC Handlers index file
 * Consolidates and registers all IPC handlers from individual modules
 */
const { registerContactHandlers } = require('./contactHandlers');
const { registerOrganizationHandlers } = require('./organizationHandlers');
const { registerAIHandlers } = require('./aiHandlers');
const { registerSyncHandlers } = require('./syncHandlers');
const { registerUserHandlers } = require('./userHandlers');
const { registerSystemHandlers } = require('./systemHandlers');
const { registerReportingHandlers } = require('./reportingHandlers');
const { registerExportHandlers } = require('./exportHandlers');
const logger = require('../../utils/logger');

/**
 * Register all IPC handlers in the application
 * @param {Electron.IpcMain} ipcMain - The Electron IPC main instance
 * @param {Object} services - The services container
 * @param {BrowserWindow} mainWindow - The main application window
 */
function registerAllHandlers(ipcMain, services, mainWindow) {
  logger.info('Registering all IPC handlers...');
  
  try {
    // Register all handler modules
    registerContactHandlers(ipcMain, services);
    registerOrganizationHandlers(ipcMain, services);
    registerAIHandlers(ipcMain, services);
    registerSyncHandlers(ipcMain, services);
    registerUserHandlers(ipcMain, services);
    registerSystemHandlers(ipcMain, services);
    registerReportingHandlers(ipcMain, services);
    registerExportHandlers(ipcMain, services, mainWindow);
    
    logger.info('All IPC handlers registered successfully');
    return true;
  } catch (error) {
    logger.error('Error registering IPC handlers:', error);
    return false;
  }
}

module.exports = {
  registerAllHandlers
}; 