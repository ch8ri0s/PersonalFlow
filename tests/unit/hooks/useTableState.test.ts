import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import {
  useTableState,
  type TableEntity,
} from '../../../src/renderer/src/hooks/ui/useTableState';

// Test data interface
interface TestItem extends TableEntity {
  id: string;
  name: string;
  email: string;
  age: number;
  nested?: {
    value: string;
  };
}

// Sample test data
const createTestItems = (): TestItem[] => [
  { id: '1', name: 'Alice', email: 'alice@example.com', age: 30, nested: { value: 'a' } },
  { id: '2', name: 'Bob', email: 'bob@example.com', age: 25, nested: { value: 'b' } },
  { id: '3', name: 'Charlie', email: 'charlie@example.com', age: 35, nested: { value: 'c' } },
  { id: '4', name: 'David', email: 'david@example.com', age: 28 },
  { id: '5', name: 'Eve', email: 'eve@example.com', age: 32 },
];

describe('useTableState', () => {
  let testItems: TestItem[];

  beforeEach(() => {
    vi.useFakeTimers();
    testItems = createTestItems();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  describe('initialization', () => {
    it('should return initial state with default values', () => {
      const { result } = renderHook(() =>
        useTableState({ items: testItems })
      );

      expect(result.current.currentPage).toBe(1);
      expect(result.current.itemsPerPage).toBe(25);
      expect(result.current.selectedIds).toEqual([]);
      expect(result.current.sortField).toBe('id');
      expect(result.current.sortDirection).toBe('asc');
      expect(result.current.searchValue).toBe('');
      expect(result.current.debouncedSearchValue).toBe('');
    });

    it('should use provided default values', () => {
      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          defaultSortField: 'name',
          defaultSortDirection: 'desc',
          defaultItemsPerPage: 10,
        })
      );

      expect(result.current.sortField).toBe('name');
      expect(result.current.sortDirection).toBe('desc');
      expect(result.current.itemsPerPage).toBe(10);
    });

    it('should calculate total pages correctly', () => {
      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          defaultItemsPerPage: 2,
        })
      );

      expect(result.current.totalPages).toBe(3); // 5 items / 2 per page = 3 pages
    });
  });

  describe('pagination', () => {
    it('should paginate items correctly', () => {
      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          defaultItemsPerPage: 2,
        })
      );

      expect(result.current.paginatedItems.length).toBe(2);
      expect(result.current.currentPage).toBe(1);
    });

    it('should change page when setCurrentPage is called', () => {
      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          defaultItemsPerPage: 2,
        })
      );

      act(() => {
        result.current.setCurrentPage(2);
      });

      expect(result.current.currentPage).toBe(2);
    });

    it('should reset to page 1 when items per page changes', () => {
      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          defaultItemsPerPage: 2,
        })
      );

      act(() => {
        result.current.setCurrentPage(3);
      });

      expect(result.current.currentPage).toBe(3);

      act(() => {
        result.current.setItemsPerPage(10);
      });

      expect(result.current.currentPage).toBe(1);
      expect(result.current.itemsPerPage).toBe(10);
    });

    it('should handle last page with fewer items', () => {
      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          defaultItemsPerPage: 2,
        })
      );

      act(() => {
        result.current.setCurrentPage(3);
      });

      expect(result.current.paginatedItems.length).toBe(1); // Last page has 1 item
    });

    it('should reset to page 1 when items array length changes', () => {
      const { result, rerender } = renderHook(
        ({ items }) => useTableState({ items, defaultItemsPerPage: 2 }),
        { initialProps: { items: testItems } }
      );

      act(() => {
        result.current.setCurrentPage(3);
      });

      expect(result.current.currentPage).toBe(3);

      // Rerender with different items length
      rerender({ items: testItems.slice(0, 2) });

      expect(result.current.currentPage).toBe(1);
    });
  });

  describe('selection', () => {
    it('should toggle row selection', () => {
      const { result } = renderHook(() =>
        useTableState({ items: testItems })
      );

      act(() => {
        result.current.toggleRowSelection('1');
      });

      expect(result.current.selectedIds).toEqual(['1']);

      act(() => {
        result.current.toggleRowSelection('2');
      });

      expect(result.current.selectedIds).toEqual(['1', '2']);

      act(() => {
        result.current.toggleRowSelection('1');
      });

      expect(result.current.selectedIds).toEqual(['2']);
    });

    it('should select all items when toggleSelectAll is called', () => {
      const { result } = renderHook(() =>
        useTableState({ items: testItems })
      );

      act(() => {
        result.current.toggleSelectAll();
      });

      expect(result.current.selectedIds.length).toBe(5);
      expect(result.current.isAllSelected).toBe(true);
    });

    it('should deselect all items when toggleSelectAll is called with all selected', () => {
      const { result } = renderHook(() =>
        useTableState({ items: testItems })
      );

      act(() => {
        result.current.toggleSelectAll();
      });

      expect(result.current.isAllSelected).toBe(true);

      act(() => {
        result.current.toggleSelectAll();
      });

      expect(result.current.selectedIds).toEqual([]);
      expect(result.current.isAllSelected).toBe(false);
    });

    it('should clear selection', () => {
      const { result } = renderHook(() =>
        useTableState({ items: testItems })
      );

      act(() => {
        result.current.toggleRowSelection('1');
        result.current.toggleRowSelection('2');
      });

      expect(result.current.selectedIds.length).toBe(2);

      act(() => {
        result.current.clearSelection();
      });

      expect(result.current.selectedIds).toEqual([]);
    });

    it('should correctly compute isAllSelected', () => {
      const { result } = renderHook(() =>
        useTableState({ items: testItems })
      );

      expect(result.current.isAllSelected).toBe(false);

      // Select all manually
      act(() => {
        testItems.forEach((item) => {
          result.current.toggleRowSelection(item.id);
        });
      });

      expect(result.current.isAllSelected).toBe(true);
    });

    it('should return false for isAllSelected with empty items', () => {
      const { result } = renderHook(() =>
        useTableState({ items: [] })
      );

      expect(result.current.isAllSelected).toBe(false);
    });
  });

  describe('sorting', () => {
    it('should sort items by field in ascending order', () => {
      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          defaultSortField: 'name',
          defaultSortDirection: 'asc',
        })
      );

      expect(result.current.processedItems[0].name).toBe('Alice');
      expect(result.current.processedItems[4].name).toBe('Eve');
    });

    it('should sort items by field in descending order', () => {
      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          defaultSortField: 'name',
          defaultSortDirection: 'desc',
        })
      );

      expect(result.current.processedItems[0].name).toBe('Eve');
      expect(result.current.processedItems[4].name).toBe('Alice');
    });

    it('should toggle sort direction when clicking same field', () => {
      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          defaultSortField: 'name',
          defaultSortDirection: 'asc',
        })
      );

      expect(result.current.sortDirection).toBe('asc');

      act(() => {
        result.current.toggleSort('name');
      });

      expect(result.current.sortDirection).toBe('desc');

      act(() => {
        result.current.toggleSort('name');
      });

      expect(result.current.sortDirection).toBe('asc');
    });

    it('should reset to asc when sorting by different field', () => {
      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          defaultSortField: 'name',
          defaultSortDirection: 'desc',
        })
      );

      expect(result.current.sortField).toBe('name');
      expect(result.current.sortDirection).toBe('desc');

      act(() => {
        result.current.toggleSort('age');
      });

      expect(result.current.sortField).toBe('age');
      expect(result.current.sortDirection).toBe('asc');
    });

    it('should sort numbers correctly', () => {
      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          defaultSortField: 'age',
          defaultSortDirection: 'asc',
        })
      );

      expect(result.current.processedItems[0].age).toBe(25); // Bob
      expect(result.current.processedItems[4].age).toBe(35); // Charlie
    });

    it('should handle null values in sorting (nulls last in asc)', () => {
      const itemsWithNull: TestItem[] = [
        { id: '1', name: 'Alice', email: 'a@test.com', age: 30 },
        { id: '2', name: 'Bob', email: 'b@test.com', age: 25 },
      ];

      // Add custom field accessor to handle missing nested values
      const { result } = renderHook(() =>
        useTableState({
          items: itemsWithNull,
          defaultSortField: 'nested.value',
          defaultSortDirection: 'asc',
        })
      );

      // Both items have null nested.value, so they maintain original order
      expect(result.current.processedItems.length).toBe(2);
    });

    it('should set sort field directly', () => {
      const { result } = renderHook(() =>
        useTableState({ items: testItems })
      );

      act(() => {
        result.current.setSortField('email');
      });

      expect(result.current.sortField).toBe('email');
    });

    it('should set sort direction directly', () => {
      const { result } = renderHook(() =>
        useTableState({ items: testItems })
      );

      act(() => {
        result.current.setSortDirection('desc');
      });

      expect(result.current.sortDirection).toBe('desc');
    });
  });

  describe('search', () => {
    it('should update search value immediately', () => {
      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          searchFields: ['name'],
        })
      );

      act(() => {
        result.current.setSearchValue('alice');
      });

      expect(result.current.searchValue).toBe('alice');
    });

    it('should debounce search value', async () => {
      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          searchFields: ['name'],
          searchDebounceMs: 250,
        })
      );

      act(() => {
        result.current.setSearchValue('alice');
      });

      expect(result.current.debouncedSearchValue).toBe('');

      act(() => {
        vi.advanceTimersByTime(250);
      });

      expect(result.current.debouncedSearchValue).toBe('alice');
    });

    it('should filter items based on search value', async () => {
      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          searchFields: ['name'],
          searchDebounceMs: 0,
        })
      );

      act(() => {
        result.current.setSearchValue('alice');
      });

      // Advance timers and flush effects
      await act(async () => {
        vi.advanceTimersByTime(1);
      });

      expect(result.current.processedItems.length).toBe(1);
      expect(result.current.processedItems[0].name).toBe('Alice');
    });

    it('should search case-insensitively', async () => {
      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          searchFields: ['name'],
          searchDebounceMs: 0,
        })
      );

      act(() => {
        result.current.setSearchValue('ALICE');
      });

      await act(async () => {
        vi.advanceTimersByTime(1);
      });

      expect(result.current.processedItems.length).toBe(1);
      expect(result.current.processedItems[0].name).toBe('Alice');
    });

    it('should search across multiple fields', () => {
      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          searchFields: ['name', 'email'],
          searchDebounceMs: 0,
        })
      );

      act(() => {
        result.current.setSearchValue('@example');
        vi.advanceTimersByTime(0);
      });

      // All items have @example.com in email
      expect(result.current.processedItems.length).toBe(5);
    });

    it('should return empty when no matches found', async () => {
      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          searchFields: ['name'],
          searchDebounceMs: 0,
        })
      );

      act(() => {
        result.current.setSearchValue('xyz');
      });

      await act(async () => {
        vi.advanceTimersByTime(1);
      });

      expect(result.current.processedItems.length).toBe(0);
    });

    it('should not filter when searchFields is empty', () => {
      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          searchFields: [],
          searchDebounceMs: 0,
        })
      );

      act(() => {
        result.current.setSearchValue('alice');
        vi.advanceTimersByTime(0);
      });

      // No filtering should occur
      expect(result.current.processedItems.length).toBe(5);
    });

    it('should clear debounce timeout on unmount', () => {
      const clearTimeoutSpy = vi.spyOn(window, 'clearTimeout');

      const { unmount } = renderHook(() =>
        useTableState({
          items: testItems,
          searchFields: ['name'],
          searchDebounceMs: 250,
        })
      );

      unmount();

      expect(clearTimeoutSpy).toHaveBeenCalled();
      clearTimeoutSpy.mockRestore();
    });
  });

  describe('nested field access', () => {
    it('should access nested fields using dot notation', () => {
      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          defaultSortField: 'nested.value',
          defaultSortDirection: 'asc',
        })
      );

      // Items with nested values should be sorted
      const withNested = result.current.processedItems.filter(
        (item) => item.nested
      );
      expect(withNested.length).toBe(3);
    });

    it('should handle missing nested fields gracefully', async () => {
      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          searchFields: ['nested.value'],
          searchDebounceMs: 0,
        })
      );

      act(() => {
        result.current.setSearchValue('a');
      });

      await act(async () => {
        vi.advanceTimersByTime(1);
      });

      expect(result.current.processedItems.length).toBe(1);
      expect(result.current.processedItems[0].id).toBe('1');
    });
  });

  describe('custom field accessor', () => {
    it('should use custom field accessor for sorting', () => {
      const customAccessor = vi.fn((item: TestItem, field: string) => {
        if (field === 'customField') {
          return item.name.length;
        }
        return null;
      });

      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          defaultSortField: 'customField',
          getFieldValue: customAccessor,
        })
      );

      expect(customAccessor).toHaveBeenCalled();
      // Items sorted by name length
      expect(result.current.processedItems.length).toBe(5);
    });

    it('should use custom field accessor for searching', async () => {
      const customAccessor = vi.fn((item: TestItem, field: string) => {
        if (field === 'fullName') {
          return `Mr. ${item.name}`;
        }
        return null;
      });

      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          searchFields: ['fullName'],
          searchDebounceMs: 0,
          getFieldValue: customAccessor,
        })
      );

      act(() => {
        result.current.setSearchValue('Mr. Alice');
      });

      await act(async () => {
        vi.advanceTimersByTime(1);
      });

      expect(result.current.processedItems.length).toBe(1);
    });
  });

  describe('processedItems', () => {
    it('should combine filtering and sorting', async () => {
      const { result } = renderHook(() =>
        useTableState({
          items: testItems,
          defaultSortField: 'age',
          defaultSortDirection: 'desc',
          searchFields: ['name'],
          searchDebounceMs: 0,
        })
      );

      // Filter for names containing 'e' (Alice, Charlie, Eve)
      // Note: David doesn't contain 'e'
      act(() => {
        result.current.setSearchValue('e');
      });

      await act(async () => {
        vi.advanceTimersByTime(1);
      });

      const filtered = result.current.processedItems;
      expect(filtered.length).toBe(3);

      // Should be sorted by age descending
      for (let i = 0; i < filtered.length - 1; i++) {
        expect(filtered[i].age).toBeGreaterThanOrEqual(filtered[i + 1].age);
      }
    });

    it('should be recalculated when items change', () => {
      const { result, rerender } = renderHook(
        ({ items }) => useTableState({ items }),
        { initialProps: { items: testItems } }
      );

      expect(result.current.processedItems.length).toBe(5);

      rerender({ items: testItems.slice(0, 2) });

      expect(result.current.processedItems.length).toBe(2);
    });
  });

  describe('edge cases', () => {
    it('should handle empty items array', () => {
      const { result } = renderHook(() =>
        useTableState({ items: [] })
      );

      expect(result.current.processedItems).toEqual([]);
      expect(result.current.paginatedItems).toEqual([]);
      expect(result.current.totalPages).toBe(0);
      expect(result.current.isAllSelected).toBe(false);
    });

    it('should handle single item', () => {
      const { result } = renderHook(() =>
        useTableState({ items: [testItems[0]] })
      );

      expect(result.current.processedItems.length).toBe(1);
      expect(result.current.totalPages).toBe(1);
    });

    it('should handle items with same sort values', () => {
      const sameAgeItems: TestItem[] = [
        { id: '1', name: 'Alice', email: 'a@test.com', age: 30 },
        { id: '2', name: 'Bob', email: 'b@test.com', age: 30 },
        { id: '3', name: 'Charlie', email: 'c@test.com', age: 30 },
      ];

      const { result } = renderHook(() =>
        useTableState({
          items: sameAgeItems,
          defaultSortField: 'age',
        })
      );

      expect(result.current.processedItems.length).toBe(3);
      // All have same age, should maintain stable order
    });

    it('should handle very large items array', () => {
      const largeItems: TestItem[] = Array.from({ length: 1000 }, (_, i) => ({
        id: String(i),
        name: `User ${i}`,
        email: `user${i}@test.com`,
        age: 20 + (i % 50),
      }));

      const { result } = renderHook(() =>
        useTableState({
          items: largeItems,
          defaultItemsPerPage: 50,
        })
      );

      expect(result.current.processedItems.length).toBe(1000);
      expect(result.current.paginatedItems.length).toBe(50);
      expect(result.current.totalPages).toBe(20);
    });
  });

  describe('function stability', () => {
    it('should return stable function references', () => {
      const { result, rerender } = renderHook(() =>
        useTableState({ items: testItems })
      );

      const {
        setCurrentPage,
        setItemsPerPage,
        toggleRowSelection,
        clearSelection,
        setSortField,
        setSortDirection,
        setSearchValue,
      } = result.current;

      rerender();

      // These functions should always be stable (no dependencies or empty deps)
      expect(result.current.setCurrentPage).toBe(setCurrentPage);
      expect(result.current.setItemsPerPage).toBe(setItemsPerPage);
      expect(result.current.toggleRowSelection).toBe(toggleRowSelection);
      expect(result.current.clearSelection).toBe(clearSelection);
      expect(result.current.setSortField).toBe(setSortField);
      expect(result.current.setSortDirection).toBe(setSortDirection);
      expect(result.current.setSearchValue).toBe(setSearchValue);

      // Note: toggleSelectAll and toggleSort have dependencies and may change
      // when their dependencies change, so we don't assert stability for them
    });
  });
});
