/**
 * Sync and payment IPC handlers
 * Handles all IPC requests related to cloud synchronization and subscription management
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { SyncService } from '../../types/services';
import { Services } from '../../types/serviceManager';

interface SyncResponse<T = any> {
  success: boolean;
  data?: T;
  message?: string;
}

interface SyncStatus {
  status: string;
  lastSync: number | null;
  error?: string;
}

interface SubscriptionStatus {
  active: boolean;
  plan: string;
  subscriptionId?: string;
  currentPeriodEnd?: Date;
  cancelAtPeriodEnd?: boolean;
}

interface ExtendedSyncService extends SyncService {
  startSync(): Promise<boolean>;
  getSyncStatus(): Promise<SyncStatus>;
}

/**
 * Register all sync and payment related IPC handlers
 * @param ipcMain - The Electron IPC main instance
 * @param services - The services container
 * @returns Array of registered event names
 */
export function registerSyncHandlers(
  ipcMain: IpcMain,
  services: Services
): string[] {
  const registeredEvents: string[] = [];
  const { syncService, paymentService } = services;

  // Sync handlers
  if (syncService) {
    const sync = syncService as ExtendedSyncService;

    ipcMain.handle('start-sync', async (_event) => {
      try {
        await sync.startSync();
        return { success: true } as SyncResponse;
      } catch (error) {
        logger.error('Error starting sync:', error);
        return {
          success: false,
          message: error instanceof Error ? error.message : String(error),
        } as SyncResponse;
      }
    });
    registeredEvents.push('start-sync');

    ipcMain.handle('get-sync-status', async (_event) => {
      try {
        const status = await sync.getSyncStatus();
        return { success: true, data: status } as SyncResponse<SyncStatus>;
      } catch (error) {
        logger.error('Error getting sync status:', error);
        return {
          success: false,
          message: error instanceof Error ? error.message : String(error),
        } as SyncResponse;
      }
    });
    registeredEvents.push('get-sync-status');

    logger.info('Sync handlers registered successfully');
  } else {
    logger.warn(
      'Sync service not available, skipping sync handlers registration'
    );
  }

  // Payment and subscription handlers
  if (paymentService) {
    ipcMain.handle('get-subscription-status', async (_event) => {
      try {
        const status = await paymentService.getSubscriptionStatus();
        return {
          success: true,
          data: status,
        } as SyncResponse<SubscriptionStatus>;
      } catch (error) {
        logger.error('Error getting subscription status:', error);
        return {
          success: false,
          message: error instanceof Error ? error.message : String(error),
        } as SyncResponse;
      }
    });
    registeredEvents.push('get-subscription-status');

    ipcMain.handle('open-subscription-portal', async (_event) => {
      try {
        const url = await paymentService.openCustomerPortal();
        return { success: true, data: { url } } as SyncResponse<{
          url: string;
        }>;
      } catch (error) {
        logger.error('Error opening subscription portal:', error);
        return {
          success: false,
          message: error instanceof Error ? error.message : String(error),
        } as SyncResponse;
      }
    });
    registeredEvents.push('open-subscription-portal');

    ipcMain.handle('create-checkout-session', async (_event) => {
      try {
        const url = await paymentService.createCheckoutSession();
        return { success: true, data: { url } } as SyncResponse<{
          url: string;
        }>;
      } catch (error) {
        logger.error('Error creating checkout session:', error);
        return {
          success: false,
          message: error instanceof Error ? error.message : String(error),
        } as SyncResponse;
      }
    });
    registeredEvents.push('create-checkout-session');

    ipcMain.handle('get-subscription-plans', async (_event) => {
      try {
        const plans = await paymentService.getPlans();
        return { success: true, data: plans } as SyncResponse<any[]>;
      } catch (error) {
        logger.error('Error getting subscription plans:', error);
        return {
          success: false,
          message: error instanceof Error ? error.message : String(error),
        } as SyncResponse;
      }
    });
    registeredEvents.push('get-subscription-plans');

    logger.info('Payment handlers registered successfully');
  } else {
    logger.warn(
      'Payment service not available, skipping payment handlers registration'
    );
  }

  return registeredEvents;
}
