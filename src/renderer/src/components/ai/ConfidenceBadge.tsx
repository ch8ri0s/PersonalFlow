// SPDX-License-Identifier: EUPL-1.2
/**
 * ConfidenceBadge Component
 *
 * Displays AI confidence levels with appropriate styling and accessibility.
 * Supports high/medium/low levels with visual and text indicators.
 */

import * as React from 'react';
import { Badge } from '../../ui/shadcn/badge';
import { cn } from '../../lib/utils';
import type { ConfidenceLevel } from '../../types/ai-confidence';
import {
  confidenceToLevel,
  confidenceToPercentage,
  confidenceToLabel,
  getConfidenceAriaLabel,
  requiresReview,
} from '../../utils/ai/confidence';

/**
 * Style mappings for each confidence level
 */
const levelStyles: Record<ConfidenceLevel, string> = {
  high: 'bg-green-100 text-green-800 border-green-200 dark:bg-green-900/30 dark:text-green-200 dark:border-green-800',
  medium:
    'bg-yellow-100 text-yellow-800 border-yellow-200 dark:bg-yellow-900/30 dark:text-yellow-200 dark:border-yellow-800',
  low: 'bg-red-100 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-200 dark:border-red-800',
};

/**
 * Icon components for each level
 */
const levelIcons: Record<ConfidenceLevel, React.ReactNode> = {
  high: (
    <svg
      className="h-3 w-3"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M5 13l4 4L19 7"
      />
    </svg>
  ),
  medium: (
    <svg
      className="h-3 w-3"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M12 9v2m0 4h.01"
      />
    </svg>
  ),
  low: (
    <svg
      className="h-3 w-3"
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
  ),
};

export interface ConfidenceBadgeProps {
  /** Confidence score (0-1) */
  confidence: number;
  /** Whether to show the percentage value */
  showPercentage?: boolean;
  /** Whether to show an icon */
  showIcon?: boolean;
  /** Additional CSS classes */
  className?: string;
  /** Whether to show review recommendation for low confidence */
  showReviewHint?: boolean;
  /** Size variant */
  size?: 'sm' | 'md' | 'lg';
}

/**
 * ConfidenceBadge - Visual indicator for AI confidence levels
 */
export const ConfidenceBadge = ({
  confidence,
  showPercentage = false,
  showIcon = true,
  className,
  showReviewHint = true,
  size = 'md',
}: ConfidenceBadgeProps) => {
  const level = confidenceToLevel(confidence);
  const label = showPercentage
    ? confidenceToPercentage(confidence)
    : confidenceToLabel(level);
  const ariaLabel = getConfidenceAriaLabel(confidence);
  const needsReview = requiresReview(confidence);

  const sizeClasses = {
    sm: 'text-xs px-1.5 py-0.5',
    md: 'text-xs px-2.5 py-0.5',
    lg: 'text-sm px-3 py-1',
  };

  return (
    <Badge
      variant="outline"
      className={cn(
        levelStyles[level],
        sizeClasses[size],
        'inline-flex items-center gap-1',
        className
      )}
      role="status"
      aria-label={ariaLabel}
      title={
        needsReview && showReviewHint
          ? 'Review recommended - AI confidence is low for this suggestion'
          : undefined
      }
    >
      {showIcon && levelIcons[level]}
      <span>{label}</span>
      {showReviewHint && needsReview && (
        <span className="ml-1 opacity-75">Review</span>
      )}
    </Badge>
  );
};

/**
 * ConfidenceIndicator - Inline text indicator for confidence
 */
export interface ConfidenceIndicatorProps {
  /** Confidence score (0-1) */
  confidence: number;
  /** Additional CSS classes */
  className?: string;
}

export const ConfidenceIndicator = ({
  confidence,
  className,
}: ConfidenceIndicatorProps) => {
  const level = confidenceToLevel(confidence);
  const percentage = confidenceToPercentage(confidence);
  const ariaLabel = getConfidenceAriaLabel(confidence);

  const textColors: Record<ConfidenceLevel, string> = {
    high: 'text-green-600 dark:text-green-400',
    medium: 'text-yellow-600 dark:text-yellow-400',
    low: 'text-red-600 dark:text-red-400',
  };

  return (
    <span
      className={cn('text-sm font-medium', textColors[level], className)}
      role="status"
      aria-label={ariaLabel}
    >
      {percentage}
    </span>
  );
};
