/**
 * Main IPC Handlers registration module
 * Sets up all IPC handlers for the Electron main process
 */
const { ipcMain } = require('electron');
const logger = require('../utils/logger');
const { registerAllHandlers } = require('./handlers/indexHandlers');

/**
 * Setup all IPC handlers for the application
 * @param {Object} services - Object containing all initialized services
 * @param {BrowserWindow} mainWindow - The main application window
 * @returns {Boolean} - True if handlers were successfully registered
 */
function setupIpcHandlers(services, mainWindow) {
  logger.info('Setting up IPC handlers');
  
  try {
    // Register all handlers from the handlers directory
    const success = registerAllHandlers(ipcMain, services, mainWindow);
    
    if (!success) {
      logger.error('Failed to register all IPC handlers');
      return false;
    }
    
    // Register a catch-all listener for unhandled channels in development
    if (process.env.NODE_ENV === 'development') {
      ipcMain.handle('unhandled-channel', (event, { channel, args }) => {
        logger.warn(`Request for unhandled IPC channel: ${channel}`, { args });
        return { success: false, message: `Unknown channel: ${channel}` };
      });
    }
    
    logger.info('IPC handlers setup completed successfully');
    return true;
  } catch (error) {
    logger.error('Error setting up IPC handlers:', error);
    return false;
  }
}

module.exports = {
  setupIpcHandlers
}; 