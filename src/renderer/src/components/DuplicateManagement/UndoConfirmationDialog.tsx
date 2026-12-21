// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { MergeHistory } from '../../../../contracts/dedup/merge-operations.contract';
import {
  UndoDialogHeader,
  UndoWarningSection,
  UndoMergeDetails,
  UndoReasonInput,
  UndoDialogFooter,
} from './components/undoDialog';
import { PostMergeModificationWarning } from './components/undoDialog/PostMergeModificationWarning';
import { useModalPresence } from '../../hooks/ui/useModalPresence';

interface UndoConfirmationDialogProps {
  open: boolean;
  merge: MergeHistory | null;
  isUndoing: boolean;
  hasModifications?: boolean;
  modifiedFields?: string[];
  onConfirm: (mergeId: string, reason?: string) => void;
  onCancel: () => void;
}

/**
 * Confirmation dialog for undoing merge operations
 * Implements accessible modal pattern with focus trap and keyboard navigation
 */
export const UndoConfirmationDialog: React.FC<UndoConfirmationDialogProps> = ({
  open,
  merge,
  isUndoing,
  hasModifications,
  modifiedFields,
  onConfirm,
  onCancel,
}) => {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousActiveElement = useRef<Element | null>(null);
  // One condition for both rendering and modal presence (Story 86.2)
  const visible = open && merge !== null;
  useModalPresence(visible);

  const handleConfirm = useCallback(() => {
    if (merge) {
      onConfirm(merge.id, reason || undefined);
    }
  }, [merge, reason, onConfirm]);

  const handleCancel = useCallback(() => {
    setReason('');
    onCancel();
  }, [onCancel]);

  // Handle Escape key
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape' && !isUndoing) {
        handleCancel();
      }
    },
    [handleCancel, isUndoing]
  );

  // Focus management for accessibility
  useEffect(() => {
    if (open) {
      previousActiveElement.current = document.activeElement;
      // Focus the dialog when it opens
      dialogRef.current?.focus();
    } else {
      // Restore focus when dialog closes
      if (previousActiveElement.current instanceof HTMLElement) {
        previousActiveElement.current.focus();
      }
    }
  }, [open]);

  if (!visible) {
    return null;
  }

  const entityCount = merge.source_entity_ids?.length || 0;
  const dialogDescription = t('duplicates.undo.dialogDescription', {
    count: entityCount,
  });

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
      data-testid="undo-confirmation-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="undo-dialog-title"
      aria-describedby="undo-dialog-description"
      onClick={(e) => {
        // Close when clicking backdrop (unless undoing)
        if (e.target === e.currentTarget && !isUndoing) {
          handleCancel();
        }
      }}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={dialogRef}
        className="bg-background rounded-lg shadow-lg max-w-lg w-full mx-4 focus:outline-none"
        tabIndex={-1}
      >
        <UndoDialogHeader
          onClose={handleCancel}
          isUndoing={isUndoing}
          titleId="undo-dialog-title"
        />

        <div className="p-4 space-y-4">
          <p id="undo-dialog-description" className="sr-only">
            {dialogDescription}
          </p>
          <UndoWarningSection sourceEntityCount={entityCount} />
          {hasModifications && (
            <PostMergeModificationWarning modifiedFields={modifiedFields} />
          )}
          <UndoMergeDetails merge={merge} />
          <UndoReasonInput
            value={reason}
            onChange={setReason}
            isUndoing={isUndoing}
          />
        </div>

        <UndoDialogFooter
          onCancel={handleCancel}
          onConfirm={handleConfirm}
          isUndoing={isUndoing}
        />
      </div>
    </div>
  );
};
