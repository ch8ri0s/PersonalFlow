/**
 * Security Orchestrator
 *
 * Coordinates all security services for PersonalFlow's single-user desktop CRM:
 * - App-level security (lock/unlock)
 * - Encrypted storage and session persistence
 * - CSP nonce management
 * - Migration validation
 * - Simplified authorization
 */

import { app, BrowserWindow } from 'electron';
import { AppSecurityService } from './AppSecurityService';
import { CSPNonceService } from './CSPNonceService';
import { MigrationValidator } from './MigrationValidator';
import { SecureStorageService } from './SecureStorageService';
// BiometricAuthenticationService requires database service - simplified for single-user
import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';

export interface SecurityStatus {
  appSecurityInitialized: boolean;
  cspNonceInitialized: boolean;
  encryptionAvailable: boolean;
  biometricsAvailable: boolean;
  isAppLocked: boolean;
  totalStoredKeys: number;
}

export interface SecurityConfig {
  enableBiometrics: boolean;
  autoLockTimeout: number; // minutes
  enableCSPNonces: boolean;
  strictMigrationValidation: boolean;
  rotateNoncesInterval: number; // minutes
}

/**
 * Central orchestrator for all security services
 * Provides a unified interface for PersonalFlow's security architecture
 */
export class SecurityOrchestrator {
  private static instance: SecurityOrchestrator | null = null;

  private appSecurity: AppSecurityService;
  private cspNonce: CSPNonceService;
  private migrationValidator: MigrationValidator;
  private secureStorage: SecureStorageService;

  private isInitialized = false;

  private constructor() {
    this.appSecurity = AppSecurityService.getInstance();
    this.cspNonce = CSPNonceService.getInstance();
    this.migrationValidator = MigrationValidator.getInstance();
    this.secureStorage = SecureStorageService.getInstance();
  }

  static getInstance(): SecurityOrchestrator {
    if (!SecurityOrchestrator.instance) {
      SecurityOrchestrator.instance = new SecurityOrchestrator();
    }
    return SecurityOrchestrator.instance;
  }

  /**
   * Initialize all security services
   */
  async initializeAllSecurity(config?: Partial<SecurityConfig>): Promise<ServiceResult<SecurityStatus>> {
    try {
      logger.info('Initializing PersonalFlow Security Architecture');

      const defaultConfig: SecurityConfig = {
        enableBiometrics: true,
        autoLockTimeout: 30,
        enableCSPNonces: true,
        strictMigrationValidation: true,
        rotateNoncesInterval: 15
      };

      const finalConfig = { ...defaultConfig, ...config };

      // Initialize core app security
      const appSecurityResult = await this.appSecurity.initialize();
      if (!appSecurityResult.success) {
        return ServiceResultBuilder.error(`App security initialization failed: ${appSecurityResult.error}`);
      }

      // Configure app security settings
      if (finalConfig.enableBiometrics || finalConfig.autoLockTimeout !== 30) {
        const configResult = await this.appSecurity.configureSettings({
          requireBiometrics: finalConfig.enableBiometrics,
          autoLockTimeout: finalConfig.autoLockTimeout
        });

        if (!configResult.success) {
          logger.warn('Could not configure biometric authentication', { error: configResult.error });
        }
      }

      // Initialize CSP nonce service
      let cspInitialized = false;
      if (finalConfig.enableCSPNonces) {
        const cspResult = await this.cspNonce.initialize({
          enableNonces: true,
          rotateInterval: finalConfig.rotateNoncesInterval,
          strictMode: true
        });

        cspInitialized = cspResult.success;
        if (!cspInitialized) {
          logger.warn('CSP nonce service failed to initialize', { error: cspResult.error });
        }
      }

      // Get security status
      const status = await this.getSecurityStatus();
      if (!status.success) {
        return ServiceResultBuilder.error(`Failed to get security status: ${status.error}`);
      }

      this.isInitialized = true;

      logger.info('PersonalFlow Security Architecture initialized successfully', {
        config: finalConfig,
        status: status.data
      });

      return status;
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Security orchestrator initialization failed:', { error: errorMessage });
      return ServiceResultBuilder.error(`Security initialization failed: ${errorMessage}`);
    }
  }

  /**
   * Configure security for a new BrowserWindow
   */
  async setupWindowSecurity(window: BrowserWindow): Promise<ServiceResult<void>> {
    try {
      if (!this.isInitialized) {
        return ServiceResultBuilder.error('Security orchestrator not initialized');
      }

      // Configure CSP for the window
      const cspResult = await this.cspNonce.configureWindowCSP(window);
      if (!cspResult.success) {
        logger.warn('Failed to configure CSP for window', { error: cspResult.error });
      }

      logger.info('Window security configured', { windowId: window.id });
      return ServiceResultBuilder.success(undefined);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Window security setup failed:', { error: errorMessage });
      return ServiceResultBuilder.error(`Window security setup failed: ${errorMessage}`);
    }
  }

  /**
   * Validate a database migration for security issues
   */
  async validateMigration(migrationName: string, migrationContent: string): Promise<ServiceResult<boolean>> {
    try {
      const validationResult = await this.migrationValidator.validateMigrationContent(
        migrationContent,
        migrationName
      );

      if (!validationResult.success) {
        return ServiceResultBuilder.error(`Migration validation failed: ${validationResult.error}`);
      }

      const isValid = validationResult.data!.valid;
      const issues = [
        ...validationResult.data!.errors,
        ...validationResult.data!.securityIssues
      ];

      if (!isValid) {
        logger.error('Migration validation failed', {
          migration: migrationName,
          issues
        });
        return ServiceResultBuilder.error(`Migration has security issues: ${issues.join(', ')}`);
      }

      if (validationResult.data!.warnings.length > 0) {
        logger.warn('Migration validation warnings', {
          migration: migrationName,
          warnings: validationResult.data!.warnings
        });
      }

      logger.info('Migration validated successfully', { migration: migrationName });
      return ServiceResultBuilder.success(true);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Migration validation error:', { error: errorMessage });
      return ServiceResultBuilder.error(`Migration validation error: ${errorMessage}`);
    }
  }

  /**
   * Handle app unlock request
   */
  async unlockApp(options?: { skipBiometrics?: boolean }): Promise<ServiceResult<boolean>> {
    try {
      return await this.appSecurity.unlockApp(options);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('App unlock failed:', { error: errorMessage });
      return ServiceResultBuilder.error(`App unlock failed: ${errorMessage}`);
    }
  }

  /**
   * Handle app lock request
   */
  async lockApp(): Promise<ServiceResult<void>> {
    try {
      return await this.appSecurity.lockApp();
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('App lock failed:', { error: errorMessage });
      return ServiceResultBuilder.error(`App lock failed: ${errorMessage}`);
    }
  }

  /**
   * Check if app is currently unlocked
   */
  isAppUnlocked(): boolean {
    return this.appSecurity.isUnlocked();
  }

  /**
   * Authorize an operation (simplified RBAC replacement)
   */
  authorizeOperation(requireUnlock: boolean = true): { authorized: boolean; reason?: string } {
    return this.appSecurity.authorize(requireUnlock);
  }

  /**
   * Update user activity (for auto-lock)
   */
  updateActivity(): void {
    this.appSecurity.updateActivity();
  }

  /**
   * Store sensitive data securely
   */
  async storeSecureData(key: string, data: any): Promise<ServiceResult<void>> {
    try {
      return await this.appSecurity.storeSecureData(key, data);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Secure data storage failed:', { key, error: errorMessage });
      return ServiceResultBuilder.error(`Secure storage failed: ${errorMessage}`);
    }
  }

  /**
   * Retrieve sensitive data securely
   */
  async retrieveSecureData<T>(key: string): Promise<ServiceResult<T | null>> {
    try {
      return await this.appSecurity.retrieveSecureData<T>(key);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Secure data retrieval failed:', { key, error: errorMessage });
      return ServiceResultBuilder.error(`Secure retrieval failed: ${errorMessage}`);
    }
  }

  /**
   * Get current CSP nonces
   */
  getCurrentCSPNonces() {
    return this.cspNonce.getCurrentNonces();
  }

  /**
   * Rotate CSP nonces manually
   */
  async rotateCSPNonces(): Promise<ServiceResult<any>> {
    try {
      return await this.cspNonce.rotateNonces();
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('CSP nonce rotation failed:', { error: errorMessage });
      return ServiceResultBuilder.error(`Nonce rotation failed: ${errorMessage}`);
    }
  }

  /**
   * Get comprehensive security status
   */
  async getSecurityStatus(): Promise<ServiceResult<SecurityStatus>> {
    try {
      // Get storage status
      const storageStatus = await this.secureStorage.getStorageStatus();

      const status: SecurityStatus = {
        appSecurityInitialized: this.isInitialized,
        cspNonceInitialized: true, // CSP is always available
        encryptionAvailable: this.secureStorage.isAvailable(),
        biometricsAvailable: false, // Simplified for single-user - OS handles biometrics
        isAppLocked: !this.appSecurity.isUnlocked(),
        totalStoredKeys: storageStatus.success ? storageStatus.data!.keysCount : 0
      };

      return ServiceResultBuilder.success(status);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Failed to get security status:', { error: errorMessage });
      return ServiceResultBuilder.error(`Status check failed: ${errorMessage}`);
    }
  }

  /**
   * Emergency security reset (clear all stored data)
   */
  async emergencyReset(): Promise<ServiceResult<void>> {
    try {
      logger.warn('Performing emergency security reset');

      // Lock the app
      await this.lockApp();

      // List and delete all stored keys
      const keysResult = await this.secureStorage.listStoredKeys();
      if (keysResult.success && keysResult.data) {
        for (const keyId of keysResult.data) {
          await this.secureStorage.deleteEncryptionKey(keyId);
        }
      }

      logger.info('Emergency security reset completed');
      return ServiceResultBuilder.success(undefined);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Emergency reset failed:', { error: errorMessage });
      return ServiceResultBuilder.error(`Emergency reset failed: ${errorMessage}`);
    }
  }

  /**
   * Clean up all security services
   */
  destroy(): void {
    try {
      this.appSecurity.destroy();
      this.cspNonce.destroy();
      this.isInitialized = false;

      logger.info('Security orchestrator destroyed');
    } catch (error: any) {
      logger.error('Error during security cleanup:', { error: error.message });
    }
  }
}

// Export singleton
export const securityOrchestrator = SecurityOrchestrator.getInstance();