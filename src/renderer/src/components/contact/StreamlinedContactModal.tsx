import React, { useEffect, useCallback } from 'react';
import { 
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Button,
} from '../ui';
import { useStreamlinedContactForm } from '../../hooks/useStreamlinedContactForm';
import { useStreamlinedWorkflow } from '../../hooks/useStreamlinedWorkflow';
import StreamlinedContactForm from './StreamlinedContactForm';
import StreamlinedContactAdvanced from './StreamlinedContactAdvanced';
import StreamlinedConfirmationDialog from './StreamlinedConfirmationDialog';
import StreamlinedMergeDialog from './StreamlinedMergeDialog';
import StreamlinedCompanyDialog from './StreamlinedCompanyDialog';

export interface StreamlinedContactData {
  firstName: string;
  lastName: string;
  jobTitle?: string;
  company?: string;
  notes?: string;
  emails?: Array<{ value: string; isPrimary?: boolean }>;
  phones?: Array<{ value: string; isPrimary?: boolean; type?: string }>;
  linkedinUrl?: string;
}

export interface WorkflowOptions {
  backgroundMode?: boolean;
  skipDuplicateCheck?: boolean;
  skipCompanyExtraction?: boolean;
  createMissingCompanies?: boolean;
}

export interface StreamlinedContactModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: (result: any) => void;
  initialData?: Partial<StreamlinedContactData>;
  mode?: 'simple' | 'background' | 'full';
  contactId?: string; // For edit mode
  isEditMode?: boolean; // Explicitly set edit mode
}

export const StreamlinedContactModal: React.FC<StreamlinedContactModalProps> = ({
  open,
  onOpenChange,
  onSuccess,
  initialData = {},
  mode = 'simple',
  contactId,
  isEditMode = false
}) => {
  // Determine if we're in edit mode
  const editMode = isEditMode || !!contactId;
  // Form management
  const formHook = useStreamlinedContactForm({
    initialData,
    mode
  });

  // Workflow management
  const workflowHook = useStreamlinedWorkflow();

  // Reset when modal opens/closes
  useEffect(() => {
    if (open) {
      formHook.resetForm();
      workflowHook.resetWorkflow();
    }
  }, [open]);

  // Auto-proceed when timer reaches 0
  useEffect(() => {
    if (workflowHook.confirmationTimer === 0) {
      handleConfirmationProceed();
    }
  }, [workflowHook.confirmationTimer]);

  const handleSubmit = useCallback(async () => {
    if (!formHook.validateForm()) {
      return;
    }

    const result = editMode && contactId
      ? await workflowHook.updateContact(
          contactId,
          formHook.formData,
          formHook.workflowOptions
        )
      : await workflowHook.createContact(
          formHook.formData,
          formHook.workflowOptions
        );

    if (result.success && !result.requiresConfirmation) {
      // Success - close modal and notify
      onSuccess?.(result);
      onOpenChange(false);
    } else if (!result.success) {
      // Show error
      formHook.clearValidationError('submit');
      if (result.error) {
        formHook.updateFormField('submit' as any, result.error);
      }
    }
    // If requiresConfirmation, the workflow hook handles showing dialogs
  }, [formHook, workflowHook, onSuccess, onOpenChange, editMode, contactId]);

  const handleConfirmationProceed = useCallback(async () => {
    try {
      const result = await workflowHook.handleConfirmationProceed(
        formHook.formData,
        formHook.workflowOptions
      );
      
      onSuccess?.(result);
      onOpenChange(false);
    } catch (error: any) {
      formHook.clearValidationError('submit');
      formHook.updateFormField('submit' as any, error.message || 'Failed to create contact');
    }
  }, [workflowHook, formHook, onSuccess, onOpenChange]);

  const handleMergeComplete = useCallback(async (mergedData: StreamlinedContactData) => {
    try {
      const result = await workflowHook.handleMergeComplete(
        mergedData,
        formHook.workflowOptions
      );
      
      onSuccess?.(result);
      onOpenChange(false);
    } catch (error: any) {
      formHook.clearValidationError('submit');
      formHook.updateFormField('submit' as any, error.message || 'Failed to create merged contact');
    }
  }, [workflowHook, formHook, onSuccess, onOpenChange]);

  const handleMergeSkip = useCallback(async () => {
    try {
      const result = await workflowHook.handleMergeSkip(
        formHook.formData,
        formHook.workflowOptions
      );

      onSuccess?.(result);
      onOpenChange(false);
    } catch (error: any) {
      formHook.clearValidationError('submit');
      formHook.updateFormField('submit' as any, error.message || 'Failed to create contact');
    }
  }, [workflowHook, formHook, onSuccess, onOpenChange]);

  const handleCompanyConfirmation = useCallback(async (companyDecision: {
    action: 'create' | 'select' | 'skip';
    companyId?: string;
    companyName?: string;
  }) => {
    try {
      const result = await workflowHook.handleCompanyConfirmation(
        formHook.formData,
        companyDecision,
        formHook.workflowOptions
      );

      onSuccess?.(result);
      onOpenChange(false);
    } catch (error: any) {
      formHook.clearValidationError('submit');
      formHook.updateFormField('submit' as any, error.message || 'Failed to create contact with company');
    }
  }, [workflowHook, formHook, onSuccess, onOpenChange]);

  const handleCancel = useCallback(() => {
    workflowHook.resetWorkflow();
    onOpenChange(false);
  }, [workflowHook, onOpenChange]);

  const getModalTitle = () => {
    if (editMode) {
      return 'Edit Contact';
    }
    switch (mode) {
      case 'background': return 'Quick Add Contact';
      case 'simple': return 'Add Contact';
      case 'full': return 'Add Contact (Advanced)';
      default: return 'Add Contact';
    }
  };

  const getSubmitButtonText = () => {
    if (workflowHook.isSubmitting) {
      return (
        <>
          <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full mr-2" />
          {editMode ? 'Updating...' : 'Creating...'}
        </>
      );
    }
    if (editMode) {
      return 'Update Contact';
    }
    return mode === 'background' ? 'Quick Add' : 'Create Contact';
  };

  return (
    <>
      {/* Main Contact Modal */}
      <Dialog
        open={open && !workflowHook.showConfirmation && !workflowHook.showMergeDialog && !workflowHook.showCompanyDialog}
        onOpenChange={onOpenChange}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{getModalTitle()}</DialogTitle>
          </DialogHeader>

          <form onSubmit={(e) => { e.preventDefault(); handleSubmit(); }} className="space-y-6">
            {/* Basic Contact Form */}
            <StreamlinedContactForm formHook={formHook} />

            {/* Advanced Options */}
            {(mode === 'full' || formHook.showAdvanced) && (
              <StreamlinedContactAdvanced formHook={formHook} />
            )}

            {/* Show/Hide Advanced Toggle */}
            {mode !== 'full' && (
              <Button 
                type="button" 
                variant="ghost" 
                size="sm"
                onClick={() => formHook.setShowAdvanced(!formHook.showAdvanced)}
                className="w-full"
              >
                {formHook.showAdvanced ? 'Hide Advanced Options' : 'Show Advanced Options'}
              </Button>
            )}

            {/* Error Display */}
            {formHook.validationErrors.submit && (
              <div className="p-3 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded">
                <p className="text-red-700 dark:text-red-300 text-sm">{formHook.validationErrors.submit}</p>
              </div>
            )}

            {/* Actions */}
            <div className="flex gap-2 justify-end">
              <Button type="button" variant="outline" onClick={handleCancel}>
                Cancel
              </Button>
              <Button type="submit" disabled={workflowHook.isSubmitting}>
                {getSubmitButtonText()}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirmation Dialog */}
      <StreamlinedConfirmationDialog
        open={workflowHook.showConfirmation}
        confirmationData={workflowHook.confirmationData}
        confirmationTimer={workflowHook.confirmationTimer}
        isExecuting={workflowHook.isSubmitting}
        onProceed={handleConfirmationProceed}
        onCancel={() => workflowHook.setShowConfirmation(false)}
      />

      {/* Merge Dialog */}
      {workflowHook.showMergeDialog && workflowHook.selectedDuplicate && (
        <StreamlinedMergeDialog
          open={workflowHook.showMergeDialog}
          onOpenChange={workflowHook.setShowMergeDialog}
          duplicate={workflowHook.selectedDuplicate}
          newContactData={formHook.formData}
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
          onConfirm={handleCompanyConfirmation}
          isExecuting={workflowHook.isSubmitting}
        />
      )}
    </>
  );
};

export default StreamlinedContactModal;