// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Gmail Data IPC Handlers - Suggestions, Emails, Events
 * Split from gmailHandlers.ts for max-lines compliance
 */
import { IPCHandlerFactory } from '../../../electron/handlers/ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../../electron/validation/schemas';
import { logger } from '../../../utils/logger';
import {
  fetchRecentEmails,
  fetchUpcomingEvents,
} from '../services/gmailApiClient';
import { SuggestionApprovalService } from '../../../services/kg/workflows/SuggestionApprovalService';

export function registerGmailDataHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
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
}
