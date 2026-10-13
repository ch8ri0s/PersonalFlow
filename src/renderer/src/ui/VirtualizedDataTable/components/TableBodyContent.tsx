// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { flexRender } from '@tanstack/react-table';
import type { RowData } from '@tanstack/react-table';
import { VirtualItem, Virtualizer } from '@tanstack/react-virtual';
import { TableCell, TableRow } from '../../Table';
import type { DataTableRow } from '../tableFeatures';

interface TableBodyContentProps<TData extends RowData> {
  virtualized: boolean;
  rowsLength: number;
  virtualRows: VirtualItem[];
  rows: DataTableRow<TData>[];
  virtualizer: Virtualizer<HTMLDivElement, Element>;
  paddingTop: number;
  paddingBottom: number;
  currentPageData: DataTableRow<TData>[];
}

export const TableBodyContent = <TData extends RowData>({
  virtualized,
  rowsLength,
  virtualRows,
  rows,
  virtualizer,
  paddingTop,
  paddingBottom,
  currentPageData,
}: TableBodyContentProps<TData>) => {
  if (virtualized && rowsLength > 50) {
    return (
      <>
        {paddingTop > 0 && (
          <tr>
            <td style={{ height: `${paddingTop}px` }} />
          </tr>
        )}
        {virtualRows.map((virtualRow) => {
          const row = rows[virtualRow.index];
          return (
            <TableRow
              key={row.id}
              data-state={row.getIsSelected() && 'selected'}
              ref={(node) => virtualizer.measureElement(node)}
              data-index={virtualRow.index}
            >
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          );
        })}
        {paddingBottom > 0 && (
          <tr>
            <td style={{ height: `${paddingBottom}px` }} />
          </tr>
        )}
      </>
    );
  }

  return (
    <>
      {currentPageData.map((row) => (
        <TableRow key={row.id} data-state={row.getIsSelected() && 'selected'}>
          {row.getVisibleCells().map((cell) => (
            <TableCell key={cell.id}>
              {flexRender(cell.column.columnDef.cell, cell.getContext())}
            </TableCell>
          ))}
        </TableRow>
      ))}
    </>
  );
};
