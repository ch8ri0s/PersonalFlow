// SPDX-License-Identifier: EUPL-1.2
/**
 * FormVariantDialogs - Dialog components for FormVariant workflows
 *
 * Wraps confirmation, merge, and company dialogs for the
 * single-form contact creation/editing variant.
 */

import React, { useCallback } from 'react';
import StreamlinedConfirmationDialog from '../../contact/StreamlinedConfirmationDialog';
import StreamlinedMergeDialog from '../../contact/StreamlinedMergeDialog';
import StreamlinedCompanyDialog from '../../contact/StreamlinedCompanyDialog';
import type { UseStreamlinedWorkflowReturn } from '../../../hooks/domain/useStreamlinedWorkflow';
import type {
  StreamlinedContactData,
  WorkflowOptions,
} from '../../../types/streamlinedContact';

// =============================================================================
// Types
// =============================================================================

export interface FormVariantDialogsProps {
  workflowHook: UseStreamlinedWorkflowReturn;
  formData: StreamlinedContactData;
  workflowOptions: WorkflowOptions;
  onConfirmationProceed: () => Promise<void>;
  onSuccess: () => void;
  onError: (field: string) => void;
}

/**
 * Message to surface for a failed dialog flow. An Error with an empty message
 * (or a non-Error throw) maps to the 'submit' sentinel so FormVariant shows its
 * generic localized message instead of an empty string.
 */
function errorMessageOf(error: unknown): string {
  return error instanceof Error && error.message ? error.message : 'submit';
}

// =============================================================================
// Component
// =============================================================================

export const FormVariantDialogs: React.FC<FormVariantDialogsProps> = ({
  workflowHook,
  formData,
  workflowOptions,
  onConfirmationProceed,
  onSuccess,
  onError,
}) => {
  const handleMergeComplete = useCallback(
    async (mergedData: StreamlinedContactData) => {
      try {
        await workflowHook.handleMergeComplete(mergedData, workflowOptions);
        onSuccess();
      } catch (error: unknown) {
        const message = errorMessageOf(error);
        onError(message);
      }
    },
    [workflowHook, workflowOptions, onSuccess, onError]
  );

  const handleMergeSkip = useCallback(async () => {
    try {
      await workflowHook.handleMergeSkip(formData, workflowOptions);
      onSuccess();
    } catch (error: unknown) {
      const message = errorMessageOf(error);
      onError(message);
    }
  }, [workflowHook, formData, workflowOptions, onSuccess, onError]);

  const handleCompanyConfirm = useCallback(
    async (decision: {
      action: 'create' | 'select' | 'skip';
      companyId?: string;
      companyName?: string;
    }) => {
      try {
        await workflowHook.handleCompanyConfirmation(
          formData,
          decision,
          workflowOptions
        );
        onSuccess();
      } catch (error: unknown) {
        const message = errorMessageOf(error);
        onError(message);
      }
    },
    [workflowHook, formData, workflowOptions, onSuccess, onError]
  );

  return (
    <>
      {/* Confirmation Dialog */}
      <StreamlinedConfirmationDialog
        open={workflowHook.showConfirmation}
        confirmationData={workflowHook.confirmationData}
        confirmationTimer={workflowHook.confirmationTimer}
        isExecuting={workflowHook.isSubmitting}
        onProceed={onConfirmationProceed}
        onCancel={() => workflowHook.setShowConfirmation(false)}
      />

      {/* Merge Dialog */}
      {workflowHook.showMergeDialog && workflowHook.selectedDuplicate && (
        <StreamlinedMergeDialog
          open={workflowHook.showMergeDialog}
          onOpenChange={workflowHook.setShowMergeDialog}
          duplicate={formatDuplicateForDialog(workflowHook.selectedDuplicate)}
          newContactData={formData}
          onMergeComplete={handleMergeComplete}
          onSkip={handleMergeSkip}
        />
      )}

      {/* Company Confirmation Dialog */}
      {workflowHook.showCompanyDialog && workflowHook.companyExtractionData && (
        <StreamlinedCompanyDialog
          open={workflowHook.showCompanyDialog}
          onOpenChange={workflowHook.setShowCompanyDialog}
          companyExtractionData={workflowHook.companyExtractionData}
          onConfirm={handleCompanyConfirm}
          isExecuting={workflowHook.isSubmitting}
        />
      )}
    </>
  );
};

// =============================================================================
// Helpers
// =============================================================================

/**
 * DuplicateInput matches DuplicateContact from domain/merge.ts
 * with emails and phones as complex objects
 */
interface DuplicateInput {
  id: string;
  name: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  emails?: Array<{ value?: string; email?: string; isPrimary?: boolean }>;
  phones?: Array<{
    value?: string;
    phone?: string;
    isPrimary?: boolean;
    type?: string;
  }>;
  confidence: number;
}

interface DuplicateOutput {
  id: string;
  name: string;
  confidence: number;
  firstName: string;
  lastName: string;
  emails?: Array<{ email: string; isPrimary: boolean }>;
  phones?: Array<{ phone: string; isPrimary: boolean; type: string }>;
}

function formatDuplicateForDialog(duplicate: DuplicateInput): DuplicateOutput {
  // Extract email strings from emails array (handles both EmailEntry and legacy format)
  const emailStrings =
    duplicate.emails
      ?.map((e) => e.value || e.email)
      .filter((email): email is string => !!email) || [];

  // Extract phone strings from phones array (handles both PhoneEntry and legacy format)
  const phoneStrings =
    duplicate.phones
      ?.map((p) => p.value || p.phone)
      .filter((phone): phone is string => !!phone) || [];

  return {
    id: duplicate.id,
    name: duplicate.name,
    confidence: duplicate.confidence,
    firstName: duplicate.firstName || '',
    lastName: duplicate.lastName || '',
    emails: emailStrings.map((email) => ({ email, isPrimary: false })),
    phones: phoneStrings.map((phone) => ({
      phone,
      isPrimary: false,
      type: 'work',
    })),
  };
}

export default FormVariantDialogs;
