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

// Default scan status returned when service is unavailable
const DEFAULT_SCAN_STATUS = {
  status: 'idle' as const,
  total_emails: 0,
  scanned_emails: 0,
  discovered_contacts: 0,
};

export function registerGmailHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  // Gmail: Get Status
  factory.register({
    channel: 'gmail:getStatus',
    schema: schemas.gmail.getStatus,
    rateLimit: { maxRequests: 60, windowMs: 60000 }, // 60 per minute
    handler: async (): Promise<any> => {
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
        integrationResult?.success && integrationResult.data?.entities?.length > 0;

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
      const integration = integrationResult.data.entities[0];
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
          email: integration.properties?.user_email,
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
        logger.info('OAuth callback server started (dynamic port via OAuthRedirectHandler)');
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
    handler: async (): Promise<any> => {
      const gmailService = services.gmailService;
      const gmailScanService = services.gmailScanService;
      const suggestionRepo = services.suggestionRepository;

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
      let suggestionsCleared = 0;
      let scanCancelled = false;

      // 1. Cancel any active scan
      if (gmailScanService) {
        try {
          const progress = gmailScanService.getProgress();
          if (progress?.success && progress.data?.status === 'scanning') {
            await gmailScanService.cancelScan();
            scanCancelled = true;
            logger.info('Active Gmail scan cancelled during disconnect');
          }
        } catch (error) {
          logger.warn('Failed to cancel scan during disconnect, proceeding:', error as Error);
        }
      }

      // 2. Clear pending Gmail suggestions
      if (suggestionRepo) {
        try {
          suggestionsCleared = await suggestionRepo.clearBySource('gmail_scan');
          logger.info(`Cleared ${suggestionsCleared} pending Gmail suggestions`);
        } catch (error) {
          logger.warn('Failed to clear suggestions during disconnect:', error as Error);
        }
      }

      // 3. Delete OAuth tokens via GmailService (uses keychain) and revoke consent
      if (gmailService) {
        try {
          await gmailService.disconnect(integration.id);
          logger.info('Gmail OAuth tokens deleted and consent revoked');
        } catch (error) {
          logger.warn('GmailService disconnect failed, proceeding with manual cleanup:', error as Error);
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

        if (tokenSettings?.success && tokenSettings.data?.length) {
          for (const setting of tokenSettings.data) {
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
        suggestionsCleared,
        scanCancelled,
      });

      return {
        success: true,
        data: {
          disconnected: true,
          integration_id: integration.id,
          suggestions_cleared: suggestionsCleared,
          scan_cancelled: scanCancelled,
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

  // Gmail: Reject Suggestion
  factory.register({
    channel: 'gmail:rejectSuggestion',
    schema: schemas.gmail.rejectSuggestion,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Gmail suggestion rejected', {
        suggestionId: params.suggestionId,
        reason: params.reason,
      });

      if (!services.suggestionRepository) {
        return { success: false, error: 'Suggestion service not available' };
      }

      const result = await services.suggestionRepository.dismiss(
        params.suggestionId,
        'user'
      );

      return {
        success: true,
        data: { rejected: !!result },
      };
    },
  });

  // Gmail: Start Scan (Story 5.2)
  factory.register({
    channel: 'gmail:scan:start',
    schema: schemas.gmail.scanStart,
    rateLimit: { maxRequests: 2, windowMs: 60000 }, // 2 per minute
    handler: async (params) => {
      const gmailScanService = services.gmailScanService;

      if (!gmailScanService) {
        return {
          success: false,
          error: 'Gmail scan service not available',
        };
      }

      // Set up progress events to main window (replaces any previous callback)
      const mainWindow = getMainWindow();
      if (mainWindow && !mainWindow.isDestroyed()) {
        gmailScanService.onProgress((progress) => {
          if (!mainWindow.isDestroyed()) {
            mainWindow.webContents.send('gmail:scan:progress', progress);
          }
        });
      }

      return await gmailScanService.startScan({
        incremental: params.incremental,
        max_emails: params.max_emails,
      });
    },
  });

  // Gmail: Get Scan Progress (Story 5.2)
  factory.register({
    channel: 'gmail:scan:progress',
    schema: schemas.gmail.scanProgress,
    rateLimit: { maxRequests: 60, windowMs: 60000 }, // 60 per minute (polling)
    handler: async () => {
      const gmailScanService = services.gmailScanService;

      if (!gmailScanService) {
        return {
          success: false,
          error: 'Gmail scan service not available',
        };
      }

      return gmailScanService.getProgress();
    },
  });

  // Gmail: Cancel Scan (Story 5.2)
  factory.register({
    channel: 'gmail:scan:cancel',
    schema: schemas.gmail.scanCancel,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async () => {
      const gmailScanService = services.gmailScanService;

      if (!gmailScanService) {
        return {
          success: false,
          error: 'Gmail scan service not available',
        };
      }

      return gmailScanService.cancelScan();
    },
  });

  // Gmail: Get Scan Status (Story 5.2)
  factory.register({
    channel: 'gmail:scan:status',
    schema: schemas.gmail.scanStatus,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async () => {
      const gmailScanService = services.gmailScanService;

      if (!gmailScanService) {
        return {
          success: true,
          data: DEFAULT_SCAN_STATUS,
        };
      }

      return gmailScanService.getProgress();
    },
  });

  // Gmail: Create Suggestions from Scan (Story 5.2)
  factory.register({
    channel: 'gmail:scan:createSuggestions',
    schema: schemas.gmail.scanCreateSuggestions,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async () => {
      const gmailScanService = services.gmailScanService;
      const suggestionRepo = services.suggestionRepository;

      if (!gmailScanService || !suggestionRepo) {
        return {
          success: false,
          error: 'Required services not available',
        };
      }

      const contactsResult = gmailScanService.getDiscoveredContacts();
      if (!contactsResult.success || !contactsResult.data) {
        return { success: false, error: 'No discovered contacts available' };
      }

      const contacts = contactsResult.data;
      let created = 0;
      const BATCH_SIZE = 50;
      // Normalize occurrence count to 0-1 range (10+ occurrences = max confidence)
      const CONFIDENCE_NORMALIZATION_FACTOR = 10;

      for (let i = 0; i < contacts.length; i += BATCH_SIZE) {
        const batch = contacts.slice(i, i + BATCH_SIZE);
        const results = await Promise.allSettled(
          batch.map((contact) =>
            suggestionRepo.create({
              suggestionType: 'contact',
              payload: {
                email: contact.email,
                name: contact.name || null,
                first_seen_at: contact.first_seen_at,
                last_seen_at: contact.last_seen_at,
                occurrence_count: contact.occurrence_count,
              },
              confidence: Math.min(contact.occurrence_count / CONFIDENCE_NORMALIZATION_FACTOR, 1.0),
              sourceContext: 'gmail_scan',
            })
          )
        );

        for (let j = 0; j < results.length; j++) {
          if (results[j].status === 'fulfilled') {
            created++;
          } else {
            const rejected = results[j] as { status: 'rejected'; reason: unknown };
            const errorMessage = rejected.reason instanceof Error
              ? rejected.reason.message
              : String(rejected.reason);
            logger.debug('Failed to create suggestion for contact:', {
              email: batch[j].email,
              error: errorMessage,
            });
          }
        }
      }

      logger.info(`Created ${created} contact suggestions from Gmail scan`);

      return {
        success: true,
        data: {
          total_discovered: contacts.length,
          suggestions_created: created,
        },
      };
    },
  });

  logger.info('Gmail handlers registered with factory');
}
