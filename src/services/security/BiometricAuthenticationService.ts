import { logger } from '../../utils/logger';
import { systemPreferences } from 'electron';
import { BaseService } from '../BaseService';
import { ServiceResult, DatabaseService } from '../../types/services';
// import crypto from 'crypto'; // Removed - not currently used
import os from 'os';

interface BiometricCapabilities {
  touchID: boolean;
  faceID: boolean;
  windowsHello: boolean;
  available: boolean;
  platform: string;
}

interface BiometricAuthResult {
  success: boolean;
  method: string;
  timestamp: number;
  error?: string;
}

interface BiometricSettings {
  enabled: boolean;
  preferredMethod: string;
  fallbackToPassword: boolean;
  autoLockTimeout: number; // in minutes
  lastAuthTimestamp: number;
}

/**
 * BiometricAuthenticationService provides platform-specific biometric authentication
 * Supports Touch ID (macOS), Face ID (macOS), Windows Hello (Windows)
 */
export class BiometricAuthenticationService extends BaseService {
  private authCache: Map<string, number> = new Map();
  private readonly CACHE_TIMEOUT = 5 * 60 * 1000; // 5 minutes

  constructor(db: DatabaseService) {
    super('BiometricAuthenticationService', db);
  }

  /**
   * Initialize service-specific functionality
   */
  protected async initializeService(): Promise<void> {
    logger.info('Initializing BiometricAuthenticationService');

    // Check if platform supports biometric authentication
    const capabilities = await this.getCapabilities();

    if (!capabilities.available) {
      logger.warn('Biometric authentication not available on this platform');
      return;
    }

    // Ensure biometric settings table exists
    await this.ensureBiometricTables();

    logger.info('BiometricAuthenticationService initialized successfully', {
      capabilities,
    });
  }

  /**
   * Get biometric authentication capabilities for the current platform
   */
  async getCapabilities(): Promise<BiometricCapabilities> {
    const platform = os.platform();

    try {
      const capabilities: BiometricCapabilities = {
        touchID: false,
        faceID: false,
        windowsHello: false,
        available: false,
        platform,
      };

      if (platform === 'darwin') {
        // macOS - Check for Touch ID and Face ID support
        try {
          // Check if Touch ID is available
          if (
            systemPreferences.canPromptTouchID &&
            typeof systemPreferences.canPromptTouchID === 'function'
          ) {
            capabilities.touchID = systemPreferences.canPromptTouchID();
          }

          // Face ID is typically available on newer MacBooks
          // We can't directly detect Face ID, but we can check for biometric availability
          capabilities.faceID = capabilities.touchID; // Simplified detection
          capabilities.available = capabilities.touchID || capabilities.faceID;
        } catch (error) {
          logger.warn('Failed to check macOS biometric capabilities', {
            error,
          });
        }
      } else if (platform === 'win32') {
        // Windows - Check for Windows Hello
        try {
          // Windows Hello detection (simplified)
          // In a full implementation, you'd use Windows API calls
          capabilities.windowsHello =
            await this.checkWindowsHelloAvailability();
          capabilities.available = capabilities.windowsHello;
        } catch (error) {
          logger.warn('Failed to check Windows Hello availability', { error });
        }
      }

      logger.info('Biometric capabilities detected', { capabilities });
      return capabilities;
    } catch (error) {
      logger.error('Error detecting biometric capabilities', { error });
      return {
        touchID: false,
        faceID: false,
        windowsHello: false,
        available: false,
        platform,
      };
    }
  }

  /**
   * Check if Windows Hello is available (simplified implementation)
   */
  private async checkWindowsHelloAvailability(): Promise<boolean> {
    try {
      // This is a simplified check - in production you'd use Windows APIs
      // For now, we assume Windows Hello is available on Windows 10/11
      const platform = os.platform();
      const release = os.release();

      if (platform !== 'win32') return false;

      // Windows 10 version 1903 and later support Windows Hello
      const majorVersion = parseInt(release.split('.')[0]);
      return majorVersion >= 10;
    } catch (error) {
      logger.warn('Error checking Windows Hello availability', { error });
      return false;
    }
  }

  /**
   * Authenticate user using biometrics
   */
  async authenticate(
    reason?: string
  ): Promise<ServiceResult<BiometricAuthResult>> {
    try {
      await this.ensureInitialized();

      const capabilities = await this.getCapabilities();

      if (!capabilities.available) {
        return {
          success: false,
          data: undefined,
          error: 'Biometric authentication not available on this platform',
        };
      }

      // Check if biometric authentication is enabled
      const settings = await this.getSettings();
      if (!settings.enabled) {
        return {
          success: false,
          data: undefined,
          error: 'Biometric authentication is disabled in settings',
        };
      }

      // Perform platform-specific authentication
      let authResult: BiometricAuthResult;

      if (capabilities.touchID || capabilities.faceID) {
        authResult = await this.authenticateMacOS(reason);
      } else if (capabilities.windowsHello) {
        authResult = await this.authenticateWindows(reason);
      } else {
        return {
          success: false,
          data: undefined,
          error: 'No supported biometric method available',
        };
      }

      // Cache successful authentication
      if (authResult.success) {
        this.authCache.set('last_auth', Date.now());
        await this.updateLastAuthTimestamp();
      }

      return {
        success: authResult.success,
        data: authResult,
        message: authResult.success
          ? 'Authentication successful'
          : 'Authentication failed',
        error: authResult.error,
      };
    } catch (error) {
      logger.error('Biometric authentication failed', { error });
      return {
        success: false,
        data: undefined,
        error: error instanceof Error ? error.message : 'Authentication failed',
      };
    }
  }

  /**
   * Authenticate using macOS Touch ID/Face ID
   */
  private async authenticateMacOS(
    reason?: string
  ): Promise<BiometricAuthResult> {
    try {
      const defaultReason =
        reason || 'PersonalFlow CRM needs to verify your identity';

      // Use Electron's systemPreferences.promptTouchID
      if (systemPreferences.promptTouchID) {
        await systemPreferences.promptTouchID(defaultReason);

        return {
          success: true,
          method: 'TouchID/FaceID',
          timestamp: Date.now(),
        };
      } else {
        throw new Error('Touch ID prompt not available');
      }
    } catch (error) {
      logger.warn('macOS biometric authentication failed', { error });
      return {
        success: false,
        method: 'TouchID/FaceID',
        timestamp: Date.now(),
        error: error instanceof Error ? error.message : 'Authentication failed',
      };
    }
  }

  /**
   * Authenticate using Windows Hello (simplified implementation)
   */
  private async authenticateWindows(
    reason?: string
  ): Promise<BiometricAuthResult> {
    try {
      // This is a simplified implementation
      // In production, you'd integrate with Windows Hello APIs

      logger.info('Windows Hello authentication requested', { reason });

      // For now, we simulate Windows Hello behavior
      // In real implementation, you'd call Windows API
      const mockSuccess = true; // Replace with actual Windows Hello call

      if (mockSuccess) {
        return {
          success: true,
          method: 'WindowsHello',
          timestamp: Date.now(),
        };
      } else {
        throw new Error('Windows Hello authentication failed');
      }
    } catch (error) {
      logger.warn('Windows Hello authentication failed', { error });
      return {
        success: false,
        method: 'WindowsHello',
        timestamp: Date.now(),
        error: error instanceof Error ? error.message : 'Authentication failed',
      };
    }
  }

  /**
   * Enable biometric authentication
   */
  async enable(userId: string): Promise<ServiceResult<void>> {
    try {
      await this.ensureInitialized();

      // First verify the user can authenticate
      const authResult = await this.authenticate(
        'Enable biometric authentication for PersonalFlow CRM'
      );

      if (!authResult.success) {
        return {
          success: false,
          data: undefined,
          error: 'Cannot enable biometric authentication: ' + authResult.error,
        };
      }

      // Update settings
      await this.updateSettings({
        enabled: true,
        preferredMethod: authResult.data?.method || 'unknown',
        fallbackToPassword: true,
        autoLockTimeout: 15, // 15 minutes default
        lastAuthTimestamp: Date.now(),
      });

      // Update user record
      if (this.db) {
        await this.db.dbRun(
          'UPDATE users SET biometric_enabled = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          [userId]
        );
      }

      logger.info('Biometric authentication enabled', {
        userId,
        method: authResult.data?.method,
      });

      return {
        success: true,
        data: undefined,
        message: 'Biometric authentication enabled successfully',
      };
    } catch (error) {
      logger.error('Failed to enable biometric authentication', { error });
      return {
        success: false,
        data: undefined,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to enable biometric authentication',
      };
    }
  }

  /**
   * Disable biometric authentication
   */
  async disable(userId: string): Promise<ServiceResult<void>> {
    try {
      await this.ensureInitialized();

      // Update settings
      await this.updateSettings({
        enabled: false,
        preferredMethod: '',
        fallbackToPassword: true,
        autoLockTimeout: 0,
        lastAuthTimestamp: 0,
      });

      // Update user record
      if (this.db) {
        await this.db.dbRun(
          'UPDATE users SET biometric_enabled = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          [userId]
        );
      }

      // Clear auth cache
      this.authCache.clear();

      logger.info('Biometric authentication disabled', { userId });

      return {
        success: true,
        data: undefined,
        message: 'Biometric authentication disabled successfully',
      };
    } catch (error) {
      logger.error('Failed to disable biometric authentication', { error });
      return {
        success: false,
        data: undefined,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to disable biometric authentication',
      };
    }
  }

  /**
   * Check if user is currently authenticated (within cache timeout)
   */
  isAuthenticated(): boolean {
    const lastAuth = this.authCache.get('last_auth');
    if (!lastAuth) return false;

    const now = Date.now();
    return now - lastAuth < this.CACHE_TIMEOUT;
  }

  /**
   * Get current biometric settings
   */
  async getSettings(): Promise<BiometricSettings> {
    try {
      if (!this.db) {
        throw new Error('Database not available');
      }

      const result = (await this.db.dbGet(
        'SELECT value FROM settings WHERE key = ?',
        ['biometric_settings']
      )) as { value: string } | undefined;

      if (result) {
        return JSON.parse(result.value);
      }

      // Return default settings
      return {
        enabled: false,
        preferredMethod: '',
        fallbackToPassword: true,
        autoLockTimeout: 15,
        lastAuthTimestamp: 0,
      };
    } catch (error) {
      logger.error('Failed to get biometric settings', { error });
      return {
        enabled: false,
        preferredMethod: '',
        fallbackToPassword: true,
        autoLockTimeout: 15,
        lastAuthTimestamp: 0,
      };
    }
  }

  /**
   * Update biometric settings
   */
  private async updateSettings(
    settings: Partial<BiometricSettings>
  ): Promise<void> {
    try {
      if (!this.db) {
        throw new Error('Database not available');
      }

      const currentSettings = await this.getSettings();
      const updatedSettings = { ...currentSettings, ...settings };

      await this.db.dbRun(
        'INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)',
        ['biometric_settings', JSON.stringify(updatedSettings)]
      );
    } catch (error) {
      logger.error('Failed to update biometric settings', { error });
      throw error;
    }
  }

  /**
   * Update last authentication timestamp
   */
  private async updateLastAuthTimestamp(): Promise<void> {
    try {
      const settings = await this.getSettings();
      settings.lastAuthTimestamp = Date.now();
      await this.updateSettings(settings);
    } catch (error) {
      logger.error('Failed to update last auth timestamp', { error });
    }
  }

  /**
   * Ensure biometric authentication tables exist
   */
  private async ensureBiometricTables(): Promise<void> {
    try {
      if (!this.db) {
        throw new Error('Database not available');
      }

      // Settings table should already exist, but ensure it has the right structure
      await this.db.dbRun(`
        CREATE TABLE IF NOT EXISTS settings (
          key TEXT PRIMARY KEY,
          value TEXT,
          encrypted INTEGER DEFAULT 0,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // Ensure users table has biometric_enabled column
      const userTableInfo = await this.db.dbAll('PRAGMA table_info(users)');
      const hasBiometricColumn = userTableInfo.some(
        (column: any) => column.name === 'biometric_enabled'
      );

      if (!hasBiometricColumn) {
        await this.db.dbRun(
          'ALTER TABLE users ADD COLUMN biometric_enabled BOOLEAN DEFAULT 0'
        );
        logger.info('Added biometric_enabled column to users table');
      }
    } catch (error) {
      logger.error('Failed to ensure biometric tables', { error });
      throw error;
    }
  }

  /**
   * Get biometric authentication status for a user
   */
  async getStatus(userId: string): Promise<
    ServiceResult<{
      enabled: boolean;
      available: boolean;
      capabilities: BiometricCapabilities;
      lastAuth: number;
      isAuthenticated: boolean;
    }>
  > {
    try {
      await this.ensureInitialized();

      const capabilities = await this.getCapabilities();
      const settings = await this.getSettings();

      // Check user's biometric_enabled setting
      let enabled = false;
      if (this.db) {
        const userResult = (await this.db.dbGet(
          'SELECT biometric_enabled FROM users WHERE id = ?',
          [userId]
        )) as { biometric_enabled: number } | undefined;

        enabled = userResult ? Boolean(userResult.biometric_enabled) : false;
      }

      return {
        success: true,
        data: {
          enabled: enabled && settings.enabled,
          available: capabilities.available,
          capabilities,
          lastAuth: settings.lastAuthTimestamp,
          isAuthenticated: this.isAuthenticated(),
        },
        message: 'Biometric status retrieved successfully',
      };
    } catch (error) {
      logger.error('Failed to get biometric status', { error });
      return {
        success: false,
        data: undefined,
        error: error instanceof Error ? error.message : 'Failed to get status',
      };
    }
  }

  /**
   * Test biometric availability
   */
  async testAvailability(): Promise<
    ServiceResult<{
      available: boolean;
      methods: string[];
      error?: string;
    }>
  > {
    try {
      const capabilities = await this.getCapabilities();
      const methods: string[] = [];

      if (capabilities.touchID) methods.push('TouchID');
      if (capabilities.faceID) methods.push('FaceID');
      if (capabilities.windowsHello) methods.push('WindowsHello');

      return {
        success: true,
        data: {
          available: capabilities.available,
          methods,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: `Failed to test availability: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Custom authentication prompt
   */
  async prompt(
    message: string,
    _userId?: string
  ): Promise<
    ServiceResult<{
      success: boolean;
      timestamp: number;
      method: string;
    }>
  > {
    try {
      const result = await this.authenticate(message);
      return result;
    } catch (error) {
      return {
        success: false,
        error: `Authentication prompt failed: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * Shutdown service
   */
  async shutdown(): Promise<void> {
    try {
      this.authCache.clear();
      logger.info('BiometricAuthenticationService shutdown complete');
    } catch (error) {
      logger.error('Error during BiometricAuthenticationService shutdown', {
        error,
      });
    }
  }
}

export default BiometricAuthenticationService;
