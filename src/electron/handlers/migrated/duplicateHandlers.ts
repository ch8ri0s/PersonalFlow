// SPDX-License-Identifier: EUPL-1.2
/**
 * Duplicate IPC handlers — factory registration only.
 * Handler bodies live in duplicateHandlerScan / duplicateHandlerReview;
 * pin construction lives in DuplicateHandlerRuntime.
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { DuplicateHandlerServices } from './duplicate-services.types';
import { logger } from '../../../utils/logger';
import { DuplicateHandlerRuntime } from './DuplicateHandlerRuntime';
import {
  handleCancelScan,
  handleFindAllDuplicates,
  handleFindDuplicatesForEntity,
  handleHistoricalSweep,
} from './duplicateHandlerScan';
import {
  handleCreateBatch,
  handleCreateManualGroup,
  handleDismissGroup,
  handleGetBatchQueue,
  handleGetDuplicateGroup,
  handleGetDuplicateGroups,
  handleMarkReviewed,
} from './duplicateHandlerReview';
import {
  FindAllDuplicatesRequestSchema,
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
} from '../../../../specs/002-dedup-merge-optimization/contracts/duplicate-detection.contract';

export function registerDuplicateHandlers(
  factory: IPCHandlerFactory,
  services: DuplicateHandlerServices
): void {
  const runtime = new DuplicateHandlerRuntime(services);

  factory.register({
    channel: 'duplicate:find-all',
    schema: FindAllDuplicatesRequestSchema,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: (params) => handleFindAllDuplicates(runtime, params),
  });

  factory.register({
    channel: 'duplicate:find-for-entity',
    schema: FindDuplicatesForEntityRequestSchema,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: (params) => handleFindDuplicatesForEntity(runtime, params),
  });

  factory.register({
    channel: 'duplicate:get-groups',
    schema: GetDuplicateGroupsRequestSchema,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: (params) => handleGetDuplicateGroups(runtime, params),
  });

  factory.register({
    channel: 'duplicate:get-group',
    schema: GetDuplicateGroupRequestSchema,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: (params) => handleGetDuplicateGroup(runtime, params),
  });

  factory.register({
    channel: 'duplicate:create-manual-group',
    schema: CreateManualGroupRequestSchema,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: (params) => handleCreateManualGroup(runtime, params),
  });

  factory.register({
    channel: 'duplicate:create-batch',
    schema: CreateBatchRequestSchema,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: (params) => Promise.resolve(handleCreateBatch(runtime, params)),
  });

  factory.register({
    channel: 'duplicate:get-batch-queue',
    schema: GetBatchQueueRequestSchema,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: (params) => handleGetBatchQueue(runtime, params),
  });

  factory.register({
    channel: 'duplicate:mark-reviewed',
    schema: MarkReviewedRequestSchema,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: (params, _event, context) =>
      handleMarkReviewed(runtime, params, context),
  });

  factory.register({
    channel: 'duplicate:dismiss',
    schema: DismissDuplicateRequestSchema,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: (params, _event, context) =>
      handleDismissGroup(runtime, params, context),
  });

  factory.register({
    channel: 'duplicate:pin-field',
    schema: PinFieldRequestSchema,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: (params) => runtime.pinField(params),
  });

  factory.register({
    channel: 'duplicate:unpin-field',
    schema: UnpinFieldRequestSchema,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: (params) => runtime.unpinField(params),
  });

  factory.register({
    channel: 'duplicate:run-historical-sweep',
    schema: RunHistoricalSweepRequestSchema,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: (params) => handleHistoricalSweep(runtime, params),
  });

  factory.register({
    channel: 'duplicate:cancel-scan',
    schema: CancelDuplicateScanRequestSchema,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async () => handleCancelScan(),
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
