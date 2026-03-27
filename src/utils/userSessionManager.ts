// SPDX-License-Identifier: EUPL-1.2
import { logger } from './logger';
import type { UserService } from '../services/kg/UserService';

/**
 * Manages user session state in the main process for single-user desktop app
 *
 * In PersonalFlow, each desktop installation has one user, but we track them
 * for audit trails, data attribution, and future multi-user support.
 */
export class UserSessionManager {
  private currentUserId: string | undefined;
  private currentUsername: string | undefined;
  private initialized = false;

  /**
   * Initialize the current user session
   * Creates a default user if none exists (first launch)
   */
  async initializeCurrentUser(userService: UserService): Promise<void> {
    if (this.initialized) {
      logger.debug('UserSessionManager already initialized', {
        userId: this.currentUserId,
        username: this.currentUsername,
      });
      return;
    }

    try {
      // Try to restore existing session
      const restored = await this.tryRestoreStoredSession(userService);
      if (restored) {
        return;
      }

      // Find or create user
      await this.findOrCreateUser(userService);

      // Store userId for future sessions
      await this.storeUserId(this.currentUserId!);

      this.initialized = true;
    } catch (error) {
      logger.error('Failed to initialize user session', {
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      });

      // Don't throw - allow app to continue without userId tracking
      // Operations will work with undefined userId
      this.initialized = true;
    }
  }

  /**
   * Try to restore session from stored userId
   */
  private async tryRestoreStoredSession(
    userService: UserService
  ): Promise<boolean> {
    const storedUserId = await this.loadStoredUserId();
    if (!storedUserId) {
      return false;
    }

    const userResult = await userService.getUserById(storedUserId);
    if (userResult.success && userResult.data) {
      this.currentUserId = userResult.data.id;
      this.currentUsername = userResult.data.properties.username;
      this.initialized = true;

      logger.info('User session restored', {
        userId: this.currentUserId,
        username: this.currentUsername,
      });
      return true;
    }

    return false;
  }

  /**
   * Find existing user or create default user
   */
  private async findOrCreateUser(userService: UserService): Promise<void> {
    const usersResult = await userService.queryUsers({ limit: 1 });

    if (
      usersResult.success &&
      usersResult.data &&
      usersResult.data.length > 0
    ) {
      // Use first user found
      const user = usersResult.data[0];
      this.currentUserId = user.id;
      this.currentUsername = user.properties.username;

      logger.info('Current user initialized from database', {
        userId: this.currentUserId,
        username: this.currentUsername,
      });
    } else {
      // No users exist - create default user for this installation
      const defaultUser = await this.createDefaultUser(userService);
      this.currentUserId = defaultUser.id;
      this.currentUsername = defaultUser.properties.username;

      logger.info('Default user created for new installation', {
        userId: this.currentUserId,
        username: this.currentUsername,
      });
    }
  }

  /**
   * Get current user ID for request attribution
   * Returns undefined if not initialized or failed to initialize
   */
  getCurrentUserId(): string | undefined {
    return this.currentUserId;
  }

  /**
   * Get current username for display purposes
   */
  getCurrentUsername(): string | undefined {
    return this.currentUsername;
  }

  /**
   * Check if session is initialized
   */
  isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Create default user for new desktop installation
   */
  private async createDefaultUser(userService: UserService) {
    const os = await import('os');
    const { v4: uuidv4 } = await import('uuid');

    const osUsername = os.userInfo().username || 'desktop-user';
    const installationId = uuidv4();

    const createResult = await userService.createUser({
      username: osUsername,
      email: `${osUsername}@localhost`,
      full_name: osUsername,
      timezone: this.getSystemTimezone(),
      locale: this.getSystemLocale(),
      metadata: {
        installation_id: installationId,
        installation_date: new Date().toISOString(),
        platform: process.platform,
        arch: process.arch,
      },
    });

    if (createResult.success && createResult.data) {
      return createResult.data;
    }

    // User may already exist (e.g. restored database) — try to find by username
    const existingResult = await userService.findUserByUsername(osUsername);
    if (existingResult.success && existingResult.data) {
      logger.info('Found existing user after create conflict', {
        username: existingResult.data.properties.username,
      });
      return existingResult.data;
    }

    throw new Error('Failed to create or find default user');
  }

  /**
   * Get system timezone
   */
  private getSystemTimezone(): string {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  }

  /**
   * Get system locale
   */
  private getSystemLocale(): string {
    try {
      return Intl.DateTimeFormat().resolvedOptions().locale || 'en-US';
    } catch {
      return 'en-US';
    }
  }

  /**
   * Load stored userId from electron-store or similar
   * For now, returns undefined (can be enhanced later)
   */
  private async loadStoredUserId(): Promise<string | undefined> {
    // TODO: Implement persistent storage using electron-store
    // const Store = require('electron-store');
    // const store = new Store();
    // return store.get('userId');
    return undefined;
  }

  /**
   * Store userId for future sessions
   */
  private async storeUserId(userId: string): Promise<void> {
    // TODO: Implement persistent storage using electron-store
    // const Store = require('electron-store');
    // const store = new Store();
    // store.set('userId', userId);
    logger.debug('UserId stored for future sessions', { userId });
  }

  /**
   * Clear current session (for logout or user switch)
   */
  async clearSession(): Promise<void> {
    this.currentUserId = undefined;
    this.currentUsername = undefined;
    this.initialized = false;

    // TODO: Clear stored userId
    // const Store = require('electron-store');
    // const store = new Store();
    // store.delete('userId');

    logger.info('User session cleared');
  }

  /**
   * Switch to a different user (future multi-user support)
   */
  async switchUser(userId: string, userService: UserService): Promise<boolean> {
    try {
      const userResult = await userService.getUserById(userId);

      if (!userResult.success || !userResult.data) {
        logger.error('Failed to switch user: User not found', { userId });
        return false;
      }

      this.currentUserId = userResult.data.id;
      this.currentUsername = userResult.data.properties.username;

      await this.storeUserId(userId);

      logger.info('User switched successfully', {
        userId: this.currentUserId,
        username: this.currentUsername,
      });

      return true;
    } catch (error) {
      logger.error('Failed to switch user', {
        userId,
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }
}

// Global singleton instance
export const userSessionManager = new UserSessionManager();
