/**
 * macOS Contacts Integration Handlers
 * Handles interaction with native macOS Contacts app via AppleContactsSyncService
 */

import { ipcMain } from 'electron';
import { logger } from '../../utils/logger';
import { getServices } from '../serviceManager';
import { getMacContactsBridge } from '../native/MacContactsBridge';

// eslint-disable-next-line max-lines-per-function -- macOS Contacts handlers require comprehensive IPC registration
export function registerMacContactHandlers(): void {
  logger.info('Registering macOS Contact handlers...');

  const bridge = getMacContactsBridge();

  // Get macOS Contacts status
  ipcMain.handle('macContacts:getStatus', async () => {
    try {
      const services = getServices();

      if (process.platform !== 'darwin') {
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
  });

  // Get macOS Contacts permission status
  ipcMain.handle('macContacts:getPermissionStatus', async () => {
    try {
      if (process.platform !== 'darwin') {
        return {
          success: true,
          data: { status: 'not_applicable' },
        };
      }

      const permission = await bridge.getPermissionStatus();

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
  });

  // Request macOS Contacts permission
  ipcMain.handle('macContacts:requestPermission', async () => {
    try {
      if (process.platform !== 'darwin') {
        return {
          success: false,
          error: 'Not running on macOS',
        };
      }

      const granted = await bridge.requestPermission();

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
  });

  // Import contacts from macOS Contacts
  ipcMain.handle('macContacts:import', async (_event, options) => {
    try {
      if (process.platform !== 'darwin') {
        return {
          success: false,
          error: 'Not running on macOS',
        };
      }

      const services = getServices();
      if (!services.appleSyncService) {
        return {
          success: false,
          error: 'Apple sync service not available',
        };
      }

      const result = await services.appleSyncService.syncFromApple(options);

      return result;
    } catch (error) {
      logger.error('macContacts import error:', error as any);
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to import contacts',
      };
    }
  });

  // Sync with macOS Contacts
  ipcMain.handle('macContacts:sync', async (_event, options) => {
    try {
      if (process.platform !== 'darwin') {
        return {
          success: false,
          error: 'Not running on macOS',
        };
      }

      const services = getServices();
      if (!services.appleSyncService) {
        return {
          success: false,
          error: 'Apple sync service not available',
        };
      }

      const result = await services.appleSyncService.syncFromApple({
        direction: 'bidirectional',
        ...options,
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
  });

  // Sync single contact to Apple
  ipcMain.handle('macContacts:syncContactToApple', async (_event, { contactId }) => {
    try {
      if (process.platform !== 'darwin') {
        return {
          success: false,
          error: 'Not running on macOS',
        };
      }

      const services = getServices();
      if (!services.appleSyncService) {
        return {
          success: false,
          error: 'Apple sync service not available',
        };
      }

      const result = await services.appleSyncService.syncToApple(contactId);

      return result;
    } catch (error) {
      logger.error('macContacts sync to Apple error:', error as any);
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to sync contact to Apple',
      };
    }
  });

  // Get sync states
  ipcMain.handle('macContacts:getSyncStates', async (_event, filter) => {
    try {
      const services = getServices();
      if (!services.appleSyncService) {
        return {
          success: false,
          error: 'Apple sync service not available',
        };
      }

      const result = await services.appleSyncService.getSyncStates(filter);

      return result;
    } catch (error) {
      logger.error('macContacts get sync states error:', error as any);
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to get sync states',
      };
    }
  });

  // Delete sync state
  ipcMain.handle('macContacts:deleteSyncState', async (_event, { syncStateId }) => {
    try {
      const services = getServices();
      if (!services.appleSyncService) {
        return {
          success: false,
          error: 'Apple sync service not available',
        };
      }

      const result = await services.appleSyncService.deleteSyncState(syncStateId);

      return result;
    } catch (error) {
      logger.error('macContacts delete sync state error:', error as any);
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to delete sync state',
      };
    }
  });

  logger.info('macOS Contact handlers registered successfully');
}

/**
 * Cleanup macOS Contact handlers
 */
export function cleanupMacContactHandlers(): void {
  const channels = [
    'macContacts:getStatus',
    'macContacts:getPermissionStatus',
    'macContacts:requestPermission',
    'macContacts:import',
    'macContacts:sync',
  ];

  channels.forEach((channel) => {
    ipcMain.removeHandler(channel);
  });

  logger.info('macOS Contact handlers cleaned up');
}
