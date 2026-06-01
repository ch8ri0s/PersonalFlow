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
}));

import { searchClient } from '../../../src/renderer/src/ipc/clients';
import { useNetworkSearch } from '../../../src/renderer/src/hooks/domain/useNetworkSearch';

describe('useNetworkSearch — Scenario 1 (happy path)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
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
