// SPDX-License-Identifier: EUPL-1.2
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { DuplicateHandlerServices } from './duplicate-services.types';
import { logger } from '../../../utils/logger';
import { isCompany, isContact } from '../../../services/kg/entityType';
import { FieldPinRepository } from '../../../repositories/FieldPinRepository';
import {
  beginDedupJob,
  endDedupJob,
  cancelDedupJobs,
} from './dedupJobControllers';
import {
  FindAllDuplicatesRequestSchema,
  FindAllDuplicatesResponseSchema,
  FindDuplicatesForEntityRequestSchema,
  GetDuplicateGroupsRequestSchema,
  GetDuplicateGroupRequestSchema,
  CreateBatchRequestSchema,
  GetBatchQueueRequestSchema,
  MarkReviewedRequestSchema,
  DismissDuplicateRequestSchema,
  CreateManualGroupRequestSchema,
  PinFieldRequestSchema,
  UnpinFieldRequestSchema,
  RunHistoricalSweepRequestSchema,
  CancelDuplicateScanRequestSchema,
  type FindAllDuplicatesRequest,
  type FindDuplicatesForEntityRequest,
  type GetDuplicateGroupsRequest,
  type GetDuplicateGroupRequest,
  type CreateBatchRequest,
  type GetBatchQueueRequest,
  type MarkReviewedRequest,
  type DismissDuplicateRequest,
  type CreateManualGroupRequest,
  type PinFieldRequest,
  type UnpinFieldRequest,
} from '../../../../specs/002-dedup-merge-optimization/contracts/duplicate-detection.contract';

export function registerDuplicateHandlers(
  factory: IPCHandlerFactory,
  services: DuplicateHandlerServices
): void {
  const pinRepo = (): FieldPinRepository | null =>
    services.fieldPinRepository ??
    (services.db ? new FieldPinRepository(services.db) : null);

  // 1. FIND_ALL - Find all duplicates with detection
  factory.register({
    channel: 'duplicate:find-all',
    schema: FindAllDuplicatesRequestSchema,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // Lower limit for expensive operation
    handler: async (params: FindAllDuplicatesRequest) => {
      // Default to 'Contact' if entity_type not provided
      const entityType = params.entity_type ?? 'Contact';

      logger.debug('Finding all duplicates', {
        entity_type: entityType,
        threshold: params.options?.threshold,
      });

      if (!services.duplicatesFacade) {
        logger.error(
          'DuplicatesFacade not initialized (review namespace required)'
        );
        return {
          success: false,
          error: 'Duplicate review service not available',
        };
      }

      // PERF-02: cancel-scan aborts this between pipeline stages.
      const abortController = await beginDedupJob('find_all');

      try {
        const result = await services.duplicatesFacade?.review.detectDuplicates(
          {
            entity_type: entityType,
            // No literal default — when the caller omits a threshold it flows
            // through as undefined so DeduplicationConfig is the single source
            // of truth (Story 52.4 review; was a divergent 0.85).
            threshold: params.options?.threshold,
            // detection_method is hardcoded — DuplicateReviewService runs the
            // rules-based pipeline regardless. The value only tags the row.
            // Vector detection is on a separate IPC (duplicate:run-scan).
            detection_method: 'fuzzy',
            create_groups: params.options?.create_groups ?? true,
            signal: abortController.signal,
          }
        );

        // Development-mode contract validation
        if (process.env.NODE_ENV === 'development') {
          const validation = FindAllDuplicatesResponseSchema.safeParse(result);
          if (!validation.success) {
            logger.error('Response contract violation in duplicate:find-all', {
              errors: validation.error.issues,
              result,
            });
          }
        }

        logger.debug('Found duplicates', {
          total_groups: result.data?.total_groups,
          total_entities_affected: result.data?.total_entities_affected,
          detection_time_ms: result.data?.detection_time_ms,
        });

        return result;
      } catch (error) {
        logger.error('Error finding duplicates:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to find duplicates',
        };
      } finally {
        endDedupJob('find_all', abortController);
      }
    },
  });

  // 2. FIND_FOR_ENTITY - Find duplicates for a specific entity
  factory.register({
    channel: 'duplicate:find-for-entity',
    schema: FindDuplicatesForEntityRequestSchema,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params: FindDuplicatesForEntityRequest) => {
      logger.debug('Finding duplicates for entity', {
        entity_id: params.entity_id,
        threshold: params.options?.threshold,
      });

      if (!services.duplicatesFacade) {
        logger.error(
          'DuplicatesFacade not initialized (review namespace required)'
        );
        return {
          success: false,
          error: 'Duplicate review service not available',
        };
      }

      try {
        // First get the entity to determine its type
        const entityResult = await services.kgEntityService?.getEntity(
          params.entity_id
        );
        if (!entityResult?.success || !entityResult.data) {
          return {
            success: false,
            error: `Entity not found: ${params.entity_id}`,
          };
        }

        // Validate entity type is supported
        if (!isContact(entityResult.data) && !isCompany(entityResult.data)) {
          return {
            success: false,
            error: `Entity type ${entityResult.data.type} not supported for duplicate detection`,
          };
        }

        // Detect duplicates for the entity type. detection_method is
        // hardcoded — see find-all handler comment above.
        const detectResult =
          await services.duplicatesFacade?.review.detectDuplicates({
            entity_type: entityResult.data.type,
            // No literal default — see find-all handler above (Story 52.4
            // review; was a divergent 0.8).
            threshold: params.options?.threshold,
            detection_method: 'fuzzy',
            create_groups: false, // Don't create groups, just detect
          });

        if (!detectResult.success || !detectResult.data) {
          return detectResult;
        }

        // Filter results to only include groups containing the target entity
        // We need to check the duplicate_group_members table since DuplicateGroup doesn't have members
        const filteredGroups: typeof detectResult.data.duplicate_groups = [];
        let totalEntities = 0;

        for (const group of detectResult.data.duplicate_groups) {
          // Access the repository through the service (DuplicateReviewService has access to DuplicateGroupRepository)
          // Since we don't have direct repository access here, we use getGroupDetails which hydrates members
          const detailsResult =
            await services.duplicatesFacade?.review.getGroupDetails(group.id);

          if (detailsResult?.success && detailsResult.data?.members) {
            const hasTargetEntity = detailsResult.data.members.some(
              (m) => m.entity_id === params.entity_id
            );

            if (hasTargetEntity) {
              filteredGroups.push(group);
              totalEntities += detailsResult.data.members.length;
            }
          }
        }

        logger.debug('Found duplicates for entity', {
          entity_id: params.entity_id,
          groups_found: filteredGroups.length,
        });

        return {
          success: true,
          data: {
            duplicate_groups: filteredGroups,
            total_groups: filteredGroups.length,
            total_entities_affected: totalEntities,
            detection_time_ms: detectResult.data.detection_time_ms,
          },
        };
      } catch (error) {
        logger.error('Error finding duplicates for entity:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to find duplicates for entity',
        };
      }
    },
  });

  // 3. GET_GROUPS - Get duplicate groups with filtering
  factory.register({
    channel: 'duplicate:get-groups',
    schema: GetDuplicateGroupsRequestSchema,
    rateLimit: { maxRequests: 200, windowMs: 60000 }, // Higher limit for read operation
    handler: async (params: GetDuplicateGroupsRequest) => {
      logger.debug('Getting duplicate groups', { filters: params.filters });

      if (!services.duplicatesFacade) {
        logger.error(
          'DuplicatesFacade not initialized (review namespace required)'
        );
        return {
          success: false,
          error: 'Duplicate review service not available',
        };
      }

      try {
        const result =
          await services.duplicatesFacade?.review.getDuplicateGroups(
            params.filters,
            {
              includeMembers: params.include_members ?? true,
              limit: params.pagination?.limit ?? 50,
              offset: params.pagination?.offset ?? 0,
            }
          );

        if (!result.success || !result.data) {
          return result;
        }

        logger.debug('Retrieved duplicate groups', {
          total_count: result.data.total_count,
          groups_returned: result.data.groups.length,
          has_more: result.data.has_more,
          filters: params.filters,
          pagination: params.pagination,
          include_members: params.include_members,
        });

        return result;
      } catch (error) {
        logger.error('Error getting duplicate groups:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to get duplicate groups',
        };
      }
    },
  });

  // 4. GET_GROUP - Get single duplicate group details
  factory.register({
    channel: 'duplicate:get-group',
    schema: GetDuplicateGroupRequestSchema,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async (params: GetDuplicateGroupRequest) => {
      logger.debug('Getting duplicate group details', {
        group_id: params.group_id,
      });

      if (!services.duplicatesFacade) {
        logger.error(
          'DuplicatesFacade not initialized (review namespace required)'
        );
        return {
          success: false,
          error: 'Duplicate review service not available',
        };
      }

      try {
        const result = await services.duplicatesFacade?.review.getGroupDetails(
          params.group_id
        );

        logger.debug('Retrieved group details', {
          group_id: params.group_id,
          entity_count: result.data?.members?.length,
        });

        return result;
      } catch (error) {
        logger.error('Error getting group details:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to get group details',
        };
      }
    },
  });

  // 4b. CREATE_MANUAL_GROUP - Create a duplicate group from user-selected
  // entities (manual merge from the contacts/companies tables)
  factory.register({
    channel: 'duplicate:create-manual-group',
    schema: CreateManualGroupRequestSchema,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async (params: CreateManualGroupRequest) => {
      logger.debug('Creating manual duplicate group', {
        entity_count: params.entity_ids.length,
        entity_type: params.entity_type,
      });

      if (!services.duplicatesFacade) {
        logger.error(
          'DuplicatesFacade not initialized (review namespace required)'
        );
        return {
          success: false,
          error: 'Duplicate review service not available',
        };
      }

      try {
        const result =
          await services.duplicatesFacade?.review.createManualGroup(
            params.entity_ids,
            params.entity_type
          );

        logger.debug('Manual duplicate group created', {
          group_id: result.data?.id,
          success: result.success,
        });

        return result;
      } catch (error) {
        logger.error('Error creating manual duplicate group:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to create manual duplicate group',
        };
      }
    },
  });

  // 5. CREATE_BATCH - Create batch from existing duplicate groups
  factory.register({
    channel: 'duplicate:create-batch',
    schema: CreateBatchRequestSchema,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // Low limit for batch creation
    handler: async (params: CreateBatchRequest) => {
      logger.debug('Creating batch from duplicate groups', {
        group_count: params.group_ids.length,
        batch_name: params.batch_name,
      });

      if (!services.duplicatesFacade) {
        logger.error(
          'DuplicatesFacade not initialized (review namespace required)'
        );
        return {
          success: false,
          error: 'Duplicate review service not available',
        };
      }

      // NOTE: Creating batches from existing groups not implemented in DuplicateReviewService
      // The service only has createBatchSession() which runs detection automatically
      // No public API to associate existing groups with a batch_id
      // DuplicateGroupRepository.update() is private and not exposed through service
      logger.warn(
        'Creating batches from existing groups not supported, use createBatchSession instead'
      );

      return {
        success: false,
        error:
          'Creating batches from existing groups not supported - use duplicate detection to create batch sessions automatically',
      };
    },
  });

  // 6. GET_BATCH_QUEUE - Get batch processing queue
  factory.register({
    channel: 'duplicate:get-batch-queue',
    schema: GetBatchQueueRequestSchema,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async (params: GetBatchQueueRequest) => {
      logger.debug('Getting batch queue', {
        batch_id: params.batch_id,
        order_by: params.order_by,
        direction: params.direction,
      });

      if (!services.duplicatesFacade) {
        logger.error(
          'DuplicatesFacade not initialized (review namespace required)'
        );
        return {
          success: false,
          error: 'Duplicate review service not available',
        };
      }

      try {
        const result = await services.duplicatesFacade?.review.getBatchQueue(
          params.batch_id
        );

        if (!result.success || !result.data) {
          return result;
        }

        // Sort the results according to the requested order
        const sortedGroups = [...result.data].sort((a, b) => {
          const aVal =
            params.order_by === 'confidence'
              ? a.confidence_score
              : new Date(a.created_at).getTime();
          const bVal =
            params.order_by === 'confidence'
              ? b.confidence_score
              : new Date(b.created_at).getTime();

          return params.direction === 'asc' ? aVal - bVal : bVal - aVal;
        });

        logger.debug('Retrieved batch queue', {
          batch_id: params.batch_id,
          queue_length: sortedGroups.length,
        });

        // Return just the sorted array to match ServiceResult<DuplicateGroup[]> type
        return {
          success: true,
          data: sortedGroups,
        };
      } catch (error) {
        logger.error('Error getting batch queue:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to get batch queue',
        };
      }
    },
  });

  // 7. MARK_REVIEWED - Mark group as reviewed with decision
  factory.register({
    channel: 'duplicate:mark-reviewed',
    schema: MarkReviewedRequestSchema,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params: MarkReviewedRequest, _event, context) => {
      logger.debug('Marking group as reviewed', {
        group_id: params.group_id,
        decision: params.decision,
        reviewed_by: context.userId,
      });

      if (!services.duplicatesFacade) {
        logger.error(
          'DuplicatesFacade not initialized (review namespace required)'
        );
        return {
          success: false,
          error: 'Duplicate review service not available',
        };
      }

      try {
        const result = await services.duplicatesFacade?.review.markAsReviewed(
          params.group_id,
          params.decision,
          context.userId || 'system',
          params.notes
        );

        logger.debug('Marked group as reviewed', {
          group_id: params.group_id,
          success: result.success,
        });

        return result;
      } catch (error) {
        logger.error('Error marking group as reviewed:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to mark group as reviewed',
        };
      }
    },
  });

  // 8. DISMISS - Dismiss duplicate group
  factory.register({
    channel: 'duplicate:dismiss',
    schema: DismissDuplicateRequestSchema,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params: DismissDuplicateRequest, _event, context) => {
      logger.debug('Dismissing duplicate group', {
        group_id: params.group_id,
        reason: params.reason,
        dismissed_by: context.userId,
      });

      if (!services.duplicatesFacade) {
        logger.error(
          'DuplicatesFacade not initialized (review namespace required)'
        );
        return {
          success: false,
          error: 'Duplicate review service not available',
        };
      }

      try {
        const result = await services.duplicatesFacade?.review.dismissGroup(
          params.group_id,
          context.userId || 'system',
          params.reason
        );

        logger.debug('Dismissed duplicate group', {
          group_id: params.group_id,
          success: result.success,
        });

        return result;
      } catch (error) {
        logger.error('Error dismissing group:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error ? error.message : 'Failed to dismiss group',
        };
      }
    },
  });

  // 9. PIN_FIELD - Pin a field value for survivorship (Story 52.6)
  factory.register({
    channel: 'duplicate:pin-field',
    schema: PinFieldRequestSchema,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async (params: PinFieldRequest) => {
      const repo = pinRepo();
      if (!repo) {
        logger.error('Database not available for duplicate:pin-field');
        return {
          success: false,
          error: 'Database not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      try {
        repo.pin(params.entity_id, params.field, params.value);

        logger.debug('Pinned field', {
          entity_id: params.entity_id,
          field: params.field,
        });

        return { success: true };
      } catch (error) {
        logger.error('Error pinning field:', error as Error);
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Failed to pin field',
        };
      }
    },
  });

  // 10. UNPIN_FIELD - Remove a field pin (Story 52.6)
  factory.register({
    channel: 'duplicate:unpin-field',
    schema: UnpinFieldRequestSchema,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async (params: UnpinFieldRequest) => {
      const repo = pinRepo();
      if (!repo) {
        logger.error('Database not available for duplicate:unpin-field');
        return {
          success: false,
          error: 'Database not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      try {
        repo.unpin(params.entity_id, params.field);

        logger.debug('Unpinned field', {
          entity_id: params.entity_id,
          field: params.field,
        });

        return { success: true };
      } catch (error) {
        logger.error('Error unpinning field:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error ? error.message : 'Failed to unpin field',
        };
      }
    },
  });

  // 11. RUN_HISTORICAL_SWEEP - user-invoked corpus sweep (Story 52.7 review)
  factory.register({
    channel: 'duplicate:run-historical-sweep',
    schema: RunHistoricalSweepRequestSchema,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async (params: { auto_merge?: boolean }) => {
      if (!services.duplicatesFacade) {
        logger.error('DuplicatesFacade not initialized (detect namespace)');
        return {
          success: false,
          error: 'Duplicate detection service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }

      // PERF-02: cancel-scan aborts this between batches; the idempotent
      // sweep resumes on its next run.
      const abortController = await beginDedupJob('historical_sweep');

      try {
        const result =
          await services.duplicatesFacade.detect.runHistoricalSweep({
            ...(params.auto_merge === undefined
              ? {}
              : { autoMerge: params.auto_merge }),
            signal: abortController.signal,
          });
        logger.info('Historical dedup sweep completed', {
          success: result.success,
          cancelled: result.data?.cancelled ?? false,
        });
        return result;
      } catch (error) {
        logger.error('Error running historical dedup sweep:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to run historical sweep',
        };
      } finally {
        endDedupJob('historical_sweep', abortController);
      }
    },
  });

  // PERF-02: cancel in-flight long dedup jobs (see dedupJobControllers).
  factory.register({
    channel: 'duplicate:cancel-scan',
    schema: CancelDuplicateScanRequestSchema,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async () => {
      const aborted = cancelDedupJobs();
      logger.info('[duplicate:cancel-scan]', { aborted });
      return { success: true, data: { cancelled: aborted.length > 0 } };
    },
  });

  // Removed: Story 4.1 IPC handlers (duplicate:run-scan,
  // duplicate:get-suggestions, duplicate:check-single).
  //
  // The handlers were registered but never reachable from the renderer:
  // src/main/preload/duplicate.ts didn't expose them, and no in-process
  // caller used the IPC dispatch surface. The underlying service
  // (DuplicateScanService / DuplicateDetectionService) stays in place —
  // it's still consumed in-process by ContactCreationWorkflow's
  // background duplicate check (runBackgroundDuplicateCheck) and by the
  // MCP findDuplicates tool. Only the dead IPC layer is removed.
  //
  // If a future "Deep Scan" UI surface needs vector dedup, re-add the
  // handlers (preferably also wiring them into the preload at the
  // same time).

  logger.info('Duplicate handlers registered successfully');
}
