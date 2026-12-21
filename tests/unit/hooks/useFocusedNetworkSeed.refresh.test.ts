// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * Story 86.5 — the focused-entity seed (`centerEntityId`) refreshes on
 * `kg:change` like the mode seed: subscribed only while an entity is focused,
 * a failed refresh keeps the network, and an older fetch never lands over a
 * newer one.
 */

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeBus } from '../../helpers/fakeChangeBus';

const mockNetwork = vi.fn();

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  relationDirectClient: {
    network: (...args: unknown[]) => mockNetwork(...args),
  },
}));

vi.mock(
  '../../../src/renderer/src/services/UnifiedDataService',
  async () => (await import('../../helpers/fakeChangeBus')).changeBusModule
);

vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { useFocusedNetworkSeed } from '../../../src/renderer/src/hooks/domain/useFocusedNetworkSeed';
import { GRAPH_REFRESH_DEBOUNCE_MS } from '../../../src/renderer/src/hooks/domain/useGraphChangeRefresh';

/** A network response whose nodes are `ids`, the first one at depth 0. */
function networkOf(ids: string[]) {
  return {
    success: true,
    data: {
      nodes: ids.map((id, i) => ({
        entity: { id, name: id, type: 'Contact', properties: {} },
        depth: i === 0 ? 0 : 1,
      })),
      edges: [],
    },
  };
}

async function flush(ms = 0): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function renderFocused(entityId: string | null) {
  const view = renderHook(
    ({ id }: { id: string | null }) => useFocusedNetworkSeed(id),
    { initialProps: { id: entityId } }
  );
  await flush();
  return view;
}

const ids = (nodes: Array<{ id: string }>) => nodes.map((node) => node.id);

describe('useFocusedNetworkSeed — kg:change refresh (Story 86.5)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    changeBus.reset();
    mockNetwork.mockReset();
    mockNetwork.mockResolvedValue(networkOf(['a', 'a-coworker']));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('subscribes only while an entity is focused', async () => {
    const { rerender } = await renderFocused(null);
    expect(changeBus.activeTypes()).toEqual([]);

    rerender({ id: 'a' });
    await flush();
    expect(changeBus.activeTypes()).toEqual([
      'company',
      'contact',
      'entity',
      'tag',
    ]);

    rerender({ id: null });
    await flush();
    expect(changeBus.activeTypes()).toEqual([]);
  });

  it('a change refreshes the focused network and stamps it a refresh', async () => {
    const { result } = await renderFocused('a');
    expect(result.current.seedOrigin).toBe('load');

    mockNetwork.mockResolvedValue(networkOf(['a', 'a-coworker', 'a-new']));
    act(() => changeBus.deliver('contact'));
    await flush(GRAPH_REFRESH_DEBOUNCE_MS);

    expect(mockNetwork).toHaveBeenCalledTimes(2);
    expect(result.current.seedOrigin).toBe('refresh');
    expect(ids(result.current.seedNodes)).toEqual(['a', 'a-coworker', 'a-new']);
  });

  it('a failed refresh keeps the network on screen', async () => {
    const { result } = await renderFocused('a');
    const onScreen = result.current.seedNodes;

    mockNetwork.mockResolvedValue({ success: false, error: 'gone' });
    act(() => changeBus.deliver('entity'));
    await flush(GRAPH_REFRESH_DEBOUNCE_MS);

    expect(result.current.seedNodes).toBe(onScreen);
    expect(result.current.error).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it('a refresh still in flight for one entity never lands over the next one', async () => {
    const { result, rerender } = await renderFocused('a');

    let resolveSlowRefresh: (value: unknown) => void = () => undefined;
    mockNetwork.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSlowRefresh = resolve;
      })
    );
    act(() => changeBus.deliver('contact'));
    await flush(GRAPH_REFRESH_DEBOUNCE_MS);

    mockNetwork.mockResolvedValue(networkOf(['b']));
    rerender({ id: 'b' });
    await flush();
    expect(ids(result.current.seedNodes)).toEqual(['b']);

    await act(async () => {
      resolveSlowRefresh(networkOf(['a', 'a-stale']));
    });
    expect(ids(result.current.seedNodes)).toEqual(['b']);
    expect(result.current.seedOrigin).toBe('load');
  });

  it('a refresh that fetched an equivalent network keeps the array on screen', async () => {
    const { result } = await renderFocused('a');
    const onScreen = result.current.seedNodes;

    mockNetwork.mockResolvedValue(networkOf(['a', 'a-coworker']));
    act(() => changeBus.deliver('contact'));
    await flush(GRAPH_REFRESH_DEBOUNCE_MS);

    expect(mockNetwork).toHaveBeenCalledTimes(2);
    expect(result.current.seedNodes).toBe(onScreen);
    expect(result.current.seedOrigin).toBe('load');
  });

  it('un-focusing before a fetch lands leaves isLoading false', async () => {
    mockNetwork.mockReturnValue(new Promise(() => undefined));
    const { result, rerender } = await renderFocused('a');
    expect(result.current.isLoading).toBe(true);

    rerender({ id: null });
    await flush();

    expect(result.current.isLoading).toBe(false);
    expect(result.current.seedNodes).toEqual([]);
  });

  it('refetch() is a load, and a failed one is not counted as a refresh', async () => {
    const { result } = await renderFocused('a');
    mockNetwork.mockResolvedValue(networkOf(['a', 'a-new']));
    act(() => changeBus.deliver('company'));
    await flush(GRAPH_REFRESH_DEBOUNCE_MS);
    expect(result.current.seedOrigin).toBe('refresh');

    await act(async () => {
      await result.current.refetch();
    });
    expect(result.current.seedOrigin).toBe('load');

    act(() => changeBus.deliver('company'));
    mockNetwork.mockResolvedValue(networkOf(['a']));
    await flush(GRAPH_REFRESH_DEBOUNCE_MS);
    expect(result.current.seedOrigin).toBe('refresh');

    mockNetwork.mockResolvedValue({ success: false, error: 'gone' });
    await act(async () => {
      await result.current.refetch();
    });
    expect(result.current.error).toBe('gone');
    expect(result.current.seedOrigin).toBe('load');
  });
});
