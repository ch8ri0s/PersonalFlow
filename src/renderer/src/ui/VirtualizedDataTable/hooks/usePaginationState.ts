// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import type { RowData } from '@tanstack/react-table';

import type { DataTableRow } from '../tableFeatures';

interface UsePaginationStateProps<TData extends RowData> {
  rows: DataTableRow<TData>[];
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

export const usePaginationState = <TData extends RowData>({
  rows,
  currentPageSize,
  virtualized,
  pagination,
  serverRowCount,
  serverPagination,
  onServerPaginationChange,
}: UsePaginationStateProps<TData>) => {
  const isServerSide = serverRowCount !== undefined;
  const safePageSize = currentPageSize || 1;

  // Stabilize callback ref to avoid re-triggering effects when parent
  // passes an unstable (inline) function reference
  const serverPaginationChangeRef = useRef(onServerPaginationChange);
  serverPaginationChangeRef.current = onServerPaginationChange;

  const [paginationState, setPaginationState] = useState({
    pageIndex: 0,
    pageSize: currentPageSize,
  });

  useEffect(() => {
    if (isServerSide && serverPaginationChangeRef.current) {
      serverPaginationChangeRef.current({
        pageIndex: 0,
        pageSize: currentPageSize,
      });
    } else {
      setPaginationState((prev) => ({
        ...prev,
        pageSize: currentPageSize,
        pageIndex: 0,
      }));
    }
  }, [currentPageSize, isServerSide]);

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
  const totalPages = Math.ceil(totalRows / safePageSize);

  // Use ref for totalPages so navigation closures always read the latest value
  const totalPagesRef = useRef(totalPages);
  totalPagesRef.current = totalPages;

  const setPage = useCallback(
    (
      updater: (prev: { pageIndex: number; pageSize: number }) => {
        pageIndex: number;
        pageSize: number;
      }
    ) => {
      if (isServerSide && serverPaginationChangeRef.current) {
        serverPaginationChangeRef.current(updater(activePagination));
      } else {
        setPaginationState(updater);
      }
    },
    [isServerSide, activePagination]
  );

  const goToFirstPage = useCallback(
    () => setPage((prev) => ({ ...prev, pageIndex: 0 })),
    [setPage]
  );

  const goToPreviousPage = useCallback(
    () =>
      setPage((prev) => ({
        ...prev,
        pageIndex: Math.max(0, prev.pageIndex - 1),
      })),
    [setPage]
  );

  const goToNextPage = useCallback(
    () =>
      setPage((prev) => ({
        ...prev,
        pageIndex: Math.min(totalPagesRef.current - 1, prev.pageIndex + 1),
      })),
    [setPage]
  );

  const goToLastPage = useCallback(
    () =>
      setPage((prev) => ({
        ...prev,
        pageIndex: totalPagesRef.current - 1,
      })),
    [setPage]
  );

  const goToPage = useCallback(
    (targetPage: number) => {
      const clampedPage = Math.max(
        0,
        Math.min(totalPagesRef.current - 1, targetPage)
      );
      setPage((prev) => ({ ...prev, pageIndex: clampedPage }));
    },
    [setPage]
  );

  return {
    paginationState: activePagination,
    currentPageData,
    totalPages,
    totalRows,
    goToFirstPage,
    goToPreviousPage,
    goToNextPage,
    goToLastPage,
    goToPage,
  };
};
