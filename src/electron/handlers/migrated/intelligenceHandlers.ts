/**
 * Core Intelligence IPC Handlers using Factory Pattern
 * Handles KG-level AI/ML operations (text generation, entity extraction, embeddings)
 * Contact-specific intelligence handlers are in contactIntelligenceHandlers.ts
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';

export function registerIntelligenceHandlers(
  factory: IPCHandlerFactory,
  services: Services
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
        throw new Error('Intelligence service not available');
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
        entityId: params.entityId,
      });

      if (!services.kgIntelligenceService) {
        throw new Error('Intelligence service not available');
      }

      return await services.kgIntelligenceService.enrichEntity(
        params.entityId,
        params.options
      );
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
        throw new Error('Intelligence service not available');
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
        throw new Error('Intelligence service not available');
      }

      return await services.kgIntelligenceService.generateEmbedding(
        params.text
      );
    },
  });

  logger.info('✅ Core intelligence handlers registered with factory pattern');
}
