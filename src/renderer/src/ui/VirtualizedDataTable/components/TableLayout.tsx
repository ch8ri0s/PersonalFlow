// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Row, Table as ReactTable } from '@tanstack/react-table';

import { DataTableToolbar } from '../../DataTableToolbar';
import { PageSizeSelector } from './PageSizeSelector';
import { TopPaginationBar } from './TopPaginationBar';
import { VirtualizedTable } from '../VirtualizedTable';

interface TableLayoutProps<TData> {
  table: ReactTable<TData>;
  rows: Row<TData>[];
  searchColumn?: string;
  searchPlaceholder: string;
  currentPageSize: number;
  onPageSizeChange: (size: number) => void;
  columnsLength: number;
  hasSearchFilter: boolean;
  emptyMessage: string;
  onClearSearch: () => void;
  virtualized: boolean;
  estimatedRowHeight: number;
  overscan: number;
  currentPageData: Row<TData>[];
  pagination: boolean;
  paginationState: { pageIndex: number; pageSize: number };
  totalPages: number;
  /** Total row count (may differ from rows.length in server-side pagination) */
  totalRows?: number;
  goToFirstPage: () => void;
  goToPreviousPage: () => void;
  goToNextPage: () => void;
  goToLastPage: () => void;
  goToPage: (pageIndex: number) => void;
  /** Current search term for create-from-search feature */
  searchTerm?: string;
  /** Callback when user wants to create entity from search term */
  onCreateFromSearch?: (searchTerm: string) => void;
  /** Label for the create-from-search button */
  createFromSearchLabel?: string;
  /** Translated "No results match your search" message */
  noResultsMessage?: string;
  /** Translated "Clear search" button label */
  clearSearchLabel?: string;
}

export const TableLayout = <TData,>({
  table,
  rows,
  searchColumn,
  searchPlaceholder,
  currentPageSize,
  onPageSizeChange,
  columnsLength,
  hasSearchFilter,
  emptyMessage,
  onClearSearch,
  virtualized,
  estimatedRowHeight,
  overscan,
  currentPageData,
  pagination,
  paginationState,
  totalPages,
  totalRows: totalRowsProp,
  goToFirstPage,
  goToPreviousPage,
  goToNextPage,
  goToLastPage,
  goToPage,
  searchTerm,
  onCreateFromSearch,
  createFromSearchLabel,
  noResultsMessage,
  clearSearchLabel,
}: TableLayoutProps<TData>) => {
  const effectiveTotalRows = totalRowsProp ?? rows.length;
  const isServerSide = totalRowsProp !== undefined;
  const showPagination =
    pagination &&
    (isServerSide || !virtualized || rows.length <= 50) &&
    totalPages > 1;
  const showVirtualizedInfo = !isServerSide && virtualized && rows.length > 50;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <DataTableToolbar
          table={table}
          searchColumn={searchColumn}
          searchPlaceholder={searchPlaceholder}
        />
        {showPagination ? (
          <TopPaginationBar
            pageIndex={paginationState.pageIndex}
            totalPages={totalPages}
            pageSize={currentPageSize}
            totalRows={effectiveTotalRows}
            onFirstPage={goToFirstPage}
            onPreviousPage={goToPreviousPage}
            onNextPage={goToNextPage}
            onLastPage={goToLastPage}
            onGoToPage={goToPage}
            onPageSizeChange={onPageSizeChange}
          />
        ) : (
          <PageSizeSelector
            currentPageSize={currentPageSize}
            onPageSizeChange={onPageSizeChange}
          />
        )}
      </div>

      <VirtualizedTable
        headerGroups={table.getHeaderGroups()}
        rows={rows}
        currentPageData={currentPageData}
        virtualized={virtualized}
        estimatedRowHeight={estimatedRowHeight}
        overscan={overscan}
        columnsLength={columnsLength}
        hasSearchFilter={hasSearchFilter}
        emptyMessage={emptyMessage}
        onClearSearch={onClearSearch}
        searchTerm={searchTerm}
        onCreateFromSearch={onCreateFromSearch}
        createFromSearchLabel={createFromSearchLabel}
        noResultsMessage={noResultsMessage}
        clearSearchLabel={clearSearchLabel}
      />

      {showVirtualizedInfo && (
        <div className="flex items-center justify-between px-4 py-3 text-sm text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)] bg-[var(--surface-default)] border-t border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)]">
          <span>
            {table.getFilteredSelectedRowModel().rows.length > 0 ? (
              <>
                <span className="font-medium">
                  {table.getFilteredSelectedRowModel().rows.length}
                </span>{' '}
                of{' '}
                <span className="font-medium">
                  {table.getFilteredRowModel().rows.length}
                </span>{' '}
                row(s) selected
              </>
            ) : (
              <>
                Showing <span className="font-medium">{rows.length}</span> rows
                (virtualized)
              </>
            )}
          </span>
          <span className="text-xs text-[var(--color-gray-500)]">
            Scroll to see more
          </span>
        </div>
      )}
    </div>
  );
};
