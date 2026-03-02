// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FaUndo, FaTimes } from 'react-icons/fa';

interface MergeItemActionsProps {
  mergeId: string;
  isUndone: boolean;
  canUndo: boolean;
  onUndoClick: (e: React.MouseEvent) => void;
}

/**
 * Action buttons for merge history items
 * Provides accessible undo functionality
 */
export const MergeItemActions: React.FC<MergeItemActionsProps> = ({
  mergeId,
  isUndone,
  canUndo,
  onUndoClick,
}) => {
  if (isUndone) {
    return (
      <span
        className="inline-flex items-center gap-1 text-xs text-muted-foreground"
        data-testid={`merge-history-undone-badge-${mergeId}`}
        aria-label="This merge has been undone"
      >
        <FaTimes className="h-3 w-3" aria-hidden="true" />
        <span>Undone</span>
      </span>
    );
  }

  if (canUndo) {
    return (
      <button
        type="button"
        onClick={onUndoClick}
        className="inline-flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm font-medium hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
        data-testid={`merge-history-undo-button-${mergeId}`}
        aria-label="Undo this merge operation"
      >
        <FaUndo className="h-4 w-4" aria-hidden="true" />
        Undo
      </button>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1 text-xs text-muted-foreground"
      data-testid={`merge-history-undo-unavailable-${mergeId}`}
      aria-label="Undo is not available for this merge"
    >
      <FaTimes className="h-4 w-4" aria-hidden="true" />
      <span className="sr-only">Undo not available</span>
    </span>
  );
};
