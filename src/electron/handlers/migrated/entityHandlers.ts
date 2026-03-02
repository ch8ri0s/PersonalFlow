// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity IPC Handlers using Factory Pattern
 * Migrated from unifiedHandlers.ts with Zod validation
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';

export function registerEntityHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  // Entity Create
  factory.register({
    channel: 'kg:entity:create',
    schema: schemas.entity.create,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async (params) => {
      logger.debug('Creating entity', { type: params.type });

      if (!services.kgEntityService) {
        return {
          success: false,
          error: 'Entity service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      return await services.kgEntityService.createEntity(
        params.type as any,
        params.data
      );
    },
  });

  // Entity Create with Duplicate Check
  factory.register({
    channel: 'kg:entity:createWithDuplicateCheck',
    schema: schemas.entity.createWithDuplicateCheck,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute (more expensive operation)
    handler: async (params) => {
      logger.debug('Creating entity with duplicate check', {
        type: params.type,
        skipCheck: params.options?.skipDuplicateCheck,
      });

      if (!services.kgEntityService) {
        return {
          success: false,
          error: 'Entity service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      return await services.kgEntityService.createEntityWithDuplicateCheck(
        params.type as any,
        params.data,
        params.options
      );
    },
  });

  // Entity Get
  factory.register({
    channel: 'kg:entity:get',
    schema: schemas.entity.get,
    rateLimit: { maxRequests: 1000, windowMs: 60000 }, // 1000 per minute
    handler: async (params) => {
      logger.debug('Getting entity', { id: params.id });

      if (!services.kgEntityService) {
        return {
          success: false,
          error: 'Entity service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      const result = await services.kgEntityService.getEntity(params.id);

      // Transform Contact entities to include emails/phones
      if (
        result.success &&
        result.data &&
        result.data.type === 'Contact' &&
        services.db
      ) {
        // Auto-hydrate contact with emails/phones
        let entityToTransform = result.data;
        if (services.contactHydrationService) {
          const hydrationResult =
            await services.contactHydrationService.hydrateContact(result.data, {
              gracefulFallback: true,
            });
          if (hydrationResult.success && hydrationResult.data) {
            entityToTransform = hydrationResult.data;
          }
        }

        const { transformEntityToContact } =
          await import('../../../services/transformers/entityToContact.js');
        const transformedContact = await transformEntityToContact(
          entityToTransform,
          services.db as any
        );
        return {
          ...result,
          data: transformedContact,
        };
      }

      // Transform Company entities to include camelCase properties
      if (
        result.success &&
        result.data &&
        result.data.type === 'Company' &&
        services.db
      ) {
        const { transformEntityToCompany } =
          await import('../../../services/transformers/entityToCompany.js');
        const transformedCompany = await transformEntityToCompany(
          result.data,
          services.db as any
        );
        return {
          ...result,
          data: transformedCompany,
        };
      }

      return result;
    },
  });

  // Entity Update
  factory.register({
    channel: 'kg:entity:update',
    schema: schemas.entity.update,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Updating entity', { id: params.id });

      if (!services.kgEntityService) {
        return {
          success: false,
          error: 'Entity service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      return await services.kgEntityService.updateEntity(
        params.id,
        params.data
      );
    },
  });

  // Entity Delete
  factory.register({
    channel: 'kg:entity:delete',
    schema: schemas.entity.delete,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute
    handler: async (params) => {
      logger.debug('Deleting entity', { id: params.id });

      if (!services.kgEntityService) {
        return {
          success: false,
          error: 'Entity service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      return await services.kgEntityService.deleteEntity(params.id);
    },
  });

  // Entity Get Cascade Impact - For delete confirmation dialog
  factory.register({
    channel: 'kg:entity:getCascadeImpact',
    schema: schemas.entity.getCascadeImpact,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Getting cascade impact for entity', { id: params.id });

      if (!services.kgEntityService) {
        return {
          success: false,
          error: 'Entity service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      return await services.kgEntityService.getCascadeImpact(params.id);
    },
  });

  // Entity Restore - For undo delete functionality
  factory.register({
    channel: 'kg:entity:restore',
    schema: schemas.entity.restore,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Restoring entity', {
        id: params.id,
        deletedAt: params.deletedAt,
      });

      if (!services.kgEntityService) {
        return {
          success: false,
          error: 'Entity service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      return await services.kgEntityService.restoreEntity(
        params.id,
        params.deletedAt
      );
    },
  });

  // Entity Search
  factory.register({
    channel: 'kg:entity:search',
    schema: schemas.entity.search,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Searching entities', params);

      if (!services.kgEntityService) {
        return {
          success: false,
          error: 'Entity service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      const result = await services.kgEntityService.searchEntities(params);

      // Transform Contact and Company entities to include proper camelCase
      if (result.success && result.data?.entities && services.db) {
        // Auto-hydrate Contact entities
        const contactEntities = result.data.entities.filter(
          (e: any) => e.type === 'Contact'
        );
        let hydratedContacts: Map<string, any> = new Map();
        if (contactEntities.length > 0 && services.contactHydrationService) {
          const hydrationResult =
            await services.contactHydrationService.hydrateContacts(
              contactEntities,
              { gracefulFallback: true }
            );
          if (hydrationResult.success && hydrationResult.data) {
            hydrationResult.data.forEach((c: any) =>
              hydratedContacts.set(c.id, c)
            );
          }
        }

        const { transformEntityToContact } =
          await import('../../../services/transformers/entityToContact.js');
        const { transformEntityToCompany } =
          await import('../../../services/transformers/entityToCompany.js');

        const transformedEntities = await Promise.all(
          result.data.entities.map(async (entity: any) => {
            if (entity.type === 'Contact') {
              const hydratedEntity = hydratedContacts.get(entity.id) || entity;
              return await transformEntityToContact(
                hydratedEntity,
                services.db! as any
              );
            }
            if (entity.type === 'Company') {
              return await transformEntityToCompany(
                entity,
                services.db! as any
              );
            }
            return entity;
          })
        );

        return {
          ...result,
          data: {
            ...result.data,
            entities: transformedEntities,
          },
        };
      }

      return result;
    },
  });

  // Batch Get Entities - Eliminates N+1 query problem
  factory.register({
    channel: 'kg:entity:getBatch',
    schema: schemas.entity.batchGet,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Getting batch entities', {
        count: params.ids.length,
      });

      if (!services.kgEntityService) {
        return {
          success: false,
          error: 'Entity service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      const result = await services.kgEntityService.getEntitiesByIds(
        params.ids
      );

      // Transform Contact and Company entities to include proper camelCase
      if (result.success && result.data && services.db) {
        // Auto-hydrate Contact entities
        const contactEntities = result.data.filter(
          (e: any) => e.type === 'Contact'
        );
        let hydratedContacts: Map<string, any> = new Map();
        if (contactEntities.length > 0 && services.contactHydrationService) {
          const hydrationResult =
            await services.contactHydrationService.hydrateContacts(
              contactEntities,
              { gracefulFallback: true }
            );
          if (hydrationResult.success && hydrationResult.data) {
            hydrationResult.data.forEach((c: any) =>
              hydratedContacts.set(c.id, c)
            );
          }
        }

        const { transformEntityToContact } =
          await import('../../../services/transformers/entityToContact.js');
        const { transformEntityToCompany } =
          await import('../../../services/transformers/entityToCompany.js');

        const transformedEntities = await Promise.all(
          result.data.map(async (entity: any) => {
            if (entity.type === 'Contact') {
              const hydratedEntity = hydratedContacts.get(entity.id) || entity;
              return await transformEntityToContact(
                hydratedEntity,
                services.db! as any
              );
            }
            if (entity.type === 'Company') {
              return await transformEntityToCompany(
                entity,
                services.db! as any
              );
            }
            return entity;
          })
        );

        return {
          ...result,
          data: transformedEntities,
        };
      }

      return result;
    },
  });

  // Entity Query - Query entities with filters
  factory.register({
    channel: 'kg:entity:query',
    schema: schemas.entity.query,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Querying entities', params);

      if (!services.kgEntityService) {
        return {
          success: false,
          error: 'Entity service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      const result = await services.kgEntityService.queryEntities(params);

      // Transform Contact and Company entities to include proper camelCase
      if (result.success && result.data?.entities && services.db) {
        // Auto-hydrate Contact entities
        const contactEntities = result.data.entities.filter(
          (e: any) => e.type === 'Contact'
        );
        let hydratedContacts: Map<string, any> = new Map();
        if (contactEntities.length > 0 && services.contactHydrationService) {
          const hydrationResult =
            await services.contactHydrationService.hydrateContacts(
              contactEntities,
              { gracefulFallback: true }
            );
          if (hydrationResult.success && hydrationResult.data) {
            hydrationResult.data.forEach((c: any) =>
              hydratedContacts.set(c.id, c)
            );
          }
        }

        const { transformEntityToContact } =
          await import('../../../services/transformers/entityToContact.js');
        const { transformEntityToCompany } =
          await import('../../../services/transformers/entityToCompany.js');

        const transformedEntities = await Promise.all(
          result.data.entities.map(async (entity: any) => {
            if (entity.type === 'Contact') {
              const hydratedEntity = hydratedContacts.get(entity.id) || entity;
              return await transformEntityToContact(
                hydratedEntity,
                services.db! as any
              );
            }
            if (entity.type === 'Company') {
              return await transformEntityToCompany(
                entity,
                services.db! as any
              );
            }
            return entity;
          })
        );

        return {
          ...result,
          data: {
            ...result.data,
            entities: transformedEntities,
          },
        };
      }

      return result;
    },
  });

  // Entity Navigation - Get previous and next entity IDs for efficient navigation
  factory.register({
    channel: 'kg:entity:navigation',
    schema: schemas.entity.navigation,
    rateLimit: { maxRequests: 1000, windowMs: 60000 }, // High limit for navigation
    handler: async (params) => {
      logger.debug('Getting entity navigation', {
        currentId: params.currentId,
        type: params.type,
      });

      if (!services.kgEntityService) {
        return {
          success: false,
          error: 'Entity service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      return await services.kgEntityService.getEntityNavigation(
        params.currentId,
        params.type as any
      );
    },
  });

  logger.info('Entity handlers registered with factory');
}
