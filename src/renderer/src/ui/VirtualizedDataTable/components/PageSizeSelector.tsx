// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Button } from '../../shadcn/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../../shadcn/dropdown-menu';

interface PageSizeSelectorProps {
  currentPageSize: number;
  onPageSizeChange: (size: number) => void;
}

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100, 250];

export const PageSizeSelector: React.FC<PageSizeSelectorProps> = ({
  currentPageSize,
  onPageSizeChange,
}) => (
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
      {PAGE_SIZE_OPTIONS.map((size) => (
        <DropdownMenuItem
          key={size}
          onClick={() => onPageSizeChange(size)}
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
