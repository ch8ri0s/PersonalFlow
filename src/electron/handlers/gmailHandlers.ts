/**
 * Gmail Integration Handlers
 * Handles Gmail OAuth2 authentication and API interactions through KG architecture
 */

import { ipcMain } from 'electron';
import { logger } from '../../utils/logger';
import type { Services } from '../../types/serviceManager';

/**
 * Register Gmail integration IPC handlers
 */
export function registerGmailHandlers(services: Services): void {
  logger.info('Registering Gmail handlers...');

  // ===== GMAIL STATUS =====
  ipcMain.handle('gmail:getStatus', async () => {
    try {
      const gmailService = services.gmailService;

      if (!gmailService) {
        return {
          success: true,
          data: {
            connected: false,
            authenticated: false,
            reason: 'Service not available'
          }
        };
      }

      // Check if Gmail integration entity exists in KG
      const integrationResult = await services.kgEntityService?.searchByType('Integration', {
        provider: 'gmail'
      });

      const hasIntegration = integrationResult?.success && integrationResult.data?.length > 0;

      if (!hasIntegration) {
        return {
          success: true,
          data: {
            connected: false,
            authenticated: false,
            reason: 'No integration configured'
          }
        };
      }

      // Check OAuth tokens validity
      const integration = integrationResult.data[0];
      const isAuthenticated = await checkTokenValidity(services, integration.id);

      return {
        success: true,
        data: {
          connected: hasIntegration,
          authenticated: isAuthenticated,
          integration_id: integration.id,
          configured_at: integration.created_at
        }
      };
    } catch (error) {
      logger.error('Gmail status error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  });

  // ===== START OAUTH FLOW =====
  ipcMain.handle('gmail:startOAuth', async () => {
    try {
      const gmailService = services.gmailService;

      if (!gmailService || !gmailService.startOAuthFlow) {
        return {
          success: false,
          error: 'Gmail service not available'
        };
      }

      // Start OAuth flow through Gmail service
      const oauthResult = await gmailService.startOAuthFlow();

      if (oauthResult.success) {
        logger.info('Gmail OAuth flow started', {
          integration_id: oauthResult.data.integration_id
        });

        return {
          success: true,
          data: {
            auth_url: oauthResult.data.auth_url,
            state: oauthResult.data.state,
            integration_id: oauthResult.data.integration_id
          }
        };
      }

      return {
        success: false,
        error: oauthResult.error || 'Failed to start OAuth flow'
      };
    } catch (error) {
      logger.error('Gmail OAuth start error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  });

  // ===== COMPLETE OAUTH FLOW =====
  ipcMain.handle('gmail:completeOAuth', async (_, params: {
    code: string;
    state: string;
  }) => {
    try {
      const gmailService = services.gmailService;

      if (!gmailService || !gmailService.completeOAuthFlow) {
        return {
          success: false,
          error: 'Gmail service not available'
        };
      }

      // Complete OAuth flow through Gmail service
      const result = await gmailService.completeOAuthFlow(params.code, params.state);

      if (result.success) {
        logger.info('Gmail OAuth completed successfully', {
          integration_id: result.data.integration_id
        });

        return {
          success: true,
          data: {
            integration_id: result.data.integration_id,
            authenticated: true,
            scopes: result.data.scopes
          }
        };
      }

      return {
        success: false,
        error: result.error || 'Failed to complete OAuth flow'
      };
    } catch (error) {
      logger.error('Gmail OAuth complete error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  });

  // ===== DISCONNECT GMAIL =====
  ipcMain.handle('gmail:disconnect', async () => {
    try {
      // Find Gmail integration entity
      const integrationResult = await services.kgEntityService?.searchByType('Integration', {
        provider: 'gmail'
      });

      if (!integrationResult?.success || !integrationResult.data?.length) {
        return {
          success: true,
          data: { disconnected: false, reason: 'No integration found' }
        };
      }

      const integration = integrationResult.data[0];

      // Remove OAuth tokens (Setting entities)
      const tokenSettings = await services.kgEntityService?.searchByType('Setting', {
        integration_id: integration.id,
        category: 'oauth'
      });

      if (tokenSettings?.success && tokenSettings.data?.length) {
        for (const setting of tokenSettings.data) {
          await services.kgEntityService?.deleteEntity(setting.id);
        }
      }

      // Update integration status
      await services.kgEntityService?.updateEntity(integration.id, {
        status: 'disconnected',
        disconnected_at: new Date()
      });

      logger.info('Gmail integration disconnected', {
        integration_id: integration.id
      });

      return {
        success: true,
        data: { disconnected: true, integration_id: integration.id }
      };
    } catch (error) {
      logger.error('Gmail disconnect error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  });

  // ===== GET USER PROFILE =====
  ipcMain.handle('gmail:getUserProfile', async () => {
    try {
      const gmailService = services.gmailService;

      if (!gmailService || !gmailService.getUserProfile) {
        return {
          success: false,
          error: 'Gmail service not available'
        };
      }

      // Get user profile through Gmail service
      const profileResult = await gmailService.getUserProfile();

      if (profileResult.success) {
        return {
          success: true,
          data: profileResult.data
        };
      }

      return {
        success: false,
        error: profileResult.error || 'Failed to get user profile'
      };
    } catch (error) {
      logger.error('Gmail user profile error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  });

  // ===== REFRESH TOKEN =====
  ipcMain.handle('gmail:refreshToken', async () => {
    try {
      const gmailService = services.gmailService;

      if (!gmailService || !gmailService.refreshAccessToken) {
        return {
          success: false,
          error: 'Gmail service not available'
        };
      }

      // Refresh token through Gmail service
      const refreshResult = await gmailService.refreshAccessToken();

      if (refreshResult.success) {
        logger.info('Gmail token refreshed successfully');

        return {
          success: true,
          data: { refreshed: true, expires_at: refreshResult.data.expires_at }
        };
      }

      return {
        success: false,
        error: refreshResult.error || 'Failed to refresh token'
      };
    } catch (error) {
      logger.error('Gmail token refresh error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  });

  logger.info('Gmail handlers registered');
}

/**
 * Check if OAuth tokens are valid
 */
async function checkTokenValidity(services: Services, integrationId: string): Promise<boolean> {
  try {
    // Find OAuth token settings
    const tokenResult = await services.kgEntityService?.searchByType('Setting', {
      integration_id: integrationId,
      key: 'oauth_tokens'
    });

    if (!tokenResult?.success || !tokenResult.data?.length) {
      return false;
    }

    const tokenSetting = tokenResult.data[0];
    const tokens = tokenSetting.properties.value;

    // Check if tokens exist and are not expired
    if (!tokens?.access_token) {
      return false;
    }

    if (tokens.expires_at) {
      const expiresAt = new Date(tokens.expires_at);
      const now = new Date();

      // Token is expired if it expires within the next 5 minutes
      return expiresAt.getTime() > (now.getTime() + 5 * 60 * 1000);
    }

    // If no expiration date, assume valid
    return true;
  } catch (error) {
    logger.error('Token validity check error:', error as Error);
    return false;
  }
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
    'gmail:refreshToken'
  ];

  gmailChannels.forEach(channel => {
    ipcMain.removeHandler(channel);
  });

  logger.info('Gmail handlers cleaned up');
}