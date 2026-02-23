// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback, useMemo, useRef, useEffect } from 'react';

/**
 * Base interface for entity types that can be used with table state
 */
export interface TableEntity {
  id: string;
  [key: string]: unknown;
}

/**
 * Field accessor function type - allows custom field access logic
 */
export type FieldAccessor<T> = (
  item: T,
  field: string
) => string | number | null;

/**
 * Props for useTableState hook
 */
export interface UseTableStateProps<T extends TableEntity> {
  /** Array of items to manage */
  items: T[];
  /** Default sort field */
  defaultSortField?: string;
  /** Default sort direction */
  defaultSortDirection?: 'asc' | 'desc';
  /** Default items per page */
  defaultItemsPerPage?: number;
  /** Debounce delay for search in milliseconds */
  searchDebounceMs?: number;
  /** Custom field accessor for sorting and searching */
  getFieldValue?: FieldAccessor<T>;
  /** Fields to search when filtering */
  searchFields?: string[];
}

/**
 * Return type for useTableState hook
 */
export interface UseTableStateReturn<T extends TableEntity> {
  // Pagination
  currentPage: number;
  itemsPerPage: number;
  totalPages: number;
  paginatedItems: T[];
  setCurrentPage: (page: number) => void;
  setItemsPerPage: (items: number) => void;

  // Selection
  selectedIds: string[];
  isAllSelected: boolean;
  toggleRowSelection: (id: string) => void;
  toggleSelectAll: () => void;
  clearSelection: () => void;

  // Sorting
  sortField: string;
  sortDirection: 'asc' | 'desc';
  setSortField: (field: string) => void;
  setSortDirection: (direction: 'asc' | 'desc') => void;
  toggleSort: (field: string) => void;

  // Search
  searchValue: string;
  setSearchValue: (value: string) => void;
  debouncedSearchValue: string;

  // Processed data
  processedItems: T[];
}

/**
 * Default field accessor - handles nested properties using dot notation
 */
const defaultGetFieldValue = <T extends TableEntity>(
  item: T,
  field: string
): string | number | null => {
  const value = field.split('.').reduce((obj: unknown, key: string) => {
    if (obj && typeof obj === 'object' && key in obj) {
      return (obj as Record<string, unknown>)[key];
    }
    return null;
  }, item);

  if (typeof value === 'string' || typeof value === 'number') {
    return value;
  }
  return null;
};

/**
 * Generic hook for table state management (pagination, selection, sorting, search)
 *
 * This hook provides reusable table state logic that can be used by
 * ContactTable, CompaniesTable, and any other entity tables.
 *
 * @example
 * ```tsx
 * const {
 *   paginatedItems,
 *   toggleSort,
 *   searchValue,
 *   setSearchValue,
 * } = useTableState<Company>({
 *   items: companies,
 *   defaultSortField: 'name',
 *   searchFields: ['name', 'domain', 'industry'],
 * });
 * ```
 */
export const useTableState = <T extends TableEntity>({
  items,
  defaultSortField = 'id',
  defaultSortDirection = 'asc',
  defaultItemsPerPage = 25,
  searchDebounceMs = 250,
  getFieldValue = defaultGetFieldValue,
  searchFields = [],
}: UseTableStateProps<T>): UseTableStateReturn<T> => {
  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPageState] = useState(defaultItemsPerPage);

  // Selection state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Sorting state
  const [sortField, setSortField] = useState(defaultSortField);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>(
    defaultSortDirection
  );

  // Search state
  const [searchValue, setSearchValue] = useState('');
  const [debouncedSearchValue, setDebouncedSearchValue] = useState('');
  const debounceRef = useRef<number | undefined>(undefined);

  // Debounce search input
  useEffect(() => {
    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
    }

    debounceRef.current = window.setTimeout(() => {
      setDebouncedSearchValue(searchValue);
    }, searchDebounceMs);

    return () => {
      if (debounceRef.current) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, [searchValue, searchDebounceMs]);

  // Reset to first page when items change significantly
  useEffect(() => {
    setCurrentPage(1);
  }, [items.length]);

  // Filter and sort items
  const processedItems = useMemo(() => {
    let filtered = [...items];

    // Apply search filter using debounced value
    if (debouncedSearchValue && searchFields.length > 0) {
      const searchLower = debouncedSearchValue.toLowerCase();
      filtered = filtered.filter((item) => {
        return searchFields.some((field) => {
          const value = getFieldValue(item, field);
          if (value === null) return false;
          return String(value).toLowerCase().includes(searchLower);
        });
      });
    }

    // Apply sorting
    filtered.sort((a, b) => {
      const aValue = getFieldValue(a, sortField);
      const bValue = getFieldValue(b, sortField);

      // Handle null values
      if (aValue === null && bValue === null) return 0;
      if (aValue === null) return sortDirection === 'asc' ? 1 : -1;
      if (bValue === null) return sortDirection === 'asc' ? -1 : 1;

      // Compare values
      let comparison: number;
      if (typeof aValue === 'string' && typeof bValue === 'string') {
        comparison = aValue.toLowerCase().localeCompare(bValue.toLowerCase());
      } else if (typeof aValue === 'number' && typeof bValue === 'number') {
        comparison = aValue - bValue;
      } else {
        comparison = String(aValue).localeCompare(String(bValue));
      }

      return sortDirection === 'asc' ? comparison : -comparison;
    });

    return filtered;
  }, [
    items,
    debouncedSearchValue,
    sortField,
    sortDirection,
    searchFields,
    getFieldValue,
  ]);

  // Calculate pagination
  const totalPages = Math.ceil(processedItems.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = Math.min(startIndex + itemsPerPage, processedItems.length);
  const paginatedItems = processedItems.slice(startIndex, endIndex);

  // Selection helpers
  const isAllSelected = useMemo(() => {
    return (
      selectedIds.length === processedItems.length && processedItems.length > 0
    );
  }, [selectedIds, processedItems]);

  const toggleRowSelection = useCallback((id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((selectedId) => selectedId !== id);
      } else {
        return [...prev, id];
      }
    });
  }, []);

  const toggleSelectAll = useCallback(() => {
    if (isAllSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(processedItems.map((item) => item.id));
    }
  }, [isAllSelected, processedItems]);

  const clearSelection = useCallback(() => {
    setSelectedIds([]);
  }, []);

  // Sorting helpers
  const toggleSort = useCallback(
    (field: string) => {
      if (sortField === field) {
        setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
      } else {
        setSortField(field);
        setSortDirection('asc');
      }
    },
    [sortField]
  );

  // Update items per page handler (resets to first page)
  const setItemsPerPage = useCallback((items: number) => {
    setItemsPerPageState(items);
    setCurrentPage(1);
  }, []);

  return {
    // Pagination
    currentPage,
    itemsPerPage,
    totalPages,
    paginatedItems,
    setCurrentPage,
    setItemsPerPage,

    // Selection
    selectedIds,
    isAllSelected,
    toggleRowSelection,
    toggleSelectAll,
    clearSelection,

    // Sorting
    sortField,
    sortDirection,
    setSortField,
    setSortDirection,
    toggleSort,

    // Search
    searchValue,
    setSearchValue,
    debouncedSearchValue,

    // Processed data
    processedItems,
  };
};
