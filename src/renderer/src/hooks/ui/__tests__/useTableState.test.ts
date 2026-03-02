// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useTableState, TableEntity } from '../useTableState';

// Test entity type
interface TestEntity extends TableEntity {
  id: string;
  name: string;
  email: string;
  age: number;
  nested?: {
    value: string;
  };
}

describe('useTableState', () => {
  const createTestItems = (count: number): TestEntity[] =>
    Array.from({ length: count }, (_, i) => ({
      id: `id-${i + 1}`,
      name: `Name ${i + 1}`,
      email: `user${i + 1}@example.com`,
      age: 20 + i,
      nested: { value: `nested-${i + 1}` },
    }));

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('initialization', () => {
    it('should initialize with default values', () => {
      const items = createTestItems(5);
      const { result } = renderHook(() => useTableState({ items }));

      expect(result.current.currentPage).toBe(1);
      expect(result.current.itemsPerPage).toBe(25);
      expect(result.current.sortField).toBe('id');
      expect(result.current.sortDirection).toBe('asc');
      expect(result.current.searchValue).toBe('');
      expect(result.current.debouncedSearchValue).toBe('');
      expect(result.current.selectedIds).toEqual([]);
    });

    it('should initialize with custom default values', () => {
      const items = createTestItems(5);
      const { result } = renderHook(() =>
        useTableState({
          items,
          defaultSortField: 'name',
          defaultSortDirection: 'desc',
          defaultItemsPerPage: 10,
        })
      );

      expect(result.current.sortField).toBe('name');
      expect(result.current.sortDirection).toBe('desc');
      expect(result.current.itemsPerPage).toBe(10);
    });
  });

  describe('pagination', () => {
    it('should calculate total pages correctly', () => {
      const items = createTestItems(50);
      const { result } = renderHook(() =>
        useTableState({ items, defaultItemsPerPage: 10 })
      );

      expect(result.current.totalPages).toBe(5);
    });

    it('should handle remainder in total pages', () => {
      const items = createTestItems(53);
      const { result } = renderHook(() =>
        useTableState({ items, defaultItemsPerPage: 10 })
      );

      expect(result.current.totalPages).toBe(6);
    });

    it('should return correct paginated items', () => {
      const items = createTestItems(25);
      const { result } = renderHook(() =>
        useTableState({
          items,
          defaultItemsPerPage: 10,
          defaultSortField: 'name',
        })
      );

      expect(result.current.paginatedItems).toHaveLength(10);
      // Items are sorted by name, so first 10 items in alphabetical order
      expect(result.current.paginatedItems[0].name).toBe('Name 1');
      expect(result.current.paginatedItems[9].name).toBe('Name 18');
    });

    it('should return correct items for second page', () => {
      const items = createTestItems(25);
      const { result } = renderHook(() =>
        useTableState({
          items,
          defaultItemsPerPage: 10,
          defaultSortField: 'name',
        })
      );

      act(() => {
        result.current.setCurrentPage(2);
      });

      expect(result.current.paginatedItems).toHaveLength(10);
      // Name sorting: "Name 1", "Name 10", "Name 11", ..., "Name 18" (first 10)
      // Second page starts at "Name 19", "Name 2", "Name 20", "Name 21", ...
      expect(result.current.paginatedItems[0].name).toBe('Name 19');
    });

    it('should return remaining items on last page', () => {
      const items = createTestItems(25);
      const { result } = renderHook(() =>
        useTableState({
          items,
          defaultItemsPerPage: 10,
          defaultSortField: 'name',
        })
      );

      act(() => {
        result.current.setCurrentPage(3);
      });

      expect(result.current.paginatedItems).toHaveLength(5);
      // Names 1-25 sorted alphabetically:
      // Page 1 (1-10): Name 1, Name 10, Name 11, Name 12, Name 13, Name 14, Name 15, Name 16, Name 17, Name 18
      // Page 2 (11-20): Name 19, Name 2, Name 20, Name 21, Name 22, Name 23, Name 24, Name 25, Name 3, Name 4
      // Page 3 (21-25): Name 5, Name 6, Name 7, Name 8, Name 9
      expect(result.current.paginatedItems[0].name).toBe('Name 5');
    });

    it('should reset to first page when items per page changes', () => {
      const items = createTestItems(50);
      const { result } = renderHook(() =>
        useTableState({ items, defaultItemsPerPage: 10 })
      );

      act(() => {
        result.current.setCurrentPage(3);
      });

      expect(result.current.currentPage).toBe(3);

      act(() => {
        result.current.setItemsPerPage(25);
      });

      expect(result.current.currentPage).toBe(1);
      expect(result.current.itemsPerPage).toBe(25);
    });

    it('should reset to first page when items length changes', () => {
      const initialItems = createTestItems(50);
      const { result, rerender } = renderHook(
        ({ items }) => useTableState({ items, defaultItemsPerPage: 10 }),
        { initialProps: { items: initialItems } }
      );

      act(() => {
        result.current.setCurrentPage(3);
      });

      expect(result.current.currentPage).toBe(3);

      const newItems = createTestItems(20);
      rerender({ items: newItems });

      expect(result.current.currentPage).toBe(1);
    });
  });

  describe('selection', () => {
    it('should toggle row selection', () => {
      const items = createTestItems(5);
      const { result } = renderHook(() => useTableState({ items }));

      act(() => {
        result.current.toggleRowSelection('id-1');
      });

      expect(result.current.selectedIds).toEqual(['id-1']);

      act(() => {
        result.current.toggleRowSelection('id-3');
      });

      expect(result.current.selectedIds).toEqual(['id-1', 'id-3']);

      act(() => {
        result.current.toggleRowSelection('id-1');
      });

      expect(result.current.selectedIds).toEqual(['id-3']);
    });

    it('should select all items', () => {
      const items = createTestItems(5);
      const { result } = renderHook(() => useTableState({ items }));

      act(() => {
        result.current.toggleSelectAll();
      });

      expect(result.current.selectedIds).toHaveLength(5);
      expect(result.current.isAllSelected).toBe(true);
    });

    it('should deselect all when all are selected', () => {
      const items = createTestItems(5);
      const { result } = renderHook(() => useTableState({ items }));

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
      const items = createTestItems(5);
      const { result } = renderHook(() => useTableState({ items }));

      act(() => {
        result.current.toggleRowSelection('id-1');
        result.current.toggleRowSelection('id-2');
      });

      expect(result.current.selectedIds).toHaveLength(2);

      act(() => {
        result.current.clearSelection();
      });

      expect(result.current.selectedIds).toEqual([]);
    });

    it('should report isAllSelected correctly with empty items', () => {
      const { result } = renderHook(() => useTableState({ items: [] }));

      expect(result.current.isAllSelected).toBe(false);
    });
  });

  describe('sorting', () => {
    it('should sort items ascending by default', () => {
      const items: TestEntity[] = [
        { id: '3', name: 'Charlie', email: 'c@test.com', age: 30 },
        { id: '1', name: 'Alice', email: 'a@test.com', age: 25 },
        { id: '2', name: 'Bob', email: 'b@test.com', age: 35 },
      ];

      const { result } = renderHook(() =>
        useTableState({ items, defaultSortField: 'name' })
      );

      expect(result.current.processedItems[0].name).toBe('Alice');
      expect(result.current.processedItems[1].name).toBe('Bob');
      expect(result.current.processedItems[2].name).toBe('Charlie');
    });

    it('should sort items descending', () => {
      const items: TestEntity[] = [
        { id: '1', name: 'Alice', email: 'a@test.com', age: 25 },
        { id: '2', name: 'Bob', email: 'b@test.com', age: 35 },
        { id: '3', name: 'Charlie', email: 'c@test.com', age: 30 },
      ];

      const { result } = renderHook(() =>
        useTableState({
          items,
          defaultSortField: 'name',
          defaultSortDirection: 'desc',
        })
      );

      expect(result.current.processedItems[0].name).toBe('Charlie');
      expect(result.current.processedItems[2].name).toBe('Alice');
    });

    it('should toggle sort direction when clicking same field', () => {
      const items = createTestItems(3);
      const { result } = renderHook(() =>
        useTableState({ items, defaultSortField: 'name' })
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

    it('should reset to ascending when sorting by new field', () => {
      const items = createTestItems(3);
      const { result } = renderHook(() =>
        useTableState({ items, defaultSortField: 'name' })
      );

      act(() => {
        result.current.toggleSort('name'); // Switch to desc
      });

      expect(result.current.sortDirection).toBe('desc');

      act(() => {
        result.current.toggleSort('email'); // Switch to new field
      });

      expect(result.current.sortField).toBe('email');
      expect(result.current.sortDirection).toBe('asc');
    });

    it('should sort numeric fields correctly', () => {
      const items: TestEntity[] = [
        { id: '1', name: 'A', email: 'a@test.com', age: 100 },
        { id: '2', name: 'B', email: 'b@test.com', age: 25 },
        { id: '3', name: 'C', email: 'c@test.com', age: 50 },
      ];

      const { result } = renderHook(() =>
        useTableState({ items, defaultSortField: 'age' })
      );

      expect(result.current.processedItems[0].age).toBe(25);
      expect(result.current.processedItems[1].age).toBe(50);
      expect(result.current.processedItems[2].age).toBe(100);
    });

    it('should handle null values in sorting', () => {
      const items: TestEntity[] = [
        {
          id: '1',
          name: 'Alice',
          email: 'a@test.com',
          age: 25,
          nested: { value: 'zebra' },
        },
        {
          id: '2',
          name: 'Bob',
          email: 'b@test.com',
          age: 35,
          nested: { value: 'apple' },
        },
      ];
      // Replace nested with null to test null sorting
      (items[0] as unknown as Record<string, unknown>).nested = null;

      const { result } = renderHook(() =>
        useTableState({
          items,
          defaultSortField: 'nested.value',
        })
      );

      // Item with null should be sorted to end (ascending)
      // Bob (apple) should come first, Alice (null) should come last
      expect(result.current.processedItems[0].id).toBe('2'); // Bob with 'apple'
      expect(result.current.processedItems[1].id).toBe('1'); // Alice with null
    });

    it('should allow setting sort field and direction directly', () => {
      const items = createTestItems(3);
      const { result } = renderHook(() => useTableState({ items }));

      act(() => {
        result.current.setSortField('email');
        result.current.setSortDirection('desc');
      });

      expect(result.current.sortField).toBe('email');
      expect(result.current.sortDirection).toBe('desc');
    });
  });

  describe('search', () => {
    it('should update search value immediately', () => {
      const items = createTestItems(5);
      const { result } = renderHook(() =>
        useTableState({ items, searchFields: ['name'] })
      );

      act(() => {
        result.current.setSearchValue('test');
      });

      expect(result.current.searchValue).toBe('test');
    });

    it('should debounce search value', () => {
      const items = createTestItems(5);
      const { result } = renderHook(() =>
        useTableState({
          items,
          searchFields: ['name'],
          searchDebounceMs: 250,
        })
      );

      act(() => {
        result.current.setSearchValue('test');
      });

      expect(result.current.searchValue).toBe('test');
      expect(result.current.debouncedSearchValue).toBe('');

      act(() => {
        vi.advanceTimersByTime(250);
      });

      expect(result.current.debouncedSearchValue).toBe('test');
    });

    it('should filter items by search value', () => {
      const items: TestEntity[] = [
        { id: 'a1', name: 'Alice Smith', email: 'alice@test.com', age: 25 },
        { id: 'b2', name: 'Bob Jones', email: 'bob@test.com', age: 35 },
        { id: 'c3', name: 'Charlie Smith', email: 'charlie@test.com', age: 30 },
      ];

      const { result } = renderHook(() =>
        useTableState({
          items,
          searchFields: ['name'],
          defaultSortField: 'name',
        })
      );

      act(() => {
        result.current.setSearchValue('Smith');
      });

      // Advance timers in separate act to let the effect run
      act(() => {
        vi.advanceTimersByTime(250);
      });

      expect(result.current.processedItems).toHaveLength(2);
      expect(result.current.processedItems[0].name).toBe('Alice Smith');
      expect(result.current.processedItems[1].name).toBe('Charlie Smith');
    });

    it('should search case-insensitively', () => {
      const items: TestEntity[] = [
        { id: 'a1', name: 'Alice', email: 'notmatching@test.com', age: 25 },
        { id: 'b2', name: 'Bob', email: 'notmatching@test.com', age: 35 },
      ];

      const { result } = renderHook(() =>
        useTableState({
          items,
          searchFields: ['name'],
        })
      );

      act(() => {
        result.current.setSearchValue('ALICE');
      });

      // Advance timers in separate act to let the effect run
      act(() => {
        vi.advanceTimersByTime(250);
      });

      expect(result.current.processedItems).toHaveLength(1);
      expect(result.current.processedItems[0].name).toBe('Alice');
    });

    it('should search across multiple fields', () => {
      const items: TestEntity[] = [
        { id: 'a1', name: 'Alice', email: 'alice@company.com', age: 25 },
        { id: 'b2', name: 'Bob', email: 'bob@test.com', age: 35 },
        { id: 'c3', name: 'Charlie', email: 'charlie@company.com', age: 30 },
      ];

      const { result } = renderHook(() =>
        useTableState({
          items,
          searchFields: ['name', 'email'],
        })
      );

      act(() => {
        result.current.setSearchValue('company');
      });

      // Advance timers in separate act to let the effect run
      act(() => {
        vi.advanceTimersByTime(250);
      });

      expect(result.current.processedItems).toHaveLength(2);
    });

    it('should not filter when no search fields provided', () => {
      const items = createTestItems(5);
      const { result } = renderHook(() =>
        useTableState({
          items,
          searchFields: [],
        })
      );

      act(() => {
        result.current.setSearchValue('test');
        vi.advanceTimersByTime(250);
      });

      expect(result.current.processedItems).toHaveLength(5);
    });

    it('should clear debounce timeout on unmount', () => {
      const items = createTestItems(5);
      const { result, unmount } = renderHook(() =>
        useTableState({
          items,
          searchFields: ['name'],
        })
      );

      act(() => {
        result.current.setSearchValue('test');
      });

      unmount();

      // Should not throw - cleanup should handle timeout
      act(() => {
        vi.advanceTimersByTime(500);
      });
    });
  });

  describe('field accessor', () => {
    it('should access nested properties using dot notation', () => {
      const items: TestEntity[] = [
        {
          id: '1',
          name: 'A',
          email: 'a@test.com',
          age: 25,
          nested: { value: 'zebra' },
        },
        {
          id: '2',
          name: 'B',
          email: 'b@test.com',
          age: 35,
          nested: { value: 'apple' },
        },
        {
          id: '3',
          name: 'C',
          email: 'c@test.com',
          age: 30,
          nested: { value: 'mango' },
        },
      ];

      const { result } = renderHook(() =>
        useTableState({
          items,
          defaultSortField: 'nested.value',
        })
      );

      expect(result.current.processedItems[0].nested?.value).toBe('apple');
      expect(result.current.processedItems[1].nested?.value).toBe('mango');
      expect(result.current.processedItems[2].nested?.value).toBe('zebra');
    });

    it('should use custom field accessor when provided', () => {
      const items = createTestItems(3);

      const customAccessor = vi.fn(
        (item: TestEntity, field: string): string | number | null => {
          if (field === 'customField') {
            return item.name.toUpperCase();
          }
          return item[field] as string | number | null;
        }
      );

      const { result } = renderHook(() =>
        useTableState({
          items,
          getFieldValue: customAccessor,
          defaultSortField: 'customField',
        })
      );

      expect(customAccessor).toHaveBeenCalled();
      expect(result.current.processedItems).toHaveLength(3);
    });
  });

  describe('processedItems', () => {
    it('should apply search, then sort', () => {
      const items: TestEntity[] = [
        { id: 'z1', name: 'Zebra Corp', email: 'z@test.com', age: 25 },
        { id: 'a2', name: 'Apple Inc', email: 'a@test.com', age: 35 },
        { id: 'b3', name: 'Banana Ltd', email: 'b@test.com', age: 30 },
        { id: 'o4', name: 'Other Co', email: 'o@test.com', age: 40 },
      ];

      const { result } = renderHook(() =>
        useTableState({
          items,
          defaultSortField: 'name',
          searchFields: ['name'],
        })
      );

      // Search for items containing "Corp"
      act(() => {
        result.current.setSearchValue('Corp');
      });

      // Advance timers in separate act to let the effect run
      act(() => {
        vi.advanceTimersByTime(250);
      });

      // Should filter and then sort remaining items
      const names = result.current.processedItems.map((item) => item.name);
      expect(names).toContain('Zebra Corp');
      expect(names).not.toContain('Apple Inc');
      expect(names).not.toContain('Banana Ltd');
      expect(names).not.toContain('Other Co');

      // Only Zebra Corp should match "Corp"
      expect(result.current.processedItems).toHaveLength(1);
      expect(result.current.processedItems[0].name).toBe('Zebra Corp');
    });

    it('should maintain data consistency when inputs unchanged', () => {
      const items = createTestItems(5);
      const { result, rerender } = renderHook(
        ({ items: hookItems }) => useTableState({ items: hookItems }),
        { initialProps: { items } }
      );

      const firstProcessed = result.current.processedItems;
      // Rerender with same items reference
      rerender({ items });
      const secondProcessed = result.current.processedItems;

      // Data should remain consistent even if reference changes due to React rerender behavior
      expect(firstProcessed).toStrictEqual(secondProcessed);
      expect(firstProcessed).toHaveLength(secondProcessed.length);
      expect(firstProcessed.map((i) => i.id)).toEqual(
        secondProcessed.map((i) => i.id)
      );
    });
  });

  describe('edge cases', () => {
    it('should handle empty items array', () => {
      const { result } = renderHook(() => useTableState({ items: [] }));

      expect(result.current.processedItems).toEqual([]);
      expect(result.current.paginatedItems).toEqual([]);
      expect(result.current.totalPages).toBe(0);
      expect(result.current.isAllSelected).toBe(false);
    });

    it('should handle single item', () => {
      const items = createTestItems(1);
      const { result } = renderHook(() => useTableState({ items }));

      expect(result.current.processedItems).toHaveLength(1);
      expect(result.current.totalPages).toBe(1);
    });

    it('should handle items with missing fields', () => {
      const items: TestEntity[] = [
        { id: '1', name: 'Test', email: 'test@test.com', age: 25 },
        { id: '2', name: '', email: '', age: 0 },
      ];

      const { result } = renderHook(() =>
        useTableState({
          items,
          defaultSortField: 'name',
        })
      );

      // Should not throw
      expect(result.current.processedItems).toHaveLength(2);
    });
  });
});
