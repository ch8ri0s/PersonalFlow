// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { RowData } from '@tanstack/react-table';
import { useTranslation } from 'react-i18next';

import { DataTableToolbar } from '../../DataTableToolbar';
import { PageSizeSelector } from './PageSizeSelector';
import { TopPaginationBar } from './TopPaginationBar';
import { VirtualizedTable } from '../VirtualizedTable';
import type { DataTableInstance, DataTableRow } from '../tableFeatures';

interface TableLayoutProps<TData extends RowData> {
  table: DataTableInstance<TData>;
  rows: DataTableRow<TData>[];
  searchColumn?: string;
  /** Defaults to the translated `dataTable.searchPlaceholder` (Story 90.8). */
  searchPlaceholder?: string;
  currentPageSize: number;
  onPageSizeChange: (size: number) => void;
  columnsLength: number;
  hasSearchFilter: boolean;
  /** Defaults to the translated `dataTable.noResults` (Story 90.8). */
  emptyMessage?: string;
  onClearSearch: () => void;
  virtualized: boolean;
  estimatedRowHeight: number;
  overscan: number;
  currentPageData: DataTableRow<TData>[];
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

export const TableLayout = <TData extends RowData>({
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
  const { t } = useTranslation();
  const effectiveTotalRows = totalRowsProp ?? rows.length;
  const isServerSide = totalRowsProp !== undefined;
  const showPagination =
    pagination &&
    (isServerSide || !virtualized || rows.length <= 50) &&
    (isServerSide ? totalPages > 0 : totalPages > 1);
  const showVirtualizedInfo = !isServerSide && virtualized && rows.length > 50;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <DataTableToolbar
          table={table}
          searchColumn={searchColumn}
          searchPlaceholder={
            searchPlaceholder ?? t('dataTable.searchPlaceholder')
          }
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
        emptyMessage={emptyMessage ?? t('dataTable.noResults')}
        onClearSearch={onClearSearch}
        searchTerm={searchTerm}
        onCreateFromSearch={onCreateFromSearch}
        createFromSearchLabel={createFromSearchLabel}
        noResultsMessage={noResultsMessage}
        clearSearchLabel={clearSearchLabel}
      />

      {showVirtualizedInfo && (
        <div className="flex items-center justify-between px-4 py-3 text-sm text-[var(--color-gray-700)] bg-[var(--surface-default)] border-t border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)]">
          <span>
            {table.getFilteredSelectedRowModel().rows.length > 0
              ? t('table.selectedOfTotal', {
                  selected: table.getFilteredSelectedRowModel().rows.length,
                  total: table.getFilteredRowModel().rows.length,
                })
              : t('table.showingVirtualized', { count: rows.length })}
          </span>
          <span className="text-xs text-[var(--color-gray-500)]">
            {t('table.scrollToSeeMore')}
          </span>
        </div>
      )}
    </div>
  );
};
