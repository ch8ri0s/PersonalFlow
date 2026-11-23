// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 */
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getAvailableTags = vi.hoisted(() => vi.fn());

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  contactClient: { getAvailableTags },
}));

import { useBulkAvailableTags } from '../../../../src/renderer/src/components/ContactTable/hooks/useBulkAvailableTags';

describe('useBulkAvailableTags', () => {
  beforeEach(() => {
    getAvailableTags.mockReset();
  });

  it('does not fetch while no tags dialog is open', () => {
    const { result } = renderHook(() => useBulkAvailableTags(false));

    expect(getAvailableTags).not.toHaveBeenCalled();
    expect(result.current).toEqual([]);
  });

  it('fetches the tags when a dialog opens', async () => {
    getAvailableTags.mockResolvedValue({
      success: true,
      data: { tags: ['vip', 'lead'] },
    });

    const { result, rerender } = renderHook(
      ({ enabled }) => useBulkAvailableTags(enabled),
      { initialProps: { enabled: false } }
    );
    rerender({ enabled: true });

    await waitFor(() => expect(result.current).toEqual(['vip', 'lead']));
    expect(getAvailableTags).toHaveBeenCalledWith({ limit: 50 });
  });

  it('keeps the previous list when the fetch fails or is unsuccessful', async () => {
    getAvailableTags.mockResolvedValueOnce({
      success: true,
      data: { tags: ['vip'] },
    });
    const { result, rerender } = renderHook(
      ({ enabled }) => useBulkAvailableTags(enabled),
      { initialProps: { enabled: true } }
    );
    await waitFor(() => expect(result.current).toEqual(['vip']));

    getAvailableTags.mockResolvedValueOnce({ success: false });
    rerender({ enabled: false });
    rerender({ enabled: true });
    await waitFor(() => expect(getAvailableTags).toHaveBeenCalledTimes(2));

    getAvailableTags.mockRejectedValueOnce(new Error('ipc down'));
    rerender({ enabled: false });
    rerender({ enabled: true });
    await waitFor(() => expect(getAvailableTags).toHaveBeenCalledTimes(3));

    expect(result.current).toEqual(['vip']);
  });
});
