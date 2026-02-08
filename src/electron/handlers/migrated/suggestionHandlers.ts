/**
 * Suggestion IPC Handlers using Factory Pattern
 *
 * Handles all AI suggestion approval workflow operations.
 * Implements human-in-the-loop pattern for AI actions.
 */

import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { SuggestionApprovalService } from '../../../services/kg/workflows/SuggestionApprovalService';
import { type SuggestionQueryOptions } from '../../../repositories/AISuggestionRepository';

let suggestionService: SuggestionApprovalService | null = null;

/**
 * Initialize suggestion service lazily
 */
function getSuggestionService(services: Services): SuggestionApprovalService {
  if (!suggestionService && services.db && services.kgEntityService) {
    suggestionService = new SuggestionApprovalService(services.db, {
      entityService: services.kgEntityService,
    });
  }
  if (!suggestionService) {
    throw new Error('Suggestion service not available');
  }
  return suggestionService;
}

export function registerSuggestionHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  // Suggestion: List pending suggestions
  factory.register({
    channel: 'suggestion:list',
    schema: schemas.suggestion.list,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      const service = getSuggestionService(services);

      const options: SuggestionQueryOptions = {
        status: params.status || 'pending',
        suggestionType: params.type,
        minConfidence: params.minConfidence,
        maxConfidence: params.maxConfidence,
        limit: params.limit || 50,
        offset: params.offset || 0,
        orderBy: params.orderBy || 'confidence',
        orderDirection: params.orderDirection || 'DESC',
      };

      return await service.querySuggestions(options);
    },
  });

  // Suggestion: Get single suggestion
  factory.register({
    channel: 'suggestion:get',
    schema: schemas.suggestion.get,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      const service = getSuggestionService(services);
      return await service.getSuggestion(params.id);
    },
  });

  // Suggestion: Approve (creates entity)
  factory.register({
    channel: 'suggestion:approve',
    schema: schemas.suggestion.approve,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params, _event, context) => {
      const service = getSuggestionService(services);
      return await service.approveSuggestion(
        params.id,
        context.userId || 'system'
      );
    },
  });

  // Suggestion: Dismiss
  factory.register({
    channel: 'suggestion:dismiss',
    schema: schemas.suggestion.dismiss,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params, _event, context) => {
      const service = getSuggestionService(services);
      return await service.dismissSuggestion(
        params.id,
        context.userId || 'system'
      );
    },
  });

  // Suggestion: Defer
  factory.register({
    channel: 'suggestion:defer',
    schema: schemas.suggestion.defer,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params, _event, context) => {
      const service = getSuggestionService(services);
      return await service.deferSuggestion(
        params.id,
        context.userId || 'system'
      );
    },
  });

  // Suggestion: Bulk approve
  factory.register({
    channel: 'suggestion:bulkApprove',
    schema: schemas.suggestion.bulkApprove,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params, _event, context) => {
      const service = getSuggestionService(services);
      return await service.bulkApprove(params.ids, context.userId || 'system');
    },
  });

  // Suggestion: Bulk dismiss
  factory.register({
    channel: 'suggestion:bulkDismiss',
    schema: schemas.suggestion.bulkDismiss,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params, _event, context) => {
      const service = getSuggestionService(services);
      return await service.bulkDismiss(params.ids, context.userId || 'system');
    },
  });

  // Suggestion: Get counts by status
  factory.register({
    channel: 'suggestion:counts',
    schema: schemas.suggestion.counts,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async () => {
      const service = getSuggestionService(services);
      return await service.getSuggestionCounts();
    },
  });

  // Suggestion: Get audit history
  factory.register({
    channel: 'suggestion:auditHistory',
    schema: schemas.suggestion.auditHistory,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params) => {
      const service = getSuggestionService(services);
      return await service.getAuditHistory(params.id);
    },
  });

  logger.info('Suggestion handlers registered with factory');
}
