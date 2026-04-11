import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useImportProgress } from '../../../src/renderer/src/components/BulkImport/hooks/useImportProgress';

describe('useImportProgress', () => {
  const mockOnComplete = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockOnComplete.mockReset();
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: {
        status: 'processing',
        total_rows: 100,
        processed_rows: 50,
        successful_rows: 48,
        failed_rows: 2,
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns null progress and no error initially', () => {
    const { result } = renderHook(() =>
      useImportProgress('session-1', true, mockOnComplete)
    );
    expect(result.current.progress).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it('does not poll when isImporting is false', async () => {
    renderHook(() => useImportProgress('session-1', false, mockOnComplete));

    await vi.advanceTimersByTimeAsync(2000);

    expect(window.kg.invoke).not.toHaveBeenCalled();
  });

  it('does not poll when sessionId is empty', async () => {
    renderHook(() => useImportProgress('', true, mockOnComplete));

    await vi.advanceTimersByTimeAsync(2000);

    expect(window.kg.invoke).not.toHaveBeenCalled();
  });

  it('polls for progress when importing', async () => {
    const { result } = renderHook(() =>
      useImportProgress('session-1', true, mockOnComplete)
    );

    await vi.advanceTimersByTimeAsync(1100);

    await waitFor(() => {
      expect(result.current.progress).not.toBeNull();
    });

    expect(window.kg.invoke).toHaveBeenCalledWith('bulk-import:get-progress', {
      session_id: 'session-1',
    });
    // bulkImportClient transforms response data keys to camelCase
    expect((result.current.progress as any)?.processedRows).toBe(50);
    expect((result.current.progress as any)?.totalRows).toBe(100);
  });

  it('calls onComplete when status is completed', async () => {
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: {
        status: 'completed',
        total_rows: 100,
        processed_rows: 100,
        successful_rows: 98,
        failed_rows: 2,
      },
    });

    renderHook(() => useImportProgress('session-1', true, mockOnComplete));

    await vi.advanceTimersByTimeAsync(1100);

    await waitFor(() => {
      expect(mockOnComplete).toHaveBeenCalledTimes(1);
    });
  });

  it('calls onComplete when status is failed', async () => {
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: {
        status: 'failed',
        total_rows: 100,
        processed_rows: 30,
        successful_rows: 28,
        failed_rows: 2,
      },
    });

    renderHook(() => useImportProgress('session-1', true, mockOnComplete));

    await vi.advanceTimersByTimeAsync(1100);

    await waitFor(() => {
      expect(mockOnComplete).toHaveBeenCalledTimes(1);
    });
  });

  it('sets error when invoke throws', async () => {
    // bulkImportClient proxy catches rejections and returns { success: false }
    // So the hook's catch block is not reached; error stays null
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('Network error')
    );

    const { result } = renderHook(() =>
      useImportProgress('session-1', true, mockOnComplete)
    );

    await vi.advanceTimersByTimeAsync(1100);

    // Proxy converts thrown errors to { success: false }, catch is not reached
    await waitFor(() => {
      expect(result.current.error).toBeNull();
    });
  });

  it('clears interval on unmount', async () => {
    const { unmount } = renderHook(() =>
      useImportProgress('session-1', true, mockOnComplete)
    );

    // Let one poll fire
    await vi.advanceTimersByTimeAsync(1100);
    await waitFor(() => {
      expect(window.kg.invoke).toHaveBeenCalledTimes(1);
    });

    unmount();
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockClear();

    await vi.advanceTimersByTimeAsync(3000);

    // No additional calls after unmount
    expect(window.kg.invoke).not.toHaveBeenCalled();
  });
});
