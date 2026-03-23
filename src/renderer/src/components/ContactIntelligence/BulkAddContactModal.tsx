// SPDX-License-Identifier: EUPL-1.2
// @ts-nocheck
import React from 'react';
import type { ContactSuggestion } from '../../../../types/shared/ContactSuggestion';
import { useTranslation } from '../../hooks';
import { useBulkAdd } from './hooks/useBulkAdd';
import { BulkAddModalContent } from './components/BulkAddModalContent';
import { DuplicateWarningModal } from '../DuplicateManagement/DuplicateWarningModal';

interface BulkAddContactModalProps {
  isOpen: boolean;
  onClose: () => void;
  suggestions: ContactSuggestion[];
  onContactsAdded: (addedSuggestionIds: string[]) => void;
}

const BulkAddContactModal: React.FC<BulkAddContactModalProps> = ({
  isOpen,
  onClose,
  suggestions,
  onContactsAdded,
}) => {
  const { tIntelligence, tCommon } = useTranslation();
  const {
    // Form state
    contactsData,
    excludedSuggestions,
    loading,
    error,
    includedCount,
    // Form handlers
    handleInputChange,
    handleExcludeToggle,
    handleAddAll,
    // Duplicate detection state
    pendingDuplicate,
    selectedMergeTargetId,
    isMerging,
    isCheckingDuplicates,
    duplicatesSkipped,
    // Duplicate handlers
    handleSelectMergeTarget,
    handleSkipDuplicate,
    handleCreateAnyway,
    handleMergeWithExisting,
    handleCancelDuplicate,
    // Processing state
    addedIds,
  } = useBulkAdd(suggestions);

  const onSubmit = async () => {
    const resultIds = await handleAddAll();
    if (resultIds.length > 0) {
      onContactsAdded(resultIds);
    }
  };

  // Handle closing - also cancel any pending duplicate operation
  const handleClose = () => {
    if (pendingDuplicate) {
      handleCancelDuplicate();
    }
    onClose();
  };

  if (!isOpen) return null;

  // Determine button text based on state
  const getSubmitButtonText = () => {
    if (isCheckingDuplicates) {
      return (
        tIntelligence('checkingDuplicates') || 'Checking for duplicates...'
      );
    }
    if (loading) {
      return tIntelligence('addingContacts');
    }
    return tIntelligence('addAll', { count: includedCount });
  };

  return (
    <>
      <div
        className="modal-overlay"
        onClick={handleClose}
        data-testid="modal-bulk-add-overlay"
      >
        <div
          className="bulk-add-modal"
          onClick={(e) => e.stopPropagation()}
          data-testid="modal-bulk-add-container"
        >
          <div className="modal-header" data-testid="modal-bulk-add-header">
            <h2>
              {tIntelligence('addContacts', { count: suggestions.length })}
            </h2>
            <button
              className="close-button"
              onClick={handleClose}
              data-testid="modal-bulk-add-close-button"
            >
              ✕
            </button>
          </div>

          <BulkAddModalContent
            suggestions={suggestions}
            contactsData={contactsData}
            excludedSuggestions={excludedSuggestions}
            error={error}
            includedCount={includedCount}
            handleInputChange={handleInputChange}
            handleExcludeToggle={handleExcludeToggle}
          />

          {/* Progress indicator during bulk add */}
          {loading && addedIds.length > 0 && (
            <div className="bulk-add-progress" data-testid="bulk-add-progress">
              <span>
                {tIntelligence('addedProgress', {
                  added: addedIds.length,
                  total: includedCount,
                }) ||
                  `Added ${addedIds.length} of ${includedCount} contacts...`}
              </span>
              {duplicatesSkipped.length > 0 && (
                <span className="duplicates-skipped">
                  {tIntelligence('duplicatesSkipped', {
                    count: duplicatesSkipped.length,
                  }) || `(${duplicatesSkipped.length} duplicates skipped)`}
                </span>
              )}
            </div>
          )}

          <div className="modal-actions">
            <button
              className="cancel-button"
              onClick={handleClose}
              disabled={loading || isMerging}
              data-testid="modal-bulk-add-cancel-button"
            >
              {tCommon('cancel')}
            </button>
            <button
              className="add-all-button"
              onClick={onSubmit}
              disabled={loading || isCheckingDuplicates || includedCount === 0}
              data-testid="modal-bulk-add-submit-button"
            >
              {getSubmitButtonText()}
            </button>
          </div>
        </div>
      </div>

      {/* Duplicate Warning Modal - shown when a duplicate is detected during bulk add */}
      <DuplicateWarningModal
        open={!!pendingDuplicate}
        duplicateResult={pendingDuplicate?.duplicateResult ?? null}
        selectedMatchId={selectedMergeTargetId}
        isMerging={isMerging}
        onSelectMatch={handleSelectMergeTarget}
        onCreateAnyway={handleCreateAnyway}
        onMergeWithExisting={handleMergeWithExisting}
        onCancel={handleSkipDuplicate}
      />
    </>
  );
};

export default BulkAddContactModal;
