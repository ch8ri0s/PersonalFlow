// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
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
  RECORD_REFRESH_DEBOUNCE_MS,
  useRecordChangeRefresh,
} from '../../../src/renderer/src/hooks/domain/useRecordChangeRefresh';

const change = (entityId: string, operation = 'updated') => ({
  entityId,
  operation,
});
const emit = (kind: string, ...changes: unknown[]) =>
  bus.listeners.get(kind)?.(changes);

describe('useRecordChangeRefresh', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    bus.listeners.clear();
    bus.unsubscribe.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('refreshes once for a burst of changes to the open record', () => {
    const refresh = vi.fn();
    renderHook(() => useRecordChangeRefresh('contact', 'c1', refresh));

    emit('contact', change('c1'));
    emit('contact', change('c1'));
    expect(refresh).not.toHaveBeenCalled();

    vi.advanceTimersByTime(RECORD_REFRESH_DEBOUNCE_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('matches a record listed in a coalesced change', () => {
    const refresh = vi.fn();
    renderHook(() => useRecordChangeRefresh('company', 'co2', refresh));

    emit('company', { ...change('co1'), entityIds: ['co1', 'co2'] });
    vi.advanceTimersByTime(RECORD_REFRESH_DEBOUNCE_MS);

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('ignores other records and deletions', () => {
    const refresh = vi.fn();
    renderHook(() => useRecordChangeRefresh('contact', 'c1', refresh));

    emit('contact', change('c2'));
    emit('contact', change('c1', 'deleted'));
    vi.advanceTimersByTime(RECORD_REFRESH_DEBOUNCE_MS);

    expect(refresh).not.toHaveBeenCalled();
  });

  it('does not subscribe without an id and cleans up on unmount', () => {
    const refresh = vi.fn();
    renderHook(() => useRecordChangeRefresh('contact', undefined, refresh));
    expect(bus.listeners.size).toBe(0);

    const { unmount } = renderHook(() =>
      useRecordChangeRefresh('contact', 'c1', refresh)
    );
    emit('contact', change('c1'));
    unmount();
    vi.advanceTimersByTime(RECORD_REFRESH_DEBOUNCE_MS);

    expect(bus.unsubscribe).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
  });
});
