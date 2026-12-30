// SPDX-License-Identifier: EUPL-1.2
/**
 * Scan / detect IPC bodies for duplicate handlers.
 */
import { logger } from '../../../utils/logger';
import { isCompany, isContact } from '../../../services/kg/entityType';
import {
  beginDedupJob,
  endDedupJob,
  cancelDedupJobs,
} from './dedupJobControllers';
import {
  FindAllDuplicatesResponseSchema,
  type FindAllDuplicatesRequest,
  type FindDuplicatesForEntityRequest,
} from '../../../../specs/002-dedup-merge-optimization/contracts/duplicate-detection.contract';
import {
  DuplicateHandlerRuntime,
  handlerFailure,
} from './DuplicateHandlerRuntime';

export async function handleFindAllDuplicates(
  runtime: DuplicateHandlerRuntime,
  params: FindAllDuplicatesRequest
) {
  const entityType = params.entity_type ?? 'Contact';

  logger.debug('Finding all duplicates', {
    entity_type: entityType,
    threshold: params.options?.threshold,
  });

  const reviewAccess = runtime.requireReview();
  if (!reviewAccess.ok) return reviewAccess.response;

  // PERF-02: cancel-scan aborts this between pipeline stages.
  const abortController = await beginDedupJob('find_all');

  try {
    const result = await reviewAccess.review.detectDuplicates({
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
    });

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
    return handlerFailure(error, 'Failed to find duplicates');
  } finally {
    endDedupJob('find_all', abortController);
  }
}

export async function handleFindDuplicatesForEntity(
  runtime: DuplicateHandlerRuntime,
  params: FindDuplicatesForEntityRequest
) {
  logger.debug('Finding duplicates for entity', {
    entity_id: params.entity_id,
    threshold: params.options?.threshold,
  });

  const reviewAccess = runtime.requireReview();
  if (!reviewAccess.ok) return reviewAccess.response;

  try {
    const entityResult = await runtime.entityService?.getEntity(
      params.entity_id
    );
    if (!entityResult?.success || !entityResult.data) {
      return {
        success: false,
        error: `Entity not found: ${params.entity_id}`,
      };
    }

    if (!isContact(entityResult.data) && !isCompany(entityResult.data)) {
      return {
        success: false,
        error: `Entity type ${entityResult.data.type} not supported for duplicate detection`,
      };
    }

    // DW-1318: answer from the detected clusters (spec 002
    // FindDuplicatesForEntityResponse). The old code asked detection not to
    // create groups and then filtered the (therefore empty) group list, so
    // it answered "no duplicates" for every contact. No literal threshold
    // default — see find-all handler above (Story 52.4 review).
    const result = await reviewAccess.review.findDuplicatesForEntity({
      entity_id: params.entity_id,
      entity_type: entityResult.data.type,
      threshold: params.options?.threshold,
      max_results: params.options?.max_results,
    });

    logger.debug('Found duplicates for entity', {
      entity_id: params.entity_id,
      duplicates_found: result.data?.potential_duplicates.length ?? 0,
    });

    return result;
  } catch (error) {
    return handlerFailure(error, 'Failed to find duplicates for entity');
  }
}

export async function handleHistoricalSweep(
  runtime: DuplicateHandlerRuntime,
  params: { auto_merge?: boolean }
) {
  const detectAccess = runtime.requireDetect();
  if (!detectAccess.ok) return detectAccess.response;

  // PERF-02: cancel-scan aborts this between batches; the idempotent
  // sweep resumes on its next run.
  const abortController = await beginDedupJob('historical_sweep');

  try {
    const result = await detectAccess.detect.runHistoricalSweep({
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
    return handlerFailure(error, 'Failed to run historical sweep');
  } finally {
    endDedupJob('historical_sweep', abortController);
  }
}

export function handleCancelScan() {
  const aborted = cancelDedupJobs();
  logger.info('[duplicate:cancel-scan]', { aborted });
  return { success: true, data: { cancelled: aborted.length > 0 } };
}
