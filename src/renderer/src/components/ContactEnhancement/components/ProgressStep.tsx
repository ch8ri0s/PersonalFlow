// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { ProgressStepIndicator } from './ProgressStepIndicator';
import type { EnhancementProgressStep } from '../EnhancementProgress.types';

interface ProgressStepProps {
  step: EnhancementProgressStep;
  stepNumber: number;
  baseTestId: string;
}

const getStepClassName = (
  status: EnhancementProgressStep['status']
): string => {
  if (status === 'completed') return 'completed';
  if (status === 'in-progress') return 'in-progress';
  if (status === 'error') return 'error';
  return '';
};

export const ProgressStep: React.FC<ProgressStepProps> = ({
  step,
  stepNumber,
  baseTestId,
}) => {
  const stepTestId = `${baseTestId}-step-${step.id}`;
  const stepClassName = `progress-step ${getStepClassName(step.status)}`;

  return (
    <div data-testid={stepTestId} className={stepClassName}>
      <div data-testid={`${stepTestId}-indicator`} className="step-indicator">
        <ProgressStepIndicator
          status={step.status}
          stepNumber={stepNumber}
          dataTestId={stepTestId}
        />
      </div>
      <div data-testid={`${stepTestId}-label`} className="step-label">
        {step.label}
      </div>
    </div>
  );
};
