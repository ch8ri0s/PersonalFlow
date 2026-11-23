// SPDX-License-Identifier: EUPL-1.2
import React, { useState } from 'react';
import { useMergeOperations } from '../../hooks';
import type { MergeHistory } from '../../../../contracts/dedup/merge-operations.contract';
import { ErrorState } from './components/mergeHistory/ErrorState';
import { MergeHistoryHeader } from './components/mergeHistory/MergeHistoryHeader';
import { MergeHistoryFilters } from './components/mergeHistory/MergeHistoryFilters';
import { MergeHistoryContent } from './components/mergeHistory/MergeHistoryContent';
import { useMergeHistoryData } from './components/mergeHistory/useMergeHistoryData';

interface MergeHistoryViewProps {
  entityId?: string;
  /** The Undo button of one row: receives that row's merge. */
  onUndoRequest?: (merge: MergeHistory) => void;
  onSelectMerge?: (merge: MergeHistory) => void;
}

const PAGE_SIZE = 20;
const RECENT_MERGES_LIMIT = 50;

export const MergeHistoryView: React.FC<MergeHistoryViewProps> = ({
  entityId,
  onUndoRequest,
  onSelectMerge,
}) => {
  const {
    mergeHistory,
    recentMerges,
    isLoading,
    error,
    totalCount,
    hasMore,
    getMergeHistory,
    getRecentMerges,
    canUndoMerge,
    clearError,
  } = useMergeOperations();

  const [includeUndone, setIncludeUndone] = useState(false);
  const [currentPage, setCurrentPage] = useState(0);

  const displayData = entityId ? mergeHistory : recentMerges;

  const { undoChecks, loadHistory } = useMergeHistoryData({
    entityId,
    currentPage,
    pageSize: PAGE_SIZE,
    recentMergesLimit: RECENT_MERGES_LIMIT,
    getMergeHistory,
    getRecentMerges,
    canUndoMerge,
    displayData,
  });

  const handleUndoClick = (mergeId: string) => {
    const merge = displayData.find((item) => item.id === mergeId);
    if (merge) onUndoRequest?.(merge);
  };

  const handleSelectMerge = (merge: MergeHistory) => {
    onSelectMerge?.(merge);
  };

  const handleIncludeUndoneChange = (value: boolean) => {
    setIncludeUndone(value);
    setCurrentPage(0);
  };

  if (error) {
    return <ErrorState error={error} onDismiss={clearError} />;
  }

  return (
    <div className="space-y-6" data-testid="merge-history-container">
      <MergeHistoryHeader entityId={entityId} />

      <MergeHistoryFilters
        includeUndone={includeUndone}
        onIncludeUndoneChange={handleIncludeUndoneChange}
        onRefresh={loadHistory}
        isLoading={isLoading}
        totalCount={totalCount}
      />

      <MergeHistoryContent
        entityId={entityId}
        displayData={displayData}
        isLoading={isLoading}
        includeUndone={includeUndone}
        undoChecks={undoChecks}
        currentPage={currentPage}
        pageSize={PAGE_SIZE}
        totalCount={totalCount}
        hasMore={hasMore}
        onUndoClick={handleUndoClick}
        onSelectMerge={handleSelectMerge}
        onPreviousPage={() => setCurrentPage((p) => Math.max(0, p - 1))}
        onNextPage={() => setCurrentPage((p) => p + 1)}
      />
    </div>
  );
};
