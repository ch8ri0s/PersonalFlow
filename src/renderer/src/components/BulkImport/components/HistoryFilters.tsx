// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { HistoryFilter } from '../hooks/useImportHistory';

interface HistoryFiltersProps {
  filter: HistoryFilter;
  /** Rows each tab shows (from its own server-filtered page). */
  counts: Record<HistoryFilter, number>;
  onFilterChange: (filter: HistoryFilter) => void;
}

export const HistoryFilters: React.FC<HistoryFiltersProps> = ({
  filter,
  counts,
  onFilterChange,
}) => {
  const getButtonClass = (isActive: boolean) =>
    `px-4 py-2 rounded-lg text-sm font-medium ${
      isActive
        ? 'bg-action-primary text-action-primary-foreground'
        : 'bg-white dark:bg-gray-800 text-foreground border border'
    }`;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="flex space-x-2">
        <button
          data-testid="import-history-filter-all"
          onClick={() => onFilterChange('all')}
          className={getButtonClass(filter === 'all')}
        >
          All ({counts.all})
        </button>
        <button
          data-testid="import-history-filter-completed"
          onClick={() => onFilterChange('completed')}
          className={getButtonClass(filter === 'completed')}
        >
          Completed ({counts.completed})
        </button>
        <button
          data-testid="import-history-filter-failed"
          onClick={() => onFilterChange('failed')}
          className={getButtonClass(filter === 'failed')}
        >
          Failed ({counts.failed})
        </button>
      </div>
    </div>
  );
};
