// SPDX-License-Identifier: EUPL-1.2
/**
 * Reusable React state hooks
 * Reduces duplication across 450+ useState patterns
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { withComponentErrorHandling } from '../../../utils/errorHandling';

// Basic async operation state
export interface AsyncOperationState<T> {
  loading: boolean;
  error: string | null;
  data: T | null;
}

/**
 * Hook for managing async operations with loading, error, and data states
 */
export function useAsyncOperation<T>() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<T | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const execute = useCallback(
    async (operation: () => Promise<T>): Promise<T | null> => {
      if (!mountedRef.current) return null;

      setLoading(true);
      setError(null);

      try {
        const result = await operation();

        if (mountedRef.current) {
          setData(result);
          setLoading(false);
        }

        return result;
      } catch (err) {
        if (mountedRef.current) {
          const errorMessage =
            err instanceof Error ? err.message : 'Unknown error';
          setError(errorMessage);
          setLoading(false);
          setData(null);
        }
        throw err;
      }
    },
    []
  );

  const reset = useCallback(() => {
    if (mountedRef.current) {
      setLoading(false);
      setError(null);
      setData(null);
    }
  }, []);

  const setDataDirectly = useCallback((newData: T | null) => {
    if (mountedRef.current) {
      setData(newData);
    }
  }, []);

  return {
    loading,
    error,
    data,
    execute,
    reset,
    setData: setDataDirectly,
    isIdle: !loading && !error && !data,
  };
}

/**
 * Hook for managing lists with CRUD operations
 */
export function useAsyncList<T extends { id: string | number }>() {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadItems = useCallback(async (loader: () => Promise<T[]>) => {
    if (!mountedRef.current) return;

    setLoading(true);
    setError(null);

    try {
      const result = await loader();
      if (mountedRef.current) {
        setItems(result);
        setLoading(false);
      }
    } catch (err) {
      if (mountedRef.current) {
        const errorMessage =
          err instanceof Error ? err.message : 'Failed to load items';
        setError(errorMessage);
        setLoading(false);
      }
    }
  }, []);

  const addItem = useCallback((item: T) => {
    if (mountedRef.current) {
      setItems((prev) => [...prev, item]);
    }
  }, []);

  const updateItem = useCallback((id: string | number, updates: Partial<T>) => {
    if (mountedRef.current) {
      setItems((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...updates } : item))
      );
    }
  }, []);

  const removeItem = useCallback((id: string | number) => {
    if (mountedRef.current) {
      setItems((prev) => prev.filter((item) => item.id !== id));
    }
  }, []);

  const replaceItems = useCallback((newItems: T[]) => {
    if (mountedRef.current) {
      setItems(newItems);
    }
  }, []);

  const reset = useCallback(() => {
    if (mountedRef.current) {
      setItems([]);
      setLoading(false);
      setError(null);
    }
  }, []);

  return {
    items,
    loading,
    error,
    loadItems,
    addItem,
    updateItem,
    removeItem,
    replaceItems,
    reset,
    isEmpty: items.length === 0,
    count: items.length,
  };
}

/**
 * Hook for form state management with validation
 */
export function useFormState<T extends Record<string, any>>(
  initialState: T,
  validator?: (values: T) => Record<string, string>
) {
  const [values, setValues] = useState<T>(initialState);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const updateField = useCallback(
    (field: keyof T, value: any) => {
      setValues((prev) => ({ ...prev, [field]: value }));

      // Clear error for this field when user starts typing
      if (errors[field as string]) {
        setErrors((prev) => {
          const newErrors = { ...prev };
          delete newErrors[field as string];
          return newErrors;
        });
      }
    },
    [errors]
  );

  const markFieldTouched = useCallback((field: keyof T) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
  }, []);

  const validateForm = useCallback(() => {
    if (!validator) return true;

    const validationErrors =
      withComponentErrorHandling(
        () => validator(values),
        'FormValidation',
        {}
      ) || {};

    setErrors(validationErrors);
    return Object.keys(validationErrors).length === 0;
  }, [values, validator]);

  const submitForm = useCallback(
    async (onSubmit: (values: T) => Promise<void>) => {
      setIsSubmitting(true);

      try {
        // Mark all fields as touched
        const allTouched = Object.keys(values).reduce(
          (acc, key) => ({ ...acc, [key]: true }),
          {}
        );
        setTouched(allTouched);

        // Validate
        if (!validateForm()) {
          setIsSubmitting(false);
          return false;
        }

        // Submit
        await onSubmit(values);
        setIsSubmitting(false);
        return true;
      } catch (error) {
        setIsSubmitting(false);
        throw error;
      }
    },
    [values, validateForm]
  );

  const resetForm = useCallback(() => {
    setValues(initialState);
    setErrors({});
    setTouched({});
    setIsSubmitting(false);
  }, [initialState]);

  const setFormValues = useCallback((newValues: Partial<T>) => {
    setValues((prev) => ({ ...prev, ...newValues }));
  }, []);

  return {
    values,
    errors,
    touched,
    isSubmitting,
    updateField,
    markFieldTouched,
    validateForm,
    submitForm,
    resetForm,
    setFormValues,
    isValid: Object.keys(errors).length === 0,
    isDirty: JSON.stringify(values) !== JSON.stringify(initialState),
  };
}

/**
 * Hook for managing modal/dialog state
 */
export function useModal(initialOpen = false) {
  const [isOpen, setIsOpen] = useState(initialOpen);
  const [data, setData] = useState<any>(null);

  const openModal = useCallback((modalData?: any) => {
    setData(modalData || null);
    setIsOpen(true);
  }, []);

  const closeModal = useCallback(() => {
    setIsOpen(false);
    setData(null);
  }, []);

  const toggleModal = useCallback(() => {
    setIsOpen((prev) => !prev);
    if (isOpen) {
      setData(null);
    }
  }, [isOpen]);

  return {
    isOpen,
    data,
    openModal,
    closeModal,
    toggleModal,
  };
}

/**
 * Hook for managing pagination state
 */
export function usePagination(itemsPerPage = 10, totalItems = 0) {
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(itemsPerPage);

  const totalPages = Math.ceil(totalItems / pageSize);
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalItems);

  const goToPage = useCallback(
    (page: number) => {
      setCurrentPage(Math.max(1, Math.min(page, totalPages)));
    },
    [totalPages]
  );

  const goToNextPage = useCallback(() => {
    goToPage(currentPage + 1);
  }, [currentPage, goToPage]);

  const goToPreviousPage = useCallback(() => {
    goToPage(currentPage - 1);
  }, [currentPage, goToPage]);

  const goToFirstPage = useCallback(() => {
    goToPage(1);
  }, [goToPage]);

  const goToLastPage = useCallback(() => {
    goToPage(totalPages);
  }, [goToPage, totalPages]);

  const changePageSize = useCallback((newPageSize: number) => {
    setPageSize(newPageSize);
    setCurrentPage(1); // Reset to first page when changing page size
  }, []);

  const reset = useCallback(() => {
    setCurrentPage(1);
    setPageSize(itemsPerPage);
  }, [itemsPerPage]);

  return {
    currentPage,
    pageSize,
    totalPages,
    startIndex,
    endIndex,
    goToPage,
    goToNextPage,
    goToPreviousPage,
    goToFirstPage,
    goToLastPage,
    changePageSize,
    reset,
    canGoNext: currentPage < totalPages,
    canGoPrevious: currentPage > 1,
    isFirstPage: currentPage === 1,
    isLastPage: currentPage === totalPages,
  };
}

/**
 * Hook for managing search/filter state
 */
export function useSearch<T>() {
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<Record<string, any>>({});
  const [sortBy, setSortBy] = useState<keyof T | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');

  const updateQuery = useCallback((newQuery: string) => {
    setQuery(newQuery);
  }, []);

  const updateFilter = useCallback((key: string, value: any) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  }, []);

  const removeFilter = useCallback((key: string) => {
    setFilters((prev) => {
      const newFilters = { ...prev };
      delete newFilters[key];
      return newFilters;
    });
  }, []);

  const clearFilters = useCallback(() => {
    setFilters({});
  }, []);

  const updateSort = useCallback(
    (field: keyof T) => {
      if (sortBy === field) {
        setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
      } else {
        setSortBy(field);
        setSortDirection('asc');
      }
    },
    [sortBy]
  );

  const clearSort = useCallback(() => {
    setSortBy(null);
    setSortDirection('asc');
  }, []);

  const reset = useCallback(() => {
    setQuery('');
    setFilters({});
    setSortBy(null);
    setSortDirection('asc');
  }, []);

  return {
    query,
    filters,
    sortBy,
    sortDirection,
    updateQuery,
    updateFilter,
    removeFilter,
    clearFilters,
    updateSort,
    clearSort,
    reset,
    hasActiveFilters: Object.keys(filters).length > 0 || query.length > 0,
    activeFilterCount: Object.keys(filters).length + (query ? 1 : 0),
  };
}

/**
 * Hook for managing selection state (checkboxes, etc.)
 */
export function useSelection<T extends { id: string | number }>() {
  const [selectedIds, setSelectedIds] = useState<Set<string | number>>(
    new Set()
  );

  const selectItem = useCallback((id: string | number) => {
    setSelectedIds((prev) => new Set(prev).add(id));
  }, []);

  const deselectItem = useCallback((id: string | number) => {
    setSelectedIds((prev) => {
      const newSet = new Set(prev);
      newSet.delete(id);
      return newSet;
    });
  }, []);

  const toggleItem = useCallback((id: string | number) => {
    setSelectedIds((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(id)) {
        newSet.delete(id);
      } else {
        newSet.add(id);
      }
      return newSet;
    });
  }, []);

  const selectAll = useCallback((items: T[]) => {
    setSelectedIds(new Set(items.map((item) => item.id)));
  }, []);

  const deselectAll = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const toggleAll = useCallback(
    (items: T[]) => {
      const allSelected = items.every((item) => selectedIds.has(item.id));
      if (allSelected) {
        deselectAll();
      } else {
        selectAll(items);
      }
    },
    [selectedIds, selectAll, deselectAll]
  );

  const isSelected = useCallback(
    (id: string | number) => {
      return selectedIds.has(id);
    },
    [selectedIds]
  );

  const getSelectedItems = useCallback(
    (items: T[]) => {
      return items.filter((item) => selectedIds.has(item.id));
    },
    [selectedIds]
  );

  return {
    selectedIds: Array.from(selectedIds),
    selectedCount: selectedIds.size,
    selectItem,
    deselectItem,
    toggleItem,
    selectAll,
    deselectAll,
    toggleAll,
    isSelected,
    getSelectedItems,
    hasSelection: selectedIds.size > 0,
    isAllSelected: (items: T[]) =>
      items.length > 0 && items.every((item) => selectedIds.has(item.id)),
  };
}
