/**
 * User profile IPC handlers
 * Handles all IPC requests related to user profiles and onboarding
 */
const logger = require('../../utils/logger');

/**
 * Register all user-related IPC handlers
 * @param {Electron.IpcMain} ipcMain - The Electron IPC main instance
 * @param {Object} services - The services container
 */
function registerUserHandlers(ipcMain, services) {
  const { userService } = services;
  
  if (!userService) {
    logger.warn('User service not available, skipping user handlers registration');
    return;
  }

  // User profile handlers
  ipcMain.handle('get-current-user', async (event) => {
    try {
      const user = await userService.getCurrentUser();
      return { success: true, data: user };
    } catch (error) {
      logger.error('Error getting current user:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('update-user-profile', async (event, profileData) => {
    try {
      const user = await userService.updateProfile(profileData);
      return { success: true, data: user };
    } catch (error) {
      logger.error('Error updating user profile:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-onboarding-status', async (event) => {
    try {
      const status = await userService.getOnboardingStatus();
      return { success: true, data: status };
    } catch (error) {
      logger.error('Error getting onboarding status:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('update-onboarding-status', async (event, step, completed) => {
    try {
      const status = await userService.updateOnboardingStatus(step, completed);
      return { success: true, data: status };
    } catch (error) {
      logger.error('Error updating onboarding status:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('set-profile-picture', async (event, imagePath) => {
    try {
      const result = await userService.setProfilePicture(imagePath);
      return { success: true, data: result };
    } catch (error) {
      logger.error('Error setting profile picture:', error);
      return { success: false, message: error.message };
    }
  });

  logger.info('User handlers registered successfully');
}

module.exports = {
  registerUserHandlers
}; 