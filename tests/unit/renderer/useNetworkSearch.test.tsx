// SPDX-License-Identifier: EUPL-1.2
/**
 * useNetworkSearch — unit tests
 *
 * Slice: Semantic Search Renderer Wiring (2026-06-01)
 * Task 6 — Scenario 1 (hybrid happy path).
 * Subsequent tasks (7-10) add scenarios 2-7 to this suite.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  searchClient: {
    hybrid: vi.fn(),
    fullText: vi.fn(),
  },
  settingsClient: {
    get: vi
      .fn()
      .mockResolvedValue({ success: true, data: { value: 'hybrid' } }),
  },
}));

import {
  searchClient,
  settingsClient,
} from '../../../src/renderer/src/ipc/clients';
import { useNetworkSearch } from '../../../src/renderer/src/hooks/domain/useNetworkSearch';

// Default settings mock: engine === 'hybrid' (no bypass).
// Each scenario's beforeEach re-applies this default after vi.clearAllMocks().
const setHybridEngineDefault = () => {
  (settingsClient.get as ReturnType<typeof vi.fn>).mockResolvedValue({
    success: true,
    data: { value: 'hybrid' },
  });
};

describe('useNetworkSearch — Scenario 7 (isSearching surface)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    setHybridEngineDefault();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // The hook MUST expose isSearching=true between debounce-fire and first
  // result. The Network page consumer (Task 11) renders skeleton rows on
  // (isSearching && results.length === 0). This test pins the surface so
  // accidental setIsSearching leaks (forgetting !signal.aborted guard,
  // missing finally clause, etc.) are caught.
  it('isSearching transitions: false → true (debounce fires) → false (results arrive)', async () => {
    let resolveHybrid: ((v: unknown) => void) | undefined;
    (searchClient.hybrid as ReturnType<typeof vi.fn>).mockImplementation(
      () =>
        new Promise((r) => {
          resolveHybrid = r;
        })
    );

    const { result } = renderHook(() => useNetworkSearch('Alice'));

    // Initial: idle, isSearching=false
    expect(result.current.isSearching).toBe(false);

    // After debounce (200ms) and settings flush microtask:
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
      await Promise.resolve();
      await Promise.resolve();
    });

    // Request in flight — isSearching=true, results not yet populated
    expect(result.current.isSearching).toBe(true);
    expect(result.current.results).toEqual([]);

    // Resolve hybrid
    await act(async () => {
      resolveHybrid?.({
        success: true,
        data: [{ entity: { id: 'x', type: 'Contact', name: 'X' }, score: 1 }],
      });
      await Promise.resolve();
    });

    // Settled — isSearching=false
    expect(result.current.isSearching).toBe(false);
    expect(result.current.lane).toBe('hybrid');
  });
});

describe('useNetworkSearch — Scenario 1 (happy path)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    setHybridEngineDefault();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns hybrid results on success, lane="hybrid", fallbackUsed=false', async () => {
    (searchClient.hybrid as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: [
        {
          entity: {
            id: 'alice-eng-lead-stripe',
            type: 'Contact',
            name: 'Alice Chen',
          },
          score: 1.0,
          vector_rank: 1,
        },
      ],
    });

    const { result } = renderHook(() => useNetworkSearch('VP eng at Stripe'));

    // Initially: idle (before debounce fires)
    expect(result.current.lane).toBe('idle');

    // Advance past the debounce window and flush pending microtasks/state.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.lane).toBe('hybrid');
    expect(result.current.results).toHaveLength(1);
    expect(result.current.results[0].entity.id).toBe('alice-eng-lead-stripe');
    expect(result.current.fallbackUsed).toBe(false);
    expect(result.current.error).toBeNull();
    expect(searchClient.fullText).not.toHaveBeenCalled();
  });
});

describe('useNetworkSearch — Scenario 2 (SERVICE_UNAVAILABLE → fullText fallback)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    setHybridEngineDefault();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('demotes to fullText when hybrid returns SERVICE_UNAVAILABLE', async () => {
    (searchClient.hybrid as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: false,
      code: 'SERVICE_UNAVAILABLE',
      error: 'embeddings not initialised',
    });
    (searchClient.fullText as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: [
        {
          entity: {
            id: 'alice-eng-lead-stripe',
            type: 'Contact',
            name: 'Alice Chen',
          },
          score: 0.5,
        },
      ],
    });

    const { result } = renderHook(() => useNetworkSearch('Alice'));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.lane).toBe('fullText');
    expect(result.current.fallbackUsed).toBe(true);
    expect(result.current.results).toHaveLength(1);
    expect(result.current.results[0].entity.id).toBe('alice-eng-lead-stripe');
    expect(searchClient.fullText).toHaveBeenCalledTimes(1);
  });
});

describe('useNetworkSearch — Scenario 3 (RATE_LIMIT → fullText fallback, no retry)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    setHybridEngineDefault();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('demotes to fullText when hybrid returns RATE_LIMIT (no retry)', async () => {
    (searchClient.hybrid as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: false,
      code: 'RATE_LIMIT',
      error: 'rate limit exceeded',
    });
    (searchClient.fullText as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: [],
    });

    const { result } = renderHook(() => useNetworkSearch('Stripe'));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.fallbackUsed).toBe(true);
    expect(searchClient.hybrid).toHaveBeenCalledTimes(1);
    expect(searchClient.fullText).toHaveBeenCalledTimes(1);
  });
});

describe('useNetworkSearch — Scenario 4 (TIMEOUT 500ms → fullText fallback)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    setHybridEngineDefault();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('falls back to fullText with TIMEOUT error when hybrid exceeds 500ms', async () => {
    // Hybrid never resolves — pure timeout case
    (searchClient.hybrid as ReturnType<typeof vi.fn>).mockImplementation(
      () => new Promise(() => {})
    );
    (searchClient.fullText as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: [],
    });

    const { result } = renderHook(() => useNetworkSearch('Alice'));

    // Advance past the 200ms debounce so the search effect kicks off
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    // Flush microtasks so the async settings-read (settings.search.engine)
    // resolves and execution proceeds to schedule the timeout race.
    await act(async () => {
      await Promise.resolve();
    });
    // Advance past the 500ms fallbackTimeoutMs so the timeout fires
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    // Flush microtasks so the fullText fallback resolves and state updates
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.lane).toBe('fullText');
    expect(result.current.fallbackUsed).toBe(true);
    expect(result.current.error?.code).toBe('TIMEOUT');
    expect(searchClient.fullText).toHaveBeenCalledTimes(1);
  });
});

describe('useNetworkSearch — Scenario 5 (both lanes fail → hard error)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    setHybridEngineDefault();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('surfaces hard error when both hybrid and fullText fail', async () => {
    (searchClient.hybrid as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: false,
      code: 'SERVICE_UNAVAILABLE',
      error: 'embeddings not initialised',
    });
    (searchClient.fullText as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: false,
      error: 'db read failed',
    });

    const { result } = renderHook(() => useNetworkSearch('Alice'));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.lane).toBe('idle');
    expect(result.current.results).toHaveLength(0);
    expect(result.current.error).not.toBeNull();
    expect(result.current.error?.code).toBe('SERVICE_UNAVAILABLE');
  });
});

describe('useNetworkSearch — Scenario 9 (settings toggle → bypass hybrid)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('skips hybrid when settings.search.engine === "fullText"', async () => {
    (settingsClient.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: { value: 'fullText' },
    });
    (searchClient.fullText as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: [],
    });

    const { result } = renderHook(() => useNetworkSearch('Alice'));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.lane).toBe('fullText');
    expect(result.current.fallbackUsed).toBe(false);
    expect(searchClient.hybrid).not.toHaveBeenCalled();
    expect(searchClient.fullText).toHaveBeenCalledTimes(1);
  });
});

describe('useNetworkSearch — Scenario 6 (cancellation drops stale response)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    setHybridEngineDefault();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('drops a late-resolving hybrid response from a stale (cancelled) query', async () => {
    // First call: capture resolve so we can resolve it AFTER the rerender
    let resolveFirst: (v: unknown) => void = () => {};
    const firstHybridPromise = new Promise((resolve) => {
      resolveFirst = resolve;
    });

    (searchClient.hybrid as ReturnType<typeof vi.fn>)
      .mockImplementationOnce(() => firstHybridPromise)
      .mockResolvedValueOnce({ success: true, data: [] });

    const { result, rerender } = renderHook(
      ({ q }: { q: string }) => useNetworkSearch(q),
      { initialProps: { q: 'Ali' } }
    );

    // First debounce fires → first hybrid call in flight (never resolves yet)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });

    // User types — query changes; previous search must be cancelled
    rerender({ q: 'Alic' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    // Second hybrid call resolves with empty data
    await act(async () => {
      await Promise.resolve();
    });

    // NOW resolve the stale first promise — must be discarded by AbortController guard
    await act(async () => {
      resolveFirst({
        success: true,
        data: [
          {
            entity: { id: 'stale', type: 'Contact', name: 'Stale Result' },
            score: 1,
          },
        ],
      });
      await Promise.resolve();
    });

    expect(result.current.results.some((r) => r.entity.id === 'stale')).toBe(
      false
    );
  });
});
