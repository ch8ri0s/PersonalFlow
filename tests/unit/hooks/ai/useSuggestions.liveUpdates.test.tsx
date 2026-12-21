// SPDX-License-Identifier: EUPL-1.2
/**
 * Live updates for useSuggestions (Story 80.4).
 *
 * The hook is wired to a real `UnifiedDataSubscriptionManager`, so these tests
 * cover the path a `kg:change` broadcast takes in the renderer: buffered per
 * entity type, delivered once per debounce window, one refetch per delivery.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  suggestionClient: {
    list: vi.fn(),
    counts: vi.fn(),
    approve: vi.fn(),
  },
  kgChangeClient: {
    subscribe: vi.fn().mockResolvedValue({ success: true }),
    unsubscribe: vi.fn().mockResolvedValue({ success: true }),
  },
}));

vi.mock(
  '../../../../src/renderer/src/services/UnifiedDataService',
  async () => {
    const { UnifiedDataSubscriptionManager } = await vi.importActual<
      typeof import('../../../../src/renderer/src/services/unifiedData/UnifiedDataSubscriptionManager')
    >(
      '../../../../src/renderer/src/services/unifiedData/UnifiedDataSubscriptionManager'
    );
    const manager = new UnifiedDataSubscriptionManager();
    return {
      dataService: {
        subscribe: manager.subscribe.bind(manager),
        notifyExternalChange: manager.notify.bind(manager),
      },
    };
  }
);

import { suggestionClient } from '../../../../src/renderer/src/ipc/clients';
import { dataService } from '../../../../src/renderer/src/services/UnifiedDataService';
import { useSuggestions } from '../../../../src/renderer/src/hooks/ai/useSuggestions';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const client = suggestionClient as any;

const DEBOUNCE_MS = 150;

const makeSuggestion = (id: string) => ({
  id,
  suggestionType: 'contact',
  payload: {},
  confidence: 0.9,
  status: 'pending',
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
});

const listOf = (ids: string[]) => ({
  success: true,
  data: ids.map(makeSuggestion),
});

const countsOf = (pending: number) => ({
  success: true,
  data: { pending, approved: 0, dismissed: 0, deferred: 0, total: pending },
});

/** Broadcast one backend change the way the `kg:change` listener does. */
const emit = (entityType: string, entityId: string) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (dataService as any).notifyExternalChange({
    entityType,
    operation: 'created',
    entityId,
  });

/** Let pending promise callbacks and the state updates they cause settle. */
const settle = () => act(async () => vi.advanceTimersByTimeAsync(0));

const flushDebounce = () =>
  act(async () => vi.advanceTimersByTimeAsync(DEBOUNCE_MS));

async function mount(ids: string[]) {
  client.list.mockResolvedValue(listOf(ids));
  client.counts.mockResolvedValue(countsOf(ids.length));
  const hook = renderHook(() => useSuggestions());
  await settle();
  return hook;
}

describe('useSuggestions live updates', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('fetches once on mount, so a newly opened window starts current', async () => {
    const hook = await mount(['a']);
    expect(client.list).toHaveBeenCalledTimes(1);
    expect(client.counts).toHaveBeenCalledTimes(1);
    expect(hook.result.current.suggestions.map((s) => s.id)).toEqual(['a']);
  });

  it('shows a new suggestion after one change, with no interval running', async () => {
    const hook = await mount(['a']);

    // Far longer than the removed polling interval: nothing refetches.
    await act(async () => vi.advanceTimersByTimeAsync(10 * 60_000));
    expect(client.list).toHaveBeenCalledTimes(1);

    client.list.mockResolvedValue(listOf(['a', 'b']));
    client.counts.mockResolvedValue(countsOf(2));
    emit('suggestion', 'b');
    await flushDebounce();

    expect(client.list).toHaveBeenCalledTimes(2);
    expect(client.counts).toHaveBeenCalledTimes(2);
    expect(hook.result.current.suggestions.map((s) => s.id)).toEqual([
      'a',
      'b',
    ]);
    expect(hook.result.current.counts?.pending).toBe(2);
  });

  it('refetches once for a burst of 200 suggestions', async () => {
    await mount([]);

    for (let i = 0; i < 200; i++) emit('suggestion', `s-${i}`);
    expect(client.list).toHaveBeenCalledTimes(1);
    await flushDebounce();

    expect(client.list).toHaveBeenCalledTimes(2);
    expect(client.counts).toHaveBeenCalledTimes(2);
  });

  it('ignores changes to other entity types', async () => {
    await mount(['a']);

    emit('contact', 'c-1');
    await flushDebounce();

    expect(client.list).toHaveBeenCalledTimes(1);
  });

  it('refetches with the query options currently in force', async () => {
    const hook = await mount(['a']);

    await act(async () => {
      await hook.result.current.fetchSuggestions({ status: 'deferred' });
    });
    emit('suggestion', 'b');
    await flushDebounce();

    expect(client.list).toHaveBeenLastCalledWith({ status: 'deferred' });
  });

  it('does not show a loading state during a live refetch', async () => {
    const hook = await mount(['a']);

    let resolveList: (value: unknown) => void = () => {};
    client.list.mockReturnValue(
      new Promise((resolve) => {
        resolveList = resolve;
      })
    );
    emit('suggestion', 'b');
    await flushDebounce();

    expect(client.list).toHaveBeenCalledTimes(2);
    expect(hook.result.current.isLoading).toBe(false);

    resolveList(listOf(['a', 'b']));
    await settle();
    expect(hook.result.current.suggestions).toHaveLength(2);
  });

  it('keeps the list and reports no error when a live refetch fails', async () => {
    const hook = await mount(['a']);

    client.list.mockResolvedValue({ success: false, error: 'boom' });
    emit('suggestion', 'b');
    await flushDebounce();

    expect(client.list).toHaveBeenCalledTimes(2);
    expect(hook.result.current.suggestions.map((s) => s.id)).toEqual(['a']);
    expect(hook.result.current.error).toBeNull();
  });

  it('drops a slow older response that a newer refetch has overtaken', async () => {
    const hook = await mount(['a']);

    let resolveOld: (value: unknown) => void = () => {};
    client.list.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveOld = resolve;
      })
    );
    emit('suggestion', 'b');
    await flushDebounce();

    client.list.mockResolvedValue(listOf(['a', 'b', 'c']));
    emit('suggestion', 'c');
    await flushDebounce();
    expect(hook.result.current.suggestions).toHaveLength(3);

    resolveOld(listOf(['a', 'b']));
    await settle();
    expect(hook.result.current.suggestions).toHaveLength(3);
  });

  it('reports the failure when a live refetch overtakes a foreground load and fails', async () => {
    let resolveMount: (value: unknown) => void = () => {};
    client.list.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveMount = resolve;
      })
    );
    client.counts.mockResolvedValue(countsOf(0));
    const hook = renderHook(() => useSuggestions());
    await settle();
    expect(hook.result.current.isLoading).toBe(true);

    client.list.mockResolvedValue({ success: false, error: 'boom' });
    emit('suggestion', 'b');
    await flushDebounce();
    resolveMount(listOf(['a']));
    await settle();

    expect(hook.result.current.isLoading).toBe(false);
    expect(hook.result.current.error).toBe('boom');
  });

  it('keeps an approved suggestion out of the list after its own change arrives', async () => {
    const hook = await mount(['a', 'b']);
    client.approve.mockResolvedValue({
      success: true,
      data: { suggestion: makeSuggestion('a'), entity: { id: 'entity-1' } },
    });
    client.list.mockResolvedValue(listOf(['b']));
    client.counts.mockResolvedValue(countsOf(1));

    await act(async () => {
      await hook.result.current.approveSuggestion('a');
    });
    expect(hook.result.current.suggestions.map((s) => s.id)).toEqual(['b']);

    emit('suggestion', 'a');
    await flushDebounce();

    expect(hook.result.current.suggestions.map((s) => s.id)).toEqual(['b']);
    expect(hook.result.current.counts?.pending).toBe(1);
  });

  it('stops refetching after unmount', async () => {
    const hook = await mount(['a']);
    hook.unmount();

    emit('suggestion', 'b');
    await flushDebounce();

    expect(client.list).toHaveBeenCalledTimes(1);
  });
});
