/**
 * @vitest-environment happy-dom
 *
 * useRecordTimeline — stale-response protection for overlapping pagination
 * and full refreshes (AD-16).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import type {
  TimelineEvent,
  TimelinePage,
} from '../../../src/renderer/src/ipc/operations/timelineOperations';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  subscribe: vi.fn(() => () => {}),
}));

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  timelineClient: { get: mocks.get },
}));

vi.mock('../../../src/renderer/src/services/UnifiedDataService', () => ({
  dataService: { subscribe: mocks.subscribe },
}));

import { useRecordTimeline } from '../../../src/renderer/src/hooks/domain/useRecordTimeline';

const email: TimelineEvent = {
  id: 'email-1',
  kind: 'interaction',
  occurredAt: '2026-03-10T10:00:00.000Z',
  data: { interactionType: 'email', source: 'gmail' },
};

const note: TimelineEvent = {
  id: 'note-1',
  kind: 'note',
  occurredAt: '2026-03-09T10:00:00.000Z',
  data: { noteId: 'note-1', title: 'Current note' },
};

const staleMerge: TimelineEvent = {
  id: 'merge-1',
  kind: 'merge',
  occurredAt: '2026-03-08T10:00:00.000Z',
  data: {
    mergeId: 'merge-1',
    mergedCount: 2,
    sourceEntityNames: ['Old duplicate'],
    mergedBy: 'user',
    strategy: 'manual',
    isUndone: false,
  },
};

const ok = (events: TimelineEvent[], nextCursor: string | null = null) => ({
  success: true,
  data: { events, nextCursor } satisfies TimelinePage,
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('useRecordTimeline', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('discards a superseded loadMore response when the kind filter refetches', async () => {
    mocks.get.mockResolvedValueOnce(ok([email], 'cursor-1'));
    const { result, rerender } = renderHook(
      ({ kinds }) =>
        useRecordTimeline({ entityId: 'contact-1', kinds, enabled: true }),
      { initialProps: { kinds: ['interaction'] as const } }
    );
    await waitFor(() => expect(result.current.status).toBe('ready'));

    const stalePage = deferred<ReturnType<typeof ok>>();
    mocks.get.mockReturnValueOnce(stalePage.promise);
    act(() => result.current.loadMore());
    expect(result.current.isLoadingMore).toBe(true);

    mocks.get.mockResolvedValueOnce(ok([note]));
    rerender({ kinds: ['note'] as const });
    await waitFor(() => expect(result.current.events).toEqual([note]));

    await act(async () => {
      stalePage.resolve(ok([staleMerge]));
      await stalePage.promise;
    });

    expect(result.current.events).toEqual([note]);
    expect(result.current.nextCursor).toBeNull();
    expect(result.current.isLoadingMore).toBe(false);
    expect(result.current.status).toBe('ready');
    expect(mocks.get).toHaveBeenNthCalledWith(2, {
      entityId: 'contact-1',
      kinds: ['interaction'],
      limit: 25,
      beforeCursor: 'cursor-1',
    });
    expect(mocks.get).toHaveBeenNthCalledWith(3, {
      entityId: 'contact-1',
      kinds: ['note'],
      limit: 25,
    });
  });
});
