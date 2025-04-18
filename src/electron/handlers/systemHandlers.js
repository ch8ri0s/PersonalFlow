/**
 * System and settings IPC handlers
 * Handles all IPC requests related to app settings, database management, and system information
 */
const { app } = require('electron');
const logger = require('../../utils/logger');

/**
 * Register all system and settings related IPC handlers
 * @param {Electron.IpcMain} ipcMain - The Electron IPC main instance
 * @param {Object} services - The services container
 */
function registerSystemHandlers(ipcMain, services) {
  const { db, settingsService } = services;
  
  // Settings handlers
  if (settingsService) {
    ipcMain.handle('save-settings', async (event, settings) => {
      try {
        await settingsService.saveSettings(settings);
        return { success: true };
      } catch (error) {
        logger.error('Error saving settings:', error);
        return { success: false, message: error.message };
      }
    });

    ipcMain.handle('get-settings', async (event) => {
      try {
        const settings = await settingsService.getSettings();
        return { success: true, data: settings };
      } catch (error) {
        logger.error('Error getting settings:', error);
        return { success: false, message: error.message };
      }
    });
    
    logger.info('Settings handlers registered successfully');
  } else {
    logger.warn('Settings service not available, skipping settings handlers registration');
  }

  // Database management handlers
  if (db) {
    ipcMain.handle('reset-database', async (event, { backup = true, confirmationCode } = {}) => {
      try {
        // This is a destructive operation, require confirmation code
        if (confirmationCode !== 'RESET_DB_CONFIRM') {
          return { success: false, message: 'Invalid confirmation code' };
        }
        
        logger.warn('Database reset requested by user');
        
        const result = await db.resetDatabase(backup);
        
        // Create the basic tables again and reinitialize services
        const servicesInitialized = await require('../serviceManager').initializeServices();
        
        if (!servicesInitialized) {
          return { success: false, message: 'Database reset was successful but services failed to initialize' };
        }
        
        return { success: true, message: 'Database reset successful' };
      } catch (error) {
        logger.error('Error resetting database:', error);
        return { success: false, message: error.message };
      }
    });
    
    logger.info('Database handlers registered successfully');
  } else {
    logger.warn('Database service not available, skipping database handlers registration');
  }

  // App information handlers
  ipcMain.handle('get-app-version', () => {
    return { success: true, data: app.getVersion() };
  });
  
  logger.info('System handlers registered successfully');
}

module.exports = {
  registerSystemHandlers
}; 