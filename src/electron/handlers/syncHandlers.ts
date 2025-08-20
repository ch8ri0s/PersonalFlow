/**
 * Sync and payment IPC handlers
 * Handles all IPC requests related to cloud synchronization and subscription management using HandlerFactory pattern
 */
import { IpcMain } from 'electron';
import { logger, logError } from '../../utils/logger';
import { SyncService } from '../../types/services';
import { Services } from '../../types/serviceManager';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';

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
 * Sync service wrapper for HandlerFactory
 */
class SyncServiceWrapper {
  constructor(
    private syncService?: ExtendedSyncService,
    private paymentService?: any
  ) {}

  async startSync(): Promise<SyncResponse> {
    if (!this.syncService) {
      throw new Error('Sync service not available');
    }
    
    await this.syncService.startSync();
    return { success: true } as SyncResponse;
  }

  async getSyncStatus(): Promise<SyncResponse<SyncStatus>> {
    if (!this.syncService) {
      throw new Error('Sync service not available');
    }
    
    const status = await this.syncService.getSyncStatus();
    return { success: true, data: status } as SyncResponse<SyncStatus>;
  }

  async getSubscriptionStatus(): Promise<SyncResponse<SubscriptionStatus>> {
    if (!this.paymentService) {
      throw new Error('Payment service not available');
    }
    
    const status = await this.paymentService.getSubscriptionStatus();
    return {
      success: true,
      data: status,
    } as SyncResponse<SubscriptionStatus>;
  }

  async openSubscriptionPortal(): Promise<SyncResponse<{ url: string }>> {
    if (!this.paymentService) {
      throw new Error('Payment service not available');
    }
    
    const url = await this.paymentService.openCustomerPortal();
    return { success: true, data: { url } } as SyncResponse<{ url: string }>;
  }

  async createCheckoutSession(): Promise<SyncResponse<{ url: string }>> {
    if (!this.paymentService) {
      throw new Error('Payment service not available');
    }
    
    const url = await this.paymentService.createCheckoutSession();
    return { success: true, data: { url } } as SyncResponse<{ url: string }>;
  }

  async getSubscriptionPlans(): Promise<SyncResponse<any[]>> {
    if (!this.paymentService) {
      throw new Error('Payment service not available');
    }
    
    const plans = await this.paymentService.getPlans();
    return { success: true, data: plans } as SyncResponse<any[]>;
  }
}

/**
 * Register all sync and payment related IPC handlers using HandlerFactory pattern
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

  const wrapper = new SyncServiceWrapper(
    syncService as ExtendedSyncService,
    paymentService
  );

  // Sync handlers
  if (syncService) {

    const startSyncEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'start-sync',
      () => wrapper.startSync(),
      {
        context: 'Sync Handler',
        operation: 'Start Sync'
      }
    );
    registeredEvents.push(startSyncEvent);

    const getSyncStatusEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'get-sync-status',
      () => wrapper.getSyncStatus(),
      {
        context: 'Sync Handler',
        operation: 'Get Sync Status'
      }
    );
    registeredEvents.push(getSyncStatusEvent);

    logger.info('Sync handlers registered successfully');
  } else {
    logger.warn(
      'Sync service not available, skipping sync handlers registration'
    );
  }

  // Payment and subscription handlers
  if (paymentService) {
    const getSubscriptionStatusEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'get-subscription-status',
      () => wrapper.getSubscriptionStatus(),
      {
        context: 'Sync Handler',
        operation: 'Get Subscription Status'
      }
    );
    registeredEvents.push(getSubscriptionStatusEvent);

    const openSubscriptionPortalEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'open-subscription-portal',
      () => wrapper.openSubscriptionPortal(),
      {
        context: 'Sync Handler',
        operation: 'Open Subscription Portal'
      }
    );
    registeredEvents.push(openSubscriptionPortalEvent);

    const createCheckoutSessionEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'create-checkout-session',
      () => wrapper.createCheckoutSession(),
      {
        context: 'Sync Handler',
        operation: 'Create Checkout Session'
      }
    );
    registeredEvents.push(createCheckoutSessionEvent);

    const getSubscriptionPlansEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'get-subscription-plans',
      () => wrapper.getSubscriptionPlans(),
      {
        context: 'Sync Handler',
        operation: 'Get Subscription Plans'
      }
    );
    registeredEvents.push(getSubscriptionPlansEvent);

    logger.info('Payment handlers registered successfully using HandlerFactory');
  } else {
    logger.warn(
      'Payment service not available, skipping payment handlers registration'
    );
  }

  logger.info('Sync handlers registered successfully using HandlerFactory:', {
    events: registeredEvents
  });
  return registeredEvents;
}
