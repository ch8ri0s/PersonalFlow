// SPDX-License-Identifier: EUPL-1.2
/**
 * Import History Component
 *
 * Displays past CSV import sessions with details and statistics
 * Allows viewing session details and re-downloading error reports
 *
 * Feature: 001-csv-bulk-import (T141-T145)
 */

import React from 'react';
import { useImportHistory } from './hooks/useImportHistory';
import { HistoryHeader } from './components/HistoryHeader';
import { HistoryFilters } from './components/HistoryFilters';
import { HistorySessionsList } from './components/HistorySessionsList';

interface ImportHistoryProps {
  onClose: () => void;
  'data-testid'?: string;
}

const LoadingState: React.FC<{ dataTestId?: string }> = ({ dataTestId }) => (
  <div
    data-testid={
      dataTestId ? `${dataTestId}-loading` : 'import-history-loading'
    }
    className="min-h-screen bg-gray-50 dark:bg-gray-900 p-6"
  >
    <div className="max-w-7xl mx-auto">
      <div className="text-center py-12">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto" />
        <p className="text-sm text-muted-foreground mt-4">
          Loading import history...
        </p>
      </div>
    </div>
  </div>
);

export const ImportHistory: React.FC<ImportHistoryProps> = ({
  onClose,
  'data-testid': dataTestId,
}) => {
  const { sessions, filteredSessions, isLoading, filter, setFilter } =
    useImportHistory();

  if (isLoading) {
    return <LoadingState dataTestId={dataTestId} />;
  }

  return (
    <div
      data-testid={dataTestId || 'import-history'}
      className="min-h-screen bg-gray-50 dark:bg-gray-900"
    >
      <HistoryHeader onClose={onClose} />

      <HistoryFilters
        filter={filter}
        sessions={sessions}
        onFilterChange={setFilter}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-8">
        <HistorySessionsList sessions={filteredSessions} filter={filter} />
      </div>
    </div>
  );
};
