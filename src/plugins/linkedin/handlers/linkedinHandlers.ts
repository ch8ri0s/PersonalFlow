// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn IPC Handlers using Factory Pattern
 */
import type {
  IPCHandlerFactory,
  IPCHandlerConfig,
} from '../../../electron/handlers/ipcHandlerFactory';
import { schemas } from '../../../electron/validation/schemas';
import { logger } from '../../../utils/logger';
import type { LinkedInService } from '../services/LinkedInService';
import type { PluginContext } from '../../core/types';
import { getTokensFromKeychain } from '../services/LinkedInApiHelpers';
import {
  getLastExtensionContactAt,
  isExtensionConnected,
} from '../server/linkedinApiServer';
import {
  LINKEDIN_CAPTURE_DIAGNOSTICS_SETTING_KEY,
  persistedDiagnosticsSnapshotSchema,
  toCaptureDiagnostics,
  type CaptureDiagnostics,
} from '../diagnostics/captureDiagnosticsContract';

export function registerLinkedInHandlers(
  factory: IPCHandlerFactory,
  linkedinService: LinkedInService,
  ctx: PluginContext
): string[] {
  const registeredChannels: string[] = [];
  // Wrapper that registers a handler and tracks the channel name for onUnload cleanup.
  const reg = <TParams, TResult>(
    config: IPCHandlerConfig<TParams, TResult>
  ) => {
    factory.register(config);
    registeredChannels.push(config.channel);
  };

  // LinkedIn: Get Status
  reg({
    channel: 'linkedin:getStatus',
    schema: schemas.linkedIn.getStatus,
    rateLimit: { maxRequests: 60, windowMs: 60000 }, // 60 per minute
    handler: async (): Promise<any> => {
      // An Integration row is created as `pending` when the browser opens and
      // remains after Disconnect (`disconnected`). Only `connected` plus a
      // live keychain grant is a connected account — otherwise Disconnect
      // appears to stick until the next status poll, then flips back on.
      const integrationResult = await ctx.entityService.queryEntities({
        type: 'Integration',
        properties: { provider: 'linkedin' },
      });

      const integrations =
        integrationResult?.success && integrationResult.data?.entities
          ? integrationResult.data.entities
          : [];

      if (integrations.length === 0) {
        return {
          success: true,
          data: {
            connected: false,
            authenticated: false,
            reason: 'No integration configured',
          },
        };
      }

      const integration = integrations.find(
        (entity) => entity.properties?.status === 'connected'
      );
      if (!integration) {
        const latest = integrations[0];
        return {
          success: true,
          data: {
            connected: false,
            authenticated: false,
            reason: `OAuth ${latest.properties?.status ?? 'pending'}`,
            integration_id: latest.id,
          },
        };
      }

      const isAuthenticated = await checkTokenValidity(ctx, integration.id);
      if (!isAuthenticated) {
        const tokens = await getTokensFromKeychain(
          integration.id,
          ctx.secureStorage
        );
        if (!tokens?.access_token) {
          return {
            success: true,
            data: {
              connected: false,
              authenticated: false,
              reason: 'Reconnect required',
              integration_id: integration.id,
              email: integration.properties?.user_email,
            },
          };
        }
      }

      return {
        success: true,
        data: {
          connected: true,
          authenticated: isAuthenticated,
          integration_id: integration.id,
          configured_at: integration.created_at,
          email: integration.properties?.user_email,
        },
      };
    },
  });

  // LinkedIn: Start OAuth Flow
  reg({
    channel: 'linkedin:startOAuth',
    schema: schemas.linkedIn.startOAuth,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    handler: async () => {
      const oauthResult = await linkedinService.startOAuthFlow();

      if (oauthResult.success && oauthResult.data) {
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
  reg({
    channel: 'linkedin:completeOAuth',
    schema: schemas.linkedIn.callback,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    handler: async (params) => {
      const result = await linkedinService.handleCallback(
        params.code,
        params.state
      );

      if (result.success && result.data) {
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
  reg({
    channel: 'linkedin:disconnect',
    schema: schemas.linkedIn.disconnect,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    handler: async (): Promise<any> => {
      // `startOAuthFlow` creates a fresh Integration on every Connect, so a
      // leftover connected/pending sibling can outlive Disconnect of
      // `entities[0]`. Drop every identity grant; the service owns keychain
      // delete + consent revoke + the disconnected flag the callback checks.
      const integrationResult = await ctx.entityService.queryEntities({
        type: 'Integration',
        properties: { provider: 'linkedin' },
      });

      if (
        !integrationResult?.success ||
        !integrationResult.data?.entities?.length
      ) {
        return {
          success: true,
          data: { disconnected: false, reason: 'No integration found' },
        };
      }

      const integrations = integrationResult.data.entities;
      // `disconnect` never rejects (it returns a ServiceResult), so one
      // failing account cannot short-circuit the others.
      const results = await Promise.all(
        integrations.map((integration) =>
          linkedinService.disconnect(integration.id)
        )
      );
      let lastError: string | undefined;
      for (const result of results) {
        if (!result.success) {
          lastError = result.error || 'Failed to disconnect LinkedIn';
        }
      }

      if (lastError) {
        return { success: false, error: lastError };
      }

      const integration = integrations[0];
      logger.info('LinkedIn integration disconnected', {
        integration_id: integration.id,
        count: integrations.length,
      });

      return {
        success: true,
        data: { disconnected: true, integration_id: integration.id },
      };
    },
  });

  // LinkedIn: Get User Profile
  reg({
    channel: 'linkedin:getUserProfile',
    schema: schemas.linkedIn.getUserProfile,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute
    handler: async () => {
      // Find active LinkedIn integration
      const integrationResult = await ctx.entityService.queryEntities({
        type: 'Integration',
        properties: {
          provider: 'linkedin',
          status: 'connected',
        },
      });

      if (
        !integrationResult?.success ||
        !integrationResult.data?.entities?.length
      ) {
        return {
          success: false,
          error: 'No connected LinkedIn integration found',
        };
      }

      const integration = integrationResult.data.entities[0];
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
  reg({
    channel: 'linkedin:getConnections',
    schema: schemas.linkedIn.getConnections,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 per minute (API intensive)
    handler: async (params) => {
      let integrationId = params.integration_id;

      if (!integrationId) {
        const integrationResult = await ctx.entityService.queryEntities({
          type: 'Integration',
          properties: {
            provider: 'linkedin',
            status: 'connected',
          },
        });

        if (
          !integrationResult?.success ||
          !integrationResult.data?.entities?.length
        ) {
          return {
            success: false,
            error: 'No connected LinkedIn integration found',
          };
        }

        integrationId = integrationResult.data.entities[0].id;
      }

      const connectionsResult = await linkedinService.getConnections(
        integrationId!
      );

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
  reg({
    channel: 'linkedin:refreshConnection',
    schema: schemas.linkedIn.refreshConnection,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 per minute
    handler: async () => {
      const integrationResult = await ctx.entityService.queryEntities({
        type: 'Integration',
        properties: {
          provider: 'linkedin',
          status: 'connected',
        },
      });

      if (
        !integrationResult?.success ||
        !integrationResult.data?.entities?.length
      ) {
        return {
          success: false,
          error: 'No connected LinkedIn integration found',
        };
      }

      const integration = integrationResult.data.entities[0];
      const refreshResult = await linkedinService.refreshTokens(integration.id);

      if (refreshResult.success && refreshResult.data) {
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
  reg({
    channel: 'linkedin:searchWithManualSelection',
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    schema: schemas.linkedIn.searchWithManualSelection,
    handler: async (params) => {
      const searchUrl = `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(params.query)}`;
      await ctx.electron.openExternalUrl(searchUrl);
      return { success: true, openedInBrowser: true };
    },
  });

  // LinkedIn: Get API Port (for Chrome extension health checks)
  reg({
    channel: 'linkedin:getApiPort',
    schema: schemas.linkedIn.getApiPort,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => ({
      success: true,
      data: { port: ctx.httpServer.getPort() },
    }),
  });

  // LinkedIn: Health Check — pings the local HTTP server from main process
  // (renderer is sandboxed and cannot fetch http://127.0.0.1 directly)
  reg({
    channel: 'linkedin:healthCheck',
    schema: schemas.linkedIn.healthCheck,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      const serverPort = ctx.httpServer.getPort();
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
          // Enrich the server's "am I up" answer with the real extension
          // liveness signal (tracked in the same process by routeLinkedinApi).
          // `status:'ok'` alone is always true while the app runs, so the badge
          // must key off `extensionConnected` to mean "extension installed &
          // actively talking to us".
          return {
            success: true,
            data: {
              ...data,
              extensionConnected: isExtensionConnected(),
              lastExtensionContactAt: getLastExtensionContactAt(),
            },
          };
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

  // LinkedIn: Get Extension Path (path to bundled extension for sideloading)
  reg({
    channel: 'linkedin:getExtensionPath',
    schema: schemas.linkedIn.getExtensionPath,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async () => {
      const extensionPath = await ctx.electron.getResourcePath(
        'extensions',
        'linkedin'
      );
      return {
        success: true,
        data: { path: extensionPath },
      };
    },
  });

  // LinkedIn: Open Extension Folder in file manager
  // Returns the resolved extension path on success AND on failure so the
  // renderer can copy it to the clipboard for manual paste into Chrome's
  // "Load unpacked" picker (Finder reveal doesn't pre-fill Chrome's picker).
  reg({
    channel: 'linkedin:openExtensionFolder',
    schema: schemas.linkedIn.openExtensionFolder,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async () => {
      const extensionPath = await ctx.electron.getResourcePath(
        'extensions',
        'linkedin'
      );
      const error = await ctx.electron.openPath(extensionPath);
      if (error) {
        logger.error(
          `Failed to open extension folder: ${error} (path: ${extensionPath})`
        );
        return {
          success: false,
          error: `Could not open folder: ${error}`,
          data: { path: extensionPath },
        };
      }
      return { success: true, data: { path: extensionPath } };
    },
  });

  // LinkedIn: Get Capture Diagnostics (Story 57.2) — reads the latest
  // snapshot the extension pushed to POST /api/linkedin/diagnostics.
  //
  // Returns camelCase directly: `linkedinClient` is created with transforms
  // DISABLED (see src/renderer/src/ipc/operations/linkedinOperations.ts), so
  // nothing would rename snake_case keys on the way out.
  //
  // `data: null` is the honest "never reported / unreadable" answer — an
  // absent row, a failed read, and a stored blob that no longer validates
  // all read as absent rather than crashing the panel.
  reg({
    channel: 'linkedin:getCaptureDiagnostics',
    schema: schemas.linkedIn.getCaptureDiagnostics,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async (): Promise<{
      success: boolean;
      data: CaptureDiagnostics | null;
    }> => {
      const result = await ctx.settingsService.getSetting(
        LINKEDIN_CAPTURE_DIAGNOSTICS_SETTING_KEY
      );
      if (
        !result.success ||
        result.data === null ||
        result.data === undefined
      ) {
        return { success: true, data: null };
      }

      const parsed = persistedDiagnosticsSnapshotSchema.safeParse(result.data);
      if (!parsed.success) {
        logger.warn(
          'Stored LinkedIn capture diagnostics failed validation — treating as absent'
        );
        return { success: true, data: null };
      }

      return { success: true, data: toCaptureDiagnostics(parsed.data) };
    },
  });

  logger.info('LinkedIn handlers registered with factory');
  return registeredChannels;
}

/**
 * Check if the production keychain grant is still usable.
 * Identity OAuth stores tokens under `personalflow-linkedin-oauth`, not
 * Setting entities — looking at Settings made every connected account
 * report `authenticated: false`.
 */
async function checkTokenValidity(
  ctx: PluginContext,
  integrationId: string
): Promise<boolean> {
  try {
    const tokens = await getTokensFromKeychain(
      integrationId,
      ctx.secureStorage
    );
    if (!tokens?.access_token) {
      return false;
    }

    if (tokens.expires_at) {
      const expiresAt = new Date(tokens.expires_at);
      // Token is expired if it expires within the next 5 minutes
      return expiresAt.getTime() > Date.now() + 5 * 60 * 1000;
    }

    return true;
  } catch (error) {
    logger.error('Token validity check error:', error as Error);
    return false;
  }
}
