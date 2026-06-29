// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { ProgressStep } from './components/ProgressStep';
import type { EnhancementProgressStep } from './EnhancementProgress.types';

// EnhancementProgressStep is defined in ./EnhancementProgress.types (leaf) to
// avoid a runtime import cycle with the ProgressStep child; re-exported here to
// preserve the public surface for existing consumers.
export type { EnhancementProgressStep };

interface EnhancementProgressProps {
  steps: EnhancementProgressStep[];
  currentStep: string;
  progress: number; // 0-100
  'data-testid'?: string;
}

const getCurrentStepLabel = (
  steps: EnhancementProgressStep[],
  currentStep: string
): string => {
  return (
    steps.find((step) => step.id === currentStep)?.label || 'Processing...'
  );
};

const getTestId = (baseId: string | undefined, suffix: string): string => {
  return baseId ? `${baseId}-${suffix}` : `enhancement-progress-${suffix}`;
};

export const EnhancementProgress: React.FC<EnhancementProgressProps> = ({
  steps,
  currentStep,
  progress,
  'data-testid': dataTestId,
}) => {
  const baseTestId = dataTestId || 'enhancement-progress';
  const currentLabel = getCurrentStepLabel(steps, currentStep);
  const roundedProgress = Math.round(progress);

  return (
    <div data-testid={baseTestId} className="enhancement-progress">
      <div
        data-testid={getTestId(dataTestId, 'bar-container')}
        className="progress-bar-container"
      >
        <div
          data-testid={getTestId(dataTestId, 'bar-label')}
          className="progress-bar-label"
        >
          <span>{currentLabel}</span>
          <span className="progress-percentage">{roundedProgress}%</span>
        </div>
        <div
          data-testid={getTestId(dataTestId, 'bar-track')}
          className="progress-bar-track"
        >
          <div
            data-testid={getTestId(dataTestId, 'bar-indicator')}
            className="progress-bar-indicator"
            style={{ width: `${progress}%` }}
          ></div>
        </div>
      </div>

      <div
        data-testid={getTestId(dataTestId, 'steps')}
        className="progress-steps"
      >
        {steps.map((step, index) => (
          <ProgressStep
            key={step.id}
            step={step}
            stepNumber={index + 1}
            baseTestId={baseTestId}
          />
        ))}
      </div>
    </div>
  );
};
