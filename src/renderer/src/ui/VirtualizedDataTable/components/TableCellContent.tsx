// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { flexRender } from '@tanstack/react-table';
import type { RowData } from '@tanstack/react-table';
import type { DataTableRow } from '../tableFeatures';

type DataTableCell<TData extends RowData> = ReturnType<
  DataTableRow<TData>['getVisibleCells']
>[number];

/**
 * Renders one body cell, calling a `cell` function as a plain render function.
 *
 * `flexRender` mounts that function as a component TYPE. Column definitions are
 * rebuilt whenever their inputs change (selection, sensitivity locks, scores),
 * which gives every cell a new type: React then remounts all of them, closing
 * an open row menu and dropping keyboard focus. Calling it from this stable
 * component lets React update the existing DOM instead.
 *
 * A `cell` function must therefore not call hooks itself; render a component
 * that does (as the cells in `CompaniesTable/cells` do).
 */
export const TableCellContent = <TData extends RowData>({
  cell,
}: {
  cell: DataTableCell<TData>;
}): React.ReactNode => {
  const render = cell.column.columnDef.cell;
  const isPlainFunction =
    typeof render === 'function' && !render.prototype?.isReactComponent;
  return isPlainFunction
    ? (render as (context: unknown) => React.ReactNode)(cell.getContext())
    : flexRender(render, cell.getContext());
};
