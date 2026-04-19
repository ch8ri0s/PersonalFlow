// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import {
  Search,
  Loader2,
  AlertCircle,
  ChevronDown,
  Check,
  X,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { cn } from '../utils/cn';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Button } from './shadcn/button';
import { Input } from './shadcn/input';
import { Alert, AlertDescription } from './Alert';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './shadcn/dropdown-menu';
import type {
  TableColumn,
  TableProps,
  TableHeaderProps,
  TableSearchBarProps,
  TablePaginationProps,
  TableLoadingStateProps,
  TableErrorStateProps,
  TableEmptyStateProps,
  TableFooterProps,
  CalculationOption,
  FilterTagProps,
} from './TableShared.types';
import {
  calculationOptions,
  getCalculationValue,
} from './TableShared.calculations';

// Re-export types, helpers and the TableFooter component so existing
// imports (`import { ..., TableColumn, calculationOptions, TableFooter }
// from './TableShared'`) continue to work without code changes.
export type {
  TableColumn,
  TableProps,
  TableHeaderProps,
  TableSearchBarProps,
  TablePaginationProps,
  TableLoadingStateProps,
  TableErrorStateProps,
  TableEmptyStateProps,
  TableFooterProps,
  CalculationOption,
  FilterTagProps,
};
export { calculationOptions, getCalculationValue };
export { TableFooter } from './TableShared.footer';

// Shared Table Container
export const TableContainer: React.FC<TableProps> = ({
  className,
  children,
}) => (
  <div
    className={cn(
      'bg-[var(--surface-default)] rounded-[var(--radius-lg)] border border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)] overflow-hidden',
      className
    )}
  >
    {children}
  </div>
);

// Shared Table
export const Table: React.FC<TableProps> = ({ className, children }) => (
  <div className="overflow-x-auto">
    <table className={cn('w-full border-collapse', className)}>
      {children}
    </table>
  </div>
);

// Shared Table Header
export const TableHeader: React.FC<TableHeaderProps> = ({
  columns,
  sortField,
  sortDirection,
  onSort,
  showCheckbox = false,
  allSelected = false,
  onSelectAll,
}) => {
  const getSortIcon = (field: string) => {
    if (sortField !== field) {
      return <ArrowUpDown className="ml-2 h-4 w-4" aria-hidden="true" />;
    }
    return sortDirection === 'asc' ? (
      <ArrowUp className="ml-2 h-4 w-4" aria-hidden="true" />
    ) : (
      <ArrowDown className="ml-2 h-4 w-4" aria-hidden="true" />
    );
  };

  return (
    <thead className="bg-muted/50 dark:bg-muted">
      <tr>
        {showCheckbox && (
          <th className="w-10 py-3 px-4 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider border-b border-border">
            <div className="flex items-center">
              <input
                type="checkbox"
                className="h-4 w-4 text-brand-600 dark:text-brand-500 rounded border-border focus:ring-brand-500 dark:focus:ring-brand-400"
                checked={allSelected}
                onChange={onSelectAll}
              />
            </div>
          </th>
        )}
        {columns.map((column) => (
          <th
            key={column.id}
            className={cn(
              'py-3 px-4 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider border-b border-border',
              column.sortable && onSort && 'cursor-pointer hover:bg-muted/80',
              column.width && `w-${column.width}`
            )}
            onClick={() => column.sortable && onSort && onSort(column.id)}
          >
            <div className="flex items-center">
              <span>{column.label}</span>
              {column.sortable && onSort && getSortIcon(column.id)}
            </div>
          </th>
        ))}
      </tr>
    </thead>
  );
};

// Shared Search Bar with Filters
export const TableSearchBar: React.FC<TableSearchBarProps> = ({
  searchValue,
  onSearchChange,
  placeholder = 'Search...',
  filters,
  resultCount,
  resultLabel = 'items',
  className,
}) => (
  <div
    className={cn('bg-background px-4 py-3 border-b border-border', className)}
  >
    <div className="flex items-center justify-between">
      <div className="relative flex-grow max-w-md">
        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
          <Search
            className="h-4 w-4 text-muted-foreground"
            aria-hidden="true"
          />
        </div>
        <Input
          type="text"
          placeholder={placeholder}
          value={searchValue}
          onChange={(e) => onSearchChange(e.target.value)}
          className="pl-10 h-9 text-sm border-border bg-background text-foreground"
        />
      </div>
      {filters && <div className="ml-4 flex items-center gap-2">{filters}</div>}
    </div>
    {resultCount !== undefined && (
      <div className="mt-2 flex items-center justify-between">
        <p className="text-xs text-muted-foreground">
          {resultCount}{' '}
          {resultCount === 1 ? resultLabel.slice(0, -1) : resultLabel}
          {searchValue && ' matching filters'}
        </p>
      </div>
    )}
  </div>
);

// Shared Pagination
export const TablePagination: React.FC<TablePaginationProps> = ({
  currentPage,
  totalPages,
  itemsPerPage,
  totalItems,
  startIndex,
  endIndex,
  onPageChange,
  onItemsPerPageChange,
  showItemsPerPageSelector = false,
}) => {
  if (totalPages <= 1 && !showItemsPerPageSelector) return null;

  return (
    <div className="flex items-center justify-between px-4 py-3 bg-background border-t border-border">
      <div className="flex items-center gap-2">
        <span className="text-sm text-foreground">
          Showing {startIndex + 1} to {Math.min(endIndex, totalItems)} of{' '}
          {totalItems}
        </span>
        {showItemsPerPageSelector && onItemsPerPageChange && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="text-xs">
                {itemsPerPage} per page
                <ChevronDown className="ml-1 h-3 w-3" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {[5, 10, 20, 50, 100].map((size) => (
                <DropdownMenuItem
                  key={size}
                  onClick={() => onItemsPerPageChange(size)}
                  className="text-xs"
                >
                  {size} items
                  {itemsPerPage === size && (
                    <Check className="h-3 w-3 ml-2" aria-hidden="true" />
                  )}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {totalPages > 1 && (
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onPageChange(currentPage - 1)}
            disabled={currentPage === 1}
            className="text-xs"
          >
            Previous
          </Button>
          <div className="flex items-center gap-1">
            {Array.from({ length: totalPages }, (_, i) => i + 1)
              .filter((page) => {
                // Show first page, last page, current page, and pages around current
                return (
                  page === 1 ||
                  page === totalPages ||
                  Math.abs(page - currentPage) <= 1
                );
              })
              .map((page, index, array) => (
                <React.Fragment key={page}>
                  {index > 0 && array[index - 1] !== page - 1 && (
                    <span className="text-[var(--color-gray-400)] dark:text-[var(--color-gray-600)]">
                      ...
                    </span>
                  )}
                  <Button
                    variant={currentPage === page ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => onPageChange(page)}
                    className="text-xs w-8 h-8 p-0"
                  >
                    {page}
                  </Button>
                </React.Fragment>
              ))}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onPageChange(currentPage + 1)}
            disabled={currentPage === totalPages}
            className="text-xs"
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
};

// Shared Loading State
export const TableLoadingState: React.FC<TableLoadingStateProps> = ({
  message = 'Loading...',
}) => (
  <div className="flex flex-col items-center justify-center py-12">
    <LoadingSpinner size="lg" message={message} centered={false} />
  </div>
);

// Shared Error State
export const TableErrorState: React.FC<TableErrorStateProps> = ({
  error,
  onRetry,
}) => (
  <div className="py-8 px-4">
    <Alert
      variant="destructive"
      className="mb-4 dark:bg-error-950/20 dark:text-error-300 dark:border-error-700"
    >
      <AlertCircle className="h-4 w-4 mr-2" aria-hidden="true" />
      <AlertDescription>{error}</AlertDescription>
    </Alert>
    {onRetry && (
      <div className="flex justify-center mt-4">
        <Button
          onClick={onRetry}
          variant="outline"
          className="border-border hover:bg-muted/50 text-muted-foreground"
        >
          <Loader2 className="mr-2 h-4 w-4" aria-hidden="true" />
          Retry
        </Button>
      </div>
    )}
  </div>
);

// Shared Empty State
export const TableEmptyState: React.FC<TableEmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  action,
}) => (
  <div className="flex flex-col items-center justify-center py-12 space-y-4">
    <Icon className="h-12 w-12 text-muted-foreground" />
    <div className="text-center">
      <h3 className="text-lg font-medium text-foreground">{title}</h3>
      {description && (
        <p className="text-sm text-muted-foreground mt-2">{description}</p>
      )}
    </div>
    {action && (
      <Button onClick={action.onClick} variant="outline" className="mt-4">
        {action.label}
      </Button>
    )}
  </div>
);

// Filter Tag Component
export const FilterTag: React.FC<FilterTagProps> = ({ label, onRemove }) => (
  <span className="inline-flex items-center px-2 py-1 text-xs font-medium bg-muted text-muted-foreground rounded-md">
    {label}
    <button
      onClick={onRemove}
      className="ml-1 text-muted-foreground hover:text-foreground"
    >
      <X className="h-3 w-3" aria-hidden="true" />
    </button>
  </span>
);
