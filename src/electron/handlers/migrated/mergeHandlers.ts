// SPDX-License-Identifier: EUPL-1.2
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { MergeHandlerServices } from './merge-services.types';
import { logger } from '../../../utils/logger';
import { broadcastKgChange } from '../utils/kgChangeBroadcast';
import {
  MergePreviewRequestSchema,
  MergeExecuteRequestSchema,
  MergeValidateRequestSchema,
  MergeUndoRequestSchema,
  MergeCanUndoRequestSchema,
  GetMergeHistoryRequestSchema,
  GetRecentMergesRequestSchema,
  CreateSnapshotRequestSchema,
  GetSnapshotsRequestSchema,
  RestoreFromSnapshotRequestSchema,
  type MergePreviewRequest,
  type MergeExecuteRequest,
  type MergeValidateRequest,
  type MergeUndoRequest,
  type MergeCanUndoRequest,
  type GetMergeHistoryRequest,
  type GetRecentMergesRequest,
  type CreateSnapshotRequest,
  type GetSnapshotsRequest,
  type RestoreFromSnapshotRequest,
} from '../../../../specs/002-dedup-merge-optimization/contracts/merge-operations.contract';

export function registerMergeHandlers(
  factory: IPCHandlerFactory,
  services: MergeHandlerServices
): void {
  // 1. PREVIEW - Preview merge operation before execution
  factory.register({
    channel: 'merge:preview',
    schema: MergePreviewRequestSchema,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params: MergePreviewRequest) => {
      logger.debug('Previewing merge operation', {
        source_entity_ids: params.source_entity_ids,
        field_selections: params.field_selections,
      });

      if (!services.duplicatesFacade) {
        logger.error(
          'DuplicatesFacade not initialized (merge namespace required)'
        );
        return {
          success: false,
          error: 'Entity merge service not available',
        };
      }

      try {
        // Convert field-level merge request to entity-level merge
        // Use first entity as primary, rest as duplicates
        const [primary_entity_id, ...duplicate_entity_ids] =
          params.source_entity_ids;

        const result = await services.duplicatesFacade?.merge.previewMerge({
          primary_entity_id,
          duplicate_entity_ids,
          merge_strategy: 'manual',
          merge_relations: true, // Always merge relations for preview
          custom_properties: params.field_selections,
        });

        logger.debug('Merge preview generated', {
          merged_properties: Object.keys(result.data?.merged_properties || {})
            .length,
          relation_count: result.data?.relation_count || 0,
        });

        // Adapt response format to match contract expectations
        return {
          success: result.success,
          data: result.data
            ? {
                merged_properties: result.data.merged_properties,
                conflicts: [], // No conflicts in entity-level merge
                has_conflicts: false,
                relationship_summary: {
                  total: result.data.relation_count,
                  to_merge: result.data.relation_count,
                },
              }
            : undefined,
          error: result.error,
        };
      } catch (error) {
        logger.error('Error previewing merge:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error ? error.message : 'Failed to preview merge',
        };
      }
    },
  });

  // 2. EXECUTE - Execute merge operation
  factory.register({
    channel: 'merge:execute',
    schema: MergeExecuteRequestSchema,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // Lower limit for expensive operation
    handler: async (params: MergeExecuteRequest, _event, context) => {
      logger.debug('Executing merge operation', {
        source_entity_ids: params.source_entity_ids,
        merged_by: context.userId,
        create_snapshot: true,
      });

      if (!services.duplicatesFacade) {
        logger.error(
          'DuplicatesFacade not initialized (merge namespace required)'
        );
        return {
          success: false,
          error: 'Entity merge service not available',
        };
      }

      try {
        // Convert field-level merge request to entity-level merge
        const [primary_entity_id, ...duplicate_entity_ids] =
          params.source_entity_ids;

        // Convert merge_strategy: 'auto'|'ai_assisted' -> 'properties'
        const mergeStrategy =
          params.merge_strategy === 'auto' ||
          params.merge_strategy === 'ai_assisted'
            ? 'properties'
            : params.merge_strategy || 'manual';

        const result = await services.duplicatesFacade?.merge.mergeEntities({
          primary_entity_id,
          duplicate_entity_ids,
          merge_strategy: mergeStrategy,
          merge_relations: true, // Always merge relations
          custom_properties: params.field_selections,
          user_id: context.userId,
        });

        logger.debug('Merge executed', {
          merged_entity_id: result.data?.merged_entity.id,
          merge_history_id: result.data?.merge_history_id,
          merged_count: result.data?.merged_count,
        });

        // Broadcast kg:change so the renderer's UnifiedDataFacade
        // invalidates its cache: the primary entity was updated with the
        // merged properties/relations, and each duplicate was soft
        // deleted. Without this the merged contact shows stale data and
        // the absorbed duplicates linger in live list views until reload.
        // The undo path already broadcasts symmetrically. Use the merged
        // entity's own type so Company merges refresh the right list (the
        // duplicates share the primary's type — merge requires it).
        if (result.success && result.data) {
          const entityType = result.data.merged_entity.type;
          broadcastKgChange({
            entityType,
            operation: 'updated',
            entityId: result.data.merged_entity.id,
          });
          for (const duplicateId of duplicate_entity_ids) {
            broadcastKgChange({
              entityType,
              operation: 'deleted',
              entityId: duplicateId,
            });
          }
        }

        // Adapt response format to match contract expectations
        return {
          success: result.success,
          data: result.data
            ? {
                target_entity_id: result.data.merged_entity.id,
                target_entity: result.data.merged_entity,
                merge_history_id: result.data.merge_history_id,
                snapshot_id: result.data.merge_history_id, // Use merge_history_id as snapshot reference
                merged_count: result.data.merged_count,
                transferred_relations: result.data.transferred_relations,
                warnings: result.data.warnings,
              }
            : undefined,
          error: result.error,
        };
      } catch (error) {
        logger.error('Error executing merge:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error ? error.message : 'Failed to execute merge',
        };
      }
    },
  });

  // 3. VALIDATE - Validate merge operation before execution
  factory.register({
    channel: 'merge:validate',
    schema: MergeValidateRequestSchema,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params: MergeValidateRequest) => {
      logger.debug('Validating merge operation', {
        source_entity_ids: params.source_entity_ids,
      });

      if (!services.duplicatesFacade) {
        logger.error(
          'DuplicatesFacade not initialized (merge namespace required)'
        );
        return {
          success: false,
          error: 'Entity merge service not available',
        };
      }

      if (!services.kgEntityService) {
        logger.error('KGEntityService not initialized');
        return {
          success: false,
          error: 'Entity service not available',
        };
      }

      try {
        // Validate by checking if all entities exist and are of the same type
        const errors: string[] = [];
        const warnings: string[] = [];
        let entityType: string | null = null;

        for (const entityId of params.source_entity_ids) {
          const entityResult =
            await services.kgEntityService.getEntity(entityId);
          if (!entityResult.success || !entityResult.data) {
            errors.push(`Entity ${entityId} not found`);
          } else {
            if (!entityType) {
              entityType = entityResult.data.type;
            } else if (entityResult.data.type !== entityType) {
              errors.push(
                `Entity ${entityId} has type ${entityResult.data.type}, expected ${entityType}`
              );
            }
          }
        }

        if (params.source_entity_ids.length < 2) {
          errors.push('At least 2 entities required for merge');
        }

        const is_valid = errors.length === 0;

        logger.debug('Merge validation complete', {
          is_valid,
          errors_count: errors.length,
          warnings_count: warnings.length,
        });

        return {
          success: true,
          data: {
            is_valid,
            errors,
            warnings,
          },
        };
      } catch (error) {
        logger.error('Error validating merge:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error ? error.message : 'Failed to validate merge',
        };
      }
    },
  });

  // 4. UNDO - Undo a previous merge operation
  factory.register({
    channel: 'merge:undo',
    schema: MergeUndoRequestSchema,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // Lower limit for expensive operation
    handler: async (params: MergeUndoRequest, _event, context) => {
      logger.debug('Undoing merge operation', {
        merge_history_id: params.merge_history_id,
        undone_by: context.userId,
      });

      if (!services.duplicatesFacade) {
        logger.error(
          'DuplicatesFacade not initialized (merge namespace required)'
        );
        return {
          success: false,
          error: 'Entity merge service not available',
        };
      }

      try {
        const result = await services.duplicatesFacade?.merge.undoMerge(
          params.merge_history_id,
          context.userId || 'system',
          params.reason
        );

        logger.debug('Merge undone', {
          restored_entity_ids: result.data?.restored_entities?.length || 0,
        });

        // Broadcast kg:change for each restored/reverted contact so the
        // renderer's UnifiedDataFacade subscription invalidates its cache
        // and any live list views (Contacts page, etc.) refetch. Without
        // this the user sees stale post-merge data until they navigate to
        // a different route and back. List-query subscriptions only need
        // entityType to match; per-id subscriptions also key on entityId.
        if (result.success && result.data) {
          for (const entity of result.data.restored_entities ?? []) {
            broadcastKgChange({
              entityType: 'Contact',
              operation: 'created',
              entityId: entity.id,
            });
          }
          if (result.data.deleted_entity_id) {
            broadcastKgChange({
              entityType: 'Contact',
              operation: 'updated',
              entityId: result.data.deleted_entity_id,
            });
          }
        }

        return result;
      } catch (error) {
        logger.error('Error undoing merge:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error ? error.message : 'Failed to undo merge',
        };
      }
    },
  });

  // 5. CAN_UNDO - Check if merge can be undone
  factory.register({
    channel: 'merge:can-undo',
    schema: MergeCanUndoRequestSchema,
    rateLimit: { maxRequests: 200, windowMs: 60000 }, // Higher limit for read operation
    handler: async (params: MergeCanUndoRequest) => {
      logger.debug('Checking if merge can be undone', {
        merge_history_id: params.merge_history_id,
      });

      if (!services.duplicatesFacade) {
        logger.error(
          'DuplicatesFacade not initialized (merge namespace required)'
        );
        return {
          success: false,
          error: 'Entity merge service not available',
        };
      }

      try {
        const result = await services.duplicatesFacade?.merge.canUndoMerge(
          params.merge_history_id
        );

        logger.debug('Can undo check complete', {
          merge_history_id: params.merge_history_id,
          can_undo: result.data?.can_undo,
        });

        return result;
      } catch (error) {
        logger.error('Error checking undo status:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to check undo status',
        };
      }
    },
  });

  // 6. GET_HISTORY - Get merge history for an entity
  factory.register({
    channel: 'merge:get-history',
    schema: GetMergeHistoryRequestSchema,
    rateLimit: { maxRequests: 200, windowMs: 60000 }, // Higher limit for read operation
    handler: async (params: GetMergeHistoryRequest) => {
      logger.debug('Getting merge history', {
        entity_id: params.entity_id,
      });

      if (!services.duplicatesFacade) {
        logger.error(
          'DuplicatesFacade not initialized (merge namespace required)'
        );
        return {
          success: false,
          error: 'Entity merge service not available',
        };
      }

      try {
        const result = await services.duplicatesFacade?.merge.getMergeHistory({
          entityId: params.entity_id,
          limit: params.limit,
          offset: params.offset,
        });

        logger.debug('Merge history retrieved', {
          entity_id: params.entity_id,
          count: result.data?.history?.length || 0,
        });

        return result;
      } catch (error) {
        logger.error('Error getting merge history:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to get merge history',
        };
      }
    },
  });

  // 7. GET_RECENT - Get recent merge operations
  factory.register({
    channel: 'merge:get-recent',
    schema: GetRecentMergesRequestSchema,
    rateLimit: { maxRequests: 200, windowMs: 60000 }, // Higher limit for read operation
    handler: async (params: GetRecentMergesRequest) => {
      logger.debug('Getting recent merges', {
        limit: params.limit,
      });

      if (!services.duplicatesFacade) {
        logger.error(
          'DuplicatesFacade not initialized (merge namespace required)'
        );
        return {
          success: false,
          error: 'Entity merge service not available',
        };
      }

      try {
        const result = await services.duplicatesFacade?.merge.getRecentMerges(
          params.limit
        );

        logger.debug('Recent merges retrieved', {
          count: result.data?.length || 0,
        });

        // Wrap in expected format
        return {
          success: result.success,
          data: result.data ? { merges: result.data } : undefined,
          error: result.error,
        };
      } catch (error) {
        logger.error('Error getting recent merges:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to get recent merges',
        };
      }
    },
  });

  // 8. CREATE_SNAPSHOT - Create snapshot of entity state
  factory.register({
    channel: 'merge:create-snapshot',
    schema: CreateSnapshotRequestSchema,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params: CreateSnapshotRequest) => {
      logger.debug('Creating entity snapshot', {
        entity_id: params.entity_id,
        snapshot_reason: params.reason,
      });

      // NOTE: createSnapshot not implemented in EntityMergeService public API
      // ContactSnapshotRepository has create() but not exposed through service
      // Snapshots are created internally during merge operations
      logger.warn(
        'createSnapshot not exposed in public API, operation not supported'
      );

      return {
        success: false,
        error:
          'Manual snapshot creation not supported - snapshots are created automatically during merge operations',
      };
    },
  });

  // 9. GET_SNAPSHOTS - Get snapshots for an entity
  factory.register({
    channel: 'merge:get-snapshots',
    schema: GetSnapshotsRequestSchema,
    rateLimit: { maxRequests: 200, windowMs: 60000 }, // Higher limit for read operation
    handler: async (params: GetSnapshotsRequest) => {
      logger.debug('Getting entity snapshots', {
        entity_id: params.entity_id,
      });

      // NOTE: getSnapshots not implemented in EntityMergeService
      // ContactSnapshotRepository has findByEntityId/findByMergeHistoryId but not exposed
      // Return empty snapshots until method is implemented
      logger.warn('getSnapshots not implemented, returning empty snapshots');

      return {
        success: true,
        data: {
          snapshots: [],
        },
      };
    },
  });

  // 10. RESTORE_FROM_SNAPSHOT - Restore entity from snapshot
  factory.register({
    channel: 'merge:restore-from-snapshot',
    schema: RestoreFromSnapshotRequestSchema,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // Lower limit for expensive operation
    handler: async (params: RestoreFromSnapshotRequest) => {
      logger.debug('Restoring entity from snapshot', {
        snapshot_id: params.snapshot_id,
        create_backup: params.create_backup,
      });

      // NOTE: restoreFromSnapshot not implemented in EntityMergeService public API
      // Snapshot restoration happens through undoMerge() instead
      // ContactSnapshotRepository has methods but not exposed through service
      logger.warn(
        'restoreFromSnapshot not exposed in public API, use undoMerge instead'
      );

      return {
        success: false,
        error:
          'Direct snapshot restoration not supported - use merge undo functionality instead',
      };
    },
  });

  logger.info('Merge handlers registered successfully');
}
