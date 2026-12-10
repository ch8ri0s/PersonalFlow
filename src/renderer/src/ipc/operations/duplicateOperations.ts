// SPDX-License-Identifier: EUPL-1.2
/**
 * Duplicate Detection IPC Operations
 *
 * Type definitions for all duplicate detection-related IPC operations.
 * These types ensure compile-time safety for IPC calls.
 *
 * Feature: 002-dedup-merge-optimization
 *
 * Usage with IPC Client Factory:
 *   import { createIPCClient } from '../createIPCClient';
 *   import type { DuplicateOperations } from './duplicateOperations';
 *
 *   const duplicateClient = createIPCClient<DuplicateOperations>('duplicate');
 *   const result = await duplicateClient.findAll({ entityType: 'Contact' });
 */

import type { ServiceResult } from '../createIPCClient';
import type { DuplicateGroup as WireDuplicateGroup } from '../../../../contracts/dedup/duplicate-detection.contract';

/**
 * Entity types supported for duplicate detection
 */
export type DuplicateEntityType = 'Contact' | 'Company';

/**
 * Status of a duplicate group
 */
export type DuplicateGroupStatus = 'pending' | 'reviewed' | 'dismissed';

/**
 * Decision action for a duplicate group
 */
export type DuplicateDecision = 'merge' | 'skip';

/**
 * A member entity within a duplicate group
 */
export interface DuplicateMember {
  entityId: string;
  entityType: DuplicateEntityType;
  confidence: number;
  matchedFields: string[];
  data: Record<string, unknown>;
}

/**
 * A group of potential duplicate entities
 */
export interface DuplicateGroup {
  groupId: string;
  entityType: DuplicateEntityType;
  status: DuplicateGroupStatus;
  confidence: number;
  createdAt: string;
  updatedAt: string;
  members: DuplicateMember[];
  batchId?: string;
}

/**
 * Summary of a duplicate group (without full member data)
 */
export interface DuplicateGroupSummary {
  groupId: string;
  entityType: DuplicateEntityType;
  status: DuplicateGroupStatus;
  confidence: number;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
  batchId?: string;
}

/**
 * Batch of duplicate groups for review
 */
export interface DuplicateBatch {
  batchId: string;
  batchName?: string;
  groupCount: number;
  reviewedCount: number;
  createdAt: string;
  status: 'pending' | 'in_progress' | 'completed';
}

/**
 * Batch queue item for review workflow
 */
export interface BatchQueueItem {
  groupId: string;
  position: number;
  status: DuplicateGroupStatus;
  confidence: number;
}

/**
 * Filters for querying duplicate groups
 */
export interface DuplicateGroupFilters {
  status?: DuplicateGroupStatus;
  entityType?: DuplicateEntityType;
  confidenceMin?: number;
  confidenceMax?: number;
  batchId?: string;
}

/**
 * Pagination options
 */
export interface DuplicatePaginationOptions {
  limit?: number;
  offset?: number;
}

/**
 * Options for duplicate detection
 */
export interface DuplicateDetectionOptions {
  threshold?: number;
  maxDuplicates?: number;
}

/**
 * Result of a duplicate detection scan
 */
export interface DuplicateScanResult {
  groupsFound: number;
  entitiesScanned: number;
  duplicatesDetected: number;
  scanDuration: number;
}

/**
 * Duplicate operations available through IPC.
 * Each method corresponds to an IPC channel: duplicate:${methodName}
 *
 * Note: The preload script transforms some parameter names to snake_case
 * (e.g., entityType -> entity_type), but the IPC client handles this
 * transformation automatically when configured.
 */
export interface DuplicateOperations {
  /**
   * Find all duplicate groups across entities
   * Channel: duplicate:find-all
   *
   * @param params - Optional filter parameters
   * @returns Groups of potential duplicates
   */
  findAll: (params?: {
    entityType?: DuplicateEntityType;
    similarityThreshold?: number;
  }) => Promise<ServiceResult<DuplicateGroup[]>>;

  /**
   * Find duplicates for a specific entity
   * Channel: duplicate:find-for-entity
   *
   * @param entityId - The entity to find duplicates for
   * @param params - Optional threshold settings
   * @returns Potential duplicate entities
   */
  findForEntity: (
    entityId: string,
    params?: { similarityThreshold?: number }
  ) => Promise<ServiceResult<DuplicateMember[]>>;

  /**
   * Get duplicate groups with filtering and pagination
   * Channel: duplicate:get-groups
   *
   * @param params - Filter and pagination options
   * @returns Paginated list of duplicate groups
   */
  getGroups: (params?: {
    filters?: DuplicateGroupFilters;
    pagination?: DuplicatePaginationOptions;
    includeMembers?: boolean;
  }) => Promise<
    ServiceResult<{
      groups: DuplicateGroup[] | DuplicateGroupSummary[];
      total: number;
      hasMore: boolean;
    }>
  >;

  /**
   * Get a single duplicate group by ID
   * Channel: duplicate:get-group
   *
   * @param groupId - The group ID
   * @returns The duplicate group with full member data
   */
  getGroup: (groupId: string) => Promise<ServiceResult<DuplicateGroup>>;

  /**
   * Create a batch from selected groups for review
   * Channel: duplicate:create-batch
   *
   * @param params - Group IDs and optional batch name
   * @returns The created batch
   */
  createBatch: (params: {
    groupIds: string[];
    batchName?: string;
  }) => Promise<ServiceResult<DuplicateBatch>>;

  /**
   * Get the review queue for a batch
   * Channel: duplicate:get-batch-queue
   *
   * @param batchId - The batch ID
   * @returns Ordered queue of groups to review
   */
  getBatchQueue: (batchId: string) => Promise<ServiceResult<BatchQueueItem[]>>;

  /**
   * Mark a group as reviewed with a decision
   * Channel: duplicate:mark-reviewed
   *
   * @param groupId - The group to mark
   * @param action - The decision (merge or keep-separate)
   * @returns Updated group status
   */
  markReviewed: (
    groupId: string,
    action: 'merge' | 'keep-separate'
  ) => Promise<
    ServiceResult<{ groupId: string; status: DuplicateGroupStatus }>
  >;

  /**
   * Dismiss a duplicate group (mark as not duplicates)
   * Channel: duplicate:dismiss
   *
   * @param groupId - The group to dismiss
   * @returns Confirmation of dismissal
   */
  dismiss: (
    groupId: string
  ) => Promise<ServiceResult<{ groupId: string; dismissed: boolean }>>;
}

/**
 * Duplicate operations over window.kg.duplicate. Params here are camelCase:
 * duplicateDirectClient snake-cases every key on the way out, and the
 * preload (src/main/preload/duplicate.ts) reads the snake_case form. The
 * exception is pinField / unpinField, which go through the no-transform
 * duplicatePinClient, so their camelCase keys reach the preload unchanged.
 */
export interface DuplicateDirectOperations {
  /**
   * Find all duplicates (direct API)
   */
  findAll: (params?: {
    entityType?: DuplicateEntityType;
    similarityThreshold?: number;
  }) => Promise<ServiceResult<DuplicateGroup[]>>;

  /**
   * Find duplicates for entity (direct API)
   */
  findForEntity: (
    entityId: string,
    params?: { similarityThreshold?: number }
  ) => Promise<ServiceResult<DuplicateMember[]>>;

  /**
   * Get groups with filters (direct API)
   */
  getGroups: (params?: {
    filters?: {
      status?: DuplicateGroupStatus;
      entity_type?: DuplicateEntityType;
      confidence_min?: number;
      confidence_max?: number;
      batch_id?: string;
    };
    pagination?: {
      limit?: number;
      offset?: number;
    };
    include_members?: boolean;
  }) => Promise<ServiceResult<{ groups: DuplicateGroup[]; total: number }>>;

  /**
   * Get single group (direct API)
   */
  getGroup: (groupId: string) => Promise<ServiceResult<DuplicateGroup>>;

  /**
   * Create batch (direct API)
   */
  createBatch: (params: {
    groupIds: string[];
    batchName?: string;
  }) => Promise<ServiceResult<DuplicateBatch>>;

  /**
   * Get batch queue (direct API)
   */
  getBatchQueue: (batchId: string) => Promise<ServiceResult<BatchQueueItem[]>>;

  /**
   * Mark reviewed (direct API)
   */
  markReviewed: (
    groupId: string,
    action: 'merge' | 'keep-separate'
  ) => Promise<
    ServiceResult<{ groupId: string; status: DuplicateGroupStatus }>
  >;

  /**
   * Dismiss group (direct API)
   */
  dismiss: (
    groupId: string
  ) => Promise<ServiceResult<{ groupId: string; dismissed: boolean }>>;

  /**
   * Create a duplicate group manually from user-selected entities
   * (direct API). Returns the hydrated group (snake_case wire shape).
   */
  createManualGroup: (params: {
    entityIds: string[];
    entityType: DuplicateEntityType;
  }) => Promise<ServiceResult<WireDuplicateGroup | null>>;

  /**
   * Pin a specific field value for an entity, overriding the read-time
   * survivorship engine's ordering for that (entity, field) pair (Story
   * 52.5's `FieldPinRepository` / `SurvivorshipService` "pin always wins"
   * rule). For multi-value fields (emails, phones, tags) `value` is the
   * single winning array item, not the whole array; for single-value
   * fields it's the scalar winner.
   *
   * Channel: duplicate:pin-field
   *
   * Called via `duplicatePinClient` (not `duplicateDirectClient`) — see
   * the comment on that export in ipc/clients.ts for why.
   */
  pinField: (params: {
    entityId: string;
    field: string;
    value: unknown;
  }) => Promise<ServiceResult<void>>;

  /**
   * Remove a pin for (entityId, field), if any. No-op when unset.
   * Channel: duplicate:unpin-field
   */
  unpinField: (params: {
    entityId: string;
    field: string;
  }) => Promise<ServiceResult<void>>;

  /**
   * Run the historical dedup sweep over the existing corpus (Story 52.7).
   * Idempotent and safe to re-run. `autoMerge` defaults to true. A run
   * stopped via `cancelScan` resolves successfully with `cancelled: true` and
   * the counts for the batches it did complete (PERF-02).
   * Channel: duplicate:run-historical-sweep
   */
  runHistoricalSweep: (params?: { autoMerge?: boolean }) => Promise<
    ServiceResult<{
      scanned: number;
      queued: number;
      autoMerged: number;
      skippedKeepSeparate: number;
      truncatedCandidates: number;
      cancelled?: boolean;
    }>
  >;

  /**
   * Abort in-flight long dedup jobs — find-all and/or the historical sweep
   * (PERF-02).
   * Channel: duplicate:cancel-scan
   */
  cancelScan: () => Promise<ServiceResult<{ cancelled: boolean }>>;
}
