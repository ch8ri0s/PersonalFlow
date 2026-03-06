// SPDX-License-Identifier: EUPL-1.2
/**
 * Gmail IPC Handlers using Factory Pattern
 * Migrated from gmailHandlers.ts with Zod validation and rate limiting
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import {
  startOAuthCallbackServer,
  stopOAuthCallbackServer,
} from '../../oauthCallbackServer';
import { getMainWindow } from '../../windowManager';
import {
  registerGmailScanHandlers,
  createSuggestionsFromScan,
} from './gmailScanSuggestions';
import {
  fetchRecentEmails,
  fetchUpcomingEvents,
} from '../../../services/kg/integrations/gmailApiClient';
import { SuggestionApprovalService } from '../../../services/kg/workflows/SuggestionApprovalService';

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
  services: Services
): void {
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
      const integrationResult = await services.kgEntityService?.queryEntities({
        type: 'Integration',
        properties: { provider: 'gmail' },
      });

      const hasIntegration =
        integrationResult?.success &&
        integrationResult.data?.entities?.length > 0;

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

      // Check OAuth tokens and last scan timestamp in parallel
      const integration = integrationResult.data.entities[0];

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
          connected: hasIntegration,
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

      if (!gmailService || !gmailService.startOAuthFlow) {
        return {
          success: false,
          error: 'Gmail service not available',
        };
      }

      // Start OAuth callback server (dynamic port assignment)
      const mainWindow = getMainWindow();
      if (mainWindow) {
        startOAuthCallbackServer(mainWindow);
        logger.info(
          'OAuth callback server started (dynamic port via OAuthRedirectHandler)'
        );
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
    },
  });

  // Gmail: Complete OAuth Flow
  factory.register({
    channel: 'gmail:completeOAuth',
    schema: schemas.gmail.callback,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    handler: async (params) => {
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
      const gmailService = services.gmailService;
      const gmailScanService = services.gmailScanService;
      const suggestionRepo = services.suggestionRepository;

      // Find Gmail integration entity
      const integrationResult = await services.kgEntityService?.queryEntities({
        type: 'Integration',
        properties: { provider: 'gmail' },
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

      const integration = integrationResult.data.entities[0];
      let suggestions_cleared = 0;
      let scan_cancelled = false;

      // 1. Cancel any active scan
      if (gmailScanService) {
        try {
          const progress = gmailScanService.getProgress();
          if (progress?.success && progress.data?.status === 'scanning') {
            await gmailScanService.cancelScan();
            scan_cancelled = true;
            logger.info('Active Gmail scan cancelled during disconnect');
          }
        } catch (error) {
          logger.warn(
            'Failed to cancel scan during disconnect, proceeding:',
            error as Error
          );
        }
      }

      // 2. Clear pending Gmail suggestions
      if (suggestionRepo) {
        try {
          suggestions_cleared =
            await suggestionRepo.clearBySource('gmail_scan');
          logger.info(
            `Cleared ${suggestions_cleared} pending Gmail suggestions`
          );
        } catch (error) {
          logger.warn(
            'Failed to clear suggestions during disconnect:',
            error as Error
          );
        }
      }

      // 3. Delete OAuth tokens via GmailService (uses keychain) and revoke consent
      if (gmailService) {
        try {
          await gmailService.disconnect(integration.id);
          logger.info('Gmail OAuth tokens deleted and consent revoked');
        } catch (error) {
          logger.warn(
            'GmailService disconnect failed, proceeding with manual cleanup:',
            error as Error
          );
          // Fallback: update integration status directly
          await services.kgEntityService?.updateEntity(integration.id, {
            status: 'disconnected',
            disconnected_at: new Date(),
          });
        }
      } else {
        // Fallback if gmailService not available
        // Clean up OAuth state Setting entities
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

        await services.kgEntityService?.updateEntity(integration.id, {
          status: 'disconnected',
          disconnected_at: new Date(),
        });
      }

      logger.info('Gmail integration disconnected', {
        integration_id: integration.id,
        suggestions_cleared,
        scan_cancelled,
      });

      return {
        success: true,
        data: {
          disconnected: true,
          integration_id: integration.id,
          suggestions_cleared: suggestions_cleared,
          scan_cancelled: scan_cancelled,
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
      const integrationResult = await services.kgEntityService?.queryEntities({
        type: 'Integration',
        properties: { provider: 'gmail' },
      });

      if (
        !integrationResult?.success ||
        !integrationResult.data?.entities?.length
      ) {
        return {
          success: false,
          error: 'No Gmail integration found',
        };
      }

      const integration = integrationResult.data.entities[0];

      return {
        success: true,
        data: {
          email: integration.properties.user_email,
          id: integration.properties.user_id,
          name: integration.properties.user_name,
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

      if (
        !integrationResult?.success ||
        !integrationResult.data?.entities?.length
      ) {
        return {
          success: false,
          error: 'No Gmail integration found',
        };
      }

      // Refresh token through Gmail service
      const refreshResult = await gmailService.refreshTokens(
        integrationResult.data.entities[0].id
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
      const integrationResult = await services.kgEntityService?.queryEntities({
        type: 'Integration',
        properties: { provider: 'gmail' },
      });

      if (
        !integrationResult?.success ||
        !integrationResult.data?.entities?.length
      ) {
        return {
          success: false,
          error: 'No Gmail integration found',
        };
      }

      const integration = integrationResult.data.entities[0];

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
    },
  });

  // Gmail: Get Contact Suggestions
  factory.register({
    channel: 'gmail:getContactSuggestions',
    schema: schemas.gmail.getContactSuggestions,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Gmail contact suggestions requested', {
        limit: params.limit,
        offset: params.offset,
      });

      if (!services.suggestionRepository) {
        return { success: true, data: [] };
      }

      const suggestions = await services.suggestionRepository.findWithOptions({
        status: 'pending',
        suggestionType: 'contact',
        sourceContext: 'gmail_scan',
        limit: params.limit,
        offset: params.offset,
        orderBy: 'confidence',
        orderDirection: 'DESC',
      });

      return {
        success: true,
        data: suggestions,
      };
    },
  });

  // Gmail: Reject Suggestion (routes through SuggestionApprovalService for blocklist)
  factory.register({
    channel: 'gmail:rejectSuggestion',
    schema: schemas.gmail.rejectSuggestion,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params, _event, context) => {
      logger.debug('Gmail suggestion rejected', {
        suggestionId: params.suggestionId,
        reason: params.reason,
      });

      if (!services.db || !services.kgEntityService) {
        return { success: false, error: 'Suggestion service not available' };
      }

      const approvalService = new SuggestionApprovalService(services.db, {
        entityService: services.kgEntityService,
        relationshipService: services.kgRelationshipService ?? undefined,
      });

      return await approvalService.dismissSuggestion(
        params.suggestionId,
        context?.userId || 'system'
      );
    },
  });

  // Gmail: Get Recent Emails (Story 5.8 - Connection preview)
  factory.register({
    channel: 'gmail:getRecentEmails',
    schema: schemas.gmail.getRecentEmails,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params) => {
      const gmailService = services.gmailService;

      if (!gmailService) {
        return { success: false, error: 'Gmail service not available' };
      }

      // Get integration
      const integrationResult = await services.kgEntityService?.queryEntities({
        type: 'Integration',
        properties: { provider: 'gmail' },
      });

      if (
        !integrationResult?.success ||
        !integrationResult.data?.entities?.length
      ) {
        return { success: false, error: 'No Gmail integration found' };
      }

      const integration = integrationResult.data.entities[0];
      const tokenResult = await gmailService.getValidAccessToken(
        integration.id
      );

      if (!tokenResult.success || !tokenResult.data) {
        return { success: false, error: 'Failed to get access token' };
      }

      try {
        const emails = await fetchRecentEmails(tokenResult.data, params.limit);
        return { success: true, data: emails };
      } catch (error) {
        logger.error('Failed to fetch recent emails:', {
          error: String(error),
        });
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to fetch recent emails',
        };
      }
    },
  });

  // Gmail: Get Upcoming Calendar Events (Story 5.8 - Connection preview)
  factory.register({
    channel: 'gmail:getUpcomingEvents',
    schema: schemas.gmail.getUpcomingEvents,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params) => {
      const gmailService = services.gmailService;

      if (!gmailService) {
        return { success: false, error: 'Gmail service not available' };
      }

      // Get integration
      const integrationResult = await services.kgEntityService?.queryEntities({
        type: 'Integration',
        properties: { provider: 'gmail' },
      });

      if (
        !integrationResult?.success ||
        !integrationResult.data?.entities?.length
      ) {
        return { success: false, error: 'No Gmail integration found' };
      }

      const integration = integrationResult.data.entities[0];
      const tokenResult = await gmailService.getValidAccessToken(
        integration.id
      );

      if (!tokenResult.success || !tokenResult.data) {
        return { success: false, error: 'Failed to get access token' };
      }

      try {
        const events = await fetchUpcomingEvents(
          tokenResult.data,
          params.limit
        );
        return { success: true, data: events };
      } catch (error) {
        logger.error('Failed to fetch upcoming events:', {
          error: String(error),
        });
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to fetch calendar events',
        };
      }
    },
  });

  // Scan-related handlers are in gmailScanSuggestions.ts
  registerGmailScanHandlers(factory, services);

  logger.info('Gmail handlers registered with factory');
}
