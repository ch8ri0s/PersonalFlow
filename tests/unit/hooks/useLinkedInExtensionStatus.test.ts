/**
 * @vitest-environment happy-dom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useLinkedInExtensionStatus } from '../../../src/renderer/src/hooks/app/useLinkedInExtensionStatus';

describe('useLinkedInExtensionStatus', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ shouldAdvanceTime: true });

    // Default: getApiPort succeeds, healthCheck keeps failing
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockImplementation(
      async (channel: string) => {
        if (channel === 'linkedin:getApiPort') {
          return { success: true, data: { port: 3456 } };
        }
        if (channel === 'linkedin:healthCheck') {
          return { success: false, error: 'Health check failed' };
        }
        return { success: false };
      }
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('Initial state', () => {
    it('starts with isServerReady false, isPolling false, error null, port 0', () => {
      const { result } = renderHook(() => useLinkedInExtensionStatus());

      expect(result.current.isServerReady).toBe(false);
      expect(result.current.isPolling).toBe(false);
      expect(result.current.error).toBeNull();
      expect(result.current.port).toBe(0);
    });

    it('exposes startPolling and stopPolling functions', () => {
      const { result } = renderHook(() => useLinkedInExtensionStatus());

      expect(typeof result.current.startPolling).toBe('function');
      expect(typeof result.current.stopPolling).toBe('function');
    });
  });

  describe('startPolling()', () => {
    it('calls window.kg.invoke with linkedin:getApiPort', async () => {
      const { result } = renderHook(() => useLinkedInExtensionStatus());

      await act(async () => {
        result.current.startPolling();
      });

      expect(window.kg.invoke).toHaveBeenCalledWith('linkedin:getApiPort', {});
    });

    it('sets isPolling to true while waiting for health check', async () => {
      const { result } = renderHook(() => useLinkedInExtensionStatus());

      await act(async () => {
        result.current.startPolling();
      });

      await waitFor(() => {
        expect(result.current.isPolling).toBe(true);
      });
    });

    it('resets error and isServerReady when called again', async () => {
      const { result } = renderHook(() => useLinkedInExtensionStatus());

      // First call — let it time out to get an error
      await act(async () => {
        result.current.startPolling();
      });

      // Advance past 30s timeout to trigger error
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30000);
      });

      await waitFor(() => expect(result.current.error).not.toBeNull());

      // Second call should reset error
      await act(async () => {
        result.current.startPolling();
      });

      expect(result.current.error).toBeNull();
    });
  });

  describe('Successful health check', () => {
    it('sets isServerReady true and isPolling false when health check returns ok', async () => {
      (window.kg.invoke as ReturnType<typeof vi.fn>).mockImplementation(
        async (channel: string) => {
          if (channel === 'linkedin:getApiPort') {
            return { success: true, data: { port: 3456 } };
          }
          if (channel === 'linkedin:healthCheck') {
            return { success: true, data: { status: 'ok', version: '1.0.0' } };
          }
          return { success: false };
        }
      );

      const { result } = renderHook(() => useLinkedInExtensionStatus());

      await act(async () => {
        result.current.startPolling();
      });

      // Advance past one poll interval (2000ms)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });

      await waitFor(() => {
        expect(result.current.isServerReady).toBe(true);
        expect(result.current.isPolling).toBe(false);
      });
    });

    it('stores the port returned by invoke', async () => {
      (window.kg.invoke as ReturnType<typeof vi.fn>).mockImplementation(
        async (channel: string) => {
          if (channel === 'linkedin:getApiPort') {
            return { success: true, data: { port: 9876 } };
          }
          return { success: false };
        }
      );

      const { result } = renderHook(() => useLinkedInExtensionStatus());

      await act(async () => {
        result.current.startPolling();
      });

      await waitFor(() => {
        expect(result.current.port).toBe(9876);
      });
    });

    it('calls linkedin:healthCheck IPC during polling', async () => {
      const { result } = renderHook(() => useLinkedInExtensionStatus());

      await act(async () => {
        result.current.startPolling();
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });

      expect(window.kg.invoke).toHaveBeenCalledWith('linkedin:healthCheck', {});
    });
  });

  describe('Failed getApiPort', () => {
    it('continues polling even if getApiPort throws (port is informational)', async () => {
      (window.kg.invoke as ReturnType<typeof vi.fn>).mockImplementation(
        async (channel: string) => {
          if (channel === 'linkedin:getApiPort') {
            throw new Error('IPC failure');
          }
          if (channel === 'linkedin:healthCheck') {
            return { success: false, error: 'Health check failed' };
          }
          return { success: false };
        }
      );

      const { result } = renderHook(() => useLinkedInExtensionStatus());

      await act(async () => {
        result.current.startPolling();
      });

      // Port stays 0 but polling still runs
      expect(result.current.port).toBe(0);
      expect(result.current.isPolling).toBe(true);
    });
  });

  describe('Timeout', () => {
    it('sets an error message after 30s without a successful health check', async () => {
      const { result } = renderHook(() => useLinkedInExtensionStatus());

      await act(async () => {
        result.current.startPolling();
      });

      // Advance past the 30s timeout
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30000);
      });

      await waitFor(() => {
        expect(result.current.error).toBe(
          'onboarding.linkedin.connect.timeout'
        );
        expect(result.current.isPolling).toBe(false);
      });
    });
  });

  describe('stopPolling()', () => {
    it('sets isPolling to false when called while polling', async () => {
      const { result } = renderHook(() => useLinkedInExtensionStatus());

      await act(async () => {
        result.current.startPolling();
      });

      await waitFor(() => expect(result.current.isPolling).toBe(true));

      act(() => {
        result.current.stopPolling();
      });

      expect(result.current.isPolling).toBe(false);
    });

    it('stops the health check interval so IPC is no longer called', async () => {
      const { result } = renderHook(() => useLinkedInExtensionStatus());

      await act(async () => {
        result.current.startPolling();
      });

      await waitFor(() => expect(result.current.isPolling).toBe(true));

      act(() => {
        result.current.stopPolling();
      });

      const callsAfterStop = (window.kg.invoke as ReturnType<typeof vi.fn>).mock
        .calls.length;

      await act(async () => {
        await vi.advanceTimersByTimeAsync(6000);
      });

      expect(
        (window.kg.invoke as ReturnType<typeof vi.fn>).mock.calls.length
      ).toBe(callsAfterStop);
    });
  });

  describe('Cleanup on unmount', () => {
    it('does not cause state updates after unmount', async () => {
      (window.kg.invoke as ReturnType<typeof vi.fn>).mockImplementation(
        async (channel: string) => {
          if (channel === 'linkedin:getApiPort') {
            return { success: true, data: { port: 3456 } };
          }
          if (channel === 'linkedin:healthCheck') {
            return { success: true, data: { status: 'ok' } };
          }
          return { success: false };
        }
      );

      // React emits a console.error when state is updated on an unmounted
      // component ("Can't perform a React state update..."). Spy so we can
      // assert the hook cleaned up correctly.
      const consoleErrorSpy = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {});

      const { result, unmount } = renderHook(() =>
        useLinkedInExtensionStatus()
      );

      await act(async () => {
        result.current.startPolling();
      });

      unmount();

      // Advance past the poll interval — if cleanup failed, a state update
      // would fire and trigger the React warning.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(6000);
      });

      const stateUpdateWarnings = consoleErrorSpy.mock.calls.filter((args) =>
        args.some(
          (a) =>
            typeof a === 'string' &&
            /can'?t perform a React state update/i.test(a)
        )
      );
      expect(stateUpdateWarnings).toHaveLength(0);

      consoleErrorSpy.mockRestore();
    });

    it('stops intervals on unmount so IPC is no longer called', async () => {
      const { result, unmount } = renderHook(() =>
        useLinkedInExtensionStatus()
      );

      await act(async () => {
        result.current.startPolling();
      });

      unmount();

      const callCountAtUnmount = (window.kg.invoke as ReturnType<typeof vi.fn>)
        .mock.calls.length;

      await act(async () => {
        await vi.advanceTimersByTimeAsync(10000);
      });

      expect(
        (window.kg.invoke as ReturnType<typeof vi.fn>).mock.calls.length
      ).toBe(callCountAtUnmount);
    });
  });
});
