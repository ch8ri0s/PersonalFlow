// SPDX-License-Identifier: EUPL-1.2
/**
 * useRecordLabels (M9): names and kinds for the contacts / companies a task
 * links to, fetched once per id.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const { getBatch } = vi.hoisted(() => ({ getBatch: vi.fn() }));

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  kgEntityClient: { getBatch },
}));

import { useRecordLabels } from '../../../../src/renderer/src/hooks/domain/useRecordLabels';

beforeEach(() => {
  getBatch.mockReset();
});

describe('useRecordLabels', () => {
  it('returns an empty map and makes no call without ids', () => {
    const { result } = renderHook(() => useRecordLabels([]));
    expect(result.current.size).toBe(0);
    expect(getBatch).not.toHaveBeenCalled();
  });

  it('resolves names and types', async () => {
    getBatch.mockResolvedValue({
      success: true,
      data: [
        { id: 'c1', type: 'Contact', name: 'Anna Smith' },
        { id: 'k1', type: 'Company', name: 'Acme' },
      ],
    });
    const { result } = renderHook(() => useRecordLabels(['c1', 'k1']));
    await waitFor(() => expect(result.current.size).toBe(2));
    expect(result.current.get('c1')).toEqual({
      id: 'c1',
      name: 'Anna Smith',
      kind: 'contact',
    });
    expect(result.current.get('k1')).toEqual({
      id: 'k1',
      name: 'Acme',
      kind: 'company',
    });
    expect(getBatch).toHaveBeenCalledWith({ ids: ['c1', 'k1'] });
  });

  it('only fetches ids it has not seen, and ignores other entity kinds', async () => {
    getBatch.mockResolvedValueOnce({
      success: true,
      data: [{ id: 'c1', type: 'Contact', name: 'Anna' }],
    });
    const { result, rerender } = renderHook(({ ids }) => useRecordLabels(ids), {
      initialProps: { ids: ['c1'] },
    });
    await waitFor(() => expect(result.current.size).toBe(1));

    getBatch.mockResolvedValueOnce({
      success: true,
      data: [
        { id: 'c2', type: 'Contact', name: 'Ben' },
        { id: 't1', type: 'Tag', name: 'vip' },
      ],
    });
    rerender({ ids: ['c1', 'c2', 't1'] });
    await waitFor(() => expect(result.current.has('c2')).toBe(true));
    expect(getBatch).toHaveBeenLastCalledWith({ ids: ['c2', 't1'] });
    expect(result.current.has('t1')).toBe(false);
  });

  it('a failed lookup leaves the map unchanged', async () => {
    getBatch.mockResolvedValue({ success: false, error: 'boom' });
    const { result } = renderHook(() => useRecordLabels(['c1']));
    await waitFor(() => expect(getBatch).toHaveBeenCalled());
    expect(result.current.size).toBe(0);
  });

  it('a thrown lookup leaves the map unchanged', async () => {
    getBatch.mockRejectedValue(new Error('ipc down'));
    const { result } = renderHook(() => useRecordLabels(['c1']));
    await waitFor(() => expect(getBatch).toHaveBeenCalled());
    expect(result.current.size).toBe(0);
  });
});
