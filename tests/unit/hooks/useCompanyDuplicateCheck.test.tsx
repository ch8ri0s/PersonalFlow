/**
 * useCompanyDuplicateCheck Hook Tests
 * Story 1.5: Create Company Entity
 * Task 6.2: Unit tests for useCompanyDuplicateCheck hook
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useCompanyDuplicateCheck } from '../../../src/renderer/src/hooks/companies/useCompanyDuplicateCheck';

// Mock CompanyService
const mockSearch = vi.fn();

vi.mock('../../../src/renderer/src/services/domain/CompanyService', () => ({
  CompanyService: {
    search: (...args: unknown[]) => mockSearch(...args),
  },
}));

// Mock logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
}));

describe('useCompanyDuplicateCheck', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('initial state', () => {
    it('should return empty duplicates initially', () => {
      const { result } = renderHook(() => useCompanyDuplicateCheck());

      expect(result.current.duplicates).toEqual([]);
      expect(result.current.isChecking).toBe(false);
      expect(result.current.hasDuplicates).toBe(false);
      expect(result.current.selectedExisting).toBeNull();
    });
  });

  describe('checkDuplicate', () => {
    it('should not search if name is too short', async () => {
      const { result } = renderHook(() => useCompanyDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicate('A');
      });

      expect(mockSearch).not.toHaveBeenCalled();
      expect(result.current.duplicates).toEqual([]);
    });

    it('should search when name is 2+ characters', async () => {
      mockSearch.mockResolvedValue({
        success: true,
        data: { companies: [], hasMore: false, totalCount: 0 },
      });

      const { result } = renderHook(() => useCompanyDuplicateCheck());

      await act(async () => {
        result.current.checkDuplicate('Acme');
        // Advance past debounce delay (300ms)
        await vi.advanceTimersByTimeAsync(350);
      });

      expect(mockSearch).toHaveBeenCalledWith('Acme', 5);
    });

    it('should debounce search calls', async () => {
      mockSearch.mockResolvedValue({
        success: true,
        data: { companies: [], hasMore: false, totalCount: 0 },
      });

      const { result } = renderHook(() => useCompanyDuplicateCheck());

      await act(async () => {
        result.current.checkDuplicate('Ac');
        result.current.checkDuplicate('Acm');
        result.current.checkDuplicate('Acme');
        // Advance past debounce delay
        await vi.advanceTimersByTimeAsync(350);
      });

      // Should only search once with the last value
      expect(mockSearch).toHaveBeenCalledTimes(1);
      expect(mockSearch).toHaveBeenCalledWith('Acme', 5);
    });

    it('should mark exact matches correctly', async () => {
      mockSearch.mockResolvedValue({
        success: true,
        data: {
          companies: [
            { id: '1', name: 'Acme Corp' },
            { id: '2', name: 'acme corp' }, // Exact match (case insensitive)
          ],
          hasMore: false,
          totalCount: 2,
        },
      });

      const { result } = renderHook(() => useCompanyDuplicateCheck());

      await act(async () => {
        result.current.checkDuplicate('Acme Corp');
        // Advance past debounce delay and wait for promises
        await vi.advanceTimersByTimeAsync(350);
        // Allow microtasks to complete
        await vi.runAllTimersAsync();
      });

      // First match should be exact (case-insensitive)
      expect(result.current.duplicates.length).toBe(2);
      expect(result.current.duplicates[0].isExactMatch).toBe(true);
      expect(result.current.duplicates[1].isExactMatch).toBe(true);
      expect(result.current.hasDuplicates).toBe(true);
    });

    it('should not re-check the same name', async () => {
      mockSearch.mockResolvedValue({
        success: true,
        data: { companies: [], hasMore: false, totalCount: 0 },
      });

      const { result } = renderHook(() => useCompanyDuplicateCheck());

      await act(async () => {
        result.current.checkDuplicate('Acme');
        await vi.advanceTimersByTimeAsync(350);
      });

      expect(mockSearch).toHaveBeenCalledTimes(1);

      // Check same name again
      await act(async () => {
        result.current.checkDuplicate('Acme');
        await vi.advanceTimersByTimeAsync(350);
      });

      // Should not call again
      expect(mockSearch).toHaveBeenCalledTimes(1);
    });

    it('should handle search errors gracefully', async () => {
      mockSearch.mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() => useCompanyDuplicateCheck());

      await act(async () => {
        result.current.checkDuplicate('Acme');
        await vi.advanceTimersByTimeAsync(350);
        await vi.runAllTimersAsync();
      });

      expect(result.current.isChecking).toBe(false);
      expect(result.current.duplicates).toEqual([]);
      expect(result.current.hasDuplicates).toBe(false);
    });

    it('should handle search returning no success', async () => {
      mockSearch.mockResolvedValue({
        success: false,
        error: 'Search failed',
      });

      const { result } = renderHook(() => useCompanyDuplicateCheck());

      await act(async () => {
        result.current.checkDuplicate('Acme');
        await vi.advanceTimersByTimeAsync(350);
        await vi.runAllTimersAsync();
      });

      expect(result.current.isChecking).toBe(false);
      expect(result.current.duplicates).toEqual([]);
    });
  });

  describe('unmount cleanup', () => {
    it('should cancel a pending debounced check when unmounted', async () => {
      mockSearch.mockResolvedValue({
        success: true,
        data: { companies: [], hasMore: false, totalCount: 0 },
      });

      const { result, unmount } = renderHook(() => useCompanyDuplicateCheck());

      act(() => {
        void result.current.checkDuplicate('Acme');
      });
      unmount();

      // The debounce timer must not fire after teardown (it used to call
      // setIsChecking after the DOM env was gone -> "window is not defined").
      await vi.advanceTimersByTimeAsync(350);

      expect(mockSearch).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('should not apply an in-flight search result after unmount', async () => {
      const { logger } = await import('../../../src/renderer/src/utils/logger');
      let resolveSearch: (value: unknown) => void = () => {};
      mockSearch.mockReturnValue(
        new Promise((resolve) => {
          resolveSearch = resolve;
        })
      );

      const { result, unmount } = renderHook(() => useCompanyDuplicateCheck());

      await act(async () => {
        void result.current.checkDuplicate('Acme');
        await vi.advanceTimersByTimeAsync(350);
      });
      expect(mockSearch).toHaveBeenCalledTimes(1);

      unmount();
      resolveSearch({
        success: true,
        data: {
          companies: [{ id: '1', name: 'Acme' }],
          hasMore: false,
          totalCount: 1,
        },
      });
      await vi.runAllTimersAsync();

      expect(logger.debug).not.toHaveBeenCalledWith(
        'Company duplicate check',
        expect.anything()
      );
    });
  });

  describe('clearDuplicates', () => {
    it('should clear duplicates and selected existing', async () => {
      mockSearch.mockResolvedValue({
        success: true,
        data: {
          companies: [{ id: '1', name: 'Acme Corp' }],
          hasMore: false,
          totalCount: 1,
        },
      });

      const { result } = renderHook(() => useCompanyDuplicateCheck());

      // First, create some duplicates
      await act(async () => {
        result.current.checkDuplicate('Acme');
        await vi.advanceTimersByTimeAsync(350);
        await vi.runAllTimersAsync();
      });

      expect(result.current.hasDuplicates).toBe(true);

      // Now clear them
      act(() => {
        result.current.clearDuplicates();
      });

      expect(result.current.duplicates).toEqual([]);
      expect(result.current.hasDuplicates).toBe(false);
      expect(result.current.selectedExisting).toBeNull();
    });

    // The create dialog calls clearDuplicates when it reopens. A check started
    // for the previous company must not reach the new form.
    it('should cancel a pending check', async () => {
      const { result } = renderHook(() => useCompanyDuplicateCheck());

      await act(async () => {
        result.current.checkDuplicate('Harbor Bakery');
        result.current.clearDuplicates();
        await vi.advanceTimersByTimeAsync(350);
      });

      expect(mockSearch).not.toHaveBeenCalled();
    });

    it('should drop the result of an in-flight search', async () => {
      let resolveSearch!: (value: unknown) => void;
      mockSearch.mockReturnValue(
        new Promise((resolve) => {
          resolveSearch = resolve;
        })
      );
      const { result } = renderHook(() => useCompanyDuplicateCheck());

      await act(async () => {
        result.current.checkDuplicate('Harbor Bakery');
        await vi.advanceTimersByTimeAsync(350);
      });
      expect(result.current.isChecking).toBe(true);

      await act(async () => {
        result.current.clearDuplicates();
        resolveSearch({
          success: true,
          data: { companies: [{ id: '1', name: 'Harbor Bakery' }] },
        });
      });

      expect(result.current.hasDuplicates).toBe(false);
      expect(result.current.isChecking).toBe(false);
    });

    it('should check the same name again afterwards', async () => {
      mockSearch.mockResolvedValue({
        success: true,
        data: { companies: [{ id: '1', name: 'Acme' }] },
      });
      const { result } = renderHook(() => useCompanyDuplicateCheck());

      for (let opened = 1; opened <= 2; opened++) {
        await act(async () => {
          result.current.clearDuplicates();
          result.current.checkDuplicate('Acme');
          await vi.advanceTimersByTimeAsync(350);
        });
        expect(mockSearch).toHaveBeenCalledTimes(opened);
        expect(result.current.hasDuplicates).toBe(true);
      }
    });
  });

  describe('selectExisting', () => {
    it('should set selected existing company', () => {
      const { result } = renderHook(() => useCompanyDuplicateCheck());

      const company = { id: '1', name: 'Acme Corp' };

      act(() => {
        result.current.selectExisting(company as any);
      });

      expect(result.current.selectedExisting).toEqual(company);
    });
  });

  describe('createAnyway', () => {
    it('should clear selected existing when creating anyway', () => {
      const { result } = renderHook(() => useCompanyDuplicateCheck());

      // First select an existing company
      const company = { id: '1', name: 'Acme Corp' };
      act(() => {
        result.current.selectExisting(company as any);
      });

      expect(result.current.selectedExisting).toEqual(company);

      // Then choose to create anyway
      act(() => {
        result.current.createAnyway();
      });

      expect(result.current.selectedExisting).toBeNull();
    });
  });
});
