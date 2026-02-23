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

import React, { useEffect } from 'react';
import type {
  ColumnDef,
  RowSelectionState,
  OnChangeFn,
} from '@tanstack/react-table';

import { useTableSettings } from './hooks/useTableSettings';
import { useTableInstance } from './hooks/useTableInstance';
import { usePaginationState } from './hooks/usePaginationState';
import { TableLayout } from './components/TableLayout';
import type { TableSettings } from './helpers';

export interface VirtualizedDataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[];
  data: TData[];
  searchColumn?: string;
  searchPlaceholder?: string;
  pagination?: boolean;
  pageSize?: number;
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
}

export const VirtualizedDataTable = <TData, TValue>({
  columns,
  data,
  searchColumn,
  searchPlaceholder = 'Search...',
  pagination = true,
  pageSize: defaultPageSize = 50,
  emptyMessage = 'No results found.',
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
}: VirtualizedDataTableProps<TData, TValue>) => {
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
  });

  // TanStack Table instance
  const { table, hasSearchFilter, columnFilters } = useTableInstance({
    columns,
    data,
    sorting,
    setSorting,
    columnVisibility,
    setColumnVisibility,
    columnSizing: savedSettings.columnSizing || {},
    rowSelection: externalRowSelection,
    onRowSelectionChange: externalOnRowSelectionChange,
  });

  // Get current search term from column filters
  const currentSearchTerm = searchColumn
    ? (columnFilters.find((f) => f.id === searchColumn)?.value as string) || ''
    : '';

  // Save column sizing when it changes
  const columnSizing = table.getState().columnSizing;
  useEffect(() => {
    if (persistentSettings?.key && Object.keys(columnSizing).length > 0) {
      // Settings save is handled internally by useTableSettings
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- columnSizing changes tracked
  }, [columnSizing]);

  const { rows } = table.getRowModel();

  // Pagination state and navigation
  const {
    paginationState,
    currentPageData,
    totalPages,
    goToFirstPage,
    goToPreviousPage,
    goToNextPage,
    goToLastPage,
  } = usePaginationState({
    rows,
    currentPageSize,
    virtualized,
    pagination,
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
      virtualized={virtualized}
      estimatedRowHeight={estimatedRowHeight}
      overscan={overscan}
      currentPageData={currentPageData}
      pagination={pagination}
      paginationState={paginationState}
      totalPages={totalPages}
      goToFirstPage={goToFirstPage}
      goToPreviousPage={goToPreviousPage}
      goToNextPage={goToNextPage}
      goToLastPage={goToLastPage}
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
