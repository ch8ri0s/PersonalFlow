// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FaTimes, FaCheck } from 'react-icons/fa';
import { useTranslation } from '../../../hooks';

interface ComparisonActionsProps {
  onDismiss?: () => void;
  onMerge: () => void;
  isMerging: boolean;
}

/**
 * Action buttons for the duplicate comparison view
 * Provides accessible dismiss and merge controls
 */
export const ComparisonActions: React.FC<ComparisonActionsProps> = ({
  onDismiss,
  onMerge,
  isMerging,
}) => {
  const { tDuplicates, tAccessibility } = useTranslation();

  return (
    <div
      className="flex items-center justify-between border-t pt-6"
      data-testid="duplicates-comparison-actions"
      role="group"
      aria-label={tAccessibility('duplicateResolutionActions')}
    >
      <button
        type="button"
        onClick={onDismiss}
        disabled={isMerging}
        className="inline-flex items-center gap-2 rounded-md border bg-background px-4 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
        data-testid="duplicates-comparison-dismiss-button"
        aria-label={tAccessibility('markAsNotDuplicates')}
        aria-disabled={isMerging}
      >
        <FaTimes className="h-4 w-4" aria-hidden="true" />
        {tDuplicates('actions.notDuplicates')}
      </button>
      <button
        type="button"
        onClick={onMerge}
        disabled={isMerging}
        className="inline-flex items-center gap-2 rounded-md bg-primary px-6 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
        data-testid="duplicates-comparison-merge-button"
        aria-label={
          isMerging
            ? 'Merging records...'
            : 'Review and merge these duplicate records'
        }
        aria-busy={isMerging}
        aria-disabled={isMerging}
      >
        <FaCheck className="h-4 w-4" aria-hidden="true" />
        {isMerging
          ? tDuplicates('actions.merging')
          : tDuplicates('actions.reviewAndMerge')}
      </button>
    </div>
  );
};
