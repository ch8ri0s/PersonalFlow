// SPDX-License-Identifier: EUPL-1.2
/**
 * macOS Contacts IPC Handlers using Factory Pattern
 * Migrated from macContactHandlers.ts with Zod validation and rate limiting
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';

// Helper function for status handlers
function registerStatusHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  factory.register({
    channel: 'macContacts:getStatus',
    schema: schemas.macContacts.getStatus,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      try {
        if (!services || !services.appleSyncService) {
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }
        return await services.appleSyncService.getStatus();
      } catch (error: any) {
        logger.error('macContacts:getStatus error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'macContacts:getPermissionStatus',
    schema: schemas.macContacts.getPermissionStatus,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      try {
        if (!services || !services.appleSyncService) {
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }
        return await services.appleSyncService.getPermissionStatus();
      } catch (error: any) {
        logger.error('macContacts:getPermissionStatus error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  // Debug handler for viewing contacts (DEV only)
  factory.register({
    channel: 'macContacts:viewContacts',
    schema: schemas.macContacts.getStatus, // Reuse empty schema
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async () => {
      try {
        if (!services || !services.appleSyncService) {
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }

        // Only allow in development mode
        if (process.env.NODE_ENV !== 'development') {
          return {
            success: false,
            error: 'Debug feature only available in development',
          };
        }

        const bridge = (
          services.appleSyncService as any
        ).getMacContactsBridge();
        if (!bridge) {
          return { success: false, error: 'MacContactsBridge not available' };
        }

        const contacts = await bridge.getAllContacts();
        return {
          success: true,
          data: {
            contacts,
            count: contacts.length,
          },
        };
      } catch (error: any) {
        logger.error('macContacts:viewContacts error:', error);
        return { success: false, error: error.message };
      }
    },
  });
}

// Helper function for permission handlers
function registerPermissionHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  factory.register({
    channel: 'macContacts:requestPermission',
    schema: schemas.macContacts.requestPermission,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async () => {
      try {
        logger.info('[IPC Handler] macContacts:requestPermission called');

        if (!services || !services.appleSyncService) {
          logger.error(
            '[IPC Handler] AppleContactsSyncService not initialized'
          );
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }

        logger.info(
          '[IPC Handler] Calling appleSyncService.requestPermission()...'
        );
        const result = await services.appleSyncService.requestPermission();

        logger.info('[IPC Handler] Raw result from service:', {
          success: result.success,
          hasData: !!result.data,
          data: result.data,
          error: result.error,
          fullResult: JSON.stringify(result),
        });

        return result;
      } catch (error: any) {
        logger.error(
          '[IPC Handler] macContacts:requestPermission error:',
          error
        );
        return { success: false, error: error.message };
      }
    },
  });
}

// Helper function for sync handlers
function registerSyncHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  factory.register({
    channel: 'macContacts:import',
    schema: schemas.macContacts.import,
    rateLimit: { maxRequests: 2, windowMs: 60000 },
    handler: async (params) => {
      try {
        if (!services || !services.appleSyncService) {
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }
        return await services.appleSyncService.importContacts(params);
      } catch (error: any) {
        logger.error('macContacts:import error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'macContacts:sync',
    schema: schemas.macContacts.sync,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async (params) => {
      try {
        if (!services || !services.appleSyncService) {
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }
        return await services.appleSyncService.syncContacts(params);
      } catch (error: any) {
        logger.error('macContacts:sync error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'macContacts:syncContactToApple',
    schema: schemas.macContacts.syncContactToApple,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async (params) => {
      try {
        if (!services || !services.appleSyncService) {
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }
        return await services.appleSyncService.syncContactToApple(
          params.contactId
        );
      } catch (error: any) {
        logger.error('macContacts:syncContactToApple error:', error);
        return { success: false, error: error.message };
      }
    },
  });
}

// Helper function for sync state handlers
function registerSyncStateHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  factory.register({
    channel: 'macContacts:getSyncStates',
    schema: schemas.macContacts.getSyncStates,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async (params) => {
      try {
        if (!services || !services.appleSyncService) {
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }
        return await services.appleSyncService.getSyncStates(params);
      } catch (error: any) {
        logger.error('macContacts:getSyncStates error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'macContacts:deleteSyncState',
    schema: schemas.macContacts.deleteSyncState,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async (params) => {
      try {
        if (!services || !services.appleSyncService) {
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }
        return await services.appleSyncService.deleteSyncState(
          params.syncStateId
        );
      } catch (error: any) {
        logger.error('macContacts:deleteSyncState error:', error);
        return { success: false, error: error.message };
      }
    },
  });
}

export function registerMacContactHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  registerStatusHandlers(factory, services);
  registerPermissionHandlers(factory, services);
  registerSyncHandlers(factory, services);
  registerSyncStateHandlers(factory, services);
  logger.info('macOS Contact handlers registered with factory');
}
