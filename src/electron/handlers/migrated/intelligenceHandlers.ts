// SPDX-License-Identifier: EUPL-1.2
/**
 * Core Intelligence IPC Handlers using Factory Pattern
 * Handles KG-level AI/ML operations (text generation, entity extraction, embeddings)
 * Contact-specific intelligence handlers are in contactIntelligenceHandlers.ts
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { IntelligenceHandlerServices } from './intelligence-services.types';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { broadcastKgChange } from '../utils/kgChangeBroadcast';

export function registerIntelligenceHandlers(
  factory: IPCHandlerFactory,
  services: IntelligenceHandlerServices
): void {
  // ===== GENERATE TEXT =====
  factory.register({
    channel: 'kg:intelligence:generateText',
    schema: schemas.intelligence.generateText,
    rateLimit: { maxRequests: 30, windowMs: 60000 }, // 30 per minute
    handler: async (params) => {
      logger.debug('Intelligence: Generating text', {
        promptLength: params.prompt.length,
      });

      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgIntelligenceService.generateText(
        params.prompt,
        params.options
      );
    },
  });

  // ===== ENRICH ENTITY =====
  factory.register({
    channel: 'kg:intelligence:enrichEntity',
    schema: schemas.intelligence.enrichEntity,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute
    handler: async (params) => {
      logger.debug('Intelligence: Enriching entity', {
        entity_id: params.entity_id,
      });

      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgIntelligenceService.enrichEntity(
        params.entity_id,
        params.options
      );
    },
  });

  // ===== GAP ANALYSIS (Story 49.3) =====
  // Read-only: returns the 49.1 ServiceResult<GapSignal[]> unchanged and never
  // broadcasts kg:change.
  factory.register({
    channel: 'kg:intelligence:gapAnalysis',
    schema: schemas.intelligence.gapAnalysis,
    rateLimit: { maxRequests: 60, windowMs: 60000 }, // 60 per minute
    handler: async (params) => {
      logger.debug('Intelligence: Analyzing profile gaps', {
        entity_id: params.entity_id,
      });

      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return params.include_dismissed
        ? await services.kgIntelligenceService.gapAnalysis(params.entity_id, {
            include_dismissed: true,
          })
        : await services.kgIntelligenceService.gapAnalysis(params.entity_id);
    },
  });

  // ===== GAP REVIEW (Story 49.5) =====
  // Read-only: one page of the prioritized "What to Fix" list, never
  // broadcasts kg:change. Paging only; the schema admits no staleness_days.
  factory.register({
    channel: 'kg:intelligence:gapReview',
    schema: schemas.intelligence.gapReview,
    rateLimit: { maxRequests: 60, windowMs: 60000 }, // 60 per minute
    handler: async (params) => {
      logger.debug('Intelligence: Building gap review page', {
        page: params.page,
        page_size: params.page_size,
      });

      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgIntelligenceService.gapReview({
        page: params.page,
        page_size: params.page_size,
        focus_entity_ids: params.focus_entity_ids,
      });
    },
  });

  // ===== GAP DISPOSITION (Story 49.4) =====
  // Dismiss, snooze or clear one gap. The service validates the contact and
  // the gap and appends the observation; a success broadcasts kg:change for
  // the contact so every open Profile Gaps panel refetches.
  factory.register({
    channel: 'kg:intelligence:gapDisposition',
    schema: schemas.intelligence.gapDisposition,
    rateLimit: { maxRequests: 60, windowMs: 60000 }, // 60 per minute
    handler: async (params, _event, context) => {
      logger.debug('Intelligence: Recording gap disposition', {
        entity_id: params.entity_id,
        gap_type: params.gap_type,
        action: params.action,
      });

      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      const result = await services.kgIntelligenceService.recordGapDisposition({
        ...params,
        created_by: context?.userId || 'local-user',
      });
      if (result.success) {
        broadcastKgChange({
          entityType: 'Contact',
          operation: 'updated',
          entityId: params.entity_id,
        });
      }
      return result;
    },
  });

  // ===== EXTRACT ENTITIES =====
  factory.register({
    channel: 'kg:intelligence:extractEntities',
    schema: schemas.intelligence.extractEntities,
    rateLimit: { maxRequests: 30, windowMs: 60000 }, // 30 per minute
    handler: async (params) => {
      logger.debug('Intelligence: Extracting entities', {
        hasText: !!params.text,
        hasHtml: !!params.html,
        parseHtml: params.parse_html,
        useLLM: params.use_llm,
      });

      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      // Pass the full params object which includes text, html, options, etc.
      return await services.kgIntelligenceService.extractEntities(
        params.text || '',
        params.options || params
      );
    },
  });

  // ===== GENERATE EMBEDDING =====
  factory.register({
    channel: 'kg:intelligence:generateEmbedding',
    schema: schemas.intelligence.generateEmbedding,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute (cheap operation)
    handler: async (params) => {
      logger.debug('Intelligence: Generating embedding', {
        textLength: params.text.length,
      });

      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgIntelligenceService.generateEmbedding({
        text: params.text,
      });
    },
  });

  // ===== EXTRACTION QUEUE STATUS =====
  factory.register({
    channel: 'kg:intelligence:extraction:status',
    schema: schemas.intelligence.extractionQueueStatus,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // Status checks are cheap
    handler: async () => {
      logger.debug('Intelligence: Getting extraction queue status');

      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgIntelligenceService.getExtractionQueueStatus();
    },
  });

  // ===== EXTRACTION QUEUE ENQUEUE =====
  factory.register({
    channel: 'kg:intelligence:extraction:enqueue',
    schema: schemas.intelligence.extractionEnqueue,
    rateLimit: { maxRequests: 30, windowMs: 60000 }, // 30 per minute
    handler: async (params) => {
      logger.debug('Intelligence: Enqueueing extraction request', {
        textLength: params.text.length,
        priority: params.priority,
      });

      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgIntelligenceService.enqueueExtraction(
        {
          text: params.text,
          entity_types: params.entity_types,
          context: params.context,
        },
        params.priority
      );
    },
  });

  // ===== EXTRACTION QUEUE CANCEL =====
  factory.register({
    channel: 'kg:intelligence:extraction:cancel',
    schema: schemas.intelligence.extractionCancel,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Intelligence: Cancelling extraction request', {
        requestId: params.request_id,
      });

      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgIntelligenceService.cancelExtraction(
        params.request_id
      );
    },
  });

  // ===== EXTRACTION QUEUE GET RESULT =====
  factory.register({
    channel: 'kg:intelligence:extraction:result',
    schema: schemas.intelligence.extractionResult,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Intelligence: Getting extraction result', {
        requestId: params.request_id,
      });

      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgIntelligenceService.getExtractionResult(
        params.request_id
      );
    },
  });

  // ===== EMBEDDING QUEUE STATUS =====
  factory.register({
    channel: 'kg:intelligence:embedding:status',
    schema: schemas.intelligence.embeddingQueueStatus,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // Status checks are cheap
    handler: async () => {
      logger.debug('Intelligence: Getting embedding queue status');

      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return services.kgIntelligenceService.getEmbeddingQueueStatus();
    },
  });

  // ===== EMBEDDING QUEUE ENQUEUE =====
  factory.register({
    channel: 'kg:intelligence:embedding:enqueue',
    schema: schemas.intelligence.embeddingEnqueue,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute
    handler: async (params) => {
      logger.debug('Intelligence: Enqueueing embedding request', {
        entity_id: params.entity_id,
        priority: params.priority,
      });

      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      // Get entity first
      const entityResult = await services.kgEntityService?.getEntity(
        params.entity_id
      );
      if (!entityResult?.success || !entityResult.data) {
        throw new Error(`Entity not found: ${params.entity_id}`);
      }

      return await services.kgIntelligenceService.queueEntityEmbedding(
        entityResult.data,
        params.priority
      );
    },
  });

  // ===== EMBEDDING QUEUE CANCEL =====
  factory.register({
    channel: 'kg:intelligence:embedding:cancel',
    schema: schemas.intelligence.embeddingCancel,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Intelligence: Cancelling embedding request', {
        requestId: params.request_id,
      });

      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return services.kgIntelligenceService.cancelEmbeddingRequest(
        params.request_id
      );
    },
  });

  // ===== EMBEDDING QUEUE GET RESULT =====
  factory.register({
    channel: 'kg:intelligence:embedding:result',
    schema: schemas.intelligence.embeddingResult,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Intelligence: Getting embedding result', {
        requestId: params.request_id,
      });

      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgIntelligenceService.getEmbeddingResult(
        params.request_id
      );
    },
  });

  // ===== AI PROVIDER STATUS =====
  factory.register({
    channel: 'kg:intelligence:ai:status',
    schema: schemas.intelligence.aiStatus,
    rateLimit: { maxRequests: 60, windowMs: 60000 }, // Status checks are cheap
    handler: async () => {
      logger.debug('Intelligence: Getting AI provider status');

      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgIntelligenceService.getAIStatus();
    },
  });

  // ===== EMBEDDING COVERAGE STATISTICS =====
  factory.register({
    channel: 'kg:intelligence:embedding:coverage',
    schema: schemas.intelligence.embeddingCoverage,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Intelligence: Getting embedding coverage', {
        entityTypes: params?.entity_types,
      });

      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgIntelligenceService.getEmbeddingCoverage(
        params?.entity_types
      );
    },
  });

  // ===== EMBEDDING BACKFILL =====
  factory.register({
    channel: 'kg:intelligence:embedding:backfill',
    schema: schemas.intelligence.embeddingBackfill,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // Limited to prevent abuse
    handler: async (params) => {
      logger.info('Intelligence: Starting embedding backfill', {
        entityTypes: params?.entity_types,
        batchSize: params?.batch_size,
        maxTotal: params?.max_total,
      });

      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgIntelligenceService.backfillEmbeddings({
        entityTypes: params?.entity_types,
        batchSize: params?.batch_size,
        maxTotal: params?.max_total,
        priority: params?.priority,
      });
    },
  });

  // ===== NATURAL LANGUAGE QUERY (Story 29.3) =====
  // Lazily construct NLQueryService — rebuilt when llmRegistry changes (provider reconfiguration).
  // Promise-based guard prevents duplicate construction from concurrent requests.
  let nlQueryService:
    | import('../../../services/kg/intelligence/NLQueryService').NLQueryService
    | null = null;
  let nlQueryServiceRegistry: unknown = null;
  let nlQueryServiceBuilding: Promise<void> | null = null;

  factory.register({
    channel: 'kg:intelligence:nlQuery',
    schema: schemas.intelligence.nlQuery,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Intelligence: NL query', {
        queryLength: params.query.length,
      });

      if (!services.llmRegistry) {
        return {
          success: false,
          error_code: 'NL_QUERY_NO_PROVIDER',
        };
      }

      const registryChanged = nlQueryServiceRegistry !== services.llmRegistry;
      if (!nlQueryService || registryChanged) {
        const searchService = services.kgSearchService;
        const relationshipService = services.kgRelationshipService;
        if (!searchService || !relationshipService) {
          return {
            success: false,
            error: 'Search or Relationship service not available',
            code: 'SERVICE_UNAVAILABLE' as const,
          };
        }
        const llmRegistry = services.llmRegistry;
        if (!nlQueryServiceBuilding || registryChanged) {
          nlQueryServiceBuilding = (async () => {
            const { NLQueryExecutor } =
              await import('../../../services/kg/intelligence/NLQueryExecutor');
            const { NLQueryService } =
              await import('../../../services/kg/intelligence/NLQueryService');

            const executor = new NLQueryExecutor(
              searchService,
              relationshipService
            );
            nlQueryService = new NLQueryService(llmRegistry, executor);
            nlQueryServiceRegistry = llmRegistry;
          })();
        }
        try {
          await nlQueryServiceBuilding;
        } catch (err) {
          nlQueryServiceBuilding = null;
          return {
            success: false,
            error: (err as Error).message,
            code: 'SERVICE_UNAVAILABLE' as const,
          };
        }
        nlQueryServiceBuilding = null;
      }

      return await nlQueryService!.query({ query: params.query });
    },
  });

  // ===== BACKFILL CAREER HISTORY (Story 56.3) =====
  factory.register({
    channel: 'kg:intelligence:backfillCareerHistory',
    schema: schemas.intelligence.backfillCareerHistory,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params) => {
      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      const result = await services.kgIntelligenceService.backfillCareerHistory(
        params.contact_id,
        { experiences: params.experiences },
        { source: params.source, confidence: params.confidence }
      );

      // Broadcast kg:change so open contact/timeline views refresh after the
      // backfilled works_at relations land (MEMORY: mutations must broadcast).
      if (result.success) {
        broadcastKgChange({
          entityType: 'Contact',
          operation: 'updated',
          entityId: params.contact_id,
        });
        // A backfill can mint new Company entities for previously-unknown
        // employers — broadcast each so live company-list / graph views refresh
        // too (a single Contact `updated` event left them stale).
        for (const companyId of result.data?.createdCompanyIds ?? []) {
          broadcastKgChange({
            entityType: 'Company',
            operation: 'created',
            entityId: companyId,
          });
        }
      }
      return result;
    },
  });

  logger.info('✅ Core intelligence handlers registered with factory pattern');
}
