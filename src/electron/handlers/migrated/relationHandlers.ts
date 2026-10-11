// SPDX-License-Identifier: EUPL-1.2
/**
 * Relationship IPC Handlers using Factory Pattern
 * Migrated from unifiedHandlers.ts with Zod validation
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { RelationHandlerServices } from './relation-services.types';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';

export function registerRelationHandlers(
  factory: IPCHandlerFactory,
  services: RelationHandlerServices
): void {
  // Relation Create
  factory.register({
    channel: 'kg:relation:create',
    schema: schemas.relation.create,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Creating relation', params);
      const result = await services.kgRelationshipService?.createRelation({
        from: params.from_entity_id,
        to: params.to_entity_id,
        type: params.relation_type as any,
        properties: params.properties,
      });
      if (!result) {
        return {
          success: false,
          error: 'Relationship service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return result;
    },
  });

  // Relation Get
  factory.register({
    channel: 'kg:relation:get',
    schema: schemas.relation.get,
    rateLimit: { maxRequests: 500, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Getting relations', params);
      // Facade exposes queryRelations (options object) — the legacy
      // getRelations(from, to, type) positional call did not exist on the
      // service and always fell through to SERVICE_UNAVAILABLE at runtime.
      const result = await services.kgRelationshipService?.queryRelations({
        from_entity_id: params.from_entity_id,
        to_entity_id: params.to_entity_id,
        relation_type: params.relation_type,
      });
      if (!result) {
        return {
          success: false,
          error: 'Relationship service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return result;
    },
  });

  // Relation Delete
  factory.register({
    channel: 'kg:relation:delete',
    schema: schemas.relation.delete,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Deleting relation', { id: params.id });
      const result = await services.kgRelationshipService?.deleteRelation(
        params.id
      );
      if (!result) {
        return {
          success: false,
          error: 'Relationship service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return result;
    },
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
        return {
          success: false,
          error: 'Relationship service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return result;
    },
  });

  // Network Analysis
  factory.register({
    channel: 'kg:relation:network',
    schema: schemas.relation.traverse, // Reuse traverse schema
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Analyzing network', params);
      const options = params.relation_types?.length
        ? { relationTypes: params.relation_types as string[] }
        : undefined;
      const result = await services.kgRelationshipService?.getEntityNetwork(
        params.entity_id,
        params.depth,
        options
      );
      if (!result) {
        return {
          success: false,
          error: 'Relationship service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return result;
    },
  });

  // Batch Get Relationships - Eliminates N+1 query problem
  factory.register({
    channel: 'kg:relation:getBatch',
    schema: schemas.relation.batchGet,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Getting batch relationships', {
        entityCount: params.entity_ids.length,
        relationTypes: params.relation_types,
      });
      const result =
        await services.kgRelationshipService?.getBatchRelationships(
          params.entity_ids,
          params.relation_types
        );
      if (!result) {
        return {
          success: false,
          error: 'Relationship service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return result;
    },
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
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      // The relation:query schema permits `from_entity_id` / `to_entity_id`
      // as `string | string[]` for forward-compatibility, but the underlying
      // facade + repository only handle a single id (would fail with a
      // SqliteError on array binding). All current callers (preload.findRelations,
      // preload.query) pass single strings. Reject array inputs explicitly so
      // the handler signature matches the facade.
      const arrayInput =
        Array.isArray(params.from_entity_id) ||
        Array.isArray(params.to_entity_id);
      if (arrayInput) {
        return {
          success: false,
          error:
            'Array inputs for from_entity_id/to_entity_id are not yet supported',
          code: 'INVALID_INPUT' as const,
        };
      }

      return await services.kgRelationshipService.queryRelations({
        from_entity_id: params.from_entity_id as string | undefined,
        to_entity_id: params.to_entity_id as string | undefined,
        relation_type: params.relation_type,
        limit: params.limit,
        offset: params.offset,
      });
    },
  });

  // Graph Edges - Lean edge-list query for the "show all" graph view.
  // Replaces the unbounded `relationDirectClient.query({})` "load the
  // entire relations table" pattern: scoped to the caller's entity ids,
  // projected to only graph-consumed fields, capped.
  factory.register({
    channel: 'kg:relation:getGraphEdges',
    schema: schemas.relation.graphEdges,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Getting graph edges', {
        entityCount: params.entity_ids.length,
        limit: params.limit,
      });

      if (!services.kgRelationshipService) {
        return {
          success: false,
          error: 'Relationship service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      return await services.kgRelationshipService.getGraphEdges(
        params.entity_ids,
        params.limit
      );
    },
  });

  // Point-in-time employment (Story 56.2, FR-AR40) — the employer(s) a contact
  // worked at on a given date.
  factory.register({
    channel: 'kg:relation:employerAsOf',
    schema: schemas.relation.employerAsOf,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async (params) => {
      if (!services.kgRelationshipService) {
        return {
          success: false,
          error: 'Relationship service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }
      return await services.kgRelationshipService.employerAsOf(
        params.contact_id,
        params.date
      );
    },
  });

  // Point-in-time employment (Story 56.2) — the contacts at a company on a date
  // (or overlapping a [date, period_end] window).
  factory.register({
    channel: 'kg:relation:contactsAtCompany',
    schema: schemas.relation.contactsAtCompany,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async (params) => {
      if (!services.kgRelationshipService) {
        return {
          success: false,
          error: 'Relationship service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }
      return await services.kgRelationshipService.contactsAtCompany(
        params.company_id,
        params.date,
        params.period_end
      );
    },
  });

  logger.info('Relationship handlers registered with factory');
}
