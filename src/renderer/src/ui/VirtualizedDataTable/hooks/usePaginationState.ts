// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useMemo } from 'react';
import { Row } from '@tanstack/react-table';

interface UsePaginationStateProps<TData> {
  rows: Row<TData>[];
  currentPageSize: number;
  virtualized: boolean;
  pagination: boolean;
}

export const usePaginationState = <TData>({
  rows,
  currentPageSize,
  virtualized,
  pagination,
}: UsePaginationStateProps<TData>) => {
  const [paginationState, setPaginationState] = useState({
    pageIndex: 0,
    pageSize: currentPageSize,
  });

  useEffect(() => {
    setPaginationState((prev) => ({
      ...prev,
      pageSize: currentPageSize,
      pageIndex: 0,
    }));
  }, [currentPageSize]);

  const currentPageData = useMemo(() => {
    if (virtualized || !pagination) return rows;
    const start = paginationState.pageIndex * paginationState.pageSize;
    const end = start + paginationState.pageSize;
    return rows.slice(start, end);
  }, [rows, paginationState, virtualized, pagination]);

  const totalPages = Math.ceil(rows.length / currentPageSize);

  const goToFirstPage = () =>
    setPaginationState((prev) => ({ ...prev, pageIndex: 0 }));

  const goToPreviousPage = () =>
    setPaginationState((prev) => ({
      ...prev,
      pageIndex: Math.max(0, prev.pageIndex - 1),
    }));

  const goToNextPage = () =>
    setPaginationState((prev) => ({
      ...prev,
      pageIndex: Math.min(totalPages - 1, prev.pageIndex + 1),
    }));

  const goToLastPage = () =>
    setPaginationState((prev) => ({ ...prev, pageIndex: totalPages - 1 }));

  return {
    paginationState,
    currentPageData,
    totalPages,
    goToFirstPage,
    goToPreviousPage,
    goToNextPage,
    goToLastPage,
  };
};
