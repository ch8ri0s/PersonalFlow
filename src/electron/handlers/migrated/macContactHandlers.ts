/**
 * macOS Contacts IPC Handlers using Factory Pattern
 * Migrated from macContactHandlers.ts with Zod validation and rate limiting
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';

export function registerMacContactHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  // macOS Contacts: Get Status
  factory.register({
    channel: 'macContacts:getStatus',
    schema: schemas.macContacts.getStatus,
    rateLimit: { maxRequests: 60, windowMs: 60000 }, // 60 per minute
    handler: async () => {
      try {
        if (!services.appleSyncService) {
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }

        const result = await services.appleSyncService.getStatus();
        return result;
      } catch (error: any) {
        logger.error('macContacts:getStatus error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  // macOS Contacts: Get Permission Status
  factory.register({
    channel: 'macContacts:getPermissionStatus',
    schema: schemas.macContacts.getPermissionStatus,
    rateLimit: { maxRequests: 60, windowMs: 60000 }, // 60 per minute
    handler: async () => {
      try {
        if (!services.appleSyncService) {
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }

        const result = await services.appleSyncService.getPermissionStatus();
        return result;
      } catch (error: any) {
        logger.error('macContacts:getPermissionStatus error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  // macOS Contacts: Request Permission
  factory.register({
    channel: 'macContacts:requestPermission',
    schema: schemas.macContacts.requestPermission,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    handler: async () => {
      try {
        if (!services.appleSyncService) {
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }

        const result = await services.appleSyncService.requestPermission();
        return result;
      } catch (error: any) {
        logger.error('macContacts:requestPermission error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  // macOS Contacts: Import Contacts
  factory.register({
    channel: 'macContacts:import',
    schema: schemas.macContacts.import,
    rateLimit: { maxRequests: 2, windowMs: 60000 }, // 2 per minute (expensive operation)
    handler: async (params) => {
      try {
        if (!services.appleSyncService) {
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }

        const result = await services.appleSyncService.importContacts(params);
        return result;
      } catch (error: any) {
        logger.error('macContacts:import error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  // macOS Contacts: Sync Contacts
  factory.register({
    channel: 'macContacts:sync',
    schema: schemas.macContacts.sync,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    handler: async (params) => {
      try {
        if (!services.appleSyncService) {
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }

        const result = await services.appleSyncService.syncContacts(params);
        return result;
      } catch (error: any) {
        logger.error('macContacts:sync error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  // macOS Contacts: Sync Contact to Apple
  factory.register({
    channel: 'macContacts:syncContactToApple',
    schema: schemas.macContacts.syncContactToApple,
    rateLimit: { maxRequests: 30, windowMs: 60000 }, // 30 per minute
    handler: async (params) => {
      try {
        if (!services.appleSyncService) {
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }

        const result = await services.appleSyncService.syncContactToApple(params.contactId);
        return result;
      } catch (error: any) {
        logger.error('macContacts:syncContactToApple error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  // macOS Contacts: Get Sync States
  factory.register({
    channel: 'macContacts:getSyncStates',
    schema: schemas.macContacts.getSyncStates,
    rateLimit: { maxRequests: 60, windowMs: 60000 }, // 60 per minute
    handler: async (params) => {
      try {
        if (!services.appleSyncService) {
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }

        const result = await services.appleSyncService.getSyncStates(params);
        return result;
      } catch (error: any) {
        logger.error('macContacts:getSyncStates error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  // macOS Contacts: Delete Sync State
  factory.register({
    channel: 'macContacts:deleteSyncState',
    schema: schemas.macContacts.deleteSyncState,
    rateLimit: { maxRequests: 30, windowMs: 60000 }, // 30 per minute
    handler: async (params) => {
      try {
        if (!services.appleSyncService) {
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }

        const result = await services.appleSyncService.deleteSyncState(params.syncStateId);
        return result;
      } catch (error: any) {
        logger.error('macContacts:deleteSyncState error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  logger.info('macOS Contact handlers registered with factory');
}
