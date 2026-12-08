// SPDX-License-Identifier: EUPL-1.2
/**
 * FormVariant - Single-form contact creation/editing
 *
 * Part of the unified ContactModal architecture.
 * This variant provides a single-form workflow for quick contact creation
 * or editing existing contacts.
 */

import React, { useCallback, useEffect } from 'react';
import { useTranslation } from '../../../hooks';
import { DialogHeader, DialogTitle, DialogDescription, Button } from '../../ui';
import StreamlinedContactForm from '../../contact/StreamlinedContactForm';
import StreamlinedContactAdvanced from '../../contact/StreamlinedContactAdvanced';
import { FormVariantDialogs } from './FormVariantDialogs';
import {
  useFormVariantState,
  useConfirmationAutoProceeed,
} from './useFormVariantState';
import type {
  StreamlinedContactData,
  WorkflowOptions,
} from '../../../types/streamlinedContact';

// =============================================================================
// Types
// =============================================================================

export interface FormVariantProps {
  mode: 'create' | 'update';
  displayMode?: 'simple' | 'background' | 'full';
  initialData?: Partial<StreamlinedContactData>;
  contactId?: string;
  onSubmit: (
    data: StreamlinedContactData,
    options: WorkflowOptions
  ) => void | Promise<void>;
  onCancel: () => void;
  isSubmitting?: boolean;
}

// =============================================================================
// Component
// =============================================================================

export const FormVariant: React.FC<FormVariantProps> = (props) => {
  const {
    mode,
    displayMode = 'simple',
    initialData = {},
    contactId,
    onSubmit,
    onCancel,
    isSubmitting,
  } = props;

  const { tContacts } = useTranslation();
  const { formHook, workflowHook, resetAll } = useFormVariantState({
    initialData,
    displayMode,
  });

  const submitting = workflowHook.isSubmitting || isSubmitting;
  const editMode = mode === 'update' || !!contactId;

  // Reset when component mounts (intentionally run once)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => resetAll(), []);

  // Memoized success handler for dialogs
  const handleDialogSuccess = useCallback(() => {
    onSubmit(formHook.formData, formHook.workflowOptions);
    onCancel();
  }, [onSubmit, onCancel, formHook.formData, formHook.workflowOptions]);

  // Memoized error handler for dialogs
  const handleDialogError = useCallback(
    (message: string) =>
      formHook.setValidationError(
        'submit',
        message && message !== 'submit' ? message : tContacts('form.saveFailed')
      ),
    [formHook, tContacts]
  );

  return (
    <FormVariantContent
      formHook={formHook}
      workflowHook={workflowHook}
      displayMode={displayMode}
      editMode={editMode}
      contactId={contactId}
      initialData={initialData}
      submitting={submitting ?? false}
      onSubmit={onSubmit}
      onCancel={onCancel}
      onDialogSuccess={handleDialogSuccess}
      onDialogError={handleDialogError}
    />
  );
};

// =============================================================================
// Content Component (reduces main component complexity)
// =============================================================================

interface FormVariantContentProps {
  formHook: ReturnType<typeof useFormVariantState>['formHook'];
  workflowHook: ReturnType<typeof useFormVariantState>['workflowHook'];
  displayMode: 'simple' | 'background' | 'full';
  editMode: boolean;
  contactId?: string;
  initialData?: Partial<StreamlinedContactData>;
  submitting: boolean;
  onSubmit: (
    data: StreamlinedContactData,
    options: WorkflowOptions
  ) => void | Promise<void>;
  onCancel: () => void;
  onDialogSuccess: () => void;
  onDialogError: (error: string) => void;
}

const FormVariantContent: React.FC<FormVariantContentProps> = ({
  formHook,
  workflowHook,
  displayMode,
  editMode,
  contactId,
  initialData,
  submitting,
  onSubmit,
  onCancel,
  onDialogSuccess,
  onDialogError,
}) => {
  const handleConfirmationProceed = useCallback(async () => {
    // handleConfirmationProceed throws on failure, so onSubmit is only reached
    // on success. The hook manages error state internally via setIsSubmitting.
    await workflowHook.handleConfirmationProceed(
      formHook.formData,
      formHook.workflowOptions
    );
    onSubmit(formHook.formData, formHook.workflowOptions);
  }, [workflowHook, formHook, onSubmit]);

  useConfirmationAutoProceeed(
    workflowHook.confirmationTimer,
    handleConfirmationProceed
  );

  const handleSubmit = useFormSubmitHandler({
    formHook,
    workflowHook,
    editMode,
    contactId,
    initialData,
    onSubmit,
    onCancel,
  });

  const handleFormSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      handleSubmit();
    },
    [handleSubmit]
  );

  const handleAdvancedToggle = useCallback(
    () => formHook.setShowAdvanced(!formHook.showAdvanced),
    [formHook]
  );

  const showAdvancedSection =
    displayMode === 'full' || formHook.showAdvanced || !editMode;
  const submitText = getSubmitText(editMode, displayMode, submitting);

  return (
    <>
      <DialogHeader className="flex-shrink-0">
        <DialogTitle>{getModalTitle(editMode, displayMode)}</DialogTitle>
        <DialogDescription className="sr-only">
          {editMode
            ? 'Edit contact details'
            : 'Fill in contact information to create a new contact'}
        </DialogDescription>
      </DialogHeader>

      <form
        onSubmit={handleFormSubmit}
        className="flex flex-col min-h-0 flex-1"
      >
        <div className="flex-1 overflow-y-auto space-y-6 pr-1">
          <StreamlinedContactForm formHook={formHook} />
          {showAdvancedSection && (
            <StreamlinedContactAdvanced formHook={formHook} />
          )}
          {displayMode !== 'full' && (
            <AdvancedToggle
              showAdvanced={formHook.showAdvanced}
              onToggle={handleAdvancedToggle}
            />
          )}
          <SubmitError error={formHook.validationErrors.submit} />
        </div>
        <FormActions
          onCancel={onCancel}
          isSubmitting={submitting}
          submitText={submitText}
        />
      </form>

      <FormVariantDialogs
        workflowHook={workflowHook}
        formData={formHook.formData}
        workflowOptions={formHook.workflowOptions}
        onConfirmationProceed={handleConfirmationProceed}
        onSuccess={onDialogSuccess}
        onError={onDialogError}
      />
    </>
  );
};

// =============================================================================
// Submit Handler Hook
// =============================================================================

interface UseFormSubmitHandlerParams {
  formHook: ReturnType<typeof useFormVariantState>['formHook'];
  workflowHook: ReturnType<typeof useFormVariantState>['workflowHook'];
  editMode: boolean;
  contactId?: string;
  initialData?: Partial<StreamlinedContactData>;
  onSubmit: (
    data: StreamlinedContactData,
    options: WorkflowOptions
  ) => void | Promise<void>;
  onCancel: () => void;
}

function useFormSubmitHandler({
  formHook,
  workflowHook,
  editMode,
  contactId,
  initialData,
  onSubmit,
  onCancel,
}: UseFormSubmitHandlerParams): () => Promise<void> {
  const { tContacts } = useTranslation();
  return useCallback(async () => {
    if (!formHook.validateForm()) return;

    const result =
      editMode && contactId
        ? await workflowHook.updateContact(
            contactId,
            formHook.formData,
            formHook.workflowOptions,
            initialData
          )
        : await workflowHook.createContact(
            formHook.formData,
            formHook.workflowOptions
          );

    if (result.success && !result.requiresConfirmation) {
      onSubmit(formHook.formData, formHook.workflowOptions);
      onCancel();
    } else if (!result.success) {
      // Keep the modal open with the user's input and say why the save failed
      // (generic message when the failure carries none).
      formHook.setValidationError(
        'submit',
        result.error || tContacts('form.saveFailed')
      );
    }
  }, [
    tContacts,
    formHook,
    workflowHook,
    onSubmit,
    onCancel,
    editMode,
    contactId,
    initialData,
  ]);
}

// =============================================================================
// Sub-components
// =============================================================================

interface AdvancedToggleProps {
  showAdvanced: boolean;
  onToggle: () => void;
}

const AdvancedToggle: React.FC<AdvancedToggleProps> = ({
  showAdvanced,
  onToggle,
}) => (
  <Button
    type="button"
    variant="ghost"
    size="sm"
    onClick={onToggle}
    className="w-full"
  >
    {showAdvanced ? 'Hide Advanced Options' : 'Show Advanced Options'}
  </Button>
);

interface SubmitErrorProps {
  error?: string;
}

const SubmitError: React.FC<SubmitErrorProps> = ({ error }) => {
  if (!error) return null;
  return (
    <div
      role="alert"
      className="p-3 bg-error-50 dark:bg-error-950/30 border border-error-300 dark:border-error-700 rounded"
    >
      <p className="text-error-700 dark:text-error-300 text-sm">{error}</p>
    </div>
  );
};

interface FormActionsProps {
  onCancel: () => void;
  isSubmitting: boolean;
  submitText: string;
}

const FormActions: React.FC<FormActionsProps> = ({
  onCancel,
  isSubmitting,
  submitText,
}) => (
  <div className="flex-shrink-0 flex gap-2 justify-end pt-4 mt-4 border-t">
    <Button type="button" variant="outline" onClick={onCancel}>
      Cancel
    </Button>
    <Button type="submit" disabled={isSubmitting}>
      {isSubmitting && (
        <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full mr-2" />
      )}
      {submitText}
    </Button>
  </div>
);

// =============================================================================
// Helpers
// =============================================================================

function getModalTitle(editMode: boolean, displayMode: string): string {
  if (editMode) return 'Edit Contact';
  switch (displayMode) {
    case 'background':
      return 'Quick Add Contact';
    case 'full':
      return 'Add Contact (Advanced)';
    default:
      return 'Add Contact';
  }
}

function getSubmitText(
  editMode: boolean,
  displayMode: string,
  isSubmitting: boolean
): string {
  if (isSubmitting) return editMode ? 'Updating...' : 'Creating...';
  if (editMode) return 'Update Contact';
  return displayMode === 'background' ? 'Quick Add' : 'Create Contact';
}

export default FormVariant;
