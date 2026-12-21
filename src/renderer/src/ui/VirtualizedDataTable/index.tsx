// SPDX-License-Identifier: EUPL-1.2
/**
 * VirtualizedDataTable - Main entry point
 *
 * This file composes the decomposed components into the main VirtualizedDataTable export.
 * The component is split into:
 * - hooks/useTableSettings.ts - Table settings persistence
 * - hooks/useTableInstance.ts - TanStack Table instance creation
 * - hooks/usePaginationState.ts - Pagination state management
 * - components/TableLayout.tsx - Main layout composition
 * - components/VirtualizedTable.tsx - Virtualized rendering
 * - calculations.ts - Footer statistics calculations
 * - helpers.ts - Utility functions
 */

import React, { useCallback, useEffect, useRef } from 'react';
import type {
  RowData,
  RowSelectionState,
  SortingState,
  OnChangeFn,
} from '@tanstack/react-table';

import { useTableSettings } from './hooks/useTableSettings';
import { useTableInstance } from './hooks/useTableInstance';
import { usePaginationState } from './hooks/usePaginationState';
import { TableLayout } from './components/TableLayout';
import type { TableSettings } from './helpers';
import type { DataTableColumnDef } from './tableFeatures';

export interface VirtualizedDataTableProps<TData extends RowData> {
  columns: DataTableColumnDef<TData>[];
  data: TData[];
  searchColumn?: string;
  /** Defaults to the translated `dataTable.searchPlaceholder`. */
  searchPlaceholder?: string;
  /**
   * Server-side search: called with the search box's term whenever it
   * changes. When set, the table no longer filters `data` by `searchColumn`
   * itself — the caller supplies the matching rows.
   */
  onSearchTermChange?: (term: string) => void;
  pagination?: boolean;
  pageSize?: number;
  /** Defaults to the translated `dataTable.noResults` (Story 90.8). */
  emptyMessage?: string;
  virtualized?: boolean;
  estimatedRowHeight?: number;
  overscan?: number;
  showColumnStats?: boolean;
  showFooterStats?: boolean;
  columnCalculations?: { [key: string]: string };
  onCalculationChange?: (columnId: string, calculationType: string) => void;
  persistentSettings?: {
    key: string;
    onSettingsChange?: (settings: TableSettings) => void;
  };
  /** Callback when user wants to create entity from search term (empty state) */
  onCreateFromSearch?: (searchTerm: string) => void;
  /** Label for the create-from-search button */
  createFromSearchLabel?: string;
  /** Translated "No results match your search" message */
  noResultsMessage?: string;
  /** Translated "Clear search" button label */
  clearSearchLabel?: string;
  /** External row selection state (for bulk operations) */
  rowSelection?: RowSelectionState;
  /** Callback when row selection changes */
  onRowSelectionChange?: OnChangeFn<RowSelectionState>;
  /**
   * Optional row id resolver, forwarded to TanStack Table's `getRowId`.
   * Without it, row selection keys default to the page-relative row index,
   * which silently points at different rows after a page change. Pass a
   * stable entity id (e.g. `(row) => row.id`) whenever `rowSelection` /
   * `onRowSelectionChange` is wired up so selection survives pagination.
   */
  getRowId?: (row: TData, index: number) => string;
  /** Total row count from server (enables server-side pagination mode) */
  serverRowCount?: number;
  /** Callback when page changes in server-side mode */
  onServerPaginationChange?: (pagination: {
    pageIndex: number;
    pageSize: number;
  }) => void;
  /** External pagination state for server-side mode */
  serverPagination?: { pageIndex: number; pageSize: number };
  /** Callback when sort changes in server-side mode */
  onSortChange?: (
    sort: { field: string; direction: 'asc' | 'desc' } | null
  ) => void;
}

export const VirtualizedDataTable = <TData extends RowData>({
  columns,
  data,
  searchColumn,
  searchPlaceholder,
  onSearchTermChange,
  pagination = true,
  pageSize: defaultPageSize = 50,
  emptyMessage,
  virtualized = true,
  estimatedRowHeight = 52,
  overscan = 10,
  showColumnStats: _showColumnStats = false,
  showFooterStats: _showFooterStats = false,
  columnCalculations: _columnCalculations = {},
  onCalculationChange: _onCalculationChange,
  persistentSettings,
  onCreateFromSearch,
  createFromSearchLabel,
  noResultsMessage,
  clearSearchLabel,
  rowSelection: externalRowSelection,
  onRowSelectionChange: externalOnRowSelectionChange,
  getRowId,
  serverRowCount,
  onServerPaginationChange,
  serverPagination,
  onSortChange,
}: VirtualizedDataTableProps<TData>) => {
  // Server-side mode: sorting is handled by the backend
  const isServerSide = serverRowCount !== undefined;

  // Table settings persistence (localStorage + backend sync)
  const {
    sorting,
    setSorting,
    columnVisibility,
    setColumnVisibility,
    currentPageSize,
    setCurrentPageSize,
    savedSettings,
  } = useTableSettings({
    persistentKey: persistentSettings?.key,
    defaultPageSize,
    onSettingsChange: persistentSettings?.onSettingsChange,
    skipPageSizeSync: isServerSide,
  });

  // Use ref for sorting so handleSortingChange stays stable across renders
  const sortingRef = useRef(sorting);
  sortingRef.current = sorting;

  // Wrap setSorting to propagate sort changes to server-side parent
  const handleSortingChange = useCallback(
    (updaterOrValue: SortingState | ((prev: SortingState) => SortingState)) => {
      setSorting(updaterOrValue);
      if (onSortChange) {
        const newSorting =
          typeof updaterOrValue === 'function'
            ? updaterOrValue(sortingRef.current)
            : updaterOrValue;
        if (newSorting.length > 0) {
          const s = newSorting[0];
          onSortChange({ field: s.id, direction: s.desc ? 'desc' : 'asc' });
        } else {
          onSortChange(null);
        }
      }
    },
    [setSorting, onSortChange]
  );

  // TanStack Table instance
  const { table, hasSearchFilter, columnFilters } = useTableInstance({
    columns,
    data,
    sorting,
    setSorting: handleSortingChange,
    columnVisibility,
    setColumnVisibility,
    columnSizing: savedSettings.columnSizing || {},
    rowSelection: externalRowSelection,
    onRowSelectionChange: externalOnRowSelectionChange,
    manualSorting: isServerSide,
    manualFiltering: onSearchTermChange !== undefined,
    getRowId,
  });

  // Get current search term from column filters
  const currentSearchTerm = searchColumn
    ? (columnFilters.find((f) => f.id === searchColumn)?.value as string) || ''
    : '';

  // Server-side search: hand the term to the caller (see `onSearchTermChange`).
  useEffect(() => {
    onSearchTermChange?.(currentSearchTerm);
  }, [currentSearchTerm, onSearchTermChange]);

  // Save column sizing when it changes
  const columnSizing = table.state.columnSizing;
  useEffect(() => {
    if (persistentSettings?.key && Object.keys(columnSizing).length > 0) {
      // Settings save is handled internally by useTableSettings
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- columnSizing changes tracked
  }, [columnSizing]);

  const { rows } = table.getRowModel();

  // In server-side mode, disable virtualization (small page sizes don't need it)
  const effectiveVirtualized =
    serverRowCount !== undefined ? false : virtualized;

  // Pagination state and navigation
  const {
    paginationState,
    currentPageData,
    totalPages,
    totalRows,
    goToFirstPage,
    goToPreviousPage,
    goToNextPage,
    goToLastPage,
    goToPage,
  } = usePaginationState({
    rows,
    currentPageSize,
    virtualized: effectiveVirtualized,
    pagination,
    serverRowCount,
    serverPagination,
    onServerPaginationChange,
  });

  // Clear search handler
  const handleClearSearch = () => {
    if (searchColumn) {
      table.getColumn(searchColumn)?.setFilterValue('');
    }
  };

  return (
    <TableLayout
      table={table}
      rows={rows}
      searchColumn={searchColumn}
      searchPlaceholder={searchPlaceholder}
      currentPageSize={currentPageSize}
      onPageSizeChange={setCurrentPageSize}
      columnsLength={columns.length}
      hasSearchFilter={hasSearchFilter(searchColumn)}
      emptyMessage={emptyMessage}
      onClearSearch={handleClearSearch}
      virtualized={effectiveVirtualized}
      estimatedRowHeight={estimatedRowHeight}
      overscan={overscan}
      currentPageData={currentPageData}
      pagination={pagination}
      paginationState={paginationState}
      totalPages={totalPages}
      totalRows={totalRows}
      goToFirstPage={goToFirstPage}
      goToPreviousPage={goToPreviousPage}
      goToNextPage={goToNextPage}
      goToLastPage={goToLastPage}
      goToPage={goToPage}
      searchTerm={currentSearchTerm}
      onCreateFromSearch={onCreateFromSearch}
      createFromSearchLabel={createFromSearchLabel}
      noResultsMessage={noResultsMessage}
      clearSearchLabel={clearSearchLabel}
    />
  );
};

// Re-export types
export type { TableSettings } from './helpers';
export type {
  DataTableColumnDef,
  DataTableFeatures,
  DataTableInstance,
  DataTableRow,
} from './tableFeatures';
