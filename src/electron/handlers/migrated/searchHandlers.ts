// SPDX-License-Identifier: EUPL-1.2
/**
 * Search IPC Handlers using Factory Pattern
 * Migrated from unifiedHandlers.ts with Zod validation
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { SearchHandlerServices } from './search-services.types';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';

function registerCoreSearchHandlers(
  factory: IPCHandlerFactory,
  services: SearchHandlerServices
): void {
  const requiresSearchService = {
    service: () => services.kgSearchService,
    error: 'Search service not available',
  };

  // Search by Name
  factory.register({
    channel: 'kg:search:byName',
    schema: schemas.search.byName,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    requires: requiresSearchService,
    handler: async (params, _event, _context, kgSearchService) => {
      logger.debug('Searching by name', params);
      // NOTE: `params.limit` is accepted by the schema for forward compat
      // but the facade's `searchByName(name, entityType?)` does not take a
      // limit; the underlying EntitySearchService applies its own cap.
      return await kgSearchService.searchByName(
        params.name,
        params.entity_type
      );
    },
  });

  // Search by Email
  factory.register({
    channel: 'kg:search:byEmail',
    schema: schemas.search.byEmail,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    requires: requiresSearchService,
    handler: async (params, _event, _context, kgSearchService) => {
      logger.debug('Searching by email', params);
      // NOTE: `params.include_related` is accepted by the schema but
      // the facade's `findByEmail(email, context?)` returns related
      // entities by default and the second arg is a RequestContext, not
      // a boolean flag. Drop it — service behaviour is unchanged.
      return await kgSearchService.findByEmail(params.email);
    },
  });

  // Search by Phone
  factory.register({
    channel: 'kg:search:byPhone',
    schema: schemas.search.byPhone,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    requires: requiresSearchService,
    handler: async (params, _event, _context, kgSearchService) => {
      logger.debug('Searching by phone', params);
      // NOTE: `params.include_related` accepted by schema but ignored —
      // see findByEmail handler above for rationale.
      return await kgSearchService.findByPhone(params.phone);
    },
  });
}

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

  // Find Duplicates
  factory.register({
    channel: 'kg:search:duplicates',
    schema: schemas.search.duplicates,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    requires: requiresSearchService,
    handler: async (params, _event, _context, kgSearchService) => {
      logger.debug('Finding duplicates', params);
      // Facade signature: findDuplicates(options: DuplicateSearchOptions, ctx?)
      return await kgSearchService.findDuplicates({
        entity_type: params.entity_type,
        properties: params.properties,
        similarity_threshold: params.threshold,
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

function registerDashboardHandlers(
  factory: IPCHandlerFactory,
  services: SearchHandlerServices
): void {
  // Company Dashboard - Optimized query for dashboard display
  factory.register({
    channel: 'kg:search:companyDashboard',
    schema: schemas.search.companyDashboard,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    requires: {
      service: () => services.kgSearchService,
      error: 'Search service not available',
    },
    handler: async (params, _event, _context, kgSearchService) => {
      logger.debug('Fetching company dashboard', params);

      return await kgSearchService.getCompanyDashboard(params);
    },
  });
}

function registerNetworkHandlers(
  factory: IPCHandlerFactory,
  services: SearchHandlerServices
): void {
  const requiresSearchService = {
    service: () => services.kgSearchService,
    error: 'Search service not available',
  };

  // Story 3-5: Find path between two entities in Knowledge Graph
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

      return await kgSearchService.findPath(
        params.from_entity_id,
        params.to_entity_id,
        params.max_depth
      );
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

  // Story 3-7: Find all paths between two entities (alternate paths)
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

      return await kgSearchService.findAllPaths(
        params.from_entity_id,
        params.to_entity_id,
        params.max_depth,
        params.max_paths
      );
    },
  });
}

export function registerSearchHandlers(
  factory: IPCHandlerFactory,
  services: SearchHandlerServices
): void {
  registerCoreSearchHandlers(factory, services);
  registerAdvancedSearchHandlers(factory, services);
  registerDashboardHandlers(factory, services);
  registerNetworkHandlers(factory, services);
  logger.info('Search handlers registered with factory');
}
