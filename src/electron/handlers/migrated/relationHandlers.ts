/**
 * Relationship IPC Handlers using Factory Pattern
 * Migrated from unifiedHandlers.ts with Zod validation
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';

/* eslint-disable max-lines-per-function -- Handler registration functions naturally have many lines due to multiple IPC channel registrations */
export function registerRelationHandlers(factory: IPCHandlerFactory, services: Services): void {
  // Relation Create
  factory.register({
    channel: 'kg:relation:create',
    schema: schemas.relation.create,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Creating relation', params);
      const result = await services.kgRelationshipService?.createRelation(
        params.from_entity_id,
        params.to_entity_id,
        params.type as any,
        params.properties
      );
      if (!result) {
        throw new Error('Relationship service not available');
      }
      return result;
    }
  });

  // Relation Get
  factory.register({
    channel: 'kg:relation:get',
    schema: schemas.relation.get,
    rateLimit: { maxRequests: 500, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Getting relations', params);
      const result = await services.kgRelationshipService?.getRelations(
        params.from_entity_id,
        params.to_entity_id,
        params.type as any
      );
      if (!result) {
        throw new Error('Relationship service not available');
      }
      return result;
    }
  });

  // Relation Delete
  factory.register({
    channel: 'kg:relation:delete',
    schema: schemas.relation.delete,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Deleting relation', { id: params.id });
      const result = await services.kgRelationshipService?.deleteRelation(params.id);
      if (!result) {
        throw new Error('Relationship service not available');
      }
      return result;
    }
  });

  // Relation Traverse
  factory.register({
    channel: 'kg:relation:traverse',
    schema: schemas.relation.traverse,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Traversing relations', params);
      const result = await services.kgRelationshipService?.traverseRelations(
        params.entity_id,
        params.depth,
        params.relation_type as any,
        params.direction
      );
      if (!result) {
        throw new Error('Relationship service not available');
      }
      return result;
    }
  });

  // Network Analysis
  factory.register({
    channel: 'kg:relation:network',
    schema: schemas.relation.traverse, // Reuse traverse schema
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Analyzing network', params);
      const result = await services.kgRelationshipService?.getEntityNetwork(
        params.entity_id,
        params.depth
      );
      if (!result) {
        throw new Error('Relationship service not available');
      }
      return result;
    }
  });

  // Batch Get Relationships - Eliminates N+1 query problem
  factory.register({
    channel: 'kg:relation:getBatch',
    schema: schemas.relation.batchGet,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Getting batch relationships', {
        entityCount: params.entity_ids.length,
        relationTypes: params.relation_types
      });
      const result = await services.kgRelationshipService?.getBatchRelationships(
        params.entity_ids,
        params.relation_types
      );
      if (!result) {
        throw new Error('Relationship service not available');
      }
      return result;
    }
  });

  // Relation Query - Query relations with filters
  factory.register({
    channel: 'kg:relation:query',
    schema: schemas.relation.query,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Querying relations', params);

      if (!services.kgRelationshipService) {
        return {
          success: false,
          error: 'Relationship service not available',
          code: 'SERVICE_UNAVAILABLE'
        };
      }

      const result = await services.kgRelationshipService.queryRelations(params);
      return result;
    }
  });

  logger.info('Relationship handlers registered with factory');
}