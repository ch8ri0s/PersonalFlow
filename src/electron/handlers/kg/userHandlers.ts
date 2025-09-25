import { ipcMain } from 'electron';
import type {
  UserService,
  UserOptions,
  SessionOptions,
} from '../../../services/kg/UserService';
import { logger } from '../../../utils/logger';

/**
 * Register all user-related IPC handlers
 * Unified handler for all user management operations
 */
export function registerUserHandlers(userService: UserService) {
  logger.info('Registering user IPC handlers...');

  /**
   * Create a new user account
   */
  ipcMain.handle('user:create', async (event, options: UserOptions) => {
    try {
      logger.debug('IPC user:create called', {
        username: options.username,
        email: options.email,
        fullName: options.full_name,
      });

      const result = await userService.createUser(options);

      if (result.success) {
        logger.debug('User created successfully', {
          userId: result.data?.id,
          username: options.username,
        });
      } else {
        logger.error('Failed to create user', {
          error: result.error,
          username: options.username,
        });
      }

      return result;
    } catch (error) {
      logger.error('Error in user:create handler', {
        error: (error as Error).message,
        username: options.username,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Find user by username
   */
  ipcMain.handle('user:findByUsername', async (event, username: string) => {
    try {
      logger.debug('IPC user:findByUsername called', { username });

      const result = await userService.findUserByUsername(username);

      if (result.success) {
        logger.debug('User lookup completed', {
          username,
          found: !!result.data,
        });
      } else {
        logger.error('Failed to find user by username', {
          error: result.error,
          username,
        });
      }

      return result;
    } catch (error) {
      logger.error('Error in user:findByUsername handler', {
        error: (error as Error).message,
        username,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Find user by email
   */
  ipcMain.handle('user:findByEmail', async (event, email: string) => {
    try {
      logger.debug('IPC user:findByEmail called', { email });

      const result = await userService.findUserByEmail(email);

      if (result.success) {
        logger.debug('User lookup by email completed', {
          email,
          found: !!result.data,
        });
      } else {
        logger.error('Failed to find user by email', {
          error: result.error,
          email,
        });
      }

      return result;
    } catch (error) {
      logger.error('Error in user:findByEmail handler', {
        error: (error as Error).message,
        email,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Get user by ID
   */
  ipcMain.handle('user:get', async (event, userId: string) => {
    try {
      logger.debug('IPC user:get called', { userId });

      const result = await userService.getUser(userId);

      if (result.success) {
        logger.debug('User retrieved', { userId, found: !!result.data });
      } else {
        logger.error('Failed to get user', { error: result.error, userId });
      }

      return result;
    } catch (error) {
      logger.error('Error in user:get handler', {
        error: (error as Error).message,
        userId,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Update user information
   */
  ipcMain.handle(
    'user:update',
    async (event, userId: string, updates: Partial<UserOptions>) => {
      try {
        logger.debug('IPC user:update called', {
          userId,
          hasUpdates: Object.keys(updates).length > 0,
        });

        const result = await userService.updateUser(userId, updates);

        if (result.success) {
          logger.debug('User updated successfully', { userId });
        } else {
          logger.error('Failed to update user', {
            error: result.error,
            userId,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in user:update handler', {
          error: (error as Error).message,
          userId,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Authenticate user and create session
   */
  ipcMain.handle(
    'user:authenticate',
    async (event, username: string, passwordHash: string) => {
      try {
        logger.debug('IPC user:authenticate called', { username });

        const result = await userService.authenticate(username, passwordHash);

        if (result.success) {
          logger.debug('User authenticated successfully', {
            username,
            userId: result.data?.user.id,
            sessionId: result.data?.session.id,
          });
        } else {
          logger.error('Authentication failed', {
            error: result.error,
            username,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in user:authenticate handler', {
          error: (error as Error).message,
          username,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Validate session token
   */
  ipcMain.handle('user:validateSession', async (event, token: string) => {
    try {
      logger.debug('IPC user:validateSession called');

      const result = await userService.validateSession(token);

      if (result.success) {
        logger.debug('Session validated successfully', {
          userId: result.data?.user.id,
          sessionId: result.data?.session.id,
        });
      } else {
        logger.error('Session validation failed', { error: result.error });
      }

      return result;
    } catch (error) {
      logger.error('Error in user:validateSession handler', {
        error: (error as Error).message,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Create a new session
   */
  ipcMain.handle(
    'user:createSession',
    async (event, options: SessionOptions) => {
      try {
        logger.debug('IPC user:createSession called', {
          userId: options.user_id,
        });

        const result = await userService.createSession(options);

        if (result.success) {
          logger.debug('Session created successfully', {
            userId: options.user_id,
            sessionId: result.data?.id,
          });
        } else {
          logger.error('Failed to create session', {
            error: result.error,
            userId: options.user_id,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in user:createSession handler', {
          error: (error as Error).message,
          userId: options.user_id,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Delete session (logout)
   */
  ipcMain.handle('user:deleteSession', async (event, token: string) => {
    try {
      logger.debug('IPC user:deleteSession called');

      const result = await userService.deleteSession(token);

      if (result.success) {
        logger.debug('Session deleted successfully');
      } else {
        logger.error('Failed to delete session', { error: result.error });
      }

      return result;
    } catch (error) {
      logger.error('Error in user:deleteSession handler', {
        error: (error as Error).message,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Get all active sessions for a user
   */
  ipcMain.handle('user:getUserSessions', async (event, userId: string) => {
    try {
      logger.debug('IPC user:getUserSessions called', { userId });

      const result = await userService.getUserSessions(userId);

      if (result.success) {
        logger.debug('User sessions retrieved', {
          userId,
          sessionCount: result.data?.length || 0,
        });
      } else {
        logger.error('Failed to get user sessions', {
          error: result.error,
          userId,
        });
      }

      return result;
    } catch (error) {
      logger.error('Error in user:getUserSessions handler', {
        error: (error as Error).message,
        userId,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Revoke all sessions for a user
   */
  ipcMain.handle('user:revokeAllSessions', async (event, userId: string) => {
    try {
      logger.debug('IPC user:revokeAllSessions called', { userId });

      const result = await userService.revokeAllUserSessions(userId);

      if (result.success) {
        logger.debug('All user sessions revoked', { userId });
      } else {
        logger.error('Failed to revoke all user sessions', {
          error: result.error,
          userId,
        });
      }

      return result;
    } catch (error) {
      logger.error('Error in user:revokeAllSessions handler', {
        error: (error as Error).message,
        userId,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Get comprehensive user profile
   */
  ipcMain.handle('user:getProfile', async (event, userId: string) => {
    try {
      logger.debug('IPC user:getProfile called', { userId });

      const result = await userService.getUserProfile(userId);

      if (result.success) {
        logger.debug('User profile retrieved', {
          userId,
          preferencesCount: Object.keys(result.data?.preferences || {}).length,
          settingsCount: Object.keys(result.data?.settings || {}).length,
          consentsCount: result.data?.consents.length || 0,
        });
      } else {
        logger.error('Failed to get user profile', {
          error: result.error,
          userId,
        });
      }

      return result;
    } catch (error) {
      logger.error('Error in user:getProfile handler', {
        error: (error as Error).message,
        userId,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Get user statistics
   */
  ipcMain.handle('user:getStatistics', async (event, userId: string) => {
    try {
      logger.debug('IPC user:getStatistics called', { userId });

      const result = await userService.getUserStatistics(userId);

      if (result.success) {
        logger.debug('User statistics retrieved', {
          userId,
          totalContacts: result.data?.total_contacts || 0,
          totalCompanies: result.data?.total_companies || 0,
          totalMeetings: result.data?.total_meetings || 0,
        });
      } else {
        logger.error('Failed to get user statistics', {
          error: result.error,
          userId,
        });
      }

      return result;
    } catch (error) {
      logger.error('Error in user:getStatistics handler', {
        error: (error as Error).message,
        userId,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Delete user account and all associated data
   */
  ipcMain.handle('user:delete', async (event, userId: string) => {
    try {
      logger.debug('IPC user:delete called', { userId });

      const result = await userService.deleteUser(userId);

      if (result.success) {
        logger.debug('User account deleted', { userId });
      } else {
        logger.error('Failed to delete user account', {
          error: result.error,
          userId,
        });
      }

      return result;
    } catch (error) {
      logger.error('Error in user:delete handler', {
        error: (error as Error).message,
        userId,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Change user password
   */
  ipcMain.handle(
    'user:changePassword',
    async (
      event,
      userId: string,
      currentPasswordHash: string,
      newPasswordHash: string
    ) => {
      try {
        logger.debug('IPC user:changePassword called', { userId });

        // Get current user to verify password
        const userResult = await userService.getUser(userId);
        if (!userResult.success || !userResult.data) {
          return {
            success: false,
            error: 'User not found',
            data: null,
          };
        }

        // Verify current password
        if (userResult.data.properties.password_hash !== currentPasswordHash) {
          return {
            success: false,
            error: 'Current password is incorrect',
            data: null,
          };
        }

        // Update with new password
        const updateResult = await userService.updateUser(userId, {
          password_hash: newPasswordHash,
        });

        if (updateResult.success) {
          logger.debug('Password changed successfully', { userId });

          // Revoke all existing sessions for security
          await userService.revokeAllUserSessions(userId);
        }

        return updateResult;
      } catch (error) {
        logger.error('Error in user:changePassword handler', {
          error: (error as Error).message,
          userId,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Get current authenticated user from session
   */
  ipcMain.handle('user:getCurrentUser', async (event, token?: string) => {
    try {
      if (!token) {
        return {
          success: false,
          error: 'No session token provided',
          data: null,
        };
      }

      logger.debug('IPC user:getCurrentUser called');

      const sessionResult = await userService.validateSession(token);

      if (sessionResult.success && sessionResult.data) {
        logger.debug('Current user retrieved from session', {
          userId: sessionResult.data.user.id,
        });

        return {
          success: true,
          data: sessionResult.data.user,
          error: null,
        };
      }

      return {
        success: false,
        error: sessionResult.error || 'Invalid session',
        data: null,
      };
    } catch (error) {
      logger.error('Error in user:getCurrentUser handler', {
        error: (error as Error).message,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  logger.info('User IPC handlers registered successfully');
}
