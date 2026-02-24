// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';
import { Button } from '../../shadcn/button';

interface PaginationProps {
  pageIndex: number;
  totalPages: number;
  currentPageSize: number;
  totalRows: number;
  selectedRowsCount: number;
  onFirstPage: () => void;
  onPreviousPage: () => void;
  onNextPage: () => void;
  onLastPage: () => void;
}

export const Pagination: React.FC<PaginationProps> = ({
  pageIndex,
  totalPages,
  currentPageSize,
  totalRows,
  selectedRowsCount,
  onFirstPage,
  onPreviousPage,
  onNextPage,
  onLastPage,
}) => {
  const startIndex = pageIndex * currentPageSize + 1;
  const endIndex = Math.min((pageIndex + 1) * currentPageSize, totalRows);

  return (
    <div className="flex items-center justify-between px-4 py-3 bg-[var(--surface-default)] border-t border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)]">
      {/* Mobile view */}
      <div className="flex-1 flex justify-between sm:hidden">
        <Button
          variant="outline"
          size="sm"
          onClick={onPreviousPage}
          disabled={pageIndex === 0}
        >
          Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={onNextPage}
          disabled={pageIndex >= totalPages - 1}
        >
          Next
        </Button>
      </div>

      {/* Desktop view */}
      <div className="hidden sm:flex sm:flex-1 sm:items-center sm:justify-between">
        <div className="flex-1 text-sm text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)]">
          {selectedRowsCount > 0 ? (
            <span>
              <span className="font-medium">{selectedRowsCount}</span> of{' '}
              <span className="font-medium">{totalRows}</span> row(s) selected
            </span>
          ) : (
            <span>
              Showing{' '}
              <span className="font-medium">{startIndex.toLocaleString()}</span>{' '}
              to{' '}
              <span className="font-medium">{endIndex.toLocaleString()}</span>{' '}
              of{' '}
              <span className="font-medium">{totalRows.toLocaleString()}</span>{' '}
              results
            </span>
          )}
        </div>
        <div className="flex items-center space-x-2">
          <Button
            variant="outline"
            size="sm"
            onClick={onFirstPage}
            disabled={pageIndex === 0}
            className="h-8 w-8 p-0"
            aria-label="First page"
          >
            <ChevronsLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={onPreviousPage}
            disabled={pageIndex === 0}
            className="h-8 w-8 p-0"
            aria-label="Previous page"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <div className="flex items-center gap-1">
            <span className="text-sm font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
              Page {pageIndex + 1} of {totalPages.toLocaleString()}
            </span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={onNextPage}
            disabled={pageIndex >= totalPages - 1}
            className="h-8 w-8 p-0"
            aria-label="Next page"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={onLastPage}
            disabled={pageIndex >= totalPages - 1}
            className="h-8 w-8 p-0"
            aria-label="Last page"
          >
            <ChevronsRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
};
