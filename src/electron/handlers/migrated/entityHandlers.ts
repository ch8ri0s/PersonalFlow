// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity IPC Handlers using Factory Pattern
 * Migrated from unifiedHandlers.ts with Zod validation
 */
import { randomUUID } from 'node:crypto';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { EntityHandlerServices } from './entity-services.types';
import { schemas, validateUpdateDataByType } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { isCompany, isContact } from '../../../services/kg/entityType';
import { writeManualEditSourceRecord } from '../../../services/kg/workflows/contactWorkflow/manualEditSourceRecordTap';

/**
 * Best-effort tap: record a `manual` source-record row for a Contact after
 * a successful `kg:entity:update` (Story 52.1 Phase B), then refresh
 * field provenance (Story 52.5 Phase B). Never throws — a raw-layer
 * hiccup must never break the update return path (AC6).
 */
function writeManualSourceRecord(
  services: EntityHandlerServices,
  entity: { type: string },
  entityId: string,
  updateData: unknown
): void {
  if (!isContact(entity)) return;
  writeManualEditSourceRecord(
    services,
    entityId,
    updateData,
    'kg:entity:update'
  );
}

export function registerEntityHandlers(
  factory: IPCHandlerFactory,
  services: EntityHandlerServices
): void {
  const requiresEntityService = {
    service: () => services.kgEntityService,
    error: 'Entity service not available',
  };

  // Entity Create
  factory.register({
    channel: 'kg:entity:create',
    schema: schemas.entity.create,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    requires: requiresEntityService,
    handler: async (params, _event, _context, kgEntityService) => {
      logger.debug('Creating entity', { type: params.type });

      // kg:change is announced by the entity service itself (AD-28).
      return await kgEntityService.createEntity(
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
    requires: requiresEntityService,
    handler: async (params, _event, _context, kgEntityService) => {
      logger.debug('Creating entity with duplicate check', {
        type: params.type,
        skipCheck: params.options?.skip_duplicate_check,
      });

      return await kgEntityService.createEntityWithDuplicateCheck(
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
    requires: requiresEntityService,
    handler: async (params, _event, _context, kgEntityService) => {
      logger.debug('Getting entity', { id: params.id });

      const result = await kgEntityService.getEntity(params.id);

      // Transform Contact/Company entities to frontend-ready shapes
      if (result.success && result.data && services.entityProjectionService) {
        if (isContact(result.data)) {
          return {
            ...result,
            data: await services.entityProjectionService.projectContact(
              result.data
            ),
          };
        }
        if (isCompany(result.data)) {
          return {
            ...result,
            data: await services.entityProjectionService.projectCompany(
              result.data
            ),
          };
        }
      }

      return result;
    },
  });

  // Entity Mark Verified (Story 55.1) — stamp last_verified_at without a
  // field change. Reuses the already-whitelisted `kg:entity:` prefix.
  factory.register({
    channel: 'kg:entity:markVerified',
    schema: schemas.entity.markVerified,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    requires: requiresEntityService,
    handler: async (params, _event, _context, kgEntityService) => {
      // The service announces the freshness change (AD-28), only on success.
      return await kgEntityService.markVerified(params.id);
    },
  });

  // Entity Update
  factory.register({
    channel: 'kg:entity:update',
    schema: schemas.entity.update,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    requires: requiresEntityService,
    handler: async (params, _event, _context, kgEntityService) => {
      logger.debug('Updating entity', { id: params.id });

      // Resolve entity type from DB for authoritative validation
      const entityResult = await kgEntityService.getEntity(params.id);
      if (!entityResult.success || !entityResult.data) {
        return {
          success: false,
          error: 'Entity not found',
          code: 'NOT_FOUND',
        };
      }

      // Apply type-specific validation
      const validation = validateUpdateDataByType(
        entityResult.data.type,
        params.data
      );
      if (!validation.success) {
        return {
          success: false,
          error: `Validation error: ${validation.error}`,
          code: 'VALIDATION_ERROR',
        };
      }

      // Story 40.2: an IPC edit is a user edit in the field_update log.
      const updateResult = await kgEntityService.updateEntity(
        params.id,
        params.data,
        { source: 'user' }
      );
      if (updateResult.success) {
        // Optional audit observation (P10 — Story 44.2 deferred-work).
        // Callers attach `params.observation` to record a structured
        // audit trail alongside the update. The service's kg:change is
        // flushed at the end of the tick, after this synchronous write, so
        // the renderer's refetch sees a coherent state. Failure logs at
        // warn but never breaks
        // the update return path — the caller's mutation already
        // committed.
        if (params.observation && services.observationRepository) {
          try {
            services.observationRepository.create({
              id: randomUUID(),
              entity_id: params.id,
              observation_type: params.observation.type,
              category: params.observation.category ?? 'integration',
              content: params.observation.content,
              properties: params.observation.properties ?? {},
              confidence: 1,
              source: params.observation.source,
            });
          } catch (error) {
            logger.warn('kg:entity:update: observation write failed', {
              entityId: params.id,
              observationType: params.observation.type,
              error: (error as Error).message,
            });
          }
        }
        // Story 52.1 Phase B — raw source-record tap. A manual field edit
        // on a Contact records a `manual` connector row in the raw
        // source-record layer, mirroring the observation write above.
        writeManualSourceRecord(
          services,
          entityResult.data,
          params.id,
          params.data
        );
      }
      return updateResult;
    },
  });

  // Entity Delete
  factory.register({
    channel: 'kg:entity:delete',
    schema: schemas.entity.delete,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute
    requires: requiresEntityService,
    handler: async (params, _event, _context, kgEntityService) => {
      logger.debug('Deleting entity', { id: params.id });

      // The service reads the type before the soft-delete and announces
      // the deletion itself (AD-28); the handler only delegates, so the
      // service's own error code reaches the caller unchanged.
      return await kgEntityService.deleteEntity(params.id);
    },
  });

  // Entity Get Cascade Impact - For delete confirmation dialog
  factory.register({
    channel: 'kg:entity:getCascadeImpact',
    schema: schemas.entity.getCascadeImpact,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    requires: requiresEntityService,
    handler: async (params, _event, _context, kgEntityService) => {
      logger.debug('Getting cascade impact for entity', { id: params.id });

      return await kgEntityService.getCascadeImpact(params.id);
    },
  });

  // Entity Restore - For undo delete functionality
  factory.register({
    channel: 'kg:entity:restore',
    schema: schemas.entity.restore,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    requires: requiresEntityService,
    handler: async (params, _event, _context, kgEntityService) => {
      logger.debug('Restoring entity', {
        id: params.id,
        deleted_at: params.deleted_at,
      });

      return await kgEntityService.restoreEntity(params.id, params.deleted_at);
    },
  });

  // Entity Search
  factory.register({
    channel: 'kg:entity:search',
    schema: schemas.entity.search,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    requires: requiresEntityService,
    handler: async (params, _event, _context, kgEntityService) => {
      logger.debug('Searching entities', params);

      const result = await kgEntityService.searchEntities(params);

      // Transform Contact and Company entities to frontend-ready shapes
      if (
        result.success &&
        result.data?.entities &&
        services.entityProjectionService
      ) {
        const transformedEntities =
          await services.entityProjectionService.projectMixed(
            result.data.entities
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
    requires: requiresEntityService,
    handler: async (params, _event, _context, kgEntityService) => {
      logger.debug('Getting batch entities', {
        count: params.ids.length,
      });

      const result = await kgEntityService.getEntitiesByIds(params.ids);

      // Transform Contact and Company entities to frontend-ready shapes
      if (result.success && result.data && services.entityProjectionService) {
        const transformedEntities =
          await services.entityProjectionService.projectMixed(result.data);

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
    requires: requiresEntityService,
    handler: async (params, _event, _context, kgEntityService) => {
      logger.debug('Querying entities', params);

      const result = await kgEntityService.queryEntities(params);

      // Transform Contact and Company entities to frontend-ready shapes
      if (
        result.success &&
        result.data?.entities &&
        services.entityProjectionService
      ) {
        const transformedEntities =
          await services.entityProjectionService.projectMixed(
            result.data.entities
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
    requires: requiresEntityService,
    handler: async (params, _event, _context, kgEntityService) => {
      logger.debug('Getting entity navigation', {
        current_id: params.current_id,
        type: params.type,
      });

      return await kgEntityService.getEntityNavigation(
        params.current_id,
        params.type as any
      );
    },
  });

  logger.info('Entity handlers registered with factory');
}
