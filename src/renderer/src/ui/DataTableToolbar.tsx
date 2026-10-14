// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { RowData } from '@tanstack/react-table';
import { Search } from 'lucide-react';
import { Input } from './shadcn/input';
import type { DataTableInstance } from './VirtualizedDataTable/tableFeatures';

interface DataTableToolbarProps<TData extends RowData> {
  table: DataTableInstance<TData>;
  searchColumn?: string;
  searchPlaceholder?: string;
  'data-testid'?: string;
}

// eslint-disable-next-line react/function-component-definition -- Generic component requires function declaration syntax
export function DataTableToolbar<TData extends RowData>({
  table,
  searchColumn,
  searchPlaceholder = 'Search...',
  'data-testid': dataTestId,
}: Readonly<DataTableToolbarProps<TData>>) {
  if (!searchColumn) {
    return null;
  }

  return (
    <div className="flex items-center space-x-2" data-testid={dataTestId}>
      <div className="relative">
        <Search
          className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          placeholder={searchPlaceholder}
          value={
            (table.getColumn(searchColumn)?.getFilterValue() as string) ?? ''
          }
          onChange={(event) =>
            table.getColumn(searchColumn)?.setFilterValue(event.target.value)
          }
          className="h-9 w-[150px] pl-8 lg:w-[250px]"
          data-testid={dataTestId ? `${dataTestId}-input` : undefined}
          aria-label={searchPlaceholder}
        />
      </div>
    </div>
  );
}
