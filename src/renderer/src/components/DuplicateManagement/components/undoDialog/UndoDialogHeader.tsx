// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FaExclamationTriangle, FaTimes } from 'react-icons/fa';
import { useTranslation } from '../../../../hooks';

interface UndoDialogHeaderProps {
  onClose: () => void;
  isUndoing: boolean;
  titleId?: string;
}

/**
 * Header component for the undo confirmation dialog
 * Displays title with warning icon and close button
 */
export const UndoDialogHeader: React.FC<UndoDialogHeaderProps> = ({
  onClose,
  isUndoing,
  titleId = 'undo-dialog-title',
}) => {
  const { tDuplicates } = useTranslation();

  return (
    <div
      className="flex items-center justify-between p-4 border-b"
      data-testid="undo-dialog-header"
    >
      <div className="flex items-center gap-3">
        <div
          className="p-2 rounded-full bg-warning-100 text-warning-600"
          aria-hidden="true"
        >
          <FaExclamationTriangle className="h-5 w-5" />
        </div>
        <h2
          id={titleId}
          className="text-lg font-semibold"
          data-testid="undo-dialog-title"
        >
          {tDuplicates('undo.dialogTitle')}
        </h2>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="p-2 rounded-md hover:bg-muted transition-colors focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
        disabled={isUndoing}
        aria-label={tDuplicates('undo.closeDialog')}
        aria-disabled={isUndoing}
        data-testid="undo-dialog-close-button"
      >
        <FaTimes className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
};
