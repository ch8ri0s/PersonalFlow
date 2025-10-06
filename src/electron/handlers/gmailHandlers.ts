/**
 * Gmail Integration Handlers
 * Handles Gmail OAuth2 authentication and API interactions through KG architecture
 */

import { ipcMain } from 'electron';
import { logger } from '../../utils/logger';
import type { Services } from '../../types/serviceManager';
import { getServices } from '../serviceManager';
import {
  startOAuthCallbackServer,
  stopOAuthCallbackServer,
} from '../oauthCallbackServer';
import { getMainWindow } from '../windowManager';

/**
 * Register Gmail integration IPC handlers
 */
/* eslint-disable max-lines-per-function */
export function registerGmailHandlers(_services: Services): void {
  logger.info('Registering Gmail handlers...');

  // ===== GMAIL STATUS =====
  ipcMain.handle('gmail:getStatus', async () => {
    try {
      const services = getServices();
      if (!services) {
        return {
          success: true,
          data: {
            connected: false,
            authenticated: false,
            reason: 'Services not initialized',
          },
        };
      }

      const gmailService = services.gmailService;

      if (!gmailService) {
        return {
          success: true,
          data: {
            connected: false,
            authenticated: false,
            reason: 'Service not available',
          },
        };
      }

      // Check if Gmail integration entity exists in KG
      const integrationResult = await services.kgEntityService?.queryEntities({
        type: 'Integration',
        properties: { provider: 'gmail' },
      });

      const hasIntegration =
        integrationResult?.success && integrationResult.data?.length > 0;

      if (!hasIntegration) {
        return {
          success: true,
          data: {
            connected: false,
            authenticated: false,
            reason: 'No integration configured',
          },
        };
      }

      // Check OAuth tokens validity from keychain
      const integration = integrationResult.data[0];
      const isAuthenticated = await gmailService.isAuthenticated(
        integration.id
      );

      return {
        success: true,
        data: {
          connected: hasIntegration,
          authenticated: isAuthenticated,
          integration_id: integration.id,
          configured_at: integration.created_at,
        },
      };
    } catch (error) {
      logger.error('Gmail status error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  // ===== START OAUTH FLOW =====
  ipcMain.handle('gmail:startOAuth', async () => {
    try {
      const services = getServices();
      if (!services) {
        return {
          success: false,
          error: 'Services not initialized',
        };
      }

      const gmailService = services.gmailService;

      if (!gmailService || !gmailService.startOAuthFlow) {
        return {
          success: false,
          error: 'Gmail service not available',
        };
      }

      // Start OAuth callback server on port 8080
      const mainWindow = getMainWindow();
      if (mainWindow) {
        startOAuthCallbackServer(mainWindow);
        logger.info('OAuth callback server started on port 8080');
      } else {
        logger.warn(
          'Main window not available, OAuth callback server not started'
        );
      }

      // Start OAuth flow through Gmail service
      const oauthResult = await gmailService.startOAuthFlow();

      if (oauthResult.success) {
        logger.info('Gmail OAuth flow started', {
          integration_id: oauthResult.data.integration_id,
        });

        return {
          success: true,
          data: {
            auth_url: oauthResult.data.auth_url,
            state: oauthResult.data.state,
            integration_id: oauthResult.data.integration_id,
          },
        };
      }

      // If OAuth start failed, stop the callback server
      stopOAuthCallbackServer();

      return {
        success: false,
        error: oauthResult.error || 'Failed to start OAuth flow',
      };
    } catch (error) {
      logger.error('Gmail OAuth start error:', error as Error);
      // Stop callback server on error
      stopOAuthCallbackServer();
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  // ===== COMPLETE OAUTH FLOW =====
  ipcMain.handle(
    'gmail:completeOAuth',
    async (
      _,
      params: {
        code: string;
        state: string;
      }
    ) => {
      try {
        const services = getServices();
        if (!services) {
          // Stop OAuth callback server even on error
          stopOAuthCallbackServer();
          return {
            success: false,
            error: 'Services not initialized',
          };
        }

        const gmailService = services.gmailService;

        if (!gmailService || !gmailService.handleCallback) {
          // Stop OAuth callback server even on error
          stopOAuthCallbackServer();
          return {
            success: false,
            error: 'Gmail service not available',
          };
        }

        // Complete OAuth flow through Gmail service
        const result = await gmailService.handleCallback(
          params.code,
          params.state
        );

        // Stop OAuth callback server after completion (success or failure)
        stopOAuthCallbackServer();
        logger.info('OAuth callback server stopped');

        if (result.success) {
          logger.info('Gmail OAuth completed successfully', {
            integration_id: result.data.integration_id,
          });

          return {
            success: true,
            data: {
              integration_id: result.data.integration_id,
              authenticated: true,
              scopes: result.data.scopes,
            },
          };
        }

        return {
          success: false,
          error: result.error || 'Failed to complete OAuth flow',
        };
      } catch (error) {
        logger.error('Gmail OAuth complete error:', error as Error);
        // Stop OAuth callback server on error
        stopOAuthCallbackServer();
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }
  );

  // ===== DISCONNECT GMAIL =====
  // eslint-disable-next-line complexity
  ipcMain.handle('gmail:disconnect', async () => {
    try {
      const services = getServices();
      if (!services) {
        return {
          success: false,
          error: 'Services not initialized',
        };
      }

      // Find Gmail integration entity
      const integrationResult = await services.kgEntityService?.queryEntities({
        type: 'Integration',
        properties: { provider: 'gmail' },
      });

      if (!integrationResult?.success || !integrationResult.data?.length) {
        return {
          success: true,
          data: { disconnected: false, reason: 'No integration found' },
        };
      }

      const integration = integrationResult.data[0];

      // Remove OAuth tokens (Setting entities)
      const tokenSettings = await services.kgEntityService?.queryEntities({
        type: 'Setting',
        properties: {
          integration_id: integration.id,
          category: 'oauth',
        },
      });

      if (tokenSettings?.success && tokenSettings.data?.length) {
        for (const setting of tokenSettings.data) {
          await services.kgEntityService?.deleteEntity(setting.id);
        }
      }

      // Update integration status
      await services.kgEntityService?.updateEntity(integration.id, {
        status: 'disconnected',
        disconnected_at: new Date(),
      });

      logger.info('Gmail integration disconnected', {
        integration_id: integration.id,
      });

      return {
        success: true,
        data: { disconnected: true, integration_id: integration.id },
      };
    } catch (error) {
      logger.error('Gmail disconnect error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  // ===== GET USER PROFILE =====
  ipcMain.handle('gmail:getUserProfile', async () => {
    try {
      const services = getServices();
      if (!services) {
        return {
          success: false,
          error: 'Services not initialized',
        };
      }

      // Find Gmail integration entity which contains user info
      const integrationResult = await services.kgEntityService?.queryEntities({
        type: 'Integration',
        properties: { provider: 'gmail' },
      });

      if (!integrationResult?.success || !integrationResult.data?.length) {
        return {
          success: false,
          error: 'No Gmail integration found',
        };
      }

      const integration = integrationResult.data[0];

      return {
        success: true,
        data: {
          email: integration.properties.user_email,
          id: integration.properties.user_id,
          name: integration.properties.user_name,
          integration_id: integration.id,
        },
      };
    } catch (error) {
      logger.error('Gmail user profile error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  // ===== REFRESH TOKEN =====
  // eslint-disable-next-line complexity
  ipcMain.handle('gmail:refreshToken', async () => {
    try {
      const services = getServices();
      if (!services) {
        return {
          success: false,
          error: 'Services not initialized',
        };
      }

      const gmailService = services.gmailService;

      if (!gmailService || !gmailService.refreshTokens) {
        return {
          success: false,
          error: 'Gmail service not available',
        };
      }

      // Get integration ID from settings
      const integrationResult = await services.kgEntityService?.queryEntities({
        type: 'Integration',
        properties: { provider: 'gmail' },
      });

      if (!integrationResult?.success || !integrationResult.data?.length) {
        return {
          success: false,
          error: 'No Gmail integration found',
        };
      }

      // Refresh token through Gmail service
      const refreshResult = await gmailService.refreshTokens(
        integrationResult.data[0].id
      );

      if (refreshResult.success) {
        logger.info('Gmail token refreshed successfully');

        return {
          success: true,
          data: { refreshed: true, expires_at: refreshResult.data.expires_at },
        };
      }

      return {
        success: false,
        error: refreshResult.error || 'Failed to refresh token',
      };
    } catch (error) {
      logger.error('Gmail token refresh error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  // ===== FORCE RELOAD CREDENTIALS =====
  // eslint-disable-next-line complexity
  ipcMain.handle('gmail:forceReloadCredentials', async () => {
    try {
      const services = getServices();
      if (!services) {
        return {
          success: false,
          error: 'Services not initialized',
        };
      }

      const gmailService = services.gmailService;

      if (!gmailService) {
        return {
          success: false,
          error: 'Gmail service not available',
        };
      }

      // Get integration ID from settings
      const integrationResult = await services.kgEntityService?.queryEntities({
        type: 'Integration',
        properties: { provider: 'gmail' },
      });

      if (!integrationResult?.success || !integrationResult.data?.length) {
        return {
          success: false,
          error: 'No Gmail integration found',
        };
      }

      const integration = integrationResult.data[0];

      // Check if Gmail service has forceReloadCredentials method
      if (gmailService.forceReloadCredentials) {
        // Use dedicated method if available
        const result = await gmailService.forceReloadCredentials(
          integration.id
        );

        if (result.success) {
          logger.info('Gmail credentials force reloaded successfully');
          return {
            success: true,
            data: { reloaded: true },
          };
        }

        return {
          success: false,
          error: result.error || 'Failed to force reload credentials',
        };
      } else {
        // Fallback: Use refreshTokens if forceReloadCredentials doesn't exist
        logger.info('Using refreshTokens as fallback for force reload');
        const refreshResult = await gmailService.refreshTokens(integration.id);

        if (refreshResult.success) {
          logger.info('Gmail credentials reloaded successfully via refresh');
          return {
            success: true,
            data: { reloaded: true, expires_at: refreshResult.data.expires_at },
          };
        }

        return {
          success: false,
          error: refreshResult.error || 'Failed to reload credentials',
        };
      }
    } catch (error) {
      logger.error('Gmail force reload credentials error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  logger.info('Gmail handlers registered');
}

/**
 * Cleanup Gmail handlers
 */
export function cleanupGmailHandlers(): void {
  const gmailChannels = [
    'gmail:getStatus',
    'gmail:startOAuth',
    'gmail:completeOAuth',
    'gmail:disconnect',
    'gmail:getUserProfile',
    'gmail:refreshToken',
    'gmail:forceReloadCredentials',
  ];

  gmailChannels.forEach((channel) => {
    ipcMain.removeHandler(channel);
  });

  logger.info('Gmail handlers cleaned up');
}
