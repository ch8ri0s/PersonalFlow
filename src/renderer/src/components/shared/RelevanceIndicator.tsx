// SPDX-License-Identifier: EUPL-1.2
/**
 * RelevanceIndicator Component
 *
 * Story 3.2: Semantic Search Across Knowledge Graph
 *
 * Displays search result relevance with:
 * - Visual relevance bar showing similarity percentage
 * - Accessibility support (ARIA labels, not color-only)
 * - Fallback indicator when using text search
 */

import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../utils/cn';

/**
 * Relevance level for styling
 */
type RelevanceLevel = 'high' | 'medium' | 'low';

/**
 * Get relevance level from similarity score
 * - High: >= 0.8 (80%+)
 * - Medium: >= 0.6 (60-79%)
 * - Low: < 0.6 (below 60%)
 */
function getRelevanceLevel(similarity: number): RelevanceLevel {
  if (similarity >= 0.8) return 'high';
  if (similarity >= 0.6) return 'medium';
  return 'low';
}

/**
 * Style mappings for each relevance level
 */
const levelStyles: Record<RelevanceLevel, { bar: string; text: string }> = {
  high: {
    bar: 'bg-success-600 dark:bg-success-400',
    text: 'text-success-700 dark:text-success-300',
  },
  medium: {
    bar: 'bg-warning-600 dark:bg-warning-400',
    text: 'text-warning-600 dark:text-warning-400',
  },
  low: {
    bar: 'bg-orange-500 dark:bg-orange-400',
    text: 'text-orange-700 dark:text-orange-300',
  },
};

/**
 * Props for RelevanceIndicator
 */
export interface RelevanceIndicatorProps {
  /** Similarity score (0-1) */
  similarity: number | undefined;
  /** Whether this result is from fallback text search */
  isFallback?: boolean;
  /** Whether to show the percentage value */
  showPercentage?: boolean;
  /** Whether to show the relevance bar */
  showBar?: boolean;
  /** Size variant */
  size?: 'sm' | 'md' | 'lg';
  /** Additional CSS classes */
  className?: string;
}

/**
 * RelevanceIndicator - Visual indicator for search result relevance
 */
export const RelevanceIndicator: React.FC<RelevanceIndicatorProps> = ({
  similarity,
  isFallback = false,
  showPercentage = true,
  showBar = true,
  size = 'md',
  className,
}) => {
  const { t } = useTranslation();

  // Handle fallback case (no semantic similarity available)
  if (isFallback || similarity === undefined) {
    return (
      <div
        className={cn(
          'inline-flex items-center gap-1.5',
          size === 'sm' && 'text-xs',
          size === 'md' && 'text-sm',
          size === 'lg' && 'text-base',
          className
        )}
        role="status"
        aria-label={t(
          'search.textMatchOnly',
          'Text match (semantic search unavailable)'
        )}
      >
        <span
          className="text-muted-foreground"
          title={t(
            'search.fallbackTooltip',
            'This result was found using text search. Semantic relevance is not available.'
          )}
        >
          {t('search.textMatch', 'Text match')}
        </span>
      </div>
    );
  }

  const percentage = Math.round(similarity * 100);
  const level = getRelevanceLevel(similarity);
  const styles = levelStyles[level];

  const sizeClasses = {
    sm: { container: 'gap-1', bar: 'h-1 w-12', text: 'text-xs' },
    md: { container: 'gap-1.5', bar: 'h-1.5 w-16', text: 'text-sm' },
    lg: { container: 'gap-2', bar: 'h-2 w-20', text: 'text-base' },
  };

  const ariaLabel = t('search.relevanceScore', {
    defaultValue: '{{percentage}}% relevance',
    percentage,
  });

  return (
    <div
      className={cn(
        'inline-flex items-center',
        sizeClasses[size].container,
        className
      )}
      role="status"
      aria-label={ariaLabel}
    >
      {showBar && (
        <div
          className={cn(
            'rounded-full bg-muted overflow-hidden',
            sizeClasses[size].bar
          )}
          aria-hidden="true"
        >
          <div
            className={cn('h-full rounded-full transition-all', styles.bar)}
            style={{ width: `${percentage}%` }}
          />
        </div>
      )}
      {showPercentage && (
        <span
          className={cn(
            'font-medium tabular-nums',
            sizeClasses[size].text,
            styles.text
          )}
        >
          {percentage}%
        </span>
      )}
    </div>
  );
};

/**
 * Props for RelevanceBadge
 */
export interface RelevanceBadgeProps {
  /** Similarity score (0-1) */
  similarity: number | undefined;
  /** Whether this result is from fallback text search */
  isFallback?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * RelevanceBadge - Compact badge version of relevance indicator
 */
export const RelevanceBadge: React.FC<RelevanceBadgeProps> = ({
  similarity,
  isFallback = false,
  className,
}) => {
  const { t } = useTranslation();

  if (isFallback || similarity === undefined) {
    return (
      <span
        className={cn(
          'inline-flex items-center rounded-full px-2 py-0.5 text-xs',
          'bg-muted text-muted-foreground',
          className
        )}
        role="status"
        aria-label={t('search.textMatchOnly', 'Text match only')}
      >
        {t('search.text', 'Text')}
      </span>
    );
  }

  const percentage = Math.round(similarity * 100);
  const level = getRelevanceLevel(similarity);

  const badgeStyles: Record<RelevanceLevel, string> = {
    high: 'bg-success-100 text-success-800 dark:bg-success-950/30 dark:text-success-300',
    medium:
      'bg-warning-100 text-warning-800 dark:bg-warning-800/30 dark:text-warning-400',
    low: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-200',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium tabular-nums',
        badgeStyles[level],
        className
      )}
      role="status"
      aria-label={t('search.relevanceScore', {
        defaultValue: '{{percentage}}% relevance',
        percentage,
      })}
    >
      {percentage}%
    </span>
  );
};

/**
 * Props for FallbackWarning
 */
export interface FallbackWarningProps {
  /** Additional CSS classes */
  className?: string;
}

/**
 * FallbackWarning - Banner indicating partial results from text search fallback
 */
export const FallbackWarning: React.FC<FallbackWarningProps> = ({
  className,
}) => {
  const { t } = useTranslation();

  return (
    <div
      className={cn(
        'flex items-center gap-2 rounded-md border border-warning-200 bg-warning-50 px-3 py-2 text-sm text-warning-800',
        'dark:border-warning-800 dark:bg-warning-800/30 dark:text-warning-400',
        className
      )}
      role="alert"
    >
      <svg
        className="h-4 w-4 flex-shrink-0"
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
      <span>
        {t(
          'search.partialResults',
          'Some results may be incomplete. Semantic search is not available for all entities.'
        )}
      </span>
    </div>
  );
};

export default RelevanceIndicator;
