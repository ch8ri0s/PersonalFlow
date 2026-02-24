// SPDX-License-Identifier: EUPL-1.2
 
/* Component handles multiple conditional render states (error, loading, no-session, complete, active) */

/**
 * BatchReviewQueue Component
 *
 * Provides a sequential review interface for batch duplicate review.
 * Shows navigation controls, progress indicator, and integrates with
 * SideBySideComparisonView for reviewing individual duplicate groups.
 */

import React from 'react';
import { useBatchReviewState, useBatchKeyboardShortcuts } from './hooks';
import {
  BatchReviewError,
  BatchReviewLoading,
  BatchReviewNoSession,
  BatchReviewComplete,
  BatchReviewHeader,
  BatchReviewNavigation,
} from './components';
import { SideBySideComparisonView } from './SideBySideComparisonView';

interface BatchReviewQueueProps {
  /** Optional batch ID override (if not using route param) */
  batchId?: string;
  /** Called when batch review is complete or cancelled */
  onComplete?: () => void;
}

export const BatchReviewQueue: React.FC<BatchReviewQueueProps> = ({
  batchId,
  onComplete,
}) => {
  const state = useBatchReviewState({ batchId, onComplete });

  // Set up keyboard shortcuts
  useBatchKeyboardShortcuts({
    isLoading: state.isLoading,
    batchSession: state.batchSession,
    isFirst: state.isFirst,
    isLast: state.isLast,
    currentBatchGroup: state.currentBatchGroup,
    nextBatchGroup: state.nextBatchGroup,
    previousBatchGroup: state.previousBatchGroup,
    handleSkip: state.handleSkip,
    handleDismiss: state.handleDismiss,
    handleBack: state.handleBack,
  });

  // Error state
  if (state.error) {
    return (
      <BatchReviewError
        error={state.error}
        onClearError={state.handleClearError}
      />
    );
  }

  // Loading state
  if (state.isLoading && !state.batchSession) {
    return <BatchReviewLoading />;
  }

  // No batch session
  if (!state.batchSession) {
    return <BatchReviewNoSession onBack={state.handleBack} />;
  }

  // Batch complete state
  if (state.isComplete) {
    return (
      <BatchReviewComplete
        progress={state.progress}
        onFinish={state.handleFinish}
      />
    );
  }

  return (
    <div className="space-y-6" data-testid="batch-review-container">
      <BatchReviewHeader progress={state.progress} onBack={state.handleBack} />

      <BatchReviewNavigation
        isFirst={state.isFirst}
        isLast={state.isLast}
        isLoading={state.isLoading}
        onPrevious={state.previousBatchGroup}
        onNext={state.nextBatchGroup}
        onSkip={state.handleSkip}
      />

      {/* Comparison View */}
      {state.currentBatchGroup ? (
        <SideBySideComparisonView
          group={state.currentBatchGroup}
          onBack={state.handleBack}
          onDismiss={state.handleDismiss}
          onMerge={state.handleMerge}
          isMerging={state.isMergeLoading}
          validationErrors={state.validationResult?.errors || []}
          validationWarnings={state.validationResult?.warnings || []}
        />
      ) : (
        <div
          className="rounded-lg border border-dashed p-8 text-center"
          data-testid="batch-review-no-group"
        >
          <p className="text-muted-foreground">No duplicate group to display</p>
        </div>
      )}
    </div>
  );
};
