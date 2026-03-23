// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useCallback, useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';
import { Button } from '../../shadcn/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../shadcn/select';
import { useTranslation } from 'react-i18next';
import { PAGE_SIZE_OPTIONS } from '../helpers';

interface TopPaginationBarProps {
  pageIndex: number;
  totalPages: number;
  pageSize: number;
  totalRows: number;
  onFirstPage: () => void;
  onPreviousPage: () => void;
  onNextPage: () => void;
  onLastPage: () => void;
  onGoToPage: (pageIndex: number) => void;
  onPageSizeChange: (size: number) => void;
}

export const TopPaginationBar: React.FC<TopPaginationBarProps> = ({
  pageIndex,
  totalPages,
  pageSize,
  totalRows,
  onFirstPage,
  onPreviousPage,
  onNextPage,
  onLastPage,
  onGoToPage,
  onPageSizeChange,
}) => {
  const { t } = useTranslation();
  const [pageInputValue, setPageInputValue] = useState(String(pageIndex + 1));

  useEffect(() => {
    setPageInputValue(String(pageIndex + 1));
  }, [pageIndex]);

  const handlePageInputCommit = useCallback(() => {
    const parsed = parseInt(pageInputValue, 10);
    if (isNaN(parsed) || parsed < 1) {
      onGoToPage(0);
      setPageInputValue('1');
      return;
    }
    const clamped = Math.min(parsed, totalPages);
    onGoToPage(clamped - 1);
    setPageInputValue(String(clamped));
  }, [pageInputValue, totalPages, onGoToPage]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        handlePageInputCommit();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const next = Math.min(pageIndex + 2, totalPages);
        onGoToPage(next - 1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const next = Math.max(pageIndex, 1);
        onGoToPage(next - 1);
      }
    },
    [handlePageInputCommit, pageIndex, totalPages, onGoToPage]
  );

  const isFirstPage = pageIndex === 0;
  const isLastPage = pageIndex >= totalPages - 1;
  const startRow = pageIndex * pageSize + 1;
  const endRow = Math.min((pageIndex + 1) * pageSize, totalRows);

  return (
    <div className="flex items-center gap-2" data-testid="top-pagination-bar">
      <span className="text-xs text-muted-foreground">
        {t('pagination.rowsPerPage')}:
      </span>
      <Select
        value={String(pageSize)}
        onValueChange={(val) => onPageSizeChange(Number(val))}
      >
        <SelectTrigger
          className="h-7 w-16 text-xs border border-border bg-background hover:bg-accent"
          aria-label={t('pagination.rowsPerPage')}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end">
          {PAGE_SIZE_OPTIONS.map((size) => (
            <SelectItem key={size} value={String(size)} className="text-xs">
              {size}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <span className="text-border">|</span>
      <Button
        variant="outline"
        size="sm"
        onClick={onFirstPage}
        disabled={isFirstPage}
        className="h-7 w-7 p-0"
        aria-label={t('pagination.firstPage')}
      >
        <ChevronsLeft className="h-3.5 w-3.5" aria-hidden="true" />
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={onPreviousPage}
        disabled={isFirstPage}
        className="h-7 w-7 p-0"
        aria-label={t('pagination.previousPage')}
      >
        <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
      </Button>
      <span className="text-xs text-foreground">{t('pagination.page')}</span>
      <input
        type="number"
        min={1}
        max={totalPages}
        value={pageInputValue}
        onChange={(e) => setPageInputValue(e.target.value)}
        onBlur={handlePageInputCommit}
        onKeyDown={handleKeyDown}
        className="h-7 w-12 border border-border rounded text-center text-xs bg-background"
        aria-label={t('pagination.goToPage')}
      />
      <span className="text-xs text-foreground">
        {t('pagination.of')} {totalPages.toLocaleString()}
      </span>
      <Button
        variant="outline"
        size="sm"
        onClick={onNextPage}
        disabled={isLastPage}
        className="h-7 w-7 p-0"
        aria-label={t('pagination.nextPage')}
      >
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={onLastPage}
        disabled={isLastPage}
        className="h-7 w-7 p-0"
        aria-label={t('pagination.lastPage')}
      >
        <ChevronsRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Button>
      <span className="text-border">|</span>
      <span
        className="text-xs text-muted-foreground hidden sm:inline"
        aria-live="polite"
        data-testid="pagination-range-info"
      >
        {t('pagination.showingRange', {
          start: startRow.toLocaleString(),
          end: endRow.toLocaleString(),
          total: totalRows.toLocaleString(),
        })}
      </span>
    </div>
  );
};
