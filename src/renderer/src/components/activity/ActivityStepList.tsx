// SPDX-License-Identifier: EUPL-1.2
/**
 * ActivityStepList - Vertical step-by-step progress list
 * Story 15.4 Task 2: Shows each workflow stage as a vertical ordered list
 * with status icons for completed/running/pending/failed/cancelled states.
 */

import React from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from '../../hooks';
import { WORKFLOW_STAGES } from './activityConstants';
import { activityConsentMessage } from './activityErrorMessage';
import type {
  ActivityItem,
  StageTimestamp,
} from '../../hooks/activity/useActivityCenter';

// StageTimestamp is defined in useActivityCenter and re-exported here for the
// activity components that import it from this module.
export type { StageTimestamp };

export interface ActivityStepListProps {
  activity: ActivityItem;
  stageTimestamps: StageTimestamp[];
}

function formatStageDuration(
  stageIndex: number,
  timestamps: StageTimestamp[],
  startedAt: string | null
): string | null {
  const ts = timestamps.find((t) => t.stageIndex === stageIndex);
  if (!ts) return null;

  // Find when this stage started: either previous stage completedAt or activity startedAt
  let startTime: string | null;
  if (stageIndex === 0) {
    startTime = startedAt;
  } else {
    const prev = timestamps.find((t) => t.stageIndex === stageIndex - 1);
    startTime = prev?.completedAt ?? startedAt;
  }

  if (!startTime) return null;

  const diffMs =
    new Date(ts.completedAt).getTime() - new Date(startTime).getTime();
  const seconds = Math.max(0, Math.round(diffMs / 1000));

  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (s === 0) return `${m}m`;
  return `${m}m ${s}s`;
}

export const ActivityStepList: React.FC<ActivityStepListProps> = ({
  activity,
  stageTimestamps,
}) => {
  const { t } = useTranslation();
  const stageNames = WORKFLOW_STAGES[activity.workflowType] || [];
  const stageCount = activity.totalStages || stageNames.length || 1;

  const isActivityCompleted = activity.status === 'completed';
  const isFailed = activity.status === 'failed';
  const failureText = isFailed
    ? (activityConsentMessage(activity, t) ?? activity.errorMessage)
    : null;
  const isCancelled = activity.status === 'cancelled';

  const steps = Array.from({ length: stageCount }, (_, i) => {
    const name = stageNames[i]
      ? t(stageNames[i])
      : `${t('activity.stage')} ${i + 1}`;

    // When activity is completed, ALL stages are completed regardless of completedStages count
    const isStageCompleted =
      isActivityCompleted || i < activity.completedStages;
    const isCurrent = !isActivityCompleted && i === activity.completedStages;

    let status:
      'completed' | 'running' | 'pending' | 'failed' | 'cancelled' | 'skipped';
    if (isStageCompleted) {
      status = 'completed';
    } else if (isCurrent) {
      if (isFailed) {
        status = 'failed';
      } else if (isCancelled) {
        status = 'cancelled';
      } else {
        status = 'running';
      }
    } else {
      status = isFailed || isCancelled ? 'skipped' : 'pending';
    }

    const duration = isStageCompleted
      ? formatStageDuration(i, stageTimestamps, activity.startedAt)
      : null;

    return { name, status, index: i, duration };
  });

  return (
    <ol className="space-y-1 mt-2">
      {steps.map((step) => {
        const statusLabel = t(
          `activity.detail.stage${step.status.charAt(0).toUpperCase() + step.status.slice(1)}`
        );

        return (
          <li
            key={`${step.name}-${step.index}`}
            className="flex items-center gap-2 text-xs"
            aria-label={`${step.name} - ${statusLabel}`}
          >
            <StepIcon status={step.status} />
            <span
              className={
                step.status === 'completed'
                  ? 'text-foreground'
                  : step.status === 'running'
                    ? 'text-info-600 font-medium'
                    : step.status === 'failed'
                      ? 'text-error-500'
                      : 'text-muted-foreground'
              }
            >
              {step.name}
            </span>
            {step.duration && (
              <span className="text-muted-foreground/70 ml-auto">
                {step.duration}
              </span>
            )}
          </li>
        );
      })}

      {/* Error message below the failed step (consent copy for a consent code, DW-280) */}
      {failureText && (
        <li
          className="text-xs text-error-500 pl-6 mt-0.5"
          aria-label={failureText}
        >
          {failureText}
        </li>
      )}
    </ol>
  );
};

const StepIcon: React.FC<{ status: string }> = ({ status }) => {
  switch (status) {
    case 'completed':
      return (
        <span
          className="text-success-600 w-3.5 text-center shrink-0"
          aria-hidden="true"
        >
          &#10003;
        </span>
      );
    case 'running':
      return (
        <Loader2
          size={12}
          className="animate-spin text-info-600 w-3.5 shrink-0"
          aria-hidden="true"
        />
      );
    case 'failed':
      return (
        <span
          className="text-error-500 w-3.5 text-center shrink-0"
          aria-hidden="true"
        >
          &#10007;
        </span>
      );
    case 'cancelled':
      return (
        <span
          className="text-muted-foreground w-3.5 text-center shrink-0"
          aria-hidden="true"
        >
          &#8856;
        </span>
      );
    default:
      return (
        <span
          className="text-muted-foreground/50 w-3.5 text-center shrink-0"
          aria-hidden="true"
        >
          &#9675;
        </span>
      );
  }
};
