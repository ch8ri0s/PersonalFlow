// SPDX-License-Identifier: EUPL-1.2
/**
 * BatchReviewStates Components
 *
 * Accessible sub-components for rendering different states of the batch review:
 * - Error state with alert role
 * - Loading state with status role
 * - No session state
 * - Complete state with summary
 */

import React from 'react';
import { FaArrowLeft, FaTimes, FaCheck } from 'react-icons/fa';
import type { BatchProgress } from '../hooks/useBatchReviewState';

interface BatchReviewErrorProps {
  error: string;
  onClearError: () => void;
}

/**
 * Error state for batch review with accessible alert pattern
 */
export const BatchReviewError: React.FC<BatchReviewErrorProps> = ({
  error,
  onClearError,
}) => {
  const headingId = 'batch-review-error-heading';

  return (
    <div
      className="rounded-lg border border-error-300 bg-error-50 p-6"
      role="alert"
      aria-labelledby={headingId}
      data-testid="batch-review-error"
    >
      <div className="flex items-start gap-3">
        <FaTimes className="h-5 w-5 text-error-600 mt-0.5" aria-hidden="true" />
        <div className="flex-1">
          <h3
            id={headingId}
            className="font-medium text-error-700"
            data-testid="batch-review-error-title"
          >
            Error
          </h3>
          <p
            className="mt-1 text-sm text-error-700"
            data-testid="batch-review-error-message"
          >
            {error}
          </p>
          <button
            type="button"
            onClick={onClearError}
            className="mt-3 text-sm font-medium text-error-700 hover:text-error-700 focus:outline-none focus:ring-2 focus:ring-error-500 focus:ring-offset-2 rounded px-1"
            aria-label="Dismiss error message"
            data-testid="batch-review-error-dismiss-button"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * Loading state for batch review with accessible status
 */
export const BatchReviewLoading: React.FC = () => (
  <div
    className="flex h-64 items-center justify-center"
    role="status"
    aria-live="polite"
    aria-busy="true"
    data-testid="batch-review-loading"
  >
    <div className="text-center">
      <div
        className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-primary border-r-transparent"
        aria-hidden="true"
      />
      <p
        className="mt-4 text-sm text-muted-foreground"
        data-testid="batch-review-loading-text"
      >
        Loading batch review...
      </p>
    </div>
  </div>
);

interface BatchReviewNoSessionProps {
  onBack: () => void;
}

/**
 * No active session state for batch review
 */
export const BatchReviewNoSession: React.FC<BatchReviewNoSessionProps> = ({
  onBack,
}) => {
  const headingId = 'batch-review-no-session-heading';
  const descriptionId = 'batch-review-no-session-description';

  return (
    <section
      className="rounded-lg border border-dashed p-8 text-center"
      aria-labelledby={headingId}
      aria-describedby={descriptionId}
      data-testid="batch-review-no-session"
    >
      <h2
        id={headingId}
        className="text-lg font-medium"
        data-testid="batch-review-no-session-title"
      >
        No active batch session
      </h2>
      <p
        id={descriptionId}
        className="mt-2 text-sm text-muted-foreground"
        data-testid="batch-review-no-session-description"
      >
        Start a batch review from the duplicates list
      </p>
      <button
        type="button"
        onClick={onBack}
        className="mt-4 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
        aria-label="Go back to duplicates list"
        data-testid="batch-review-go-to-duplicates-button"
      >
        <FaArrowLeft className="h-4 w-4" aria-hidden="true" />
        Go to Duplicates
      </button>
    </section>
  );
};

interface BatchReviewCompleteProps {
  progress: BatchProgress | null;
  onFinish: () => void;
}

/**
 * Complete state for batch review with summary statistics
 */
export const BatchReviewComplete: React.FC<BatchReviewCompleteProps> = ({
  progress,
  onFinish,
}) => {
  const headingId = 'batch-review-complete-heading';
  const totalGroups = progress?.total || 0;
  const mergedCount = progress?.merged || 0;
  const skippedCount = progress?.skipped || 0;
  const dismissedCount = progress?.dismissed || 0;

  return (
    <div className="space-y-6" data-testid="batch-review-complete">
      <section
        className="rounded-lg border bg-success-50 border-success-200 p-8 text-center"
        aria-labelledby={headingId}
      >
        <FaCheck
          className="mx-auto h-12 w-12 text-success-600"
          aria-hidden="true"
        />
        <h2
          id={headingId}
          className="mt-4 text-xl font-semibold text-success-800"
          data-testid="batch-review-complete-title"
        >
          Batch Review Complete
        </h2>
        <p
          className="mt-2 text-sm text-success-700"
          data-testid="batch-review-complete-description"
        >
          You have reviewed all {totalGroups} duplicate group
          {totalGroups !== 1 ? 's' : ''} in this batch.
        </p>

        {/* Summary Stats */}
        <div
          className="mt-6 grid grid-cols-3 gap-4 max-w-md mx-auto"
          role="group"
          aria-label="Batch review summary statistics"
          data-testid="batch-review-complete-stats"
        >
          <div
            className="rounded-lg bg-white p-4 shadow-sm"
            data-testid="batch-review-complete-merged-stat"
          >
            <div
              className="text-2xl font-bold text-success-600"
              aria-hidden="true"
            >
              {mergedCount}
            </div>
            <div className="text-xs text-muted-foreground">Merged</div>
            <span className="sr-only">{mergedCount} groups merged</span>
          </div>
          <div
            className="rounded-lg bg-white p-4 shadow-sm"
            data-testid="batch-review-complete-skipped-stat"
          >
            <div
              className="text-2xl font-bold text-warning-600"
              aria-hidden="true"
            >
              {skippedCount}
            </div>
            <div className="text-xs text-muted-foreground">Skipped</div>
            <span className="sr-only">{skippedCount} groups skipped</span>
          </div>
          <div
            className="rounded-lg bg-white p-4 shadow-sm"
            data-testid="batch-review-complete-dismissed-stat"
          >
            <div
              className="text-2xl font-bold text-gray-600"
              aria-hidden="true"
            >
              {dismissedCount}
            </div>
            <div className="text-xs text-muted-foreground">Dismissed</div>
            <span className="sr-only">{dismissedCount} groups dismissed</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onFinish}
          className="mt-6 inline-flex items-center gap-2 rounded-md bg-primary px-6 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
          aria-label="Finish batch review and return to list"
          data-testid="batch-review-finish-button"
        >
          <FaCheck className="h-4 w-4" aria-hidden="true" />
          Finish
        </button>
      </section>
    </div>
  );
};
