/**
 * Reporting IPC handlers
 * Handles all IPC requests related to activity reporting and metrics
 */
const logger = require('../../utils/logger');

/**
 * Register all reporting related IPC handlers
 * @param {Electron.IpcMain} ipcMain - The Electron IPC main instance
 * @param {Object} services - The services container
 */
function registerReportingHandlers(ipcMain, services) {
  const { reportingService } = services;
  
  if (reportingService) {
    ipcMain.handle('get-contact-activity', async (event, { startDate, endDate } = {}) => {
      try {
        const activity = await reportingService.getContactActivity(startDate, endDate);
        return { success: true, data: activity };
      } catch (error) {
        logger.error('Error getting contact activity:', error);
        return { success: false, message: error.message };
      }
    });

    ipcMain.handle('get-notes-activity', async (event, { startDate, endDate } = {}) => {
      try {
        const activity = await reportingService.getNotesActivity(startDate, endDate);
        return { success: true, data: activity };
      } catch (error) {
        logger.error('Error getting notes activity:', error);
        return { success: false, message: error.message };
      }
    });

    ipcMain.handle('get-reminders-activity', async (event, { startDate, endDate } = {}) => {
      try {
        const activity = await reportingService.getRemindersActivity(startDate, endDate);
        return { success: true, data: activity };
      } catch (error) {
        logger.error('Error getting reminders activity:', error);
        return { success: false, message: error.message };
      }
    });

    ipcMain.handle('get-dashboard-metrics', async (event) => {
      try {
        const metrics = await reportingService.getDashboardMetrics();
        return { success: true, data: metrics };
      } catch (error) {
        logger.error('Error getting dashboard metrics:', error);
        return { success: false, message: error.message };
      }
    });
    
    logger.info('Reporting handlers registered successfully');
  } else {
    logger.warn('Reporting service not available, skipping reporting handlers registration');
  }
}

module.exports = {
  registerReportingHandlers
}; 