/**
 * useWizardSubmit - Submission handler for WizardVariant
 *
 * Extracted from useWizardHandlers.ts to reduce hook complexity
 * and comply with ESLint max-lines-per-function rules.
 */

import React, { useCallback } from 'react';
import { sanitizeText } from '../../../utils/sanitizer';
import { useToast } from '../../../hooks';
import { truncate } from '../../../hooks/app/useToast';
import {
  sanitizeContactData,
  buildInformationStepData,
  buildBackendContactData,
} from './wizardDataHelpers';
import { logger } from '../../../utils/logger';
import type {
  ContactFormData,
  WorkflowData,
  CompanyStepData,
  ContactSubmissionData,
  StepOutputData,
} from '../types';

// =============================================================================
// Types
// =============================================================================

export interface UseWizardSubmitParams {
  mode: 'create' | 'update';
  contactData: ContactFormData;
  workflowData: WorkflowData;
  onSubmit: (data: ContactSubmissionData) => void | Promise<void>;
  setIsSubmitting: React.Dispatch<React.SetStateAction<boolean>>;
}

// =============================================================================
// Helpers
// =============================================================================

function buildSubmissionData(
  contactData: ContactFormData,
  workflowData: WorkflowData,
  finalData?: StepOutputData
): ContactSubmissionData {
  logger.debug('buildSubmissionData: Input data', {
    contactDataFirstName: contactData.firstName,
    contactDataLastName: contactData.lastName,
    contactDataCompanyName: contactData.companyName,
    workflowInfoFirstName: workflowData.information?.firstName,
    workflowInfoLastName: workflowData.information?.lastName,
    workflowInfoCompanyName: workflowData.information?.companyName,
  });

  const informationData = buildInformationStepData(contactData, workflowData);

  logger.debug('buildSubmissionData: After buildInformationStepData', {
    firstName: informationData.firstName,
    lastName: informationData.lastName,
    emailsCount: informationData.emails?.length,
    companyName: informationData.companyName,
  });

  const sanitizedInformation = sanitizeContactData(informationData);
  const sanitizedFinalData =
    finalData && 'companyName' in finalData
      ? sanitizeContactData(finalData as CompanyStepData)
      : undefined;

  const companyName =
    sanitizedFinalData?.companyName || sanitizedInformation.companyName;

  logger.debug('buildSubmissionData: Company name resolution', {
    sanitizedFinalDataCompanyName: sanitizedFinalData?.companyName,
    sanitizedInformationCompanyName: sanitizedInformation.companyName,
    resolvedCompanyName: companyName,
  });

  const transformedContactData = buildBackendContactData(
    sanitizedInformation,
    companyName
  );

  logger.debug('buildSubmissionData: After buildBackendContactData', {
    transformedCompany: transformedContactData.company,
    transformedFirstName: transformedContactData.first_name,
    transformedLastName: transformedContactData.last_name,
  });

  return {
    streamlinedData: transformedContactData,
    workflowOptions: {
      skipDuplicateCheck:
        workflowData.deduplication?.skipDuplicateCheck || false,
      skipCompanyExtraction:
        workflowData.company?.skipCompanyExtraction || false,
      backgroundMode: false,
    },
  };
}

function getContactDisplayName(
  firstName: string | undefined,
  lastName: string | undefined
): string {
  const rawContactName = `${firstName || ''} ${lastName || ''}`.trim();
  return rawContactName
    ? truncate(sanitizeText(rawContactName), 50)
    : 'Contact';
}

// =============================================================================
// Hook
// =============================================================================

export function useWizardSubmit({
  mode,
  contactData,
  workflowData,
  onSubmit,
  setIsSubmitting,
}: UseWizardSubmitParams): (finalData?: StepOutputData) => Promise<void> {
  const toast = useToast();

  return useCallback(
    async (finalData?: StepOutputData) => {
      const submissionData = buildSubmissionData(
        contactData,
        workflowData,
        finalData
      );

      logger.debug('WizardVariant: Submitting contact', {
        mode,
        submissionData,
      });

      setIsSubmitting(true);
      try {
        await onSubmit(submissionData);

        const contactName = getContactDisplayName(
          submissionData.streamlinedData.first_name,
          submissionData.streamlinedData.last_name
        );

        const title =
          mode === 'create'
            ? 'Contact created successfully'
            : 'Contact updated successfully';
        const description =
          mode === 'create'
            ? `${contactName} has been added to your contacts`
            : `${contactName}'s information has been updated`;

        toast.success(title, { description });
      } catch (error) {
        logger.error('WizardVariant: Submission failed', { error });
        const errorMessage =
          error instanceof Error
            ? sanitizeText(error.message)
            : 'An unexpected error occurred. Please try again.';

        const title =
          mode === 'create'
            ? 'Failed to create contact'
            : 'Failed to update contact';

        toast.error(title, { description: errorMessage });
      } finally {
        setIsSubmitting(false);
      }
    },
    [contactData, workflowData, mode, onSubmit, toast, setIsSubmitting]
  );
}
