/**
 * WizardStepContent - Step content wrapper with animation
 *
 * Extracted from WizardVariant.tsx to reduce component complexity
 * and comply with ESLint rules.
 */

import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type {
  WorkflowStep,
  ContactFormData,
  WorkflowData,
  DeduplicationStepData,
  StepOutputData,
} from '../types';

// =============================================================================
// Types
// =============================================================================

export interface WizardStepContentProps {
  currentStep: WorkflowStep;
  contactData: ContactFormData;
  workflowData: WorkflowData;
  mode: 'create' | 'update';
  isSubmitting: boolean;
  isFirstStep: boolean;
  onNext: (stepData?: StepOutputData) => void;
  onBack?: () => void;
  onSubmit: (finalData?: StepOutputData) => void;
  onChange: (data: Partial<ContactFormData & DeduplicationStepData>) => void;
}

// =============================================================================
// Component
// =============================================================================

export const WizardStepContent: React.FC<WizardStepContentProps> = ({
  currentStep,
  contactData,
  workflowData,
  mode,
  isSubmitting,
  isFirstStep,
  onNext,
  onBack,
  onSubmit,
  onChange,
}) => {
  const StepComponent = currentStep.component;

  return (
    <div className="flex-1 overflow-y-auto min-h-0">
      <AnimatePresence mode="wait">
        <motion.div
          key={currentStep.id}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -20 }}
          transition={{ duration: 0.2 }}
          className="h-full p-4"
        >
          <StepComponent
            contactData={contactData}
            workflowData={workflowData}
            onNext={onNext}
            onBack={isFirstStep ? undefined : onBack}
            onSubmit={onSubmit}
            mode={mode}
            isSubmitting={isSubmitting}
            hideButtons={true}
            onChange={onChange}
          />
        </motion.div>
      </AnimatePresence>
    </div>
  );
};

export default WizardStepContent;
