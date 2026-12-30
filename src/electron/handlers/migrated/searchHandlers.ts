// SPDX-License-Identifier: EUPL-1.2
/**
 * Search IPC Handlers using Factory Pattern
 * Migrated from unifiedHandlers.ts with Zod validation
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { SearchHandlerServices } from './search-services.types';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';

function registerAdvancedSearchHandlers(
  factory: IPCHandlerFactory,
  services: SearchHandlerServices
): void {
  const requiresSearchService = {
    service: () => services.kgSearchService,
    error: 'Search service not available',
  };

  // Semantic Search
  factory.register({
    channel: 'kg:search:semantic',
    schema: schemas.search.semantic,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    requires: requiresSearchService,
    handler: async (params, _event, _context, kgSearchService) => {
      logger.debug('Semantic search', params);
      // Facade signature: semanticSearch(options: SemanticSearchOptions, ctx?)
      // `use_embeddings: true` (Story 91.3): without it the service never ran
      // vectors and always answered []. With the embeddings model absent it
      // answers `errorCode: 'SEMANTIC_SEARCH_NOT_READY'`, which the palette
      // states in one sentence.
      return await kgSearchService.semanticSearch({
        query: params.query,
        entity_types: params.entity_types,
        limit: params.limit,
        similarity_threshold: params.threshold,
        use_embeddings: true,
      });
    },
  });

  // Full-text Search
  factory.register({
    channel: 'kg:search:fullText',
    schema: schemas.search.fullText,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    requires: requiresSearchService,
    handler: async (params, _event, _context, kgSearchService) => {
      logger.debug('Full-text search', params);
      return await kgSearchService.fullTextSearch(
        params.query,
        params.entity_types
      );
    },
  });

  // Story 90.4: contacts search box — text leg ∪ phone leg, no model. The
  // table, the command palette and the graph overlay all call this.
  factory.register({
    channel: 'kg:search:contacts',
    schema: schemas.search.contacts,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    requires: requiresSearchService,
    handler: async (params, _event, _context, kgSearchService) => {
      return await kgSearchService.searchContacts(params.query, {
        entity_types: params.entity_types,
        limit: params.limit,
      });
    },
  });

  // Hybrid Search (RRF + heading boost + MMR)
  factory.register({
    channel: 'kg:search:hybrid',
    schema: schemas.search.hybrid,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    requires: requiresSearchService,
    handler: async (params, _event, _context, kgSearchService) => {
      logger.debug('Hybrid search', params);
      return await kgSearchService.hybridSearch({
        query: params.query,
        entity_types: params.entity_types,
        top_k: params.top_k,
        candidate_multiplier: params.candidate_multiplier,
        rrf_k: params.rrf_k,
        heading_boost: params.heading_boost,
        mmr_lambda: params.mmr_lambda,
        similarity_threshold: params.similarity_threshold,
      });
    },
  });

  // NOTE: Removed `kg:search:quick` endpoint. The handler invoked
  // `services.kgSearchService.quickSearch(...)` but no such method exists on
  // SearchServiceFacade — the call would have thrown at runtime. The channel
  // was not exposed in `src/main/preload.ts`, so no renderer code can invoke
  // it; removing the endpoint is safe. If a unified quick search is wanted,
  // wire it through `searchByName` / `fullTextSearch` instead.
}

function registerNetworkHandlers(
  factory: IPCHandlerFactory,
  services: SearchHandlerServices
): void {
  const requiresSearchService = {
    service: () => services.kgSearchService,
    error: 'Search service not available',
  };

  // Story 95.4: the best intro path to a contact (IntroPathService)
  factory.register({
    channel: 'kg:search:findPath',
    schema: schemas.search.findPath,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    requires: requiresSearchService,
    handler: async (params, _event, _context, kgSearchService) => {
      logger.debug('Finding path between entities', {
        from_entity_id: params.from_entity_id,
        to_entity_id: params.to_entity_id,
        max_depth: params.max_depth,
      });

      return await kgSearchService.findPath({
        from_entity_id: params.from_entity_id,
        to_entity_id: params.to_entity_id,
        max_depth: params.max_depth,
      });
    },
  });

  // Story 3-6: Get connection degree counts (1st, 2nd, 3rd degree)
  factory.register({
    channel: 'kg:search:getConnectionDegrees',
    schema: schemas.search.getConnectionDegrees,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    requires: requiresSearchService,
    handler: async (params, _event, _context, kgSearchService) => {
      logger.debug('Getting connection degrees', {
        entity_id: params.entity_id,
      });

      return await kgSearchService.getConnectionDegrees(params.entity_id);
    },
  });

  // Story 3-6: Get connections at specific degree with via info
  factory.register({
    channel: 'kg:search:getConnectionsByDegree',
    schema: schemas.search.getConnectionsByDegree,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    requires: requiresSearchService,
    handler: async (params, _event, _context, kgSearchService) => {
      logger.debug('Getting connections by degree', {
        entity_id: params.entity_id,
        degree: params.degree,
        limit: params.limit,
        offset: params.offset,
      });

      return await kgSearchService.getConnectionsByDegree(
        params.entity_id,
        params.degree,
        { limit: params.limit, offset: params.offset }
      );
    },
  });

  // Story 95.4: up to 5 ranked intro paths to a contact (IntroPathService)
  factory.register({
    channel: 'kg:search:findAllPaths',
    schema: schemas.search.findAllPaths,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    requires: requiresSearchService,
    handler: async (params, _event, _context, kgSearchService) => {
      logger.debug('Finding all paths between entities', {
        from_entity_id: params.from_entity_id,
        to_entity_id: params.to_entity_id,
        max_depth: params.max_depth,
        max_paths: params.max_paths,
      });

      return await kgSearchService.findAllPaths({
        from_entity_id: params.from_entity_id,
        to_entity_id: params.to_entity_id,
        max_depth: params.max_depth,
        max_paths: params.max_paths,
      });
    },
  });
}

export function registerSearchHandlers(
  factory: IPCHandlerFactory,
  services: SearchHandlerServices
): void {
  registerAdvancedSearchHandlers(factory, services);
  registerNetworkHandlers(factory, services);
  logger.info('Search handlers registered with factory');
}
