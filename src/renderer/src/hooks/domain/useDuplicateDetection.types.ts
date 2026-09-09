// SPDX-License-Identifier: EUPL-1.2
/**
 * Types for {@link useDuplicateDetection}.
 *
 * Split out of the hook to keep it under the 500-line file limit enforced by
 * `npm run check:components`.
 */
import type {
  DuplicateGroup,
  DuplicateStatus,
  DetectionMethod,
} from '../../../../contracts/dedup/duplicate-detection.contract';

// Types
// ============================================================================

/** Batch review session state */
export interface BatchSession {
  batchId: string;
  groups: DuplicateGroup[];
  currentIndex: number;
  totalCount: number;
  reviewedCount: number;
  mergedCount: number;
  skippedCount: number;
  dismissedCount: number;
}

export interface UseDuplicateDetectionReturn {
  // State
  groups: DuplicateGroup[];
  currentGroup: DuplicateGroup | null;
  isLoading: boolean;
  error: string | null;
  totalCount: number;
  hasMore: boolean;

  // Batch review state
  batchSession: BatchSession | null;
  currentBatchGroup: DuplicateGroup | null;

  // Actions
  findAllDuplicates: (params?: FindAllParams) => Promise<void>;
  /** PERF-02: abort the in-flight find-all scan in the main process. */
  cancelScan: () => Promise<void>;
  findForEntity: (
    entityId: string,
    params?: FindForEntityParams
  ) => Promise<FindForEntityResult | null>;
  getGroups: (params?: GetGroupsParams) => Promise<void>;
  getGroup: (groupId: string) => Promise<void>;
  createBatch: (
    groupIds: string[],
    batchName?: string
  ) => Promise<string | null>;
  getBatchQueue: (batchId: string) => Promise<DuplicateGroup[]>;
  markReviewed: (
    groupId: string,
    decision: 'merge' | 'skip' | 'not_duplicate',
    notes?: string
  ) => Promise<void>;
  dismiss: (groupId: string, reason?: string) => Promise<void>;
  clearError: () => void;

  // Batch navigation actions
  navigateToBatchGroup: (index: number) => void;
  nextBatchGroup: () => void;
  previousBatchGroup: () => void;
  recordBatchDecision: (decision: 'merge' | 'skip' | 'dismiss') => void;
  endBatchSession: () => void;
}

export interface FindAllParams {
  entityType?: 'Contact' | 'Company';
  threshold?: number;
  detectionMethod?: DetectionMethod;
  useBlocking?: boolean;
  maxCandidates?: number;
  createGroups?: boolean;
}

export interface FindForEntityParams {
  threshold?: number;
  detectionMethod?: DetectionMethod;
  maxResults?: number;
}

export interface FindForEntityResult {
  hasDuplicates: boolean;
  potentialDuplicates: Array<{
    entity: any;
    confidenceScore: number;
    fieldScores: Record<string, number>;
  }>;
}

export interface GetGroupsParams {
  status?: DuplicateStatus;
  entityType?: 'Contact' | 'Company';
  confidenceMin?: number;
  confidenceMax?: number;
  batchId?: string;
  limit?: number;
  offset?: number;
  includeMembers?: boolean;
}
