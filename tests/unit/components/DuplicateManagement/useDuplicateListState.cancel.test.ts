// SPDX-License-Identifier: EUPL-1.2
/**
 * PERF-02 — the Duplicates page state hook exposes cancel + live progress.
 *
 * The view can only render an escape hatch if the state hook forwards the
 * domain hook's cancel and the shared scan-progress feed.
 *
 * @vitest-environment happy-dom
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

const mockCancelScan = vi.hoisted(() => vi.fn());
const mockFindAllDuplicates = vi.hoisted(() => vi.fn());
const mockGetGroups = vi.hoisted(() => vi.fn());
const mockUseDuplicateScanProgress = vi.hoisted(() => vi.fn());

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
      findAllDuplicates: mockFindAllDuplicates,
      cancelScan: mockCancelScan,
      clearError: vi.fn(),
    }),
    useDuplicateScanProgress: mockUseDuplicateScanProgress,
  };
});

import { useDuplicateListState } from '../../../../src/renderer/src/components/DuplicateManagement/hooks/useDuplicateListState';

describe('useDuplicateListState — cancel and progress', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseDuplicateScanProgress.mockReturnValue(null);
  });

  it('exposes a cancel handler that aborts the scan', async () => {
    const { result } = renderHook(() => useDuplicateListState());

    await act(async () => {
      await result.current.handleCancelScan();
    });

    expect(mockCancelScan).toHaveBeenCalledTimes(1);
  });

  it('surfaces null progress before the first tick', () => {
    const { result } = renderHook(() => useDuplicateListState());

    expect(result.current.scanProgress).toBeNull();
  });

  it('surfaces live scan progress from the shared feed', async () => {
    mockUseDuplicateScanProgress.mockReturnValue({
      percent: 41,
      stage: 'Compare',
    });

    const { result } = renderHook(() => useDuplicateListState());

    await waitFor(() => {
      expect(result.current.scanProgress).toEqual({
        percent: 41,
        stage: 'Compare',
      });
    });
  });

  it('keeps the cancel handler stable across renders', () => {
    const { result, rerender } = renderHook(() => useDuplicateListState());
    const first = result.current.handleCancelScan;

    rerender();

    expect(result.current.handleCancelScan).toBe(first);
  });

  it('lists everything queued for review by default (0.65)', async () => {
    renderHook(() => useDuplicateListState());

    await waitFor(() =>
      expect(mockGetGroups).toHaveBeenCalledWith(
        expect.objectContaining({ confidenceMin: 0.65, offset: 0 })
      )
    );
  });

  it('starts from the filters it is given and reports every change', async () => {
    const onFiltersChange = vi.fn();
    const { result } = renderHook(() =>
      useDuplicateListState({
        initialFilters: {
          status: 'pending',
          entityType: 'Company',
          confidenceMin: 0.8,
          page: 2,
        },
        onFiltersChange,
      })
    );

    expect(result.current.statusFilter).toBe('pending');
    expect(result.current.entityTypeFilter).toBe('Company');
    expect(result.current.confidenceMin).toBe(0.8);
    expect(result.current.currentPage).toBe(2);

    act(() => result.current.handleEntityTypeFilterChange('Contact'));

    await waitFor(() =>
      expect(onFiltersChange).toHaveBeenLastCalledWith({
        status: 'pending',
        entityType: 'Contact',
        confidenceMin: 0.8,
        page: 0,
      })
    );
  });
});
