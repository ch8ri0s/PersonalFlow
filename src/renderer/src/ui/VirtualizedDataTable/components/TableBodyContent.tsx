// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Row, flexRender } from '@tanstack/react-table';
import { VirtualItem, Virtualizer } from '@tanstack/react-virtual';
import { TableCell, TableRow } from '../../Table';

interface TableBodyContentProps<TData> {
  virtualized: boolean;
  rowsLength: number;
  virtualRows: VirtualItem[];
  rows: Row<TData>[];
  virtualizer: Virtualizer<HTMLDivElement, Element>;
  paddingTop: number;
  paddingBottom: number;
  currentPageData: Row<TData>[];
}

export const TableBodyContent = <TData,>({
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
              style={{
                height: `${virtualRow.size}px`,
                transform: `translateY(${virtualRow.start - paddingTop}px)`,
              }}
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
