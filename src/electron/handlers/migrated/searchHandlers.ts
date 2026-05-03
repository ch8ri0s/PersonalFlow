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
  // Search by Name
  factory.register({
    channel: 'kg:search:by-name',
    schema: schemas.search.byName,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Searching by name', params);
      const result = await services.kgSearchService?.searchByName(
        params.name,
        params.entity_type as any,
        params.limit
      );
      if (!result) {
        return {
          success: false,
          error: 'Search service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return result;
    },
  });

  // Search by Email
  factory.register({
    channel: 'kg:search:by-email',
    schema: schemas.search.byEmail,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Searching by email', params);
      const result = await services.kgSearchService?.findByEmail(
        params.email,
        params.include_related
      );
      if (!result) {
        return {
          success: false,
          error: 'Search service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return result;
    },
  });

  // Search by Phone
  factory.register({
    channel: 'kg:search:byPhone',
    schema: schemas.search.byPhone,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Searching by phone', params);
      const result = await services.kgSearchService?.findByPhone(
        params.phone,
        params.include_related
      );
      if (!result) {
        return {
          success: false,
          error: 'Search service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return result;
    },
  });
}

function registerAdvancedSearchHandlers(
  factory: IPCHandlerFactory,
  services: SearchHandlerServices
): void {
  // Semantic Search
  factory.register({
    channel: 'kg:search:semantic',
    schema: schemas.search.semantic,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Semantic search', params);
      const result = await services.kgSearchService?.semanticSearch(
        params.query,
        params.entity_types as any,
        params.limit,
        params.threshold
      );
      if (!result) {
        return {
          success: false,
          error: 'Search service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return result;
    },
  });

  // Full-text Search
  factory.register({
    channel: 'kg:search:fullText',
    schema: schemas.search.fullText,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Full-text search', params);
      const result = await services.kgSearchService?.fullTextSearch(
        params.query,
        params.entity_types as any
      );
      if (!result) {
        return {
          success: false,
          error: 'Search service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return result;
    },
  });

  // Find Duplicates
  factory.register({
    channel: 'kg:search:duplicates',
    schema: schemas.search.duplicates,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Finding duplicates', params);
      const result = await services.kgSearchService?.findDuplicates(
        params.entity_type as any,
        params.properties,
        params.threshold
      );
      if (!result) {
        return {
          success: false,
          error: 'Search service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return result;
    },
  });

  // Quick Search (unified)
  factory.register({
    channel: 'kg:search:quick',
    schema: schemas.search.byName, // Reuse by-name schema
    rateLimit: { maxRequests: 300, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Quick search', params);
      const result = await services.kgSearchService?.quickSearch(
        params.name,
        params.limit
      );
      if (!result) {
        return {
          success: false,
          error: 'Search service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return result;
    },
  });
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
    handler: async (params) => {
      logger.debug('Fetching company dashboard', params);

      if (!services.kgSearchService) {
        return {
          success: false,
          error: 'Search service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      return await services.kgSearchService.getCompanyDashboard(params);
    },
  });
}

function registerNetworkHandlers(
  factory: IPCHandlerFactory,
  services: SearchHandlerServices
): void {
  // Story 3-5: Find path between two entities in Knowledge Graph
  factory.register({
    channel: 'kg:search:findPath',
    schema: schemas.search.findPath,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Finding path between entities', {
        from_entity_id: params.from_entity_id,
        to_entity_id: params.to_entity_id,
        max_depth: params.max_depth,
      });

      if (!services.kgSearchService) {
        return {
          success: false,
          error: 'Search service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      return await services.kgSearchService.findPath(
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
    handler: async (params) => {
      logger.debug('Getting connection degrees', {
        entity_id: params.entity_id,
      });

      if (!services.kgSearchService) {
        return {
          success: false,
          error: 'Search service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      return await services.kgSearchService.getConnectionDegrees(
        params.entity_id
      );
    },
  });

  // Story 3-6: Get connections at specific degree with via info
  factory.register({
    channel: 'kg:search:getConnectionsByDegree',
    schema: schemas.search.getConnectionsByDegree,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Getting connections by degree', {
        entity_id: params.entity_id,
        degree: params.degree,
        limit: params.limit,
        offset: params.offset,
      });

      if (!services.kgSearchService) {
        return {
          success: false,
          error: 'Search service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      return await services.kgSearchService.getConnectionsByDegree(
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
    handler: async (params) => {
      logger.debug('Finding all paths between entities', {
        from_entity_id: params.from_entity_id,
        to_entity_id: params.to_entity_id,
        max_depth: params.max_depth,
        max_paths: params.max_paths,
      });

      if (!services.kgSearchService) {
        return {
          success: false,
          error: 'Search service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      return await services.kgSearchService.findAllPaths(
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
