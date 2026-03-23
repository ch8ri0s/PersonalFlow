// SPDX-License-Identifier: EUPL-1.2
/**
 * ActivityDetailPanel - Expanded detail view container
 * Story 15.4 Task 4.7: Contains ActivityStepList + ActivityCompletionSummary.
 * Rendered inside CollapsibleContent within ActivityCard.
 */

import React from 'react';
import { useTranslation } from '../../hooks';
import { ActivityStepList } from './ActivityStepList';
import { ActivityCompletionSummary } from './ActivityCompletionSummary';
import type { ActivityItem } from '../../hooks/activity/useActivityCenter';
import type { StageTimestamp } from './ActivityStepList';

export interface ActivityDetailPanelProps {
  activity: ActivityItem;
  stageTimestamps: StageTimestamp[];
}

export const ActivityDetailPanel: React.FC<ActivityDetailPanelProps> = ({
  activity,
  stageTimestamps,
}) => {
  const { t } = useTranslation();

  return (
    <div
      role="region"
      aria-label={t('activity.detail.panelLabel', { title: activity.title })}
      className="mt-1 pt-1 border-t border-border/30"
    >
      <ActivityStepList activity={activity} stageTimestamps={stageTimestamps} />
      {activity.status === 'completed' && (
        <ActivityCompletionSummary activity={activity} />
      )}
    </div>
  );
};
