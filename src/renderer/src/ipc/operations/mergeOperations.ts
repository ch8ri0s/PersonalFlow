// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge IPC Operations
 *
 * Type definitions for all merge-related IPC operations.
 * These types ensure compile-time safety for IPC calls.
 *
 * Feature: 002-dedup-merge-optimization
 *
 * Usage with IPC Client Factory:
 *   import { createIPCClient } from '../createIPCClient';
 *   import type { MergeOperations } from './mergeOperations';
 *
 *   const mergeClient = createIPCClient<MergeOperations>('merge');
 *   const preview = await mergeClient.preview({
 *     primaryEntityId: 'uuid-1',
 *     duplicateEntityIds: ['uuid-2', 'uuid-3']
 *   });
 */

import type { ServiceResult } from '../createIPCClient';
import type {
  GetMergeCandidatesResponse,
  MergeWithFieldSelectionsResponse,
  PreviewMergeResponse,
  ValidateSelectionsResponse,
  MergeFieldSelections,
} from '../../../../../specs/004-merge-field-selection/contracts/merge-field-selection.contract';

/**
 * Field value source options for merge selection
 */
export type FieldSource = 'primary' | 'duplicate' | 'combined' | 'custom';

/**
 * Represents a field value option during merge preview
 */
export interface MergeFieldValue {
  sourceEntityId: string;
  fieldName: string;
  value: unknown;
  isSelected: boolean;
  confidence?: number;
}

/**
 * Conflict information for a field during merge
 */
export interface MergeFieldConflict {
  fieldName: string;
  primaryValue: unknown;
  duplicateValues: Array<{
    entityId: string;
    value: unknown;
  }>;
  suggestedSource: string;
  suggestionReason?: string;
}

/**
 * Preview of merge operation before execution
 */
export interface MergePreview {
  primaryEntityId: string;
  duplicateEntityIds: string[];
  resultingEntity: Record<string, unknown>;
  conflicts: MergeFieldConflict[];
  fieldSources: Record<string, string>;
  relationshipsToTransfer: number;
  observationsToMerge: number;
  warnings: string[];
}

/**
 * Result of merge validation
 */
export interface MergeValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  canProceed: boolean;
}

/**
 * Result of a completed merge operation
 */
export interface MergeResult {
  mergeId: string;
  resultingEntityId: string;
  mergedEntityIds: string[];
  fieldSelections: Record<string, string>;
  relationshipsTransferred: number;
  observationsMerged: number;
  timestamp: string;
  snapshotId?: string;
}

/**
 * Merge history entry
 */
export interface MergeHistoryEntry {
  mergeId: string;
  resultingEntityId: string;
  mergedEntityIds: string[];
  entityType: string;
  performedAt: string;
  performedBy?: string;
  canUndo: boolean;
  undoDeadline?: string;
  snapshotId?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Entity snapshot for undo capability
 */
export interface EntitySnapshot {
  snapshotId: string;
  entityId: string;
  entityType: string;
  data: Record<string, unknown>;
  relationships: Array<{
    relationId: string;
    type: string;
    targetId: string;
    properties?: Record<string, unknown>;
  }>;
  observations: Array<{
    observationId: string;
    type: string;
    content: string;
  }>;
  createdAt: string;
  metadata?: Record<string, unknown>;
}

/**
 * Result of undo operation
 */
export interface UndoResult {
  success: boolean;
  restoredEntityIds: string[];
  deletedMergeId: string;
  message: string;
}

/**
 * Check if merge can be undone
 */
export interface CanUndoResult {
  canUndo: boolean;
  reason?: string;
  deadline?: string;
  snapshotAvailable: boolean;
}

/**
 * Merge operations available through IPC.
 * Each method corresponds to an IPC channel: merge:${methodName}
 */
export interface MergeOperations {
  /**
   * Preview a merge operation before execution
   * Channel: merge:preview
   *
   * Shows the resulting entity and any conflicts that need resolution.
   *
   * @param params - Primary entity and duplicates to merge
   * @returns Preview with conflicts and suggested resolutions
   */
  preview: (params: {
    primaryEntityId: string;
    duplicateEntityIds: string[];
    fieldSelections?: Record<string, string>;
  }) => Promise<ServiceResult<MergePreview>>;

  /**
   * Execute a merge operation
   * Channel: merge:execute
   *
   * Merges duplicate entities into the primary entity.
   *
   * @param params - Merge parameters with field selections
   * @returns Result with merged entity ID and statistics
   */
  execute: (params: {
    primaryEntityId: string;
    duplicateEntityIds: string[];
    fieldSelections: Record<string, string>;
    createSnapshot?: boolean;
  }) => Promise<ServiceResult<MergeResult>>;

  /**
   * Validate a merge operation before execution
   * Channel: merge:validate
   *
   * Checks for potential issues without performing the merge.
   *
   * @param params - Merge parameters to validate
   * @returns Validation result with any errors or warnings
   */
  validate: (params: {
    primaryEntityId: string;
    duplicateEntityIds: string[];
    fieldSelections: Record<string, string>;
  }) => Promise<ServiceResult<MergeValidationResult>>;

  /**
   * Undo a previous merge operation
   * Channel: merge:undo
   *
   * Restores the original entities from snapshot.
   *
   * @param mergeId - The merge operation to undo
   * @returns Result of the undo operation
   */
  undo: (mergeId: string) => Promise<ServiceResult<UndoResult>>;

  /**
   * Check if a merge can be undone
   * Channel: merge:can-undo
   *
   * @param mergeId - The merge to check
   * @returns Whether undo is available and why
   */
  canUndo: (mergeId: string) => Promise<ServiceResult<CanUndoResult>>;

  /**
   * Get merge history
   * Channel: merge:get-history
   *
   * @param params - Optional filters for entity or pagination
   * @returns List of merge history entries
   */
  getHistory: (params?: {
    entityId?: string;
    limit?: number;
    offset?: number;
  }) => Promise<
    ServiceResult<{
      entries: MergeHistoryEntry[];
      total: number;
      hasMore: boolean;
    }>
  >;

  /**
   * Get recent merges
   * Channel: merge:get-recent
   *
   * @param limit - Maximum number of entries to return
   * @returns Recent merge history entries
   */
  getRecent: (limit?: number) => Promise<ServiceResult<MergeHistoryEntry[]>>;

  /**
   * Create a snapshot of an entity
   * Channel: merge:create-snapshot
   *
   * Creates a restorable snapshot before modification.
   *
   * @param params - Entity ID and optional metadata
   * @returns The created snapshot
   */
  createSnapshot: (params: {
    entityId: string;
    metadata?: Record<string, unknown>;
  }) => Promise<ServiceResult<EntitySnapshot>>;

  /**
   * Get snapshots for an entity
   * Channel: merge:get-snapshots
   *
   * @param entityId - The entity to get snapshots for
   * @returns Available snapshots
   */
  getSnapshots: (entityId: string) => Promise<ServiceResult<EntitySnapshot[]>>;

  /**
   * Restore an entity from a snapshot
   * Channel: merge:restore-from-snapshot
   *
   * @param snapshotId - The snapshot to restore from
   * @returns The restored entity
   */
  restoreFromSnapshot: (
    snapshotId: string
  ) => Promise<ServiceResult<Record<string, unknown>>>;
}

/**
 * Extended merge operations using direct window.kg.merge API
 * These mirror the preload mergeAPI methods directly
 */
export interface MergeDirectOperations {
  /**
   * Preview merge (direct API)
   */
  preview: (params: {
    primaryEntityId: string;
    duplicateEntityIds: string[];
    fieldSelections?: Record<string, string>;
  }) => Promise<ServiceResult<MergePreview>>;

  /**
   * Execute merge (direct API)
   */
  execute: (params: {
    primaryEntityId: string;
    duplicateEntityIds: string[];
    fieldSelections: Record<string, string>;
    createSnapshot?: boolean;
  }) => Promise<ServiceResult<MergeResult>>;

  /**
   * Validate merge (direct API)
   */
  validate: (params: {
    primaryEntityId: string;
    duplicateEntityIds: string[];
    fieldSelections: Record<string, string>;
  }) => Promise<ServiceResult<MergeValidationResult>>;

  /**
   * Undo merge (direct API)
   */
  undo: (mergeId: string) => Promise<ServiceResult<UndoResult>>;

  /**
   * Check can undo (direct API)
   */
  canUndo: (mergeId: string) => Promise<ServiceResult<CanUndoResult>>;

  /**
   * Get history (direct API)
   */
  getHistory: (params?: {
    entityId?: string;
    limit?: number;
    offset?: number;
  }) => Promise<ServiceResult<{ entries: MergeHistoryEntry[]; total: number }>>;

  /**
   * Get recent (direct API)
   */
  getRecent: (limit?: number) => Promise<ServiceResult<MergeHistoryEntry[]>>;

  /**
   * Create snapshot (direct API)
   */
  createSnapshot: (params: {
    entityId: string;
    metadata?: Record<string, unknown>;
  }) => Promise<ServiceResult<EntitySnapshot>>;

  /**
   * Get snapshots (direct API)
   */
  getSnapshots: (entityId: string) => Promise<ServiceResult<EntitySnapshot[]>>;

  /**
   * Restore from snapshot (direct API)
   */
  restoreFromSnapshot: (
    snapshotId: string
  ) => Promise<ServiceResult<Record<string, unknown>>>;

  /**
   * Get merge candidates for a duplicate group (direct API)
   * Channel: merge:get-candidates
   *
   * Response keys are snake_case verbatim — mergeDirectClient is configured
   * with `transformToCamelCase: false` (see clients.ts mergeDirectConfig).
   */
  getCandidates: (
    duplicateGroupId: string
  ) => Promise<GetMergeCandidatesResponse>;

  /**
   * Preview merge with field selections (direct API)
   * Channel: merge:preview-with-selections
   *
   * `duplicateGroupId` and `fieldSelections` get snake_cased on the way out
   * by mergeDirectClient's `transformToSnakeCase: true`.
   */
  previewWithSelections: (params: {
    duplicateGroupId: string;
    fieldSelections: MergeFieldSelections;
  }) => Promise<PreviewMergeResponse>;

  /**
   * Execute merge with field selections (direct API)
   * Channel: merge:execute-with-selections
   */
  executeWithSelections: (params: {
    duplicateGroupId: string;
    representativeEntityId: string;
    duplicateEntityIds: string[];
    fieldSelections: MergeFieldSelections;
  }) => Promise<ServiceResult<MergeWithFieldSelectionsResponse>>;

  /**
   * Validate field selections before merge (direct API)
   * Channel: merge:validate-selections
   */
  validateSelections: (
    selections: MergeFieldSelections
  ) => Promise<ValidateSelectionsResponse>;
}
