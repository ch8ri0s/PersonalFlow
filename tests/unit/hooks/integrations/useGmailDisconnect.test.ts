/**
 * Tests for useGmailDisconnect hook
 * Story 5.5: Revoke Gmail Access (updated for Story 5.10 generic channels)
 *
 * Tests:
 * - Initial state
 * - Opening dialog fetches suggestions count and scan status
 * - Closing dialog resets state
 * - handleDisconnect calls datasource:gmail:disconnect IPC (AC #2)
 * - handleDisconnect calls onDisconnected callback on success
 * - handleDisconnect throws on failure
 * - Prevents closing dialog while disconnecting
 */

import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useGmailDisconnect } from '../../../../src/renderer/src/hooks/integrations/useGmailDisconnect';

// Mock window.kg
const mockInvoke = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  (window as any).kg = {
    invoke: mockInvoke,
  };
});

afterEach(() => {
  delete (window as any).kg;
});

describe('useGmailDisconnect', () => {
  it('has correct initial state', () => {
    const { result } = renderHook(() => useGmailDisconnect());

    expect(result.current.dialogOpen).toBe(false);
    expect(result.current.disconnecting).toBe(false);
    expect(result.current.pendingSuggestionsCount).toBe(0);
    expect(result.current.isScanning).toBe(false);
  });

  it('opens dialog and fetches context data', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === 'suggestion:list') {
        return Promise.resolve({
          success: true,
          data: [{ id: '1' }, { id: '2' }, { id: '3' }],
        });
      }
      if (channel === 'datasource:gmail:scan:status') {
        return Promise.resolve({
          success: true,
          data: { status: 'idle' },
        });
      }
      return Promise.resolve({ success: true });
    });

    const { result } = renderHook(() => useGmailDisconnect());

    await act(async () => {
      await result.current.openDialog();
    });

    expect(result.current.dialogOpen).toBe(true);
    expect(result.current.pendingSuggestionsCount).toBe(3);
    expect(result.current.isScanning).toBe(false);
  });

  it('detects active scan when opening dialog', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === 'suggestion:list') {
        return Promise.resolve({ success: true, data: [] });
      }
      if (channel === 'datasource:gmail:scan:status') {
        return Promise.resolve({
          success: true,
          data: { status: 'scanning' },
        });
      }
      return Promise.resolve({ success: true });
    });

    const { result } = renderHook(() => useGmailDisconnect());

    await act(async () => {
      await result.current.openDialog();
    });

    expect(result.current.isScanning).toBe(true);
  });

  it('closes dialog when not disconnecting', () => {
    const { result } = renderHook(() => useGmailDisconnect());

    act(() => {
      result.current.closeDialog();
    });

    expect(result.current.dialogOpen).toBe(false);
  });

  it('calls datasource:gmail:disconnect IPC and onDisconnected on success', async () => {
    const onDisconnected = vi.fn();
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === 'datasource:gmail:disconnect') {
        return Promise.resolve({
          success: true,
          data: {
            disconnected: true,
            integration_id: 'int-123',
            suggestions_cleared: 5,
            scan_cancelled: false,
          },
        });
      }
      if (channel === 'suggestion:list') {
        return Promise.resolve({ success: true, data: [] });
      }
      if (channel === 'datasource:gmail:scan:status') {
        return Promise.resolve({ success: true, data: { status: 'idle' } });
      }
      return Promise.resolve({ success: true });
    });

    const { result } = renderHook(() =>
      useGmailDisconnect({ onDisconnected })
    );

    // Open dialog first
    await act(async () => {
      await result.current.openDialog();
    });

    // Disconnect
    await act(async () => {
      await result.current.handleDisconnect();
    });

    expect(mockInvoke).toHaveBeenCalledWith('datasource:gmail:disconnect', {});
    expect(onDisconnected).toHaveBeenCalledOnce();
    expect(result.current.dialogOpen).toBe(false);
    expect(result.current.disconnecting).toBe(false);
  });

  it('disconnects even when scan is active (handler cancels internally)', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === 'datasource:gmail:disconnect') {
        return Promise.resolve({
          success: true,
          data: { disconnected: true, scan_cancelled: true },
        });
      }
      if (channel === 'suggestion:list') {
        return Promise.resolve({ success: true, data: [] });
      }
      if (channel === 'datasource:gmail:scan:status') {
        return Promise.resolve({
          success: true,
          data: { status: 'scanning' },
        });
      }
      return Promise.resolve({ success: true });
    });

    const { result } = renderHook(() => useGmailDisconnect());

    // Open dialog (sets isScanning = true)
    await act(async () => {
      await result.current.openDialog();
    });

    expect(result.current.isScanning).toBe(true);

    // Disconnect — handler cancels scan internally
    await act(async () => {
      await result.current.handleDisconnect();
    });

    expect(mockInvoke).toHaveBeenCalledWith('datasource:gmail:disconnect', {});
    // Scan cancellation is handled by the handler, not the hook
    expect(mockInvoke).not.toHaveBeenCalledWith('datasource:gmail:scan:cancel', {});
  });

  it('logs error and recovers when disconnect fails', async () => {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === 'datasource:gmail:disconnect') {
        return Promise.resolve({
          success: false,
          error: 'Disconnect failed',
        });
      }
      if (channel === 'suggestion:list') {
        return Promise.resolve({ success: true, data: [] });
      }
      if (channel === 'datasource:gmail:scan:status') {
        return Promise.resolve({ success: true, data: { status: 'idle' } });
      }
      return Promise.resolve({ success: true });
    });

    const { result } = renderHook(() => useGmailDisconnect());

    await act(async () => {
      await result.current.openDialog();
    });

    // Should not throw — errors are logged gracefully
    await act(async () => {
      await result.current.handleDisconnect();
    });

    // Should recover from error state
    expect(result.current.disconnecting).toBe(false);
  });

  it('handles errors gracefully when fetching context', async () => {
    mockInvoke.mockRejectedValue(new Error('IPC error'));

    const { result } = renderHook(() => useGmailDisconnect());

    await act(async () => {
      await result.current.openDialog();
    });

    // Should still open the dialog with default values
    expect(result.current.dialogOpen).toBe(true);
    expect(result.current.pendingSuggestionsCount).toBe(0);
    expect(result.current.isScanning).toBe(false);
  });
});
