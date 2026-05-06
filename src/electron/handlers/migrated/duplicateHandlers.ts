// SPDX-License-Identifier: EUPL-1.2
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { DuplicateHandlerServices } from './duplicate-services.types';
import { logger } from '../../../utils/logger';
import { isCompany, isContact } from '../../../services/kg/entityType';
import { z } from 'zod';
import type {
  DuplicateScanOptions,
  SingleContactCheckOptions,
} from '../../../types/duplicate';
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
  type FindAllDuplicatesRequest,
  type FindDuplicatesForEntityRequest,
  type GetDuplicateGroupsRequest,
  type GetDuplicateGroupRequest,
  type CreateBatchRequest,
  type GetBatchQueueRequest,
  type MarkReviewedRequest,
  type DismissDuplicateRequest,
} from '../../../../specs/002-dedup-merge-optimization/contracts/duplicate-detection.contract';

// ============================================================================
// Story 4.1 Zod Schemas (Code Review Fix)
// ============================================================================

const DuplicateScanOptionsSchema = z
  .object({
    entity_types: z.array(z.string()).optional(),
    batch_size: z.number().positive().optional(),
    timeout_ms: z.number().positive().max(60000).optional(),
    similarity_threshold: z.number().min(0).max(1).optional(),
    strategies: z
      .array(
        z.enum([
          'email_exact',
          'name_fuzzy',
          'embedding_similar',
          'phone_match',
        ])
      )
      .optional(),
  })
  .strict();

const GetDuplicateSuggestionsSchema = z
  .object({
    status: z.enum(['pending', 'confirmed', 'dismissed']).optional(),
  })
  .strict();

const SingleContactCheckOptionsSchema = z
  .object({
    contact_id: z.string().min(1),
    similarity_threshold: z.number().min(0).max(1).optional(),
    strategies: z
      .array(
        z.enum([
          'email_exact',
          'name_fuzzy',
          'embedding_similar',
          'phone_match',
        ])
      )
      .optional(),
    skip_recent_check: z.boolean().optional(),
    time_window_days: z.number().positive().optional(),
  })
  .strict();

export function registerDuplicateHandlers(
  factory: IPCHandlerFactory,
  services: DuplicateHandlerServices
): void {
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
        detection_method: params.options?.detection_method,
      });

      if (!services.kgDuplicateReviewService) {
        logger.error('KGDuplicateReviewService not initialized');
        return {
          success: false,
          error: 'Duplicate review service not available',
        };
      }

      try {
        // Filter out 'manual' detection method as it's not supported by service
        const detectionMethod =
          params.options?.detection_method === 'manual'
            ? 'vector'
            : (params.options?.detection_method ?? 'vector');

        const result = await services.kgDuplicateReviewService.detectDuplicates(
          {
            entity_type: entityType,
            threshold: params.options?.threshold ?? 0.85,
            detection_method: detectionMethod,
            create_groups: params.options?.create_groups ?? true,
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

      if (!services.kgDuplicateReviewService) {
        logger.error('KGDuplicateReviewService not initialized');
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

        // Filter out 'manual' detection method as it's not supported by service
        const detectionMethod =
          params.options?.detection_method === 'manual'
            ? 'vector'
            : (params.options?.detection_method ?? 'vector');

        // Detect duplicates for the entity type
        const detectResult =
          await services.kgDuplicateReviewService.detectDuplicates({
            entity_type: entityResult.data.type,
            threshold: params.options?.threshold ?? 0.8,
            detection_method: detectionMethod,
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
            await services.kgDuplicateReviewService?.getGroupDetails(group.id);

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

      if (!services.kgDuplicateReviewService) {
        logger.error('KGDuplicateReviewService not initialized');
        return {
          success: false,
          error: 'Duplicate review service not available',
        };
      }

      try {
        const result =
          await services.kgDuplicateReviewService.getDuplicateGroups(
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

      if (!services.kgDuplicateReviewService) {
        logger.error('KGDuplicateReviewService not initialized');
        return {
          success: false,
          error: 'Duplicate review service not available',
        };
      }

      try {
        const result = await services.kgDuplicateReviewService.getGroupDetails(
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

      if (!services.kgDuplicateReviewService) {
        logger.error('KGDuplicateReviewService not initialized');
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

      if (!services.kgDuplicateReviewService) {
        logger.error('KGDuplicateReviewService not initialized');
        return {
          success: false,
          error: 'Duplicate review service not available',
        };
      }

      try {
        const result = await services.kgDuplicateReviewService.getBatchQueue(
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

      if (!services.kgDuplicateReviewService) {
        logger.error('KGDuplicateReviewService not initialized');
        return {
          success: false,
          error: 'Duplicate review service not available',
        };
      }

      try {
        const result = await services.kgDuplicateReviewService.markAsReviewed(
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

      if (!services.kgDuplicateReviewService) {
        logger.error('KGDuplicateReviewService not initialized');
        return {
          success: false,
          error: 'Duplicate review service not available',
        };
      }

      try {
        const result = await services.kgDuplicateReviewService.dismissGroup(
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

  // ============================================================================
  // Story 4.1: AI-Powered Duplicate Detection Handlers
  // Task 3: Create IPC handlers for duplicate detection
  // ============================================================================

  // Subtask 3.1: Add duplicate:run-scan IPC channel
  factory.register({
    channel: 'duplicate:run-scan',
    schema: DuplicateScanOptionsSchema,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // Low limit for expensive scan
    handler: async (params: DuplicateScanOptions | undefined) => {
      logger.debug('Running full duplicate scan', { options: params });

      try {
        const result = await services.kgDuplicateDetectionService?.runFullScan(
          params || {}
        );

        if (!result?.success) {
          throw new Error(result?.error || 'Failed to run duplicate scan');
        }

        logger.debug('Full duplicate scan completed', {
          duplicates_found: result.data?.duplicates_found,
          elapsed_ms: result.data?.elapsed_ms,
        });

        return result;
      } catch (error) {
        logger.error('Error running duplicate scan:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to run duplicate scan',
        };
      }
    },
  });

  // Subtask 3.2: Add duplicate:get-suggestions IPC channel
  factory.register({
    channel: 'duplicate:get-suggestions',
    schema: GetDuplicateSuggestionsSchema,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async (params: {
      status?: 'pending' | 'confirmed' | 'dismissed';
    }) => {
      logger.debug('Getting duplicate suggestions', { status: params?.status });

      try {
        const result =
          await services.kgDuplicateDetectionService?.getDuplicateSuggestions(
            params?.status
          );

        if (!result?.success) {
          throw new Error(
            result?.error || 'Failed to get duplicate suggestions'
          );
        }

        logger.debug('Retrieved duplicate suggestions', {
          count: result.data?.length,
        });

        return result;
      } catch (error) {
        logger.error('Error getting duplicate suggestions:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to get duplicate suggestions',
        };
      }
    },
  });

  // Subtask 3.3: Add duplicate:check-single for on-demand check
  factory.register({
    channel: 'duplicate:check-single',
    schema: SingleContactCheckOptionsSchema,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params: SingleContactCheckOptions) => {
      logger.debug('Checking single contact for duplicates', {
        contact_id: params.contact_id,
      });

      try {
        const result =
          await services.kgDuplicateDetectionService?.checkSingleContact(
            params
          );

        if (!result?.success) {
          throw new Error(result?.error || 'Failed to check single contact');
        }

        logger.debug('Single contact check completed', {
          contact_id: params.contact_id,
          duplicates_found: result.data?.duplicates_found,
        });

        return result;
      } catch (error) {
        logger.error('Error checking single contact:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to check single contact',
        };
      }
    },
  });

  logger.info('Duplicate handlers registered successfully');
}
