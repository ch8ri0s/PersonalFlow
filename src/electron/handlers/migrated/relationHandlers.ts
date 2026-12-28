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
  const requiresRelationshipService = {
    service: () => services.kgRelationshipService,
    error: 'Relationship service not available',
  };

  // Relation Create
  factory.register({
    channel: 'kg:relation:create',
    schema: schemas.relation.create,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    requires: requiresRelationshipService,
    handler: async (params, _event, _context, kgRelationshipService) => {
      logger.debug('Creating relation', params);
      return await kgRelationshipService.createRelation({
        from: params.from_entity_id,
        to: params.to_entity_id,
        type: params.relation_type as any,
        properties: params.properties,
      });
    },
  });

  // End a relation (Story 95.2): valid_to = today's local date in main,
  // is_current = 0. The facade announces both endpoints on kg:change.
  factory.register({
    channel: 'kg:relation:end',
    schema: schemas.relation.end,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    requires: requiresRelationshipService,
    handler: async (params, _event, _context, kgRelationshipService) => {
      return await kgRelationshipService.endRelation(
        params.id,
        todayLocalIsoDate()
      );
    },
  });

  // Soft-delete a relation, current or ended (Story 95.2).
  factory.register({
    channel: 'kg:relation:delete',
    schema: schemas.relation.delete,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    requires: requiresRelationshipService,
    handler: async (params, _event, _context, kgRelationshipService) => {
      return await kgRelationshipService.deleteRelation(params.id);
    },
  });

  // The contact profile's person relations, both directions (Story 95.2).
  factory.register({
    channel: 'kg:relation:listForContact',
    schema: schemas.relation.listForContact,
    rateLimit: { maxRequests: 300, windowMs: 60000 },
    requires: requiresRelationshipService,
    handler: async (params, _event, _context, kgRelationshipService) => {
      return await kgRelationshipService.listPersonRelationsForContact(
        params.contact_id
      );
    },
  });

  // "I know them" (Story 95.3): a knows relation from the User to the contact.
  factory.register({
    channel: 'kg:relation:getKnownPersonally',
    schema: schemas.relation.getKnownPersonally,
    rateLimit: { maxRequests: 300, windowMs: 60000 },
    requires: requiresRelationshipService,
    handler: async (params, _event, _context, kgRelationshipService) => {
      return await kgRelationshipService.getKnownPersonally(params.contact_id);
    },
  });

  // On creates or reopens the marker; off ends it as of today's local date.
  factory.register({
    channel: 'kg:relation:setKnownPersonally',
    schema: schemas.relation.setKnownPersonally,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    requires: requiresRelationshipService,
    handler: async (params, _event, _context, kgRelationshipService) => {
      return await kgRelationshipService.setKnownPersonally(
        params.contact_id,
        params.known,
        todayLocalIsoDate()
      );
    },
  });

  // Relation Traverse
  factory.register({
    channel: 'kg:relation:traverse',
    schema: schemas.relation.traverse,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    requires: requiresRelationshipService,
    handler: async (params, _event, _context, kgRelationshipService) => {
      logger.debug('Traversing relations', params);
      return await kgRelationshipService.traverseRelations(
        params.entity_id,
        params.depth,
        params.relation_type as any,
        params.direction
      );
    },
  });

  // Network Analysis
  factory.register({
    channel: 'kg:relation:network',
    schema: schemas.relation.traverse, // Reuse traverse schema
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    requires: requiresRelationshipService,
    handler: async (params, _event, _context, kgRelationshipService) => {
      logger.debug('Analyzing network', params);
      const options = params.relation_types?.length
        ? { relationTypes: params.relation_types as string[] }
        : undefined;
      return await kgRelationshipService.getEntityNetwork(
        params.entity_id,
        params.depth,
        options
      );
    },
  });

  // Batch Get Relationships - Eliminates N+1 query problem
  factory.register({
    channel: 'kg:relation:getBatch',
    schema: schemas.relation.batchGet,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    requires: requiresRelationshipService,
    handler: async (params, _event, _context, kgRelationshipService) => {
      logger.debug('Getting batch relationships', {
        entityCount: params.entity_ids.length,
        relationTypes: params.relation_types,
      });
      return await kgRelationshipService.getBatchRelationships(
        params.entity_ids,
        params.relation_types
      );
    },
  });

  // Relation Query - Query relations with filters
  factory.register({
    channel: 'kg:relation:query',
    schema: schemas.relation.query,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    requires: requiresRelationshipService,
    handler: async (params, _event, _context, kgRelationshipService) => {
      logger.debug('Querying relations', params);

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

      return await kgRelationshipService.queryRelations({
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
    requires: requiresRelationshipService,
    handler: async (params, _event, _context, kgRelationshipService) => {
      logger.debug('Getting graph edges', {
        entityCount: params.entity_ids.length,
        limit: params.limit,
      });

      return await kgRelationshipService.getGraphEdges(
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
    requires: requiresRelationshipService,
    handler: async (params, _event, _context, kgRelationshipService) => {
      return await kgRelationshipService.employerAsOf(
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
    requires: requiresRelationshipService,
    handler: async (params, _event, _context, kgRelationshipService) => {
      return await kgRelationshipService.contactsAtCompany(
        params.company_id,
        params.date,
        params.period_end
      );
    },
  });

  // Onboarding graph pane (Story 93.2) — true totals plus capped contact,
  // organisation and current works_at rows. The pane refetches on every
  // kg:change (at most ~3 fetches a second), hence the 300/min budget.
  factory.register({
    channel: 'kg:relation:getOnboardingGraph',
    schema: schemas.relation.onboardingGraph,
    rateLimit: { maxRequests: 300, windowMs: 60000 },
    requires: requiresRelationshipService,
    handler: async (params, _event, _context, kgRelationshipService) => {
      return await kgRelationshipService.getOnboardingGraph(params.limit);
    },
  });

  logger.info('Relationship handlers registered with factory');
}

/** Today's date in the machine's local time zone, as `YYYY-MM-DD`. */
export function todayLocalIsoDate(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}
