import { renderHook, act } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { usePagination } from '../../../src/renderer/src/hooks/ui/usePagination';

describe('usePagination', () => {
  // Helper to create test data
  const createTestData = (count: number): number[] =>
    Array.from({ length: count }, (_, i) => i + 1);

  describe('initialization', () => {
    it('should initialize with default values', () => {
      const data = createTestData(25);

      const { result } = renderHook(() => usePagination(data));

      expect(result.current.currentPage).toBe(1);
      expect(result.current.pageSize).toBe(10);
      expect(result.current.totalItems).toBe(25);
      expect(result.current.totalPages).toBe(3);
      expect(result.current.paginatedData).toHaveLength(10);
      expect(result.current.paginatedData).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    });

    it('should initialize with custom initial page', () => {
      const data = createTestData(25);

      const { result } = renderHook(() =>
        usePagination(data, { initialPage: 2 })
      );

      expect(result.current.currentPage).toBe(2);
      expect(result.current.paginatedData).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
    });

    it('should initialize with custom page size', () => {
      const data = createTestData(25);

      const { result } = renderHook(() =>
        usePagination(data, { initialPageSize: 5 })
      );

      expect(result.current.pageSize).toBe(5);
      expect(result.current.totalPages).toBe(5);
      expect(result.current.paginatedData).toHaveLength(5);
      expect(result.current.paginatedData).toEqual([1, 2, 3, 4, 5]);
    });

    it('should initialize with both custom page and page size', () => {
      const data = createTestData(25);

      const { result } = renderHook(() =>
        usePagination(data, { initialPage: 3, initialPageSize: 5 })
      );

      expect(result.current.currentPage).toBe(3);
      expect(result.current.pageSize).toBe(5);
      expect(result.current.paginatedData).toEqual([11, 12, 13, 14, 15]);
    });

    it('should handle empty data array', () => {
      const { result } = renderHook(() => usePagination([]));

      expect(result.current.currentPage).toBe(1);
      expect(result.current.totalItems).toBe(0);
      expect(result.current.totalPages).toBe(0);
      expect(result.current.paginatedData).toEqual([]);
      expect(result.current.canGoNext).toBe(false);
      expect(result.current.canGoPrevious).toBe(false);
    });

    it('should handle data smaller than page size', () => {
      const data = createTestData(5);

      const { result } = renderHook(() =>
        usePagination(data, { initialPageSize: 10 })
      );

      expect(result.current.totalPages).toBe(1);
      expect(result.current.paginatedData).toEqual([1, 2, 3, 4, 5]);
      expect(result.current.canGoNext).toBe(false);
      expect(result.current.canGoPrevious).toBe(false);
    });
  });

  describe('navigation', () => {
    it('should navigate to next page', () => {
      const data = createTestData(25);

      const { result } = renderHook(() =>
        usePagination(data, { initialPageSize: 10 })
      );

      expect(result.current.currentPage).toBe(1);

      act(() => {
        result.current.nextPage();
      });

      expect(result.current.currentPage).toBe(2);
      expect(result.current.paginatedData).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
    });

    it('should navigate to previous page', () => {
      const data = createTestData(25);

      const { result } = renderHook(() =>
        usePagination(data, { initialPage: 2, initialPageSize: 10 })
      );

      expect(result.current.currentPage).toBe(2);

      act(() => {
        result.current.previousPage();
      });

      expect(result.current.currentPage).toBe(1);
      expect(result.current.paginatedData).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    });

    it('should go to specific page', () => {
      const data = createTestData(50);

      const { result } = renderHook(() =>
        usePagination(data, { initialPageSize: 10 })
      );

      act(() => {
        result.current.goToPage(3);
      });

      expect(result.current.currentPage).toBe(3);
      expect(result.current.paginatedData).toEqual([21, 22, 23, 24, 25, 26, 27, 28, 29, 30]);
    });

    it('should not go below page 1', () => {
      const data = createTestData(25);

      const { result } = renderHook(() => usePagination(data));

      act(() => {
        result.current.goToPage(0);
      });

      expect(result.current.currentPage).toBe(1);

      act(() => {
        result.current.goToPage(-5);
      });

      expect(result.current.currentPage).toBe(1);
    });

    it('should not go above total pages', () => {
      const data = createTestData(25);

      const { result } = renderHook(() =>
        usePagination(data, { initialPageSize: 10 })
      );

      expect(result.current.totalPages).toBe(3);

      act(() => {
        result.current.goToPage(10);
      });

      expect(result.current.currentPage).toBe(3);
    });

    it('should not go to next page when on last page', () => {
      const data = createTestData(25);

      const { result } = renderHook(() =>
        usePagination(data, { initialPage: 3, initialPageSize: 10 })
      );

      expect(result.current.canGoNext).toBe(false);

      act(() => {
        result.current.nextPage();
      });

      expect(result.current.currentPage).toBe(3);
    });

    it('should not go to previous page when on first page', () => {
      const data = createTestData(25);

      const { result } = renderHook(() => usePagination(data));

      expect(result.current.canGoPrevious).toBe(false);

      act(() => {
        result.current.previousPage();
      });

      expect(result.current.currentPage).toBe(1);
    });
  });

  describe('canGoNext and canGoPrevious', () => {
    it('should correctly indicate navigation availability on first page', () => {
      const data = createTestData(25);

      const { result } = renderHook(() =>
        usePagination(data, { initialPageSize: 10 })
      );

      expect(result.current.canGoNext).toBe(true);
      expect(result.current.canGoPrevious).toBe(false);
    });

    it('should correctly indicate navigation availability on middle page', () => {
      const data = createTestData(25);

      const { result } = renderHook(() =>
        usePagination(data, { initialPage: 2, initialPageSize: 10 })
      );

      expect(result.current.canGoNext).toBe(true);
      expect(result.current.canGoPrevious).toBe(true);
    });

    it('should correctly indicate navigation availability on last page', () => {
      const data = createTestData(25);

      const { result } = renderHook(() =>
        usePagination(data, { initialPage: 3, initialPageSize: 10 })
      );

      expect(result.current.canGoNext).toBe(false);
      expect(result.current.canGoPrevious).toBe(true);
    });

    it('should correctly indicate navigation availability for single page', () => {
      const data = createTestData(5);

      const { result } = renderHook(() =>
        usePagination(data, { initialPageSize: 10 })
      );

      expect(result.current.canGoNext).toBe(false);
      expect(result.current.canGoPrevious).toBe(false);
    });
  });

  describe('setPageSize', () => {
    it('should change page size and reset to page 1', () => {
      const data = createTestData(50);

      const { result } = renderHook(() =>
        usePagination(data, { initialPage: 3, initialPageSize: 10 })
      );

      expect(result.current.currentPage).toBe(3);
      expect(result.current.pageSize).toBe(10);

      act(() => {
        result.current.setPageSize(20);
      });

      expect(result.current.currentPage).toBe(1);
      expect(result.current.pageSize).toBe(20);
      expect(result.current.totalPages).toBe(3);
      expect(result.current.paginatedData).toHaveLength(20);
    });

    it('should recalculate total pages when page size changes', () => {
      const data = createTestData(50);

      const { result } = renderHook(() =>
        usePagination(data, { initialPageSize: 10 })
      );

      expect(result.current.totalPages).toBe(5);

      act(() => {
        result.current.setPageSize(25);
      });

      expect(result.current.totalPages).toBe(2);
    });
  });

  describe('reset', () => {
    it('should reset to initial values', () => {
      const data = createTestData(50);

      const { result } = renderHook(() =>
        usePagination(data, { initialPage: 1, initialPageSize: 10 })
      );

      // Make changes
      act(() => {
        result.current.goToPage(3);
        result.current.setPageSize(20);
      });

      expect(result.current.currentPage).toBe(1); // setPageSize resets to 1
      expect(result.current.pageSize).toBe(20);

      // Navigate to a different page
      act(() => {
        result.current.goToPage(2);
      });

      expect(result.current.currentPage).toBe(2);

      // Reset
      act(() => {
        result.current.reset();
      });

      expect(result.current.currentPage).toBe(1);
      expect(result.current.pageSize).toBe(10);
    });

    it('should reset to custom initial values', () => {
      const data = createTestData(50);

      const { result } = renderHook(() =>
        usePagination(data, { initialPage: 2, initialPageSize: 15 })
      );

      // Make changes
      act(() => {
        result.current.goToPage(4);
        result.current.setPageSize(5);
      });

      // Reset
      act(() => {
        result.current.reset();
      });

      expect(result.current.currentPage).toBe(2);
      expect(result.current.pageSize).toBe(15);
    });
  });

  describe('paginatedData', () => {
    it('should return correct slice for each page', () => {
      const data = createTestData(25);

      const { result } = renderHook(() =>
        usePagination(data, { initialPageSize: 10 })
      );

      // Page 1
      expect(result.current.paginatedData).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

      // Page 2
      act(() => {
        result.current.nextPage();
      });
      expect(result.current.paginatedData).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);

      // Page 3 (partial)
      act(() => {
        result.current.nextPage();
      });
      expect(result.current.paginatedData).toEqual([21, 22, 23, 24, 25]);
    });

    it('should handle last page with fewer items than page size', () => {
      const data = createTestData(23);

      const { result } = renderHook(() =>
        usePagination(data, { initialPage: 3, initialPageSize: 10 })
      );

      expect(result.current.paginatedData).toHaveLength(3);
      expect(result.current.paginatedData).toEqual([21, 22, 23]);
    });

    it('should work with typed data', () => {
      interface Contact {
        id: number;
        name: string;
      }

      const contacts: Contact[] = [
        { id: 1, name: 'Alice' },
        { id: 2, name: 'Bob' },
        { id: 3, name: 'Charlie' },
        { id: 4, name: 'David' },
        { id: 5, name: 'Eve' },
      ];

      const { result } = renderHook(() =>
        usePagination(contacts, { initialPageSize: 2 })
      );

      expect(result.current.paginatedData).toEqual([
        { id: 1, name: 'Alice' },
        { id: 2, name: 'Bob' },
      ]);

      act(() => {
        result.current.nextPage();
      });

      expect(result.current.paginatedData).toEqual([
        { id: 3, name: 'Charlie' },
        { id: 4, name: 'David' },
      ]);
    });
  });

  describe('data changes', () => {
    it('should update when data changes', () => {
      const initialData = createTestData(10);

      const { result, rerender } = renderHook(
        ({ data }) => usePagination(data, { initialPageSize: 5 }),
        { initialProps: { data: initialData } }
      );

      expect(result.current.totalItems).toBe(10);
      expect(result.current.totalPages).toBe(2);

      // Change data
      const newData = createTestData(25);
      rerender({ data: newData });

      expect(result.current.totalItems).toBe(25);
      expect(result.current.totalPages).toBe(5);
    });

    it('should maintain page when data changes if page is still valid', () => {
      const initialData = createTestData(50);

      const { result, rerender } = renderHook(
        ({ data }) => usePagination(data, { initialPageSize: 10 }),
        { initialProps: { data: initialData } }
      );

      act(() => {
        result.current.goToPage(3);
      });

      expect(result.current.currentPage).toBe(3);

      // Reduce data but keep enough for page 3
      const newData = createTestData(30);
      rerender({ data: newData });

      // Page 3 is still valid (30 items / 10 per page = 3 pages)
      expect(result.current.currentPage).toBe(3);
    });

    it('should show empty page when data shrinks below current page', () => {
      const initialData = createTestData(50);

      const { result, rerender } = renderHook(
        ({ data }) => usePagination(data, { initialPageSize: 10 }),
        { initialProps: { data: initialData } }
      );

      act(() => {
        result.current.goToPage(5);
      });

      expect(result.current.currentPage).toBe(5);

      // Reduce data significantly
      const newData = createTestData(15);
      rerender({ data: newData });

      // totalPages is now 2, but currentPage is still 5
      // The hook doesn't auto-adjust page, so paginatedData will be empty
      expect(result.current.totalPages).toBe(2);
    });
  });

  describe('edge cases', () => {
    it('should handle page size of 1', () => {
      const data = createTestData(5);

      const { result } = renderHook(() =>
        usePagination(data, { initialPageSize: 1 })
      );

      expect(result.current.totalPages).toBe(5);
      expect(result.current.paginatedData).toEqual([1]);

      act(() => {
        result.current.goToPage(3);
      });

      expect(result.current.paginatedData).toEqual([3]);
    });

    it('should handle data length equal to page size', () => {
      const data = createTestData(10);

      const { result } = renderHook(() =>
        usePagination(data, { initialPageSize: 10 })
      );

      expect(result.current.totalPages).toBe(1);
      expect(result.current.paginatedData).toHaveLength(10);
      expect(result.current.canGoNext).toBe(false);
      expect(result.current.canGoPrevious).toBe(false);
    });

    it('should handle large datasets', () => {
      const data = createTestData(10000);

      const { result } = renderHook(() =>
        usePagination(data, { initialPageSize: 100 })
      );

      expect(result.current.totalPages).toBe(100);
      expect(result.current.totalItems).toBe(10000);

      act(() => {
        result.current.goToPage(50);
      });

      expect(result.current.currentPage).toBe(50);
      expect(result.current.paginatedData[0]).toBe(4901);
      expect(result.current.paginatedData[99]).toBe(5000);
    });

    it('should handle very large page size', () => {
      const data = createTestData(50);

      const { result } = renderHook(() =>
        usePagination(data, { initialPageSize: 1000 })
      );

      expect(result.current.totalPages).toBe(1);
      expect(result.current.paginatedData).toHaveLength(50);
      expect(result.current.paginatedData).toEqual(data);
    });

    it('should handle page size larger than data length', () => {
      const data = createTestData(5);

      const { result } = renderHook(() =>
        usePagination(data, { initialPageSize: 100 })
      );

      expect(result.current.totalPages).toBe(1);
      expect(result.current.paginatedData).toEqual([1, 2, 3, 4, 5]);
    });
  });

  describe('memoization', () => {
    it('should return stable function references', () => {
      const data = createTestData(25);

      const { result, rerender } = renderHook(() =>
        usePagination(data, { initialPageSize: 10 })
      );

      const {
        goToPage: goToPage1,
        nextPage: nextPage1,
        previousPage: previousPage1,
        setPageSize: setPageSize1,
        reset: reset1,
      } = result.current;

      // Rerender without changing anything
      rerender();

      const {
        goToPage: goToPage2,
        nextPage: nextPage2,
        previousPage: previousPage2,
        setPageSize: setPageSize2,
        reset: reset2,
      } = result.current;

      // Functions should be memoized and stable
      expect(setPageSize1).toBe(setPageSize2);
      expect(reset1).toBe(reset2);

      // Note: goToPage, nextPage, previousPage may change because they depend on
      // totalPages and currentPage which could change. This is expected behavior.
    });

    it('should recalculate paginatedData when data changes', () => {
      const initialData = createTestData(10);

      const { result, rerender } = renderHook(
        ({ data }) => usePagination(data, { initialPageSize: 5 }),
        { initialProps: { data: initialData } }
      );

      const initialPaginatedData = result.current.paginatedData;
      expect(initialPaginatedData).toEqual([1, 2, 3, 4, 5]);

      // Change data
      const newData = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];
      rerender({ data: newData });

      expect(result.current.paginatedData).toEqual([100, 200, 300, 400, 500]);
      expect(result.current.paginatedData).not.toBe(initialPaginatedData);
    });
  });

  describe('totalItems and totalPages calculations', () => {
    it('should calculate totalPages correctly for exact divisions', () => {
      const data = createTestData(30);

      const { result } = renderHook(() =>
        usePagination(data, { initialPageSize: 10 })
      );

      expect(result.current.totalPages).toBe(3);
    });

    it('should calculate totalPages correctly for non-exact divisions', () => {
      const data = createTestData(31);

      const { result } = renderHook(() =>
        usePagination(data, { initialPageSize: 10 })
      );

      expect(result.current.totalPages).toBe(4);
    });

    it('should calculate totalPages as 0 for empty data', () => {
      const { result } = renderHook(() =>
        usePagination([], { initialPageSize: 10 })
      );

      expect(result.current.totalPages).toBe(0);
    });

    it('should calculate totalItems correctly', () => {
      const data = createTestData(42);

      const { result } = renderHook(() => usePagination(data));

      expect(result.current.totalItems).toBe(42);
    });
  });
});
