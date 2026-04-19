// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

// Shared interfaces for the TableShared component family.
// Extracted from TableShared.tsx so the implementation file stays under
// the file-size budget enforced by scripts/check-component-sizes.cjs.

export interface TableColumn {
  id: string;
  label: string;
  sortable?: boolean;
  width?: string;
}

export interface TableProps {
  className?: string;
  children: React.ReactNode;
}

export interface TableHeaderProps {
  columns: TableColumn[];
  sortField?: string;
  sortDirection?: 'asc' | 'desc';
  onSort?: (field: string) => void;
  showCheckbox?: boolean;
  allSelected?: boolean;
  onSelectAll?: () => void;
}

export interface TableSearchBarProps {
  searchValue: string;
  onSearchChange: (value: string) => void;
  placeholder?: string;
  filters?: React.ReactNode;
  resultCount?: number;
  resultLabel?: string;
  className?: string;
}

export interface TablePaginationProps {
  currentPage: number;
  totalPages: number;
  itemsPerPage: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  onPageChange: (page: number) => void;
  onItemsPerPageChange?: (itemsPerPage: number) => void;
  showItemsPerPageSelector?: boolean;
}

export interface TableLoadingStateProps {
  message?: string;
}

export interface TableErrorStateProps {
  error: string;
  onRetry?: () => void;
}

export interface TableEmptyStateProps {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
}

export interface TableFooterProps {
  columns: TableColumn[];
  data: any[];
  columnCalculations: { [key: string]: string };
  onCalculationChange: (columnId: string, calculationType: string) => void;
  totalCount: number;
  showCheckbox?: boolean;
}

export interface CalculationOption {
  id: string;
  label: string;
  calculate: (data: any[], field: string) => string;
}

export interface FilterTagProps {
  label: string;
  onRemove: () => void;
}
