// SPDX-License-Identifier: EUPL-1.2
import { useState } from 'react';
import { useTable } from '@tanstack/react-table';
import type {
  ColumnFiltersState,
  ColumnVisibilityState,
  SortingState,
  RowData,
  RowSelectionState,
  OnChangeFn,
} from '@tanstack/react-table';

import { dataTableFeatures } from '../tableFeatures';
import type { DataTableColumnDef } from '../tableFeatures';

interface UseTableInstanceProps<TData extends RowData> {
  columns: DataTableColumnDef<TData>[];
  data: TData[];
  sorting: SortingState;
  setSorting: (
    sorting: SortingState | ((prev: SortingState) => SortingState)
  ) => void;
  columnVisibility: ColumnVisibilityState;
  setColumnVisibility: (
    visibility:
      | ColumnVisibilityState
      | ((prev: ColumnVisibilityState) => ColumnVisibilityState)
  ) => void;
  columnSizing: Record<string, number>;
  /** Optional external row selection state */
  rowSelection?: RowSelectionState;
  /** Optional external row selection change handler */
  onRowSelectionChange?: OnChangeFn<RowSelectionState>;
  /** When true, disables client-side sorting (for server-side sorting) */
  manualSorting?: boolean;
  /**
   * When true, column filters do not filter `data`: the search term is
   * applied by whoever supplies `data` (server-side search).
   */
  manualFiltering?: boolean;
  /**
   * Optional row id resolver. Without this, TanStack Table defaults row ids
   * to the page-relative row index, which breaks row selection semantics
   * across server-side page changes (selection keys stop referring to the
   * rows the user actually selected). Pass a stable entity id (e.g. `row.id`)
   * whenever row selection needs to survive pagination or re-sorting.
   */
  getRowId?: (row: TData, index: number) => string;
}

export const useTableInstance = <TData extends RowData>({
  columns,
  data,
  sorting,
  setSorting,
  columnVisibility,
  setColumnVisibility,
  columnSizing,
  rowSelection: externalRowSelection,
  onRowSelectionChange: externalOnRowSelectionChange,
  manualSorting,
  manualFiltering,
  getRowId,
}: UseTableInstanceProps<TData>) => {
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [internalRowSelection, setInternalRowSelection] =
    useState<RowSelectionState>({});

  // Use external state if provided, otherwise use internal state
  const rowSelection = externalRowSelection ?? internalRowSelection;
  const setRowSelection =
    externalOnRowSelectionChange ?? setInternalRowSelection;

  const table = useTable({
    features: dataTableFeatures,
    data,
    columns,
    enableColumnResizing: true,
    columnResizeMode: 'onChange',
    onSortingChange: setSorting,
    // The sorted row model is always registered (v9 features must be stable);
    // `manualSorting` makes it pass server-sorted rows through untouched.
    manualSorting: manualSorting ?? false,
    manualFiltering: manualFiltering ?? false,
    // No `autoResetPageIndex: false` needed: pagination is managed externally
    // (server-side via Zustand, client-side via usePaginationState), so
    // `rowPaginationFeature` is not registered and TanStack never resets a
    // page index. (v8 bundled pagination and reset it on every new `data`
    // reference, which looped when data was an empty array.)
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    onRowSelectionChange: setRowSelection,
    ...(getRowId ? { getRowId } : {}),
    state: {
      sorting,
      columnFilters,
      columnVisibility,
      rowSelection,
    },
    initialState: { columnSizing },
  });

  const hasSearchFilter = (searchColumn: string | undefined): boolean =>
    Boolean(
      searchColumn &&
      columnFilters.some((filter) => filter.id === searchColumn && filter.value)
    );

  return {
    table,
    hasSearchFilter,
    columnFilters,
    rowSelection,
    setRowSelection,
  };
};
