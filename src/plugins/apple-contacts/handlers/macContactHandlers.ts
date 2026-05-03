// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * macOS Contacts IPC Handlers using Factory Pattern
 * Migrated from macContactHandlers.ts with Zod validation and rate limiting
 */
import type { IPCHandlerFactory } from '../../../electron/handlers/ipcHandlerFactory';
import type { MacContactHandlerServices } from './handler-services.types';
import { schemas } from '../../../electron/validation/schemas';
import { logger } from '../../../utils/logger';

// Helper function for status handlers
function registerStatusHandlers(
  factory: IPCHandlerFactory,
  services: MacContactHandlerServices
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

        const contacts = await bridge.list();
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
  services: MacContactHandlerServices
): void {
  factory.register({
    channel: 'macContacts:disconnect',
    schema: schemas.macContacts.disconnect,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async () => {
      try {
        if (!services || !services.appleSyncService) {
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }
        return await services.appleSyncService.disconnect();
      } catch (error: any) {
        logger.error('[IPC Handler] macContacts:disconnect error:', error);
        return { success: false, error: error.message };
      }
    },
  });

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

        const result = await services.appleSyncService.requestPermission();
        logger.debug('macContacts:requestPermission result', {
          success: result.success,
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
  services: MacContactHandlerServices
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
        if (!(await isWriteBackEnabled(services))) {
          return { success: false, error: 'Write-back is not enabled' };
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
  services: MacContactHandlerServices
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
    channel: 'macContacts:resetAllImports',
    schema: schemas.macContacts.resetAllImports,
    rateLimit: { maxRequests: 2, windowMs: 60000 },
    handler: async () => {
      try {
        if (!services || !services.appleSyncService) {
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }
        return await services.appleSyncService.resetAllImports();
      } catch (error: any) {
        logger.error('macContacts:resetAllImports error:', error);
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

// Helper function for auto-sync scheduler handler (Story 9-5)
function registerAutoSyncHandler(
  factory: IPCHandlerFactory,
  services: MacContactHandlerServices
): void {
  factory.register({
    channel: 'macContacts:setAutoSync',
    schema: schemas.macContacts.setAutoSync,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params) => {
      try {
        if (!services?.kgSettingsService) {
          return {
            success: false,
            error: 'SettingsService not initialized',
          };
        }
        const settingResult = await services.kgSettingsService.setSetting({
          key: 'macContacts.autoSyncEnabled',
          value: params.enabled,
        });
        if (!settingResult?.success) {
          return {
            success: false,
            error: settingResult?.error || 'Failed to update setting',
          };
        }
        if (services.autoSyncScheduler) {
          await services.autoSyncScheduler.onSettingChanged(params.enabled);
        }
        return { success: true, data: { enabled: params.enabled } };
      } catch (error: any) {
        logger.error('macContacts:setAutoSync error:', error);
        return { success: false, error: error.message };
      }
    },
  });
}

// Helper function for change detection handlers (Story 9-2)
function registerChangeDetectionHandlers(
  factory: IPCHandlerFactory,
  services: MacContactHandlerServices
): void {
  factory.register({
    channel: 'macContacts:detectChanges',
    schema: schemas.macContacts.detectChanges,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async () => {
      try {
        if (!services?.macContactsChangeService) {
          return {
            success: false,
            error: 'MacContactsChangeService not initialized',
          };
        }
        return await services.macContactsChangeService.detectChanges();
      } catch (error: any) {
        logger.error('macContacts:detectChanges error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'macContacts:getDetectedChanges',
    schema: schemas.macContacts.getDetectedChanges,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      try {
        if (!services?.macContactsChangeService) {
          return {
            success: false,
            error: 'MacContactsChangeService not initialized',
          };
        }
        return await services.macContactsChangeService.getDetectedChanges();
      } catch (error: any) {
        logger.error('macContacts:getDetectedChanges error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'macContacts:acceptChange',
    schema: schemas.macContacts.acceptChange,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async (params) => {
      try {
        if (!services?.macContactsChangeService) {
          return {
            success: false,
            error: 'MacContactsChangeService not initialized',
          };
        }
        return await services.macContactsChangeService.acceptChange(
          params.changeId
        );
      } catch (error: any) {
        logger.error('macContacts:acceptChange error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'macContacts:ignoreChange',
    schema: schemas.macContacts.ignoreChange,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async (params) => {
      try {
        if (!services?.macContactsChangeService) {
          return {
            success: false,
            error: 'MacContactsChangeService not initialized',
          };
        }
        return await services.macContactsChangeService.ignoreChange(
          params.changeId
        );
      } catch (error: any) {
        logger.error('macContacts:ignoreChange error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'macContacts:acceptAllChanges',
    schema: schemas.macContacts.acceptAllChanges,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params) => {
      try {
        if (!services?.macContactsChangeService) {
          return {
            success: false,
            error: 'MacContactsChangeService not initialized',
          };
        }
        return await services.macContactsChangeService.acceptAllChanges(
          params.contactId
        );
      } catch (error: any) {
        logger.error('macContacts:acceptAllChanges error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'macContacts:getChangeStats',
    schema: schemas.macContacts.getChangeStats,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      try {
        if (!services?.macContactsChangeService) {
          return {
            success: false,
            error: 'MacContactsChangeService not initialized',
          };
        }
        return await services.macContactsChangeService.getChangeStats();
      } catch (error: any) {
        logger.error('macContacts:getChangeStats error:', error);
        return { success: false, error: error.message };
      }
    },
  });
}

// Helper: check if write-back is enabled via settings
async function isWriteBackEnabled(
  services: MacContactHandlerServices
): Promise<boolean> {
  const result = await services.kgSettingsService?.getSetting(
    'macContacts.writeBackEnabled'
  );
  return result?.success === true && result?.data === true;
}

// Helper function for write-back and conflict resolution handlers (Story 9-3)
function registerWriteBackHandlers(
  factory: IPCHandlerFactory,
  services: MacContactHandlerServices
): void {
  factory.register({
    channel: 'macContacts:getWriteBackStatus',
    schema: schemas.macContacts.getWriteBackStatus,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      try {
        if (!services?.appleSyncService) {
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }
        return await services.appleSyncService.getWriteBackQueueStats();
      } catch (error: any) {
        logger.error('macContacts:getWriteBackStatus error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'macContacts:processWriteBackQueue',
    schema: schemas.macContacts.processWriteBackQueue,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async (params) => {
      try {
        if (!services?.appleSyncService) {
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }
        if (!(await isWriteBackEnabled(services))) {
          return { success: false, error: 'Write-back is not enabled' };
        }
        return await services.appleSyncService.processWriteBackQueue(params);
      } catch (error: any) {
        logger.error('macContacts:processWriteBackQueue error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'macContacts:getConflicts',
    schema: schemas.macContacts.getConflicts,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      try {
        if (!services?.appleSyncService) {
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }
        return await services.appleSyncService.getSyncStates({
          status: 'conflict',
        });
      } catch (error: any) {
        logger.error('macContacts:getConflicts error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'macContacts:resolveConflict',
    schema: schemas.macContacts.resolveConflict,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async (params) => {
      try {
        if (!services?.conflictDetectionService) {
          return {
            success: false,
            error: 'ConflictDetectionService not initialized',
          };
        }
        return await services.conflictDetectionService.resolveConflict(
          params.syncStateId,
          {
            resolution_strategy: params.resolutionStrategy,
            field_name: params.fieldName,
            manual_value: params.manualValue,
          }
        );
      } catch (error: any) {
        logger.error('macContacts:resolveConflict error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'macContacts:resolveAllConflicts',
    schema: schemas.macContacts.resolveAllConflicts,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params) => {
      try {
        if (!services?.conflictDetectionService) {
          return {
            success: false,
            error: 'ConflictDetectionService not initialized',
          };
        }
        return await services.conflictDetectionService.resolveAllConflicts(
          params.syncStateId,
          params.strategy
        );
      } catch (error: any) {
        logger.error('macContacts:resolveAllConflicts error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'macContacts:retryFailedWriteBacks',
    schema: schemas.macContacts.retryFailedWriteBacks,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async (params) => {
      try {
        if (!services?.appleSyncService) {
          return {
            success: false,
            error: 'AppleContactsSyncService not initialized',
          };
        }
        if (!(await isWriteBackEnabled(services))) {
          return { success: false, error: 'Write-back is not enabled' };
        }
        const maxRetries = params.maxRetries ?? 3;
        if (services.writeBackQueueService) {
          await services.writeBackQueueService.retryFailed(maxRetries);
        }
        return await services.appleSyncService.processWriteBackQueue();
      } catch (error: any) {
        logger.error('macContacts:retryFailedWriteBacks error:', error);
        return { success: false, error: error.message };
      }
    },
  });
}

export function registerMacContactHandlers(
  factory: IPCHandlerFactory,
  services: MacContactHandlerServices
): void {
  registerStatusHandlers(factory, services);
  registerPermissionHandlers(factory, services);
  registerSyncHandlers(factory, services);
  registerSyncStateHandlers(factory, services);
  registerAutoSyncHandler(factory, services);
  registerChangeDetectionHandlers(factory, services);
  registerWriteBackHandlers(factory, services);
  logger.info('macOS Contact handlers registered with factory');
}
