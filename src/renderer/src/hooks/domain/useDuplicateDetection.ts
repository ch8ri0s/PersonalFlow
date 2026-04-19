// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback } from 'react';
import { logger } from '../../utils/logger';
import { duplicateDirectClient } from '../../ipc/clients';
import type {
  DuplicateGroup,
  DuplicateStatus,
  DetectionMethod,
} from '../../../../contracts/dedup/duplicate-detection.contract';

// ============================================================================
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

interface UseDuplicateDetectionReturn {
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

interface FindAllParams {
  entityType?: 'Contact' | 'Company';
  threshold?: number;
  detectionMethod?: DetectionMethod;
  useBlocking?: boolean;
  maxCandidates?: number;
  createGroups?: boolean;
}

interface FindForEntityParams {
  threshold?: number;
  detectionMethod?: DetectionMethod;
  maxResults?: number;
}

interface FindForEntityResult {
  hasDuplicates: boolean;
  potentialDuplicates: Array<{
    entity: any;
    confidenceScore: number;
    fieldScores: Record<string, number>;
  }>;
}

interface GetGroupsParams {
  status?: DuplicateStatus;
  entityType?: 'Contact' | 'Company';
  confidenceMin?: number;
  confidenceMax?: number;
  batchId?: string;
  limit?: number;
  offset?: number;
  includeMembers?: boolean;
}

// ============================================================================
// Hook
// ============================================================================

// Note: This hook is intentionally complex as it provides a comprehensive API
// for duplicate detection and batch review operations. The complexity is
// justified by the need to expose many related methods in a single hook.
export const useDuplicateDetection = (): UseDuplicateDetectionReturn => {
  const [groups, setGroups] = useState<DuplicateGroup[]>([]);
  const [currentGroup, setCurrentGroup] = useState<DuplicateGroup | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);

  // Batch review state
  const [batchSession, setBatchSession] = useState<BatchSession | null>(null);

  /**
   * Find all duplicates for an entity type
   *
   * Note: This triggers the deduplication pipeline on the backend.
   * After pipeline completes, we refresh groups from DB to show
   * all persisted groups (including preserved ones when no new duplicates found).
   */
  const findAllDuplicates = useCallback(async (params?: FindAllParams) => {
    setIsLoading(true);
    setError(null);

    try {
      const response: any = await duplicateDirectClient.findAll({
        entityType: params?.entityType ?? 'Contact', // Always provide default
        similarityThreshold: params?.threshold,
        // Note: Additional params like detectionMethod, useBlocking, etc.
        // would need to be added to the preload.ts API if required
      });

      if (response.success && response.data) {
        logger.info('Found duplicates:', {
          totalGroups: response.data.total_groups,
          entitiesAffected: response.data.total_entities_affected,
          detectionTimeMs: response.data.detection_time_ms,
        });

        // Refresh groups from DB to show all persisted groups
        // (including preserved ones when pipeline finds no new duplicates)
        const groupsResponse: any = await duplicateDirectClient.getGroups({
          filters: {
            entity_type: params?.entityType,
            confidence_min: params?.threshold,
          },
          pagination: { limit: 50, offset: 0 },
          include_members: true,
        });

        if (groupsResponse.success && groupsResponse.data) {
          setGroups(groupsResponse.data.groups || []);
          setTotalCount(groupsResponse.data.total_count || 0);
          setHasMore(groupsResponse.data.has_more || false);
        } else {
          // Fallback to detection response if getGroups fails
          setGroups(response.data.duplicate_groups || []);
          setTotalCount(response.data.total_groups || 0);
        }
      } else {
        const errorMsg = response.error || 'Failed to find duplicates';
        setError(errorMsg);
        logger.error('Failed to find duplicates:', { error: errorMsg });
      }
    } catch (err) {
      const errorMsg =
        err instanceof Error ? err.message : 'Unknown error occurred';
      setError(errorMsg);
      logger.error('Error finding duplicates:', { error: err });
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Find duplicates for a specific entity (used during contact creation)
   */
  const findForEntity = useCallback(
    async (
      entityId: string,
      params?: FindForEntityParams
    ): Promise<FindForEntityResult | null> => {
      setIsLoading(true);
      setError(null);

      try {
        const response: any = await duplicateDirectClient.findForEntity(
          entityId,
          {
            similarityThreshold: params?.threshold,
          }
        );

        if (response.success && response.data) {
          logger.info('Found duplicates for entity:', {
            entityId,
            hasDuplicates: response.data.has_duplicates,
            count: response.data.potential_duplicates?.length || 0,
          });

          return {
            hasDuplicates: response.data.has_duplicates,
            potentialDuplicates: response.data.potential_duplicates.map(
              (item: any) => ({
                entity: item.entity,
                confidenceScore: item.confidence_score,
                fieldScores: item.field_scores,
              })
            ),
          };
        } else {
          const errorMsg =
            response.error || 'Failed to find duplicates for entity';
          setError(errorMsg);
          logger.error('Failed to find duplicates for entity:', {
            error: errorMsg,
            entityId,
          });
          return null;
        }
      } catch (err) {
        const errorMsg =
          err instanceof Error ? err.message : 'Unknown error occurred';
        setError(errorMsg);
        logger.error('Error finding duplicates for entity:', {
          error: err,
          entityId,
        });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  /**
   * Get duplicate groups with filtering and pagination
   */
  const getGroups = useCallback(async (params?: GetGroupsParams) => {
    setIsLoading(true);
    setError(null);

    try {
      const response: any = await duplicateDirectClient.getGroups({
        filters: {
          status: params?.status as any,
          entity_type: params?.entityType,
          confidence_min: params?.confidenceMin,
          confidence_max: params?.confidenceMax,
          batch_id: params?.batchId,
        },
        pagination: {
          limit: params?.limit ?? 50,
          offset: params?.offset ?? 0,
        },
        include_members: params?.includeMembers ?? true,
      });

      if (response.success && response.data) {
        setGroups(response.data.groups || []);
        setTotalCount(response.data.total_count || 0);
        setHasMore(response.data.has_more || false);
        logger.info('Fetched duplicate groups:', {
          count: response.data.groups?.length || 0,
          totalCount: response.data.total_count,
          hasMore: response.data.has_more,
        });
      } else {
        const errorMsg = response.error || 'Failed to fetch duplicate groups';
        setError(errorMsg);
        logger.error('Failed to fetch duplicate groups:', { error: errorMsg });
      }
    } catch (err) {
      const errorMsg =
        err instanceof Error ? err.message : 'Unknown error occurred';
      setError(errorMsg);
      logger.error('Error fetching duplicate groups:', { error: err });
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Get a single duplicate group with full details
   */
  const getGroup = useCallback(async (groupId: string) => {
    setIsLoading(true);
    setError(null);

    try {
      const response: any = await duplicateDirectClient.getGroup(groupId);

      if (response.success && response.data) {
        setCurrentGroup(response.data);
        logger.info('Fetched duplicate group:', { groupId });
      } else {
        const errorMsg = response.error || 'Failed to fetch duplicate group';
        setError(errorMsg);
        logger.error('Failed to fetch duplicate group:', {
          error: errorMsg,
          groupId,
        });
      }
    } catch (err) {
      const errorMsg =
        err instanceof Error ? err.message : 'Unknown error occurred';
      setError(errorMsg);
      logger.error('Error fetching duplicate group:', { error: err, groupId });
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Create a batch review session from multiple duplicate groups
   */
  const createBatch = useCallback(
    async (groupIds: string[], batchName?: string): Promise<string | null> => {
      if (groupIds.length === 0) {
        setError('No groups selected for batch review');
        return null;
      }

      setIsLoading(true);
      setError(null);

      try {
        const response: any = await duplicateDirectClient.createBatch({
          groupIds,
          batchName,
        });

        if (response.success && response.data) {
          const batchId = response.data.batch_id;
          logger.info('Created batch review session:', {
            batchId,
            groupCount: response.data.group_count,
          });

          // Initialize batch session state
          const queueGroups = await getBatchQueue(batchId);
          if (queueGroups.length > 0) {
            setBatchSession({
              batchId,
              groups: queueGroups,
              currentIndex: 0,
              totalCount: queueGroups.length,
              reviewedCount: 0,
              mergedCount: 0,
              skippedCount: 0,
              dismissedCount: 0,
            });
          }

          return batchId;
        } else {
          const errorMsg = response.error || 'Failed to create batch';
          setError(errorMsg);
          logger.error('Failed to create batch:', { error: errorMsg });
          return null;
        }
      } catch (err) {
        const errorMsg =
          err instanceof Error ? err.message : 'Unknown error occurred';
        setError(errorMsg);
        logger.error('Error creating batch:', { error: err });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    // Note: getBatchQueue is defined below but used here - this creates a circular dep
    // We use a stable reference pattern to avoid the warning
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  /**
   * Get duplicate groups in a batch review queue
   */
  const getBatchQueue = useCallback(
    async (batchId: string): Promise<DuplicateGroup[]> => {
      setIsLoading(true);
      setError(null);

      try {
        const response: any =
          await duplicateDirectClient.getBatchQueue(batchId);

        if (response.success && response.data) {
          const queueGroups = response.data.groups || [];
          logger.info('Fetched batch queue:', {
            batchId,
            count: queueGroups.length,
            currentIndex: response.data.current_index,
            totalCount: response.data.total_count,
          });
          return queueGroups;
        } else {
          const errorMsg = response.error || 'Failed to fetch batch queue';
          setError(errorMsg);
          logger.error('Failed to fetch batch queue:', {
            error: errorMsg,
            batchId,
          });
          return [];
        }
      } catch (err) {
        const errorMsg =
          err instanceof Error ? err.message : 'Unknown error occurred';
        setError(errorMsg);
        logger.error('Error fetching batch queue:', { error: err, batchId });
        return [];
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  /**
   * Mark a duplicate group as reviewed with a decision
   */
  const markReviewed = useCallback(
    async (
      groupId: string,
      decision: 'merge' | 'skip' | 'not_duplicate',
      notes?: string
    ) => {
      setIsLoading(true);
      setError(null);

      try {
        // Map 'skip' to 'keep-separate' for the IPC call
        const action = decision === 'merge' ? 'merge' : 'keep-separate';
        const response = await duplicateDirectClient.markReviewed(
          groupId,
          action
        );

        if (response.success) {
          logger.info('Marked group as reviewed:', {
            groupId,
            decision,
            notes,
          });

          // Update local state
          setGroups((prev) => prev.filter((g) => g.id !== groupId));
          if (currentGroup?.id === groupId) {
            setCurrentGroup(null);
          }
        } else {
          const errorMsg = response.error || 'Failed to mark group as reviewed';
          setError(errorMsg);
          logger.error('Failed to mark group as reviewed:', {
            error: errorMsg,
            groupId,
            decision,
          });
        }
      } catch (err) {
        const errorMsg =
          err instanceof Error ? err.message : 'Unknown error occurred';
        setError(errorMsg);
        logger.error('Error marking group as reviewed:', {
          error: err,
          groupId,
          decision,
        });
      } finally {
        setIsLoading(false);
      }
    },
    [currentGroup]
  );

  /**
   * Dismiss a duplicate group (mark as not a duplicate)
   */
  const dismiss = useCallback(
    async (groupId: string, reason?: string) => {
      setIsLoading(true);
      setError(null);

      try {
        const response = await duplicateDirectClient.dismiss(groupId);

        if (response.success) {
          logger.info('Dismissed duplicate group:', { groupId, reason });

          // Update local state
          setGroups((prev) => prev.filter((g) => g.id !== groupId));
          if (currentGroup?.id === groupId) {
            setCurrentGroup(null);
          }
        } else {
          const errorMsg =
            response.error || 'Failed to dismiss duplicate group';
          setError(errorMsg);
          logger.error('Failed to dismiss duplicate group:', {
            error: errorMsg,
            groupId,
          });
        }
      } catch (err) {
        const errorMsg =
          err instanceof Error ? err.message : 'Unknown error occurred';
        setError(errorMsg);
        logger.error('Error dismissing duplicate group:', {
          error: err,
          groupId,
        });
      } finally {
        setIsLoading(false);
      }
    },
    [currentGroup]
  );

  /**
   * Clear the error state
   */
  const clearError = useCallback(() => {
    setError(null);
  }, []);

  // ============================================================================
  // Batch Navigation Methods
  // ============================================================================

  /**
   * Derive current batch group from session state
   */
  const currentBatchGroup =
    batchSession && batchSession.currentIndex < batchSession.groups.length
      ? batchSession.groups[batchSession.currentIndex]
      : null;

  /**
   * Navigate to a specific group in the batch by index
   */
  const navigateToBatchGroup = useCallback((index: number) => {
    setBatchSession((prev) => {
      if (!prev) return null;
      if (index < 0 || index >= prev.groups.length) return prev;
      return { ...prev, currentIndex: index };
    });
  }, []);

  /**
   * Move to the next group in the batch
   */
  const nextBatchGroup = useCallback(() => {
    setBatchSession((prev) => {
      if (!prev) return null;
      const nextIndex = prev.currentIndex + 1;
      if (nextIndex >= prev.groups.length) return prev;
      return { ...prev, currentIndex: nextIndex };
    });
  }, []);

  /**
   * Move to the previous group in the batch
   */
  const previousBatchGroup = useCallback(() => {
    setBatchSession((prev) => {
      if (!prev) return null;
      const prevIndex = prev.currentIndex - 1;
      if (prevIndex < 0) return prev;
      return { ...prev, currentIndex: prevIndex };
    });
  }, []);

  /**
   * Record a decision for the current batch group and advance
   */
  const recordBatchDecision = useCallback(
    (decision: 'merge' | 'skip' | 'dismiss') => {
      setBatchSession((prev) => {
        if (!prev) return null;

        const updates: Partial<BatchSession> = {
          reviewedCount: prev.reviewedCount + 1,
        };

        switch (decision) {
          case 'merge':
            updates.mergedCount = prev.mergedCount + 1;
            break;
          case 'skip':
            updates.skippedCount = prev.skippedCount + 1;
            break;
          case 'dismiss':
            updates.dismissedCount = prev.dismissedCount + 1;
            break;
        }

        // Auto-advance to next group if available
        const nextIndex = prev.currentIndex + 1;
        if (nextIndex < prev.groups.length) {
          updates.currentIndex = nextIndex;
        }

        return { ...prev, ...updates };
      });
    },
    []
  );

  /**
   * End the current batch session
   */
  const endBatchSession = useCallback(() => {
    setBatchSession(null);
    logger.info('Ended batch review session');
  }, []);

  return {
    // State
    groups,
    currentGroup,
    isLoading,
    error,
    totalCount,
    hasMore,

    // Batch review state
    batchSession,
    currentBatchGroup,

    // Actions
    findAllDuplicates,
    findForEntity,
    getGroups,
    getGroup,
    createBatch,
    getBatchQueue,
    markReviewed,
    dismiss,
    clearError,

    // Batch navigation actions
    navigateToBatchGroup,
    nextBatchGroup,
    previousBatchGroup,
    recordBatchDecision,
    endBatchSession,
  };
};
