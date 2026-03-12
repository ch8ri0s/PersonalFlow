// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useMemo } from 'react';
import { Row } from '@tanstack/react-table';

interface UsePaginationStateProps<TData> {
  rows: Row<TData>[];
  currentPageSize: number;
  virtualized: boolean;
  pagination: boolean;
  /** When provided, enables server-side pagination (data is already the current page) */
  serverRowCount?: number;
  /** External pagination state for server-side mode */
  serverPagination?: { pageIndex: number; pageSize: number };
  /** Callback for server-side pagination changes */
  onServerPaginationChange?: (pagination: {
    pageIndex: number;
    pageSize: number;
  }) => void;
}

export const usePaginationState = <TData>({
  rows,
  currentPageSize,
  virtualized,
  pagination,
  serverRowCount,
  serverPagination,
  onServerPaginationChange,
}: UsePaginationStateProps<TData>) => {
  const isServerSide = serverRowCount !== undefined;

  const [paginationState, setPaginationState] = useState({
    pageIndex: 0,
    pageSize: currentPageSize,
  });

  useEffect(() => {
    if (isServerSide && onServerPaginationChange) {
      onServerPaginationChange({ pageIndex: 0, pageSize: currentPageSize });
    } else {
      setPaginationState((prev) => ({
        ...prev,
        pageSize: currentPageSize,
        pageIndex: 0,
      }));
    }
  }, [currentPageSize, isServerSide, onServerPaginationChange]);

  // In server-side mode, data IS the current page — no slicing needed
  const currentPageData = useMemo(() => {
    if (isServerSide || virtualized || !pagination) return rows;
    const start = paginationState.pageIndex * paginationState.pageSize;
    const end = start + paginationState.pageSize;
    return rows.slice(start, end);
  }, [rows, paginationState, virtualized, pagination, isServerSide]);

  const activePagination =
    isServerSide && serverPagination ? serverPagination : paginationState;
  const totalRows = isServerSide ? serverRowCount : rows.length;
  const totalPages = Math.ceil(totalRows / currentPageSize);

  const setPage = (
    updater: (prev: { pageIndex: number; pageSize: number }) => {
      pageIndex: number;
      pageSize: number;
    }
  ) => {
    if (isServerSide && onServerPaginationChange) {
      onServerPaginationChange(updater(activePagination));
    } else {
      setPaginationState(updater);
    }
  };

  const goToFirstPage = () => setPage((prev) => ({ ...prev, pageIndex: 0 }));

  const goToPreviousPage = () =>
    setPage((prev) => ({
      ...prev,
      pageIndex: Math.max(0, prev.pageIndex - 1),
    }));

  const goToNextPage = () =>
    setPage((prev) => ({
      ...prev,
      pageIndex: Math.min(totalPages - 1, prev.pageIndex + 1),
    }));

  const goToLastPage = () =>
    setPage((prev) => ({ ...prev, pageIndex: totalPages - 1 }));

  return {
    paginationState: activePagination,
    currentPageData,
    totalPages,
    totalRows,
    goToFirstPage,
    goToPreviousPage,
    goToNextPage,
    goToLastPage,
  };
};
