// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect } from 'react';
import { EnhancementProgressStep } from '../EnhancementProgress';

type ConfirmationStep = 'search' | 'confirm' | 'scraping' | 'complete';

const STEP_ORDER = ['search', 'confirm', 'scrape', 'analyze', 'complete'];

function mapStepStatus(
  step: EnhancementProgressStep,
  confirmationStep: ConfirmationStep
): EnhancementProgressStep {
  if (step.id === confirmationStep) {
    return { ...step, status: 'in-progress' };
  }

  const currentIndex = STEP_ORDER.indexOf(confirmationStep);
  const stepIndex = STEP_ORDER.indexOf(step.id);

  if (stepIndex < currentIndex) {
    return { ...step, status: 'completed' };
  }

  return { ...step, status: 'waiting' };
}

export function useEnhancementSteps(confirmationStep: ConfirmationStep) {
  const [steps, setSteps] = useState<EnhancementProgressStep[]>([
    { id: 'search', label: 'Search LinkedIn profiles', status: 'waiting' },
    { id: 'confirm', label: 'Confirm profile selection', status: 'waiting' },
    { id: 'scrape', label: 'Extract profile data', status: 'waiting' },
    { id: 'analyze', label: 'Analyze and map data', status: 'waiting' },
    { id: 'complete', label: 'Enhancement complete', status: 'waiting' },
  ]);

  useEffect(() => {
    setSteps((prev) =>
      prev.map((step) => mapStepStatus(step, confirmationStep))
    );
  }, [confirmationStep]);

  return steps;
}
