/**
 * WizardStepIndicator - Conditional step indicator wrapper
 *
 * Extracted from WizardVariant.tsx to reduce component complexity.
 */

import React from 'react';
import { StepIndicator } from '../components/StepIndicator';
import type { WorkflowStep } from '../types';

// =============================================================================
// Types
// =============================================================================

export interface WizardStepIndicatorProps {
  mode: 'create' | 'update';
  availableSteps: WorkflowStep[];
  currentStepIndex: number;
}

// =============================================================================
// Component
// =============================================================================

export const WizardStepIndicator: React.FC<WizardStepIndicatorProps> = ({
  mode,
  availableSteps,
  currentStepIndex,
}) => {
  if (mode !== 'create') {
    return null;
  }

  const steps = availableSteps.map((step) => ({
    id: step.id,
    title: step.title,
    description: step.description,
  }));

  return <StepIndicator steps={steps} currentStep={currentStepIndex} />;
};

export default WizardStepIndicator;
