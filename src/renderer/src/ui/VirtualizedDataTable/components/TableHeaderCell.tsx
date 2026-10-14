// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { flexRender } from '@tanstack/react-table';
import type { RowData } from '@tanstack/react-table';
import { TableHead } from '../../Table';
import type { DataTableHeader } from '../tableFeatures';

interface TableHeaderCellProps<TData extends RowData, TValue> {
  header: DataTableHeader<TData, TValue>;
}

export const TableHeaderCell = <TData extends RowData, TValue>({
  header,
}: TableHeaderCellProps<TData, TValue>) => {
  const sortDirection = header.column.getIsSorted();

  return (
    <TableHead
      key={header.id}
      className={`
        ${header.column.getCanSort() ? 'cursor-pointer select-none' : ''}
        border-b border-border/40 text-xs uppercase tracking-wider font-semibold text-muted-foreground
      `}
      onClick={header.column.getToggleSortingHandler()}
      style={{
        width: header.getSize() !== 150 ? header.getSize() : undefined,
        position: 'relative',
      }}
    >
      <div className="flex items-center gap-1">
        {header.isPlaceholder
          ? null
          : flexRender(header.column.columnDef.header, header.getContext())}

        {sortDirection === 'asc' && (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="text-[var(--color-brand-600)] dark:text-[var(--color-brand-400)] ml-1"
          >
            <path d="m5 15 7-7 7 7" />
          </svg>
        )}

        {sortDirection === 'desc' && (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="text-[var(--color-brand-600)] dark:text-[var(--color-brand-400)] ml-1"
          >
            <path d="m19 9-7 7-7-7" />
          </svg>
        )}
      </div>

      {/* Column resizer */}
      {header.column.getCanResize() && (
        <div
          onMouseDown={header.getResizeHandler()}
          onTouchStart={header.getResizeHandler()}
          className={`
            absolute right-0 top-0 h-full w-1 cursor-col-resize select-none touch-none
            ${header.column.getIsResizing() ? 'bg-[var(--color-brand-600)] dark:bg-[var(--color-brand-500)]' : 'bg-transparent hover:bg-[var(--color-gray-300)] dark:hover:bg-[var(--color-gray-600)]'}
          `}
        />
      )}
    </TableHead>
  );
};
