/**
 * Unit tests for NetworkStatusService
 * Story 6-8: Offline Operation
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock electron before importing
vi.mock('electron', () => ({
  net: {
    isOnline: vi.fn().mockReturnValue(true),
  },
}));

vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import { net } from 'electron';
import { NetworkStatusService } from '../../../src/services/NetworkStatusService';

describe('NetworkStatusService', () => {
  let service: NetworkStatusService;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    (net.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(true);
  });

  afterEach(() => {
    if (service) {
      service.stop();
    }
    vi.useRealTimers();
  });

  describe('isOnline()', () => {
    it('should return true when Electron net.isOnline() returns true', () => {
      (net.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(true);
      service = new NetworkStatusService();

      expect(service.isOnline()).toBe(true);
    });

    it('should return false when Electron net.isOnline() returns false', () => {
      (net.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(false);
      service = new NetworkStatusService();

      expect(service.isOnline()).toBe(false);
    });

    it('should return true when net.isOnline() throws (fallback)', () => {
      (net.isOnline as ReturnType<typeof vi.fn>).mockImplementation(() => {
        throw new Error('Not available');
      });
      service = new NetworkStatusService();

      expect(service.isOnline()).toBe(true);
    });
  });

  describe('onStatusChange()', () => {
    it('should notify callbacks when status changes from online to offline', () => {
      (net.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(true);
      service = new NetworkStatusService({ poll_ms: 1000 });
      const callback = vi.fn();
      service.onStatusChange(callback);
      service.start();

      // Simulate going offline
      (net.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(false);
      vi.advanceTimersByTime(1000);

      expect(callback).toHaveBeenCalledWith(false);
    });

    it('should notify callbacks when status changes from offline to online', () => {
      (net.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(false);
      service = new NetworkStatusService({ poll_ms: 1000 });
      const callback = vi.fn();
      service.onStatusChange(callback);
      service.start();

      // Simulate going online
      (net.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(true);
      vi.advanceTimersByTime(1000);

      expect(callback).toHaveBeenCalledWith(true);
    });

    it('should NOT notify callbacks when status does not change', () => {
      (net.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(true);
      service = new NetworkStatusService({ poll_ms: 1000 });
      const callback = vi.fn();
      service.onStatusChange(callback);
      service.start();

      vi.advanceTimersByTime(1000);

      expect(callback).not.toHaveBeenCalled();
    });

    it('should return an unsubscribe function', () => {
      (net.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(true);
      service = new NetworkStatusService({ poll_ms: 1000 });
      const callback = vi.fn();
      const unsubscribe = service.onStatusChange(callback);
      service.start();

      unsubscribe();

      // Change status - callback should NOT fire
      (net.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(false);
      vi.advanceTimersByTime(1000);

      expect(callback).not.toHaveBeenCalled();
    });

    it('should handle callback errors gracefully', () => {
      (net.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(true);
      service = new NetworkStatusService({ poll_ms: 1000 });
      const badCallback = vi.fn(() => {
        throw new Error('callback error');
      });
      const goodCallback = vi.fn();
      service.onStatusChange(badCallback);
      service.onStatusChange(goodCallback);
      service.start();

      (net.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(false);
      vi.advanceTimersByTime(1000);

      // Bad callback threw, but good callback should still be called
      expect(badCallback).toHaveBeenCalled();
      expect(goodCallback).toHaveBeenCalledWith(false);
    });
  });

  describe('start() and stop()', () => {
    it('should start polling for status changes', () => {
      service = new NetworkStatusService({ poll_ms: 500 });
      service.start();

      // Multiple intervals should fire
      (net.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(false);
      vi.advanceTimersByTime(500);
      (net.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(true);
      vi.advanceTimersByTime(500);

      // net.isOnline should have been called multiple times
      expect(net.isOnline).toHaveBeenCalled();
    });

    it('should stop polling when stop() is called', () => {
      service = new NetworkStatusService({ poll_ms: 500 });
      const callback = vi.fn();
      service.onStatusChange(callback);
      service.start();
      service.stop();

      (net.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(false);
      vi.advanceTimersByTime(500);

      expect(callback).not.toHaveBeenCalled();
    });

    it('should not start multiple intervals if start() called twice', () => {
      service = new NetworkStatusService({ poll_ms: 500 });
      const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
      service.start();
      const firstCallCount = setIntervalSpy.mock.calls.length;
      service.start(); // Second call should be a no-op

      expect(setIntervalSpy.mock.calls.length).toBe(firstCallCount);

      service.stop();
      setIntervalSpy.mockRestore();
    });
  });
});
