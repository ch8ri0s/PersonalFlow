// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 93.2 — `useOnboardingGraph`: fetch on mount, refetch on `kg:change`
 * (contact, company, entity — no polling), one fetch in flight and one
 * queued, a failed fetch keeps the last snapshot, the motion rules
 * stamped on each applied batch, and a held snapshot surviving a
 * reduced-motion toggle.
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeBus } from '../../../../../../../tests/helpers/fakeChangeBus';
import type { OnboardingGraphView } from '../../../../types/kg-api-core';

const mockGetOnboardingGraph = vi.fn();
const mockWarn = vi.fn();

vi.mock('../../../../ipc/clients', () => ({
  relationDirectClient: {
    getOnboardingGraph: (...args: unknown[]) => mockGetOnboardingGraph(...args),
  },
}));

vi.mock(
  '../../../../services/UnifiedDataService',
  async () =>
    (await import('../../../../../../../tests/helpers/fakeChangeBus'))
      .changeBusModule
);

vi.mock('../../../../utils/logger', () => ({
  logger: {
    error: vi.fn(),
    warn: (...args: unknown[]) => mockWarn(...args),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

import { useOnboardingGraph } from '../useOnboardingGraph';
import {
  APPLY_INTERVAL_MS,
  APPLY_INTERVAL_REDUCED_MS,
  MAX_TRANSITION_MS,
} from '../onboardingGraphThrottle';

function graphOf(contacts: number, orgs = 0): OnboardingGraphView {
  return {
    contactTotal: contacts,
    organisationTotal: orgs,
    contacts: Array.from({ length: contacts }, (_, i) => ({ id: `c${i}` })),
    organisations: Array.from({ length: orgs }, (_, i) => ({
      id: `o${i}`,
      name: `Org ${i}`,
    })),
    links: [],
  };
}

const ok = (data: OnboardingGraphView) => ({ success: true, data });

async function flush(ms = 0): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function setReducedMotion(reduce: boolean): void {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: reduce && query.includes('prefers-reduced-motion'),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

/** A reduced-motion query whose value the test flips, firing its listener. */
function toggleableReducedMotion(initial: boolean): (reduce: boolean) => void {
  let reduce = initial;
  const listeners = new Set<() => void>();
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    get matches() {
      return reduce && query.includes('prefers-reduced-motion');
    },
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: (_type: string, listener: () => void) =>
      listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) =>
      listeners.delete(listener),
    dispatchEvent: vi.fn(),
  }));
  return (next) => {
    reduce = next;
    listeners.forEach((listener) => listener());
  };
}

describe('useOnboardingGraph', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    changeBus.reset();
    mockGetOnboardingGraph.mockReset();
    mockWarn.mockReset();
    setReducedMotion(false);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('fetches once on mount and applies the snapshot', async () => {
    mockGetOnboardingGraph.mockResolvedValue(ok(graphOf(3, 1)));
    const { result } = renderHook(() => useOnboardingGraph());
    await flush();

    expect(mockGetOnboardingGraph).toHaveBeenCalledTimes(1);
    expect(result.current.snapshot?.contactTotal).toBe(3);
    expect(result.current.drawn?.contacts).toEqual(['c0', 'c1', 'c2']);
    expect(result.current.batch).toBe(1);
  });

  it('subscribes to contact, company and entity changes only', async () => {
    mockGetOnboardingGraph.mockResolvedValue(ok(graphOf(0)));
    renderHook(() => useOnboardingGraph());
    await flush();
    expect(changeBus.activeTypes()).toEqual(['company', 'contact', 'entity']);
  });

  it('refetches on kg:change without polling', async () => {
    mockGetOnboardingGraph.mockResolvedValue(ok(graphOf(0)));
    const { result } = renderHook(() => useOnboardingGraph());
    await flush();

    await flush(10_000);
    expect(mockGetOnboardingGraph).toHaveBeenCalledTimes(1);

    mockGetOnboardingGraph.mockResolvedValue(ok(graphOf(5)));
    act(() => changeBus.deliver('contact'));
    await flush(APPLY_INTERVAL_MS);
    expect(mockGetOnboardingGraph).toHaveBeenCalledTimes(2);
    expect(result.current.snapshot?.contactTotal).toBe(5);
  });

  it('folds one flush across contact, company and entity into one fetch', async () => {
    mockGetOnboardingGraph.mockResolvedValue(ok(graphOf(0)));
    renderHook(() => useOnboardingGraph());
    await flush();

    act(() => {
      changeBus.deliver('contact');
      changeBus.deliver('company');
      changeBus.deliver('entity');
    });
    await flush(APPLY_INTERVAL_MS);
    expect(mockGetOnboardingGraph).toHaveBeenCalledTimes(2);
  });

  it('starts fetches at most every 333ms during a change stream', async () => {
    mockGetOnboardingGraph.mockResolvedValue(ok(graphOf(0)));
    renderHook(() => useOnboardingGraph());
    await flush();

    // A change every 50ms for one second (20 flushes).
    for (let i = 0; i < 20; i += 1) {
      act(() => changeBus.deliver('contact'));
      await flush(50);
    }
    // Mount fetch at t=0, then at most one per 333ms over ~1s.
    expect(mockGetOnboardingGraph.mock.calls.length).toBeLessThanOrEqual(4);
    expect(mockGetOnboardingGraph.mock.calls.length).toBeGreaterThanOrEqual(3);
  });

  it('keeps one fetch in flight and one queued, latest wins', async () => {
    let release: (value: unknown) => void = () => undefined;
    mockGetOnboardingGraph.mockResolvedValueOnce(ok(graphOf(0)));
    renderHook(() => useOnboardingGraph());
    await flush();

    mockGetOnboardingGraph.mockImplementationOnce(
      () => new Promise((resolve) => (release = resolve))
    );
    act(() => changeBus.deliver('contact'));
    await flush(APPLY_INTERVAL_MS);
    expect(mockGetOnboardingGraph).toHaveBeenCalledTimes(2);

    // Three more changes while the fetch is in flight: one queued fetch.
    mockGetOnboardingGraph.mockResolvedValue(ok(graphOf(9)));
    for (let i = 0; i < 3; i += 1) {
      act(() => changeBus.deliver('contact'));
      await flush(APPLY_INTERVAL_MS);
    }
    expect(mockGetOnboardingGraph).toHaveBeenCalledTimes(2);

    await act(async () => release(ok(graphOf(4))));
    await flush(APPLY_INTERVAL_MS * 3);
    expect(mockGetOnboardingGraph).toHaveBeenCalledTimes(3);
  });

  it('keeps the last snapshot when a fetch fails, and logs without throwing', async () => {
    mockGetOnboardingGraph.mockResolvedValueOnce(ok(graphOf(7, 2)));
    const { result } = renderHook(() => useOnboardingGraph());
    await flush();
    expect(result.current.snapshot?.contactTotal).toBe(7);

    mockGetOnboardingGraph.mockResolvedValueOnce({
      success: false,
      error: 'boom',
      code: 'DB_ERROR',
    });
    act(() => changeBus.deliver('contact'));
    await flush(APPLY_INTERVAL_MS * 2);

    expect(mockGetOnboardingGraph).toHaveBeenCalledTimes(2);
    expect(result.current.snapshot?.contactTotal).toBe(7);
    expect(result.current.batch).toBe(1);
    expect(mockWarn).toHaveBeenCalledWith(
      expect.stringContaining('keeping the last snapshot'),
      expect.objectContaining({ code: 'DB_ERROR' })
    );
  });

  it('unsubscribes on unmount', async () => {
    mockGetOnboardingGraph.mockResolvedValue(ok(graphOf(0)));
    const { unmount } = renderHook(() => useOnboardingGraph());
    await flush();
    unmount();
    expect(changeBus.activeTypes()).toEqual([]);
  });

  describe('motion', () => {
    it('grows the first contact batch, then stops transitions 5s after it', async () => {
      mockGetOnboardingGraph.mockResolvedValue(ok(graphOf(0)));
      const { result } = renderHook(() => useOnboardingGraph());
      await flush();
      expect(result.current.transition).toBe(0);

      mockGetOnboardingGraph.mockResolvedValue(ok(graphOf(40)));
      act(() => changeBus.deliver('contact'));
      await flush(APPLY_INTERVAL_MS);
      expect(result.current.transition).toBe(MAX_TRANSITION_MS);

      await flush(5_000);
      mockGetOnboardingGraph.mockResolvedValue(ok(graphOf(80)));
      act(() => changeBus.deliver('contact'));
      await flush(APPLY_INTERVAL_MS);
      expect(result.current.snapshot?.contactTotal).toBe(80);
      expect(result.current.transition).toBe(0);
    });

    it('applies at most every 333ms', async () => {
      mockGetOnboardingGraph.mockResolvedValue(ok(graphOf(1)));
      const { result } = renderHook(() => useOnboardingGraph());
      await flush();
      expect(result.current.batch).toBe(1);

      mockGetOnboardingGraph.mockResolvedValue(ok(graphOf(2)));
      act(() => changeBus.deliver('contact'));
      await flush(100);
      expect(result.current.batch).toBe(1);
      await flush(APPLY_INTERVAL_MS);
      expect(result.current.batch).toBe(2);
    });

    it('with reduced motion never transitions and applies at most every 1000ms', async () => {
      setReducedMotion(true);
      mockGetOnboardingGraph.mockResolvedValue(ok(graphOf(40)));
      const { result } = renderHook(() => useOnboardingGraph());
      await flush();
      expect(result.current.transition).toBe(0);

      mockGetOnboardingGraph.mockResolvedValue(ok(graphOf(41)));
      act(() => changeBus.deliver('contact'));
      await flush(APPLY_INTERVAL_MS + 50);
      expect(result.current.batch).toBe(1);
      await flush(APPLY_INTERVAL_REDUCED_MS);
      expect(result.current.batch).toBe(2);
      expect(result.current.transition).toBe(0);
    });

    it('applies a snapshot the reduced-motion gate was holding when the preference flips', async () => {
      const setReduce = toggleableReducedMotion(true);
      mockGetOnboardingGraph.mockResolvedValue(ok(graphOf(40)));
      const { result } = renderHook(() => useOnboardingGraph());
      await flush();
      expect(result.current.batch).toBe(1);

      // Fetched at ~400ms; the 1000ms gate holds it until t=1000.
      await flush(400);
      mockGetOnboardingGraph.mockResolvedValue(ok(graphOf(41)));
      act(() => changeBus.deliver('contact'));
      await flush(10);
      expect(mockGetOnboardingGraph).toHaveBeenCalledTimes(2);
      expect(result.current.batch).toBe(1);

      act(() => setReduce(false));
      await flush();
      expect(result.current.batch).toBe(2);
      expect(result.current.snapshot?.contactTotal).toBe(41);
      expect(mockGetOnboardingGraph).toHaveBeenCalledTimes(2);
    });
  });
});
