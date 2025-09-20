import React, { useEffect, useRef, useCallback, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AnimatePresence } from 'framer-motion';
import { UnifiedContactModalProps } from '../types/UnifiedContactModal';
import { logger } from '../utils/logger';
import { checkForDuplicates as _checkForDuplicates } from '../utils/duplicateDetection';
import { MergeContactDialog } from './MergeContactDialog';
import { ContactCreationDebugPanel } from './debug/ContactCreationDebugPanel';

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

  // Debug panel state (DEV mode only)
  const [deduplicationStatus, setDeduplicationStatus] = useState<{
    isChecking: boolean;
    result?: any;
    error?: string;
  }>({ isChecking: false });
  const [workflowStatus, setWorkflowStatus] = useState<{
    currentPhase: string;
    completedPhases: string[];
    data: Record<string, any>;
  }>({ currentPhase: 'form', completedPhases: [], data: {} });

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

      // Update debug panel - starting submission
      setWorkflowStatus(prev => ({
        ...prev,
        currentPhase: 'submitting',
        completedPhases: [...prev.completedPhases, 'form']
      }));

      logger.debug('Submitting contact form:', {
        mode,
        formData: modalState.formData,
        validation: modalState.validation,
      });

      await onSubmit(modalState.formData);

      // Update debug panel - submission complete
      setWorkflowStatus(prev => ({
        ...prev,
        currentPhase: 'completed',
        completedPhases: [...prev.completedPhases, 'submitting']
      }));

      if (modalState.showAddAnother && mode === 'create') {
        resetForm();
        firstInputRef.current?.focus();
      } else {
        handleClose();
      }
    } catch (error) {
      logger.error('Error submitting contact form:', { error });
      // Update debug panel - submission failed
      setWorkflowStatus(prev => ({
        ...prev,
        currentPhase: 'error',
        data: { ...prev.data, error: error instanceof Error ? error.message : 'Unknown error' }
      }));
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
      <DialogContent className="w-[90vw] h-[90vh] max-w-none max-h-none p-0 overflow-hidden">
        <div className="flex flex-col h-full">
          <DialogHeader className="px-8 py-6 border-b shrink-0">
            <div className="flex items-center justify-between">
              <div>
                <DialogTitle className="text-xl text-foreground" id="modalTitle">{modalTitle}</DialogTitle>
                <DialogDescription className="text-muted-foreground">
                  {mode === 'edit'
                    ? 'Update the contact information below.'
                    : 'Fill the form to add a new contact to your network.'}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="flex-1 flex flex-col overflow-hidden">
            <form
              onSubmit={handleSubmit}
              className="flex-1 flex flex-col overflow-hidden"
            >
              <div className="flex-1 overflow-y-auto p-8">
                <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-8 h-full min-h-[600px]">
                  {/* Column 1: Basic Information */}
                  <div className="space-y-6">
                    <div>
                      <h3 className="text-lg font-medium mb-4 text-foreground">Basic Information</h3>
                      <BasicInfoSection
                        formData={modalState.formData}
                        onFieldUpdate={updateFormField}
                        validation={modalState.validation}
                        firstInputRef={
                          firstInputRef as React.RefObject<HTMLInputElement>
                        }
                      />
                    </div>
                  </div>

                  {/* Column 2: Contact Information */}
                  <div className="space-y-6">
                    <div>
                      <h3 className="text-lg font-medium mb-4 text-foreground">Communication</h3>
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
                  </div>

                  {/* Column 3: Notes & Advanced Options */}
                  <div className="space-y-6">
                    <div>
                      <h3 className="text-lg font-medium mb-4 text-foreground">Notes</h3>
                      <NotesSection
                        notes={modalState.formData.notes || ''}
                        onNotesChange={(notes: string) =>
                          updateFormField('notes', notes)
                        }
                      />
                    </div>

                    {/* Advanced Options */}
                    <div>
                      <h3 className="text-lg font-medium mb-4 text-foreground">Advanced Options</h3>
                      <div className="space-y-3">
                        {/* Simplified Processing Options */}
                        <div className="flex items-center justify-between">
                          <div className="flex flex-col">
                            <span className="text-sm">Skip duplicate check</span>
                            <span className="text-xs text-gray-500">Create contact without checking for duplicates</span>
                          </div>
                          <Checkbox
                            checked={modalState.formData.skipDuplicateCheck || false}
                            onCheckedChange={(checked) => updateFormField('skipDuplicateCheck', checked as boolean)}
                          />
                        </div>

                        {/* DEV Mode Debug Info */}
                        {process.env.NODE_ENV === 'development' && (
                          <div className="mt-4 p-3 bg-gray-50 rounded border">
                            <div className="text-xs font-medium mb-2">Debug Information (DEV Mode):</div>
                            <div className="text-xs text-gray-600 space-y-1">
                              <div>Auto-merge: Disabled</div>
                              <div>Workflow Status: {workflowStatus.currentPhase}</div>
                              <div>Validation: {modalState.validation.isValid ? 'Valid' : 'Invalid'}</div>
                              <div>Form Data: {Object.keys(modalState.formData).length} fields</div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="border-t px-8 py-6 shrink-0">
                <div className="flex items-center justify-between">
                  {mode === 'create' && (
                    <div className="flex items-center space-x-2">
                      <Checkbox
                        id="addAnother"
                        checked={modalState.showAddAnother}
                        onCheckedChange={(checked) => setShowAddAnother(checked as boolean)}
                      />
                      <label htmlFor="addAnother" className="text-sm text-foreground">
                        Add another contact after this one
                      </label>
                    </div>
                  )}
                  
                  <div className="flex gap-3 ml-auto">
                    <Button 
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
                      className="bg-blue-primary hover:bg-blue-primary/90 text-blue-primary-foreground"
                    >
                      {(modalState.isSubmitting || isCheckingDuplicates) && (
                        <Loader2 className="w-4 h-4 animate-spin mr-2" />
                      )}
                      {submitText}
                    </Button>
                  </div>
                </div>
              </div>
            </form>
          </div>
        </div>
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

      {/* Debug Panel (DEV mode only) */}
      <ContactCreationDebugPanel
        formData={modalState.formData}
        validation={modalState.validation}
        isSubmitting={modalState.isSubmitting}
        deduplicationStatus={deduplicationStatus}
        workflowStatus={workflowStatus}
      />
    </Dialog>
  );
};

export default UnifiedAddContactModal;
