/**
 * Search IPC Handlers using Factory Pattern
 * Migrated from unifiedHandlers.ts with Zod validation
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';

function registerCoreSearchHandlers(
  factory: IPCHandlerFactory,
  services: Services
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
        throw new Error('Search service not available');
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
        throw new Error('Search service not available');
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
        throw new Error('Search service not available');
      }
      return result;
    },
  });
}

function registerAdvancedSearchHandlers(
  factory: IPCHandlerFactory,
  services: Services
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
        throw new Error('Search service not available');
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
      const result = await services.kgSearchService?.searchByName(
        params.query,
        params.entityTypes as any,
        params.limit
      );
      if (!result) {
        throw new Error('Search service not available');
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
        throw new Error('Search service not available');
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
        throw new Error('Search service not available');
      }
      return result;
    },
  });
}

function registerDashboardHandlers(
  factory: IPCHandlerFactory,
  services: Services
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

export function registerSearchHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  registerCoreSearchHandlers(factory, services);
  registerAdvancedSearchHandlers(factory, services);
  registerDashboardHandlers(factory, services);
  logger.info('Search handlers registered with factory');
}
