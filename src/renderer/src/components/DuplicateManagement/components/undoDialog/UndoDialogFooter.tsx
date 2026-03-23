// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FaUndo } from 'react-icons/fa';
import { useTranslation } from '../../../../hooks';

interface UndoDialogFooterProps {
  onCancel: () => void;
  onConfirm: () => void;
  isUndoing: boolean;
}

/**
 * Footer component for the undo confirmation dialog
 * Contains cancel and confirm action buttons
 */
export const UndoDialogFooter: React.FC<UndoDialogFooterProps> = ({
  onCancel,
  onConfirm,
  isUndoing,
}) => {
  const { tDuplicates, tAccessibility } = useTranslation();

  return (
    <div
      className="flex items-center justify-end gap-3 p-4 border-t bg-muted/30"
      role="group"
      aria-label={tAccessibility('dialogActions')}
      data-testid="undo-dialog-footer"
    >
      <button
        type="button"
        onClick={onCancel}
        disabled={isUndoing}
        className="px-4 py-2 rounded-md border bg-background text-sm font-medium hover:bg-muted transition-colors disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
        aria-label={tAccessibility('cancelAndClose')}
        aria-disabled={isUndoing}
        data-testid="undo-dialog-cancel-button"
      >
        {tDuplicates('undo.cancel')}
      </button>
      <button
        type="button"
        onClick={onConfirm}
        disabled={isUndoing}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-warning-600 text-white text-sm font-medium hover:bg-warning-800 transition-colors disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-warning-600 focus:ring-offset-2"
        aria-label={
          isUndoing ? 'Undoing merge operation...' : 'Confirm undo merge'
        }
        aria-busy={isUndoing}
        aria-disabled={isUndoing}
        data-testid="undo-dialog-confirm-button"
      >
        {isUndoing ? (
          <>
            <div
              className="h-4 w-4 border-2 border-white border-t-transparent rounded-full animate-spin"
              aria-hidden="true"
            />
            <span>{tDuplicates('undo.undoing')}</span>
          </>
        ) : (
          <>
            <FaUndo className="h-4 w-4" aria-hidden="true" />
            <span>{tDuplicates('undo.undoMerge')}</span>
          </>
        )}
      </button>
    </div>
  );
};
