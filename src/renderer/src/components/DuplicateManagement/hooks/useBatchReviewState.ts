// SPDX-License-Identifier: EUPL-1.2

/* Hook orchestrates batch review workflow with necessary state management and callbacks */

/**
 * useBatchReviewState Hook
 *
 * Manages batch review state by combining useDuplicateDetection and useMergeOperations
 * hooks into a unified interface for batch review operations.
 */

import { useEffect, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useDuplicateDetection, useMergeOperations } from '../../../hooks';
import type {
  FieldSelections,
  RelationshipHandling,
} from '../../../../../contracts/dedup/merge-operations.contract';
import { logger } from '../../../utils/logger';
import { notifyDuplicateQueueChanged } from '../../../hooks/domain/duplicateQueueSignal';

interface UseBatchReviewStateProps {
  /** Optional batch ID override (if not using route param) */
  batchId?: string;
  /** Called when batch review is complete or cancelled */
  onComplete?: () => void;
}

interface BatchProgress {
  current: number;
  total: number;
  percentage: number;
  reviewed: number;
  merged: number;
  skipped: number;
  dismissed: number;
}

export const useBatchReviewState = ({
  batchId: propBatchId,
  onComplete,
}: UseBatchReviewStateProps) => {
  const navigate = useNavigate();
  const { batchId: routeBatchId } = useParams<{ batchId: string }>();
  const batchId = propBatchId || routeBatchId;

  const {
    batchSession,
    currentBatchGroup,
    isLoading: isDuplicateLoading,
    error: duplicateError,
    getBatchQueue,
    markReviewed,
    dismiss,
    nextBatchGroup,
    previousBatchGroup,
    recordBatchDecision,
    endBatchSession,
    clearError: clearDuplicateError,
  } = useDuplicateDetection();

  const {
    executeMerge,
    isLoading: isMergeLoading,
    error: mergeError,
    validationResult,
    clearError: clearMergeError,
  } = useMergeOperations();

  const isLoading = isDuplicateLoading || isMergeLoading;
  const error = duplicateError || mergeError;

  // Load batch on mount if we have a batchId but no session
  useEffect(() => {
    if (batchId && !batchSession) {
      getBatchQueue(batchId);
    }
  }, [batchId, batchSession, getBatchQueue]);

  // Handle skip action
  const handleSkip = useCallback(() => {
    if (currentBatchGroup) {
      // Each resolution updates the rail badge once it commits (DW-344).
      void markReviewed(currentBatchGroup.id, 'skip').then(
        notifyDuplicateQueueChanged
      );
      recordBatchDecision('skip');
      logger.info('Skipped duplicate group:', {
        groupId: currentBatchGroup.id,
      });
    }
  }, [currentBatchGroup, markReviewed, recordBatchDecision]);

  // Handle dismiss action
  const handleDismiss = useCallback(() => {
    if (currentBatchGroup) {
      void dismiss(currentBatchGroup.id).then(notifyDuplicateQueueChanged);
      recordBatchDecision('dismiss');
      logger.info('Dismissed duplicate group:', {
        groupId: currentBatchGroup.id,
      });
    }
  }, [currentBatchGroup, dismiss, recordBatchDecision]);

  // Handle merge action
  const handleMerge = useCallback(
    async (
      primaryEntityId: string,
      duplicateEntityIds: string[],
      fieldSelections: FieldSelections,
      relationshipHandling: RelationshipHandling
    ) => {
      if (!currentBatchGroup) return;

      const result = await executeMerge({
        primaryEntityId,
        duplicateEntityIds,
        fieldSelections,
        relationshipHandling,
      });

      if (result) {
        void markReviewed(currentBatchGroup.id, 'merge').then(
          notifyDuplicateQueueChanged
        );
        recordBatchDecision('merge');
        logger.info('Merged duplicate group:', {
          groupId: currentBatchGroup.id,
          mergeHistoryId: result.merge_history_id,
        });
      }
    },
    [currentBatchGroup, executeMerge, markReviewed, recordBatchDecision]
  );

  // Handle back to list
  const handleBack = useCallback(() => {
    endBatchSession();
    if (onComplete) {
      onComplete();
    } else {
      navigate('/duplicates');
    }
  }, [endBatchSession, onComplete, navigate]);

  // Handle finish batch review
  const handleFinish = useCallback(() => {
    endBatchSession();
    if (onComplete) {
      onComplete();
    } else {
      navigate('/duplicates');
    }
  }, [endBatchSession, onComplete, navigate]);

  // Clear all errors
  const handleClearError = useCallback(() => {
    clearDuplicateError();
    clearMergeError();
  }, [clearDuplicateError, clearMergeError]);

  // Calculate progress
  const progress: BatchProgress | null = batchSession
    ? {
        current: batchSession.currentIndex + 1,
        total: batchSession.totalCount,
        percentage: Math.round(
          (batchSession.reviewedCount / batchSession.totalCount) * 100
        ),
        reviewed: batchSession.reviewedCount,
        merged: batchSession.mergedCount,
        skipped: batchSession.skippedCount,
        dismissed: batchSession.dismissedCount,
      }
    : null;

  const isFirst = batchSession ? batchSession.currentIndex === 0 : true;
  const isLast = batchSession
    ? batchSession.currentIndex >= batchSession.totalCount - 1
    : true;
  const isComplete = batchSession
    ? batchSession.reviewedCount >= batchSession.totalCount
    : false;

  return {
    // State
    batchSession,
    currentBatchGroup,
    isLoading,
    error,
    progress,
    isFirst,
    isLast,
    isComplete,
    isMergeLoading,
    validationResult,
    // Actions
    handleSkip,
    handleDismiss,
    handleMerge,
    handleBack,
    handleFinish,
    handleClearError,
    nextBatchGroup,
    previousBatchGroup,
  };
};

export type { BatchProgress };
