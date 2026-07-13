// SPDX-License-Identifier: EUPL-1.2
/**
 * Relationship Intelligence IPC Handlers — Story 55.2 (Epic 55).
 *
 * Implements `relationship:getEngagementSuggestions`, the reconnect-suggestion
 * channel. This story is backend-only (no live renderer consumer yet — the
 * reconnect UI is a later Epic 55 story). The handler is thin: it validates the
 * request, constructs the EngagementSuggestionService from the shared db handle,
 * and returns the ranked suggestions. The payload is snake_case at the IPC
 * boundary; the renderer client applies the standard camelCase transform.
 */
import { z } from 'zod';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { RelationshipHandlerServices } from './relationship-services.types';
import { EngagementSuggestionService } from '../../../services/kg/relationship/EngagementSuggestionService';
import { logger } from '../../../utils/logger';

/**
 * Request schema for `relationship:getEngagementSuggestions`. Both fields are
 * optional; `urgency` (when present) filters to a single tier. Non-strict so an
 * extra key added on the renderer side never hard-fails validation.
 */
const GetEngagementSuggestionsRequestSchema = z.object({
  limit: z.number().int().positive().optional(),
  // `.catch(undefined)`: an unrecognized urgency value drops the filter rather
  // than rejecting the whole request (the tier is an optional narrowing, not a
  // required input).
  urgency: z.enum(['high', 'medium', 'low']).optional().catch(undefined),
});

type GetEngagementSuggestionsRequest = z.infer<
  typeof GetEngagementSuggestionsRequestSchema
>;

export function registerRelationshipHandlers(
  factory: IPCHandlerFactory,
  services: RelationshipHandlerServices
): void {
  factory.register({
    channel: 'relationship:getEngagementSuggestions',
    schema: GetEngagementSuggestionsRequestSchema,
    rateLimit: { maxRequests: 120, windowMs: 60000 },
    handler: async (params: GetEngagementSuggestionsRequest) => {
      if (!services.db) {
        logger.error(
          'Database not available for relationship:getEngagementSuggestions'
        );
        return {
          success: false,
          error: 'Relationship intelligence service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      try {
        const service = new EngagementSuggestionService(services.db);
        const data = await service.getReconnectSuggestions({
          limit: params.limit,
          urgency: params.urgency,
        });

        logger.debug('Reconnect suggestions computed', {
          count: data.length,
          urgency: params.urgency,
        });

        return { success: true, data };
      } catch (error) {
        logger.error('Error computing reconnect suggestions:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to compute reconnect suggestions',
        };
      }
    },
  });

  logger.info('Relationship handlers registered successfully');
}
