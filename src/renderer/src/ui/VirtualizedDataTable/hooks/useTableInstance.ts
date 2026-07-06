// SPDX-License-Identifier: EUPL-1.2
import { useState } from 'react';
import {
  ColumnDef,
  ColumnFiltersState,
  VisibilityState,
  SortingState,
  RowSelectionState,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  OnChangeFn,
} from '@tanstack/react-table';

interface UseTableInstanceProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[];
  data: TData[];
  sorting: SortingState;
  setSorting: (
    sorting: SortingState | ((prev: SortingState) => SortingState)
  ) => void;
  columnVisibility: VisibilityState;
  setColumnVisibility: (
    visibility: VisibilityState | ((prev: VisibilityState) => VisibilityState)
  ) => void;
  columnSizing: Record<string, number>;
  /** Optional external row selection state */
  rowSelection?: RowSelectionState;
  /** Optional external row selection change handler */
  onRowSelectionChange?: OnChangeFn<RowSelectionState>;
  /** When true, disables client-side sorting (for server-side sorting) */
  manualSorting?: boolean;
  /**
   * Optional row id resolver. Without this, TanStack Table defaults row ids
   * to the page-relative row index, which breaks row selection semantics
   * across server-side page changes (selection keys stop referring to the
   * rows the user actually selected). Pass a stable entity id (e.g. `row.id`)
   * whenever row selection needs to survive pagination or re-sorting.
   */
  getRowId?: (row: TData, index: number) => string;
}

export const useTableInstance = <TData, TValue>({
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
  getRowId,
}: UseTableInstanceProps<TData, TValue>) => {
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [internalRowSelection, setInternalRowSelection] =
    useState<RowSelectionState>({});

  // Use external state if provided, otherwise use internal state
  const rowSelection = externalRowSelection ?? internalRowSelection;
  const setRowSelection =
    externalOnRowSelectionChange ?? setInternalRowSelection;

  const table = useReactTable({
    data,
    columns,
    enableColumnResizing: true,
    columnResizeMode: 'onChange',
    getCoreRowModel: getCoreRowModel(),
    onSortingChange: setSorting,
    manualSorting: manualSorting ?? false,
    // Disable auto-reset of page index when data changes — we manage pagination
    // externally (server-side via Zustand, client-side via usePaginationState).
    // Without this, TanStack Table calls resetPageIndex on every render when data
    // is an empty array (new reference), causing an infinite setState loop.
    autoResetPageIndex: false,
    // Only include client-side sorting model when NOT using manual/server-side sorting
    ...(manualSorting ? {} : { getSortedRowModel: getSortedRowModel() }),
    onColumnFiltersChange: setColumnFilters,
    getFilteredRowModel: getFilteredRowModel(),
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
