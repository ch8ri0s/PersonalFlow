/**
 * Simplified App Security Service for Single-User Desktop CRM
 *
 * Provides essential security for a single-user desktop application:
 * - Simple app lock/unlock
 * - Auto-lock with configurable timeout
 * - Activity tracking
 * - No over-engineering - just what's needed
 */

import { app } from 'electron';
import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';

export interface AppSecurityConfig {
  autoLockTimeout: number; // minutes, 0 = disabled
}

/**
 * Single-User App Security Manager
 * Simple lock/unlock functionality appropriate for desktop CRM
 */
export class AppSecurityService {
  private static instance: AppSecurityService | null = null;

  private isAppUnlocked = false;
  private autoLockTimeout = 60; // Default 60 minutes
  private lastActivity = Date.now();
  private autoLockTimer: NodeJS.Timeout | null = null;

  private constructor() {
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
      logger.info('Initializing simplified AppSecurityService');

      // Start unlocked by default (like Apple Contacts)
      this.isAppUnlocked = true;
      this.resetAutoLockTimer();

      logger.info('AppSecurityService initialized - app starts unlocked');
      return ServiceResultBuilder.success(undefined);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Failed to initialize AppSecurityService:', { error: errorMessage });
      return ServiceResultBuilder.error(`Failed to initialize security service: ${errorMessage}`);
    }
  }

  /**
   * Unlock the app
   */
  async unlockApp(options?: { skipBiometrics?: boolean }): Promise<ServiceResult<boolean>> {
    try {
      logger.info('App unlocked');

      this.isAppUnlocked = true;
      this.lastActivity = Date.now();
      this.resetAutoLockTimer();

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
      logger.info('App locked');

      this.isAppUnlocked = false;

      if (this.autoLockTimer) {
        clearTimeout(this.autoLockTimer);
        this.autoLockTimer = null;
      }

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
    return this.isAppUnlocked;
  }

  /**
   * Update activity timestamp (call on user interactions)
   */
  updateActivity(): void {
    this.lastActivity = Date.now();
    this.resetAutoLockTimer();
  }

  /**
   * Configure auto-lock timeout
   */
  async configureSettings(config: Partial<AppSecurityConfig>): Promise<ServiceResult<void>> {
    try {
      if (config.autoLockTimeout !== undefined) {
        this.autoLockTimeout = config.autoLockTimeout;
        logger.info('Auto-lock timeout updated', { timeout: config.autoLockTimeout });
        this.resetAutoLockTimer();
      }

      return ServiceResultBuilder.success(undefined);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Failed to configure security settings:', { error: errorMessage });
      return ServiceResultBuilder.error(`Failed to configure security: ${errorMessage}`);
    }
  }

  /**
   * Simple authorization check (replaces complex RBAC)
   */
  authorize(requireUnlock: boolean = true): { authorized: boolean; reason?: string } {
    if (requireUnlock && !this.isAppUnlocked) {
      return {
        authorized: false,
        reason: 'App is locked. Please unlock to continue.'
      };
    }

    // Update activity on authorized access
    if (this.isAppUnlocked) {
      this.updateActivity();
    }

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

  private resetAutoLockTimer(): void {
    if (this.autoLockTimer) {
      clearTimeout(this.autoLockTimer);
      this.autoLockTimer = null;
    }

    // Only set timer if unlocked and timeout is enabled (> 0)
    if (this.isAppUnlocked && this.autoLockTimeout > 0) {
      const timeoutMs = this.autoLockTimeout * 60 * 1000;
      this.autoLockTimer = setTimeout(async () => {
        logger.info('Auto-locking app due to inactivity');
        await this.lockApp();
      }, timeoutMs);
    }
  }

  private setupActivityTracking(): void {
    // Listen for app focus events to track activity
    app.on('browser-window-focus', () => {
      if (this.isAppUnlocked) {
        this.updateActivity();
      }
    });
  }
}

// Export singleton instance
export const appSecurity = AppSecurityService.getInstance();