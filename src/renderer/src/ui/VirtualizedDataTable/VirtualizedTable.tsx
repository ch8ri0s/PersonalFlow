// SPDX-License-Identifier: EUPL-1.2
import React, { useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { RowData } from '@tanstack/react-table';

import { Table, TableBody, TableHeader, TableRow } from '../Table';
import { TableHeaderCell } from './components/TableHeaderCell';
import { TableBodyContent } from './components/TableBodyContent';
import { EmptyState } from './components/EmptyState';
import type { DataTableHeaderGroup, DataTableRow } from './tableFeatures';

interface VirtualizedTableProps<TData extends RowData> {
  headerGroups: DataTableHeaderGroup<TData>[];
  rows: DataTableRow<TData>[];
  currentPageData: DataTableRow<TData>[];
  virtualized: boolean;
  estimatedRowHeight: number;
  overscan: number;
  columnsLength: number;
  hasSearchFilter: boolean;
  emptyMessage: string;
  onClearSearch: () => void;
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

export const VirtualizedTable = <TData extends RowData>({
  headerGroups,
  rows,
  currentPageData,
  virtualized,
  estimatedRowHeight,
  overscan,
  columnsLength,
  hasSearchFilter,
  emptyMessage,
  onClearSearch,
  searchTerm,
  onCreateFromSearch,
  createFromSearchLabel,
  noResultsMessage,
  clearSearchLabel,
}: VirtualizedTableProps<TData>) => {
  const tableContainerRef = useRef<HTMLDivElement>(null);

  const virtualizer = useVirtualizer({
    count: virtualized ? rows.length : 0,
    getScrollElement: () => tableContainerRef.current,
    estimateSize: () => estimatedRowHeight,
    overscan,
    enabled: virtualized && rows.length > 50,
  });

  const virtualRows = virtualizer.getVirtualItems();
  const totalSize = virtualizer.getTotalSize();
  const paddingTop = virtualRows.length > 0 ? virtualRows[0]?.start || 0 : 0;
  const paddingBottom =
    virtualRows.length > 0
      ? totalSize - (virtualRows[virtualRows.length - 1]?.end || 0)
      : 0;

  const hasData =
    currentPageData.length > 0 || (virtualized && rows.length > 50);

  return (
    <div className="rounded-lg border border-border/60 bg-card shadow-sm">
      <div
        ref={tableContainerRef}
        className="overflow-auto max-h-[600px]"
        style={{ height: '600px' }}
      >
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-[var(--action-accent)] dark:bg-[color-mix(in_oklab,var(--card)_80%,var(--primary))]">
            {headerGroups.map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHeaderCell key={header.id} header={header} />
                ))}
              </TableRow>
            ))}
          </TableHeader>

          <TableBody>
            {hasData ? (
              <TableBodyContent
                virtualized={virtualized}
                rowsLength={rows.length}
                virtualRows={virtualRows}
                rows={rows}
                virtualizer={virtualizer}
                paddingTop={paddingTop}
                paddingBottom={paddingBottom}
                currentPageData={currentPageData}
              />
            ) : (
              <EmptyState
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
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};
