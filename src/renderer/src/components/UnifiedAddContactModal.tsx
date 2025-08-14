import React, { useEffect, useRef, useCallback, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AnimatePresence } from 'framer-motion';
import { UnifiedContactModalProps } from '../types/UnifiedContactModal';
import { logger } from '../utils/logger';
import { checkForDuplicates as _checkForDuplicates } from '../utils/duplicateDetection';
import { MergeContactDialog } from './MergeContactDialog';

// Import the new sections
import { BasicInfoSection } from './UnifiedAddContactModal/sections/BasicInfoSection';
import { ContactMethodsSection } from './UnifiedAddContactModal/sections/ContactMethodsSection';
import { NotesSection } from './UnifiedAddContactModal/sections/NotesSection';

// Import the new hook
import { useModalState } from './UnifiedAddContactModal/hooks/useModalState';
// UI primitives (shadcn via barrel)
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  Button,
  Checkbox,
} from '../ui';

const UnifiedAddContactModal: React.FC<UnifiedContactModalProps> = ({
  open,
  onOpenChange,
  onSubmit,
  mode = 'create',
  initialData = {},
  enrichmentData,
  source: _source = 'navigation',
  loading: _loading = false,
  onDraftSave: _onDraftSave,
  suggestionData,
}) => {
  const _modalRef = useRef<HTMLDivElement>(null);
  const firstInputRef = useRef<HTMLInputElement | null>(null);

  // Use the new modal state hook
  const {
    modalState,
    updateFormField,
    resetForm,
    setSubmitting,
    setShowAddAnother,
    // Contact method management
    addEmail,
    updateEmail,
    removeEmail,
    reorderEmails,
    addPhone,
    updatePhone,
    removePhone,
    reorderPhones,
    addMeetingId,
    updateMeetingId,
    removeMeetingId,
    reorderMeetingIds,
  } = useModalState(mode, initialData, enrichmentData?.fields, suggestionData);

  // Duplicate detection state
  const [isCheckingDuplicates, _setIsCheckingDuplicates] = useState(false);
  const [showMergeDialog, setShowMergeDialog] = useState(false);
  const [potentialMergeContact, setPotentialMergeContact] = useState<any>(null);

  // Focus management
  useEffect(() => {
    if (open && firstInputRef.current) {
      const timer = setTimeout(() => {
        firstInputRef.current?.focus();
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [open]);

  // Reset form when modal closes
  useEffect(() => {
    if (!open) {
      resetForm();
    }
  }, [open, resetForm]);

  const handleClose = useCallback(() => {
    if (!modalState.isSubmitting && !isCheckingDuplicates) {
      onOpenChange(false);
    }
  }, [modalState.isSubmitting, isCheckingDuplicates, onOpenChange]);

  const handleMergeComplete = useCallback(
    (mergedContact: any) => {
      setShowMergeDialog(false);
      setPotentialMergeContact(null);

      if (mergedContact) {
        handleClose();
      }
    },
    [setShowMergeDialog, setPotentialMergeContact, handleClose]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (
      !modalState.validation.isValid ||
      modalState.isSubmitting ||
      isCheckingDuplicates
    ) {
      return;
    }

    try {
      setSubmitting(true);

      logger.debug('Submitting contact form:', {
        mode,
        formData: modalState.formData,
        validation: modalState.validation,
      });

      await onSubmit(modalState.formData);

      if (modalState.showAddAnother && mode === 'create') {
        resetForm();
        firstInputRef.current?.focus();
      } else {
        handleClose();
      }
    } catch (error) {
      logger.error('Error submitting contact form:', { error });
    } finally {
      setSubmitting(false);
    }
  };

  // Rely on Dialog's open prop; no early return needed

  const modalTitle = mode === 'edit' ? 'Edit Contact' : 'Add New Contact';
  const submitText = modalState.isSubmitting
    ? 'Saving...'
    : isCheckingDuplicates
      ? 'Checking for duplicates...'
      : mode === 'edit'
        ? 'Update Contact'
        : 'Add Contact';

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) handleClose();
      }}
    >
      <DialogContent className="w-full max-w-sm sm:max-w-md md:max-w-3xl lg:max-w-5xl max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-4rem)]">
        <DialogHeader>
          <DialogTitle id="modalTitle">{modalTitle}</DialogTitle>
          <DialogDescription>
            {mode === 'edit'
              ? 'Update the contact details'
              : 'Fill the form to add a new contact'}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit}
          className="flex-1 flex flex-col overflow-hidden"
        >
          <div className="flex-1 overflow-y-auto px-2 md:px-4 py-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              <div className="col-span-1">
                <BasicInfoSection
                  formData={modalState.formData}
                  onFieldUpdate={updateFormField}
                  validation={modalState.validation}
                  firstInputRef={
                    firstInputRef as React.RefObject<HTMLInputElement>
                  }
                />
              </div>
              <div className="col-span-1">
                <h3 className="text-sm font-medium text-zinc-700 dark:text-zinc-300 border-b border-zinc-200 dark:border-zinc-700 pb-2 mb-4">
                  Communication
                </h3>
                <ContactMethodsSection
                  emails={modalState.formData.emails}
                  phones={modalState.formData.phones}
                  meetingIds={modalState.formData.meetingIds}
                  onAddEmail={addEmail}
                  onAddPhone={addPhone}
                  onAddMeetingId={addMeetingId}
                  onUpdateEmail={updateEmail}
                  onUpdatePhone={updatePhone}
                  onUpdateMeetingId={updateMeetingId}
                  onRemoveEmail={removeEmail}
                  onRemovePhone={removePhone}
                  onRemoveMeetingId={removeMeetingId}
                  onReorderEmails={reorderEmails}
                  onReorderPhones={reorderPhones}
                  onReorderMeetingIds={reorderMeetingIds}
                />
              </div>
              <div className="col-span-1">
                <NotesSection
                  notes={modalState.formData.notes || ''}
                  onNotesChange={(notes: string) =>
                    updateFormField('notes', notes)
                  }
                />
              </div>
            </div>
          </div>

          <DialogFooter className="gap-3 pt-4">
            {mode === 'create' && (
              <label className="flex items-center gap-2 text-sm text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)] mr-auto">
                <Checkbox
                  checked={modalState.showAddAnother}
                  onCheckedChange={(v) => setShowAddAnother(Boolean(v))}
                />
                Add another contact
              </label>
            )}

            <Button
              type="button"
              variant="outline"
              onClick={handleClose}
              disabled={modalState.isSubmitting || isCheckingDuplicates}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                modalState.isSubmitting ||
                isCheckingDuplicates ||
                !modalState.validation.isValid
              }
            >
              {(modalState.isSubmitting || isCheckingDuplicates) && (
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
              )}
              {submitText}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>

      {/* Merge Dialog */}
      <AnimatePresence>
        {showMergeDialog && potentialMergeContact && (
          <MergeContactDialog
            open={showMergeDialog}
            onOpenChange={setShowMergeDialog}
            duplicate={potentialMergeContact}
            currentForm={modalState.formData}
            onMergeComplete={handleMergeComplete}
          />
        )}
      </AnimatePresence>
    </Dialog>
  );
};

export default UnifiedAddContactModal;
