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

import {
  useServiceReadiness,
  __resetServiceReadinessForTests,
} from '../../../src/renderer/src/hooks/app/useServiceReadiness';

describe('useServiceReadiness', () => {
  let mockIsServicesReady: ReturnType<typeof vi.fn>;
  let mockOn: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    // The readiness store is a module-level singleton (PERF fix: one retry
    // loop + one appEvents listener shared across every hook instance).
    // Reset it before each test so timers/listeners from a previous test
    // don't leak into the next one.
    __resetServiceReadinessForTests();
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
    __resetServiceReadinessForTests();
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
    // NOTE: the retry loop + `services-ready` listener are now a
    // module-level singleton (PERF fix), not tied to any one hook
    // instance's lifecycle. Unmounting a single consumer must NOT tear
    // down the shared loop/listener — that would defeat the whole point
    // of hoisting them out of per-mount React state. See the 'singleton
    // behavior' describe block below for the multi-mount characterization.
    it('should keep retrying on the shared loop after a consumer unmounts', async () => {
      mockIsServicesReady.mockRejectedValue(
        new Error('Error invoking remote method')
      );

      const { unmount } = renderHook(() => useServiceReadiness());

      // Unmount the only consumer before the retry loop finishes
      unmount();

      // The shared retry loop is NOT torn down just because this one
      // consumer unmounted — it keeps polling in the background.
      await vi.advanceTimersByTimeAsync(500);

      expect(mockIsServicesReady.mock.calls.length).toBeGreaterThan(1);
    });

    it('should not re-register the services-ready listener when a new consumer mounts after another unmounts', () => {
      mockIsServicesReady.mockResolvedValue({
        success: true,
        data: { ready: true, availableServices: [], totalServices: 0 },
      });

      const { unmount } = renderHook(() => useServiceReadiness());
      unmount();

      // A second consumer mounting later reuses the already-started
      // singleton — it does not add a second `services-ready` listener.
      renderHook(() => useServiceReadiness());

      expect(mockOn).toHaveBeenCalledTimes(1);
    });
  });

  describe('singleton behavior', () => {
    it('shares one retry loop across two simultaneous hook mounts — both see ready flip', async () => {
      mockIsServicesReady.mockResolvedValue({
        success: true,
        data: {
          ready: true,
          availableServices: ['entity'],
          totalServices: 1,
        },
      });

      const { result: first } = renderHook(() => useServiceReadiness());
      const { result: second } = renderHook(() => useServiceReadiness());

      await waitFor(() => {
        expect(first.current.ready).toBe(true);
        expect(second.current.ready).toBe(true);
      });

      // Only one shared poll — mounting the second consumer did not start
      // a second retry loop / issue a second IPC call.
      expect(mockIsServicesReady).toHaveBeenCalledTimes(1);
    });

    it('registers the services-ready event listener exactly once for two mounts', () => {
      mockIsServicesReady.mockReturnValue(new Promise(() => {})); // never resolves

      renderHook(() => useServiceReadiness());
      renderHook(() => useServiceReadiness());

      expect(mockOn).toHaveBeenCalledTimes(1);
    });

    it('propagates a manual checkServicesReady() call from one instance to every subscriber', async () => {
      // The singleton's automatic mount-time retry loop consumes this first
      // (never-resolving) response so it can't race with the manual check
      // below; the manual call gets the persistent resolved value.
      mockIsServicesReady.mockReturnValueOnce(new Promise(() => {}));
      mockIsServicesReady.mockResolvedValue({
        success: true,
        data: { ready: true, availableServices: [], totalServices: 3 },
      });

      const { result: first } = renderHook(() => useServiceReadiness());
      const { result: second } = renderHook(() => useServiceReadiness());

      await act(async () => {
        await first.current.checkServicesReady();
      });

      expect(first.current.totalServices).toBe(3);
      expect(second.current.totalServices).toBe(3);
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
