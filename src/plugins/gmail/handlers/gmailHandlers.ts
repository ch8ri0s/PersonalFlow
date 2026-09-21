// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Gmail IPC Handlers using Factory Pattern
 * Migrated from gmailHandlers.ts with Zod validation and rate limiting
 */
import { IPCHandlerFactory } from '../../../electron/handlers/ipcHandlerFactory';
import type { GmailHandlerServices } from './handler-services.types';
import { schemas } from '../../../electron/validation/schemas';
import { logger } from '../../../utils/logger';
import { getMainWindow } from '../../../electron/windowManager';
import type { Entity } from '../../../services/kg/EntityService.types';
import {
  registerGmailScanHandlers,
  createSuggestionsFromScan,
} from './gmailScanSuggestions';
import { registerGmailDataHandlers } from './gmailDataHandlers';
import { GmailOAuthTokenStore } from '../services/oauth/GmailOAuthTokenStore';

/**
 * Return the first Gmail Integration entity, or null if none exists.
 * Centralises the repeated queryEntities + null-check pattern used by all Gmail handlers.
 */
async function getGmailIntegration(
  entityService: GmailHandlerServices['kgEntityService']
): Promise<Entity | null> {
  const result = await entityService?.queryEntities({
    type: 'Integration',
    properties: { provider: 'gmail' },
  });
  if (!result?.success || !result.data?.entities?.length) return null;
  return result.data.entities[0];
}

interface GmailStatusData {
  connected: boolean;
  authenticated: boolean;
  reason?: string;
  integration_id?: string;
  configured_at?: string;
  email?: string;
  lastSync?: string | null;
}

interface GmailDisconnectData {
  disconnected: boolean;
  reason?: string;
  integration_id?: string;
  suggestions_cleared?: number;
  scan_cancelled?: boolean;
}

export function registerGmailHandlers(
  factory: IPCHandlerFactory,
  services: GmailHandlerServices
): string[] {
  const channels: string[] = [];
  // Gmail: Get Status
  factory.register({
    channel: 'gmail:getStatus',
    schema: schemas.gmail.getStatus,
    rateLimit: { maxRequests: 60, windowMs: 60000 }, // 60 per minute
    handler: async (): Promise<{ success: boolean; data: GmailStatusData }> => {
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
      const integration = await getGmailIntegration(services.kgEntityService);

      if (!integration) {
        return {
          success: true,
          data: {
            connected: false,
            authenticated: false,
            reason: 'No integration configured',
          },
        };
      }

      // The Integration entity exists from the moment startOAuthFlow is called
      // (status: 'pending'). Only handleCallback flips it to 'connected' after
      // a successful token exchange. Treat anything other than 'connected' as
      // not connected so the renderer's status poll doesn't race the callback
      // and prematurely trigger downstream flows like gmailScan.start.
      const integrationStatus = integration.properties?.status;
      if (integrationStatus !== 'connected') {
        return {
          success: true,
          data: {
            connected: false,
            authenticated: false,
            reason: `OAuth ${integrationStatus ?? 'pending'}`,
            integration_id: integration.id,
          },
        };
      }

      // The entity flag says 'connected', but it can go stale if the keychain
      // token was cleared out-of-band. Verify a usable credential actually
      // exists before reporting connected — otherwise the renderer shows a
      // dead "Connected" integration with a Refresh button that can only fail.
      // Short-circuiting here also avoids a futile refresh (and its error
      // noise) on every status poll. getValidAccessToken/refreshTokens have
      // already reconciled the entity to 'disconnected' in this case.
      if (
        gmailService.hasStoredCredentials &&
        !(await gmailService.hasStoredCredentials(integration.id))
      ) {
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

      // Check OAuth tokens and last scan timestamp in parallel

      const [authResult, scanTimestampResult] = await Promise.all([
        (async () => {
          let isAuth = await gmailService.isAuthenticated(integration.id);
          if (!isAuth && gmailService.refreshTokens) {
            try {
              const refreshResult = await gmailService.refreshTokens(
                integration.id
              );
              if (refreshResult.success) {
                isAuth = true;
                logger.info('Gmail tokens auto-refreshed during status check');
              }
            } catch (error) {
              logger.warn('Gmail token auto-refresh failed:', error as Error);
            }
          }
          return isAuth;
        })(),
        (async () => {
          try {
            const result = await services.kgEntityService?.queryEntities({
              type: 'Setting',
              properties: { key: 'gmail_last_scan_at' },
            });
            if (result?.success && result.data?.entities?.length > 0) {
              return result.data.entities[0].properties?.value || null;
            }
          } catch (error) {
            logger.debug('Failed to get last scan timestamp:', error as Error);
          }
          return null;
        })(),
      ]);

      const isAuthenticated = authResult;
      const lastSync: string | null = scanTimestampResult;

      return {
        success: true,
        data: {
          connected: true,
          authenticated: isAuthenticated,
          integration_id: integration.id,
          configured_at: integration.created_at,
          email: integration.properties?.user_email,
          lastSync,
        },
      };
    },
  });

  // Gmail: Start OAuth Flow
  factory.register({
    channel: 'gmail:startOAuth',
    schema: schemas.gmail.startOAuth,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    handler: async () => {
      const gmailService = services.gmailService;

      if (!gmailService?.startOAuthFlow) {
        return {
          success: false,
          error: 'Gmail service not available',
        };
      }

      // Story 62.3 AC11 — third enforcement point. Gating the CHANNEL rather
      // than each renderer call site covers every `kg.invoke('gmail:startOAuth')`
      // in src/renderer and every future one. Without it, a connect through an
      // ungated path leaves the user connected-but-blocked: the token gate
      // refuses, and the backfill is already sealed so nothing can grandfather
      // them.
      const refusal = await services.consentGate();
      if (refusal) {
        logger.warn('Gmail OAuth start refused by the consent gate', {
          code: refusal.code,
        });
        return {
          success: false,
          code: refusal.code,
          error: refusal.error,
        };
      }

      // Start OAuth flow through Gmail service
      // OAuthRedirectHandler starts its own loopback server on a dynamic port.
      // The shared oauthCallbackServer (port 8080, for LinkedIn extension) is
      // started at boot in main/index.ts — do NOT start/stop it here.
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

      return {
        success: false,
        error: oauthResult.error || 'Failed to start OAuth flow',
        ...(oauthResult.code ? { code: oauthResult.code } : {}),
      };
    },
  });

  // Gmail: Complete OAuth Flow
  factory.register({
    channel: 'gmail:completeOAuth',
    schema: schemas.gmail.callback,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    handler: async (params) => {
      const gmailService = services.gmailService;

      if (!gmailService?.handleCallback) {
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

      if (result.success) {
        logger.info('Gmail OAuth completed successfully', {
          integration_id: result.data.integration_id,
        });

        // Auto-start Gmail scan after successful OAuth (fire-and-forget)
        if (services.gmailScanService) {
          if (services.gmailScanService.setDuplicateDetectionDeps) {
            services.gmailScanService.setDuplicateDetectionDeps({
              suggestionRepository: services.suggestionRepository ?? undefined,
              dbService: services.db ?? undefined,
            });
          }
          const mainWindow = getMainWindow();
          if (mainWindow && !mainWindow.isDestroyed()) {
            let suggestionsCreatedForScan = false;
            services.gmailScanService.onProgress((progress) => {
              if (!mainWindow.isDestroyed()) {
                mainWindow.webContents.send('gmail:scan:progress', progress);
              }
              // Auto-create suggestions when scan completes (with guard against duplicates)
              if (
                progress.status === 'completed' &&
                services.suggestionRepository &&
                !suggestionsCreatedForScan
              ) {
                suggestionsCreatedForScan = true;
                createSuggestionsFromScan(
                  services.gmailScanService!,
                  services.suggestionRepository
                )
                  .then((sugResult) => {
                    if (sugResult.success && !mainWindow.isDestroyed()) {
                      mainWindow.webContents.send(
                        'gmail:scan:suggestionsCreated',
                        sugResult.data
                      );
                    }
                  })
                  .catch((err) =>
                    logger.warn(
                      'Auto-create suggestions after OAuth scan failed:',
                      err
                    )
                  );
              }
            });
          }
          services.gmailScanService
            .startScan({ incremental: false })
            .catch((err) => {
              logger.warn('Auto-scan after OAuth failed:', err);
            });
        }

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

  // Gmail: Disconnect (Story 5.5: Revoke Gmail Access)
  factory.register({
    channel: 'gmail:disconnect',
    schema: schemas.gmail.disconnect,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    handler: async (): Promise<{
      success: boolean;
      data: GmailDisconnectData;
    }> => {
      const integration = await getGmailIntegration(services.kgEntityService);

      if (!integration) {
        return {
          success: true,
          data: { disconnected: false, reason: 'No integration found' },
        };
      }

      // Primary path: full cleanup orchestration lives on the service.
      const gmailService = services.gmailService;
      if (gmailService) {
        const cleanupResult = await gmailService.disconnectAndCleanup(
          integration.id,
          {
            scanService: services.gmailScanService,
            suggestionRepository: services.suggestionRepository,
          }
        );
        const stats = cleanupResult.data ?? {
          scan_cancelled: false,
          suggestions_cleared: 0,
        };

        logger.info('Gmail integration disconnected', {
          integration_id: integration.id,
          suggestions_cleared: stats.suggestions_cleared,
          scan_cancelled: stats.scan_cancelled,
        });

        return {
          success: true,
          data: {
            disconnected: true,
            integration_id: integration.id,
            suggestions_cleared: stats.suggestions_cleared,
            scan_cancelled: stats.scan_cancelled,
          },
        };
      }

      // Fallback: gmailService unavailable. After Story 34.2 onLoad always
      // constructs it, so this branch should be unreachable in practice —
      // kept as a safety net to ensure the integration entity is at least
      // marked disconnected if GmailService is somehow null.
      const tokenSettings = await services.kgEntityService?.queryEntities({
        type: 'Setting',
        properties: {
          integration_id: integration.id,
          category: 'oauth',
        },
      });

      if (tokenSettings?.success && tokenSettings.data?.entities?.length) {
        for (const setting of tokenSettings.data.entities) {
          await services.kgEntityService?.deleteEntity(setting.id);
        }
      }

      // Delete OAuth tokens from secure storage (best-effort, don't block disconnect)
      try {
        const tokenStore = new GmailOAuthTokenStore(services.secureStorage);
        await tokenStore.delete(integration.id);
      } catch (error) {
        logger.warn(
          'Failed to delete OAuth tokens during fallback disconnect:',
          {
            error: error instanceof Error ? error.message : String(error),
            integration_id: integration.id,
          }
        );
      }

      await services.kgEntityService?.updateEntity(integration.id, {
        status: 'disconnected',
        disconnected_at: new Date(),
      });

      logger.info('Gmail integration disconnected via fallback', {
        integration_id: integration.id,
      });

      return {
        success: true,
        data: {
          disconnected: true,
          integration_id: integration.id,
          suggestions_cleared: 0,
          scan_cancelled: false,
        },
      };
    },
  });

  // Gmail: Get User Profile
  factory.register({
    channel: 'gmail:getUserProfile',
    schema: schemas.gmail.getUserProfile,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute
    handler: async () => {
      // Find Gmail integration entity which contains user info
      const integration = await getGmailIntegration(services.kgEntityService);

      if (!integration) {
        return {
          success: false,
          error: 'No Gmail integration found',
        };
      }

      return {
        success: true,
        data: {
          email: integration.properties?.user_email,
          id: integration.properties?.user_id,
          name: integration.properties?.user_name,
          integration_id: integration.id,
        },
      };
    },
  });

  // Gmail: Refresh Token
  factory.register({
    channel: 'gmail:refreshToken',
    schema: schemas.gmail.refreshToken,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 per minute
    handler: async () => {
      const gmailService = services.gmailService;

      if (!gmailService?.refreshTokens) {
        return {
          success: false,
          error: 'Gmail service not available',
        };
      }

      // Get integration ID from settings
      const integration = await getGmailIntegration(services.kgEntityService);

      if (!integration) {
        return {
          success: false,
          error: 'No Gmail integration found',
        };
      }

      // Refresh token through Gmail service (gated — Story 62.5)
      const refreshResult = await gmailService.refreshTokens(integration.id);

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
        ...(refreshResult.code ? { code: refreshResult.code } : {}),
      };
    },
  });

  // Gmail: Force Reload Credentials
  factory.register({
    channel: 'gmail:forceReloadCredentials',
    schema: schemas.gmail.forceReloadCredentials,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    handler: async () => {
      const gmailService = services.gmailService;

      if (!gmailService) {
        return {
          success: false,
          error: 'Gmail service not available',
        };
      }

      // Get integration ID from settings
      const integration = await getGmailIntegration(services.kgEntityService);

      if (!integration) {
        return {
          success: false,
          error: 'No Gmail integration found',
        };
      }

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
          ...(refreshResult.code ? { code: refreshResult.code } : {}),
        };
      }
    },
  });

  channels.push(
    'gmail:getStatus',
    'gmail:startOAuth',
    'gmail:completeOAuth',
    'gmail:disconnect',
    'gmail:getUserProfile',
    'gmail:refreshToken',
    'gmail:forceReloadCredentials'
  );

  // Data handlers (suggestions, emails, events) are in gmailDataHandlers.ts
  channels.push(...registerGmailDataHandlers(factory, services));

  // Scan-related handlers are in gmailScanSuggestions.ts
  channels.push(...registerGmailScanHandlers(factory, services));

  // Bridge the main-process loopback OAuth completion to the renderer. The RFC
  // 8252 flow exchanges the code entirely in the main process, so the renderer
  // never learns authorization succeeded and its cached status stays "not
  // connected" until a manual refresh. Forward the service's completion signal
  // as a `gmail:oauth:completed` event so status hooks can refetch immediately.
  const gmailService = services.gmailService;
  if (gmailService && typeof gmailService.onOAuthCompleted === 'function') {
    gmailService.onOAuthCompleted(
      (data: {
        integration_id: string;
        email: string;
        oauth_state: string;
      }) => {
        const mainWindow = getMainWindow();
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('gmail:oauth:completed', data);
        }
      }
    );
  }

  logger.info('Gmail handlers registered with factory');
  return channels;
}
