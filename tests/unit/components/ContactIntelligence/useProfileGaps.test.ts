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
    expect(mockGapAnalysis).toHaveBeenCalledWith({ entityId: 'c1' });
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
