/**
 * Gmail OAuth Handlers
 *
 * IPC handlers for Gmail OAuth authentication following Google best practices.
 * Implements OAuth 2.0 with PKCE as recommended by google-auth-library-nodejs.
 * Handles communication between renderer and main process for Gmail integration.
 */

import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { GmailAuthenticationService } from '../../services/gmail/GmailAuthenticationService';

export function registerGmailOAuthHandlers(
  ipcMain: IpcMain,
  services: {
    gmailAuthService?: GmailAuthenticationService;
  }
): string[] {
  const registeredEvents: string[] = [];

  // Start OAuth flow
  ipcMain.handle('gmail:oauth:start', async () => {
    try {
      if (!services.gmailAuthService) {
        return {
          success: false,
          error: 'Gmail authentication service not available'
        };
      }

      const result = await services.gmailAuthService.startOAuthFlow();
      return result;
    } catch (error) {
      logger.error('Failed to start Gmail OAuth flow', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to start OAuth flow'
      };
    }
  });
  registeredEvents.push('gmail:oauth:start');

  // Handle OAuth callback
  ipcMain.handle('gmail:oauth:callback', async (_, params: { code: string; state: string }) => {
    try {
      if (!services.gmailAuthService) {
        return {
          success: false,
          error: 'Gmail authentication service not available'
        };
      }

      const result = await services.gmailAuthService.handleCallback(params.code, params.state);
      return result;
    } catch (error) {
      logger.error('Failed to handle Gmail OAuth callback', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to handle OAuth callback'
      };
    }
  });
  registeredEvents.push('gmail:oauth:callback');

  // Get OAuth status
  ipcMain.handle('gmail:oauth:status', async () => {
    try {
      if (!services.gmailAuthService) {
        return {
          success: false,
          error: 'Gmail authentication service not available'
        };
      }

      const result = await services.gmailAuthService.getAuthStatus();
      return result;
    } catch (error) {
      logger.error('Failed to get Gmail OAuth status', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get OAuth status'
      };
    }
  });
  registeredEvents.push('gmail:oauth:status');

  // Disconnect OAuth
  ipcMain.handle('gmail:oauth:disconnect', async () => {
    try {
      if (!services.gmailAuthService) {
        return {
          success: false,
          error: 'Gmail authentication service not available'
        };
      }

      const result = await services.gmailAuthService.disconnect();
      return result;
    } catch (error) {
      logger.error('Failed to disconnect Gmail OAuth', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to disconnect OAuth'
      };
    }
  });
  registeredEvents.push('gmail:oauth:disconnect');

  // Refresh OAuth token
  ipcMain.handle('gmail:oauth:refreshToken', async () => {
    try {
      if (!services.gmailAuthService) {
        return {
          success: false,
          error: 'Gmail authentication service not available'
        };
      }

      const result = await services.gmailAuthService.refreshAccessToken();
      return result;
    } catch (error) {
      logger.error('Failed to refresh Gmail OAuth token', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to refresh OAuth token'
      };
    }
  });
  registeredEvents.push('gmail:oauth:refreshToken');

  // Get user profile
  ipcMain.handle('gmail:profile:get', async () => {
    try {
      if (!services.gmailAuthService) {
        return {
          success: false,
          error: 'Gmail authentication service not available'
        };
      }

      const result = await services.gmailAuthService.getUserProfile();
      return result;
    } catch (error) {
      logger.error('Failed to get Gmail user profile', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get user profile'
      };
    }
  });
  registeredEvents.push('gmail:profile:get');

  // Get Gmail messages
  ipcMain.handle('gmail:messages:list', async (_, params: { maxResults?: number; query?: string }) => {
    try {
      if (!services.gmailAuthService) {
        return {
          success: false,
          error: 'Gmail authentication service not available'
        };
      }

      const result = await services.gmailAuthService.listMessages(params.maxResults, params.query);
      return result;
    } catch (error) {
      logger.error('Failed to list Gmail messages', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to list messages'
      };
    }
  });
  registeredEvents.push('gmail:messages:list');

  // Get specific Gmail message
  ipcMain.handle('gmail:messages:get', async (_, params: { messageId: string }) => {
    try {
      if (!services.gmailAuthService) {
        return {
          success: false,
          error: 'Gmail authentication service not available'
        };
      }

      const result = await services.gmailAuthService.getMessage(params.messageId);
      return result;
    } catch (error) {
      logger.error('Failed to get Gmail message', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get message'
      };
    }
  });
  registeredEvents.push('gmail:messages:get');

  logger.info(`Registered ${registeredEvents.length} Gmail OAuth handlers`);
  return registeredEvents;
}