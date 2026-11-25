// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * DW-338: a Duplicates view refreshes on a `-dedup-check` announcement only.
 */
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = (changes: unknown[]) => void;
const bus = vi.hoisted(() => ({
  listeners: new Map<string, (changes: unknown[]) => void>(),
  unsubscribe: vi.fn(),
}));

vi.mock('../../../src/renderer/src/services/UnifiedDataService', () => ({
  dataService: {
    subscribe: (kind: string, listener: Listener) => {
      bus.listeners.set(kind, listener);
      return bus.unsubscribe;
    },
  },
}));

import {
  DUPLICATE_QUEUE_REFRESH_DEBOUNCE_MS,
  useDuplicateQueueChangeRefresh,
} from '../../../src/renderer/src/hooks/domain/useDuplicateQueueChangeRefresh';

const emit = (...changes: unknown[]) => bus.listeners.get('contact')?.(changes);

describe('useDuplicateQueueChangeRefresh', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    bus.listeners.clear();
    bus.unsubscribe.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('refreshes once after a duplicate-queue announcement', () => {
    const refresh = vi.fn();
    renderHook(() => useDuplicateQueueChangeRefresh(refresh));

    emit({ entityId: 'apple-contacts-dedup-check', operation: 'updated' });
    expect(refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(DUPLICATE_QUEUE_REFRESH_DEBOUNCE_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('matches an announcement id that is not first in a coalesced change', () => {
    const refresh = vi.fn();
    renderHook(() => useDuplicateQueueChangeRefresh(refresh));

    emit({
      entityId: 'contact-1',
      entityIds: ['contact-1', 'contact-create-dedup-check'],
      operation: 'updated',
    });
    vi.advanceTimersByTime(DUPLICATE_QUEUE_REFRESH_DEBOUNCE_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('ignores a change that carries no entity id (no throw)', () => {
    const refresh = vi.fn();
    renderHook(() => useDuplicateQueueChangeRefresh(refresh));

    expect(() => emit({ operation: 'updated' })).not.toThrow();
    vi.advanceTimersByTime(DUPLICATE_QUEUE_REFRESH_DEBOUNCE_MS);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('ignores ordinary contact edits', () => {
    const refresh = vi.fn();
    renderHook(() => useDuplicateQueueChangeRefresh(refresh));

    emit({ entityId: 'contact-1', operation: 'updated' });
    vi.advanceTimersByTime(DUPLICATE_QUEUE_REFRESH_DEBOUNCE_MS * 2);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('refreshes once for a burst of announcements', () => {
    const refresh = vi.fn();
    renderHook(() => useDuplicateQueueChangeRefresh(refresh));

    emit({ entityId: 'apple-contacts-dedup-check', operation: 'updated' });
    vi.advanceTimersByTime(DUPLICATE_QUEUE_REFRESH_DEBOUNCE_MS - 1);
    emit({ entityId: 'contact-create-dedup-check', operation: 'updated' });
    vi.advanceTimersByTime(DUPLICATE_QUEUE_REFRESH_DEBOUNCE_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('uses the latest refresh without resubscribing', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(
      ({ refresh }) => useDuplicateQueueChangeRefresh(refresh),
      { initialProps: { refresh: first } }
    );
    rerender({ refresh: second });

    emit({ entityId: 'apple-contacts-dedup-check', operation: 'updated' });
    vi.advanceTimersByTime(DUPLICATE_QUEUE_REFRESH_DEBOUNCE_MS);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(bus.unsubscribe).not.toHaveBeenCalled();
  });

  it('unsubscribes and drops a pending refresh on unmount', () => {
    const refresh = vi.fn();
    const { unmount } = renderHook(() =>
      useDuplicateQueueChangeRefresh(refresh)
    );

    emit({ entityId: 'apple-contacts-dedup-check', operation: 'updated' });
    unmount();
    vi.advanceTimersByTime(DUPLICATE_QUEUE_REFRESH_DEBOUNCE_MS);
    expect(refresh).not.toHaveBeenCalled();
    expect(bus.unsubscribe).toHaveBeenCalledTimes(1);
  });
});
