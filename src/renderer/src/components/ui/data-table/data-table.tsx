import React, { useState } from 'react'
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnFiltersState,
  type SortingState,
  type VisibilityState,
} from '@tanstack/react-table'
import { ChevronDown, ChevronsUpDown, ChevronUp, Check, Filter, SlidersHorizontal, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react'
import { cn } from '../../../utils/cn'

interface DataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[]
  data: TData[]
  showToolbar?: boolean
  filterColumn?: string
  searchPlaceholder?: string
  onRowClick?: (row: TData) => void
}

export function DataTable<TData, TValue>({
  columns,
  data,
  showToolbar = true,
  filterColumn,
  searchPlaceholder = 'Filter records...',
  onRowClick,
}: DataTableProps<TData, TValue>) {
  const [sorting, setSorting] = useState<SortingState>([])
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({})
  const [rowSelection, setRowSelection] = useState({})
  const [filterValue, setFilterValue] = useState('')
  const [showColumnFilters, setShowColumnFilters] = useState(false)

  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    onRowSelectionChange: setRowSelection,
    state: {
      sorting,
      columnFilters,
      columnVisibility,
      rowSelection,
    },
  })

  // Handle filtering
  React.useEffect(() => {
    if (filterValue && filterColumn) {
      table.getColumn(filterColumn)?.setFilterValue(filterValue)
    }
  }, [filterValue, filterColumn, table])

  return (
    <div className="space-y-4">
      {showToolbar && (
        <div className="flex items-center justify-between py-4">
          <div className="flex flex-1 items-center space-x-2">
            <div className="relative w-full max-w-sm">
              <input
                placeholder={searchPlaceholder}
                value={filterValue}
                onChange={(e) => setFilterValue(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background py-2 pl-3 pr-10 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary"
              />
              <div className="absolute inset-y-0 right-0 flex items-center pr-3">
                <Filter className="h-4 w-4 text-muted-foreground" />
              </div>
            </div>
            <button
              onClick={() => setShowColumnFilters(!showColumnFilters)}
              className={cn(
                "flex h-9 items-center justify-center rounded-md border border-input bg-background px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent/10",
                showColumnFilters && "bg-accent/10 text-accent"
              )}
            >
              <SlidersHorizontal className="mr-2 h-4 w-4" />
              Filters
            </button>
          </div>
          <div className="flex items-center space-x-2">
            <div className="flex items-center space-x-1 text-sm">
              <p className="text-muted-foreground">
                Showing <span className="font-medium text-foreground">{table.getFilteredRowModel().rows.length}</span> of <span className="font-medium text-foreground">{data.length}</span>
              </p>
            </div>
          </div>
        </div>
      )}

      {showColumnFilters && (
        <div className="mb-4 flex flex-wrap gap-2 rounded-md border border-input bg-background p-3">
          {table.getAllColumns()
            .filter((column) => column.getCanFilter())
            .map((column) => (
              <div key={column.id} className="flex items-center space-x-2">
                <span className="text-sm font-medium">{column.id}:</span>
                <input
                  type="text"
                  value={column.getFilterValue() as string || ''}
                  onChange={(e) => column.setFilterValue(e.target.value)}
                  placeholder={`Filter ${column.id}...`}
                  className="h-8 w-32 rounded-md border border-input px-2 py-1 text-xs"
                />
              </div>
            ))}
        </div>
      )}

      <div className="rounded-md border border-border">
        <div className="relative w-full overflow-auto">
          <table className="w-full caption-bottom">
            <thead className="bg-muted/50 [&_tr]:border-b">
              {table.getHeaderGroups().map((headerGroup) => (
                <tr 
                  key={headerGroup.id} 
                  className="border-b border-border bg-muted/50 hover:bg-muted/80 data-[state=selected]:bg-muted"
                >
                  {headerGroup.headers.map((header) => (
                    <th 
                      key={header.id}
                      className={cn(
                        "h-12 px-4 text-left align-middle text-xs font-medium text-muted-foreground",
                        header.column.getCanSort() && "cursor-pointer select-none"
                      )}
                      onClick={header.column.getCanSort() ? header.column.getToggleSortingHandler() : undefined}
                    >
                      {header.isPlaceholder ? null : (
                        <div className="flex items-center gap-2">
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext()
                          )}
                          {{
                            asc: <ChevronUp className="h-4 w-4" />,
                            desc: <ChevronDown className="h-4 w-4" />,
                          }[header.column.getIsSorted() as string] ?? (
                            header.column.getCanSort() ? <ChevronsUpDown className="h-4 w-4" /> : null
                          )}
                        </div>
                      )}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody>
              {table.getRowModel().rows.length ? (
                table.getRowModel().rows.map((row) => (
                  <tr
                    key={row.id}
                    className={cn(
                      "border-b border-border hover:bg-muted/50 data-[state=selected]:bg-muted",
                      onRowClick ? "cursor-pointer" : ""
                    )}
                    onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                    data-state={row.getIsSelected() ? "selected" : undefined}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="p-4 align-middle text-sm">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={columns.length}
                    className="h-24 p-4 text-center align-middle text-sm text-muted-foreground"
                  >
                    No results.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex items-center justify-between py-4">
        <div className="flex items-center space-x-2">
          <button
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
            className="flex h-9 items-center justify-center rounded-md border border-input bg-background px-3 text-sm font-medium text-muted-foreground disabled:opacity-50"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            onClick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
            className="flex h-9 items-center justify-center rounded-md border border-input bg-background px-3 text-sm font-medium text-muted-foreground disabled:opacity-50"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="flex items-center space-x-6">
          <span className="flex items-center gap-1 text-sm text-muted-foreground">
            <span>Page</span>
            <strong className="text-foreground">
              {table.getState().pagination.pageIndex + 1} of{" "}
              {table.getPageCount()}
            </strong>
          </span>
          <select
            value={table.getState().pagination.pageSize}
            onChange={(e) => {
              table.setPageSize(Number(e.target.value));
            }}
            className="h-9 rounded-md border border-input bg-background px-2 py-1 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary"
          >
            {[10, 20, 30, 40, 50].map((pageSize) => (
              <option key={pageSize} value={pageSize}>
                {pageSize} per page
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  )
}

export default DataTable; 