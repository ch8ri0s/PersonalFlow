/**
 * LinkedIn Integration Handlers
 * Handles LinkedIn OAuth2 authentication and API interactions through KG architecture
 */

import { ipcMain } from 'electron';
import { logger } from '../../utils/logger';
import type { Services } from '../../types/serviceManager';

/**
 * Register LinkedIn integration IPC handlers
 */
export function registerLinkedInHandlers(services: Services): void {
  logger.info('Registering LinkedIn handlers...');

  // ===== LINKEDIN STATUS =====
  ipcMain.handle('linkedin:getStatus', async () => {
    try {
      const linkedinService = services.linkedInService;

      if (!linkedinService) {
        return {
          success: true,
          data: {
            connected: false,
            authenticated: false,
            reason: 'Service not available'
          }
        };
      }

      // Check if LinkedIn integration entity exists in KG
      const integrationResult = await services.kgEntityService?.searchByType('Integration', {
        provider: 'linkedin'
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
          configured_at: integration.created_at,
          user_email: integration.properties?.user_email
        }
      };
    } catch (error) {
      logger.error('LinkedIn status error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  });

  // ===== START OAUTH FLOW =====
  ipcMain.handle('linkedin:startOAuth', async () => {
    try {
      const linkedinService = services.linkedInService;

      if (!linkedinService || !linkedinService.startOAuthFlow) {
        return {
          success: false,
          error: 'LinkedIn service not available'
        };
      }

      // Start OAuth flow through LinkedIn service
      const oauthResult = await linkedinService.startOAuthFlow();

      if (oauthResult.success) {
        logger.info('LinkedIn OAuth flow started', {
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
      logger.error('LinkedIn OAuth start error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  });

  // ===== COMPLETE OAUTH FLOW =====
  ipcMain.handle('linkedin:completeOAuth', async (_, params: {
    code: string;
    state: string;
  }) => {
    try {
      const linkedinService = services.linkedInService;

      if (!linkedinService || !linkedinService.handleCallback) {
        return {
          success: false,
          error: 'LinkedIn service not available'
        };
      }

      // Complete OAuth flow through LinkedIn service
      const result = await linkedinService.handleCallback(params.code, params.state);

      if (result.success) {
        logger.info('LinkedIn OAuth completed successfully', {
          integration_id: result.data.integration_id
        });

        return {
          success: true,
          data: {
            integration_id: result.data.integration_id,
            authenticated: true,
            email: result.data.email
          }
        };
      }

      return {
        success: false,
        error: result.error || 'Failed to complete OAuth flow'
      };
    } catch (error) {
      logger.error('LinkedIn OAuth complete error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  });

  // ===== DISCONNECT LINKEDIN =====
  ipcMain.handle('linkedin:disconnect', async () => {
    try {
      // Find LinkedIn integration entity
      const integrationResult = await services.kgEntityService?.searchByType('Integration', {
        provider: 'linkedin'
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
        category: 'integration_tokens'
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

      logger.info('LinkedIn integration disconnected', {
        integration_id: integration.id
      });

      return {
        success: true,
        data: { disconnected: true, integration_id: integration.id }
      };
    } catch (error) {
      logger.error('LinkedIn disconnect error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  });

  // ===== GET USER PROFILE =====
  ipcMain.handle('linkedin:getUserProfile', async () => {
    try {
      const linkedinService = services.linkedInService;

      if (!linkedinService || !linkedinService.getProfile) {
        return {
          success: false,
          error: 'LinkedIn service not available'
        };
      }

      // Find active LinkedIn integration
      const integrationResult = await services.kgEntityService?.searchByType('Integration', {
        provider: 'linkedin',
        status: 'connected'
      });

      if (!integrationResult?.success || !integrationResult.data?.length) {
        return {
          success: false,
          error: 'No connected LinkedIn integration found'
        };
      }

      const integration = integrationResult.data[0];

      // Get user profile through LinkedIn service
      const profileResult = await linkedinService.getProfile(integration.id);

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
      logger.error('LinkedIn user profile error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  });

  // ===== GET CONNECTIONS =====
  ipcMain.handle('linkedin:getConnections', async () => {
    try {
      const linkedinService = services.linkedInService;

      if (!linkedinService || !linkedinService.getConnections) {
        return {
          success: false,
          error: 'LinkedIn service not available'
        };
      }

      // Find active LinkedIn integration
      const integrationResult = await services.kgEntityService?.searchByType('Integration', {
        provider: 'linkedin',
        status: 'connected'
      });

      if (!integrationResult?.success || !integrationResult.data?.length) {
        return {
          success: false,
          error: 'No connected LinkedIn integration found'
        };
      }

      const integration = integrationResult.data[0];

      // Get connections through LinkedIn service
      const connectionsResult = await linkedinService.getConnections(integration.id);

      if (connectionsResult.success) {
        return {
          success: true,
          data: connectionsResult.data
        };
      }

      return {
        success: false,
        error: connectionsResult.error || 'Failed to get connections'
      };
    } catch (error) {
      logger.error('LinkedIn connections error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  });

  // ===== REFRESH CONNECTION =====
  ipcMain.handle('linkedin:refreshConnection', async () => {
    try {
      const linkedinService = services.linkedInService;

      if (!linkedinService || !linkedinService.refreshTokens) {
        return {
          success: false,
          error: 'LinkedIn service not available'
        };
      }

      // Find active LinkedIn integration
      const integrationResult = await services.kgEntityService?.searchByType('Integration', {
        provider: 'linkedin',
        status: 'connected'
      });

      if (!integrationResult?.success || !integrationResult.data?.length) {
        return {
          success: false,
          error: 'No connected LinkedIn integration found'
        };
      }

      const integration = integrationResult.data[0];

      // Attempt to refresh tokens (LinkedIn tokens don't refresh, but check validity)
      const refreshResult = await linkedinService.refreshTokens(integration.id);

      if (refreshResult.success) {
        logger.info('LinkedIn connection refreshed successfully');

        return {
          success: true,
          data: { refreshed: true, expires_at: refreshResult.data.expires_at }
        };
      }

      return {
        success: false,
        error: refreshResult.error || 'Failed to refresh connection'
      };
    } catch (error) {
      logger.error('LinkedIn refresh error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  });

  logger.info('LinkedIn handlers registered');
}

/**
 * Check if OAuth tokens are valid
 */
async function checkTokenValidity(services: Services, integrationId: string): Promise<boolean> {
  try {
    // Find OAuth token settings
    const tokenResult = await services.kgEntityService?.searchByType('Setting', {
      integration_id: integrationId,
      key: `oauth_tokens_${integrationId}`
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
 * Cleanup LinkedIn handlers
 */
export function cleanupLinkedInHandlers(): void {
  const linkedinChannels = [
    'linkedin:getStatus',
    'linkedin:startOAuth',
    'linkedin:completeOAuth',
    'linkedin:disconnect',
    'linkedin:getUserProfile',
    'linkedin:getConnections',
    'linkedin:refreshConnection'
  ];

  linkedinChannels.forEach(channel => {
    ipcMain.removeHandler(channel);
  });

  logger.info('LinkedIn handlers cleaned up');
}