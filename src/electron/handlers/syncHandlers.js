/**
 * Sync and payment IPC handlers
 * Handles all IPC requests related to cloud synchronization and subscription management
 */
const logger = require('../../utils/logger');

/**
 * Register all sync and payment related IPC handlers
 * @param {Electron.IpcMain} ipcMain - The Electron IPC main instance
 * @param {Object} services - The services container
 */
function registerSyncHandlers(ipcMain, services) {
  const { syncService, paymentService } = services;
  
  // Sync handlers
  if (syncService) {
    ipcMain.handle('start-sync', async (event) => {
      try {
        await syncService.startSync();
        return { success: true };
      } catch (error) {
        logger.error('Error starting sync:', error);
        return { success: false, message: error.message };
      }
    });

    ipcMain.handle('get-sync-status', async (event) => {
      try {
        const status = await syncService.getSyncStatus();
        return { success: true, data: status };
      } catch (error) {
        logger.error('Error getting sync status:', error);
        return { success: false, message: error.message };
      }
    });
    
    logger.info('Sync handlers registered successfully');
  } else {
    logger.warn('Sync service not available, skipping sync handlers registration');
  }

  // Payment and subscription handlers
  if (paymentService) {
    ipcMain.handle('get-subscription-status', async (event) => {
      try {
        const status = await paymentService.getSubscriptionStatus();
        return { success: true, data: status };
      } catch (error) {
        logger.error('Error getting subscription status:', error);
        return { success: false, message: error.message };
      }
    });

    ipcMain.handle('open-subscription-portal', async (event) => {
      try {
        const url = await paymentService.openCustomerPortal();
        return { success: true, data: { url } };
      } catch (error) {
        logger.error('Error opening subscription portal:', error);
        return { success: false, message: error.message };
      }
    });

    ipcMain.handle('create-checkout-session', async (event) => {
      try {
        const url = await paymentService.createCheckoutSession();
        return { success: true, data: { url } };
      } catch (error) {
        logger.error('Error creating checkout session:', error);
        return { success: false, message: error.message };
      }
    });

    ipcMain.handle('get-subscription-plans', async (event) => {
      try {
        const plans = await paymentService.getPlans();
        return { success: true, data: plans };
      } catch (error) {
        logger.error('Error getting subscription plans:', error);
        return { success: false, message: error.message };
      }
    });
    
    logger.info('Payment handlers registered successfully');
  } else {
    logger.warn('Payment service not available, skipping payment handlers registration');
  }
}

module.exports = {
  registerSyncHandlers
}; 