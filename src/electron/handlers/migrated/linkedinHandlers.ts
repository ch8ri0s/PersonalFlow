// SPDX-License-Identifier: EUPL-1.2
/**
 * LinkedIn IPC Handlers using Factory Pattern
 * Migrated from linkedinHandlers.ts with Zod validation and rate limiting
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { getOAuthCallbackPort } from '../../oauthCallbackServer';
import { app, shell } from 'electron';
import path from 'path';

export function registerLinkedInHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  // LinkedIn: Get Status
  factory.register({
    channel: 'linkedin:getStatus',
    schema: schemas.linkedIn.getStatus,
    rateLimit: { maxRequests: 60, windowMs: 60000 }, // 60 per minute
    handler: async (): Promise<any> => {
      const linkedinService = services.linkedInService;

      if (!linkedinService) {
        return {
          success: true,
          data: {
            connected: false,
            authenticated: false,
            reason: 'Service not available',
          },
        };
      }

      // Check if LinkedIn integration entity exists in KG
      const integrationResult = await services.kgEntityService?.queryEntities({
        type: 'Integration',
        properties: { provider: 'linkedin' },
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

      // Check OAuth tokens validity
      const integration = integrationResult.data[0];
      const isAuthenticated = await checkTokenValidity(
        services,
        integration.id
      );

      return {
        success: true,
        data: {
          connected: hasIntegration,
          authenticated: isAuthenticated,
          integration_id: integration.id,
          configured_at: integration.created_at,
          email: integration.properties?.user_email,
        },
      };
    },
  });

  // LinkedIn: Start OAuth Flow
  factory.register({
    channel: 'linkedin:startOAuth',
    schema: schemas.linkedIn.startOAuth,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    handler: async () => {
      const linkedinService = services.linkedInService;

      if (!linkedinService || !linkedinService.startOAuthFlow) {
        return {
          success: false,
          error: 'LinkedIn service not available',
        };
      }

      // Start OAuth flow through LinkedIn service
      const oauthResult = await linkedinService.startOAuthFlow();

      if (oauthResult.success) {
        logger.info('LinkedIn OAuth flow started', {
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

      return {
        success: false,
        error: oauthResult.error || 'Failed to start OAuth flow',
      };
    },
  });

  // LinkedIn: Complete OAuth Flow
  factory.register({
    channel: 'linkedin:completeOAuth',
    schema: schemas.linkedIn.callback,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    handler: async (params) => {
      const linkedinService = services.linkedInService;

      if (!linkedinService || !linkedinService.handleCallback) {
        return {
          success: false,
          error: 'LinkedIn service not available',
        };
      }

      // Complete OAuth flow through LinkedIn service
      const result = await linkedinService.handleCallback(
        params.code,
        params.state
      );

      if (result.success) {
        logger.info('LinkedIn OAuth completed successfully', {
          integration_id: result.data.integration_id,
        });

        return {
          success: true,
          data: {
            integration_id: result.data.integration_id,
            authenticated: true,
            email: result.data.email,
          },
        };
      }

      return {
        success: false,
        error: result.error || 'Failed to complete OAuth flow',
      };
    },
  });

  // LinkedIn: Disconnect
  factory.register({
    channel: 'linkedin:disconnect',
    schema: schemas.linkedIn.disconnect,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    handler: async (): Promise<any> => {
      // Find LinkedIn integration entity
      const integrationResult = await services.kgEntityService?.queryEntities({
        type: 'Integration',
        properties: { provider: 'linkedin' },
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
          category: 'integration_tokens',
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

      logger.info('LinkedIn integration disconnected', {
        integration_id: integration.id,
      });

      return {
        success: true,
        data: { disconnected: true, integration_id: integration.id },
      };
    },
  });

  // LinkedIn: Get User Profile
  factory.register({
    channel: 'linkedin:getUserProfile',
    schema: schemas.linkedIn.getUserProfile,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute
    handler: async () => {
      const linkedinService = services.linkedInService;

      if (!linkedinService || !linkedinService.getProfile) {
        return {
          success: false,
          error: 'LinkedIn service not available',
        };
      }

      // Find active LinkedIn integration
      const integrationResult = await services.kgEntityService?.queryEntities({
        type: 'Integration',
        properties: {
          provider: 'linkedin',
          status: 'connected',
        },
      });

      if (!integrationResult?.success || !integrationResult.data?.length) {
        return {
          success: false,
          error: 'No connected LinkedIn integration found',
        };
      }

      const integration = integrationResult.data[0];

      // Get user profile through LinkedIn service
      const profileResult = await linkedinService.getProfile(integration.id);

      if (profileResult.success) {
        return {
          success: true,
          data: profileResult.data,
        };
      }

      return {
        success: false,
        error: profileResult.error || 'Failed to get user profile',
      };
    },
  });

  // LinkedIn: Get Connections
  factory.register({
    channel: 'linkedin:getConnections',
    schema: schemas.linkedIn.getConnections,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 per minute (API intensive)
    handler: async (params) => {
      const linkedinService = services.linkedInService;

      if (!linkedinService || !linkedinService.getConnections) {
        return {
          success: false,
          error: 'LinkedIn service not available',
        };
      }

      // Find active LinkedIn integration
      let integrationId = params.integration_id;

      if (!integrationId) {
        const integrationResult = await services.kgEntityService?.queryEntities(
          {
            type: 'Integration',
            properties: {
              provider: 'linkedin',
              status: 'connected',
            },
          }
        );

        if (!integrationResult?.success || !integrationResult.data?.length) {
          return {
            success: false,
            error: 'No connected LinkedIn integration found',
          };
        }

        integrationId = integrationResult.data[0].id;
      }

      // Get connections through LinkedIn service
      const connectionsResult =
        await linkedinService.getConnections(integrationId);

      if (connectionsResult.success) {
        return {
          success: true,
          data: connectionsResult.data,
        };
      }

      return {
        success: false,
        error: connectionsResult.error || 'Failed to get connections',
      };
    },
  });

  // LinkedIn: Refresh Connection
  factory.register({
    channel: 'linkedin:refreshConnection',
    schema: schemas.linkedIn.refreshConnection,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 per minute
    handler: async () => {
      const linkedinService = services.linkedInService;

      if (!linkedinService || !linkedinService.refreshTokens) {
        return {
          success: false,
          error: 'LinkedIn service not available',
        };
      }

      // Find active LinkedIn integration
      const integrationResult = await services.kgEntityService?.queryEntities({
        type: 'Integration',
        properties: {
          provider: 'linkedin',
          status: 'connected',
        },
      });

      if (!integrationResult?.success || !integrationResult.data?.length) {
        return {
          success: false,
          error: 'No connected LinkedIn integration found',
        };
      }

      const integration = integrationResult.data[0];

      // Attempt to refresh tokens (LinkedIn tokens don't refresh, but check validity)
      const refreshResult = await linkedinService.refreshTokens(integration.id);

      if (refreshResult.success) {
        logger.info('LinkedIn connection refreshed successfully');

        return {
          success: true,
          data: { refreshed: true, expires_at: refreshResult.data.expires_at },
        };
      }

      return {
        success: false,
        error: refreshResult.error || 'Failed to refresh connection',
      };
    },
  });

  // LinkedIn: Open search in default browser
  factory.register({
    channel: 'linkedin:searchWithManualSelection',
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    schema: schemas.linkedIn.searchWithManualSelection,
    handler: async (params) => {
      const { shell } = await import('electron');
      const searchUrl = `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(params.query)}`;
      await shell.openExternal(searchUrl);
      return { success: true, openedInBrowser: true };
    },
  });

  // LinkedIn: Get API Port (for Chrome extension health checks)
  factory.register({
    channel: 'linkedin:getApiPort',
    schema: schemas.linkedIn.getApiPort,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => ({
      success: true,
      data: { port: getOAuthCallbackPort() },
    }),
  });

  // LinkedIn: Health Check — pings the local HTTP server from main process
  // (renderer is sandboxed and cannot fetch http://127.0.0.1 directly)
  factory.register({
    channel: 'linkedin:healthCheck',
    schema: schemas.linkedIn.healthCheck,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      const serverPort = getOAuthCallbackPort();
      if (!serverPort) {
        return { success: false, error: 'API server not running' };
      }
      try {
        const response = await fetch(
          `http://127.0.0.1:${serverPort}/api/linkedin/health`,
          { signal: AbortSignal.timeout(1500) }
        );
        if (response.ok) {
          const data = await response.json();
          return { success: true, data };
        }
        return {
          success: false,
          error: `Health check returned ${response.status}`,
        };
      } catch {
        return { success: false, error: 'Health check failed' };
      }
    },
  });

  /** Resolve the bundled LinkedIn extension directory */
  const getLinkedInExtensionPath = () =>
    app.isPackaged
      ? path.join(process.resourcesPath, 'extensions', 'linkedin')
      : path.join(app.getAppPath(), 'extensions', 'linkedin');

  // LinkedIn: Get Extension Path (path to bundled extension for sideloading)
  factory.register({
    channel: 'linkedin:getExtensionPath',
    schema: schemas.linkedIn.getExtensionPath,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async () => {
      return {
        success: true,
        data: {
          path: getLinkedInExtensionPath(),
        },
      };
    },
  });

  // LinkedIn: Open Extension Folder in file manager
  factory.register({
    channel: 'linkedin:openExtensionFolder',
    schema: schemas.linkedIn.openExtensionFolder,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async () => {
      const extensionPath = getLinkedInExtensionPath();
      const error = await shell.openPath(extensionPath);
      if (error) {
        logger.error(
          `Failed to open extension folder: ${error} (path: ${extensionPath})`
        );
        return { success: false, error: `Could not open folder: ${error}` };
      }
      return { success: true, data: true };
    },
  });

  logger.info('LinkedIn handlers registered with factory');
}

/**
 * Check if OAuth tokens are valid
 */
async function checkTokenValidity(
  services: Services,
  integrationId: string
): Promise<boolean> {
  try {
    // Find OAuth token settings
    const tokenResult = await services.kgEntityService?.queryEntities({
      type: 'Setting',
      properties: {
        integration_id: integrationId,
        key: `oauth_tokens_${integrationId}`,
      },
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
      return expiresAt.getTime() > now.getTime() + 5 * 60 * 1000;
    }

    // If no expiration date, assume valid
    return true;
  } catch (error) {
    logger.error('Token validity check error:', error as Error);
    return false;
  }
}
