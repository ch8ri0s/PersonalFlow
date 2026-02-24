import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Use vi.hoisted to define mocks before hoisting
const { mockLogger } = vi.hoisted(() => ({
  mockLogger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: mockLogger,
}));

import { useServiceReadiness } from '../../../src/renderer/src/hooks/app/useServiceReadiness';

describe('useServiceReadiness', () => {
  let mockIsServicesReady: ReturnType<typeof vi.fn>;
  let mockOn: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ shouldAdvanceTime: true });

    // Setup window.kg mocks
    mockIsServicesReady = vi.fn();
    mockOn = vi.fn(() => vi.fn()); // Return unsubscribe function

    if (!window.kg) {
      (window as any).kg = {};
    }
    (window as any).kg.isServicesReady = mockIsServicesReady;
    (window as any).kg.on = mockOn;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('initialization', () => {
    it('should start with pessimistic state (not ready)', () => {
      mockIsServicesReady.mockReturnValue(new Promise(() => {})); // Never resolve

      const { result } = renderHook(() => useServiceReadiness());

      expect(result.current.ready).toBe(false);
      expect(result.current.loading).toBe(true);
    });

    it('should expose all required properties', () => {
      mockIsServicesReady.mockReturnValue(new Promise(() => {}));

      const { result } = renderHook(() => useServiceReadiness());

      expect(result.current).toHaveProperty('ready');
      expect(result.current).toHaveProperty('availableServices');
      expect(result.current).toHaveProperty('totalServices');
      expect(result.current).toHaveProperty('loading');
      expect(result.current).toHaveProperty('error');
      expect(result.current).toHaveProperty('checkServicesReady');
      expect(result.current).toHaveProperty('waitForServices');
    });

    it('should subscribe to services-ready event', () => {
      mockIsServicesReady.mockResolvedValue({
        success: true,
        data: { ready: true, availableServices: [], totalServices: 0 },
      });

      renderHook(() => useServiceReadiness());

      expect(mockOn).toHaveBeenCalledWith(
        'services-ready',
        expect.any(Function)
      );
    });
  });

  describe('service readiness check', () => {
    it('should update state when services are ready', async () => {
      mockIsServicesReady.mockResolvedValue({
        success: true,
        data: {
          ready: true,
          coreServicesReady: true,
          availableServices: ['entity', 'relationship', 'search'],
          unavailableServices: [],
          totalServices: 6,
        },
      });

      const { result } = renderHook(() => useServiceReadiness());

      await waitFor(() => {
        expect(result.current.ready).toBe(true);
        expect(result.current.availableServices).toContain('entity');
        expect(result.current.totalServices).toBe(6);
      });
    });

    it('should retry when IPC handler is not registered yet', async () => {
      // First call fails with IPC error, second succeeds
      mockIsServicesReady
        .mockRejectedValueOnce(new Error('Error invoking remote method'))
        .mockResolvedValueOnce({
          success: true,
          data: { ready: true, availableServices: [], totalServices: 0 },
        });

      const { result } = renderHook(() => useServiceReadiness());

      // First attempt fails
      await vi.advanceTimersByTimeAsync(10);
      expect(result.current.ready).toBe(false);

      // Wait for retry
      await vi.advanceTimersByTimeAsync(200);

      await waitFor(() => {
        expect(result.current.ready).toBe(true);
      });

      // Should have logged debug message about IPC not ready
      expect(mockLogger.debug).toHaveBeenCalledWith(
        expect.stringContaining('IPC handlers not ready yet')
      );
    });

    it('should not show error for IPC registration errors during startup', async () => {
      mockIsServicesReady.mockRejectedValue(
        new Error('No handler registered for kg:system:isReady')
      );

      const { result } = renderHook(() => useServiceReadiness());

      await vi.advanceTimersByTimeAsync(100);

      // Error state should be null (not shown to user)
      expect(result.current.error).toBeNull();

      // Should not have logged as error
      expect(mockLogger.error).not.toHaveBeenCalled();
    });

    it('should log error for non-IPC errors', async () => {
      mockIsServicesReady.mockRejectedValue(new Error('Database connection failed'));

      const { result } = renderHook(() => useServiceReadiness());

      await vi.advanceTimersByTimeAsync(100);

      // Should have logged as warning
      expect(mockLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining('failed'),
        expect.objectContaining({ error: 'Database connection failed' })
      );
    });

    it('should use exponential backoff for retries', async () => {
      // Always fail to observe retry timing
      mockIsServicesReady.mockRejectedValue(
        new Error('Error invoking remote method')
      );

      renderHook(() => useServiceReadiness());

      // Check call count increases with time
      expect(mockIsServicesReady).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(150); // First retry at ~150ms
      expect(mockIsServicesReady).toHaveBeenCalledTimes(2);

      await vi.advanceTimersByTimeAsync(225); // Second retry at ~225ms
      expect(mockIsServicesReady).toHaveBeenCalledTimes(3);
    });
  });

  describe('services-ready event handling', () => {
    it('should check services when services-ready event is received', async () => {
      mockIsServicesReady.mockResolvedValue({
        success: true,
        data: { ready: true, availableServices: [], totalServices: 0 },
      });

      renderHook(() => useServiceReadiness());

      // Get the callback registered with 'on'
      const servicesReadyCallback = mockOn.mock.calls.find(
        (call) => call[0] === 'services-ready'
      )?.[1];

      expect(servicesReadyCallback).toBeDefined();

      // Clear previous calls
      mockIsServicesReady.mockClear();

      // Trigger the event
      await act(async () => {
        servicesReadyCallback();
      });

      // Should have called checkServicesReady
      expect(mockIsServicesReady).toHaveBeenCalled();
    });
  });

  describe('cleanup', () => {
    it('should unsubscribe from event listener on unmount', () => {
      const mockUnsubscribe = vi.fn();
      mockOn.mockReturnValue(mockUnsubscribe);
      mockIsServicesReady.mockResolvedValue({
        success: true,
        data: { ready: true, availableServices: [], totalServices: 0 },
      });

      const { unmount } = renderHook(() => useServiceReadiness());

      unmount();

      expect(mockUnsubscribe).toHaveBeenCalled();
    });

    it('should clear retry timer on unmount', async () => {
      mockIsServicesReady.mockRejectedValue(
        new Error('Error invoking remote method')
      );

      const { unmount } = renderHook(() => useServiceReadiness());

      // Unmount before retry fires
      unmount();

      // Advance time past retry interval
      await vi.advanceTimersByTimeAsync(1000);

      // Should only have the initial call (no retry after unmount)
      expect(mockIsServicesReady).toHaveBeenCalledTimes(1);
    });
  });

  describe('waitForServices', () => {
    it('should resolve true when services become ready', async () => {
      mockIsServicesReady
        .mockResolvedValueOnce({
          success: true,
          data: { ready: false, availableServices: [], totalServices: 0 },
        })
        .mockResolvedValueOnce({
          success: true,
          data: { ready: true, availableServices: [], totalServices: 0 },
        });

      const { result } = renderHook(() => useServiceReadiness());

      let waitResult: boolean | undefined;
      act(() => {
        result.current.waitForServices(5000).then((r) => {
          waitResult = r;
        });
      });

      // Advance time to trigger polling
      await vi.advanceTimersByTimeAsync(200);

      await waitFor(() => {
        expect(waitResult).toBe(true);
      });
    });

    it('should resolve false after timeout in non-blocking mode', async () => {
      mockIsServicesReady.mockResolvedValue({
        success: true,
        data: { ready: false, availableServices: [], totalServices: 0 },
      });

      const { result } = renderHook(() => useServiceReadiness());

      let waitResult: boolean | undefined;
      act(() => {
        result.current.waitForServices(5000, { blocking: false }).then((r) => {
          waitResult = r;
        });
      });

      // Advance time past soft timeout (1 second for non-blocking)
      await vi.advanceTimersByTimeAsync(1500);

      expect(waitResult).toBe(false);
    });
  });
});
