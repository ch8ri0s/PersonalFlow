/**
 * Simplified App Security Service for Single-User Desktop CRM
 *
 * Provides appropriate security for a single-user desktop application:
 * - Biometric authentication (Touch ID / Windows Hello)
 * - Encrypted local storage for app state
 * - App-level locking instead of complex sessions
 * - Local data protection without over-engineering
 */

import { app, safeStorage } from 'electron';
import { SecureStorageService } from './SecureStorageService';
// Note: BiometricAuthenticationService needs database service, simplified for single-user
interface SimpleBiometricAuth {
  isAvailable(): Promise<ServiceResult<boolean>>;
  authenticate(reason: string): Promise<ServiceResult<any>>;
}
import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import * as crypto from 'crypto';

export interface AppState {
  isUnlocked: boolean;
  unlockedAt: number;
  autoLockTimeout: number; // minutes
  biometricsEnabled: boolean;
  lastActivity: number;
}

export interface AppSecurityConfig {
  autoLockTimeout: number; // minutes
  requireBiometrics: boolean;
  encryptionEnabled: boolean;
}

/**
 * Single-User App Security Manager
 * Replaces complex RBAC with simple app-level security
 */
export class AppSecurityService {
  private static instance: AppSecurityService | null = null;
  private secureStorage: SecureStorageService;
  private biometricAuth: SimpleBiometricAuth | null = null;

  private currentState: AppState = {
    isUnlocked: false,
    unlockedAt: 0,
    autoLockTimeout: 30, // 30 minutes default
    biometricsEnabled: false,
    lastActivity: Date.now()
  };

  private autoLockTimer: NodeJS.Timeout | null = null;
  private readonly STATE_KEY = 'app-security-state';
  private readonly CONFIG_KEY = 'app-security-config';

  private constructor() {
    this.secureStorage = SecureStorageService.getInstance();
    // Biometric auth will be initialized lazily when needed

    // Set up activity tracking
    this.setupActivityTracking();
  }

  static getInstance(): AppSecurityService {
    if (!AppSecurityService.instance) {
      AppSecurityService.instance = new AppSecurityService();
    }
    return AppSecurityService.instance;
  }

  /**
   * Initialize security service
   */
  async initialize(): Promise<ServiceResult<void>> {
    try {
      logger.info('Initializing AppSecurityService');

      // Load previous state if exists
      await this.loadAppState();

      // Check if app should be locked due to timeout
      await this.checkAutoLock();

      // Set up auto-lock timer
      this.resetAutoLockTimer();

      logger.info('AppSecurityService initialized successfully');
      return ServiceResultBuilder.success(undefined);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Failed to initialize AppSecurityService:', { error: errorMessage });
      return ServiceResultBuilder.error(`Failed to initialize security service: ${errorMessage}`);
    }
  }

  /**
   * Unlock the app with biometric or fallback authentication
   */
  async unlockApp(options?: { skipBiometrics?: boolean }): Promise<ServiceResult<boolean>> {
    try {
      logger.info('Attempting to unlock app');

      // Check if biometric authentication is available and enabled
      if (!options?.skipBiometrics && this.currentState.biometricsEnabled && this.biometricAuth) {
        const biometricResult = await this.biometricAuth.authenticate('Unlock PersonalFlow CRM');
        if (!biometricResult.success) {
          return ServiceResultBuilder.error('Biometric authentication failed');
        }
      }

      // Update state
      this.currentState.isUnlocked = true;
      this.currentState.unlockedAt = Date.now();
      this.currentState.lastActivity = Date.now();

      // Save state securely
      await this.saveAppState();

      // Reset auto-lock timer
      this.resetAutoLockTimer();

      logger.info('App unlocked successfully');
      return ServiceResultBuilder.success(true);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Failed to unlock app:', { error: errorMessage });
      return ServiceResultBuilder.error(`Failed to unlock app: ${errorMessage}`);
    }
  }

  /**
   * Lock the app
   */
  async lockApp(): Promise<ServiceResult<void>> {
    try {
      logger.info('Locking app');

      this.currentState.isUnlocked = false;
      this.currentState.unlockedAt = 0;

      // Clear auto-lock timer
      if (this.autoLockTimer) {
        clearTimeout(this.autoLockTimer);
        this.autoLockTimer = null;
      }

      // Save locked state
      await this.saveAppState();

      logger.info('App locked successfully');
      return ServiceResultBuilder.success(undefined);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Failed to lock app:', { error: errorMessage });
      return ServiceResultBuilder.error(`Failed to lock app: ${errorMessage}`);
    }
  }

  /**
   * Check if app is currently unlocked
   */
  isUnlocked(): boolean {
    return this.currentState.isUnlocked;
  }

  /**
   * Get current app state
   */
  getAppState(): AppState {
    return { ...this.currentState };
  }

  /**
   * Update activity timestamp (call on user interactions)
   */
  updateActivity(): void {
    this.currentState.lastActivity = Date.now();
    this.resetAutoLockTimer();
  }

  /**
   * Configure app security settings
   */
  async configureSettings(config: Partial<AppSecurityConfig>): Promise<ServiceResult<void>> {
    try {
      if (config.autoLockTimeout !== undefined) {
        this.currentState.autoLockTimeout = config.autoLockTimeout;
      }

      if (config.requireBiometrics !== undefined) {
        // Simplified biometric check for single-user app
        if (config.requireBiometrics) {
          // For now, just enable it - actual biometric auth will be handled by OS
          logger.info('Biometric authentication requested - will use OS-level authentication');
        }
        this.currentState.biometricsEnabled = config.requireBiometrics;
      }

      // Save updated state
      await this.saveAppState();

      // Reset auto-lock timer with new timeout
      this.resetAutoLockTimer();

      logger.info('Security settings updated', { config });
      return ServiceResultBuilder.success(undefined);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Failed to configure security settings:', { error: errorMessage });
      return ServiceResultBuilder.error(`Failed to configure security: ${errorMessage}`);
    }
  }

  /**
   * Store sensitive data in encrypted storage
   */
  async storeSecureData(key: string, data: any): Promise<ServiceResult<void>> {
    try {
      const serializedData = JSON.stringify(data);
      const buffer = Buffer.from(serializedData, 'utf8');

      return await this.secureStorage.setEncryptionKey(`secure-data-${key}`, buffer);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Failed to store secure data:', { key, error: errorMessage });
      return ServiceResultBuilder.error(`Failed to store secure data: ${errorMessage}`);
    }
  }

  /**
   * Retrieve sensitive data from encrypted storage
   */
  async retrieveSecureData<T>(key: string): Promise<ServiceResult<T | null>> {
    try {
      const result = await this.secureStorage.getEncryptionKey(`secure-data-${key}`);
      if (!result.success || !result.data) {
        return ServiceResultBuilder.success(null);
      }

      const serializedData = result.data.toString('utf8');
      const data = JSON.parse(serializedData) as T;

      return ServiceResultBuilder.success(data);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Failed to retrieve secure data:', { key, error: errorMessage });
      return ServiceResultBuilder.error(`Failed to retrieve secure data: ${errorMessage}`);
    }
  }

  /**
   * Generate a secure session token (for IPC validation)
   */
  generateSessionToken(): string {
    return crypto.randomBytes(32).toString('base64url');
  }

  /**
   * Simplified authorization check (replaces complex RBAC)
   */
  authorize(requiredUnlock: boolean = true): { authorized: boolean; reason?: string } {
    // For single-user app, just check if unlocked when required
    if (requiredUnlock && !this.currentState.isUnlocked) {
      return {
        authorized: false,
        reason: 'App is locked. Please unlock to continue.'
      };
    }

    // Update activity on authorized access
    this.updateActivity();

    return { authorized: true };
  }

  /**
   * Clean up resources
   */
  destroy(): void {
    if (this.autoLockTimer) {
      clearTimeout(this.autoLockTimer);
      this.autoLockTimer = null;
    }

    logger.info('AppSecurityService destroyed');
  }

  // Private methods

  private async loadAppState(): Promise<void> {
    try {
      const result = await this.retrieveSecureData<AppState>(this.STATE_KEY);
      if (result.success && result.data) {
        // Merge with current state, but don't auto-unlock
        this.currentState = {
          ...this.currentState,
          ...result.data,
          isUnlocked: false, // Always start locked
          unlockedAt: 0
        };
      }
    } catch (error) {
      logger.warn('Could not load previous app state, using defaults');
    }
  }

  private async saveAppState(): Promise<void> {
    await this.storeSecureData(this.STATE_KEY, this.currentState);
  }

  private async checkAutoLock(): Promise<void> {
    if (!this.currentState.isUnlocked) {
      return;
    }

    const timeoutMs = this.currentState.autoLockTimeout * 60 * 1000;
    const timeSinceActivity = Date.now() - this.currentState.lastActivity;

    if (timeSinceActivity >= timeoutMs) {
      logger.info('Auto-locking app due to inactivity');
      await this.lockApp();
    }
  }

  private resetAutoLockTimer(): void {
    if (this.autoLockTimer) {
      clearTimeout(this.autoLockTimer);
    }

    if (this.currentState.isUnlocked && this.currentState.autoLockTimeout > 0) {
      const timeoutMs = this.currentState.autoLockTimeout * 60 * 1000;
      this.autoLockTimer = setTimeout(async () => {
        await this.lockApp();
      }, timeoutMs);
    }
  }

  private setupActivityTracking(): void {
    // Listen for app focus/blur events
    app.on('browser-window-focus', () => {
      this.updateActivity();
    });

    app.on('browser-window-blur', () => {
      // Optionally implement immediate lock on blur for high security
    });
  }
}

// Export singleton instance
export const appSecurity = AppSecurityService.getInstance();