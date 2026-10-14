// SPDX-License-Identifier: EUPL-1.2
/**
 * TanStack Table v9 feature set shared by every VirtualizedDataTable.
 *
 * v9 only exposes an API when its feature is registered, so this lists every
 * feature the table layer and its column definitions use: sorting (header
 * click), column filtering (search box), visibility (column toggles), row
 * selection (bulk actions), and sizing + resizing (drag handles).
 *
 * The full `filterFns` / `sortFns` registries are registered so the `'auto'`
 * filter/sort resolution keeps v8 behaviour for every column type.
 *
 * Defined once at module scope: v9 requires a stable `features` object.
 * `sortedRowModel` stays registered always; `manualSorting: true` on the
 * instance makes `getSortedRowModel()` return the pre-sorted model so
 * server-ordered pages are not reordered client-side.
 */
import {
  columnFilteringFeature,
  columnResizingFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  createFilteredRowModel,
  createSortedRowModel,
  filterFns,
  rowSelectionFeature,
  rowSortingFeature,
  sortFns,
  tableFeatures,
} from '@tanstack/react-table';
import type {
  ColumnDef,
  Header,
  HeaderGroup,
  ReactTable,
  Row,
  RowData,
  Table,
} from '@tanstack/react-table';

export const dataTableFeatures = tableFeatures({
  columnFilteringFeature,
  columnSizingFeature,
  columnResizingFeature,
  columnVisibilityFeature,
  rowSelectionFeature,
  rowSortingFeature,
  filteredRowModel: createFilteredRowModel(),
  sortedRowModel: createSortedRowModel(),
  filterFns,
  sortFns,
});

export type DataTableFeatures = typeof dataTableFeatures;

export type DataTableColumnDef<
  TData extends RowData,
  TValue = unknown,
> = ColumnDef<DataTableFeatures, TData, TValue>;

export type DataTableInstance<TData extends RowData> =
  | Table<DataTableFeatures, TData>
  | ReactTable<DataTableFeatures, TData>;

export type DataTableRow<TData extends RowData> = Row<DataTableFeatures, TData>;

export type DataTableHeader<TData extends RowData, TValue = unknown> = Header<
  DataTableFeatures,
  TData,
  TValue
>;

export type DataTableHeaderGroup<TData extends RowData> = HeaderGroup<
  DataTableFeatures,
  TData
>;
