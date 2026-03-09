// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

interface ImportSession {
  id: string;
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
}

interface HistoryFiltersProps {
  filter: 'all' | 'completed' | 'failed';
  sessions: ImportSession[];
  onFilterChange: (filter: 'all' | 'completed' | 'failed') => void;
}

export const HistoryFilters: React.FC<HistoryFiltersProps> = ({
  filter,
  sessions,
  onFilterChange,
}) => {
  const completedCount = sessions.filter(
    (s) => s.status === 'completed'
  ).length;
  const failedCount = sessions.filter((s) => s.status === 'failed').length;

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
          All ({sessions.length})
        </button>
        <button
          data-testid="import-history-filter-completed"
          onClick={() => onFilterChange('completed')}
          className={getButtonClass(filter === 'completed')}
        >
          Completed ({completedCount})
        </button>
        <button
          data-testid="import-history-filter-failed"
          onClick={() => onFilterChange('failed')}
          className={getButtonClass(filter === 'failed')}
        >
          Failed ({failedCount})
        </button>
      </div>
    </div>
  );
};
