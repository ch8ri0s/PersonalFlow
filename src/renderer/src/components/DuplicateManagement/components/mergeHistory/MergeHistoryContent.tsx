// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { MergeHistory } from '../../../../../../contracts/dedup/merge-operations.contract';
import { LoadingState } from './LoadingState';
import { EmptyState } from './EmptyState';
import { MergeHistoryList } from './MergeHistoryList';
import { MergeHistoryPagination } from './MergeHistoryPagination';

interface MergeHistoryContentProps {
  entityId?: string;
  displayData: MergeHistory[];
  isLoading: boolean;
  includeUndone: boolean;
  undoChecks: Record<string, boolean>;
  currentPage: number;
  pageSize: number;
  totalCount: number;
  hasMore: boolean;
  onUndoClick: (mergeId: string) => void;
  onSelectMerge: (merge: MergeHistory) => void;
  onPreviousPage: () => void;
  onNextPage: () => void;
}

export const MergeHistoryContent: React.FC<MergeHistoryContentProps> = ({
  entityId,
  displayData,
  isLoading,
  includeUndone,
  undoChecks,
  currentPage,
  pageSize,
  totalCount,
  hasMore,
  onUndoClick,
  onSelectMerge,
  onPreviousPage,
  onNextPage,
}) => {
  const showLoading = isLoading && displayData.length === 0;
  const showEmpty = !isLoading && displayData.length === 0;
  const showList = displayData.length > 0;
  const showPagination = entityId && displayData.length > 0;

  if (showLoading) {
    return <LoadingState />;
  }

  if (showEmpty) {
    return <EmptyState entityId={entityId} />;
  }

  return (
    <>
      {showList && (
        <MergeHistoryList
          merges={displayData}
          includeUndone={includeUndone}
          undoChecks={undoChecks}
          onUndoClick={onUndoClick}
          onSelectMerge={onSelectMerge}
        />
      )}

      {showPagination && (
        <MergeHistoryPagination
          currentPage={currentPage}
          pageSize={pageSize}
          totalCount={totalCount}
          hasMore={hasMore}
          isLoading={isLoading}
          onPreviousPage={onPreviousPage}
          onNextPage={onNextPage}
        />
      )}
    </>
  );
};
