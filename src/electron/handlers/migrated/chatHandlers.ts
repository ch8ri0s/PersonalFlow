// SPDX-License-Identifier: EUPL-1.2
/**
 * Chat IPC Handlers using Factory Pattern
 * Handles AI chat extraction and suggestion confirmation (Story 38-1)
 * Handles batch confirmation with tags and event notes (Story 38-2)
 * Handles enrichment and session persistence (Story 38-3)
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { ChatExtractionService } from '../../../services/kg/chat/ChatExtractionService';
import { ChatNoteService } from '../../../services/kg/chat/ChatNoteService';
import {
  ChatEnrichmentService,
  getStagedEnrichment,
  clearStagedEnrichment,
} from '../../../services/kg/chat/ChatEnrichmentService';
import { ChatSessionService } from '../../../services/kg/chat/ChatSessionService';
import { classifyIntent } from '../../../services/kg/chat/ChatIntentClassifier';
import { ChatMessageRepository } from '../../../repositories/ChatMessageRepository';
import { ObservationRepository } from '../../../repositories/ObservationRepository';
import { SuggestionApprovalService } from '../../../services/kg/workflows/SuggestionApprovalService';
import { generateTagColor } from '../../../services/kg/utils/tagUtils';
import { randomUUID } from 'node:crypto';

/** Result of processing a single batch item */
interface BatchItemResult {
  suggestion_id: string;
  action: string;
  success: boolean;
  error?: string;
  entity_id?: string;
}

/** Process batch items (confirm/dismiss) via suggestion service */
async function processBatchItems(
  items: Array<{ suggestion_id: string; action: string }>,
  svc: SuggestionApprovalService,
  userId: string
): Promise<BatchItemResult[]> {
  const results: BatchItemResult[] = [];
  for (const item of items) {
    try {
      if (item.action === 'confirm') {
        const result = await svc.approveSuggestion(item.suggestion_id, userId);
        results.push({
          suggestion_id: item.suggestion_id,
          action: 'confirm',
          success: result?.success ?? true,
          entity_id: result?.data?.entity?.id,
        });
      } else {
        await svc.dismissSuggestion(item.suggestion_id, userId);
        results.push({
          suggestion_id: item.suggestion_id,
          action: 'dismiss',
          success: true,
        });
      }
    } catch (error) {
      results.push({
        suggestion_id: item.suggestion_id,
        action: item.action,
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return results;
}

/** Resolve tag entity IDs: apply existing or create new tags */
async function resolveTagEntityIds(
  tags: Array<{ name: string; action: string; existing_entity_id?: string }>,
  services: Services
): Promise<string[]> {
  const activeTagIds: string[] = [];
  if (!services.kgEntityService) return activeTagIds;

  for (const tag of tags) {
    if (tag.action === 'dismiss') continue;
    let tagEntityId: string | undefined;

    if (tag.action === 'apply-existing' && tag.existing_entity_id) {
      tagEntityId = tag.existing_entity_id;
    } else if (tag.action === 'create-new') {
      try {
        const createResult = await services.kgEntityService.createEntity(
          'Tag',
          { name: tag.name, color: generateTagColor(tag.name) }
        );
        if (createResult.success && createResult.data) {
          tagEntityId = createResult.data.id;
        }
      } catch (error) {
        logger.warn('Chat: Failed to create tag', {
          name: tag.name,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    if (tagEntityId) activeTagIds.push(tagEntityId);
  }
  return activeTagIds;
}

/** Create tagged_with relations between entities and tags */
async function createTagRelations(
  entityIds: string[],
  tagIds: string[],
  services: Services
): Promise<void> {
  if (!services.kgRelationshipService) return;
  for (const entityId of entityIds) {
    for (const tagId of tagIds) {
      try {
        await services.kgRelationshipService.createRelation({
          from: entityId,
          to: tagId,
          type: 'tagged_with',
        });
      } catch (error) {
        logger.warn('Chat: Failed to create tagged_with relation', {
          entityId,
          tagId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }
}

/** Create event note and attach a note_reference observation to each contact. */
async function createEventNoteWithRelations(options: {
  params: any;
  confirmedEntityIds: string[];
  services: Services;
}): Promise<string | undefined> {
  const { params, confirmedEntityIds, services } = options;
  if (!services.noteFileService) return undefined;

  const noteService = new ChatNoteService(
    services.noteFileService.getNotesDir()
  );
  const contacts = (params.contacts || []).filter((c: { entity_id: string }) =>
    confirmedEntityIds.includes(c.entity_id)
  );
  const tagNames = (params.tags || [])
    .filter((t: { action: string }) => t.action !== 'dismiss')
    .map((t: { name: string }) => t.name);

  const noteResult = await noteService.createEventNote({
    event_title: params.event_title,
    event_date: params.event_date || new Date().toISOString().slice(0, 10),
    contacts,
    tags: tagNames,
  });

  if (!noteResult.success || !noteResult.data) return undefined;

  // Link each confirmed contact to the event note via a note_reference
  // observation. Observations (not relations) are the correct surface for
  // attaching external references to an entity, because the note is a file
  // on disk rather than a KG entity. See Story 38-2 Dev Notes.
  if (services.db) {
    const observationRepo = new ObservationRepository(services.db);
    for (const entityId of confirmedEntityIds) {
      try {
        observationRepo.create({
          id: randomUUID(),
          entity_id: entityId,
          type: 'fact',
          category: 'note_reference',
          content: noteResult.data.relative_path,
          properties: {
            note_id: noteResult.data.note_id,
            note_title: params.event_title,
          },
          confidence: 1.0,
          source: 'chat',
        });
      } catch (error) {
        logger.warn('Chat: Failed to create note_reference observation', {
          entityId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  return noteResult.data.relative_path;
}

export function registerChatHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  // Lazily construct service singletons
  let chatExtractionService: ChatExtractionService | null = null;

  // NL Query (Story 38-4) — lazy construction, rebuilds when llmRegistry changes
  let nlQueryServiceInstance:
    | import('../../../services/kg/intelligence/NLQueryService').NLQueryService
    | null = null;
  let nlQueryRegistryRef: unknown = null;
  let suggestionApprovalService: SuggestionApprovalService | null = null;

  const getExtractionService = (): ChatExtractionService | null => {
    if (chatExtractionService) return chatExtractionService;
    if (!services.kgIntelligenceService || !services.kgSearchService) {
      return null;
    }
    chatExtractionService = new ChatExtractionService({
      intelligenceService: services.kgIntelligenceService,
      searchService: services.kgSearchService,
      entityService: services.kgEntityService ?? undefined,
      llmRegistry: services.llmRegistry ?? undefined, // Story 38-4: enhanced extraction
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

  /**
   * Shared guard for session-scoped handlers. Returns the resolved
   * ChatSessionService + userId when the caller is allowed to act on
   * the session, or a typed ServiceResult error otherwise. Collapses
   * three copies of the SERVICE_UNAVAILABLE + ownership check the
   * save/load/latest handlers would otherwise each duplicate.
   */
  const requireSessionAccess = async (
    channel: string,
    session_id: string,
    context: any
  ): Promise<
    | { ok: true; svc: ChatSessionService; userId: string }
    | { ok: false; response: { success: false; error: string } }
  > => {
    const svc = getSessionService();
    if (!svc) {
      return {
        ok: false,
        response: { success: false, error: 'Session service not available' },
      };
    }
    const userId = context?.userId || 'local-user';
    const ownership = await svc.sessionOwnership(session_id, userId);
    if (ownership === 'other') {
      logger.warn(`Chat: rejected cross-user ${channel}`, {
        session_id,
        user_id: userId,
      });
      return {
        ok: false,
        response: {
          success: false,
          error: 'Session does not belong to the current user',
        },
      };
    }
    return { ok: true, svc, userId };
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

      // IG-1 backend-authoritative classifier. The renderer classifier is
      // a UX hint only; we re-classify here and refuse to run extraction
      // on a message that reads like a query. Returning a redirect lets
      // the renderer re-route instead of showing a confused "no entity
      // extracted" state.
      if (classifyIntent(params.message) === 'query') {
        return {
          success: false,
          error: 'intent-mismatch',
          redirect_to: 'query',
        };
      }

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

  // ===== CONFIRM BATCH (Story 38-2) =====
  factory.register({
    channel: 'kg:chat:confirm-batch',
    schema: schemas.chat.confirmBatch,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: (async (params: any, _event: any, context: any) => {
      logger.debug('Chat: Confirm batch', {
        itemCount: params.items?.length,
        tagCount: params.tags?.length,
        createNote: params.create_event_note,
      });

      const svc = getSuggestionService();
      if (!svc) {
        return { success: false, error: 'Suggestion service not available' };
      }

      const userId = context.userId || 'local-user';

      // Step 1: Process batch items
      const itemResults = await processBatchItems(params.items, svc, userId);

      const confirmedEntityIds = itemResults
        .filter((r) => r.success && r.action === 'confirm' && r.entity_id)
        .map((r) => r.entity_id!);

      // Step 2: Resolve and apply tags
      const activeTagIds = params.tags
        ? await resolveTagEntityIds(params.tags, services)
        : [];

      if (activeTagIds.length > 0 && confirmedEntityIds.length > 0) {
        await createTagRelations(confirmedEntityIds, activeTagIds, services);
      }

      // Step 3: Create event note if requested
      let notePath: string | undefined;
      if (params.create_event_note && params.event_title) {
        notePath = await createEventNoteWithRelations({
          params,
          confirmedEntityIds,
          services,
        });
      }

      // P-5 FR-AC9: register the event note on the session so later
      // enrichment ("also met James at the dinner") can append to it
      // instead of creating a new note. Guarded on session_id because
      // the field is optional in the schema.
      if (notePath && params.session_id) {
        const sessionSvc = getSessionService();
        sessionSvc?.setEventNotePath(params.session_id, notePath);
      }

      // IG-2: record the batch cohort on the session so plural pronouns
      // ("add them to the YC dinner" / "ils travaillent chez Acme")
      // resolve to everyone the batch just confirmed, not just the last
      // single entity. Requires session_id; no-op otherwise.
      if (params.session_id && confirmedEntityIds.length > 0) {
        const sessionSvc = getSessionService();
        const nameMap = new Map<string, string>();
        for (const c of params.contacts || []) {
          nameMap.set(c.entity_id, c.name);
        }
        sessionSvc?.recordBatchConfirmation({
          session_id: params.session_id,
          entities: confirmedEntityIds.map((id) => ({
            entity_id: id,
            entity_type: 'Contact',
            entity_name: nameMap.get(id) ?? 'Contact',
          })),
        });
      }

      return {
        success: true,
        data: {
          items: itemResults,
          note_path: notePath,
          tags_applied: activeTagIds.length,
        },
      };
    }) as any,
  });

  // ===== ENRICHMENT (Story 38-3) =====

  let chatEnrichmentService: ChatEnrichmentService | null = null;
  let chatSessionService: ChatSessionService | null = null;
  let chatNoteServiceSingleton: ChatNoteService | null = null;

  const getSessionService = (): ChatSessionService | null => {
    if (chatSessionService) return chatSessionService;
    if (!services.db) return null;
    const repo = new ChatMessageRepository(services.db);
    chatSessionService = new ChatSessionService(repo);
    return chatSessionService;
  };

  const getNoteService = (): ChatNoteService | null => {
    if (chatNoteServiceSingleton) return chatNoteServiceSingleton;
    if (!services.noteFileService) return null;
    chatNoteServiceSingleton = new ChatNoteService(
      services.noteFileService.getNotesDir()
    );
    return chatNoteServiceSingleton;
  };

  const getEnrichmentService = (): ChatEnrichmentService | null => {
    if (chatEnrichmentService) return chatEnrichmentService;
    if (
      !services.kgEntityService ||
      !services.kgRelationshipService ||
      !services.kgSearchService
    ) {
      return null;
    }
    // P-5: wire note + session services so applyEnrichment can append
    // newly-created entities to an existing event note (FR-AC9).
    // Both are best-effort — when unavailable the hook is simply skipped.
    const sessionSvc = getSessionService();
    const noteSvc = getNoteService();
    chatEnrichmentService = new ChatEnrichmentService({
      entityService: services.kgEntityService,
      relationshipService: services.kgRelationshipService,
      searchService: services.kgSearchService,
      noteService: noteSvc ?? undefined,
      sessionService: sessionSvc ?? undefined,
    });
    return chatEnrichmentService;
  };

  factory.register({
    channel: 'kg:chat:enrich',
    schema: schemas.chat.enrich,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Chat: Enriching entity from follow-up', {
        targetEntityId: params.target_entity_id,
        messageLength: params.message.length,
      });

      const svc = getEnrichmentService();
      if (!svc) {
        return {
          success: false,
          error: 'Enrichment service not available',
        };
      }

      return await svc.extractEnrichment(
        params.message,
        params.target_entity_id
      );
    },
  });

  factory.register({
    channel: 'kg:chat:confirm-enrichment',
    schema: schemas.chat.confirmEnrichment,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Chat: Confirm/dismiss enrichment', {
        enrichment_id: params.enrichment_id,
        action: params.action,
      });

      if (params.action === 'dismiss') {
        // P-20: clearStagedEnrichment now requires the target entity id
        // the caller intends to dismiss. If it does not match the staged
        // enrichment's target, the call is rejected rather than silently
        // succeeding on an unknown id.
        const dismissed = clearStagedEnrichment(
          params.enrichment_id,
          params.target_entity_id
        );
        if (!dismissed) {
          return {
            success: false,
            error: 'Enrichment not found, expired, or target mismatch',
          };
        }
        return { success: true };
      }

      const svc = getEnrichmentService();
      if (!svc) {
        return {
          success: false,
          error: 'Enrichment service not available',
        };
      }

      const staged = getStagedEnrichment(params.enrichment_id);
      if (!staged) {
        return {
          success: false,
          error: 'Enrichment not found or expired',
        };
      }

      // P-3: pass the caller-supplied target, not the staged one. The
      // service verifies they match and rejects mismatches — without this,
      // a malformed/malicious renderer could apply staged updates to a
      // different contact entirely.
      // P-5: forward session_id so the FR-AC9 note-append hook can look up
      // the session's registered event_note_path when present.
      return await svc.applyEnrichment(
        params.enrichment_id,
        params.target_entity_id,
        params.session_id
      );
    },
  });

  // ===== SESSION PERSISTENCE (Story 38-3) =====

  factory.register({
    channel: 'kg:chat:session:save-message',
    schema: schemas.chat.sessionSaveMessage,
    rateLimit: { maxRequests: 120, windowMs: 60000 },
    // P-19: scope writes to the caller's user_id so a compromised or
    // buggy renderer cannot inject messages into another user's session.
    // P-21: persist confirmed_entity_ids so the renderer can rebuild
    // pronoun-resolution context on session restore.
    handler: (async (params: any, _event: any, context: any) => {
      const access = await requireSessionAccess(
        'session:save-message',
        params.session_id,
        context
      );
      if (!access.ok) return access.response;

      await access.svc.saveMessage(
        params.session_id,
        {
          id: params.message.id,
          type: params.message.type,
          content: params.message.content,
          created_at: params.message.created_at || new Date().toISOString(),
          confirmed_entity_ids: params.message.confirmed_entity_ids,
        },
        access.userId
      );
      return { success: true };
    }) as any,
  });

  factory.register({
    channel: 'kg:chat:session:load-history',
    schema: schemas.chat.sessionLoadHistory,
    rateLimit: { maxRequests: 120, windowMs: 60000 },
    // P-19: scope reads to the caller's user_id so knowing a session
    // UUID is not sufficient to read another user's history.
    handler: (async (params: any, _event: any, context: any) => {
      const access = await requireSessionAccess(
        'session:load-history',
        params.session_id,
        context
      );
      if (!access.ok) return access.response;

      const messages = await access.svc.loadSessionHistory(
        params.session_id,
        access.userId
      );
      return { success: true, data: messages };
    }) as any,
  });

  // P-35: resume the caller's most recent session on mount. Returns
  // `{ session_id: string | null }` — null means "no prior sessions,
  // the renderer should start a new one".
  factory.register({
    channel: 'kg:chat:session:latest',
    schema: schemas.chat.sessionLatest,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: (async (_params: any, _event: any, context: any) => {
      const svc = getSessionService();
      if (!svc) {
        return { success: false, error: 'Session service not available' };
      }
      const userId = context?.userId || 'local-user';
      const sessionId = await svc.getLatestSessionId(userId);
      return { success: true, data: { session_id: sessionId } };
    }) as any,
  });

  // ===== NATURAL LANGUAGE QUERY (Story 38-4) =====
  // Reuses NLQueryService via kgIntelligenceService.nlQuery() — no duplicate query logic (FR-AC16)

  factory.register({
    channel: 'kg:chat:query',
    schema: schemas.chat.query,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Chat: NL query', {
        messageLength: params.message.length,
      });

      // IG-1 backend-authoritative classifier. Mirror of the extract
      // guard: a write-intent message ("Met John at dinner") must not
      // be routed through the NLQuery path. Return a redirect so the
      // renderer can re-send through kg:chat:extract.
      if (classifyIntent(params.message) === 'write') {
        return {
          success: false,
          error: 'intent-mismatch',
          redirect_to: 'write',
        };
      }

      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
        };
      }

      // Delegate to the existing NLQueryService via the intelligence handler
      // This is the same nlQuery channel used by kg:intelligence:nlQuery
      if (!services.llmRegistry) {
        return {
          success: false,
          error: 'NL query requires a configured LLM provider',
          error_code: 'NL_QUERY_NO_PROVIDER',
        };
      }

      // Lazily construct NLQueryService — same pattern as intelligenceHandlers
      if (
        !nlQueryServiceInstance ||
        nlQueryRegistryRef !== services.llmRegistry
      ) {
        if (!services.kgSearchService || !services.kgRelationshipService) {
          return {
            success: false,
            error: 'Search or Relationship service not available',
          };
        }
        const { NLQueryExecutor } =
          await import('../../../services/kg/intelligence/NLQueryExecutor');
        const { NLQueryService } =
          await import('../../../services/kg/intelligence/NLQueryService');

        const executor = new NLQueryExecutor(
          services.kgSearchService,
          services.kgRelationshipService
        );
        nlQueryServiceInstance = new NLQueryService(
          services.llmRegistry,
          executor
        );
        nlQueryRegistryRef = services.llmRegistry;
      }

      return await nlQueryServiceInstance.query({ query: params.message });
    },
  });

  logger.info('Chat handlers registered with factory pattern');
}
