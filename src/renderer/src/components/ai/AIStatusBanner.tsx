// SPDX-License-Identifier: EUPL-1.2
/**
 * AIStatusBanner Component
 *
 * Displays a banner when AI is operating in degraded mode (using Transformers.js fallback).
 * Provides user awareness that AI operations may be slower than normal.
 *
 * @implements P1 fix for adversarial finding #3 - Silent fallback to slower provider
 */

import * as React from 'react';
import { useAIStatus } from '../../hooks/ai/useAIStatus';
import { cn } from '../../lib/utils';

export interface AIStatusBannerProps {
  /** Additional CSS classes */
  className?: string;
  /** Position of the banner */
  position?: 'top' | 'inline';
  /** Whether the banner can be dismissed */
  dismissible?: boolean;
}

/**
 * Banner to inform users about AI provider status
 */
export const AIStatusBanner = ({
  className,
  position = 'inline',
  dismissible = true,
}: AIStatusBannerProps) => {
  const { status, isAvailable, isLoading } = useAIStatus();
  const [isDismissed, setIsDismissed] = React.useState(false);

  // Reset dismissed state when provider changes
  React.useEffect(() => {
    setIsDismissed(false);
  }, [status?.provider]);

  // Don't show while loading
  if (isLoading || !status) {
    return null;
  }

  // Don't show if dismissed
  if (isDismissed && dismissible) {
    return null;
  }

  // Don't show if AI is unavailable (different component handles that)
  if (!isAvailable) {
    return null;
  }

  // Check if using Transformers.js fallback (slower)
  const isUsingFallback = status.provider === 'transformers';
  const ollamaDetails = status.providerDetails?.['ollama'];
  const ollamaWasAvailable = ollamaDetails && !ollamaDetails.available;

  // Only show banner if we're on fallback and Ollama exists but is unavailable
  if (!isUsingFallback || !ollamaWasAvailable) {
    return null;
  }

  const handleDismiss = () => {
    setIsDismissed(true);
  };

  const positionClasses = {
    top: 'fixed top-0 left-0 right-0 z-50',
    inline: '',
  };

  return (
    <div
      className={cn(
        'flex items-center justify-between gap-4 px-4 py-2 rounded-md',
        'bg-warning-100 dark:bg-warning-800/30 text-warning-800 dark:text-warning-400',
        'border border-warning-200 dark:border-warning-800',
        positionClasses[position],
        className
      )}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-3">
        <svg
          className="h-5 w-5 flex-shrink-0"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
          />
        </svg>
        <div className="text-sm">
          <span className="font-medium">Using local AI (slower)</span>
          <span className="mx-2 text-warning-600 dark:text-warning-400">|</span>
          <span className="text-warning-600 dark:text-warning-400">
            Ollama is unavailable. AI operations may take 5-10 seconds.
          </span>
        </div>
      </div>

      {dismissible && (
        <button
          onClick={handleDismiss}
          className="p-1 rounded-md hover:bg-warning-200 dark:hover:bg-warning-800 transition-colors"
          aria-label="Dismiss notification"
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
              d="M6 18L18 6M6 6l12 12"
            />
          </svg>
        </button>
      )}
    </div>
  );
};

/**
 * Compact indicator for AI status in headers/toolbars
 */
export const AIStatusIndicator = ({ className }: { className?: string }) => {
  const { status, isAvailable, isLoading } = useAIStatus();

  if (isLoading || !status) {
    return null;
  }

  // Determine status color and text
  let statusColor = 'text-success-600';
  let statusText = 'AI Ready';
  let icon = (
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
    />
  );

  if (!isAvailable) {
    statusColor = 'text-error-500';
    statusText = 'AI Unavailable';
    icon = (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    );
  } else if (status.provider === 'transformers') {
    statusColor = 'text-warning-600';
    statusText = 'AI (Slow Mode)';
    icon = (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    );
  }

  return (
    <div
      className={cn(
        'flex items-center gap-1.5 text-xs',
        statusColor,
        className
      )}
      title={`Provider: ${status.provider || 'none'}`}
    >
      <svg
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        {icon}
      </svg>
      <span>{statusText}</span>
    </div>
  );
};

export default AIStatusBanner;
