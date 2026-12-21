// SPDX-License-Identifier: EUPL-1.2
/**
 * UnifiedDataSubscriptionManager — notify() coalescing characterization
 * tests.
 *
 * PERF fix: every backend `kg:change` notification used to fan out to
 * subscribers immediately as a single-element `Change[]`, so a bulk
 * import/merge of N contacts triggered N full refetches per mounted
 * subscriber. `notify()` now buffers changes per entity type behind a
 * 150ms trailing debounce (`NOTIFY_DEBOUNCE_MS`) and delivers ONE merged
 * `Change[]` per entity type once the burst settles.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { UnifiedDataSubscriptionManager } from '../../../../../src/renderer/src/services/unifiedData/UnifiedDataSubscriptionManager';
import type { Change } from '../../../../../src/renderer/src/services/unifiedData/UnifiedDataFacade.types';

function makeChange(overrides: Partial<Change> = {}): Change {
  return {
    entityType: 'contact',
    operation: 'updated',
    entityId: 'c-1',
    ...overrides,
  };
}

describe('UnifiedDataSubscriptionManager — notify() coalescing', () => {
  let manager: UnifiedDataSubscriptionManager;

  beforeEach(() => {
    vi.useFakeTimers();
    manager = new UnifiedDataSubscriptionManager();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('coalesces N notify() calls within the debounce window into one delivery with merged changes', () => {
    const callback = vi.fn();
    manager.subscribe('contact', callback);

    manager.notify(makeChange({ entityId: 'c-1' }));
    manager.notify(makeChange({ entityId: 'c-2' }));
    manager.notify(makeChange({ entityId: 'c-3' }));

    // Still buffered — nothing delivered synchronously.
    expect(callback).not.toHaveBeenCalled();

    vi.advanceTimersByTime(150);

    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith([
      makeChange({ entityId: 'c-1' }),
      makeChange({ entityId: 'c-2' }),
      makeChange({ entityId: 'c-3' }),
    ]);
  });

  it('resets the trailing window on each call — flush happens only after the burst goes quiet', () => {
    const callback = vi.fn();
    manager.subscribe('contact', callback);

    manager.notify(makeChange({ entityId: 'c-1' }));
    vi.advanceTimersByTime(100); // < 150ms — timer should NOT have fired yet
    manager.notify(makeChange({ entityId: 'c-2' }));
    vi.advanceTimersByTime(100); // 100ms since the 2nd call — still short of 150ms

    expect(callback).not.toHaveBeenCalled();

    vi.advanceTimersByTime(60); // now 160ms since the 2nd (last) call

    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith([
      makeChange({ entityId: 'c-1' }),
      makeChange({ entityId: 'c-2' }),
    ]);
  });

  it('delivers one batch per entity type — types are not conflated', () => {
    const contactCallback = vi.fn();
    const companyCallback = vi.fn();
    manager.subscribe('contact', contactCallback);
    manager.subscribe('company', companyCallback);

    manager.notify(makeChange({ entityType: 'contact', entityId: 'c-1' }));
    manager.notify(makeChange({ entityType: 'company', entityId: 'co-1' }));
    manager.notify(makeChange({ entityType: 'contact', entityId: 'c-2' }));

    vi.advanceTimersByTime(150);

    expect(contactCallback).toHaveBeenCalledTimes(1);
    expect(contactCallback).toHaveBeenCalledWith([
      makeChange({ entityType: 'contact', entityId: 'c-1' }),
      makeChange({ entityType: 'contact', entityId: 'c-2' }),
    ]);

    expect(companyCallback).toHaveBeenCalledTimes(1);
    expect(companyCallback).toHaveBeenCalledWith([
      makeChange({ entityType: 'company', entityId: 'co-1' }),
    ]);
  });

  it('does not deliver to a type with no subscribers, and does not throw', () => {
    manager.notify(makeChange({ entityType: 'company' }));

    expect(() => vi.advanceTimersByTime(150)).not.toThrow();
  });

  it('fans a batch out to every subscriber of that type', () => {
    const callbackA = vi.fn();
    const callbackB = vi.fn();
    manager.subscribe('contact', callbackA);
    manager.subscribe('contact', callbackB);

    manager.notify(makeChange({ entityId: 'c-1' }));
    manager.notify(makeChange({ entityId: 'c-2' }));

    vi.advanceTimersByTime(150);

    const expected = [
      makeChange({ entityId: 'c-1' }),
      makeChange({ entityId: 'c-2' }),
    ];
    expect(callbackA).toHaveBeenCalledWith(expected);
    expect(callbackB).toHaveBeenCalledWith(expected);
  });

  it('does not deliver to a callback that unsubscribed before the flush', () => {
    const callback = vi.fn();
    const unsubscribe = manager.subscribe('contact', callback);

    manager.notify(makeChange());
    unsubscribe();

    vi.advanceTimersByTime(150);

    expect(callback).not.toHaveBeenCalled();
  });

  it('starts a fresh batch after a flush — a later notify is not merged into the previous delivery', () => {
    const callback = vi.fn();
    manager.subscribe('contact', callback);

    manager.notify(makeChange({ entityId: 'c-1' }));
    vi.advanceTimersByTime(150);
    expect(callback).toHaveBeenNthCalledWith(1, [
      makeChange({ entityId: 'c-1' }),
    ]);

    manager.notify(makeChange({ entityId: 'c-2' }));
    vi.advanceTimersByTime(150);
    expect(callback).toHaveBeenNthCalledWith(2, [
      makeChange({ entityId: 'c-2' }),
    ]);

    expect(callback).toHaveBeenCalledTimes(2);
  });
  it('flushes a burst that never goes quiet at most 1000ms after its first change (Story 93.2)', () => {
    const callback = vi.fn();
    manager.subscribe('contact', callback);

    // A change every 100ms keeps restarting the 150ms trailing window.
    for (let i = 0; i < 9; i++) {
      manager.notify(makeChange({ entityId: `c-${i}` }));
      vi.advanceTimersByTime(100);
    }
    expect(callback).not.toHaveBeenCalled(); // t=900ms
    manager.notify(makeChange({ entityId: 'c-9' }));
    vi.advanceTimersByTime(100); // t=1000ms: the max wait fires
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback.mock.calls[0][0]).toHaveLength(10);

    // The next burst starts its own max-wait window: a stale window start
    // would flush each of these notifies at once (delay 0).
    for (let i = 10; i < 14; i++) {
      if (i > 10) vi.advanceTimersByTime(100);
      manager.notify(makeChange({ entityId: `c-${i}` }));
    }
    vi.advanceTimersByTime(149); // 149ms after the last notify
    expect(callback).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1); // 150ms after the last notify
    expect(callback).toHaveBeenCalledTimes(2);
    expect(callback.mock.calls[1][0].map((c: Change) => c.entityId)).toEqual([
      'c-10',
      'c-11',
      'c-12',
      'c-13',
    ]);
  });
});
