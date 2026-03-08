// SPDX-License-Identifier: EUPL-1.2
/**
 * BatchSessionSummary Component
 *
 * Displays summary statistics for a batch review session.
 * Shows counts of merged, skipped, dismissed items, and overall progress.
 * Can be used inline within BatchReviewQueue or as a standalone summary card.
 */

import React from 'react';
import {
  FaCheck,
  FaStepForward,
  FaBan,
  FaClock,
  FaObjectUngroup,
} from 'react-icons/fa';
import type { BatchSession } from '../../hooks/domain/useDuplicateDetection';
import { useTranslation } from '../../hooks';

interface BatchSessionSummaryProps {
  /** The batch session to display statistics for */
  session: BatchSession;
  /** Display variant: 'compact' for inline, 'full' for standalone card */
  variant?: 'compact' | 'full';
  /** Optional CSS class name */
  className?: string;
}

interface StatItemProps {
  icon: React.ReactNode;
  label: string;
  value: number;
  color: string;
  percentage?: number;
}

const StatItem: React.FC<StatItemProps> = ({
  icon,
  label,
  value,
  color,
  percentage,
}) => (
  <div className="flex flex-col items-center p-3 rounded-lg bg-background/50">
    <div className={`text-${color} mb-1`}>{icon}</div>
    <div className={`text-2xl font-bold text-${color}`}>{value}</div>
    <div className="text-xs text-muted-foreground">{label}</div>
    {percentage !== undefined && (
      <div className="text-xs text-muted-foreground mt-1">
        ({percentage.toFixed(0)}%)
      </div>
    )}
  </div>
);

export const BatchSessionSummary: React.FC<BatchSessionSummaryProps> = ({
  session,
  variant = 'full',
  className = '',
}) => {
  const { tDuplicates } = useTranslation();
  const {
    totalCount,
    reviewedCount,
    mergedCount,
    skippedCount,
    dismissedCount,
  } = session;

  const remainingCount = totalCount - reviewedCount;
  const progressPercentage =
    totalCount > 0 ? (reviewedCount / totalCount) * 100 : 0;
  const mergedPercentage =
    totalCount > 0 ? (mergedCount / totalCount) * 100 : 0;
  const skippedPercentage =
    totalCount > 0 ? (skippedCount / totalCount) * 100 : 0;
  const dismissedPercentage =
    totalCount > 0 ? (dismissedCount / totalCount) * 100 : 0;

  if (variant === 'compact') {
    return (
      <div
        className={`flex items-center gap-4 text-sm ${className}`}
        data-testid="batch-session-summary-compact"
      >
        <span className="text-muted-foreground">
          {reviewedCount}/{totalCount} reviewed
        </span>
        <span className="text-success-600 flex items-center gap-1">
          <FaCheck className="h-3 w-3" />
          {mergedCount}
        </span>
        <span className="text-warning-600 flex items-center gap-1">
          <FaStepForward className="h-3 w-3" />
          {skippedCount}
        </span>
        <span className="text-gray-500 flex items-center gap-1">
          <FaBan className="h-3 w-3" />
          {dismissedCount}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`rounded-lg border bg-card p-6 ${className}`}
      data-testid="batch-session-summary"
    >
      <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
        <FaObjectUngroup className="h-5 w-5 text-primary" />
        Batch Review Summary
      </h3>

      {/* Progress Section */}
      <div className="mb-6">
        <div className="flex justify-between text-sm mb-2">
          <span className="text-muted-foreground">Overall Progress</span>
          <span className="font-medium">
            {reviewedCount} of {totalCount} ({progressPercentage.toFixed(0)}%)
          </span>
        </div>
        <div className="h-3 w-full rounded-full bg-muted overflow-hidden">
          <div
            className="h-full rounded-full bg-primary transition-all duration-300"
            style={{ width: `${progressPercentage}%` }}
          />
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-4 gap-3">
        <StatItem
          icon={<FaCheck className="h-5 w-5" />}
          label={tDuplicates('merged')}
          value={mergedCount}
          color="success-600"
          percentage={mergedPercentage}
        />
        <StatItem
          icon={<FaStepForward className="h-5 w-5" />}
          label={tDuplicates('skipped')}
          value={skippedCount}
          color="warning-600"
          percentage={skippedPercentage}
        />
        <StatItem
          icon={<FaBan className="h-5 w-5" />}
          label={tDuplicates('dismissed')}
          value={dismissedCount}
          color="gray-500"
          percentage={dismissedPercentage}
        />
        <StatItem
          icon={<FaClock className="h-5 w-5" />}
          label={tDuplicates('remaining')}
          value={remainingCount}
          color="info-600"
        />
      </div>

      {/* Breakdown Bar */}
      {totalCount > 0 && reviewedCount > 0 && (
        <div className="mt-6">
          <div className="text-sm text-muted-foreground mb-2">
            Decision Breakdown
          </div>
          <div className="h-4 w-full rounded-full bg-muted overflow-hidden flex">
            {mergedCount > 0 && (
              <div
                className="h-full bg-success-600 transition-all duration-300"
                style={{ width: `${(mergedCount / totalCount) * 100}%` }}
                title={`Merged: ${mergedCount}`}
              />
            )}
            {skippedCount > 0 && (
              <div
                className="h-full bg-warning-600 transition-all duration-300"
                style={{ width: `${(skippedCount / totalCount) * 100}%` }}
                title={`Skipped: ${skippedCount}`}
              />
            )}
            {dismissedCount > 0 && (
              <div
                className="h-full bg-gray-400 transition-all duration-300"
                style={{ width: `${(dismissedCount / totalCount) * 100}%` }}
                title={`Dismissed: ${dismissedCount}`}
              />
            )}
            {remainingCount > 0 && (
              <div
                className="h-full bg-info-200 transition-all duration-300"
                style={{ width: `${(remainingCount / totalCount) * 100}%` }}
                title={`Remaining: ${remainingCount}`}
              />
            )}
          </div>
          <div className="flex justify-between mt-2 text-xs text-muted-foreground">
            <div className="flex items-center gap-1">
              <div className="w-2 h-2 rounded-full bg-success-600" />
              {tDuplicates('merged')}
            </div>
            <div className="flex items-center gap-1">
              <div className="w-2 h-2 rounded-full bg-warning-600" />
              {tDuplicates('skipped')}
            </div>
            <div className="flex items-center gap-1">
              <div className="w-2 h-2 rounded-full bg-gray-400" />
              {tDuplicates('dismissed')}
            </div>
            <div className="flex items-center gap-1">
              <div className="w-2 h-2 rounded-full bg-info-200" />
              {tDuplicates('remaining')}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
