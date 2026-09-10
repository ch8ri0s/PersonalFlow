// SPDX-License-Identifier: EUPL-1.2
/**
 * PERF-02 — cancelling a find-all scan from the Duplicates page.
 *
 * Contact Intelligence already had a cancel path; the Duplicates page shares
 * the same main-process AbortController, so this hook needs the same escape
 * hatch — and must not present a deliberate cancellation as a failure.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const findAll = vi.fn();
const getGroups = vi.fn();
const cancelScan = vi.fn();

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  duplicateDirectClient: {
    findAll: (...args: unknown[]) => findAll(...args),
    getGroups: (...args: unknown[]) => getGroups(...args),
    cancelScan: (...args: unknown[]) => cancelScan(...args),
  },
}));

import { useDuplicateDetection } from '../../../src/renderer/src/hooks/domain/useDuplicateDetection';

describe('useDuplicateDetection — scan cancellation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getGroups.mockResolvedValue({
      success: true,
      data: { groups: [], total_count: 0, has_more: false },
    });
    cancelScan.mockResolvedValue({ success: true, data: { cancelled: true } });
  });

  it('asks the main process to abort the in-flight scan', async () => {
    const { result } = renderHook(() => useDuplicateDetection());

    await act(async () => {
      await result.current.cancelScan();
    });

    expect(cancelScan).toHaveBeenCalledTimes(1);
  });

  it('treats a cancelled scan as a non-error outcome', async () => {
    findAll.mockResolvedValue({
      success: false,
      code: 'CANCELLED',
      error: 'Deduplication cancelled',
    });
    const { result } = renderHook(() => useDuplicateDetection());

    await act(async () => {
      await result.current.findAllDuplicates({ entityType: 'Contact' });
    });

    expect(result.current.error).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it('still surfaces genuine scan failures', async () => {
    findAll.mockResolvedValue({
      success: false,
      error: 'Pipeline execution failed',
    });
    const { result } = renderHook(() => useDuplicateDetection());

    await act(async () => {
      await result.current.findAllDuplicates({ entityType: 'Contact' });
    });

    expect(result.current.error).toBe('Pipeline execution failed');
  });

  it('swallows cancel transport errors rather than blocking the UI', async () => {
    cancelScan.mockRejectedValue(new Error('channel closed'));
    const { result } = renderHook(() => useDuplicateDetection());

    await act(async () => {
      await expect(result.current.cancelScan()).resolves.toBeUndefined();
    });

    expect(result.current.error).toBeNull();
  });
});
