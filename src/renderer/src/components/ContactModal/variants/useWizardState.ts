/**
 * useWizardState - State management hook for WizardVariant
 *
 * Extracted from WizardVariant.tsx to reduce complexity and comply
 * with ESLint max-lines-per-function and complexity rules.
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { logger } from '../../../utils/logger';
import type { ContactFormData, WorkflowData, WorkflowStep } from '../types';

// =============================================================================
// Types
// =============================================================================

export interface UseWizardStateParams {
  mode: 'create' | 'update';
  initialData: Partial<ContactFormData>;
  initialStep: number;
  allSteps: WorkflowStep[];
}

export interface UseWizardStateResult {
  availableSteps: WorkflowStep[];
  currentStepIndex: number;
  currentStep: WorkflowStep | undefined;
  currentStepId: string;
  isLastStep: boolean;
  isFirstStep: boolean;
  nextStep: WorkflowStep | undefined;
  contactData: ContactFormData;
  workflowData: WorkflowData;
  validationErrors: Record<string, string>;
  setCurrentStepIndex: React.Dispatch<React.SetStateAction<number>>;
  setContactData: React.Dispatch<React.SetStateAction<ContactFormData>>;
  setWorkflowData: React.Dispatch<React.SetStateAction<WorkflowData>>;
  setValidationErrors: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  isSubmitting: boolean;
  setIsSubmitting: React.Dispatch<React.SetStateAction<boolean>>;
}

// =============================================================================
// Hook
// =============================================================================

export function useWizardState({
  mode,
  initialData,
  initialStep,
  allSteps,
}: UseWizardStateParams): UseWizardStateResult {
  // Filter steps based on mode
  const availableSteps = useMemo(
    () => allSteps.filter((step) => step.showInMode.includes(mode)),
    [allSteps, mode]
  );

  // State
  const [currentStepIndex, setCurrentStepIndex] = useState(initialStep - 1);
  const [contactData, setContactData] = useState<ContactFormData>(
    initialData as ContactFormData
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [workflowData, setWorkflowData] = useState<WorkflowData>({});
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>(
    {}
  );

  // Track previous values for reset detection
  const prevInitialDataRef = useRef(initialData);

  // Reset when initialData changes
  useEffect(() => {
    const dataChanged =
      JSON.stringify(initialData) !== JSON.stringify(prevInitialDataRef.current);

    if (dataChanged) {
      const stepIndex =
        mode === 'create'
          ? 0
          : Math.max(0, Math.min(initialStep - 1, availableSteps.length - 1));

      logger.debug('WizardVariant: Initializing', {
        mode,
        initialStep,
        stepIndex,
        availableStepsCount: availableSteps.length,
        dataChanged,
      });

      setCurrentStepIndex(stepIndex);
      setContactData(initialData as ContactFormData);
      setWorkflowData({});
      setIsSubmitting(false);
      setValidationErrors({});
    }

    prevInitialDataRef.current = initialData;
  }, [initialStep, initialData, availableSteps.length, mode]);

  // Derived values
  const currentStep = availableSteps[currentStepIndex] || availableSteps[0];
  const currentStepId = currentStep?.id || '';
  const isLastStep = currentStepIndex === availableSteps.length - 1;
  const isFirstStep = currentStepIndex === 0;
  const nextStep = availableSteps[currentStepIndex + 1];

  return {
    availableSteps,
    currentStepIndex,
    currentStep,
    currentStepId,
    isLastStep,
    isFirstStep,
    nextStep,
    contactData,
    workflowData,
    validationErrors,
    setCurrentStepIndex,
    setContactData,
    setWorkflowData,
    setValidationErrors,
    isSubmitting,
    setIsSubmitting,
  };
}
