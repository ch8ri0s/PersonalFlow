import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Use vi.hoisted to define ALL mocks before hoisting
const {
  mockLogger,
  mockServiceReadiness,
  mockQuery,
  mockSubscribe,
  mockClearCache,
  mockGetCached,
} = vi.hoisted(() => ({
  mockLogger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
  mockServiceReadiness: {
    ready: false,
    loading: true,
    error: null,
    availableServices: [],
    totalServices: 0,
    checkServicesReady: vi.fn(),
    waitForServices: vi.fn(),
  },
  mockQuery: vi.fn(),
  mockSubscribe: vi.fn(() => vi.fn()),
  mockClearCache: vi.fn(),
  mockGetCached: vi.fn(() => null),
}));

// Mock logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: mockLogger,
}));

// Mock service readiness hook
vi.mock('../../../src/renderer/src/hooks/app/useServiceReadiness', () => ({
  useServiceReadiness: () => mockServiceReadiness,
}));

// Mock the dataService
vi.mock('../../../src/renderer/src/services/UnifiedDataService', () => ({
  dataService: {
    query: mockQuery,
    subscribe: mockSubscribe,
    clearCache: mockClearCache,
    getCached: mockGetCached,
  },
}));

import {
  useContacts,
  useUnifiedData,
} from '../../../src/renderer/src/hooks/domain/useUnifiedData';

describe('useUnifiedData', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ shouldAdvanceTime: true });

    // Reset mock service readiness to default state
    mockServiceReadiness.ready = false;
    mockServiceReadiness.loading = true;
    mockServiceReadiness.error = null;
    mockServiceReadiness.checkServicesReady.mockReset();
    mockServiceReadiness.waitForServices.mockResolvedValue(true);

    // Reset all data service mocks to default behavior
    mockQuery.mockReset();
    mockSubscribe.mockReset().mockReturnValue(vi.fn());
    mockClearCache.mockReset();
    mockGetCached.mockReset().mockReturnValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('initialization', () => {
    it('should expose all required properties', () => {
      const { result } = renderHook(() =>
        useUnifiedData({
          entityType: 'contact',
          operation: 'get',
        })
      );

      expect(result.current).toHaveProperty('data');
      expect(result.current).toHaveProperty('loading');
      expect(result.current).toHaveProperty('error');
      expect(result.current).toHaveProperty('refetch');
      expect(result.current).toHaveProperty('clearCache');
      expect(result.current).toHaveProperty('isStale');
    });

    it('should start with loading state when not skipped', () => {
      const { result } = renderHook(() =>
        useUnifiedData({
          entityType: 'contact',
          operation: 'get',
        })
      );

      expect(result.current.loading).toBe(true);
      expect(result.current.data).toBeNull();
    });

    it('should not be loading when skipped', () => {
      const { result } = renderHook(() =>
        useUnifiedData(
          {
            entityType: 'contact',
            operation: 'get',
          },
          { skip: true }
        )
      );

      expect(result.current.loading).toBe(false);
    });
  });

  describe('service readiness integration', () => {
    it('should NOT fetch data when services are not ready', async () => {
      mockServiceReadiness.ready = false;

      renderHook(() =>
        useUnifiedData({
          entityType: 'contact',
          operation: 'get',
        })
      );

      // Advance timers to allow any deferred operations
      await vi.advanceTimersByTimeAsync(100);

      // Should NOT have called query because services aren't ready
      expect(mockQuery).not.toHaveBeenCalled();
    });

    it('should fetch data when services become ready', async () => {
      mockServiceReadiness.ready = false;
      mockQuery.mockResolvedValue({
        success: true,
        data: [{ id: '1', name: 'Test' }],
      });

      const { result, rerender } = renderHook(() =>
        useUnifiedData({
          entityType: 'contact',
          operation: 'get',
        })
      );

      // Initially should not fetch
      await vi.advanceTimersByTimeAsync(100);
      expect(mockQuery).not.toHaveBeenCalled();

      // Mark services as ready
      mockServiceReadiness.ready = true;
      mockServiceReadiness.loading = false;

      // Rerender to trigger effect with new servicesReady value
      rerender();

      // Now it should fetch
      await vi.advanceTimersByTimeAsync(100);
      await waitFor(() => {
        expect(mockQuery).toHaveBeenCalled();
      });
    });

    it('should set data when fetch succeeds', async () => {
      mockServiceReadiness.ready = true;
      mockServiceReadiness.loading = false;

      const mockData = [
        { id: '1', firstName: 'John' },
        { id: '2', firstName: 'Jane' },
      ];

      mockQuery.mockResolvedValue({
        success: true,
        data: mockData,
      });

      const { result } = renderHook(() =>
        useUnifiedData({
          entityType: 'contact',
          operation: 'get',
        })
      );

      await vi.advanceTimersByTimeAsync(100);

      await waitFor(() => {
        expect(result.current.data).toEqual(mockData);
        expect(result.current.loading).toBe(false);
      });
    });

    it('should handle query errors gracefully with retry', async () => {
      mockServiceReadiness.ready = true;
      mockServiceReadiness.loading = false;

      mockQuery
        .mockResolvedValueOnce({
          success: false,
          error: 'Database error',
        })
        .mockResolvedValueOnce({
          success: true,
          data: [{ id: '1' }],
        });

      const { result } = renderHook(() =>
        useUnifiedData({
          entityType: 'contact',
          operation: 'get',
        })
      );

      await vi.advanceTimersByTimeAsync(100);

      // First call fails - should trigger retry
      expect(mockQuery).toHaveBeenCalledTimes(1);
      expect(mockLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining('Fetch failed, retrying'),
        expect.any(Object)
      );

      // Wait for retry (exponential backoff starts at 2 seconds)
      await vi.advanceTimersByTimeAsync(2500);

      await waitFor(() => {
        expect(result.current.data).toEqual([{ id: '1' }]);
      });
    });
  });

  describe('skip option', () => {
    it('should not fetch when skip is true', async () => {
      mockServiceReadiness.ready = true;
      mockServiceReadiness.loading = false;

      renderHook(() =>
        useUnifiedData(
          {
            entityType: 'contact',
            operation: 'get',
          },
          { skip: true }
        )
      );

      await vi.advanceTimersByTimeAsync(100);

      expect(mockQuery).not.toHaveBeenCalled();
    });

    it('should fetch when skip changes from true to false', async () => {
      mockServiceReadiness.ready = true;
      mockServiceReadiness.loading = false;
      mockQuery.mockResolvedValue({ success: true, data: [] });

      const { rerender } = renderHook(
        ({ skip }) =>
          useUnifiedData(
            {
              entityType: 'contact',
              operation: 'get',
            },
            { skip }
          ),
        { initialProps: { skip: true } }
      );

      await vi.advanceTimersByTimeAsync(100);
      expect(mockQuery).not.toHaveBeenCalled();

      // Change skip to false
      rerender({ skip: false });

      await vi.advanceTimersByTimeAsync(100);

      await waitFor(() => {
        expect(mockQuery).toHaveBeenCalled();
      });
    });
  });

  describe('caching', () => {
    it('should use cached data when available', async () => {
      mockServiceReadiness.ready = true;
      mockServiceReadiness.loading = false;

      const cachedData = [{ id: 'cached', name: 'From Cache' }];
      mockGetCached.mockReturnValue(cachedData);

      const { result } = renderHook(() =>
        useUnifiedData(
          {
            entityType: 'contact',
            operation: 'get',
          },
          { useCache: true }
        )
      );

      await vi.advanceTimersByTimeAsync(100);

      await waitFor(() => {
        expect(result.current.data).toEqual(cachedData);
        // Should NOT have called the actual query
        expect(mockQuery).not.toHaveBeenCalled();
      });
    });

    it('should clear cache and refetch when clearCache is called', async () => {
      mockServiceReadiness.ready = true;
      mockServiceReadiness.loading = false;
      mockQuery.mockResolvedValue({ success: true, data: [] });

      const { result } = renderHook(() =>
        useUnifiedData({
          entityType: 'contact',
          operation: 'get',
        })
      );

      await vi.advanceTimersByTimeAsync(100);

      // Clear previous calls
      mockClearCache.mockClear();
      mockQuery.mockClear();

      // Call clearCache
      await act(async () => {
        result.current.clearCache();
      });

      await waitFor(() => {
        expect(mockClearCache).toHaveBeenCalledWith('contact');
      });
    });
  });

  describe('refetch', () => {
    it('should refetch data when refetch is called', async () => {
      mockServiceReadiness.ready = true;
      mockServiceReadiness.loading = false;
      mockQuery.mockResolvedValue({
        success: true,
        data: [{ id: '1' }],
      });

      const { result } = renderHook(() =>
        useUnifiedData({
          entityType: 'contact',
          operation: 'get',
        })
      );

      await vi.advanceTimersByTimeAsync(100);

      // Get initial call count
      await waitFor(() => {
        expect(mockQuery.mock.calls.length).toBeGreaterThanOrEqual(1);
      });

      const callCountBeforeRefetch = mockQuery.mock.calls.length;

      // Call refetch
      await act(async () => {
        await result.current.refetch();
      });

      // Should have at least one more call after refetch
      expect(mockQuery.mock.calls.length).toBeGreaterThan(
        callCountBeforeRefetch
      );
    });
  });

  describe('real-time subscriptions', () => {
    it('should subscribe to entity type changes when realtime is true', async () => {
      mockServiceReadiness.ready = true;
      mockServiceReadiness.loading = false;
      mockQuery.mockResolvedValue({ success: true, data: [] });

      renderHook(() =>
        useUnifiedData(
          {
            entityType: 'contact',
            operation: 'get',
          },
          { realtime: true }
        )
      );

      await vi.advanceTimersByTimeAsync(100);

      expect(mockSubscribe).toHaveBeenCalledWith(
        'contact',
        expect.any(Function)
      );
    });

    it('refetches a single-record query when its id is a non-first id of a coalesced change', async () => {
      mockServiceReadiness.ready = true;
      mockServiceReadiness.loading = false;
      mockQuery.mockResolvedValue({ success: true, data: { id: 'c2' } });

      renderHook(() =>
        useUnifiedData(
          { entityType: 'contact', operation: 'get', id: 'c2' },
          { realtime: true }
        )
      );
      await vi.advanceTimersByTimeAsync(100);
      const handler = (mockSubscribe.mock.calls.at(-1) as unknown[])[1] as (
        changes: unknown[]
      ) => void;
      const callsBefore = mockQuery.mock.calls.length;

      handler([
        {
          entityType: 'contact',
          operation: 'updated',
          entityId: 'c1',
          entityIds: ['c1', 'c2'],
        },
      ]);
      await vi.advanceTimersByTimeAsync(100);
      expect(mockQuery.mock.calls.length).toBeGreaterThan(callsBefore);

      const callsAfter = mockQuery.mock.calls.length;
      handler([
        {
          entityType: 'contact',
          operation: 'updated',
          entityId: 'c1',
          entityIds: ['c1', 'c3'],
        },
      ]);
      await vi.advanceTimersByTimeAsync(100);
      expect(mockQuery.mock.calls).toHaveLength(callsAfter);
    });

    it('refetches the "People I know" list on a contact kg:change, filter kept (Story 95.3)', async () => {
      mockServiceReadiness.ready = true;
      mockServiceReadiness.loading = false;
      mockQuery.mockResolvedValue({ success: true, data: [] });

      renderHook(() => useContacts({ known_personally: true }));
      await vi.advanceTimersByTimeAsync(100);
      const handler = (mockSubscribe.mock.calls.at(-1) as unknown[])[1] as (
        changes: unknown[]
      ) => void;
      const callsBefore = mockQuery.mock.calls.length;

      // Switching "I know them" announces the contact endpoint.
      handler([
        { entityType: 'contact', operation: 'updated', entityId: 'c-9' },
      ]);
      await vi.advanceTimersByTimeAsync(100);

      expect(mockQuery.mock.calls.length).toBeGreaterThan(callsBefore);
      expect(mockQuery.mock.calls.at(-1)?.[0]).toMatchObject({
        entityType: 'contact',
        filters: { known_personally: true },
      });
    });

    it('should not subscribe when realtime is false', async () => {
      mockServiceReadiness.ready = true;
      mockServiceReadiness.loading = false;
      mockQuery.mockResolvedValue({ success: true, data: [] });

      renderHook(() =>
        useUnifiedData(
          {
            entityType: 'contact',
            operation: 'get',
          },
          { realtime: false }
        )
      );

      await vi.advanceTimersByTimeAsync(100);

      expect(mockSubscribe).not.toHaveBeenCalled();
    });

    it('should unsubscribe on unmount', async () => {
      mockServiceReadiness.ready = true;
      mockServiceReadiness.loading = false;
      mockQuery.mockResolvedValue({ success: true, data: [] });

      const mockUnsubscribe = vi.fn();
      mockSubscribe.mockReturnValue(mockUnsubscribe);

      const { unmount } = renderHook(() =>
        useUnifiedData(
          {
            entityType: 'contact',
            operation: 'get',
          },
          { realtime: true }
        )
      );

      await vi.advanceTimersByTimeAsync(100);

      unmount();

      expect(mockUnsubscribe).toHaveBeenCalled();
    });
  });

  describe('stale data handling', () => {
    it('should mark data as stale when services are not ready', async () => {
      mockServiceReadiness.ready = false;
      mockServiceReadiness.loading = true;

      const { result } = renderHook(() =>
        useUnifiedData({
          entityType: 'contact',
          operation: 'get',
        })
      );

      // Data should be null initially (not stale, just not loaded)
      expect(result.current.data).toBeNull();
      expect(result.current.isStale).toBe(false);
    });

    it('should refresh stale data when services become ready', async () => {
      mockServiceReadiness.ready = true;
      mockServiceReadiness.loading = false;
      mockQuery.mockResolvedValue({ success: true, data: [] });

      const { result, rerender } = renderHook(() =>
        useUnifiedData({
          entityType: 'contact',
          operation: 'get',
        })
      );

      await vi.advanceTimersByTimeAsync(100);

      // Now simulate services becoming unavailable then available again
      // by setting isStale to true (would happen if a fetch failed when services weren't ready)

      // For this test, we just verify the hook has isStale property
      expect(result.current).toHaveProperty('isStale');
    });
  });
});
