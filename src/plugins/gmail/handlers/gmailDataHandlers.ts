// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Gmail Data IPC Handlers - Suggestions, Emails, Events
 * Split from gmailHandlers.ts for max-lines compliance
 */
import { IPCHandlerFactory } from '../../../electron/handlers/ipcHandlerFactory';
import type { GmailHandlerServices } from './handler-services.types';
import { schemas } from '../../../electron/validation/schemas';
import { logger } from '../../../utils/logger';
import type { Entity } from '../../../services/kg/EntityService.types';
import {
  fetchRecentEmails,
  fetchUpcomingEvents,
} from '../services/gmailApiClient';
import { SuggestionApprovalService } from '../../../services/kg/workflows/SuggestionApprovalService';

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

export function registerGmailDataHandlers(
  factory: IPCHandlerFactory,
  services: GmailHandlerServices
): string[] {
  const channels: string[] = [];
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
        graphChangePort: services.graphChangePort ?? undefined,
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
      const integration = await getGmailIntegration(services.kgEntityService);

      if (!integration) {
        return { success: false, error: 'No Gmail integration found' };
      }

      const tokenResult = await gmailService.getValidAccessToken(
        integration.id
      );

      if (!tokenResult.success || !tokenResult.data) {
        return {
          success: false,
          error: tokenResult.error ?? 'Failed to get access token',
          ...(tokenResult.code ? { code: tokenResult.code } : {}),
        };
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
      const integration = await getGmailIntegration(services.kgEntityService);

      if (!integration) {
        return { success: false, error: 'No Gmail integration found' };
      }

      const tokenResult = await gmailService.getValidAccessToken(
        integration.id
      );

      if (!tokenResult.success || !tokenResult.data) {
        return {
          success: false,
          error: tokenResult.error ?? 'Failed to get access token',
          ...(tokenResult.code ? { code: tokenResult.code } : {}),
        };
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

  channels.push(
    'gmail:getContactSuggestions',
    'gmail:rejectSuggestion',
    'gmail:getRecentEmails',
    'gmail:getUpcomingEvents'
  );
  return channels;
}
