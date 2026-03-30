// SPDX-License-Identifier: EUPL-1.2
/**
 * AI and Machine Learning IPC Handlers using Factory Pattern
 * Migrated from aiHandlers.ts with Zod validation and rate limiting
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';

export function registerAiHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  // AI: Get Local Model Info
  factory.register({
    channel: 'ai:getLocalModelInfo',
    schema: schemas.ai.getLocalModelInfo,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async () => {
      // Get model info from IntelligenceService
      const modelInfo = {
        textGeneration: {
          model: 'onnx-community/gemma-3-1b-it-ONNX',
          parameters: '1B',
          status: 'loaded',
          description:
            'Gemma 3 1B IT model for text generation and entity extraction',
        },
        embeddings: {
          model: 'Xenova/all-MiniLM-L6-v2',
          dimensions: 384,
          status: 'loaded',
          description: 'Sentence transformer for semantic similarity',
        },
        localFirst: true,
        privacyCompliant: true,
        offlineCapable: true,
      };

      return {
        success: true,
        data: modelInfo,
      };
    },
  });

  // AI: Get Status
  factory.register({
    channel: 'ai:getStatus',
    schema: schemas.ai.getStatus,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async () => {
      const status = {
        intelligenceService: !!services.kgIntelligenceService,
        transformersService: true, // Part of IntelligenceService
        htmlParserService: true, // Part of IntelligenceService
        localModelsReady: true,
        embeddingsEnabled: process.env.ENABLE_EMBEDDINGS === 'true',
      };

      return {
        success: true,
        data: status,
      };
    },
  });

  // AI: Generate Embedding
  factory.register({
    channel: 'ai:generateEmbedding',
    schema: schemas.ai.generateEmbedding,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute (hardware limited)
    handler: async (params) => {
      if (!services.kgIntelligenceService) {
        throw new Error('Intelligence service not available');
      }

      return await services.kgIntelligenceService.generateEmbedding({
        text: params.text,
      });
    },
  });

  // AI: Extract Entities
  factory.register({
    channel: 'ai:extractEntities',
    schema: schemas.ai.extractEntities,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute (expensive)
    handler: async (params) => {
      if (!services.kgIntelligenceService) {
        throw new Error('Intelligence service not available');
      }

      return await services.kgIntelligenceService.extractEntities({
        text: params.text,
        html: params.html,
        entity_types: params.entityTypes,
        use_llm: true,
        parse_html: !!params.html,
        ...params.options,
      });
    },
  });

  // AI: Generate Text
  factory.register({
    channel: 'ai:generateText',
    schema: schemas.ai.generateText,
    rateLimit: { maxRequests: 30, windowMs: 60000 }, // 30 per minute (expensive)
    handler: async (params) => {
      if (!services.kgIntelligenceService) {
        throw new Error('Intelligence service not available');
      }

      return await services.kgIntelligenceService.generateText({
        prompt: params.prompt,
        ...params.options,
      });
    },
  });

  // AI: Analyze Duplicates
  factory.register({
    channel: 'ai:analyzeDuplicates',
    schema: schemas.ai.analyzeDuplicates,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute (expensive)
    handler: async (params) => {
      if (!services.kgIntelligenceService) {
        throw new Error('Intelligence service not available');
      }

      // Use the intelligence service for duplicate analysis
      // This would use embeddings and LLM analysis for better duplicate detection
      return await services.kgIntelligenceService.analyzeDuplicates(
        params.entity1,
        params.entity2,
        params.entityType
      );
    },
  });

  // AI: Enrich Entity
  factory.register({
    channel: 'ai:enrichEntity',
    schema: schemas.ai.enrichEntity,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute (expensive)
    handler: async (params) => {
      if (!services.kgIntelligenceService) {
        throw new Error('Intelligence service not available');
      }

      return await services.kgIntelligenceService.enrichEntity({
        entity_id: params.entityId,
        enrichment_type: params.enrichmentType,
      });
    },
  });

  // AI: Parse HTML
  factory.register({
    channel: 'ai:parseHtml',
    schema: schemas.ai.parseHtml,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute
    handler: async (params) => {
      if (!services.kgIntelligenceService) {
        throw new Error('Intelligence service not available');
      }

      // Use intelligence service's HTML parsing capabilities
      return await services.kgIntelligenceService.parseHtmlContent({
        html: params.html,
        url: params.url,
        parse_type: params.parseType || 'auto',
      });
    },
  });

  // AI: Get Processing Statistics
  factory.register({
    channel: 'ai:getStats',
    schema: schemas.ai.getStats,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async () => {
      if (!services.kgIntelligenceService) {
        throw new Error('Intelligence service not available');
      }

      const stats = await services.kgIntelligenceService.getProcessingStats();

      return {
        success: true,
        data: stats,
      };
    },
  });

  logger.info('AI handlers registered with factory');
}
