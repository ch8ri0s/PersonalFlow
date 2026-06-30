// @vitest-environment happy-dom
// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useNeighborCount } from '../useNeighborCount';

const mockInvoke = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  (window as any).kg = {
    invoke: mockInvoke,
  };
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useNeighborCount', () => {
  it('defers execution by 500ms', () => {
    const onUpdate = vi.fn();
    mockInvoke.mockResolvedValue({ success: true, data: [] });

    renderHook(() => useNeighborCount(['node-1'], onUpdate));

    // Should not have called invoke yet
    expect(mockInvoke).not.toHaveBeenCalled();

    // Advance 499ms — still no call
    vi.advanceTimersByTime(499);
    expect(mockInvoke).not.toHaveBeenCalled();

    // Advance to 500ms — call fires
    vi.advanceTimersByTime(1);
    expect(mockInvoke).toHaveBeenCalledWith('kg:relation:query', {
      from_entity_id: 'node-1',
    });
  });

  it('fires all queries in parallel via Promise.all', () => {
    const onUpdate = vi.fn();
    const nodeIds = ['n1', 'n2', 'n3'];
    mockInvoke.mockResolvedValue({ success: true, data: [] });

    renderHook(() => useNeighborCount(nodeIds, onUpdate));

    vi.advanceTimersByTime(500);

    // All 3 queries should fire at once
    expect(mockInvoke).toHaveBeenCalledTimes(3);
    expect(mockInvoke).toHaveBeenCalledWith('kg:relation:query', {
      from_entity_id: 'n1',
    });
    expect(mockInvoke).toHaveBeenCalledWith('kg:relation:query', {
      from_entity_id: 'n2',
    });
    expect(mockInvoke).toHaveBeenCalledWith('kg:relation:query', {
      from_entity_id: 'n3',
    });
  });

  it('calls onUpdate with correct count for each node', async () => {
    const onUpdate = vi.fn();
    mockInvoke.mockImplementation(
      (_channel: string, args: { from_entity_id: string }) => {
        if (args.from_entity_id === 'n1') {
          return Promise.resolve({
            success: true,
            data: [{ id: 'r1' }, { id: 'r2' }, { id: 'r3' }],
          });
        }
        return Promise.resolve({
          success: true,
          data: [{ id: 'r4' }],
        });
      }
    );

    renderHook(() => useNeighborCount(['n1', 'n2'], onUpdate));

    vi.advanceTimersByTime(500);

    // Flush promises
    await vi.waitFor(() => {
      expect(onUpdate).toHaveBeenCalledTimes(2);
    });

    expect(onUpdate).toHaveBeenCalledWith('n1', 3);
    expect(onUpdate).toHaveBeenCalledWith('n2', 1);
  });

  it('calls onUpdate with 0 on error', async () => {
    const onUpdate = vi.fn();
    mockInvoke.mockRejectedValue(new Error('Network error'));

    renderHook(() => useNeighborCount(['n1'], onUpdate));

    vi.advanceTimersByTime(500);

    await vi.waitFor(() => {
      expect(onUpdate).toHaveBeenCalledTimes(1);
    });

    expect(onUpdate).toHaveBeenCalledWith('n1', 0);
  });

  it('does nothing when nodeIds is empty', () => {
    const onUpdate = vi.fn();
    renderHook(() => useNeighborCount([], onUpdate));

    vi.advanceTimersByTime(1000);
    expect(mockInvoke).not.toHaveBeenCalled();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('falls into the catch and reports 0 when the consumer callback throws', async () => {
    // The IPC client never rejects (it wraps errors as { success:false }), so the
    // hook's catch only fires when the onUpdate callback itself throws. Verify the
    // hook still attempts the 0-count fallback in that case.
    const onUpdate = vi.fn().mockImplementationOnce(() => {
      throw new Error('consumer boom');
    });
    mockInvoke.mockResolvedValue({ success: true, data: [{ id: 'r1' }] });

    renderHook(() => useNeighborCount(['n1'], onUpdate));
    vi.advanceTimersByTime(500);

    await vi.waitFor(() => {
      expect(onUpdate).toHaveBeenCalledTimes(2);
    });

    // First call (success path) carried the real count and threw;
    // the catch retried with a 0 fallback.
    expect(onUpdate).toHaveBeenNthCalledWith(1, 'n1', 1);
    expect(onUpdate).toHaveBeenNthCalledWith(2, 'n1', 0);
  });

  it('cleans up timer on unmount before firing', () => {
    const onUpdate = vi.fn();
    mockInvoke.mockResolvedValue({ success: true, data: [] });

    const { unmount } = renderHook(() => useNeighborCount(['n1'], onUpdate));

    vi.advanceTimersByTime(200);
    unmount();
    vi.advanceTimersByTime(500);

    expect(mockInvoke).not.toHaveBeenCalled();
  });
});
