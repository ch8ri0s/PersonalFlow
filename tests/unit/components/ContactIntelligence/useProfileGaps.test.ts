// SPDX-License-Identifier: EUPL-1.2
/**
 * useProfileGaps — Story 49.3 (AC7, AC8).
 * Live recompute on kg:change for this contact only, stale-response guard,
 * delta-only announcements with a silent first load, and unsubscribe.
 * Review fixes: unknown payload items dropped, list kept on refresh failure,
 * single-flight refetch, remount seeded from host memory.
 */
import React from 'react';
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

const { mockWarn } = vi.hoisted(() => ({ mockWarn: vi.fn() }));
vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: { warn: mockWarn, info: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  useProfileGaps,
  diffGapTypes,
  type ProfileGapMemory,
} from '../../../../src/renderer/src/components/ContactIntelligence/hooks/useProfileGaps';
import type { GapSignalView } from '../../../../src/renderer/src/ipc/operations/intelligenceOperations';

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
  let slot: { contactId: string; gaps: GapSignalView[] } | null = null;
  return {
    read: (contactId) => (slot?.contactId === contactId ? slot.gaps : null),
    write: (contactId, gaps) => {
      slot = { contactId, gaps };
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
  mockWarn.mockClear();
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

  it('reports a failed first load as error, never as an empty list', async () => {
    mockGapAnalysis.mockResolvedValueOnce({
      success: false,
      error: 'Service unavailable',
      code: 'SERVICE_UNAVAILABLE',
    });
    const { result } = renderHook(() => useProfileGaps('c1'));

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.error).toBe('Service unavailable');
    expect(result.current.gaps).toEqual([]);
    expect(result.current.announcement).toBeNull();
  });

  it('keeps the list and reports a refreshError when a refetch fails after ready', async () => {
    mockGapAnalysis.mockResolvedValueOnce(ok([gap('missing_email')]));
    const { result } = renderHook(() => useProfileGaps('c1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    mockGapAnalysis.mockResolvedValueOnce({
      success: false,
      error: 'Rate limit exceeded',
    });
    act(() => result.current.refetch());

    await waitFor(() =>
      expect(result.current.refreshError).toBe('Rate limit exceeded')
    );
    expect(result.current.status).toBe('ready');
    expect(result.current.error).toBeNull();
    expect(result.current.gaps.map((g) => g.gapType)).toEqual([
      'missing_email',
    ]);
    expect(result.current.announcement).toBeNull();
  });

  it('clears the refreshError on the next successful refetch', async () => {
    mockGapAnalysis.mockResolvedValueOnce(ok([gap('missing_email')]));
    const { result } = renderHook(() => useProfileGaps('c1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    mockGapAnalysis.mockRejectedValueOnce(new Error('ipc down'));
    act(() => result.current.refetch());
    await waitFor(() => expect(result.current.refreshError).toBe('ipc down'));

    mockGapAnalysis.mockResolvedValueOnce(ok([]));
    act(() => result.current.refetch());

    await waitFor(() => expect(result.current.refreshError).toBeNull());
    expect(result.current.gaps).toEqual([]);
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

  it('coalesces a burst of triggers into one in-flight and one trailing request', async () => {
    mockGapAnalysis.mockResolvedValueOnce(ok([]));
    const { result, rerender } = renderHook(
      ({ key }) => useProfileGaps('c1', key),
      { initialProps: { key: 0 } }
    );
    await waitFor(() => expect(result.current.status).toBe('ready'));

    const first = deferred<unknown>();
    mockGapAnalysis.mockReturnValueOnce(first.promise);
    mockGapAnalysis.mockResolvedValueOnce(ok([gap('missing_phone')]));
    // kg:change + refreshKey bump + a manual refetch within one request.
    emit([{ entityType: 'contact', operation: 'updated', entityId: 'c1' }]);
    rerender({ key: 1 });
    act(() => result.current.refetch());
    expect(mockGapAnalysis).toHaveBeenCalledTimes(2); // initial + one in flight

    await act(async () => first.resolve(ok([gap('missing_email')])));

    await waitFor(() =>
      expect(result.current.gaps.map((g) => g.gapType)).toEqual([
        'missing_phone',
      ])
    );
    expect(mockGapAnalysis).toHaveBeenCalledTimes(3); // exactly one trailing
  });

  it('keeps single flight across a contact switch A→B→A and drops the stale A response', async () => {
    const a1 = deferred<unknown>();
    const b = deferred<unknown>();
    const a2 = deferred<unknown>();
    mockGapAnalysis
      .mockReturnValueOnce(a1.promise)
      .mockReturnValueOnce(b.promise)
      .mockReturnValueOnce(a2.promise);
    const { result, rerender } = renderHook(({ id }) => useProfileGaps(id), {
      initialProps: { id: 'c1' },
    });
    rerender({ id: 'c2' });
    rerender({ id: 'c1' });
    expect(mockGapAnalysis).toHaveBeenCalledTimes(3);

    // The superseded first A request lands late (out of order for contact A).
    await act(async () => a1.resolve(ok([gap('missing_email')])));
    expect(result.current.status).toBe('loading');
    expect(result.current.gaps).toEqual([]);

    // Its loop must not have released the second A loop's slot.
    act(() => result.current.refetch());
    expect(mockGapAnalysis).toHaveBeenCalledTimes(3);

    mockGapAnalysis.mockResolvedValueOnce(ok([gap('missing_phone')]));
    await act(async () => a2.resolve(ok([gap('missing_phone')])));
    await act(async () => b.resolve(ok([gap('orphan', 'c2')])));

    await waitFor(() => expect(mockGapAnalysis).toHaveBeenCalledTimes(4));
    expect(result.current.gaps.map((g) => g.gapType)).toEqual([
      'missing_phone',
    ]);
  });

  it('fires no trailing request after unmount', async () => {
    mockGapAnalysis.mockResolvedValueOnce(ok([]));
    const { result, unmount } = renderHook(() => useProfileGaps('c1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    const pending = deferred<unknown>();
    mockGapAnalysis.mockReturnValueOnce(pending.promise);
    act(() => result.current.refetch());
    act(() => result.current.refetch()); // queues a trailing request

    unmount();
    await act(async () => pending.resolve(ok([])));

    expect(mockGapAnalysis).toHaveBeenCalledTimes(2);
  });

  it('switches contact after a ready load: loading, old gaps and refreshError gone, silent first result', async () => {
    mockGapAnalysis.mockResolvedValueOnce(ok([gap('missing_email')]));
    const { result, rerender } = renderHook(({ id }) => useProfileGaps(id), {
      initialProps: { id: 'c1' },
    });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    mockGapAnalysis.mockResolvedValueOnce({ success: false, error: 'x' });
    act(() => result.current.refetch());
    await waitFor(() => expect(result.current.refreshError).toBe('x'));

    const c2 = deferred<unknown>();
    mockGapAnalysis.mockReturnValueOnce(c2.promise);
    rerender({ id: 'c2' });

    expect(result.current.status).toBe('loading');
    expect(result.current.gaps).toEqual([]);
    expect(result.current.refreshError).toBeNull();
    await act(async () => c2.resolve(ok([gap('missing_phone', 'c2')])));
    expect(result.current.status).toBe('ready');
    expect(result.current.announcement).toBeNull();
  });

  it('treats a non-empty payload of only unknown gaps as an error, never complete', async () => {
    const unknown = [
      { ...gap('missing_email'), gapType: 'missing_birthday' },
    ] as unknown as GapSignalView[];
    mockGapAnalysis.mockResolvedValueOnce(ok(unknown));
    const { result } = renderHook(() => useProfileGaps('c1'));

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.gaps).toEqual([]);
  });

  it('keeps the shown list with a refreshError when a refetch returns only unknown gaps', async () => {
    mockGapAnalysis.mockResolvedValueOnce(ok([gap('missing_email')]));
    const { result } = renderHook(() => useProfileGaps('c1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    mockGapAnalysis.mockResolvedValueOnce(
      ok([
        { ...gap('missing_email'), severity: 'critical' },
      ] as unknown as GapSignalView[])
    );
    act(() => result.current.refetch());

    await waitFor(() => expect(result.current.refreshError).not.toBeNull());
    expect(result.current.status).toBe('ready');
    expect(result.current.gaps.map((g) => g.gapType)).toEqual([
      'missing_email',
    ]);
  });

  it('reaches ready under StrictMode double effects', async () => {
    mockGapAnalysis.mockResolvedValue(ok([gap('missing_email')]));
    const { result } = renderHook(() => useProfileGaps('c1'), {
      wrapper: React.StrictMode,
    });

    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.gaps).toHaveLength(1);
  });

  it('drops a gap type or severity the renderer does not know, warning once per value', async () => {
    const unknownType = {
      ...gap('missing_email'),
      gapType: 'missing_birthday',
    };
    const unknownSeverity = { ...gap('missing_phone'), severity: 'critical' };
    mockGapAnalysis.mockResolvedValue(
      ok([
        unknownType,
        gap('missing_linkedin'),
        unknownSeverity,
      ] as unknown as GapSignalView[])
    );
    const { result } = renderHook(() => useProfileGaps('c1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    expect(result.current.gaps.map((g) => g.gapType)).toEqual([
      'missing_linkedin',
    ]);
    expect(mockWarn).toHaveBeenCalledTimes(2);

    act(() => result.current.refetch());
    await waitFor(() => expect(mockGapAnalysis).toHaveBeenCalledTimes(2));
    expect(mockWarn).toHaveBeenCalledTimes(2); // not again on refetch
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

  it('starts a remount ready from the remembered list and revalidates silently', async () => {
    const memory = makeMemory();
    memory.write('c1', [gap('missing_email')]);
    const pending = deferred<unknown>();
    mockGapAnalysis.mockReturnValueOnce(pending.promise);

    const { result } = renderHook(() => useProfileGaps('c1', 0, memory));

    expect(result.current.status).toBe('ready');
    expect(result.current.gaps.map((g) => g.gapType)).toEqual([
      'missing_email',
    ]);
    expect(mockGapAnalysis).toHaveBeenCalledTimes(1);
    await act(async () => pending.resolve(ok([gap('missing_email')])));
    expect(result.current.announcement).toBeNull();
  });

  it('keeps the first load of a newly opened contact silent despite memory', async () => {
    const memory = makeMemory();
    memory.write('c1', [gap('missing_email')]);
    mockGapAnalysis.mockResolvedValue(ok([gap('missing_phone', 'c2')]));

    const { result } = renderHook(() => useProfileGaps('c2', 0, memory));

    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.announcement).toBeNull();
    expect(memory.read('c2')?.map((g) => g.gapType)).toEqual(['missing_phone']);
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
