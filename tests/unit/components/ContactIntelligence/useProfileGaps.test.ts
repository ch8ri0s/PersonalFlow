// SPDX-License-Identifier: EUPL-1.2
/**
 * useProfileGaps — Story 49.3 (AC7, AC8).
 * Live recompute on kg:change for this contact only, stale-response guard,
 * delta-only announcements with a silent first load, and unsubscribe.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

const { mockGapAnalysis, mockSubscribe, mockUnsubscribe, subscribers } =
  vi.hoisted(() => {
    const subscribers: Array<(changes: unknown[]) => void> = [];
    const mockUnsubscribe = vi.fn();
    return {
      mockGapAnalysis: vi.fn(),
      mockUnsubscribe,
      subscribers,
      mockSubscribe: vi.fn(
        (_type: string, cb: (changes: unknown[]) => void) => {
          subscribers.push(cb);
          return () => {
            mockUnsubscribe();
            const i = subscribers.indexOf(cb);
            if (i > -1) subscribers.splice(i, 1);
          };
        }
      ),
    };
  });

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  intelligenceDirectClient: { gapAnalysis: mockGapAnalysis },
}));

vi.mock('../../../../src/renderer/src/services/UnifiedDataService', () => ({
  dataService: { subscribe: mockSubscribe },
}));

import {
  useProfileGaps,
  diffGapTypes,
  announcedDelta,
  type ProfileGapMemory,
} from '../../../../src/renderer/src/components/ContactIntelligence/hooks/useProfileGaps';
import type {
  GapSignalView,
  GapType,
} from '../../../../src/renderer/src/ipc/operations/intelligenceOperations';

const gap = (
  gapType: GapSignalView['gapType'],
  entityId = 'c1'
): GapSignalView => ({
  entityId,
  gapType,
  severity: 'medium',
  description: 'backend',
  recommendedAction: 'backend',
  confidence: 1,
  daysSince: null,
});

/** Mirrors useProfileGapHost's single-slot memory. */
function makeMemory(): ProfileGapMemory {
  let slot: { contactId: string; gapTypes: GapType[] } | null = null;
  return {
    read: (contactId) => (slot?.contactId === contactId ? slot.gapTypes : null),
    write: (contactId, gapTypes) => {
      slot = { contactId, gapTypes };
    },
  };
}

const ok = (data: GapSignalView[]) => ({ success: true, data });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function emit(changes: unknown[]) {
  act(() => {
    subscribers.forEach((cb) => cb(changes));
  });
}

beforeEach(() => {
  mockGapAnalysis.mockReset();
  mockSubscribe.mockClear();
  mockUnsubscribe.mockClear();
  subscribers.length = 0;
});

describe('useProfileGaps', () => {
  it('loads the contact gaps, starting in loading and silent on first load', async () => {
    mockGapAnalysis.mockResolvedValue(ok([gap('missing_email')]));

    const { result } = renderHook(() => useProfileGaps('c1'));

    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.gaps.map((g) => g.gapType)).toEqual([
      'missing_email',
    ]);
    expect(result.current.announcement).toBeNull();
    expect(mockGapAnalysis).toHaveBeenCalledWith({
      entityId: 'c1',
      includeDismissed: true,
    });
    expect(mockSubscribe).toHaveBeenCalledWith('contact', expect.any(Function));
  });

  it('refetches on a kg:change for this contact, not for another contact', async () => {
    mockGapAnalysis.mockResolvedValue(ok([]));
    const { result } = renderHook(() => useProfileGaps('c1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(mockGapAnalysis).toHaveBeenCalledTimes(1);

    emit([{ entityType: 'contact', operation: 'updated', entityId: 'c2' }]);
    expect(mockGapAnalysis).toHaveBeenCalledTimes(1);

    emit([{ entityType: 'contact', operation: 'updated', entityId: 'c1' }]);
    await waitFor(() => expect(mockGapAnalysis).toHaveBeenCalledTimes(2));
  });

  it('refetches when the host bumps refreshKey', async () => {
    mockGapAnalysis.mockResolvedValue(ok([]));
    const { result, rerender } = renderHook(
      ({ key }) => useProfileGaps('c1', key),
      { initialProps: { key: 0 } }
    );
    await waitFor(() => expect(result.current.status).toBe('ready'));

    rerender({ key: 1 });

    await waitFor(() => expect(mockGapAnalysis).toHaveBeenCalledTimes(2));
  });

  it('announces only the gap types that appeared or resolved', async () => {
    mockGapAnalysis.mockResolvedValueOnce(
      ok([gap('missing_email'), gap('missing_phone')])
    );
    const { result } = renderHook(() => useProfileGaps('c1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    mockGapAnalysis.mockResolvedValueOnce(
      ok([gap('missing_phone'), gap('missing_linkedin')])
    );
    act(() => result.current.refetch());

    await waitFor(() => expect(result.current.announcement).not.toBeNull());
    expect(result.current.announcement).toMatchObject({
      appeared: ['missing_linkedin'],
      resolved: ['missing_email'],
    });
  });

  it('does not announce when a refetch returns the same gap set', async () => {
    mockGapAnalysis.mockResolvedValue(ok([gap('missing_email')]));
    const { result } = renderHook(() => useProfileGaps('c1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    act(() => result.current.refetch());
    await waitFor(() => expect(mockGapAnalysis).toHaveBeenCalledTimes(2));

    expect(result.current.announcement).toBeNull();
  });

  it('keeps the list on screen while revalidating', async () => {
    mockGapAnalysis.mockResolvedValueOnce(ok([gap('missing_email')]));
    const { result } = renderHook(() => useProfileGaps('c1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    const pending = deferred<unknown>();
    mockGapAnalysis.mockReturnValueOnce(pending.promise);
    act(() => result.current.refetch());

    expect(result.current.status).toBe('ready');
    expect(result.current.gaps).toHaveLength(1);
    await act(async () => pending.resolve(ok([])));
  });

  it('reports a failed result as error, never as an empty list, and announces nothing', async () => {
    mockGapAnalysis.mockResolvedValueOnce(ok([gap('missing_email')]));
    const { result } = renderHook(() => useProfileGaps('c1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    mockGapAnalysis.mockResolvedValueOnce({
      success: false,
      error: 'Service unavailable',
      code: 'SERVICE_UNAVAILABLE',
    });
    act(() => result.current.refetch());

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.error).toBe('Service unavailable');
    expect(result.current.announcement).toBeNull();
  });

  it('treats a thrown invoke as an error', async () => {
    mockGapAnalysis.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useProfileGaps('c1'));

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.error).toBe('boom');
  });

  it('shows loading again on a retry after an error', async () => {
    mockGapAnalysis.mockResolvedValueOnce({ success: false, error: 'x' });
    const { result } = renderHook(() => useProfileGaps('c1'));
    await waitFor(() => expect(result.current.status).toBe('error'));

    const pending = deferred<unknown>();
    mockGapAnalysis.mockReturnValueOnce(pending.promise);
    act(() => result.current.refetch());

    expect(result.current.status).toBe('loading');
    await act(async () => pending.resolve(ok([])));
    expect(result.current.status).toBe('ready');
  });

  it('drops a response for a previous contact', async () => {
    const first = deferred<unknown>();
    mockGapAnalysis.mockReturnValueOnce(first.promise);
    mockGapAnalysis.mockResolvedValueOnce(ok([gap('missing_phone', 'c2')]));

    const { result, rerender } = renderHook(({ id }) => useProfileGaps(id), {
      initialProps: { id: 'c1' },
    });
    rerender({ id: 'c2' });
    await waitFor(() => expect(result.current.status).toBe('ready'));

    await act(async () => first.resolve(ok([gap('missing_email', 'c1')])));

    expect(result.current.gaps.map((g) => g.entityId)).toEqual(['c2']);
    expect(result.current.announcement).toBeNull();
  });

  it('drops an older response that resolves after a newer one', async () => {
    mockGapAnalysis.mockResolvedValueOnce(ok([]));
    const { result } = renderHook(() => useProfileGaps('c1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    const older = deferred<unknown>();
    const newer = deferred<unknown>();
    mockGapAnalysis.mockReturnValueOnce(older.promise);
    mockGapAnalysis.mockReturnValueOnce(newer.promise);
    act(() => result.current.refetch());
    act(() => result.current.refetch());

    await act(async () => newer.resolve(ok([gap('missing_phone')])));
    await act(async () => older.resolve(ok([gap('missing_email')])));

    expect(result.current.gaps.map((g) => g.gapType)).toEqual([
      'missing_phone',
    ]);
  });

  it('ignores a deleted kg:change for this contact', async () => {
    mockGapAnalysis.mockResolvedValue(ok([]));
    const { result } = renderHook(() => useProfileGaps('c1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    emit([{ entityType: 'contact', operation: 'deleted', entityId: 'c1' }]);

    expect(mockGapAnalysis).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('ready');
  });

  it('diffs a remount against the host memory, announcing what resolved meanwhile', async () => {
    const memory = makeMemory();
    mockGapAnalysis.mockResolvedValueOnce(
      ok([gap('missing_email'), gap('stale_interaction')])
    );
    const first = renderHook(() => useProfileGaps('c1', 0, memory));
    await waitFor(() => expect(first.result.current.status).toBe('ready'));
    expect(first.result.current.announcement).toBeNull();
    first.unmount(); // e.g. the Notes tab took over

    mockGapAnalysis.mockResolvedValueOnce(ok([gap('missing_email')]));
    const second = renderHook(() => useProfileGaps('c1', 0, memory));

    await waitFor(() =>
      expect(second.result.current.announcement).toMatchObject({
        appeared: [],
        resolved: ['stale_interaction'],
      })
    );
  });

  it('keeps the first load of a newly opened contact silent despite memory', async () => {
    const memory = makeMemory();
    memory.write('c1', ['missing_email']);
    mockGapAnalysis.mockResolvedValue(ok([gap('missing_phone', 'c2')]));

    const { result } = renderHook(() => useProfileGaps('c2', 0, memory));

    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.announcement).toBeNull();
    expect(memory.read('c2')).toEqual(['missing_phone']);
  });

  it('unsubscribes on unmount', async () => {
    mockGapAnalysis.mockResolvedValue(ok([]));
    const { result, unmount } = renderHook(() => useProfileGaps('c1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    unmount();

    expect(mockUnsubscribe).toHaveBeenCalled();
    expect(subscribers).toHaveLength(0);
  });
});

describe('diffGapTypes', () => {
  it('lists appeared and resolved types by gapType', () => {
    expect(
      diffGapTypes(
        ['orphan', 'missing_email'],
        ['missing_email', 'stale_interaction']
      )
    ).toEqual({ appeared: ['stale_interaction'], resolved: ['orphan'] });
  });
});

describe('useProfileGaps — dispositions (Story 49.4)', () => {
  const hidden = (
    gapType: GapSignalView['gapType'],
    action: 'dismiss' | 'snooze' = 'dismiss'
  ): GapSignalView => ({ ...gap(gapType), disposition: { action } });
  const open = (gapType: GapSignalView['gapType']): GapSignalView => ({
    ...gap(gapType),
    disposition: null,
  });

  it('keeps only open gaps and counts the hidden ones', async () => {
    mockGapAnalysis.mockResolvedValue(
      ok([open('missing_email'), hidden('missing_phone', 'snooze')])
    );
    const { result } = renderHook(() => useProfileGaps('c1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.gaps.map((g) => g.gapType)).toEqual([
      'missing_email',
    ]);
    expect(result.current.hiddenCount).toBe(1);
  });

  it('labels the delta after a disposition with its action, then forgets it', async () => {
    mockGapAnalysis.mockResolvedValue(
      ok([open('missing_email'), open('missing_phone')])
    );
    const { result } = renderHook(() => useProfileGaps('c1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    mockGapAnalysis.mockResolvedValue(
      ok([open('missing_email'), hidden('missing_phone')])
    );
    act(() => {
      result.current.markDisposition('dismiss');
      result.current.settleDisposition();
    });
    await waitFor(() =>
      expect(result.current.announcement).toMatchObject({
        resolved: ['missing_phone'],
        appeared: [],
        cause: 'dismiss',
      })
    );

    // A later, unrelated change is announced without a cause.
    mockGapAnalysis.mockResolvedValue(ok([hidden('missing_phone')]));
    act(() => result.current.refetch());
    await waitFor(() =>
      expect(result.current.announcement).toMatchObject({
        resolved: ['missing_email'],
      })
    );
    expect(result.current.announcement!.cause).toBeUndefined();
  });

  it('forgets the cause on a settle that changes nothing visible', async () => {
    mockGapAnalysis.mockResolvedValue(
      ok([open('missing_email'), hidden('missing_phone')])
    );
    const { result } = renderHook(() => useProfileGaps('c1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    act(() => {
      result.current.markDisposition('clear');
      result.current.settleDisposition();
    });
    await waitFor(() => expect(mockGapAnalysis).toHaveBeenCalledTimes(2));

    mockGapAnalysis.mockResolvedValue(
      ok([open('missing_email'), open('missing_phone')])
    );
    act(() => result.current.refetch());
    await waitFor(() =>
      expect(result.current.announcement).toMatchObject({
        appeared: ['missing_phone'],
      })
    );
    expect(result.current.announcement!.cause).toBeUndefined();
  });

  it('counts the gaps grouped under a hidden orphan as one disposition', async () => {
    mockGapAnalysis.mockResolvedValue(
      ok([hidden('orphan'), hidden('missing_email'), hidden('missing_phone')])
    );
    const { result } = renderHook(() => useProfileGaps('c1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.hiddenCount).toBe(1);
  });

  it('a superseding load consumes the cause owed by a superseded settle', async () => {
    mockGapAnalysis.mockResolvedValue(
      ok([open('missing_email'), open('missing_phone')])
    );
    const { result } = renderHook(() => useProfileGaps('c1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    const settle = deferred<ReturnType<typeof ok>>();
    mockGapAnalysis.mockReturnValueOnce(settle.promise);
    act(() => {
      result.current.markDisposition('clear');
      result.current.settleDisposition();
    });
    // A kg:change refetch supersedes the settle and changes nothing visible.
    mockGapAnalysis.mockResolvedValueOnce(
      ok([open('missing_email'), open('missing_phone')])
    );
    act(() => result.current.refetch());
    await waitFor(() => expect(mockGapAnalysis).toHaveBeenCalledTimes(3));
    await act(async () => {
      settle.resolve(ok([open('missing_email'), open('missing_phone')]));
    });

    // The cause must not leak into the next, unrelated delta.
    mockGapAnalysis.mockResolvedValue(ok([open('missing_email')]));
    act(() => result.current.refetch());
    await waitFor(() =>
      expect(result.current.announcement).toMatchObject({
        resolved: ['missing_phone'],
      })
    );
    expect(result.current.announcement!.cause).toBeUndefined();
  });

  it('a failed settle load drops the cause', async () => {
    mockGapAnalysis.mockResolvedValue(
      ok([open('missing_email'), open('missing_phone')])
    );
    const { result } = renderHook(() => useProfileGaps('c1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    mockGapAnalysis.mockResolvedValueOnce({ success: false, error: 'x' });
    act(() => {
      result.current.markDisposition('dismiss');
      result.current.settleDisposition();
    });
    await waitFor(() => expect(result.current.status).toBe('error'));

    // The next delta, unrelated to the failed write, carries no cause.
    mockGapAnalysis.mockResolvedValue(ok([open('missing_email')]));
    act(() => result.current.refetch());
    await waitFor(() =>
      expect(result.current.announcement).toMatchObject({
        resolved: ['missing_phone'],
      })
    );
    expect(result.current.announcement!.cause).toBeUndefined();
  });

  it('announces a hidden orphan resolving as one change (AC13)', async () => {
    mockGapAnalysis.mockResolvedValue(
      ok([hidden('orphan'), hidden('missing_email'), hidden('missing_phone')])
    );
    const { result } = renderHook(() => useProfileGaps('c1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.gaps).toEqual([]);

    mockGapAnalysis.mockResolvedValue(
      ok([open('missing_email'), open('missing_phone')])
    );
    act(() => result.current.refetch());
    await waitFor(() =>
      expect(result.current.announcement).toMatchObject({
        resolved: ['orphan'],
        appeared: [],
      })
    );
  });
});

describe('announcedDelta', () => {
  const none = { cause: null, hiddenOrphanResolved: false };

  it('is the plain diff without a cause', () => {
    expect(
      announcedDelta(['orphan', 'missing_email'], ['missing_phone'], none)
    ).toEqual({
      appeared: ['missing_phone'],
      resolved: ['orphan', 'missing_email'],
    });
  });

  it('collapses a disposition touching orphan to the orphan alone', () => {
    expect(
      announcedDelta(['orphan', 'missing_email', 'missing_phone'], [], {
        cause: 'dismiss',
        hiddenOrphanResolved: false,
      })
    ).toEqual({ appeared: [], resolved: ['orphan'] });
    expect(
      announcedDelta([], ['orphan', 'missing_email'], {
        cause: 'clear',
        hiddenOrphanResolved: false,
      })
    ).toEqual({ appeared: ['orphan'], resolved: [] });
  });

  it('keeps a disposition delta that does not touch orphan', () => {
    expect(
      announcedDelta(['missing_email', 'missing_phone'], ['missing_email'], {
        cause: 'snooze',
        hiddenOrphanResolved: false,
      })
    ).toEqual({ appeared: [], resolved: ['missing_phone'] });
  });

  it('reports a hidden orphan resolving as the orphan resolving', () => {
    expect(
      announcedDelta([], ['missing_email', 'missing_phone'], {
        cause: null,
        hiddenOrphanResolved: true,
      })
    ).toEqual({ appeared: [], resolved: ['orphan'] });
  });
});
