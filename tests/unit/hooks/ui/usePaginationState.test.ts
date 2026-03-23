// @vitest-environment happy-dom
// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePaginationState } from '../../../../src/renderer/src/ui/VirtualizedDataTable/hooks/usePaginationState';

// Minimal Row mock matching TanStack Row<TData> shape
function makeRows<T>(count: number): any[] {
  return Array.from({ length: count }, (_, i) => ({
    id: String(i),
    index: i,
    original: { id: String(i) },
    getVisibleCells: () => [],
  }));
}

describe('usePaginationState', () => {
  const defaultProps = {
    rows: makeRows(100),
    currentPageSize: 20,
    virtualized: false,
    pagination: true,
  };

  describe('client-side mode (no serverRowCount)', () => {
    it('should initialize with page 0 and correct page data', () => {
      const { result } = renderHook(() => usePaginationState(defaultProps));

      expect(result.current.paginationState.pageIndex).toBe(0);
      expect(result.current.paginationState.pageSize).toBe(20);
      expect(result.current.currentPageData).toHaveLength(20);
      expect(result.current.totalPages).toBe(5);
      expect(result.current.totalRows).toBe(100);
    });

    it('should slice rows for current page', () => {
      const { result } = renderHook(() => usePaginationState(defaultProps));

      // First page: rows 0-19
      expect(result.current.currentPageData[0].id).toBe('0');
      expect(result.current.currentPageData[19].id).toBe('19');
    });

    it('should navigate to next page', () => {
      const { result } = renderHook(() => usePaginationState(defaultProps));

      act(() => result.current.goToNextPage());

      expect(result.current.paginationState.pageIndex).toBe(1);
      expect(result.current.currentPageData[0].id).toBe('20');
    });

    it('should navigate to last page', () => {
      const { result } = renderHook(() => usePaginationState(defaultProps));

      act(() => result.current.goToLastPage());

      expect(result.current.paginationState.pageIndex).toBe(4);
    });

    it('should navigate to first page', () => {
      const { result } = renderHook(() => usePaginationState(defaultProps));

      act(() => result.current.goToLastPage());
      act(() => result.current.goToFirstPage());

      expect(result.current.paginationState.pageIndex).toBe(0);
    });

    it('should not go below page 0', () => {
      const { result } = renderHook(() => usePaginationState(defaultProps));

      act(() => result.current.goToPreviousPage());

      expect(result.current.paginationState.pageIndex).toBe(0);
    });

    it('should not go beyond last page', () => {
      const { result } = renderHook(() => usePaginationState(defaultProps));

      act(() => result.current.goToLastPage());
      act(() => result.current.goToNextPage());

      expect(result.current.paginationState.pageIndex).toBe(4);
    });

    it('should reset to page 0 when page size changes', () => {
      const { result, rerender } = renderHook(
        (props) => usePaginationState(props),
        { initialProps: defaultProps }
      );

      act(() => result.current.goToNextPage());
      expect(result.current.paginationState.pageIndex).toBe(1);

      rerender({ ...defaultProps, currentPageSize: 50 });

      expect(result.current.paginationState.pageIndex).toBe(0);
      expect(result.current.totalPages).toBe(2);
    });

    it('should return all rows when virtualized is true', () => {
      const { result } = renderHook(() =>
        usePaginationState({ ...defaultProps, virtualized: true })
      );

      expect(result.current.currentPageData).toHaveLength(100);
    });

    it('should return all rows when pagination is false', () => {
      const { result } = renderHook(() =>
        usePaginationState({ ...defaultProps, pagination: false })
      );

      expect(result.current.currentPageData).toHaveLength(100);
    });
  });

  describe('server-side mode (with serverRowCount)', () => {
    let mockOnChange: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      mockOnChange = vi.fn();
    });

    const serverProps = {
      rows: makeRows(20), // Server returns exactly one page
      currentPageSize: 20,
      virtualized: false,
      pagination: true,
      serverRowCount: 4435,
      serverPagination: { pageIndex: 0, pageSize: 20 },
      onServerPaginationChange: undefined as any,
    };

    it('should compute totalPages from serverRowCount', () => {
      const { result } = renderHook(() =>
        usePaginationState({
          ...serverProps,
          onServerPaginationChange: mockOnChange,
        })
      );

      expect(result.current.totalPages).toBe(222); // ceil(4435/20)
      expect(result.current.totalRows).toBe(4435);
    });

    it('should not slice rows in server-side mode', () => {
      const { result } = renderHook(() =>
        usePaginationState({
          ...serverProps,
          onServerPaginationChange: mockOnChange,
        })
      );

      // All 20 rows returned as-is (they ARE the page)
      expect(result.current.currentPageData).toHaveLength(20);
    });

    it('should use serverPagination as active state', () => {
      const { result } = renderHook(() =>
        usePaginationState({
          ...serverProps,
          serverPagination: { pageIndex: 3, pageSize: 20 },
          onServerPaginationChange: mockOnChange,
        })
      );

      expect(result.current.paginationState.pageIndex).toBe(3);
    });

    it('should call onServerPaginationChange on goToNextPage', () => {
      const { result } = renderHook(() =>
        usePaginationState({
          ...serverProps,
          serverPagination: { pageIndex: 0, pageSize: 20 },
          onServerPaginationChange: mockOnChange,
        })
      );

      // Clear the initial call from useEffect (page size sync)
      mockOnChange.mockClear();

      act(() => result.current.goToNextPage());

      expect(mockOnChange).toHaveBeenCalledWith({
        pageIndex: 1,
        pageSize: 20,
      });
    });

    it('should call onServerPaginationChange on goToLastPage', () => {
      const { result } = renderHook(() =>
        usePaginationState({
          ...serverProps,
          serverPagination: { pageIndex: 0, pageSize: 20 },
          onServerPaginationChange: mockOnChange,
        })
      );

      mockOnChange.mockClear();

      act(() => result.current.goToLastPage());

      expect(mockOnChange).toHaveBeenCalledWith({
        pageIndex: 221,
        pageSize: 20,
      });
    });

    it('should call onServerPaginationChange on goToFirstPage', () => {
      const { result } = renderHook(() =>
        usePaginationState({
          ...serverProps,
          serverPagination: { pageIndex: 5, pageSize: 20 },
          onServerPaginationChange: mockOnChange,
        })
      );

      mockOnChange.mockClear();

      act(() => result.current.goToFirstPage());

      expect(mockOnChange).toHaveBeenCalledWith({
        pageIndex: 0,
        pageSize: 20,
      });
    });

    it('should propagate page size change to server callback', () => {
      const { rerender } = renderHook((props) => usePaginationState(props), {
        initialProps: {
          ...serverProps,
          onServerPaginationChange: mockOnChange,
        },
      });

      mockOnChange.mockClear();

      rerender({
        ...serverProps,
        currentPageSize: 50,
        onServerPaginationChange: mockOnChange,
      });

      expect(mockOnChange).toHaveBeenCalledWith({
        pageIndex: 0,
        pageSize: 50,
      });
    });

    it('should not re-fire effect when onServerPaginationChange reference changes', () => {
      const firstCallback = vi.fn();
      const secondCallback = vi.fn();

      const { rerender } = renderHook((props) => usePaginationState(props), {
        initialProps: {
          ...serverProps,
          onServerPaginationChange: firstCallback,
        },
      });

      // Initial effect fires with first callback
      expect(firstCallback).toHaveBeenCalledTimes(1);

      // Rerender with new callback reference but same pageSize — should NOT re-fire
      rerender({
        ...serverProps,
        onServerPaginationChange: secondCallback,
      });

      // Second callback should NOT have been called (ref stabilization)
      expect(secondCallback).toHaveBeenCalledTimes(0);
    });
  });

  describe('edge cases', () => {
    it('should handle zero page size gracefully', () => {
      const { result } = renderHook(() =>
        usePaginationState({
          ...defaultProps,
          currentPageSize: 0,
        })
      );

      // Should not be Infinity
      expect(result.current.totalPages).toBe(100); // ceil(100/1)
      expect(Number.isFinite(result.current.totalPages)).toBe(true);
    });

    it('should handle empty rows', () => {
      const { result } = renderHook(() =>
        usePaginationState({
          ...defaultProps,
          rows: [],
        })
      );

      expect(result.current.totalPages).toBe(0);
      expect(result.current.totalRows).toBe(0);
      expect(result.current.currentPageData).toHaveLength(0);
    });

    it('should handle server-side with zero total', () => {
      const mockOnChange = vi.fn();
      const { result } = renderHook(() =>
        usePaginationState({
          rows: [],
          currentPageSize: 20,
          virtualized: false,
          pagination: true,
          serverRowCount: 0,
          serverPagination: { pageIndex: 0, pageSize: 20 },
          onServerPaginationChange: mockOnChange,
        })
      );

      expect(result.current.totalPages).toBe(0);
      expect(result.current.totalRows).toBe(0);
    });

    it('should use latest totalPages in navigation after serverRowCount changes', () => {
      const mockOnChange = vi.fn();

      const { result, rerender } = renderHook(
        (props) => usePaginationState(props),
        {
          initialProps: {
            rows: makeRows(20),
            currentPageSize: 20,
            virtualized: false,
            pagination: true,
            serverRowCount: 100,
            serverPagination: { pageIndex: 0, pageSize: 20 },
            onServerPaginationChange: mockOnChange,
          },
        }
      );

      expect(result.current.totalPages).toBe(5);

      // Server count drops (e.g., after delete)
      rerender({
        rows: makeRows(20),
        currentPageSize: 20,
        virtualized: false,
        pagination: true,
        serverRowCount: 40,
        serverPagination: { pageIndex: 0, pageSize: 20 },
        onServerPaginationChange: mockOnChange,
      });

      expect(result.current.totalPages).toBe(2);

      mockOnChange.mockClear();

      // goToLastPage should use the new totalPages (2), not the old one (5)
      act(() => result.current.goToLastPage());

      expect(mockOnChange).toHaveBeenCalledWith({
        pageIndex: 1, // 0-indexed, page 2 of 2
        pageSize: 20,
      });
    });
  });
});
