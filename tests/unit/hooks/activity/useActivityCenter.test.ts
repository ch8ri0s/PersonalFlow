import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useActivityCenter } from '../../../../src/renderer/src/hooks/activity/useActivityCenter';

// Mock useServiceReadiness to always report ready
vi.mock('../../../../src/renderer/src/hooks/app/useServiceReadiness', () => ({
  useServiceReadiness: () => ({ ready: true }),
}));

// Helper to create mock activity data (camelCase as returned by preload)
function mockActivity(overrides: Record<string, unknown> = {}) {
  return {
    id: 'act-1',
    workflowType: 'gmail_scan',
    status: 'running',
    title: 'Gmail Scan',
    currentStage: 'Scanning',
    totalStages: 3,
    completedStages: 1,
    progressPercent: 33,
    itemsTotal: 1500,
    itemsProcessed: 500,
    startedAt: '2026-02-18T10:00:00Z',
    completedAt: null,
    estimatedRemainingSeconds: 120,
    errorMessage: null,
    retryCount: 0,
    context: null,
    createdAt: '2026-02-18T10:00:00Z',
    updatedAt: '2026-02-18T10:01:00Z',
    ...overrides,
  };
}

import {
  resetHiddenSourcesForTests as resetHiddenSourcesForListTests,
  setHiddenSourcesForTests as setHiddenSourcesForListTests,
} from '../../../../src/renderer/src/hooks/app/useHiddenSources';

// Story 89.2 (AD-31): these tests pin today's behaviour, so they run with the
// hidden-sources list inactive; list-active tests switch it back on.
beforeEach(() => {
  setHiddenSourcesForListTests([]);
});
afterEach(() => {
  resetHiddenSourcesForListTests();
});

describe('useActivityCenter', () => {
  let progressCallback: ((event: any) => void) | null = null;
  const mockUnsubscribe = vi.fn();

  beforeEach(() => {
    progressCallback = null;
    mockUnsubscribe.mockReset();

    (
      window.kg.activity.getActive as ReturnType<typeof vi.fn>
    ).mockResolvedValue({
      success: true,
      data: [],
    });
    (
      window.kg.activity.getRecent as ReturnType<typeof vi.fn>
    ).mockResolvedValue({
      success: true,
      data: [],
    });
    (
      window.kg.activity.onProgress as ReturnType<typeof vi.fn>
    ).mockImplementation((cb: (event: any) => void) => {
      progressCallback = cb;
      return mockUnsubscribe;
    });
    (window.kg.activity.cancel as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: { cancelled: true },
    });
  });

  it('returns loading state initially', () => {
    const { result } = renderHook(() => useActivityCenter());
    expect(result.current.isLoading).toBe(true);
    expect(result.current.activities).toEqual([]);
  });

  it('fetches active and recent activities on mount', async () => {
    const activeActivity = mockActivity({ id: 'act-1', status: 'running' });
    const recentActivity = mockActivity({
      id: 'act-2',
      status: 'completed',
      completedAt: '2026-02-18T09:00:00Z',
    });

    (
      window.kg.activity.getActive as ReturnType<typeof vi.fn>
    ).mockResolvedValue({
      success: true,
      data: [activeActivity],
    });
    (
      window.kg.activity.getRecent as ReturnType<typeof vi.fn>
    ).mockResolvedValue({
      success: true,
      data: [recentActivity],
    });

    const { result } = renderHook(() => useActivityCenter());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.activities).toHaveLength(2);
    expect(result.current.activeCount).toBe(1);
    expect(result.current.recentActivities).toHaveLength(1);
  });

  it('deduplicates activities by id', async () => {
    const activity = mockActivity({ id: 'act-1', status: 'running' });

    (
      window.kg.activity.getActive as ReturnType<typeof vi.fn>
    ).mockResolvedValue({
      success: true,
      data: [activity],
    });
    (
      window.kg.activity.getRecent as ReturnType<typeof vi.fn>
    ).mockResolvedValue({
      success: true,
      data: [activity], // Same activity returned in both
    });

    const { result } = renderHook(() => useActivityCenter());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.activities).toHaveLength(1);
  });

  it('sorts active activities first, then recent by completedAt desc', async () => {
    (
      window.kg.activity.getActive as ReturnType<typeof vi.fn>
    ).mockResolvedValue({
      success: true,
      data: [mockActivity({ id: 'act-active', status: 'running' })],
    });
    (
      window.kg.activity.getRecent as ReturnType<typeof vi.fn>
    ).mockResolvedValue({
      success: true,
      data: [
        mockActivity({
          id: 'act-old',
          status: 'completed',
          completedAt: '2026-02-18T08:00:00Z',
        }),
        mockActivity({
          id: 'act-new',
          status: 'completed',
          completedAt: '2026-02-18T09:00:00Z',
        }),
      ],
    });

    const { result } = renderHook(() => useActivityCenter());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.activities[0].id).toBe('act-active');
    expect(result.current.activities[1].id).toBe('act-new');
    expect(result.current.activities[2].id).toBe('act-old');
  });

  it('subscribes to progress events and unsubscribes on unmount', async () => {
    const { unmount } = renderHook(() => useActivityCenter());

    expect(window.kg.activity.onProgress).toHaveBeenCalledOnce();
    expect(typeof progressCallback).toBe('function');

    unmount();
    expect(mockUnsubscribe).toHaveBeenCalledOnce();
  });

  it('updates activity from progress event', async () => {
    (
      window.kg.activity.getActive as ReturnType<typeof vi.fn>
    ).mockResolvedValue({
      success: true,
      data: [
        mockActivity({ id: 'act-1', status: 'running', itemsProcessed: 100 }),
      ],
    });

    const { result } = renderHook(() => useActivityCenter());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    // Simulate progress event
    act(() => {
      progressCallback?.({
        activityId: 'act-1',
        workflowType: 'gmail_scan',
        status: 'running',
        title: 'Gmail Scan',
        currentStage: 'Scanning',
        totalStages: 3,
        completedStages: 1,
        progressPercent: 50,
        itemsTotal: 1500,
        itemsProcessed: 750,
        estimatedRemainingSeconds: 60,
        errorMessage: null,
      });
    });

    expect(result.current.activities[0].itemsProcessed).toBe(750);
  });

  it('applies terminal status updates immediately', async () => {
    (
      window.kg.activity.getActive as ReturnType<typeof vi.fn>
    ).mockResolvedValue({
      success: true,
      data: [mockActivity({ id: 'act-1', status: 'running' })],
    });

    const { result } = renderHook(() => useActivityCenter());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    act(() => {
      progressCallback?.({
        activityId: 'act-1',
        workflowType: 'gmail_scan',
        status: 'completed',
        title: 'Gmail Scan',
        currentStage: null,
        totalStages: 3,
        completedStages: 3,
        progressPercent: 100,
        itemsTotal: 1500,
        itemsProcessed: 1500,
        estimatedRemainingSeconds: null,
        errorMessage: null,
      });
    });

    expect(result.current.activities[0].status).toBe('completed');
    expect(result.current.activeCount).toBe(0);
  });

  // DW-280 — the consent code reaches the activity item, live and from history.
  it('carries errorCode from a live failed progress event', async () => {
    (
      window.kg.activity.getActive as ReturnType<typeof vi.fn>
    ).mockResolvedValue({
      success: true,
      data: [mockActivity({ id: 'act-1', status: 'running' })],
    });

    const { result } = renderHook(() => useActivityCenter());
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    act(() => {
      progressCallback?.({
        activityId: 'act-1',
        workflowType: 'gmail_scan',
        status: 'failed',
        title: 'Gmail Scan',
        notificationTier: 'persistent',
        currentStage: null,
        totalStages: 3,
        completedStages: 1,
        progressPercent: 33,
        itemsTotal: 1500,
        itemsProcessed: 500,
        estimatedRemainingSeconds: null,
        errorMessage: 'Consent for Gmail is missing or has been withdrawn',
        errorCode: 'CONSENT_REQUIRED',
      });
    });

    expect(result.current.activities[0].errorCode).toBe('CONSENT_REQUIRED');
  });

  it.each([
    // The main process sends `context.error_code`; activityDirectClient
    // deep-camelCases it to `errorCode` on the way in, so this is the real
    // history path.
    [
      'stored error_code (camelCased by the client)',
      { error_code: 'CONSENT_UNAVAILABLE' },
      'CONSENT_UNAVAILABLE',
    ],
    ['no code', { source: 'gmail' }, null],
  ])(
    'reads errorCode from a persisted activity context (%s)',
    async (_label, context, expected) => {
      (
        window.kg.activity.getRecent as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: [
          mockActivity({
            id: 'act-9',
            status: 'failed',
            notificationTier: 'persistent',
            completedAt: '2026-02-18T09:00:00Z',
            errorMessage: 'Could not verify consent for Gmail',
            context,
          }),
        ],
      });

      const { result } = renderHook(() => useActivityCenter());
      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.activities[0].errorCode).toBe(expected);
    }
  );

  it('has a null errorCode for a persisted activity without one', async () => {
    (
      window.kg.activity.getActive as ReturnType<typeof vi.fn>
    ).mockResolvedValue({
      success: true,
      data: [mockActivity({ id: 'act-1', context: { source: 'gmail' } })],
    });

    const { result } = renderHook(() => useActivityCenter());
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.activities[0].errorCode).toBeNull();
  });

  it('adds new activity from progress event if not previously seen', async () => {
    const { result } = renderHook(() => useActivityCenter());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    act(() => {
      progressCallback?.({
        activityId: 'act-new',
        workflowType: 'bulk_import',
        status: 'running',
        title: 'CSV Import',
        currentStage: 'Validate',
        totalStages: 3,
        completedStages: 0,
        progressPercent: 0,
        itemsTotal: 100,
        itemsProcessed: 0,
        estimatedRemainingSeconds: 30,
        errorMessage: null,
      });
    });

    expect(result.current.activities).toHaveLength(1);
    expect(result.current.activities[0].id).toBe('act-new');
  });

  it('cancelActivity calls window.kg.activity.cancel', async () => {
    const { result } = renderHook(() => useActivityCenter());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    await act(async () => {
      await result.current.cancelActivity('act-1');
    });

    // activityDirectClient transforms params to snake_case
    expect(window.kg.activity.cancel).toHaveBeenCalledWith({
      activity_id: 'act-1',
    });
  });

  it('handles API failure gracefully', async () => {
    (
      window.kg.activity.getActive as ReturnType<typeof vi.fn>
    ).mockResolvedValue({
      success: false,
      error: 'Service unavailable',
    });
    (
      window.kg.activity.getRecent as ReturnType<typeof vi.fn>
    ).mockResolvedValue({
      success: false,
      error: 'Service unavailable',
    });

    const { result } = renderHook(() => useActivityCenter());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.activities).toEqual([]);
    expect(result.current.activeCount).toBe(0);
  });

  it('computes activeCount and recentActivities correctly', async () => {
    (
      window.kg.activity.getActive as ReturnType<typeof vi.fn>
    ).mockResolvedValue({
      success: true,
      data: [
        mockActivity({ id: 'a1', status: 'running' }),
        mockActivity({ id: 'a2', status: 'pending' }),
      ],
    });
    (
      window.kg.activity.getRecent as ReturnType<typeof vi.fn>
    ).mockResolvedValue({
      success: true,
      data: [
        mockActivity({ id: 'a3', status: 'completed' }),
        mockActivity({ id: 'a4', status: 'failed' }),
      ],
    });

    const { result } = renderHook(() => useActivityCenter());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.activeCount).toBe(2);
    expect(result.current.recentActivities).toHaveLength(2);
    expect(
      result.current.recentActivities.every(
        (a) => a.status !== 'running' && a.status !== 'pending'
      )
    ).toBe(true);
  });

  // Story 89.2 (AD-31): stored rows of a workflow only Gmail produces are
  // not listed, counted or offered for retry while Gmail is hidden.
  describe('hidden-source workflows (Story 89.2)', () => {
    const seed = () => {
      (
        window.kg.activity.getActive as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: [
          mockActivity({ id: 'scan', status: 'running' }),
          mockActivity({
            id: 'dupes',
            workflowType: 'duplicate_scan',
            status: 'running',
          }),
        ],
      });
      (
        window.kg.activity.getRecent as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: [
          mockActivity({
            id: 'source-scan',
            workflowType: 'data_source_scan',
            status: 'failed',
          }),
          mockActivity({
            id: 'pipeline',
            workflowType: 'suggestion_pipeline',
            status: 'completed',
          }),
        ],
      });
    };

    it('drops gmail_scan and data_source_scan rows while Gmail is hidden', async () => {
      setHiddenSourcesForListTests([
        'gmail',
        'linkedin',
        'calendar',
        'outlook',
      ]);
      seed();
      const { result } = renderHook(() => useActivityCenter());
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(result.current.activities.map((a) => a.id).sort()).toEqual([
        'dupes',
        'pipeline',
      ]);
      expect(result.current.activeCount).toBe(1);
      expect(result.current.recentActivities.map((a) => a.id)).toEqual([
        'pipeline',
      ]);
    });

    it('lists them while the list is inactive', async () => {
      seed();
      const { result } = renderHook(() => useActivityCenter());
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(result.current.activities).toHaveLength(4);
      expect(result.current.activeCount).toBe(2);
    });
  });

  // Story 15.4: Stage timestamp tracking
  describe('getStageTimestamps (Story 15.4)', () => {
    it('returns empty array initially', async () => {
      const { result } = renderHook(() => useActivityCenter());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.getStageTimestamps('act-1')).toEqual([]);
    });

    it('records timestamp when completedStages increments', async () => {
      (
        window.kg.activity.getActive as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: [
          mockActivity({ id: 'act-1', status: 'running', completedStages: 0 }),
        ],
      });

      const { result } = renderHook(() => useActivityCenter());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      // Simulate stage completion
      act(() => {
        progressCallback?.({
          activityId: 'act-1',
          workflowType: 'gmail_scan',
          status: 'running',
          title: 'Gmail Scan',
          currentStage: 'Extract',
          totalStages: 3,
          completedStages: 1,
          progressPercent: 33,
          itemsTotal: 1500,
          itemsProcessed: 500,
          estimatedRemainingSeconds: 60,
          errorMessage: null,
        });
      });

      const timestamps = result.current.getStageTimestamps('act-1');
      expect(timestamps).toHaveLength(1);
      expect(timestamps[0].stageIndex).toBe(0);
      expect(timestamps[0].completedAt).toBeTruthy();
    });

    it('accumulates timestamps across multiple stage transitions', async () => {
      (
        window.kg.activity.getActive as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: [
          mockActivity({ id: 'act-1', status: 'running', completedStages: 0 }),
        ],
      });

      const { result } = renderHook(() => useActivityCenter());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      // Advance Date.now so the second event also passes debounce check
      const realDateNow = Date.now;
      let fakeNow = realDateNow();
      vi.spyOn(Date, 'now').mockImplementation(() => fakeNow);

      // Stage 1 completes
      act(() => {
        progressCallback?.({
          activityId: 'act-1',
          workflowType: 'gmail_scan',
          status: 'running',
          title: 'Gmail Scan',
          currentStage: 'Extract',
          totalStages: 3,
          completedStages: 1,
          progressPercent: 33,
          itemsTotal: 1500,
          itemsProcessed: 500,
          estimatedRemainingSeconds: 60,
          errorMessage: null,
        });
      });

      // Advance time past the debounce interval (1000ms)
      fakeNow += 1100;

      // Stage 2 completes
      act(() => {
        progressCallback?.({
          activityId: 'act-1',
          workflowType: 'gmail_scan',
          status: 'running',
          title: 'Gmail Scan',
          currentStage: 'Suggest',
          totalStages: 3,
          completedStages: 2,
          progressPercent: 66,
          itemsTotal: 1500,
          itemsProcessed: 1000,
          estimatedRemainingSeconds: 30,
          errorMessage: null,
        });
      });

      vi.spyOn(Date, 'now').mockRestore();

      const timestamps = result.current.getStageTimestamps('act-1');
      expect(timestamps).toHaveLength(2);
      expect(timestamps[0].stageIndex).toBe(0);
      expect(timestamps[1].stageIndex).toBe(1);
    });
  });
});
