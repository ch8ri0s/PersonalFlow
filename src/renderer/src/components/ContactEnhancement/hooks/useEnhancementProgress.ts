// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect } from 'react';
import { EnhancementProgressStep } from '../EnhancementProgress';

function completeAllSteps(
  step: EnhancementProgressStep
): EnhancementProgressStep {
  return { ...step, status: 'completed' };
}

function updateStepStatus(
  step: EnhancementProgressStep,
  currentStep: string,
  allSteps: EnhancementProgressStep[]
): EnhancementProgressStep {
  if (step.id === currentStep) {
    return { ...step, status: 'in-progress' };
  }

  const findStepIndex = (s: EnhancementProgressStep) => s.id === step.id;
  const findCurrentIndex = (s: EnhancementProgressStep) => s.id === currentStep;

  const currentIndex = allSteps.findIndex(findCurrentIndex);
  const stepIndex = allSteps.findIndex(findStepIndex);

  if (stepIndex < currentIndex) {
    return { ...step, status: 'completed' };
  }

  return { ...step, status: 'waiting' };
}

export function useEnhancementProgress(loading: boolean, currentStep: string) {
  const [steps, setSteps] = useState<EnhancementProgressStep[]>([
    { id: 'initialize', label: 'Initializing...', status: 'waiting' },
    { id: 'search', label: 'Searching profiles', status: 'waiting' },
    { id: 'analyze', label: 'Analyzing data', status: 'waiting' },
    { id: 'relationships', label: 'Finding relationships', status: 'waiting' },
    { id: 'complete', label: 'Completing enhancement', status: 'waiting' },
  ]);

  useEffect(() => {
    if (!loading) {
      setSteps((prev) => prev.map(completeAllSteps));
      return;
    }

    setSteps((prev) =>
      prev.map((step) => updateStepStatus(step, currentStep, prev))
    );
  }, [loading, currentStep]);

  return steps;
}
