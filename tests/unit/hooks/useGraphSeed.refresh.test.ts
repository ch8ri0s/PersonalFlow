// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * Story 86.5 — the graph stays current after a create.
 *
 * `useGraphSeed` subscribes through `dataService.subscribe` (faked here by
 * `fakeChangeBus`) while enabled, and each delivered change batch schedules
 * one refetch behind a 500 ms trailing debounce. Covers the I/O matrix rows
 * "Change arrives", "Burst" and "Unmount", plus the refresh-error rule.
 */

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeBus } from '../../helpers/fakeChangeBus';

const mockGetByType = vi.fn();

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  entityDirectClient: {
    getByType: (...args: unknown[]) => mockGetByType(...args),
  },
}));

vi.mock(
  '../../../src/renderer/src/services/UnifiedDataService',
  async () => (await import('../../helpers/fakeChangeBus')).changeBusModule
);

vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { useGraphSeed } from '../../../src/renderer/src/hooks/domain/useGraphSeed';
import {
  GRAPH_REFRESH_DEBOUNCE_MS,
  GRAPH_REFRESH_MAX_WAIT_MS,
} from '../../../src/renderer/src/hooks/domain/useGraphChangeRefresh';
import type { GraphNodeMode } from '../../../src/renderer/src/hooks/domain/useExpandCollapseGraph.positionCache';

interface SeedHookProps {
  enabled?: boolean;
  viewMode?: GraphNodeMode;
}

let contacts: Array<{ id: string; name: string; updated_at: string }>;

function contact(id: string, day: number) {
  return {
    id,
    name: id,
    updated_at: `2026-01-${String(day).padStart(2, '0')}T00:00:00Z`,
  };
}

/** One seed fetch issues one `Contact` getByType (plus Company or Tag). */
function fetchCount(): number {
  return mockGetByType.mock.calls.filter(
    ([options]) => (options as { type: string }).type === 'Contact'
  ).length;
}

/** Advance fake time and let the fetch promises and their updates land. */
async function flush(ms = 0): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function renderLoaded(initialProps: SeedHookProps = {}) {
  const view = renderHook((props: SeedHookProps) => useGraphSeed(props), {
    initialProps,
  });
  await flush();
  return view;
}

describe('useGraphSeed — kg:change refresh (Story 86.5)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    changeBus.reset();
    mockGetByType.mockReset();
    contacts = [contact('c1', 1)];
    mockGetByType.mockImplementation(async ({ type }: { type: string }) => ({
      success: true,
      data: type === 'Contact' ? contacts : [],
    }));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('subscribes to contact, company, entity and tag changes while enabled', async () => {
    await renderLoaded();

    expect(changeBus.activeTypes()).toEqual([
      'company',
      'contact',
      'entity',
      'tag',
    ]);
  });

  it('a tag change refreshes the Tag graph', async () => {
    const { result } = await renderLoaded({ viewMode: 'tagLinked' });
    contacts = [contact('c1', 1), contact('c2', 2)];

    act(() => changeBus.deliver('tag'));
    await flush(GRAPH_REFRESH_DEBOUNCE_MS);

    expect(fetchCount()).toBe(2);
    expect(result.current.seedOrigin).toBe('refresh');
  });

  it('a refresh that fetched an equivalent seed keeps the array on screen', async () => {
    contacts = [contact('c1', 1), contact('c2', 2)];
    const { result } = await renderLoaded();
    const onScreen = result.current.seedNodes;

    // Same ids, labels and types; a new `updated_at` only reorders them.
    contacts = [contact('c1', 3), contact('c2', 2)];
    act(() => changeBus.deliver('contact'));
    await flush(GRAPH_REFRESH_DEBOUNCE_MS);

    expect(fetchCount()).toBe(2);
    expect(result.current.seedNodes).toBe(onScreen);
    expect(result.current.seedOrigin).toBe('load');

    // A renamed node is a different graph.
    contacts = [{ ...contact('c1', 3), name: 'Renamed' }, contact('c2', 2)];
    act(() => changeBus.deliver('contact'));
    await flush(GRAPH_REFRESH_DEBOUNCE_MS);

    expect(result.current.seedNodes).not.toBe(onScreen);
    expect(result.current.seedOrigin).toBe('refresh');
  });

  it('a steady stream of changes still refreshes at least every 5 s', async () => {
    await renderLoaded();

    // A change every 300 ms keeps restarting the 500 ms debounce.
    for (let elapsed = 0; elapsed < GRAPH_REFRESH_MAX_WAIT_MS; elapsed += 300) {
      act(() => changeBus.deliver('contact'));
      await flush(300);
    }
    expect(fetchCount()).toBe(2);

    for (let elapsed = 0; elapsed < GRAPH_REFRESH_MAX_WAIT_MS; elapsed += 300) {
      act(() => changeBus.deliver('contact'));
      await flush(300);
    }
    expect(fetchCount()).toBe(3);
  });

  it('nothing fires before the max-wait while the stream lasts', async () => {
    await renderLoaded();

    for (
      let elapsed = 0;
      elapsed < GRAPH_REFRESH_MAX_WAIT_MS - 300;
      elapsed += 300
    ) {
      act(() => changeBus.deliver('contact'));
      await flush(300);
    }

    expect(fetchCount()).toBe(1);
  });

  it('refetches once, 500 ms after a delivered change, and stamps it a refresh', async () => {
    const { result } = await renderLoaded();
    expect(fetchCount()).toBe(1);
    expect(result.current.seedOrigin).toBe('load');

    contacts = [contact('c1', 1), contact('c9', 9)];
    act(() => changeBus.deliver('contact'));

    await flush(GRAPH_REFRESH_DEBOUNCE_MS - 1);
    expect(fetchCount()).toBe(1);

    await flush(1);
    expect(fetchCount()).toBe(2);
    expect(result.current.seedOrigin).toBe('refresh');
    expect(result.current.seedNodes.map((node) => node.id)).toEqual([
      'c9',
      'c1',
    ]);
  });

  it('refetches exactly once for a burst of 20 changes within 300 ms', async () => {
    await renderLoaded();

    for (let i = 0; i < 20; i += 1) {
      act(() => changeBus.deliver(i % 2 === 0 ? 'contact' : 'company', 3));
      await flush(15);
    }
    await flush(GRAPH_REFRESH_DEBOUNCE_MS);
    expect(fetchCount()).toBe(2);

    await flush(GRAPH_REFRESH_DEBOUNCE_MS * 10);
    expect(fetchCount()).toBe(2);
  });

  it('a failed refresh keeps the graph on screen', async () => {
    const { result } = await renderLoaded();
    const onScreen = result.current.seedNodes;

    mockGetByType.mockResolvedValue({ success: false, error: 'db locked' });
    act(() => changeBus.deliver('contact'));
    await flush(GRAPH_REFRESH_DEBOUNCE_MS);

    expect(fetchCount()).toBe(2);
    expect(result.current.seedNodes).toBe(onScreen);
    expect(result.current.seedOrigin).toBe('load');
    expect(result.current.error).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it('a refresh that succeeds after a failed load clears the error', async () => {
    mockGetByType.mockResolvedValueOnce({ success: false, error: 'boot' });
    const { result } = await renderLoaded();
    expect(result.current.error).toBe('boot');

    act(() => changeBus.deliver('contact'));
    await flush(GRAPH_REFRESH_DEBOUNCE_MS);

    expect(result.current.error).toBeNull();
    expect(result.current.seedNodes.map((node) => node.id)).toEqual(['c1']);
  });

  it('unmounting with a refresh pending refetches nothing and leaves no subscription', async () => {
    const { unmount } = await renderLoaded();

    act(() => changeBus.deliver('entity'));
    await flush(GRAPH_REFRESH_DEBOUNCE_MS / 2);
    unmount();
    await flush(GRAPH_REFRESH_DEBOUNCE_MS * 2);

    expect(fetchCount()).toBe(1);
    expect(changeBus.activeTypes()).toEqual([]);
  });

  it('subscribes to nothing while disabled, and disabling drops a pending refresh', async () => {
    const { rerender } = await renderLoaded({ enabled: true });

    act(() => changeBus.deliver('contact'));
    rerender({ enabled: false });
    await flush(GRAPH_REFRESH_DEBOUNCE_MS * 2);

    expect(fetchCount()).toBe(1);
    expect(changeBus.activeTypes()).toEqual([]);
  });

  it('a mode switch is a load, and later changes refresh the new mode without re-subscribing', async () => {
    const { result, rerender } = await renderLoaded({
      viewMode: 'workRelationships',
    });
    contacts = [contact('c1', 1), contact('c2', 2)];
    act(() => changeBus.deliver('contact'));
    await flush(GRAPH_REFRESH_DEBOUNCE_MS);
    expect(result.current.seedOrigin).toBe('refresh');

    rerender({ viewMode: 'tagLinked' });
    await flush();
    expect(result.current.seedOrigin).toBe('load');
    expect(result.current.seedNodesMode).toBe('tagLinked');

    contacts = [contact('c1', 1)];
    act(() => changeBus.deliver('entity'));
    await flush(GRAPH_REFRESH_DEBOUNCE_MS);
    expect(result.current.seedOrigin).toBe('refresh');
    expect(mockGetByType).toHaveBeenLastCalledWith({
      type: 'Tag',
      lightweight: true,
    });
    expect(changeBus.subscribe).toHaveBeenCalledTimes(4);
  });

  describe('a refresh never supersedes a load', () => {
    /** Hold the next `type` fetch open; returns its resolver. */
    function holdNextFetch(type: string): () => void {
      let release: () => void = () => undefined;
      let held = false;
      const serve = mockGetByType.getMockImplementation();
      mockGetByType.mockImplementation((options: { type: string }) => {
        if (options.type !== type || held) return serve?.(options);
        held = true;
        return new Promise((resolve) => {
          release = () => resolve({ success: true, data: [contact('t1', 1)] });
        });
      });
      return () => release();
    }

    it('a change during a mode-switch load waits for the load, then refreshes', async () => {
      const { result, rerender } = await renderLoaded({
        viewMode: 'workRelationships',
      });
      const releaseTags = holdNextFetch('Tag');
      rerender({ viewMode: 'tagLinked' });
      await flush();
      expect(fetchCount()).toBe(2);

      act(() => changeBus.deliver('contact'));
      await flush(GRAPH_REFRESH_DEBOUNCE_MS * 2);
      expect(fetchCount()).toBe(2);

      // The refresh that waited would fail — the load's seed must still land.
      mockGetByType.mockResolvedValue({ success: false, error: 'db locked' });
      await act(async () => releaseTags());
      await flush();

      expect(fetchCount()).toBe(3);
      expect(result.current.seedNodesMode).toBe('tagLinked');
      expect(result.current.seedNodes.map((node) => node.id)).toContain('t1');
      expect(result.current.seedOrigin).toBe('load');
    });

    it('a superseded load landing does not release a waiting refresh', async () => {
      const { rerender } = await renderLoaded({
        viewMode: 'workRelationships',
      });
      const releaseTags = holdNextFetch('Tag');
      rerender({ viewMode: 'tagLinked' });
      await flush();
      const releaseCompanies = holdNextFetch('Company');
      rerender({ viewMode: 'workRelationships' });
      await flush();
      act(() => changeBus.deliver('contact'));
      await flush(GRAPH_REFRESH_DEBOUNCE_MS);
      expect(fetchCount()).toBe(3);

      await act(async () => releaseTags());
      await flush();
      expect(fetchCount()).toBe(3);

      await act(async () => releaseCompanies());
      await flush();
      expect(fetchCount()).toBe(4);
    });

    it('a refresh queued behind a load is dropped on unmount', async () => {
      const { rerender, unmount } = await renderLoaded({
        viewMode: 'workRelationships',
      });
      const releaseTags = holdNextFetch('Tag');
      rerender({ viewMode: 'tagLinked' });
      await flush();
      act(() => changeBus.deliver('contact'));
      await flush(GRAPH_REFRESH_DEBOUNCE_MS);

      unmount();
      await act(async () => releaseTags());
      await flush(GRAPH_REFRESH_DEBOUNCE_MS);

      expect(fetchCount()).toBe(2);
    });
  });

  it('refetch() is a load', async () => {
    const { result } = await renderLoaded();
    contacts = [contact('c1', 1), contact('c2', 2)];
    act(() => changeBus.deliver('contact'));
    await flush(GRAPH_REFRESH_DEBOUNCE_MS);
    expect(result.current.seedOrigin).toBe('refresh');

    await act(async () => {
      await result.current.refetch();
    });

    expect(result.current.seedOrigin).toBe('load');
  });

  it('a failed refetch() after a refresh is a failed load, not a refresh', async () => {
    const { result } = await renderLoaded();
    contacts = [contact('c1', 1), contact('c2', 2)];
    act(() => changeBus.deliver('contact'));
    await flush(GRAPH_REFRESH_DEBOUNCE_MS);
    expect(result.current.seedOrigin).toBe('refresh');

    mockGetByType.mockResolvedValue({ success: false, error: 'db locked' });
    await act(async () => {
      await result.current.refetch();
    });

    expect(result.current.error).toBe('db locked');
    expect(result.current.seedOrigin).toBe('load');
  });
});
