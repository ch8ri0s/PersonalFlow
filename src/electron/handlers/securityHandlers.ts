/**
 * Simplified Security IPC Handlers
 *
 * Provides IPC interface for essential security operations in PersonalFlow's single-user desktop CRM:
 * - App lock/unlock
 * - Security status queries
 */

import { IpcMain } from 'electron';
import { AppSecurityService } from '../../services/security/AppSecurityService';
import { logger } from '../../utils/logger';

/**
 * Register simplified security-related IPC handlers
 */
export function registerSecurityHandlers(ipcMain: IpcMain) {
  const appSecurity = AppSecurityService.getInstance();

  logger.info('Registering simplified security IPC handlers...');

  /**
   * Lock the application
   */
  ipcMain.handle('app:lock', async () => {
    try {
      const result = await appSecurity.lockApp();

      if (result.success) {
        logger.info('App locked successfully');
      } else {
        logger.warn('App lock failed', { error: result.error });
      }

      return result;
    } catch (error) {
      logger.error('Error locking app', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to lock app'
      };
    }
  });

  /**
   * Unlock the application
   */
  ipcMain.handle('app:unlock', async (_, options?: { skipBiometrics?: boolean }) => {
    try {
      const result = await appSecurity.unlockApp(options);

      if (result.success) {
        logger.info('App unlocked successfully');
      } else {
        logger.warn('App unlock failed', { error: result.error });
      }

      return result;
    } catch (error) {
      logger.error('Error unlocking app', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to unlock app'
      };
    }
  });

  /**
   * Check if app is currently locked
   */
  ipcMain.handle('app:is-locked', async () => {
    try {
      const isLocked = !appSecurity.isUnlocked();

      return {
        success: true,
        data: isLocked
      };
    } catch (error) {
      logger.error('Error checking lock status', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to check lock status'
      };
    }
  });

  logger.info('Simplified security handlers registered successfully');
}