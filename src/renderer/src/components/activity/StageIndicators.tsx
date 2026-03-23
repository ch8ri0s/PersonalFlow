// SPDX-License-Identifier: EUPL-1.2
/**
 * StageIndicators - Visual pipeline stage progress
 * Story 15.2 Task 3: Shows workflow stages as filled/spinning/empty circles.
 *
 * Uses both color AND shape (filled vs empty) for accessibility — not color alone.
 */

import React from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from '../../hooks';
import { WORKFLOW_STAGES } from './activityConstants';

export interface StageIndicatorsProps {
  workflowType: string;
  completedStages: number;
  totalStages: number;
  currentStage: string | null;
}

export const StageIndicators: React.FC<StageIndicatorsProps> = ({
  workflowType,
  completedStages,
  totalStages,
  currentStage: _currentStage,
}) => {
  const { t } = useTranslation();
  const stageNames = WORKFLOW_STAGES[workflowType] || [];
  const stageCount = totalStages || stageNames.length || 1;

  const stages = Array.from({ length: stageCount }, (_, i) => {
    const name = stageNames[i]
      ? t(stageNames[i])
      : `${t('activity.stage')} ${i + 1}`;
    const isCompleted = i < completedStages;
    const isCurrent = i === completedStages && !isCompleted;
    const isPending = i > completedStages;

    let stateLabel: string;
    if (isCompleted) {
      stateLabel = t('activity.completed');
    } else if (isCurrent) {
      stateLabel = t('activity.running');
    } else {
      stateLabel = t('activity.detail.stagePending');
    }

    return { name, isCompleted, isCurrent, isPending, stateLabel, index: i };
  });

  return (
    <div className="flex items-center gap-1 text-xs text-muted-foreground">
      {stages.map((stage, i) => (
        <React.Fragment key={stage.name}>
          {i > 0 && (
            <span
              className="text-muted-foreground/50 mx-0.5"
              aria-hidden="true"
            >
              &rarr;
            </span>
          )}
          <span
            className="inline-flex items-center gap-0.5"
            aria-label={`${t('activity.stage')} ${stage.index + 1} ${t('activity.stageOf')} ${stageCount}: ${stage.name}, ${stage.stateLabel}`}
            role="img"
          >
            {stage.isCompleted && (
              <span className="text-success-600 font-bold" aria-hidden="true">
                &#9679;
              </span>
            )}
            {stage.isCurrent && (
              <Loader2
                size={10}
                className="animate-spin text-info-600"
                aria-hidden="true"
              />
            )}
            {stage.isPending && (
              <span className="text-muted-foreground/50" aria-hidden="true">
                &#9675;
              </span>
            )}
            <span
              className={
                stage.isCompleted
                  ? 'text-foreground'
                  : stage.isCurrent
                    ? 'text-info-600'
                    : ''
              }
            >
              {stage.name}
            </span>
          </span>
        </React.Fragment>
      ))}
    </div>
  );
};
