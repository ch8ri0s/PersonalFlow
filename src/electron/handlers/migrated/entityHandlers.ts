/**
 * Entity IPC Handlers using Factory Pattern
 * Migrated from unifiedHandlers.ts with Zod validation
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';

export function registerEntityHandlers(factory: IPCHandlerFactory, services: Services): void {
  // Entity Create
  factory.register({
    channel: 'kg:entity:create',
    schema: schemas.entity.create,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async (params) => {
      logger.debug('Creating entity', { type: params.type });
      const result = await services.kgEntityService?.createEntity(
        params.type as any,
        params.data
      );
      if (!result) {
        throw new Error('Entity service not available');
      }
      return result;
    }
  });

  // Entity Get
  factory.register({
    channel: 'kg:entity:get',
    schema: schemas.entity.get,
    rateLimit: { maxRequests: 1000, windowMs: 60000 }, // 1000 per minute
    handler: async (params) => {
      logger.debug('Getting entity', { id: params.id });
      const result = await services.kgEntityService?.getEntity(params.id);
      if (!result) {
        throw new Error('Entity service not available');
      }
      return result;
    }
  });

  // Entity Update
  factory.register({
    channel: 'kg:entity:update',
    schema: schemas.entity.update,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Updating entity', { id: params.id });
      const result = await services.kgEntityService?.updateEntity(
        params.id,
        params.data
      );
      if (!result) {
        throw new Error('Entity service not available');
      }
      return result;
    }
  });

  // Entity Delete
  factory.register({
    channel: 'kg:entity:delete',
    schema: schemas.entity.delete,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute
    handler: async (params) => {
      logger.debug('Deleting entity', { id: params.id });
      const result = await services.kgEntityService?.deleteEntity(params.id);
      if (!result) {
        throw new Error('Entity service not available');
      }
      return result;
    }
  });

  // Entity Search
  factory.register({
    channel: 'kg:entity:search',
    schema: schemas.entity.search,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Searching entities', params);
      const result = await services.kgEntityService?.searchEntities(params);
      if (!result) {
        throw new Error('Entity service not available');
      }
      return result;
    }
  });

  // Batch Get Entities - Eliminates N+1 query problem
  factory.register({
    channel: 'kg:entity:getBatch',
    schema: schemas.entity.batchGet,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Getting batch entities', {
        count: params.ids.length
      });
      const result = await services.kgEntityService?.getEntitiesByIds(params.ids);
      if (!result) {
        throw new Error('Entity service not available');
      }
      return result;
    }
  });

  logger.info('Entity handlers registered with factory');
}