// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * DW-338: the Duplicates queue reloads its current page when a review group
 * is queued in the background.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const mockGetGroups = vi.hoisted(() => vi.fn());
const queueRefresh = vi.hoisted(() => ({
  current: null as null | (() => void),
}));

vi.mock('../../../../src/renderer/src/hooks', async () => {
  const actual = await vi.importActual<
    typeof import('../../../../src/renderer/src/hooks')
  >('../../../../src/renderer/src/hooks');
  return {
    ...actual,
    useDuplicateDetection: () => ({
      groups: [],
      isLoading: false,
      error: null,
      totalCount: 0,
      hasMore: false,
      getGroups: mockGetGroups,
      findAllDuplicates: vi.fn(),
      cancelScan: vi.fn(),
      clearError: vi.fn(),
    }),
    useDuplicateScanProgress: () => null,
  };
});

vi.mock(
  '../../../../src/renderer/src/hooks/domain/useDuplicateQueueChangeRefresh',
  () => ({
    useDuplicateQueueChangeRefresh: (refresh: () => void) => {
      queueRefresh.current = refresh;
    },
  })
);

import { useDuplicateListState } from '../../../../src/renderer/src/components/DuplicateManagement/hooks/useDuplicateListState';

describe('useDuplicateListState — queue announcement (DW-338)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queueRefresh.current = null;
  });

  it('reloads the current page and filters on a queue announcement', async () => {
    renderHook(() => useDuplicateListState());
    await waitFor(() => expect(mockGetGroups).toHaveBeenCalledTimes(1));
    const firstParams = mockGetGroups.mock.calls[0][0];

    expect(queueRefresh.current).toBeTypeOf('function');
    queueRefresh.current?.();

    expect(mockGetGroups).toHaveBeenCalledTimes(2);
    expect(mockGetGroups.mock.calls[1][0]).toEqual(firstParams);
  });
});
