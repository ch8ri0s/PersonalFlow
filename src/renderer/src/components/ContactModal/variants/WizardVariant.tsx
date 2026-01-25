/**
 * WizardVariant - Multi-step contact creation wizard
 *
 * Extracted from ContactModal/index.tsx for the unified modal architecture.
 * This variant provides a step-by-step workflow for creating new contacts:
 * Information → Deduplication → Company
 */

import React from 'react';
import { useWizardState } from './useWizardState';
import { useWizardHandlers } from './useWizardHandlers';
import { WizardStepIndicator } from './WizardStepIndicator';
import { WizardFooter } from './WizardFooter';
import { WizardStepContent } from './WizardStepContent';
import { ValidationErrors } from './ValidationErrors';
import { WORKFLOW_STEPS } from './workflowSteps';
import type { ContactFormData, ContactSubmissionData } from '../types';

// =============================================================================
// Types
// =============================================================================

export interface WizardVariantProps {
  mode: 'create' | 'update';
  initialData?: Partial<ContactFormData>;
  initialStep?: number;
  onSubmit: (data: ContactSubmissionData) => void | Promise<void>;
  onCancel: () => void;
  isSubmitting?: boolean;
}

// =============================================================================
// Component
// =============================================================================

export const WizardVariant: React.FC<WizardVariantProps> = (props) => {
  const { mode, initialData = {}, initialStep = 1, onSubmit, onCancel, isSubmitting } = props;
  const state = useWizardState({ mode, initialData, initialStep, allSteps: WORKFLOW_STEPS });
  const submitting = state.isSubmitting || isSubmitting;

  const handlers = useWizardHandlers({
    mode,
    contactData: state.contactData,
    workflowData: state.workflowData,
    validationErrors: state.validationErrors,
    currentStepId: state.currentStepId,
    isLastStep: state.isLastStep,
    onSubmit,
    setContactData: state.setContactData,
    setWorkflowData: state.setWorkflowData,
    setIsSubmitting: state.setIsSubmitting,
    setValidationErrors: state.setValidationErrors,
    setCurrentStepIndex: state.setCurrentStepIndex,
  });

  if (!state.currentStep) return null;

  return (
    <>
      <WizardStepIndicator
        mode={mode}
        availableSteps={state.availableSteps}
        currentStepIndex={state.currentStepIndex}
      />
      <WizardStepContent
        currentStep={state.currentStep}
        contactData={state.contactData}
        workflowData={state.workflowData}
        mode={mode}
        isSubmitting={submitting ?? false}
        isFirstStep={state.isFirstStep}
        onNext={handlers.handleNext}
        onBack={handlers.handleBack}
        onSubmit={handlers.handleSubmit}
        onChange={handlers.handleStepChange}
      />
      <ValidationErrors errors={state.validationErrors} />
      <WizardFooter
        mode={mode}
        isFirstStep={state.isFirstStep}
        isLastStep={state.isLastStep}
        isSubmitting={submitting ?? false}
        nextStepId={state.nextStep?.id}
        onBack={handlers.handleBack}
        onCancel={onCancel}
        onNext={handlers.handleNext}
        onSubmit={handlers.handleSubmit}
      />
    </>
  );
};

export default WizardVariant;
