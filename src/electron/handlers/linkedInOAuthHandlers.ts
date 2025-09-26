/**
 * LinkedIn OAuth Handlers
 *
 * IPC handlers for LinkedIn OAuth authentication and data fetching operations.
 * Handles communication between renderer and main process for LinkedIn integration.
 */

import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { LinkedInAuthenticationService } from '../../services/linkedin/LinkedInAuthenticationService';
import { LinkedInSessionService } from '../../services/linkedin/LinkedInSessionService';

export function registerLinkedInOAuthHandlers(
  ipcMain: IpcMain,
  services: {
    linkedInAuthService?: LinkedInAuthenticationService;
    linkedInSessionService?: LinkedInSessionService;
  }
): string[] {
  const registeredEvents: string[] = [];

  // Start OAuth flow
  ipcMain.handle('linkedin:oauth:start', async () => {
    try {
      if (!services.linkedInAuthService) {
        return {
          success: false,
          error: 'LinkedIn authentication service not available'
        };
      }

      const result = await services.linkedInAuthService.startOAuthFlow();
      return result;
    } catch (error) {
      logger.error('Failed to start LinkedIn OAuth flow', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to start OAuth flow'
      };
    }
  });
  registeredEvents.push('linkedin:oauth:start');

  // Handle OAuth callback
  ipcMain.handle('linkedin:oauth:callback', async (_, params: { code: string; state: string }) => {
    try {
      if (!services.linkedInAuthService) {
        return {
          success: false,
          error: 'LinkedIn authentication service not available'
        };
      }

      const result = await services.linkedInAuthService.handleCallback(params.code, params.state);
      return result;
    } catch (error) {
      logger.error('Failed to handle LinkedIn OAuth callback', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to handle OAuth callback'
      };
    }
  });
  registeredEvents.push('linkedin:oauth:callback');

  // Get OAuth status
  ipcMain.handle('linkedin:oauth:status', async () => {
    try {
      if (!services.linkedInAuthService) {
        return {
          success: false,
          error: 'LinkedIn authentication service not available'
        };
      }

      const result = await services.linkedInAuthService.getAuthStatus();
      return result;
    } catch (error) {
      logger.error('Failed to get LinkedIn OAuth status', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get OAuth status'
      };
    }
  });
  registeredEvents.push('linkedin:oauth:status');

  // Disconnect OAuth
  ipcMain.handle('linkedin:oauth:disconnect', async () => {
    try {
      if (!services.linkedInAuthService) {
        return {
          success: false,
          error: 'LinkedIn authentication service not available'
        };
      }

      const result = await services.linkedInAuthService.disconnect();
      return result;
    } catch (error) {
      logger.error('Failed to disconnect LinkedIn OAuth', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to disconnect OAuth'
      };
    }
  });
  registeredEvents.push('linkedin:oauth:disconnect');

  // Refresh OAuth token
  ipcMain.handle('linkedin:oauth:refreshToken', async () => {
    try {
      if (!services.linkedInAuthService) {
        return {
          success: false,
          error: 'LinkedIn authentication service not available'
        };
      }

      const result = await services.linkedInAuthService.refreshAccessToken();
      return result;
    } catch (error) {
      logger.error('Failed to refresh LinkedIn OAuth token', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to refresh OAuth token'
      };
    }
  });
  registeredEvents.push('linkedin:oauth:refreshToken');

  // Fetch LinkedIn profile
  ipcMain.handle('linkedin:profile:fetch', async (_, params: { profileUrl: string }) => {
    try {
      if (!services.linkedInSessionService) {
        return {
          success: false,
          error: 'LinkedIn session service not available'
        };
      }

      const result = await services.linkedInSessionService.fetchProfile(params.profileUrl);
      return result;
    } catch (error) {
      logger.error('Failed to fetch LinkedIn profile', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to fetch profile'
      };
    }
  });
  registeredEvents.push('linkedin:profile:fetch');

  // Search LinkedIn profiles
  ipcMain.handle('linkedin:profile:search', async (_, params: { query: string }) => {
    try {
      if (!services.linkedInSessionService) {
        return {
          success: false,
          error: 'LinkedIn session service not available'
        };
      }

      const result = await services.linkedInSessionService.searchProfiles(params.query);
      return result;
    } catch (error) {
      logger.error('Failed to search LinkedIn profiles', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to search profiles'
      };
    }
  });
  registeredEvents.push('linkedin:profile:search');

  // Check session status
  ipcMain.handle('linkedin:session:check', async () => {
    try {
      if (!services.linkedInSessionService) {
        return {
          success: false,
          error: 'LinkedIn session service not available'
        };
      }

      const result = await services.linkedInSessionService.checkSession();
      return result;
    } catch (error) {
      logger.error('Failed to check LinkedIn session', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to check session'
      };
    }
  });
  registeredEvents.push('linkedin:session:check');

  // Ensure authenticated session
  ipcMain.handle('linkedin:session:ensure', async () => {
    try {
      if (!services.linkedInSessionService) {
        return {
          success: false,
          error: 'LinkedIn session service not available'
        };
      }

      const result = await services.linkedInSessionService.ensureAuthenticated();
      return result;
    } catch (error) {
      logger.error('Failed to ensure LinkedIn session', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to ensure session'
      };
    }
  });
  registeredEvents.push('linkedin:session:ensure');

  logger.info(`Registered ${registeredEvents.length} LinkedIn OAuth handlers`);
  return registeredEvents;
}