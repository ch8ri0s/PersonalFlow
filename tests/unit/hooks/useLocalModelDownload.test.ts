// SPDX-License-Identifier: EUPL-1.2
/**
 * useLocalModelDownload — unit tests for the auto-trigger + progress hook.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

// Mutable mocks shared across tests
let progressListener: ((data: any) => void) | null = null;
const mockRedownloadLocalModel = vi.fn();

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  aiClient: {
    redownloadLocalModel: (...args: any[]) => mockRedownloadLocalModel(...args),
  },
  aiEvents: {
    on: (_: string, cb: (data: any) => void) => {
      progressListener = cb;
      return () => {
        progressListener = null;
      };
    },
    off: vi.fn(),
  },
}));

import { useLocalModelDownload } from '../../../src/renderer/src/components/settings/panels/useLocalModelDownload';

function tFn(key: string): string {
  return key;
}

describe('useLocalModelDownload', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    progressListener = null;
    mockRedownloadLocalModel.mockResolvedValue({ success: true });
  });

  it('auto-triggers download on mount when mode=local, not installed, not deleted', async () => {
    renderHook(() =>
      useLocalModelDownload({
        mode: 'local',
        localModelInstalled: false,
        localModelDeletedByUser: false,
        setLocalModelDeletedByUser: vi.fn(),
        loadLocalModelInfo: vi.fn(),
        showMessage: vi.fn(),
        t: tFn as any,
      })
    );
    await waitFor(() => {
      expect(mockRedownloadLocalModel).toHaveBeenCalled();
    });
  });

  it('does NOT auto-trigger when user explicitly deleted the model', async () => {
    renderHook(() =>
      useLocalModelDownload({
        mode: 'local',
        localModelInstalled: false,
        localModelDeletedByUser: true,
        setLocalModelDeletedByUser: vi.fn(),
        loadLocalModelInfo: vi.fn(),
        showMessage: vi.fn(),
        t: tFn as any,
      })
    );
    // Give any mount effects a chance to run
    await new Promise((r) => setTimeout(r, 10));
    expect(mockRedownloadLocalModel).not.toHaveBeenCalled();
  });

  it('does NOT auto-trigger when mode is not local', async () => {
    renderHook(() =>
      useLocalModelDownload({
        mode: 'cloud',
        localModelInstalled: false,
        localModelDeletedByUser: false,
        setLocalModelDeletedByUser: vi.fn(),
        loadLocalModelInfo: vi.fn(),
        showMessage: vi.fn(),
        t: tFn as any,
      })
    );
    await new Promise((r) => setTimeout(r, 10));
    expect(mockRedownloadLocalModel).not.toHaveBeenCalled();
  });

  it('surfaces progress events into state', async () => {
    const { result } = renderHook(() =>
      useLocalModelDownload({
        mode: 'local',
        localModelInstalled: true, // skip auto-trigger
        localModelDeletedByUser: false,
        setLocalModelDeletedByUser: vi.fn(),
        loadLocalModelInfo: vi.fn(),
        showMessage: vi.fn(),
        t: tFn as any,
      })
    );
    await waitFor(() => {
      expect(progressListener).not.toBeNull();
    });
    act(() => {
      progressListener?.({
        status: 'progress',
        file: 'model.onnx',
        progress: 42,
        loaded: 420,
        total: 1000,
      });
    });
    expect(result.current.download.active).toBe(true);
    expect(result.current.download.percent).toBe(42);
    expect(result.current.download.currentFile).toBe('model.onnx');
  });

  it('marks download as complete on ready event', async () => {
    const loadLocalModelInfo = vi.fn();
    const { result } = renderHook(() =>
      useLocalModelDownload({
        mode: 'local',
        localModelInstalled: true,
        localModelDeletedByUser: false,
        setLocalModelDeletedByUser: vi.fn(),
        loadLocalModelInfo,
        showMessage: vi.fn(),
        t: tFn as any,
      })
    );
    await waitFor(() => {
      expect(progressListener).not.toBeNull();
    });
    act(() => {
      progressListener?.({ status: 'ready', modelId: 'gemma-3-1b' });
    });
    expect(result.current.download.active).toBe(false);
    expect(result.current.download.percent).toBe(100);
    expect(loadLocalModelInfo).toHaveBeenCalled();
  });

  it('surfaces error and flags model as deleted on error event', async () => {
    const setDeleted = vi.fn();
    const { result } = renderHook(() =>
      useLocalModelDownload({
        mode: 'local',
        localModelInstalled: true,
        localModelDeletedByUser: false,
        setLocalModelDeletedByUser: setDeleted,
        loadLocalModelInfo: vi.fn(),
        showMessage: vi.fn(),
        t: tFn as any,
      })
    );
    await waitFor(() => {
      expect(progressListener).not.toBeNull();
    });
    act(() => {
      progressListener?.({ status: 'error', error: 'network failed' });
    });
    expect(result.current.download.active).toBe(false);
    expect(result.current.download.error).toBe('network failed');
    expect(setDeleted).toHaveBeenCalledWith(true);
  });
});
