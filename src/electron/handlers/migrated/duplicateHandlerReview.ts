// SPDX-License-Identifier: EUPL-1.2
/**
 * Review / queue / decision IPC bodies for duplicate handlers.
 */
import { logger } from '../../../utils/logger';
import type { RequestContext } from '../../../types/RequestContext';
import type {
  GetDuplicateGroupsRequest,
  GetDuplicateGroupRequest,
  CreateBatchRequest,
  GetBatchQueueRequest,
  MarkReviewedRequest,
  DismissDuplicateRequest,
  CreateManualGroupRequest,
} from '../../../../specs/002-dedup-merge-optimization/contracts/duplicate-detection.contract';
import {
  type DuplicateHandlerRuntime,
  handlerFailure,
} from './DuplicateHandlerRuntime';

export async function handleGetDuplicateGroups(
  runtime: DuplicateHandlerRuntime,
  params: GetDuplicateGroupsRequest
) {
  logger.debug('Getting duplicate groups', { filters: params.filters });

  const reviewAccess = runtime.requireReview();
  if (!reviewAccess.ok) return reviewAccess.response;

  try {
    const result = await reviewAccess.review.getDuplicateGroups(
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
    return handlerFailure(
      error,
      'Failed to get duplicate groups',
      'Error getting duplicate groups:'
    );
  }
}

export async function handleGetDuplicateGroup(
  runtime: DuplicateHandlerRuntime,
  params: GetDuplicateGroupRequest
) {
  logger.debug('Getting duplicate group details', {
    group_id: params.group_id,
  });

  const reviewAccess = runtime.requireReview();
  if (!reviewAccess.ok) return reviewAccess.response;

  try {
    const result = await reviewAccess.review.getGroupDetails(params.group_id);

    logger.debug('Retrieved group details', {
      group_id: params.group_id,
      entity_count: result.data?.members?.length,
    });

    return result;
  } catch (error) {
    return handlerFailure(
      error,
      'Failed to get group details',
      'Error getting group details:'
    );
  }
}

export async function handleCreateManualGroup(
  runtime: DuplicateHandlerRuntime,
  params: CreateManualGroupRequest
) {
  logger.debug('Creating manual duplicate group', {
    entity_count: params.entity_ids.length,
    entity_type: params.entity_type,
  });

  const reviewAccess = runtime.requireReview();
  if (!reviewAccess.ok) return reviewAccess.response;

  try {
    const result = await reviewAccess.review.createManualGroup(
      params.entity_ids,
      params.entity_type
    );

    logger.debug('Manual duplicate group created', {
      group_id: result.data?.id,
      success: result.success,
    });

    return result;
  } catch (error) {
    return handlerFailure(
      error,
      'Failed to create manual duplicate group',
      'Error creating manual duplicate group:'
    );
  }
}

export function handleCreateBatch(
  runtime: DuplicateHandlerRuntime,
  params: CreateBatchRequest
) {
  logger.debug('Creating batch from duplicate groups', {
    group_count: params.group_ids.length,
    batch_name: params.batch_name,
  });

  const reviewAccess = runtime.requireReview();
  if (!reviewAccess.ok) return reviewAccess.response;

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
}

export async function handleGetBatchQueue(
  runtime: DuplicateHandlerRuntime,
  params: GetBatchQueueRequest
) {
  logger.debug('Getting batch queue', {
    batch_id: params.batch_id,
    order_by: params.order_by,
    direction: params.direction,
  });

  const reviewAccess = runtime.requireReview();
  if (!reviewAccess.ok) return reviewAccess.response;

  try {
    const result = await reviewAccess.review.getBatchQueue(params.batch_id);

    if (!result.success || !result.data) {
      return result;
    }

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

    return {
      success: true,
      data: sortedGroups,
    };
  } catch (error) {
    return handlerFailure(
      error,
      'Failed to get batch queue',
      'Error getting batch queue:'
    );
  }
}

export async function handleMarkReviewed(
  runtime: DuplicateHandlerRuntime,
  params: MarkReviewedRequest,
  context: RequestContext
) {
  logger.debug('Marking group as reviewed', {
    group_id: params.group_id,
    decision: params.decision,
    reviewed_by: context.userId,
  });

  const reviewAccess = runtime.requireReview();
  if (!reviewAccess.ok) return reviewAccess.response;

  try {
    const result = await reviewAccess.review.markAsReviewed(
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
    return handlerFailure(
      error,
      'Failed to mark group as reviewed',
      'Error marking group as reviewed:'
    );
  }
}

export async function handleDismissGroup(
  runtime: DuplicateHandlerRuntime,
  params: DismissDuplicateRequest,
  context: RequestContext
) {
  logger.debug('Dismissing duplicate group', {
    group_id: params.group_id,
    reason: params.reason,
    dismissed_by: context.userId,
  });

  const reviewAccess = runtime.requireReview();
  if (!reviewAccess.ok) return reviewAccess.response;

  try {
    const result = await reviewAccess.review.dismissGroup(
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
    return handlerFailure(
      error,
      'Failed to dismiss group',
      'Error dismissing group:'
    );
  }
}
