/**
 * useWizardHandlers - Custom hook for WizardVariant handlers
 *
 * Extracted from WizardVariant.tsx to reduce complexity and comply
 * with ESLint max-lines-per-function and complexity rules.
 */

import React, { useCallback } from 'react';
import { validateInformationStep } from './wizardValidation';
import { extractStepDataById } from './wizardDataHelpers';
import { useWizardSubmit } from './useWizardSubmit';
import { logger } from '../../../utils/logger';
import type {
  ContactFormData,
  WorkflowData,
  ContactSubmissionData,
  StepOutputData,
  DeduplicationStepData,
} from '../types';

// =============================================================================
// Types
// =============================================================================

export interface UseWizardHandlersParams {
  mode: 'create' | 'update';
  contactData: ContactFormData;
  workflowData: WorkflowData;
  validationErrors: Record<string, string>;
  currentStepId: string;
  isLastStep: boolean;
  onSubmit: (data: ContactSubmissionData) => void | Promise<void>;
  setContactData: React.Dispatch<React.SetStateAction<ContactFormData>>;
  setWorkflowData: React.Dispatch<React.SetStateAction<WorkflowData>>;
  setIsSubmitting: React.Dispatch<React.SetStateAction<boolean>>;
  setValidationErrors: React.Dispatch<
    React.SetStateAction<Record<string, string>>
  >;
  setCurrentStepIndex: React.Dispatch<React.SetStateAction<number>>;
}

export interface UseWizardHandlersResult {
  handleSubmit: (finalData?: StepOutputData) => Promise<void>;
  handleNext: (stepData?: StepOutputData) => void;
  handleBack: () => void;
  handleStepChange: (
    data: Partial<ContactFormData & DeduplicationStepData>
  ) => void;
}

// =============================================================================
// Hook
// =============================================================================

export function useWizardHandlers({
  mode,
  contactData,
  workflowData,
  validationErrors,
  currentStepId,
  isLastStep,
  onSubmit,
  setContactData,
  setWorkflowData,
  setIsSubmitting,
  setValidationErrors,
  setCurrentStepIndex,
}: UseWizardHandlersParams): UseWizardHandlersResult {
  const handleSubmit = useWizardSubmit({
    mode,
    contactData,
    workflowData,
    onSubmit,
    setIsSubmitting,
  });

  const handleNext = useCallback(
    (stepData?: StepOutputData) => {
      logger.debug('WizardVariant: Moving to next step', {
        currentStep: currentStepId,
        hasStepData: !!stepData,
        contactDataFirstName: contactData.firstName,
        contactDataLastName: contactData.lastName,
      });

      let dataToSave = stepData;

      if (!stepData && currentStepId === 'information') {
        logger.debug('WizardVariant: Validating information step', {
          contactData,
        });
        const newErrors = validateInformationStep(contactData);
        if (Object.keys(newErrors).length > 0) {
          setValidationErrors(newErrors);
          return;
        }
        setValidationErrors({});
      }

      if (!dataToSave) {
        dataToSave = extractStepDataById(
          currentStepId,
          contactData,
          workflowData
        );
        logger.debug('WizardVariant: Extracted step data', { dataToSave });
      }

      if (dataToSave) {
        setWorkflowData((prev) => ({ ...prev, [currentStepId]: dataToSave }));
        setContactData((prev) => ({ ...prev, ...dataToSave }));
      }

      const skipRemaining =
        dataToSave &&
        'skipRemainingSteps' in dataToSave &&
        dataToSave.skipRemainingSteps;

      if (isLastStep || skipRemaining) {
        handleSubmit(dataToSave);
      } else {
        setCurrentStepIndex((prev) => prev + 1);
      }
    },
    [
      currentStepId,
      isLastStep,
      contactData,
      workflowData,
      handleSubmit,
      setValidationErrors,
      setWorkflowData,
      setContactData,
      setCurrentStepIndex,
    ]
  );

  const handleBack = useCallback(() => {
    setCurrentStepIndex((prev) => (prev > 0 ? prev - 1 : prev));
  }, [setCurrentStepIndex]);

  const handleStepChange = useCallback(
    (data: Partial<ContactFormData & DeduplicationStepData>) => {
      logger.debug('WizardHandlers: handleStepChange called', {
        firstName: data.firstName,
        lastName: data.lastName,
        emailsCount: data.emails?.length,
        phonesCount: data.phones?.length,
        companyName: data.companyName,
      });
      setContactData((prev) => ({ ...prev, ...data }));
      if (Object.keys(validationErrors).length > 0) {
        setValidationErrors({});
      }
      if (data.duplicateCheckResult) {
        setWorkflowData((prev) => ({
          ...prev,
          deduplication: data as DeduplicationStepData,
        }));
      }
    },
    [setContactData, setWorkflowData, validationErrors, setValidationErrors]
  );

  return { handleSubmit, handleNext, handleBack, handleStepChange };
}
