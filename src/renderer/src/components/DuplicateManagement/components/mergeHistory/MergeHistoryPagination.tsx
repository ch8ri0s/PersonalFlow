// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';

interface MergeHistoryPaginationProps {
  currentPage: number;
  pageSize: number;
  totalCount: number;
  hasMore: boolean;
  isLoading: boolean;
  onPreviousPage: () => void;
  onNextPage: () => void;
}

export const MergeHistoryPagination: React.FC<MergeHistoryPaginationProps> = ({
  currentPage,
  pageSize,
  totalCount,
  hasMore,
  isLoading,
  onPreviousPage,
  onNextPage,
}) => {
  const { t } = useTranslation();
  const startItem = currentPage * pageSize + 1;
  const endItem = Math.min((currentPage + 1) * pageSize, totalCount);

  return (
    <div
      className="flex items-center justify-between border-t pt-4"
      data-testid="merge-history-pagination"
    >
      <div className="text-sm text-muted-foreground">
        {t('pagination.showingRange', {
          start: startItem,
          end: endItem,
          total: totalCount,
        })}
      </div>
      <div className="flex gap-2">
        <button
          onClick={onPreviousPage}
          disabled={currentPage === 0 || isLoading}
          className="rounded-md border bg-background px-4 py-2 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted"
          data-testid="merge-history-pagination-prev"
        >
          {t('common.previous')}
        </button>
        <button
          onClick={onNextPage}
          disabled={!hasMore || isLoading}
          className="rounded-md border bg-background px-4 py-2 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted"
          data-testid="merge-history-pagination-next"
        >
          {t('common.next')}
        </button>
      </div>
    </div>
  );
};
