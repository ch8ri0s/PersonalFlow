// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

import { Button } from '../../ui';

interface SelectedActionsBarProps {
  selectedCount: number;
  canMerge: boolean;
  onMerge: () => void;
  onClear: () => void;
  tCompanies: (key: string) => string;
}

/**
 * Bulk-action bar shown when one or more companies are selected.
 * Renders the selected count plus merge / clear actions.
 */
export const SelectedActionsBar: React.FC<SelectedActionsBarProps> = ({
  selectedCount,
  canMerge,
  onMerge,
  onClear,
  tCompanies,
}) => (
  <div
    className="flex items-center gap-3 p-2 bg-[var(--color-brand-50)] dark:bg-[var(--color-brand-900)]/20 rounded"
    data-testid="virtualized-companies-table-selected-actions"
  >
    <span
      className="text-sm font-medium"
      data-testid="virtualized-companies-table-selected-count"
    >
      {selectedCount} {tCompanies('selected')}
    </span>
    <Button
      variant="outline"
      size="sm"
      onClick={onMerge}
      disabled={!canMerge}
      title={canMerge ? undefined : tCompanies('mergeRequiresTwo')}
      data-testid="virtualized-companies-table-merge-selected-button"
    >
      {tCompanies('mergeSelected')}
    </Button>
    <Button
      variant="ghost"
      size="sm"
      onClick={onClear}
      data-testid="virtualized-companies-table-clear-selection-button"
    >
      {tCompanies('clearSelection')}
    </Button>
  </div>
);
