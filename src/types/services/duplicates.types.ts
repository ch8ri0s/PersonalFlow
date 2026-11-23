// SPDX-License-Identifier: EUPL-1.2
/**
 * Duplicate detection / review / merge workflow service interfaces.
 */
import type { Entity } from '../kg/entity.types';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type {
  MergeWithFieldSelectionsRequest,
  MergeWithFieldSelectionsResponse,
} from '../merge';
import type { BaseService } from './base.types';

// Import types from DuplicateReviewService for interface definition
import type {
  DetectDuplicatesOptions,
  DetectDuplicatesResult,
  DuplicateGroupWithEntities,
} from '../../services/kg/workflows/duplicateReview/DuplicateReviewService.types';
import type {
  DuplicateGroup,
  DuplicateGroupFilter,
} from '../../repositories/DuplicateGroupRepository';

// Import types from duplicate.ts for DuplicateDetectionService interface
import type {
  DuplicateScanOptions,
  DuplicateScanResult,
  DuplicateSuggestion,
  DuplicateSuggestionStatus,
  SingleContactCheckOptions,
  SingleContactCheckResult,
} from '../duplicate';

// Import types from EntityMergeService for interface definition
import type {
  EntityMergeOptions,
  EntityMergeResult,
} from '../../services/kg/workflows/EntityMergeService.types';

/**
 * Interface for DuplicateReviewService
 * Orchestrates batch review workflow for detected duplicate groups
 */
export interface DuplicateReviewServiceInterface extends BaseService {
  detectDuplicates(
    options: DetectDuplicatesOptions
  ): Promise<ServiceResult<DetectDuplicatesResult>>;
  getDuplicateGroups(
    filter?: DuplicateGroupFilter,
    options?: { includeMembers?: boolean; limit?: number; offset?: number }
  ): Promise<
    ServiceResult<{
      groups: DuplicateGroup[];
      total_count: number;
      has_more: boolean;
    }>
  >;
  getGroupDetails(
    group_id: string
  ): Promise<ServiceResult<DuplicateGroupWithEntities | null>>;
  getBatchQueue(batch_id: string): Promise<ServiceResult<DuplicateGroup[]>>;
  markAsReviewed(
    group_id: string,
    decision: 'merge' | 'skip' | 'not_duplicate',
    reviewed_by: string,
    review_notes?: string
  ): Promise<ServiceResult<DuplicateGroup>>;
  dismissGroup(
    group_id: string,
    dismissed_by: string,
    reason?: string
  ): Promise<ServiceResult<DuplicateGroup>>;
}

/**
 * Interface for EntityMergeService
 * Handles entity merging operations with different strategies and relation management
 */
export interface EntityMergeServiceInterface extends BaseService {
  mergeEntities(
    options: EntityMergeOptions
  ): Promise<ServiceResult<EntityMergeResult>>;
  findMergeCandidates(
    entityId: string,
    threshold?: number
  ): Promise<ServiceResult<Entity[]>>;
  previewMerge(options: EntityMergeOptions): Promise<
    ServiceResult<{
      merged_properties: Record<string, any>;
      relation_count: number;
    }>
  >;
  undoMerge(
    mergeHistoryId: string,
    userId: string,
    reason?: string
  ): Promise<
    ServiceResult<{
      restored_entities: Entity[];
      deleted_entity_id: string;
    }>
  >;
  canUndoMerge(
    mergeHistoryId: string
  ): Promise<
    ServiceResult<{ can_undo: boolean; reason?: string; expires_at?: string }>
  >;
  getMergeHistory(options?: {
    entityId?: string;
    limit?: number;
    offset?: number;
  }): Promise<
    ServiceResult<{ history: any[]; total_count: number; has_more: boolean }>
  >;
  getRecentMerges(limit?: number): Promise<ServiceResult<any[]>>;
  mergeWithFieldSelections(
    request: MergeWithFieldSelectionsRequest
  ): Promise<ServiceResult<MergeWithFieldSelectionsResponse>>;
}

/**
 * Interface for DuplicateDetectionService
 * AI-powered duplicate detection with full scan, suggestions, and single-contact checks
 * Story 4.1: AI-Powered Duplicate Detection
 */
export interface DuplicateDetectionServiceInterface extends BaseService {
  runFullScan(
    options?: DuplicateScanOptions
  ): Promise<ServiceResult<DuplicateScanResult>>;
  getDuplicateSuggestions(
    status?: DuplicateSuggestionStatus
  ): Promise<ServiceResult<DuplicateSuggestion[]>>;
  checkSingleContact(
    options: SingleContactCheckOptions
  ): Promise<ServiceResult<SingleContactCheckResult>>;
  /**
   * DW-282: targeted, review-only (by default) duplicate check for the given
   * contacts through the unified matcher; writes `duplicate_groups`.
   */
  checkContacts(
    entityIds: readonly string[],
    options?: { autoMerge?: boolean; signal?: AbortSignal }
  ): Promise<ServiceResult<ContactDuplicateCheckResult>>;
}

/**
 * Counts reported by a historical dedup sweep and by the targeted duplicate
 * check it backs (DW-282) — `HistoricalDedupSweepResult` is an alias of this.
 */
export interface ContactDuplicateCheckResult {
  scanned: number;
  queued: number;
  autoMerged: number;
  skippedKeepSeparate: number;
  /** Candidates dropped because a contact exceeded maxCandidatesPerContact. */
  truncatedCandidates: number;
  /** PERF-02: true when the run stopped early because `signal` was aborted. */
  cancelled: boolean;
}

/**
 * Structural shape of the workflow-tier DuplicatesFacade — delegates each
 * namespace to the sibling service interfaces, so consumers can type the
 * facade without importing its implementation class.
 */
export interface DuplicatesFacadeLike {
  detect: DuplicateDetectionServiceInterface;
  review: DuplicateReviewServiceInterface;
  merge: EntityMergeServiceInterface;
}
