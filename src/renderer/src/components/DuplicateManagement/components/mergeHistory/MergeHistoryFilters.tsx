// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from '../../../../hooks';

interface MergeHistoryFiltersProps {
  includeUndone: boolean;
  onIncludeUndoneChange: (value: boolean) => void;
  onRefresh: () => void;
  isLoading: boolean;
  totalCount: number;
}

export const MergeHistoryFilters: React.FC<MergeHistoryFiltersProps> = ({
  includeUndone,
  onIncludeUndoneChange,
  onRefresh,
  isLoading,
  totalCount,
}) => {
  const { tDuplicates, tCommon } = useTranslation();

  return (
    <div
      className="rounded-lg border bg-card p-4"
      data-testid="merge-history-filters"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={includeUndone}
              onChange={(e) => onIncludeUndoneChange(e.target.checked)}
              className="rounded border-gray-300"
              data-testid="merge-history-include-undone-checkbox"
            />
            {tDuplicates('mergeHistory.includeUndone')}
          </label>
        </div>

        <button
          onClick={onRefresh}
          disabled={isLoading}
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          data-testid="merge-history-refresh-button"
        >
          {isLoading ? tCommon('loading') : tCommon('refresh')}
        </button>
      </div>

      {totalCount > 0 && (
        <div
          className="mt-4 text-sm text-muted-foreground"
          data-testid="merge-history-count"
        >
          {tDuplicates('mergeHistory.operationsFound', { count: totalCount })}
        </div>
      )}
    </div>
  );
};
