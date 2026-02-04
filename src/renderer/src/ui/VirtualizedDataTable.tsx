import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ColumnDef,
  ColumnFiltersState,
  SortingState,
  VisibilityState,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './Table';
import { Button } from './shadcn/button';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Search,
  Plus,
  Check,
} from 'lucide-react';
import { DataTableToolbar } from './DataTableToolbar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './shadcn/dropdown-menu';

interface VirtualizedDataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[];
  data: TData[];
  searchColumn?: string;
  searchPlaceholder?: string;
  pagination?: boolean;
  pageSize?: number;
  emptyMessage?: string;
  virtualized?: boolean;
  estimatedRowHeight?: number;
  overscan?: number;
  showColumnStats?: boolean;
  showFooterStats?: boolean;
  columnCalculations?: { [key: string]: string };
  onCalculationChange?: (columnId: string, calculationType: string) => void;
  persistentSettings?: {
    key: string;
    onSettingsChange?: (settings: TableSettings) => void;
  };
}

interface TableSettings {
  columnVisibility: VisibilityState;
  sorting: SortingState;
  pageSize: number;
  columnSizing: Record<string, number>;
}

const STORAGE_PREFIX = 'personaflow-table-settings-';

export const VirtualizedDataTable = <TData, TValue>({
  columns,
  data,
  searchColumn,
  searchPlaceholder = 'Search...',
  pagination = true,
  pageSize: defaultPageSize = 50,
  emptyMessage = 'No results found.',
  virtualized = true,
  estimatedRowHeight = 52,
  overscan = 10,
  showColumnStats: _showColumnStats = false,
  showFooterStats = false,
  columnCalculations = {},
  onCalculationChange,
  persistentSettings,
}: VirtualizedDataTableProps<TData, TValue>) => {
  const tableContainerRef = useRef<HTMLDivElement>(null);

  // Load persisted settings
  const loadSettings = (): Partial<TableSettings> => {
    if (!persistentSettings?.key) return {};

    try {
      const stored = localStorage.getItem(
        `${STORAGE_PREFIX}${persistentSettings.key}`
      );
      return stored ? JSON.parse(stored) : {};
    } catch (_error) {
      // Settings load failure is non-critical, use defaults
      return {};
    }
  };

  // Save settings
  const saveSettings = (settings: Partial<TableSettings>) => {
    if (!persistentSettings?.key) return;

    try {
      const currentSettings = loadSettings();
      const newSettings = { ...currentSettings, ...settings };
      localStorage.setItem(
        `${STORAGE_PREFIX}${persistentSettings.key}`,
        JSON.stringify(newSettings)
      );
      persistentSettings.onSettingsChange?.(newSettings as TableSettings);
    } catch (_error) {
      // Settings save failure is non-critical, continue silently
    }
  };

  const savedSettings = loadSettings();

  const [sorting, setSorting] = useState<SortingState>(
    savedSettings.sorting || []
  );
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(
    savedSettings.columnVisibility || {}
  );
  const [rowSelection, setRowSelection] = useState({});
  const [currentPageSize, setCurrentPageSize] = useState(
    savedSettings.pageSize || defaultPageSize
  );
  const [isLoadingSettings, setIsLoadingSettings] = useState(true);

  // Load settings using IPC calls like Settings page
  useEffect(() => {
    const loadBackendSettings = async () => {
      try {
        const response = await window.kg.invoke('kg:settings:get-all');
        if (response?.success && response.data) {
          const backendSettings = response.data;
          const backendPageSize =
            backendSettings.contactsPerPage || defaultPageSize;

          // Set the page size from backend (single source of truth)
          setCurrentPageSize(backendPageSize);

          // Sync localStorage with backend settings
          if (persistentSettings?.key) {
            const currentLocalSettings = loadSettings();
            if (currentLocalSettings.pageSize !== backendPageSize) {
              saveSettings({ pageSize: backendPageSize });
            }
          }
        }
      } catch (_error) {
        // Backend settings load failure is non-critical
      } finally {
        setIsLoadingSettings(false);
      }
    };

    loadBackendSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only run on mount
  }, []);

  // Save settings when they change
  useEffect(() => {
    saveSettings({ sorting });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- saveSettings is stable
  }, [sorting]);

  useEffect(() => {
    saveSettings({ columnVisibility });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- saveSettings is stable
  }, [columnVisibility]);

  // Sync page size to localStorage AND backend
  useEffect(() => {
    // Skip initial mount (settings are loading from backend)
    if (isLoadingSettings) {
      return;
    }

    // Save to localStorage
    saveSettings({ pageSize: currentPageSize });

    // Save to backend settings
    const updateBackendSettings = async () => {
      try {
        await window.kg.invoke('kg:settings:update', {
          contactsPerPage: currentPageSize,
        });
      } catch (_error) {
        // Gracefully handle errors - localStorage still works
      }
    };

    updateBackendSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- saveSettings is stable
  }, [currentPageSize, isLoadingSettings]);

  const table = useReactTable({
    data,
    columns,
    enableColumnResizing: true,
    columnResizeMode: 'onChange',
    getCoreRowModel: getCoreRowModel(),
    onSortingChange: setSorting,
    getSortedRowModel: getSortedRowModel(),
    onColumnFiltersChange: setColumnFilters,
    getFilteredRowModel: getFilteredRowModel(),
    onColumnVisibilityChange: setColumnVisibility,
    onRowSelectionChange: setRowSelection,
    state: {
      sorting,
      columnFilters,
      columnVisibility,
      rowSelection,
    },
    initialState: {
      columnSizing: savedSettings.columnSizing || {},
    },
  });

  // Save column sizing when it changes
  const columnSizing = table.getState().columnSizing;
  useEffect(() => {
    saveSettings({ columnSizing });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- saveSettings is stable
  }, [columnSizing]);

  const { rows } = table.getRowModel();

  // Virtualization setup
  const virtualizer = useVirtualizer({
    count: virtualized ? rows.length : 0,
    getScrollElement: () => tableContainerRef.current,
    estimateSize: () => estimatedRowHeight,
    overscan,
    enabled: virtualized && rows.length > 50, // Only virtualize for large datasets
  });

  const virtualRows = virtualizer.getVirtualItems();

  // Calculate table dimensions
  const totalSize = virtualizer.getTotalSize();
  const paddingTop = virtualRows.length > 0 ? virtualRows[0]?.start || 0 : 0;
  const paddingBottom =
    virtualRows.length > 0
      ? totalSize - (virtualRows[virtualRows.length - 1]?.end || 0)
      : 0;

  // Check if there's a search filter applied
  const hasSearchFilter =
    searchColumn &&
    columnFilters.some((filter) => filter.id === searchColumn && filter.value);

  // Pagination for non-virtualized mode
  const [paginationState, setPaginationState] = useState({
    pageIndex: 0,
    pageSize: currentPageSize,
  });

  // Update pagination when page size changes
  useEffect(() => {
    setPaginationState((prev) => ({
      ...prev,
      pageSize: currentPageSize,
      pageIndex: 0, // Reset to first page when page size changes
    }));
  }, [currentPageSize]);

  // Get current page data for non-virtualized tables
  const currentPageData = useMemo(() => {
    if (virtualized || !pagination) return rows;

    const start = paginationState.pageIndex * paginationState.pageSize;
    const end = start + paginationState.pageSize;
    return rows.slice(start, end);
  }, [rows, paginationState, virtualized, pagination]);

  const totalPages = Math.ceil(rows.length / currentPageSize);

  // Navigation handlers
  const goToFirstPage = () =>
    setPaginationState((prev) => ({ ...prev, pageIndex: 0 }));
  const goToPreviousPage = () =>
    setPaginationState((prev) => ({
      ...prev,
      pageIndex: Math.max(0, prev.pageIndex - 1),
    }));
  const goToNextPage = () =>
    setPaginationState((prev) => ({
      ...prev,
      pageIndex: Math.min(totalPages - 1, prev.pageIndex + 1),
    }));
  const goToLastPage = () =>
    setPaginationState((prev) => ({ ...prev, pageIndex: totalPages - 1 }));

  // Calculation functions for footer stats
  const calculationOptions = [
    { id: 'none', label: 'None', calculate: () => '' },
    {
      id: 'countEmpty',
      label: 'Count empty',
      calculate: (data: any[], field: string) => {
        const emptyCount = data.filter((item) => {
          const value = item[field];
          return (
            !value ||
            value === '' ||
            (Array.isArray(value) && value.length === 0) ||
            (typeof value === 'string' && value.trim() === '')
          );
        }).length;
        return `${emptyCount} empty`;
      },
    },
    {
      id: 'countFilled',
      label: 'Count filled',
      calculate: (data: any[], field: string) => {
        const filledCount = data.filter((item) => {
          const value = item[field];
          return (
            value &&
            value !== '' &&
            !(Array.isArray(value) && value.length === 0) &&
            !(typeof value === 'string' && value.trim() === '')
          );
        }).length;
        return `${filledCount} filled`;
      },
    },
    {
      id: 'percentEmpty',
      label: 'Percent empty',
      calculate: (data: any[], field: string) => {
        const emptyCount = data.filter((item) => {
          const value = item[field];
          return (
            !value ||
            value === '' ||
            (Array.isArray(value) && value.length === 0) ||
            (typeof value === 'string' && value.trim() === '')
          );
        }).length;
        const percentage =
          data.length > 0 ? Math.round((emptyCount / data.length) * 100) : 0;
        return `${percentage}% empty`;
      },
    },
    {
      id: 'percentFilled',
      label: 'Percent filled',
      calculate: (data: any[], field: string) => {
        const filledCount = data.filter((item) => {
          const value = item[field];
          return (
            value &&
            value !== '' &&
            !(Array.isArray(value) && value.length === 0) &&
            !(typeof value === 'string' && value.trim() === '')
          );
        }).length;
        const percentage =
          data.length > 0 ? Math.round((filledCount / data.length) * 100) : 0;
        return `${percentage}% filled`;
      },
    },
  ];

  const getCalculationValue = (
    columnId: string,
    calculationType: string
  ): string => {
    const option = calculationOptions.find((opt) => opt.id === calculationType);
    if (!option || calculationType === 'none') return '';

    // Get the filtered data
    const filteredRows = table.getFilteredRowModel().rows;

    // For accessor functions, we need to get the value differently
    const column = table.getColumn(columnId);
    if (!column) return '';

    const columnDef = column.columnDef as any;

    // Map the data correctly based on whether it's an accessor function or key
    const values = filteredRows.map((row) => {
      if (columnDef.accessorFn) {
        return columnDef.accessorFn(row.original);
      } else if (columnDef.accessorKey) {
        return (row.original as any)[columnDef.accessorKey];
      } else {
        return row.getValue(columnId);
      }
    });

    // Create a temporary data structure for the calculation
    const tempData = values.map((value) => ({ [columnId]: value }));

    return option.calculate(tempData, columnId);
  };

  // Calculate column statistics with improved accuracy
  const _getColumnStats = (columnId: string) => {
    const column = table.getColumn(columnId);
    if (!column)
      return {
        empty: 0,
        filled: 0,
        total: 0,
        emptyPercentage: 0,
        filledPercentage: 0,
      };

    // Check if column has accessorKey
    const columnDef = column.columnDef as any;
    const accessor = columnDef.accessorKey as string;
    if (!accessor)
      return {
        empty: 0,
        filled: 0,
        total: 0,
        emptyPercentage: 0,
        filledPercentage: 0,
      };

    const filteredRows = table.getFilteredRowModel().rows;
    const total = filteredRows.length;

    if (total === 0) {
      return {
        empty: 0,
        filled: 0,
        total: 0,
        emptyPercentage: 0,
        filledPercentage: 0,
      };
    }

    let empty = 0;
    let filled = 0;

    filteredRows.forEach((row) => {
      const value = row.getValue(columnId);
      const isEmpty =
        value === null ||
        value === undefined ||
        value === '' ||
        (Array.isArray(value) && value.length === 0) ||
        (typeof value === 'string' && value.trim() === '') ||
        (typeof value === 'object' &&
          value !== null &&
          Object.keys(value).length === 0);

      if (isEmpty) {
        empty++;
      } else {
        filled++;
      }
    });

    const emptyPercentage = Math.round((empty / total) * 100);
    const filledPercentage = Math.round((filled / total) * 100);

    return { empty, filled, total, emptyPercentage, filledPercentage };
  };

  // Page size selector
  const renderPageSizeSelector = () => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)] border-[var(--color-gray-300)] dark:border-[var(--color-gray-700)] hover:bg-[var(--hover-bg)] dark:hover:bg-[var(--hover-bg-dark)]"
        >
          {currentPageSize} per page
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        {[10, 20, 50, 100, 250].map((size) => (
          <DropdownMenuItem
            key={size}
            onClick={() => setCurrentPageSize(size)}
            className={`
              cursor-pointer
              ${currentPageSize === size ? 'bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-400' : ''}
            `}
          >
            {size} per page
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="space-y-4">
      {/* Toolbar with column controls */}
      <div className="flex items-center justify-between">
        <DataTableToolbar
          table={table}
          searchColumn={searchColumn}
          searchPlaceholder={searchPlaceholder}
        />
        <div className="flex items-center space-x-2">
          {renderPageSizeSelector()}
        </div>
      </div>

      {/* Table container */}
      <div className="rounded-md border">
        <div
          ref={tableContainerRef}
          className="overflow-auto max-h-[600px]"
          style={{ height: '600px' }}
        >
          <Table>
            <TableHeader className="sticky top-0 bg-background z-10">
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => {
                    return (
                      <TableHead
                        key={header.id}
                        className={`
                          ${header.column.getCanSort() ? 'cursor-pointer select-none' : ''}
                          border-b bg-background
                        `}
                        onClick={header.column.getToggleSortingHandler()}
                        style={{
                          width:
                            header.getSize() !== 150
                              ? header.getSize()
                              : undefined,
                          position: 'relative',
                        }}
                      >
                        <div className="flex items-center gap-1">
                          {header.isPlaceholder
                            ? null
                            : flexRender(
                                header.column.columnDef.header,
                                header.getContext()
                              )}

                          {header.column.getIsSorted() === 'asc' && (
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

                          {header.column.getIsSorted() === 'desc' && (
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
                  })}
                </TableRow>
              ))}
            </TableHeader>

            <TableBody>
              {virtualized && rows.length > 50 ? (
                // Virtualized rendering for large datasets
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
                            {flexRender(
                              cell.column.columnDef.cell,
                              cell.getContext()
                            )}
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
              ) : // Standard rendering for smaller datasets
              currentPageData.length ? (
                currentPageData.map((row) => (
                  <TableRow
                    key={row.id}
                    data-state={row.getIsSelected() && 'selected'}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext()
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell
                    colSpan={columns.length}
                    className="h-24 text-center py-8"
                  >
                    {hasSearchFilter ? (
                      <div className="flex flex-col items-center justify-center py-6 space-y-2">
                        <Search className="h-6 w-6 text-[var(--color-gray-400)]" />
                        <p className="text-sm text-[var(--color-gray-500)]">
                          No results match your search.
                        </p>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            if (searchColumn) {
                              table.getColumn(searchColumn)?.setFilterValue('');
                            }
                          }}
                          className="mt-2"
                        >
                          Clear search
                        </Button>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center py-6">
                        <p className="text-sm text-[var(--color-gray-500)]">
                          {emptyMessage}
                        </p>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>

            {/* Footer Statistics */}
            {showFooterStats && onCalculationChange && (
              <tfoot className="bg-[var(--surface-subtle)] dark:bg-[var(--surface-subtle-dark)] border-t border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)]">
                <tr>
                  {table.getVisibleFlatColumns().map((column, index) => {
                    const columnDef = column.columnDef as any;
                    const columnId =
                      columnDef.accessorKey || columnDef.accessorFn
                        ? column.id
                        : null;
                    const canShowStats =
                      columnId &&
                      !['select', 'actions', 'avatar'].includes(column.id);

                    if (index === 0) {
                      return (
                        <td key={column.id} className="py-2 px-4">
                          <span className="text-xs font-medium text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)]">
                            {table.getFilteredRowModel().rows.length} total
                          </span>
                        </td>
                      );
                    }

                    return (
                      <td key={column.id} className="py-2 px-4">
                        {canShowStats ? (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-xs text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-900/20 p-1 h-auto min-h-0 font-normal"
                              >
                                {getCalculationValue(
                                  columnId,
                                  columnCalculations[columnId] || 'none'
                                ) || (
                                  <>
                                    <Plus className="h-3 w-3 mr-1" />
                                    <span>Add calculation</span>
                                  </>
                                )}
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start" className="w-40">
                              {calculationOptions.map((option) => (
                                <DropdownMenuItem
                                  key={option.id}
                                  onClick={() =>
                                    onCalculationChange(columnId, option.id)
                                  }
                                  className="text-xs cursor-pointer"
                                >
                                  {columnCalculations[columnId] ===
                                    option.id && (
                                    <Check className="h-3 w-3 mr-1" />
                                  )}
                                  {option.label}
                                </DropdownMenuItem>
                              ))}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        ) : (
                          <span className="text-xs text-[var(--color-gray-400)] dark:text-[var(--color-gray-600)]"></span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              </tfoot>
            )}
          </Table>
        </div>
      </div>

      {/* Pagination - only show for non-virtualized tables */}
      {pagination && (!virtualized || rows.length <= 50) && totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-3 bg-[var(--surface-default)] border-t border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)]">
          {/* Mobile view */}
          <div className="flex-1 flex justify-between sm:hidden">
            <Button
              variant="outline"
              size="sm"
              onClick={goToPreviousPage}
              disabled={paginationState.pageIndex === 0}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={goToNextPage}
              disabled={paginationState.pageIndex >= totalPages - 1}
            >
              Next
            </Button>
          </div>

          {/* Desktop view */}
          <div className="hidden sm:flex sm:flex-1 sm:items-center sm:justify-between">
            <div className="flex-1 text-sm text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)]">
              {table.getFilteredSelectedRowModel().rows.length > 0 ? (
                <span>
                  <span className="font-medium">
                    {table.getFilteredSelectedRowModel().rows.length}
                  </span>{' '}
                  of{' '}
                  <span className="font-medium">
                    {table.getFilteredRowModel().rows.length}
                  </span>{' '}
                  row(s) selected
                </span>
              ) : (
                <span>
                  Showing{' '}
                  <span className="font-medium">
                    {(
                      paginationState.pageIndex * currentPageSize +
                      1
                    ).toLocaleString()}
                  </span>{' '}
                  to{' '}
                  <span className="font-medium">
                    {Math.min(
                      (paginationState.pageIndex + 1) * currentPageSize,
                      rows.length
                    ).toLocaleString()}
                  </span>{' '}
                  of{' '}
                  <span className="font-medium">
                    {rows.length.toLocaleString()}
                  </span>{' '}
                  results
                </span>
              )}
            </div>
            <div className="flex items-center space-x-2">
              <Button
                variant="outline"
                size="sm"
                onClick={goToFirstPage}
                disabled={paginationState.pageIndex === 0}
                className="h-8 w-8 p-0"
                title="First page"
              >
                <ChevronsLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={goToPreviousPage}
                disabled={paginationState.pageIndex === 0}
                className="h-8 w-8 p-0"
                title="Previous page"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <div className="flex items-center gap-1">
                <span className="text-sm font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
                  Page {paginationState.pageIndex + 1} of{' '}
                  {totalPages.toLocaleString()}
                </span>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={goToNextPage}
                disabled={paginationState.pageIndex >= totalPages - 1}
                className="h-8 w-8 p-0"
                title="Next page"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={goToLastPage}
                disabled={paginationState.pageIndex >= totalPages - 1}
                className="h-8 w-8 p-0"
                title="Last page"
              >
                <ChevronsRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Status info for virtualized tables */}
      {virtualized && rows.length > 50 && (
        <div className="flex items-center justify-between px-4 py-3 text-sm text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)] bg-[var(--surface-default)] border-t border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)]">
          <div className="flex-1">
            {table.getFilteredSelectedRowModel().rows.length > 0 ? (
              <span>
                <span className="font-medium">
                  {table.getFilteredSelectedRowModel().rows.length}
                </span>{' '}
                of{' '}
                <span className="font-medium">
                  {table.getFilteredRowModel().rows.length}
                </span>{' '}
                row(s) selected
              </span>
            ) : (
              <span>
                Showing{' '}
                <span className="font-medium">{virtualRows.length}</span> of{' '}
                <span className="font-medium">
                  {rows.length.toLocaleString()}
                </span>{' '}
                rows (virtualized)
              </span>
            )}
          </div>
          <div className="text-xs text-[var(--color-gray-500)]">
            Scroll to see more
          </div>
        </div>
      )}
    </div>
  );
};
