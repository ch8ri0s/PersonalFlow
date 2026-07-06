// SPDX-License-Identifier: EUPL-1.2
/**
 * Chat IPC Handlers using Factory Pattern
 * Handles AI chat extraction and suggestion confirmation (Story 38-1)
 * Handles batch confirmation with tags and event notes (Story 38-2)
 * Handles enrichment and session persistence (Story 38-3)
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { RequestContext } from '../../../types/RequestContext';

/** Narrow dependency interface for chat handlers (replaces deprecated Services aggregate). */
interface ChatHandlerDeps {
  kgIntelligenceService: any | null;
  kgSearchService: any | null;
  kgEntityService: any | null;
  kgRelationshipService: any | null;
  llmRegistry: any | null;
  db: IDatabaseAccess | null;
  noteFileService: { getNotesDir(): string } | null;
}
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { ChatExtractionService } from '../../../services/kg/chat/ChatExtractionService';
import { ChatNoteService } from '../../../services/kg/chat/ChatNoteService';
import {
  ChatEnrichmentService,
  clearStagedEnrichment,
} from '../../../services/kg/chat/ChatEnrichmentService';
import { ChatSessionService } from '../../../services/kg/chat/ChatSessionService';
import { classifyIntent } from '../../../services/kg/chat/ChatIntentClassifier';
import { ChatMessageRepository } from '../../../repositories/ChatMessageRepository';
import { SuggestionApprovalService } from '../../../services/kg/workflows/SuggestionApprovalService';
import {
  processBatchItems,
  resolveTagEntityIds,
  createTagRelations,
  createEventNoteWithRelations,
  stageExtractionContacts,
  resolveStagedLinkItem,
} from './chatHandlerHelpers';
import { broadcastKgChange } from '../utils/kgChangeBroadcast';

// Several handlers below access a 3rd `context` argument that the factory
// passes as `requestContext` at runtime (ipcHandlerFactory.ts: handler(params, event, requestContext)).
// `HandlerConfig.handler` is typed as `(params) => Promise<...>` and does not
// expose the 3rd arg, so we cast with `as ContextualHandler`. This is safe —
// the factory always provides the context — but the cast should be replaced
// once HandlerConfig gains an optional ctx overload (tracked separately).
type ContextualHandler = (
  params: any,
  event: any,
  context: RequestContext
) => Promise<any>;

export function registerChatHandlers(
  factory: IPCHandlerFactory,
  services: ChatHandlerDeps
): void {
  // Lazily construct service singletons
  let chatExtractionService: ChatExtractionService | null = null;
  // P-32: track the llmRegistry reference the extraction service was
  // built with so we rebuild when the user reconfigures the provider.
  // Otherwise the old cached service keeps pointing at the previous
  // registry even after /settings updates.
  let chatExtractionRegistryRef: unknown = null;

  // NL Query (Story 38-4) — lazy construction, rebuilds when llmRegistry changes
  let nlQueryServiceInstance:
    | import('../../../services/kg/intelligence/NLQueryService').NLQueryService
    | null = null;
  let nlQueryRegistryRef: unknown = null;
  let suggestionApprovalService: SuggestionApprovalService | null = null;

  const getExtractionService = (): ChatExtractionService | null => {
    if (
      chatExtractionService &&
      chatExtractionRegistryRef === services.llmRegistry
    ) {
      return chatExtractionService;
    }
    if (!services.kgIntelligenceService || !services.kgSearchService) {
      return null;
    }
    chatExtractionService = new ChatExtractionService({
      intelligenceService: services.kgIntelligenceService,
      searchService: services.kgSearchService,
      entityService: services.kgEntityService ?? undefined,
      llmRegistry: services.llmRegistry ?? undefined, // Story 38-4: enhanced extraction
    });
    chatExtractionRegistryRef = services.llmRegistry;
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
    | {
        ok: false;
        response: { success: false; error: string; error_code?: string };
      }
  > => {
    const svc = getSessionService();
    if (!svc) {
      return {
        ok: false,
        response: {
          success: false,
          error: 'Session service not available',
          error_code: 'SERVICE_UNAVAILABLE',
        },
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
          error_code: 'SERVICE_UNAVAILABLE',
        };
      }

      // Epic 38 close-out: run the unified extraction (single OR batch —
      // extractBatchFromMessage previously had no production caller, so
      // multi-contact messages silently dropped everyone after the
      // first), then stage the proposals so confirm can find them
      // (previously the suggestion ids were throwaway uuids and every
      // confirm failed with "Suggestion not found").
      const outcome = await svc.extractForChat(params.message);
      if (!outcome?.success || !outcome.data) {
        return {
          success: false,
          error: outcome.error || 'Extraction failed',
        };
      }

      const contacts =
        outcome.data.kind === 'batch'
          ? outcome.data.result.contacts
          : [outcome.data.result];
      const stagingError = await stageExtractionContacts(
        contacts,
        getSuggestionService()
      );
      if (stagingError) {
        logger.warn('Chat: failed to stage extraction proposals', {
          error: stagingError,
        });
        return { success: false, error: stagingError };
      }

      return { success: true, data: outcome.data.result };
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

      // Epic 38 close-out: link proposals are staged in-memory (a KG
      // write would duplicate the existing contact). Resolve them here
      // without touching the suggestion pipeline.
      const linkResult = resolveStagedLinkItem(
        params.suggestion_id,
        params.action
      );
      if (linkResult) {
        if (params.action === 'confirm') {
          return {
            success: true,
            data: {
              linked: true,
              entity: {
                id: linkResult.entity_id,
                type: 'Contact',
                name: linkResult.entity_name,
              },
            },
          };
        }
        return { success: true };
      }

      const svc = getSuggestionService();
      if (!svc) {
        return {
          success: false,
          error: 'Suggestion service not available',
          error_code: 'SERVICE_UNAVAILABLE',
        };
      }

      const userId = context.userId || 'local-user';

      if (params.action === 'confirm') {
        const result = await svc.approveSuggestion(
          params.suggestion_id,
          userId
        );
        // Guardrail: entity mutations must broadcast kg:change so the
        // contact list / graph refresh after a chat-created contact.
        if (result?.success && result.data?.entity?.id) {
          broadcastKgChange({
            entityType: result.data.entity.type ?? 'contact',
            operation: 'created',
            entityId: result.data.entity.id,
          });
          for (const extra of [
            result.data.emailEntity,
            result.data.companyEntity,
          ]) {
            if (extra?.id) {
              broadcastKgChange({
                entityType: extra.type ?? 'entity',
                operation: 'created',
                entityId: extra.id,
              });
            }
          }
        }
        return result;
      } else {
        return await svc.dismissSuggestion(params.suggestion_id, userId);
      }
    }) as ContextualHandler,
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
        return {
          success: false,
          error: 'Suggestion service not available',
          error_code: 'SERVICE_UNAVAILABLE',
        };
      }

      const userId = context.userId || 'local-user';

      // Step 1: Process batch items
      const itemResults = await processBatchItems(params.items, svc, userId);

      const confirmedItems = itemResults.filter(
        (r) => r.success && r.action === 'confirm' && r.entity_id
      );
      const confirmedEntityIds = confirmedItems.map((r) => r.entity_id!);
      // Server-derived contact list (Epic 38 close-out): names come from
      // the approval results / staged links — the renderer never sent
      // `params.contacts`, so notes had an empty Contacts line.
      const confirmedContacts = confirmedItems.map((r) => ({
        entity_id: r.entity_id!,
        name: r.entity_name ?? 'Contact',
      }));

      // Epic 38 close-out: no side effects when nothing was confirmed —
      // previously an all-failed batch still created Tag entities and an
      // orphan note file before returning success:false.
      // Step 2: Resolve and apply tags
      const activeTagIds =
        params.tags && confirmedEntityIds.length > 0
          ? await resolveTagEntityIds(params.tags, services)
          : [];

      if (activeTagIds.length > 0 && confirmedEntityIds.length > 0) {
        await createTagRelations(confirmedEntityIds, activeTagIds, services);
      }

      // Step 3: Create event note if requested
      let notePath: string | undefined;
      if (
        params.create_event_note &&
        params.event_title &&
        confirmedEntityIds.length > 0
      ) {
        notePath = await createEventNoteWithRelations({
          params,
          confirmedEntityIds,
          confirmedContacts,
          services,
        });
      } else if (params.session_id && confirmedContacts.length > 0) {
        // FR-AC9 (Epic 38 close-out): follow-up batch confirms in a
        // session that already produced an event note ("also met James
        // at the dinner") APPEND to that note instead of doing nothing.
        // Previously appendContactToNote was only reachable for
        // enrichment-created companies, never for contacts.
        const sessionSvc = getSessionService();
        const existingNotePath = sessionSvc?.getEventNotePath(
          params.session_id
        );
        const noteSvc = existingNotePath ? getNoteService() : null;
        if (existingNotePath && noteSvc) {
          for (const contact of confirmedContacts) {
            const appendResult = await noteSvc.appendContactToNote(
              existingNotePath,
              contact
            );
            if (!appendResult.success) {
              logger.warn('Chat: failed to append contact to event note', {
                note: existingNotePath,
                error: appendResult.error,
              });
            }
          }
          notePath = existingNotePath;
        }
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
        sessionSvc?.recordBatchConfirmation({
          session_id: params.session_id,
          entities: confirmedContacts.map((c) => ({
            entity_id: c.entity_id,
            entity_type: 'Contact',
            entity_name: c.name,
          })),
        });
      }

      // P-26: `success: true` must mean the operation actually did
      // something. If every item in the batch failed, surface that to
      // the caller with `success: false` + aggregated errors so the
      // renderer doesn't show a misleading success toast.
      const anySucceeded = itemResults.some((r) => r.success);
      if (!anySucceeded && itemResults.length > 0) {
        return {
          success: false,
          error: 'All batch items failed',
          data: {
            items: itemResults,
            note_path: notePath,
            tags_applied: activeTagIds.length,
          },
        };
      }

      return {
        success: true,
        data: {
          items: itemResults,
          note_path: notePath,
          tags_applied: activeTagIds.length,
        },
      };
    }) as ContextualHandler,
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
    // Epic 38 review finding #13: pipe user_id through so the staged
    // enrichment is keyed by (session, user, target) and can't be
    // apply/cleared by another user who guesses the enrichment id.
    handler: (async (params: any, _event: any, context: any) => {
      logger.debug('Chat: Enriching entity from follow-up', {
        targetEntityId: params.target_entity_id,
        messageLength: params.message.length,
      });

      const svc = getEnrichmentService();
      if (!svc) {
        return {
          success: false,
          error: 'Enrichment service not available',
          error_code: 'SERVICE_UNAVAILABLE',
        };
      }

      const userId: string | null = context?.userId ?? null;
      return await svc.extractEnrichment(
        params.message,
        params.target_entity_id,
        { session_id: params.session_id, user_id: userId }
      );
    }) as ContextualHandler,
  });

  factory.register({
    channel: 'kg:chat:confirm-enrichment',
    schema: schemas.chat.confirmEnrichment,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: (async (params: any, _event: any, context: any) => {
      logger.debug('Chat: Confirm/dismiss enrichment', {
        enrichment_id: params.enrichment_id,
        action: params.action,
      });

      const userId: string | null = context?.userId ?? null;

      if (params.action === 'dismiss') {
        // P-20 + finding #13: dismissal must prove ownership of the
        // composite (session, user, target) key — a leaked enrichment
        // id alone is no longer sufficient.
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
          error_code: 'SERVICE_UNAVAILABLE',
        };
      }

      // applyEnrichment owns the not-found guard: it calls getStagedEnrichment
      // internally and returns { success: false, error: 'Enrichment not found
      // or expired' } when the enrichment is missing or expired. No duplicate
      // guard is needed here (ChatEnrichmentService.ts:454-456).
      //
      // P-3: pass the caller-supplied target, not the staged one. The
      // service verifies they match and rejects mismatches — without this,
      // a malformed/malicious renderer could apply staged updates to a
      // different contact entirely.
      // P-5: forward session_id so the FR-AC9 note-append hook can look
      // up the session's registered event_note_path when present.
      // #13: forward user_id so the composite owner key lookup
      // inside applyEnrichment enforces session + user + target
      // ownership on apply.
      const applied = await svc.applyEnrichment(
        params.enrichment_id,
        params.target_entity_id,
        params.session_id,
        { user_id: userId }
      );
      // Guardrail (Epic 38 close-out): enrichment mutates the target
      // contact (field updates / relations) and may create Company
      // entities — broadcast kg:change so list/detail/graph views
      // refresh. Previously nothing was emitted and views stayed stale.
      if (applied.success) {
        broadcastKgChange({
          entityType: 'contact',
          operation: 'updated',
          entityId: params.target_entity_id,
        });
        for (const created of applied.created_entities ?? []) {
          broadcastKgChange({
            entityType: 'company',
            operation: 'created',
            entityId: created.entity_id,
          });
        }
      }
      return applied;
    }) as ContextualHandler,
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

      const saved = await access.svc.saveMessage(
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
      // Epic 38 close-out: report persistence failures honestly — this
      // handler previously returned success:true even when the repo
      // write failed (e.g. the 64 KiB content cap).
      if (!saved) {
        return { success: false, error: 'Failed to persist chat message' };
      }
      return { success: true };
    }) as ContextualHandler,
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
    }) as ContextualHandler,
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
        return {
          success: false,
          error: 'Session service not available',
          error_code: 'SERVICE_UNAVAILABLE',
        };
      }
      const userId = context?.userId || 'local-user';
      const sessionId = await svc.getLatestSessionId(userId);
      // Epic 38 close-out: fire-and-forget retention. pruneOldSessions
      // ("keep last 10") previously had zero production callers, so
      // chat_messages grew unbounded. Session resume (once per panel
      // mount) is a natural low-frequency hook for compaction.
      // Promise.resolve-wrapped so a non-thenable (e.g. a test mock)
      // can't crash the handler — same pattern as P-49 in the renderer.
      Promise.resolve(svc.pruneOldSessions(userId)).catch((error: unknown) => {
        logger.warn('Chat: session prune failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      });
      return { success: true, data: { session_id: sessionId } };
    }) as ContextualHandler,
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
          error_code: 'SERVICE_UNAVAILABLE',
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
            error_code: 'SERVICE_UNAVAILABLE',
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
