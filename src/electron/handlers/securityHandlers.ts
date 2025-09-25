/**
 * Security IPC Handlers
 *
 * Provides IPC interface for security operations in PersonalFlow's single-user desktop CRM:
 * - App lock/unlock
 * - Security status queries
 * - Biometric authentication
 */

import { IpcMain } from 'electron';
import { SecurityOrchestrator } from '../../services/security/SecurityOrchestrator';
import { logger } from '../../utils/logger';

/**
 * Register security-related IPC handlers
 */
export function registerSecurityHandlers(ipcMain: IpcMain) {
  const securityOrchestrator = SecurityOrchestrator.getInstance();

  logger.info('Registering security IPC handlers...');

  /**
   * Lock the application
   */
  ipcMain.handle('app:lock', async () => {
    try {
      const result = await securityOrchestrator.lockApp();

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
   * Unlock the application with biometric authentication
   */
  ipcMain.handle('app:unlock', async (_, options?: { reason?: string }) => {
    try {
      const result = await securityOrchestrator.unlockApp(options);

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
   * Get current security status
   */
  ipcMain.handle('app:security-status', async () => {
    try {
      const result = await securityOrchestrator.getSecurityStatus();

      logger.debug('Security status retrieved', { status: result.data });

      return result;
    } catch (error) {
      logger.error('Error getting security status', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get security status'
      };
    }
  });

  /**
   * Check if app is currently locked
   */
  ipcMain.handle('app:is-locked', async () => {
    try {
      const result = await securityOrchestrator.isAppLocked();

      return result;
    } catch (error) {
      logger.error('Error checking lock status', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to check lock status'
      };
    }
  });

  /**
   * Configure security settings
   */
  ipcMain.handle('app:configure-security', async (_, settings: {
    enableBiometrics?: boolean;
    autoLockTimeout?: number;
    requireUnlockOnStartup?: boolean;
  }) => {
    try {
      const appSecurity = securityOrchestrator.getAppSecurityService();
      const result = await appSecurity.configureSettings(settings);

      if (result.success) {
        logger.info('Security settings updated', { settings });
      } else {
        logger.warn('Failed to update security settings', { error: result.error });
      }

      return result;
    } catch (error) {
      logger.error('Error configuring security', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to configure security'
      };
    }
  });

  /**
   * Store encrypted data securely
   */
  ipcMain.handle('secure:store', async (_, key: string, value: any) => {
    try {
      const secureStorage = securityOrchestrator.getSecureStorageService();
      const result = await secureStorage.store(key, value);

      if (result.success) {
        logger.debug('Data stored securely', { key });
      } else {
        logger.warn('Failed to store secure data', { key, error: result.error });
      }

      return result;
    } catch (error) {
      logger.error('Error storing secure data', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to store data'
      };
    }
  });

  /**
   * Retrieve encrypted data
   */
  ipcMain.handle('secure:retrieve', async (_, key: string) => {
    try {
      const secureStorage = securityOrchestrator.getSecureStorageService();
      const result = await secureStorage.retrieve(key);

      if (result.success) {
        logger.debug('Secure data retrieved', { key });
      } else {
        logger.warn('Failed to retrieve secure data', { key, error: result.error });
      }

      return result;
    } catch (error) {
      logger.error('Error retrieving secure data', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to retrieve data'
      };
    }
  });

  /**
   * Delete encrypted data
   */
  ipcMain.handle('secure:delete', async (_, key: string) => {
    try {
      const secureStorage = securityOrchestrator.getSecureStorageService();
      const result = await secureStorage.delete(key);

      if (result.success) {
        logger.debug('Secure data deleted', { key });
      } else {
        logger.warn('Failed to delete secure data', { key, error: result.error });
      }

      return result;
    } catch (error) {
      logger.error('Error deleting secure data', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to delete data'
      };
    }
  });

  /**
   * Get current CSP nonce for content security
   */
  ipcMain.handle('security:get-csp-nonce', async () => {
    try {
      const cspService = securityOrchestrator.getCSPNonceService();
      const nonce = cspService.getCurrentNonce();

      return {
        success: true,
        data: { nonce }
      };
    } catch (error) {
      logger.error('Error getting CSP nonce', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get CSP nonce'
      };
    }
  });

  /**
   * Validate a database migration for security issues
   */
  ipcMain.handle('security:validate-migration', async (_, migrationContent: string) => {
    try {
      const validator = securityOrchestrator.getMigrationValidator();
      const result = await validator.validateMigration(migrationContent);

      if (!result.isValid) {
        logger.warn('Migration validation failed', { issues: result.issues });
      }

      return {
        success: true,
        data: result
      };
    } catch (error) {
      logger.error('Error validating migration', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to validate migration'
      };
    }
  });

  logger.info('Security handlers registered successfully');
}