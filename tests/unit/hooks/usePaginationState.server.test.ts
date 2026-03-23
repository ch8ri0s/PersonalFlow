// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePaginationState } from '../../../src/renderer/src/ui/VirtualizedDataTable/hooks/usePaginationState';

const makeRows = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `row-${i}` })) as any[];

describe('usePaginationState - server-side mode', () => {
  const defaultProps = {
    rows: makeRows(20),
    currentPageSize: 20,
    virtualized: false,
    pagination: true,
    serverRowCount: 500,
    serverPagination: { pageIndex: 0, pageSize: 20 },
    onServerPaginationChange: vi.fn(),
  };

  describe('goToPage', () => {
    it('should navigate to a specific page', () => {
      const onChange = vi.fn();
      const { result } = renderHook(() =>
        usePaginationState({
          ...defaultProps,
          onServerPaginationChange: onChange,
        })
      );
      act(() => result.current.goToPage(10));
      expect(onChange).toHaveBeenCalledWith({ pageIndex: 10, pageSize: 20 });
    });

    it('should clamp to 0 if negative page requested', () => {
      const onChange = vi.fn();
      const { result } = renderHook(() =>
        usePaginationState({
          ...defaultProps,
          onServerPaginationChange: onChange,
        })
      );
      act(() => result.current.goToPage(-5));
      expect(onChange).toHaveBeenCalledWith({ pageIndex: 0, pageSize: 20 });
    });

    it('should clamp to last page if beyond total', () => {
      const onChange = vi.fn();
      const { result } = renderHook(() =>
        usePaginationState({
          ...defaultProps,
          serverRowCount: 100,
          onServerPaginationChange: onChange,
        })
      );
      act(() => result.current.goToPage(999));
      expect(onChange).toHaveBeenCalledWith({ pageIndex: 4, pageSize: 20 });
    });

    it('should work in client-side mode', () => {
      const { result } = renderHook(() =>
        usePaginationState({
          rows: makeRows(100),
          currentPageSize: 20,
          virtualized: false,
          pagination: true,
        })
      );
      act(() => result.current.goToPage(3));
      expect(result.current.paginationState.pageIndex).toBe(3);
    });
  });
});
