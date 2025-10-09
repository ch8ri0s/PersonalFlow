/**
 * macOS Contacts Integration Handlers
 * Handles interaction with native macOS Contacts app via AppleContactsSyncService
 * SECURITY: All inputs validated with Zod schemas
 * SECURITY: Rate limited to prevent abuse
 * SECURITY: Platform detection uses injectable interface
 */

import { logger } from '../../utils/logger';
import { getServices } from '../serviceManager';
import { getMacContactsBridge } from '../native/MacContactsBridge';
import { IPCHandlerFactory } from './ipcHandlerFactory';
import { schemas } from '../validation/schemas';
import { PlatformChecker } from '../../utils/PlatformChecker';
import type { IPlatformChecker } from '../../utils/PlatformChecker';

// eslint-disable-next-line max-lines-per-function -- macOS Contacts handlers require comprehensive IPC registration
export function registerMacContactHandlers(
  factory: IPCHandlerFactory,
  platformChecker?: IPlatformChecker
): void {
  logger.info('Registering macOS Contact handlers with enhanced security...');

  const bridge = getMacContactsBridge();
  const checker = platformChecker || new PlatformChecker();

  // Get macOS Contacts status - No validation needed (no params)
  factory.register({
    channel: 'macContacts:getStatus',
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 requests per minute
    handler: async () => {
      try {
        // SECURITY: Use injected platform checker
        if (!checker.isDarwin()) {
          logger.debug('Platform check failed for macOS Contacts status');
          return {
            success: true,
            data: {
              connected: false,
              available: false,
              reason: 'Not running on macOS',
            },
          };
        }

        const permission = await bridge.getPermissionStatus();

        logger.info('macOS Contacts status retrieved', {
          connected: permission.status === 'authorized',
          available: bridge.isAvailable()
        });

        return {
          success: true,
          data: {
            connected: permission.status === 'authorized',
            available: bridge.isAvailable(),
            permission: permission.status,
            canRequest: permission.canRequest,
          },
        };
      } catch (error) {
        logger.error('macContacts status check error:', error as any);
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to check macOS Contacts status',
        };
      }
    }
  });

  // Get macOS Contacts permission status
  factory.register({
    channel: 'macContacts:getPermissionStatus',
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async () => {
      try {
        // SECURITY: Use injected platform checker
        if (!checker.isDarwin()) {
          logger.debug('Platform check failed for macOS Contacts permission');
          return {
            success: true,
            data: { status: 'not_applicable' },
          };
        }

        const permission = await bridge.getPermissionStatus();

        logger.info('macOS Contacts permission status checked', {
          status: permission.status
        });

        return {
          success: true,
          data: permission,
        };
      } catch (error) {
        logger.error('macContacts permission check error:', error as any);
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to check permissions',
        };
      }
    }
  });

  // Request macOS Contacts permission
  factory.register({
    channel: 'macContacts:requestPermission',
    rateLimit: { maxRequests: 3, windowMs: 300000 }, // Only 3 requests per 5 minutes
    handler: async () => {
      try {
        // SECURITY: Use injected platform checker
        if (!checker.isDarwin()) {
          logger.warn('SECURITY: Permission request attempted on non-macOS platform');
          return {
            success: false,
            error: 'Not running on macOS',
          };
        }

        const granted = await bridge.requestPermission();

        logger.info('macOS Contacts permission request result', {
          granted,
          timestamp: new Date().toISOString()
        });

        return {
          success: granted,
          data: { granted },
          error: granted ? undefined : 'Permission denied by user',
        };
      } catch (error) {
        logger.error('macContacts permission request error:', error as any);
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to request permission',
        };
      }
    }
  });

  // Import contacts from macOS Contacts
  factory.register({
    channel: 'macContacts:import',
    schema: schemas.macContacts.import,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // SECURITY: Only 5 import operations per minute
    handler: async (params) => {
      try {
        // SECURITY: Use injected platform checker
        if (!checker.isDarwin()) {
          logger.warn('SECURITY: Import attempted on non-macOS platform');
          return {
            success: false,
            error: 'Not running on macOS',
          };
        }

        const services = getServices();
        if (!services.appleSyncService) {
          logger.error('Apple sync service not available');
          return {
            success: false,
            error: 'Apple sync service not available',
          };
        }

        logger.info('Starting macOS Contacts import', {
          merge_duplicates: params.merge_duplicates,
          batch_size: params.batch_size,
          selected_count: params.selected_contacts?.length || 0
        });

        const result = await services.appleSyncService.syncFromApple(params);

        logger.info('macOS Contacts import completed', {
          success: result.success,
          processed: result.data?.total_processed,
          created: result.data?.created,
          errors: result.data?.errors
        });

        return result;
      } catch (error) {
        logger.error('macContacts import error:', error as any);
        return {
          success: false,
          error:
            error instanceof Error ? error.message : 'Failed to import contacts',
        };
      }
    }
  });

  // Sync with macOS Contacts
  factory.register({
    channel: 'macContacts:sync',
    schema: schemas.macContacts.sync,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // SECURITY: Only 5 sync operations per minute
    handler: async (params) => {
      try {
        // SECURITY: Use injected platform checker
        if (!checker.isDarwin()) {
          logger.warn('SECURITY: Sync attempted on non-macOS platform');
          return {
            success: false,
            error: 'Not running on macOS',
          };
        }

        const services = getServices();
        if (!services.appleSyncService) {
          logger.error('Apple sync service not available');
          return {
            success: false,
            error: 'Apple sync service not available',
          };
        }

        logger.info('Starting macOS Contacts sync', {
          direction: params.direction,
          conflict_resolution: params.conflict_resolution,
          batch_size: params.batch_size
        });

        const result = await services.appleSyncService.syncFromApple({
          direction: 'bidirectional',
          ...params,
        });

        logger.info('macOS Contacts sync completed', {
          success: result.success,
          processed: result.data?.total_processed,
          conflicts: result.data?.conflicts,
          errors: result.data?.errors
        });

        return result;
      } catch (error) {
        logger.error('macContacts sync error:', error as any);
        return {
          success: false,
          error:
            error instanceof Error ? error.message : 'Failed to sync contacts',
        };
      }
    }
  });

  // Sync single contact to Apple
  factory.register({
    channel: 'macContacts:syncContactToApple',
    schema: schemas.macContacts.syncContactToApple,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 individual syncs per minute
    handler: async (params) => {
      try {
        // SECURITY: Use injected platform checker
        if (!checker.isDarwin()) {
          logger.warn('SECURITY: Single sync attempted on non-macOS platform', {
            contactId: params.contactId
          });
          return {
            success: false,
            error: 'Not running on macOS',
          };
        }

        const services = getServices();
        if (!services.appleSyncService) {
          logger.error('Apple sync service not available');
          return {
            success: false,
            error: 'Apple sync service not available',
          };
        }

        logger.info('Syncing single contact to Apple', {
          contactId: params.contactId
        });

        const result = await services.appleSyncService.syncToApple(params.contactId);

        logger.info('Single contact sync completed', {
          success: result.success,
          contactId: params.contactId,
          syncState: result.data?.sync_status
        });

        return result;
      } catch (error) {
        logger.error('macContacts sync to Apple error:', error as any);
        return {
          success: false,
          error:
            error instanceof Error ? error.message : 'Failed to sync contact to Apple',
        };
      }
    }
  });

  // Get sync states
  factory.register({
    channel: 'macContacts:getSyncStates',
    schema: schemas.macContacts.getSyncStates,
    rateLimit: { maxRequests: 30, windowMs: 60000 }, // 30 queries per minute
    handler: async (params) => {
      try {
        const services = getServices();
        if (!services.appleSyncService) {
          logger.error('Apple sync service not available');
          return {
            success: false,
            error: 'Apple sync service not available',
          };
        }

        logger.debug('Getting sync states', {
          status: params.status,
          direction: params.direction
        });

        const result = await services.appleSyncService.getSyncStates(params);

        logger.info('Sync states retrieved', {
          count: result.data?.length || 0,
          filter: params
        });

        return result;
      } catch (error) {
        logger.error('macContacts get sync states error:', error as any);
        return {
          success: false,
          error:
            error instanceof Error ? error.message : 'Failed to get sync states',
        };
      }
    }
  });

  // Delete sync state
  factory.register({
    channel: 'macContacts:deleteSyncState',
    schema: schemas.macContacts.deleteSyncState,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 deletions per minute
    handler: async (params) => {
      try {
        const services = getServices();
        if (!services.appleSyncService) {
          logger.error('Apple sync service not available');
          return {
            success: false,
            error: 'Apple sync service not available',
          };
        }

        logger.info('Deleting sync state', {
          syncStateId: params.syncStateId
        });

        const result = await services.appleSyncService.deleteSyncState(params.syncStateId);

        if (result.success) {
          logger.info('Sync state deleted successfully', {
            syncStateId: params.syncStateId
          });
        }

        return result;
      } catch (error) {
        logger.error('macContacts delete sync state error:', error as any);
        return {
          success: false,
          error:
            error instanceof Error ? error.message : 'Failed to delete sync state',
        };
      }
    }
  });

  logger.info('macOS Contact handlers registered successfully with enhanced security');
}

/**
 * Cleanup macOS Contact handlers
 * Note: When using factory pattern, cleanup is handled by the factory
 */
export function cleanupMacContactHandlers(): void {
  // Factory pattern handles cleanup automatically
  // This function is kept for backwards compatibility
  logger.info('macOS Contact handlers cleanup delegated to factory');
}