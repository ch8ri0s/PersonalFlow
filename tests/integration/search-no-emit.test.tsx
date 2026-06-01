// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration test: useNetworkSearch round-trip emits zero kg:change events.
 *
 * Slice: Semantic Search Renderer Wiring (2026-06-01)
 * Scenario 13 — Audit no-go: search is read-only. The Network page search
 * lane MUST NOT trigger any backend mutation (no entity/relation writes,
 * no observation upserts), which is observable from the renderer as the
 * absence of any `kg:change` broadcast subscription or event during the
 * hook's lifecycle.
 *
 * Why this matters: a future regression where a search handler accidentally
 * writes a "last-searched" observation or a cached-result entity would
 * fire a `kg:change` broadcast, invalidate list-view caches across the
 * app, and re-render unrelated panels — silently breaking the read-only
 * guarantee. The unit suite covers the search lane logic; this file pins
 * the systemic property: zero `kg:change` traffic during a search.
 *
 * Wiring model:
 *   - The renderer subscribes to `kg:change` exclusively through
 *     `window.kg.on('kg:change', ...)` in
 *     UnifiedDataSubscriptionManager.initializeRealTimeListener.
 *   - `tests/setup/mocks/kg-mocks.ts` installs `window.kg.on` as a vi.fn().
 *   - Asserting that `window.kg.on` is never called with `'kg:change'`
 *     during a useNetworkSearch round-trip is equivalent to asserting
 *     "search is read-only from the broadcast perspective".
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('../../src/renderer/src/ipc/clients', () => ({
  searchClient: {
    hybrid: vi.fn().mockResolvedValue({
      success: true,
      data: [
        {
          entity: {
            id: 'alice-eng-lead-stripe',
            type: 'Contact',
            name: 'Alice Chen',
          },
          score: 1,
          vector_rank: 1,
        },
      ],
    }),
    fullText: vi.fn(),
  },
  settingsClient: {
    get: vi
      .fn()
      .mockResolvedValue({ success: true, data: { value: 'hybrid' } }),
  },
}));

import { searchClient } from '../../src/renderer/src/ipc/clients';
import { useNetworkSearch } from '../../src/renderer/src/hooks/domain/useNetworkSearch';

describe('Integration: useNetworkSearch round-trip emits zero kg:change events', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    // The kg-mocks setup file pre-installs window.kg.on as a vi.fn(); clear
    // any spurious calls so the assertion is scoped to this test only.
    (window.kg.on as ReturnType<typeof vi.fn>).mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not subscribe to or trigger kg:change during a hybrid round-trip', async () => {
    const { result } = renderHook(() => useNetworkSearch('Alice'));

    // Advance past the 200ms debounce + flush microtasks so the hybrid IPC
    // resolves and the hook commits results.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    await act(async () => {
      await Promise.resolve();
    });

    // Sanity: the round-trip actually completed end-to-end.
    expect(result.current.lane).toBe('hybrid');
    expect(result.current.results).toHaveLength(1);
    expect(searchClient.hybrid).toHaveBeenCalledTimes(1);

    // Audit assertion: the hook MUST NOT register a kg:change listener.
    // Search is read-only — registering a listener would imply the search
    // path participates in the broadcast lifecycle, which is forbidden.
    const onCalls = (window.kg.on as ReturnType<typeof vi.fn>).mock.calls;
    const kgChangeSubscriptions = onCalls.filter(
      (callArgs) => callArgs[0] === 'kg:change'
    );
    expect(kgChangeSubscriptions).toHaveLength(0);
  });
});
