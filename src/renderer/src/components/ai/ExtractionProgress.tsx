// SPDX-License-Identifier: EUPL-1.2
/**
 * ExtractionProgress Component
 *
 * Displays AI extraction queue status and progress.
 * Shows processing indicator when extraction is in progress.
 *
 * @implements P0 fix for Story 2.2 - Processing indicator was deferred
 */

import * as React from 'react';
import { useExtractionStatus } from '../../hooks/ai/useExtractionStatus';
import { cn } from '../../lib/utils';
import { Progress } from '../../ui/shadcn/progress';

export interface ExtractionProgressProps {
  /** Additional CSS classes */
  className?: string;
  /** Show even when no items are processing (for debugging) */
  showWhenEmpty?: boolean;
  /** Compact mode for inline display */
  compact?: boolean;
}

/**
 * Simple spinner component
 */
const Spinner = () => (
  <svg
    className="h-4 w-4 animate-spin"
    fill="none"
    stroke="currentColor"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <circle
      className="opacity-25"
      cx="12"
      cy="12"
      r="10"
      stroke="currentColor"
      strokeWidth="4"
    />
    <path
      className="opacity-75"
      fill="currentColor"
      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
    />
  </svg>
);

const ErrorState = ({ className }: { className?: string }) => (
  <div
    className={cn(
      'flex items-center gap-2 text-destructive text-sm',
      className
    )}
    role="alert"
    aria-live="polite"
  >
    <svg
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
    <span>Extraction error</span>
  </div>
);

const LoadingState = ({ className }: { className?: string }) => (
  <div
    className={cn(
      'flex items-center gap-2 text-muted-foreground text-sm',
      className
    )}
    aria-busy="true"
    aria-live="polite"
  >
    <Spinner />
    <span>Loading...</span>
  </div>
);

interface CompactModeProps {
  className?: string;
  isProcessing: boolean;
  pending: number;
  estimatedSeconds: number;
}

const CompactMode = ({
  className,
  isProcessing,
  pending,
  estimatedSeconds,
}: CompactModeProps) => (
  <div
    className={cn(
      'flex items-center gap-2 text-sm',
      isProcessing ? 'text-primary' : 'text-muted-foreground',
      className
    )}
    role="status"
    aria-live="polite"
  >
    {isProcessing && <Spinner />}
    <span>
      {pending > 0
        ? `Processing ${pending} item${pending === 1 ? '' : 's'} (~${estimatedSeconds}s)`
        : 'No pending extractions'}
    </span>
  </div>
);

interface FullModeProps {
  className?: string;
  isProcessing: boolean;
  pending: number;
  progressPercent: number;
  estimatedSeconds: number;
}

const FullMode = ({
  className,
  isProcessing,
  pending,
  progressPercent,
  estimatedSeconds,
}: FullModeProps) => (
  <div
    className={cn(
      'rounded-lg border p-3',
      isProcessing
        ? 'border-primary/50 bg-primary/5'
        : 'border-border bg-muted/50',
      className
    )}
    role="status"
    aria-live="polite"
    aria-label={`Extraction queue: ${pending} items pending`}
  >
    <div className="flex items-center justify-between mb-2">
      <div className="flex items-center gap-2">
        {isProcessing && <Spinner />}
        <span className="font-medium text-sm">
          {isProcessing ? 'Processing...' : 'Extraction Queue'}
        </span>
      </div>
      <span className="text-xs text-muted-foreground">{pending} pending</span>
    </div>
    {pending > 0 && (
      <>
        <Progress value={progressPercent} className="h-1.5 mb-2" />
        <p className="text-xs text-muted-foreground">
          Estimated time: ~{estimatedSeconds} second
          {estimatedSeconds === 1 ? '' : 's'}
        </p>
      </>
    )}
    {pending === 0 && !isProcessing && (
      <p className="text-xs text-muted-foreground">
        No extractions in queue. Extract entities from text to see progress
        here.
      </p>
    )}
  </div>
);

/**
 * Extraction progress indicator component
 *
 * Shows:
 * - Number of pending extraction requests
 * - Estimated wait time
 * - Processing animation when active
 */
export const ExtractionProgress = ({
  className,
  showWhenEmpty = false,
  compact = false,
}: ExtractionProgressProps) => {
  const { status, isLoading, error } = useExtractionStatus();

  // Don't render if nothing is processing and showWhenEmpty is false
  if (
    !showWhenEmpty &&
    (!status || (status.pending === 0 && !status.isProcessing))
  ) {
    return null;
  }

  if (error) {
    return <ErrorState className={className} />;
  }

  if (isLoading && !status) {
    return <LoadingState className={className} />;
  }

  if (!status) {
    return null;
  }

  const { pending, isProcessing, estimatedWaitMs, maxSize } = status;
  const estimatedSeconds = Math.ceil(estimatedWaitMs / 1000);
  const progressPercent = Math.round(((maxSize - pending) / maxSize) * 100);

  if (compact) {
    return (
      <CompactMode
        className={className}
        isProcessing={isProcessing}
        pending={pending}
        estimatedSeconds={estimatedSeconds}
      />
    );
  }

  return (
    <FullMode
      className={className}
      isProcessing={isProcessing}
      pending={pending}
      progressPercent={progressPercent}
      estimatedSeconds={estimatedSeconds}
    />
  );
};

export default ExtractionProgress;
