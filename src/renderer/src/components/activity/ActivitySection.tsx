// SPDX-License-Identifier: EUPL-1.2
/**
 * ActivitySection - Sidebar activity panel
 * Story 15.2 Task 4: Shows up to 3 activity cards with header badge.
 *
 * Hidden entirely when no activities exist.
 * Includes aria-live region for screen reader updates.
 */

import React from 'react';
import { useTranslation } from '../../hooks';
import { ActivityCard } from './ActivityCard';
import type { ActivityItem } from '../../hooks/activity/useActivityCenter';
import type { StageTimestamp } from './ActivityStepList';

export interface ActivitySectionProps {
  activities: ActivityItem[];
  activeCount: number;
  onCancel: (id: string) => void;
  onRetry?: (id: string) => void;
  onDismiss?: (id: string) => void;
  onNavigate?: (path: string) => void;
  getStageTimestamps?: (activityId: string) => StageTimestamp[];
}

const MAX_VISIBLE = 3;

export const ActivitySection: React.FC<ActivitySectionProps> = ({
  activities,
  activeCount,
  onCancel,
  onRetry,
  onDismiss,
  onNavigate,
  getStageTimestamps,
}) => {
  const { t } = useTranslation();

  if (activities.length === 0) {
    return null;
  }

  const visibleActivities = activities.slice(0, MAX_VISIBLE);
  const hasMore = activities.length > MAX_VISIBLE;

  return (
    <section aria-label={t('activity.title')} className="px-2 py-2">
      {/* Header */}
      <div className="flex items-center gap-2 px-1 mb-1.5">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          {t('activity.title')}
        </span>
        {activeCount > 0 && (
          <span
            className="inline-flex items-center justify-center h-4 min-w-4 px-1 rounded-full bg-info-600 text-white text-[10px] font-medium"
            aria-label={t('activity.activeCount', { count: activeCount })}
          >
            {activeCount}
          </span>
        )}
      </div>

      {/* Activity list with aria-live for status change announcements */}
      <div aria-live="polite" aria-atomic="false">
        <ul className="space-y-1.5">
          {visibleActivities.map((activity) => (
            <ActivityCard
              key={activity.id}
              activity={activity}
              onCancel={onCancel}
              onRetry={onRetry}
              onDismiss={onDismiss}
              onNavigate={onNavigate}
              stageTimestamps={getStageTimestamps?.(activity.id) ?? []}
            />
          ))}
        </ul>
      </div>

      {/* View all link */}
      {hasMore && (
        <button
          onClick={() => onNavigate?.('/activity')}
          className="w-full text-center text-xs text-muted-foreground hover:text-foreground mt-1.5 py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 rounded"
        >
          {t('activity.viewAll')}
        </button>
      )}
    </section>
  );
};
