// SPDX-License-Identifier: EUPL-1.2
/**
 * BatchReviewControls Components
 *
 * Sub-components for batch review navigation and progress display:
 * - Header with accessible progress bar
 * - Navigation controls with keyboard support
 */

import React from 'react';
import { FaArrowLeft, FaArrowRight, FaStepForward } from 'react-icons/fa';
import type { BatchProgress } from '../hooks/useBatchReviewState';

interface BatchReviewHeaderProps {
  progress: BatchProgress | null;
  onBack: () => void;
}

/**
 * Header component for batch review with progress bar and stats
 */
export const BatchReviewHeader: React.FC<BatchReviewHeaderProps> = ({
  progress,
  onBack,
}) => {
  const progressPercentage = progress?.percentage || 0;
  const currentItem = progress?.current || 0;
  const totalItems = progress?.total || 0;

  return (
    <header
      className="rounded-lg border bg-card p-4"
      data-testid="batch-review-header"
    >
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 rounded px-2 py-1"
            aria-label="Go back to duplicate list"
            data-testid="batch-review-back-button"
          >
            <FaArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to List
          </button>
        </div>
        <div
          className="text-sm font-medium"
          aria-live="polite"
          data-testid="batch-review-progress-text"
        >
          Reviewing {currentItem} of {totalItems}
        </div>
      </div>

      {/* Progress Bar */}
      <div className="space-y-2">
        <div
          className="h-2 w-full rounded-full bg-muted"
          role="progressbar"
          aria-valuenow={progressPercentage}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Batch review progress: ${progressPercentage}% complete`}
          data-testid="batch-review-progress-bar"
        >
          <div
            className="h-2 rounded-full bg-primary transition-all duration-300"
            style={{ width: `${progressPercentage}%` }}
            aria-hidden="true"
          />
        </div>
        <div
          className="flex justify-between text-xs text-muted-foreground"
          aria-label="Batch review statistics"
          data-testid="batch-review-stats"
        >
          <span data-testid="batch-review-reviewed-count">
            {progress?.reviewed || 0} reviewed
          </span>
          <div className="flex gap-4">
            <span
              className="text-success-600"
              data-testid="batch-review-merged-count"
            >
              {progress?.merged || 0} merged
            </span>
            <span
              className="text-warning-600"
              data-testid="batch-review-skipped-count"
            >
              {progress?.skipped || 0} skipped
            </span>
            <span
              className="text-gray-600"
              data-testid="batch-review-dismissed-count"
            >
              {progress?.dismissed || 0} dismissed
            </span>
          </div>
        </div>
      </div>
    </header>
  );
};

interface BatchReviewNavigationProps {
  isFirst: boolean;
  isLast: boolean;
  isLoading: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onSkip: () => void;
}

/**
 * Navigation controls for batch review with keyboard accessibility
 */
export const BatchReviewNavigation: React.FC<BatchReviewNavigationProps> = ({
  isFirst,
  isLast,
  isLoading,
  onPrevious,
  onNext,
  onSkip,
}) => (
  <nav
    className="flex items-center justify-between rounded-lg border bg-card p-4"
    aria-label="Batch review navigation"
    data-testid="batch-review-navigation"
  >
    <button
      type="button"
      onClick={onPrevious}
      disabled={isFirst || isLoading}
      className="inline-flex items-center gap-2 rounded-md border bg-background px-4 py-2 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
      aria-label="Go to previous duplicate group"
      aria-disabled={isFirst || isLoading}
      data-testid="batch-review-prev-button"
    >
      <FaArrowLeft className="h-4 w-4" aria-hidden="true" />
      Previous
    </button>

    <div
      className="flex items-center gap-2"
      role="group"
      aria-label="Skip action"
    >
      <button
        type="button"
        onClick={onSkip}
        disabled={isLoading}
        className="inline-flex items-center gap-2 rounded-md border bg-background px-4 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
        aria-label="Skip this duplicate group and move to the next"
        aria-disabled={isLoading}
        data-testid="batch-review-skip-button"
      >
        <FaStepForward className="h-4 w-4" aria-hidden="true" />
        Skip
      </button>
    </div>

    <button
      type="button"
      onClick={onNext}
      disabled={isLast || isLoading}
      className="inline-flex items-center gap-2 rounded-md border bg-background px-4 py-2 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
      aria-label="Go to next duplicate group"
      aria-disabled={isLast || isLoading}
      data-testid="batch-review-next-button"
    >
      Next
      <FaArrowRight className="h-4 w-4" aria-hidden="true" />
    </button>
  </nav>
);
