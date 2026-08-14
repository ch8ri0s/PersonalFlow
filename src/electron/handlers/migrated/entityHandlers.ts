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
import { broadcastKgChange } from '../utils/kgChangeBroadcast';
import { buildManualSourceRecordInput } from '../../../services/kg/workflows/contactWorkflow/sourceRecordTap';

/**
 * Best-effort tap: record `entity_field_provenance` rows for a Contact
 * after its raw `manual` source record was just written (Story 52.5 Phase
 * B, AC4/AC5). Computes the golden view from the entity's full
 * `contact_source_records` set so the displayed value and its provenance
 * row can never disagree. Never throws — swallows all errors so a
 * provenance-write hiccup never breaks the update return path.
 */
function writeFieldProvenance(
  services: EntityHandlerServices,
  entityId: string,
  existingProperties: Record<string, unknown>
): void {
  if (!services.fieldProvenanceRepository || !services.survivorshipService)
    return;
  try {
    const records =
      services.contactSourceRecordRepository?.getByEntity(entityId) ?? [];
    // Include pins so a pinned field's provenance names the pinned source, not
    // the un-pinned winner the read overlay would override (Story 52.5 review,
    // AC4).
    const pins = services.fieldPinRepository?.getByEntity(entityId) ?? [];
    const { provenance } = services.survivorshipService.computeGoldenView(
      entityId,
      records,
      { existingProperties, pins }
    );
    services.fieldProvenanceRepository.upsertBatch(
      entityId,
      provenance.map((p) => ({
        field: p.field,
        source: p.source,
        confidence: p.confidence,
        set_at: p.setAt,
      }))
    );
  } catch (error) {
    logger.warn('kg:entity:update: field provenance write failed', {
      entityId,
      error: (error as Error).message,
    });
  }
}

/**
 * Best-effort tap: record a `manual` source-record row for a Contact after
 * a successful `kg:entity:update` (Story 52.1 Phase B), then delegate to
 * `writeFieldProvenance` (Story 52.5 Phase B) so the raw record and its
 * provenance rows are decided together. Never throws — a source-record
 * write failure must never break the update return path (AC6: zero read
 * regression). When the source-record write itself fails, the provenance
 * write is skipped entirely — there's nothing new to compute provenance
 * from. Extracted to a module-level function to keep the
 * `kg:entity:update` handler's cognitive complexity in bounds.
 */
function writeManualSourceRecord(
  services: EntityHandlerServices,
  entity: { type: string },
  entityId: string,
  updateData: unknown
): void {
  if (!isContact(entity) || !services.contactSourceRecordRepository) return;
  let mergedPayload: Record<string, unknown>;
  try {
    // Accumulate rather than replace: a single-field manual edit must not wipe
    // fields the user set in an earlier edit. Shallow-merge the patch onto the
    // existing manual payload (an explicit null in the patch still clears a
    // field). The manual record is 52.5 survivorship's source of truth for the
    // `manual` tier, so it must hold every manually-set value. (52.1 review)
    const existing =
      services.contactSourceRecordRepository.getByConnectorRemoteId(
        'manual',
        entityId
      );
    const existingPayload =
      existing?.payload && typeof existing.payload === 'object'
        ? (existing.payload as Record<string, unknown>)
        : {};
    const patch =
      updateData && typeof updateData === 'object'
        ? (updateData as Record<string, unknown>)
        : {};
    mergedPayload = { ...existingPayload, ...patch };

    const sourceRecord = buildManualSourceRecordInput(
      entityId,
      mergedPayload,
      Date.now()
    );
    services.contactSourceRecordRepository.upsert(sourceRecord, 'manual');
  } catch (error) {
    logger.warn('kg:entity:update: source record write failed', {
      entityId,
      error: (error as Error).message,
    });
    return;
  }
  writeFieldProvenance(services, entityId, mergedPayload);
}

export function registerEntityHandlers(
  factory: IPCHandlerFactory,
  services: EntityHandlerServices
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

      const result = await services.kgEntityService.createEntity(
        params.type as any,
        params.data
      );
      // System-wide kg:change emit — live list views (contact list,
      // dashboard, graph) refresh without each caller wiring its own
      // post-mutation broadcast.
      if (result.success && result.data?.id) {
        broadcastKgChange({
          entityType: params.type,
          operation: 'created',
          entityId: result.data.id,
        });
      }
      return result;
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
        skipCheck: params.options?.skip_duplicate_check,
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
    handler: async (params) => {
      if (!services.kgEntityService) {
        return {
          success: false,
          error: 'Entity service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      const result = await services.kgEntityService.markVerified(params.id);

      // Broadcast so open list/detail views refresh the freshness state.
      // Only on success — a not-found must not masquerade as a change.
      if (result.success) {
        broadcastKgChange({
          entityType: 'Contact',
          operation: 'updated',
          entityId: params.id,
        });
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

      // Resolve entity type from DB for authoritative validation
      const entityResult = await services.kgEntityService.getEntity(params.id);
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

      const updateResult = await services.kgEntityService.updateEntity(
        params.id,
        params.data
      );
      if (updateResult.success) {
        // Optional audit observation (P10 — Story 44.2 deferred-work).
        // Callers attach `params.observation` to record a structured
        // audit trail alongside the update. Write happens BEFORE the
        // kg:change broadcast so the renderer's cache invalidation
        // sees a coherent state. Failure logs at warn but never breaks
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
        // source-record layer. Write happens BEFORE the kg:change
        // broadcast, mirroring the observation write above.
        writeManualSourceRecord(
          services,
          entityResult.data,
          params.id,
          params.data
        );
        // System-wide kg:change emit (Story 44.2 deferred-work P1).
        // entityResult.data.type carries the canonical PascalCase form;
        // the helper lowercases for the renderer cache contract.
        broadcastKgChange({
          entityType: entityResult.data.type,
          operation: 'updated',
          entityId: params.id,
        });
      }
      return updateResult;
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

      // Resolve the type BEFORE delete so the broadcast payload still
      // carries the entityType after the row is soft-deleted. Optional-
      // chained at the METHOD call (`getEntity?.(...)`) so a partial
      // mock that only stubs `deleteEntity` silently skips the broadcast
      // rather than throwing TypeError: getEntity is not a function —
      // which `safeExecute` would then wrap as `code: 'INTERNAL_ERROR'`
      // and swallow the service's real error code (regression caught by
      // `tests/unit/handlers/error-scenarios.test.ts` "should handle
      // unauthorized access attempts" expecting `code: 401`).
      const beforeDelete = await services.kgEntityService.getEntity?.(
        params.id
      );
      const entityType = beforeDelete?.success
        ? (beforeDelete.data?.type ?? null)
        : null;

      const deleteResult = await services.kgEntityService.deleteEntity(
        params.id
      );
      if (deleteResult.success && entityType) {
        broadcastKgChange({
          entityType,
          operation: 'deleted',
          entityId: params.id,
        });
      }
      return deleteResult;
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
        deleted_at: params.deleted_at,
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
        params.deleted_at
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
    handler: async (params) => {
      logger.debug('Getting entity navigation', {
        current_id: params.current_id,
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
        params.current_id,
        params.type as any
      );
    },
  });

  logger.info('Entity handlers registered with factory');
}
