/**
 * useLastInteraction Hook Tests (Story 3-4)
 *
 * Tests the hook that fetches last interaction data for contacts.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useLastInteraction } from '../../../src/renderer/src/hooks/domain/useLastInteraction';

// Mock window.kg.invoke — contactClient calls invoke('contact:getDetail', ...)
const mockInvoke = vi.fn();

// Helper to wait for state updates after async operations
async function flushPromises(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  vi.useFakeTimers();

  // Reset mock
  mockInvoke.mockReset();

  // Setup window.kg mock — contactClient uses window.kg.invoke
  (global as any).window = {
    kg: {
      invoke: mockInvoke,
    },
  };
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('useLastInteraction', () => {
  describe('initial state', () => {
    it('should start with loading state when contactId is provided', async () => {
      mockInvoke.mockResolvedValueOnce({
        success: true,
        data: {
          lastInteraction: {
            date: '2026-02-08T10:00:00Z',
            type: 'Note',
            summary: 'Follow up call',
          },
        },
      });

      const { result } = renderHook(() =>
        useLastInteraction({ contactId: 'test-contact-id' })
      );

      // Initially loading
      expect(result.current.isLoading).toBe(true);
      expect(result.current.lastInteraction).toBeNull();

      // Wait for async fetch
      await flushPromises();
      await act(async () => {
        vi.runAllTimers();
      });
      await flushPromises();

      // After fetch completes
      expect(result.current.isLoading).toBe(false);
    });

    it('should not fetch when skip is true', () => {
      const { result } = renderHook(() =>
        useLastInteraction({ contactId: 'test-contact-id', skip: true })
      );

      expect(mockInvoke).not.toHaveBeenCalled();
      expect(result.current.isLoading).toBe(false);
    });

    it('should not fetch when contactId is undefined', async () => {
      const { result } = renderHook(() =>
        useLastInteraction({ contactId: undefined })
      );

      await flushPromises();

      expect(mockInvoke).not.toHaveBeenCalled();
      // Loading is true initially when no initialData and not skipped
      // but since contactId is undefined, it should set loading to false
      expect(result.current.lastInteraction).toBeNull();
    });

    it('should use initialData when provided', () => {
      const initialData = {
        date: '2026-02-07T09:00:00Z',
        type: 'Meeting' as const,
        summary: 'Quarterly review',
      };

      const { result } = renderHook(() =>
        useLastInteraction({
          contactId: 'test-contact-id',
          initialData,
        })
      );

      expect(mockInvoke).not.toHaveBeenCalled();
      expect(result.current.lastInteraction).toEqual(initialData);
      expect(result.current.isLoading).toBe(false);
    });
  });

  describe('successful fetch', () => {
    it('should fetch and return last interaction data', async () => {
      const mockLastInteraction = {
        date: '2026-02-08T10:00:00Z',
        type: 'Note' as const,
        summary: 'Discussed project timeline',
      };

      mockInvoke.mockResolvedValueOnce({
        success: true,
        data: {
          lastInteraction: mockLastInteraction,
        },
      });

      const { result } = renderHook(() =>
        useLastInteraction({ contactId: 'test-contact-id' })
      );

      // Wait for async fetch
      await flushPromises();
      await act(async () => {
        vi.runAllTimers();
      });
      await flushPromises();

      expect(result.current.isLoading).toBe(false);
      expect(result.current.lastInteraction).toEqual(mockLastInteraction);
      expect(result.current.error).toBeNull();
      // contactClient transforms params to snake_case and calls invoke('contact:getDetail', ...)
      expect(mockInvoke).toHaveBeenCalledWith('contact:getDetail', {
        id: 'test-contact-id',
        include_employment: false,
        include_notes: false,
        include_last_interaction: true,
      });
    });

    it('should handle Meeting interaction type', async () => {
      const mockLastInteraction = {
        date: '2026-02-08T14:30:00Z',
        type: 'Meeting' as const,
        summary: 'Sprint planning',
      };

      mockInvoke.mockResolvedValueOnce({
        success: true,
        data: {
          lastInteraction: mockLastInteraction,
        },
      });

      const { result } = renderHook(() =>
        useLastInteraction({ contactId: 'test-contact-id' })
      );

      await flushPromises();
      await act(async () => {
        vi.runAllTimers();
      });
      await flushPromises();

      expect(result.current.lastInteraction?.type).toBe('Meeting');
    });

    it('should handle Call interaction type', async () => {
      const mockLastInteraction = {
        date: '2026-02-08T16:00:00Z',
        type: 'Call' as const,
        summary: 'Quick sync',
      };

      mockInvoke.mockResolvedValueOnce({
        success: true,
        data: {
          lastInteraction: mockLastInteraction,
        },
      });

      const { result } = renderHook(() =>
        useLastInteraction({ contactId: 'test-contact-id' })
      );

      await flushPromises();
      await act(async () => {
        vi.runAllTimers();
      });
      await flushPromises();

      expect(result.current.lastInteraction?.type).toBe('Call');
    });
  });

  describe('no interaction', () => {
    it('should handle contact with no interactions', async () => {
      mockInvoke.mockResolvedValueOnce({
        success: true,
        data: {
          lastInteraction: {
            date: null,
            type: null,
          },
        },
      });

      const { result } = renderHook(() =>
        useLastInteraction({ contactId: 'test-contact-id' })
      );

      await flushPromises();
      await act(async () => {
        vi.runAllTimers();
      });
      await flushPromises();

      expect(result.current.lastInteraction?.date).toBeNull();
      expect(result.current.lastInteraction?.type).toBeNull();
    });

    it('should handle missing lastInteraction in response', async () => {
      mockInvoke.mockResolvedValueOnce({
        success: true,
        data: {
          contact: {},
          employment: [],
        },
      });

      const { result } = renderHook(() =>
        useLastInteraction({ contactId: 'test-contact-id' })
      );

      await flushPromises();
      await act(async () => {
        vi.runAllTimers();
      });
      await flushPromises();

      expect(result.current.lastInteraction?.date).toBeNull();
      expect(result.current.lastInteraction?.type).toBeNull();
    });
  });

  describe('error handling', () => {
    it('should handle failed API response', async () => {
      mockInvoke.mockResolvedValueOnce({
        success: false,
        error: 'Contact not found',
      });

      const { result } = renderHook(() =>
        useLastInteraction({ contactId: 'test-contact-id' })
      );

      await flushPromises();
      await act(async () => {
        vi.runAllTimers();
      });
      await flushPromises();

      expect(result.current.lastInteraction?.date).toBeNull();
      expect(result.current.lastInteraction?.type).toBeNull();
    });

    it('should handle thrown error', async () => {
      // contactClient proxy catches rejections and returns { success: false, error: ... }
      // So the hook receives a failed ServiceResult instead of an exception
      mockInvoke.mockRejectedValueOnce(new Error('Network error'));

      const { result } = renderHook(() =>
        useLastInteraction({ contactId: 'test-contact-id' })
      );

      await flushPromises();
      await act(async () => {
        vi.runAllTimers();
      });
      await flushPromises();

      // Proxy converts thrown errors to { success: false }, so hook's catch is not reached
      // Hook falls through to the else branch: setLastInteraction({ date: null, type: null })
      expect(result.current.lastInteraction?.date).toBeNull();
      expect(result.current.lastInteraction?.type).toBeNull();
    });
  });

  describe('refresh', () => {
    it('should refetch data when refresh is called', async () => {
      const mockLastInteraction1 = {
        date: '2026-02-08T10:00:00Z',
        type: 'Note' as const,
        summary: 'First note',
      };

      const mockLastInteraction2 = {
        date: '2026-02-08T15:00:00Z',
        type: 'Meeting' as const,
        summary: 'New meeting',
      };

      mockInvoke
        .mockResolvedValueOnce({
          success: true,
          data: { lastInteraction: mockLastInteraction1 },
        })
        .mockResolvedValueOnce({
          success: true,
          data: { lastInteraction: mockLastInteraction2 },
        });

      const { result } = renderHook(() =>
        useLastInteraction({ contactId: 'test-contact-id' })
      );

      await flushPromises();
      await act(async () => {
        vi.runAllTimers();
      });
      await flushPromises();

      expect(result.current.lastInteraction).toEqual(mockLastInteraction1);

      // Refresh
      await act(async () => {
        await result.current.refresh();
      });
      await flushPromises();
      await act(async () => {
        vi.runAllTimers();
      });
      await flushPromises();

      expect(result.current.lastInteraction).toEqual(mockLastInteraction2);
      expect(mockInvoke).toHaveBeenCalledTimes(2);
    });
  });
});
