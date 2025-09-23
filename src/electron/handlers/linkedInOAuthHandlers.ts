/**
 * LinkedIn OAuth Handlers
 *
 * IPC handlers for LinkedIn OAuth authentication and data fetching operations.
 * Handles communication between renderer and main process for LinkedIn integration.
 */

import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { UnifiedHandlerFactory } from './UnifiedHandlerFactory';
import { LinkedInAuthenticationService } from '../../services/linkedin/LinkedInAuthenticationService';
import { LinkedInSessionService } from '../../services/linkedin/LinkedInSessionService';
import { LinkedInCredentialManager } from '../../services/linkedin/credentials/LinkedInCredentialManager';
import { ServiceResult } from '../../types/services';

export function registerLinkedInOAuthHandlers(
  ipcMain: IpcMain,
  services: {
    linkedInAuthService?: LinkedInAuthenticationService;
    linkedInSessionService?: LinkedInSessionService;
  }
): string[] {
  const registeredEvents: string[] = [];

  // Start OAuth flow
  registeredEvents.push(
    UnifiedHandlerFactory.createCustomHandler(
      ipcMain,
      'linkedin:oauth:start',
      async () => {
        if (!services.linkedInAuthService) {
          return {
            success: false,
            error: 'LinkedIn authentication service not available'
          };
        }

        try {
          const result = await services.linkedInAuthService.startOAuthFlow();
          return result;
        } catch (error) {
          logger.error('Failed to start LinkedIn OAuth flow', { error });
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to start OAuth flow'
          };
        }
      },
      {
        context: 'LinkedIn OAuth',
        operation: 'Start OAuth Flow'
      }
    )
  );

  // Get connection status
  registeredEvents.push(
    UnifiedHandlerFactory.createCustomHandler(
      ipcMain,
      'linkedin:oauth:status',
      async () => {
        if (!services.linkedInAuthService) {
          return {
            success: false,
            error: 'LinkedIn authentication service not available'
          };
        }

        try {
          const result = await services.linkedInAuthService.getConnectionStatus();
          return result;
        } catch (error) {
          logger.error('Failed to get LinkedIn connection status', { error });
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to get connection status'
          };
        }
      },
      {
        context: 'LinkedIn OAuth',
        operation: 'Get Connection Status'
      }
    )
  );

  // Disconnect LinkedIn
  registeredEvents.push(
    UnifiedHandlerFactory.createCustomHandler(
      ipcMain,
      'linkedin:oauth:disconnect',
      async () => {
        if (!services.linkedInAuthService) {
          return {
            success: false,
            error: 'LinkedIn authentication service not available'
          };
        }

        try {
          const result = await services.linkedInAuthService.disconnect();
          return result;
        } catch (error) {
          logger.error('Failed to disconnect LinkedIn', { error });
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to disconnect'
          };
        }
      },
      {
        context: 'LinkedIn OAuth',
        operation: 'Disconnect'
      }
    )
  );

  // Fetch LinkedIn profile
  registeredEvents.push(
    UnifiedHandlerFactory.createCustomHandler(
      ipcMain,
      'linkedin:profile:fetch',
      async (profileIdentifier: string) => {
        if (!services.linkedInSessionService) {
          return {
            success: false,
            error: 'LinkedIn session service not available'
          };
        }

        try {
          logger.info('Fetching LinkedIn profile', { profileIdentifier });
          const result = await services.linkedInSessionService.fetchProfile(profileIdentifier);
          return result;
        } catch (error) {
          logger.error('Failed to fetch LinkedIn profile', { error, profileIdentifier });
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to fetch profile'
          };
        }
      },
      {
        context: 'LinkedIn',
        operation: 'Fetch Profile',
        requiredParams: ['profileIdentifier'],
        validateParams: (args) => {
          const [profileIdentifier] = args;
          return typeof profileIdentifier === 'string' && profileIdentifier.length > 0;
        }
      }
    )
  );

  // Fetch LinkedIn company
  registeredEvents.push(
    UnifiedHandlerFactory.createCustomHandler(
      ipcMain,
      'linkedin:company:fetch',
      async (companyIdentifier: string) => {
        if (!services.linkedInSessionService) {
          return {
            success: false,
            error: 'LinkedIn session service not available'
          };
        }

        try {
          logger.info('Fetching LinkedIn company', { companyIdentifier });
          const result = await services.linkedInSessionService.fetchCompany(companyIdentifier);
          return result;
        } catch (error) {
          logger.error('Failed to fetch LinkedIn company', { error, companyIdentifier });
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to fetch company'
          };
        }
      },
      {
        context: 'LinkedIn',
        operation: 'Fetch Company',
        requiredParams: ['companyIdentifier'],
        validateParams: (args) => {
          const [companyIdentifier] = args;
          return typeof companyIdentifier === 'string' && companyIdentifier.length > 0;
        }
      }
    )
  );

  // Get rate limit status
  registeredEvents.push(
    UnifiedHandlerFactory.createCustomHandler(
      ipcMain,
      'linkedin:ratelimit:status',
      async () => {
        if (!services.linkedInSessionService) {
          return {
            success: false,
            error: 'LinkedIn session service not available'
          };
        }

        try {
          // Access rate limiter through session service
          const rateLimiter = (services.linkedInSessionService as any).rateLimiter;
          if (!rateLimiter) {
            return {
              success: false,
              error: 'Rate limiter not available'
            };
          }

          const stats = rateLimiter.getUsageStats();
          return {
            success: true,
            data: stats
          };
        } catch (error) {
          logger.error('Failed to get rate limit status', { error });
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to get rate limit status'
          };
        }
      },
      {
        context: 'LinkedIn',
        operation: 'Get Rate Limit Status'
      }
    )
  );

  // Ensure authenticated session
  registeredEvents.push(
    UnifiedHandlerFactory.createCustomHandler(
      ipcMain,
      'linkedin:session:ensure',
      async () => {
        if (!services.linkedInSessionService) {
          return {
            success: false,
            error: 'LinkedIn session service not available'
          };
        }

        try {
          const result = await services.linkedInSessionService.ensureAuthenticated();
          return result;
        } catch (error) {
          logger.error('Failed to ensure LinkedIn session', { error });
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to ensure session'
          };
        }
      },
      {
        context: 'LinkedIn',
        operation: 'Ensure Authenticated Session'
      }
    )
  );

  logger.info(`Registered ${registeredEvents.length} LinkedIn OAuth handlers`);
  return registeredEvents;
}