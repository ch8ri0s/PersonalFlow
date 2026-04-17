// SPDX-License-Identifier: EUPL-1.2
/**
 * Chat IPC Handlers using Factory Pattern
 * Handles AI chat extraction and suggestion confirmation (Story 38-1)
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { ChatExtractionService } from '../../../services/kg/chat/ChatExtractionService';
import { SuggestionApprovalService } from '../../../services/kg/workflows/SuggestionApprovalService';

export function registerChatHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  // Lazily construct service singletons
  let chatExtractionService: ChatExtractionService | null = null;
  let suggestionApprovalService: SuggestionApprovalService | null = null;

  const getExtractionService = (): ChatExtractionService | null => {
    if (chatExtractionService) return chatExtractionService;
    if (!services.kgIntelligenceService || !services.kgSearchService) {
      return null;
    }
    chatExtractionService = new ChatExtractionService({
      intelligenceService: services.kgIntelligenceService,
      searchService: services.kgSearchService,
    });
    return chatExtractionService;
  };

  const getSuggestionService = (): SuggestionApprovalService | null => {
    if (suggestionApprovalService) return suggestionApprovalService;
    if (!services.db || !services.kgEntityService) return null;
    suggestionApprovalService = new SuggestionApprovalService(services.db, {
      entityService: services.kgEntityService,
      relationshipService: services.kgRelationshipService ?? undefined,
    });
    return suggestionApprovalService;
  };

  // ===== EXTRACT FROM CHAT MESSAGE =====
  factory.register({
    channel: 'kg:chat:extract',
    schema: schemas.chat.extract,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Chat: Extracting from message', {
        messageLength: params.message.length,
      });

      const svc = getExtractionService();
      if (!svc) {
        return {
          success: false,
          error: 'Chat extraction service not available',
        };
      }

      return await svc.extractFromMessage(params.message);
    },
  });

  // ===== CONFIRM OR DISMISS SUGGESTION =====
  factory.register({
    channel: 'kg:chat:confirm-suggestion',
    schema: schemas.chat.confirmSuggestion,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: (async (params: any, _event: any, context: any) => {
      logger.debug('Chat: Confirm/dismiss suggestion', {
        suggestion_id: params.suggestion_id,
        action: params.action,
      });

      const svc = getSuggestionService();
      if (!svc) {
        return {
          success: false,
          error: 'Suggestion service not available',
        };
      }

      const userId = context.userId || 'local-user';

      if (params.action === 'confirm') {
        return await svc.approveSuggestion(params.suggestion_id, userId);
      } else {
        return await svc.dismissSuggestion(params.suggestion_id, userId);
      }
    }) as any,
  });

  logger.info('Chat handlers registered with factory pattern');
}
