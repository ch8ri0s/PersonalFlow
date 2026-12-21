// SPDX-License-Identifier: EUPL-1.2
/**
 * useGapReview — Story 49.5 (AC5, AC7, AC8, AC10).
 * Paging through the typed client (page size from the response), a page that
 * empties out, a failed page change that keeps the list, coalesced recomputes
 * (one load for a burst, every contact's delta announced), causes dropped
 * when superseded or failed, silent refresh on delete, and `kg:change` for
 * listed contacts only.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

const { mockGapReview, mockSubscribe, subscribers } = vi.hoisted(() => {
  const subscribers: Array<(changes: unknown[]) => void> = [];
  return {
    mockGapReview: vi.fn(),
    subscribers,
    mockSubscribe: vi.fn((_type: string, cb: (changes: unknown[]) => void) => {
      subscribers.push(cb);
      return () => {
        const i = subscribers.indexOf(cb);
        if (i > -1) subscribers.splice(i, 1);
      };
    }),
  };
});

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  intelligenceDirectClient: { gapReview: mockGapReview },
}));

vi.mock('../../../../src/renderer/src/services/UnifiedDataService', () => ({
  dataService: { subscribe: mockSubscribe },
}));

import {
  useGapReview,
  RECOMPUTE_COALESCE_MS,
} from '../../../../src/renderer/src/components/ContactIntelligence/hooks/useGapReview';
import type {
  GapReviewItemView,
  GapType,
} from '../../../../src/renderer/src/ipc/operations/intelligenceOperations';

const item = (
  entityId: string,
  gapTypes: GapType[],
  displayName: string | null = entityId
): GapReviewItemView => ({
  entityId,
  displayName,
  lastInteractionAt: null,
  gaps: gapTypes.map((gapType) => ({
    entityId,
    gapType,
    severity: 'high',
    description: 'backend',
    recommendedAction: 'backend',
    confidence: 1,
    daysSince: null,
  })),
});

type Focus = Array<{ entityId: string; item: GapReviewItemView | null }>;

const page = (
  items: GapReviewItemView[],
  extra: { totalContacts?: number; page?: number; focus?: Focus } = {}
) => ({
  success: true,
  data: {
    items,
    totalContacts: items.length,
    page: 1,
    pageSize: 50,
    ...extra,
  },
});

const change = (entityId: string, operation = 'updated') => {
  act(() => {
    for (const cb of subscribers) cb([{ entityId, operation }]);
  });
};

beforeEach(() => {
  mockGapReview.mockReset();
  subscribers.length = 0;
});

async function loaded(options?: Parameters<typeof useGapReview>[0]) {
  const hook = renderHook(() => useGapReview(options));
  await waitFor(() => expect(hook.result.current.status).not.toBe('loading'));
  return hook;
}

/** Waits past the coalescing window and the load it starts. */
async function settle() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, RECOMPUTE_COALESCE_MS + 20));
  });
}

describe('useGapReview — paging', () => {
  it('loads the initial page through the typed client and takes the page size from the response', async () => {
    mockGapReview.mockResolvedValue(
      page([item('a', ['missing_email'])], { page: 2, totalContacts: 51 })
    );
    const onPageChange = vi.fn();

    const { result } = await loaded({ initialPage: 2, onPageChange });

    expect(mockGapReview).toHaveBeenCalledWith({ page: 2 });
    expect(result.current.status).toBe('ready');
    expect(result.current.pageSize).toBe(50);
    expect(result.current.page).toBe(2);
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it('reports an error state, never an empty ready list, when the first load fails', async () => {
    mockGapReview.mockResolvedValue({ success: false, error: 'boom' });

    const { result } = await loaded();

    expect(result.current.status).toBe('error');
    expect(result.current.error).toBe('boom');

    mockGapReview.mockResolvedValue(page([]));
    act(() => result.current.refetch());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.items).toEqual([]);
  });

  it('treats a thrown client call as a failure', async () => {
    mockGapReview.mockRejectedValue(new Error('ipc down'));

    const { result } = await loaded();

    expect(result.current.status).toBe('error');
    expect(result.current.error).toBe('ipc down');
  });

  it('steps back when the requested page emptied out', async () => {
    mockGapReview.mockResolvedValueOnce(
      page([item('a', ['missing_email'])], { totalContacts: 51 })
    );
    const { result } = await loaded();

    mockGapReview
      .mockResolvedValueOnce(page([], { page: 3, totalContacts: 51 }))
      .mockResolvedValueOnce(
        page([item('z', ['missing_phone'])], { page: 2, totalContacts: 51 })
      );
    act(() => result.current.goToPage(3));

    await waitFor(() => expect(result.current.page).toBe(2));
    expect(mockGapReview).toHaveBeenLastCalledWith({ page: 2 });
    expect(result.current.items.map((i) => i.entityId)).toEqual(['z']);
  });

  it('is busy during a page change, and keeps the list with pageError when it fails', async () => {
    mockGapReview.mockResolvedValueOnce(
      page([item('a', ['missing_email'])], { totalContacts: 60 })
    );
    const { result } = await loaded();

    let reject!: (value: unknown) => void;
    mockGapReview.mockReturnValueOnce(new Promise((r) => (reject = r)));
    act(() => result.current.goToPage(2));
    expect(result.current.busy).toBe(true);

    await act(async () => reject({ success: false, error: 'offline' }));

    expect(result.current.busy).toBe(false);
    expect(result.current.status).toBe('ready');
    expect(result.current.pageError).toBe('offline');
    expect(result.current.items.map((i) => i.entityId)).toEqual(['a']);

    mockGapReview.mockResolvedValueOnce(
      page([item('b', ['missing_phone'])], { page: 2, totalContacts: 60 })
    );
    act(() => result.current.refetch());
    await waitFor(() => expect(result.current.page).toBe(2));
    expect(mockGapReview).toHaveBeenLastCalledWith({ page: 2 });
    expect(result.current.pageError).toBeNull();
  });
});

describe('useGapReview — recompute (AC7, AC8)', () => {
  it('serves a burst of requests and kg:change events with ONE load and announces every contact', async () => {
    mockGapReview.mockResolvedValueOnce(
      page([
        item('a', ['missing_email', 'missing_phone'], 'Ada'),
        item('b', ['missing_email'], 'Bob'),
      ])
    );
    const { result } = await loaded();
    mockGapReview.mockClear();
    mockGapReview.mockResolvedValue(
      page([item('a', ['missing_phone'], 'Ada')], {
        focus: [
          { entityId: 'a', item: item('a', ['missing_phone'], 'Ada') },
          { entityId: 'b', item: null },
        ],
      })
    );

    act(() => result.current.requestRecompute('a', 'dismiss'));
    change('a');
    change('b');
    await settle();

    expect(mockGapReview).toHaveBeenCalledTimes(1);
    expect(mockGapReview).toHaveBeenCalledWith({
      page: 1,
      focusEntityIds: ['a', 'b'],
    });
    expect(result.current.announcement?.deltas).toEqual([
      {
        entityId: 'a',
        displayName: 'Ada',
        appeared: [],
        resolved: ['missing_email'],
        left: false,
        cause: 'dismiss',
      },
      {
        entityId: 'b',
        displayName: 'Bob',
        appeared: [],
        resolved: ['missing_email'],
        left: true,
      },
    ]);
    expect(result.current.settled?.ids).toEqual(['a', 'b']);
  });

  it('stays silent when a recompute changes nothing', async () => {
    mockGapReview.mockResolvedValueOnce(page([item('a', ['missing_email'])]));
    const { result } = await loaded();
    mockGapReview.mockResolvedValueOnce(
      page([item('a', ['missing_email'])], {
        focus: [{ entityId: 'a', item: item('a', ['missing_email']) }],
      })
    );

    act(() => result.current.requestRecompute('a'));
    await settle();

    expect(result.current.announcement).toBeNull();
  });

  it('refreshes a deleted contact silently, with no "fixed" announcement', async () => {
    mockGapReview.mockResolvedValueOnce(page([item('a', ['missing_email'])]));
    const { result } = await loaded();
    mockGapReview.mockResolvedValueOnce(
      page([], { focus: [{ entityId: 'a', item: null }] })
    );

    change('a', 'deleted');
    await settle();

    expect(result.current.items).toEqual([]);
    expect(result.current.announcement).toBeNull();
  });

  it('refreshes every contact of a coalesced kg:change, not only the first id', async () => {
    mockGapReview.mockResolvedValueOnce(
      page([item('a', ['missing_email']), item('b', ['missing_phone'])])
    );
    await loaded();
    mockGapReview.mockClear();
    mockGapReview.mockResolvedValue(
      page([], {
        focus: [
          { entityId: 'a', item: null },
          { entityId: 'b', item: null },
        ],
      })
    );

    act(() => {
      for (const cb of subscribers)
        cb([{ entityId: 'a', entityIds: ['a', 'b'], operation: 'deleted' }]);
    });
    await settle();

    expect(mockGapReview).toHaveBeenCalledWith({
      page: 1,
      focusEntityIds: ['a', 'b'],
    });
  });

  it('keeps the last known list, marks the contacts and drops the cause when a recompute fails', async () => {
    mockGapReview.mockResolvedValueOnce(page([item('a', ['missing_email'])]));
    const { result } = await loaded();

    mockGapReview.mockResolvedValueOnce({ success: false, error: 'boom' });
    act(() => result.current.requestRecompute('a', 'dismiss'));
    await settle();

    expect(result.current.status).toBe('ready');
    expect(result.current.items.map((i) => i.entityId)).toEqual(['a']);
    expect(result.current.recomputeFailed.has('a')).toBe(true);

    mockGapReview.mockResolvedValueOnce(
      page([], { focus: [{ entityId: 'a', item: null }] })
    );
    act(() => result.current.requestRecompute('a'));
    await settle();

    expect(result.current.recomputeFailed.has('a')).toBe(false);
    expect(result.current.announcement?.deltas[0]).not.toHaveProperty('cause');
  });

  it('drops the cause of a recompute that a page change supersedes', async () => {
    mockGapReview.mockResolvedValueOnce(
      page([item('a', ['missing_email'])], { totalContacts: 60 })
    );
    const { result } = await loaded();

    let resolveStale!: (value: unknown) => void;
    mockGapReview.mockReturnValueOnce(new Promise((r) => (resolveStale = r)));
    act(() => result.current.requestRecompute('a', 'dismiss'));
    await settle();
    mockGapReview.mockResolvedValueOnce(
      page([item('z', ['missing_phone'])], { page: 2, totalContacts: 60 })
    );
    act(() => result.current.goToPage(2));
    await waitFor(() => expect(result.current.page).toBe(2));
    await act(async () =>
      resolveStale(page([], { focus: [{ entityId: 'a', item: null }] }))
    );

    expect(result.current.items.map((i) => i.entityId)).toEqual(['z']);
    expect(result.current.announcement).toBeNull();
  });

  it('cancels a queued recompute when the view unmounts', async () => {
    mockGapReview.mockResolvedValueOnce(page([item('a', ['missing_email'])]));
    const { result, unmount } = await loaded();
    mockGapReview.mockClear();

    act(() => result.current.requestRecompute('a', 'dismiss'));
    unmount();
    await settle();

    expect(mockGapReview).not.toHaveBeenCalled();
  });

  it('ignores kg:change for contacts not on the page', async () => {
    mockGapReview.mockResolvedValueOnce(page([item('a', ['missing_email'])]));
    await loaded();
    mockGapReview.mockClear();

    change('not-listed');
    await settle();

    expect(mockGapReview).not.toHaveBeenCalled();
  });
});
