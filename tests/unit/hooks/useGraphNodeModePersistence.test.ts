// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * Unit tests for useGraphNodeModePersistence (Story 61.2) — the one owner of
 * the graph node mode and its `app.networkGraphMode` persistence.
 *
 * Covers the AC that a slow or failing settings read must still render the
 * graph (in the default Company mode) rather than surfacing an error state.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

const mockSettingsGet = vi.fn();
const mockSettingsUpdate = vi.fn();

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  settingsClient: {
    get: (...args: unknown[]) => mockSettingsGet(...args),
    update: (...args: unknown[]) => mockSettingsUpdate(...args),
  },
}));

import {
  GRAPH_NODE_MODE_HYDRATION_TIMEOUT_MS,
  GRAPH_NODE_MODE_SETTING_KEY,
  normalizeGraphNodeMode,
  useGraphNodeModePersistence,
} from '../../../src/renderer/src/hooks/domain/useGraphNodeModePersistence';
import type { GraphNodeMode } from '../../../src/renderer/src/hooks/domain/useExpandCollapseGraph.positionCache';
import { initialGraphMode } from '../../../src/renderer/src/stores/ui/graphSlice';
import { useUIStore } from '../../../src/renderer/src/stores/uiStore';

/** The store's shipped default, read from the slice rather than hardcoded —
 * hardcoding it here is what would let the hook's own sentinel drift unnoticed
 * when Story 61.6 retires `'allRelationships'`. */
const STORE_DEFAULT_MODE = initialGraphMode.graphViewMode;

beforeEach(() => {
  vi.clearAllMocks();
  mockSettingsUpdate.mockResolvedValue({ success: true });
  // Back to the store's shipped initial value between tests.
  act(() => {
    useUIStore.getState().setGraphViewMode(STORE_DEFAULT_MODE);
  });
});

describe('normalizeGraphNodeMode', () => {
  it('returns the two supported modes unchanged', () => {
    expect(normalizeGraphNodeMode('tagLinked')).toBe('tagLinked');
    expect(normalizeGraphNodeMode('workRelationships')).toBe(
      'workRelationships'
    );
  });

  it('maps the legacy allRelationships mode onto the default', () => {
    expect(normalizeGraphNodeMode('allRelationships')).toBe(
      'workRelationships'
    );
  });

  it('never throws on a non-string, null or undefined value', () => {
    expect(normalizeGraphNodeMode(null)).toBe('workRelationships');
    expect(normalizeGraphNodeMode(undefined)).toBe('workRelationships');
    expect(normalizeGraphNodeMode(42)).toBe('workRelationships');
    expect(normalizeGraphNodeMode(['tagLinked'])).toBe('workRelationships');
  });

  it('unwraps the defensive { value } shape', () => {
    expect(normalizeGraphNodeMode({ value: 'tagLinked' })).toBe('tagLinked');
    expect(normalizeGraphNodeMode({ value: 'nonsense' })).toBe(
      'workRelationships'
    );
  });
});

describe('useGraphNodeModePersistence', () => {
  it('falls back to the default mode when the key is unset (data: null)', async () => {
    mockSettingsGet.mockResolvedValue({ success: true, data: null });

    const { result } = renderHook(() => useGraphNodeModePersistence());

    await waitFor(() => expect(result.current.hydrated).toBe(true));
    expect(result.current.mode).toBe('workRelationships');
    expect(mockSettingsGet).toHaveBeenCalledWith({
      key: GRAPH_NODE_MODE_SETTING_KEY,
    });
  });

  it('hydrates the raw stored value', async () => {
    mockSettingsGet.mockResolvedValue({ success: true, data: 'tagLinked' });

    const { result } = renderHook(() => useGraphNodeModePersistence());

    await waitFor(() => expect(result.current.mode).toBe('tagLinked'));
    expect(result.current.hydrated).toBe(true);
    // The store is the single source of truth — the legacy sidebar selector
    // reads the same field.
    expect(useUIStore.getState().graphMode.graphViewMode).toBe('tagLinked');
  });

  it('hydrates the { value } wrapper shape', async () => {
    mockSettingsGet.mockResolvedValue({
      success: true,
      data: { value: 'tagLinked' },
    });

    const { result } = renderHook(() => useGraphNodeModePersistence());

    await waitFor(() => expect(result.current.mode).toBe('tagLinked'));
  });

  it('still hydrates (in the default mode) when the settings read rejects', async () => {
    mockSettingsGet.mockRejectedValue(new Error('settings unavailable'));

    const { result } = renderHook(() => useGraphNodeModePersistence());

    await waitFor(() => expect(result.current.hydrated).toBe(true));
    expect(result.current.mode).toBe('workRelationships');
  });

  it('reads the setting only once per hook instance', async () => {
    mockSettingsGet.mockResolvedValue({ success: true, data: null });

    const { result, rerender } = renderHook(() =>
      useGraphNodeModePersistence()
    );
    await waitFor(() => expect(result.current.hydrated).toBe(true));
    rerender();
    rerender();

    expect(mockSettingsGet).toHaveBeenCalledTimes(1);
  });

  it('setMode updates the store immediately and persists once', async () => {
    mockSettingsGet.mockResolvedValue({ success: true, data: null });

    const { result } = renderHook(() => useGraphNodeModePersistence());
    await waitFor(() => expect(result.current.hydrated).toBe(true));

    act(() => {
      result.current.setMode('tagLinked');
    });

    expect(result.current.mode).toBe('tagLinked');
    expect(useUIStore.getState().graphMode.graphViewMode).toBe('tagLinked');
    expect(mockSettingsUpdate).toHaveBeenCalledTimes(1);
    expect(mockSettingsUpdate).toHaveBeenCalledWith({
      key: GRAPH_NODE_MODE_SETTING_KEY,
      value: 'tagLinked',
    });
  });

  it('keeps the mode when persisting fails', async () => {
    mockSettingsGet.mockResolvedValue({ success: true, data: null });
    mockSettingsUpdate.mockRejectedValue(new Error('disk full'));

    const { result } = renderHook(() => useGraphNodeModePersistence());
    await waitFor(() => expect(result.current.hydrated).toBe(true));

    act(() => {
      result.current.setMode('tagLinked');
    });

    expect(result.current.mode).toBe('tagLinked');
  });

  it('normalises a legacy allRelationships store value into the default mode', async () => {
    mockSettingsGet.mockResolvedValue({ success: true, data: null });

    const { result } = renderHook(() => useGraphNodeModePersistence());
    await waitFor(() => expect(result.current.hydrated).toBe(true));

    act(() => {
      // The retired 3-way sidebar selector wrote the same store field; the
      // cast keeps this runtime coercion proof alive now that the store type
      // no longer admits the legacy value (61.6e).
      useUIStore
        .getState()
        .setGraphViewMode('allRelationships' as unknown as GraphNodeMode);
    });

    expect(result.current.mode).toBe('workRelationships');
  });

  it('does not overwrite a mode another surface already chose for this mount', async () => {
    // The contact table's tag chip sets the mode and *then* navigates into
    // graph mode, so the hook mounts with the choice already in the store.
    // Hydrating over it would silently discard the graph the user asked for.
    act(() => {
      useUIStore.getState().setGraphViewMode('tagLinked');
    });
    mockSettingsGet.mockResolvedValue({
      success: true,
      data: 'workRelationships',
    });

    const { result } = renderHook(() => useGraphNodeModePersistence());
    await waitFor(() => expect(result.current.hydrated).toBe(true));

    expect(result.current.mode).toBe('tagLinked');
    expect(mockSettingsGet).not.toHaveBeenCalled();
  });

  it('does not let a late hydration undo a mode the user just toggled', async () => {
    let resolveGet: (value: unknown) => void = () => {};
    mockSettingsGet.mockReturnValue(
      new Promise((resolve) => {
        resolveGet = resolve;
      })
    );

    const { result } = renderHook(() => useGraphNodeModePersistence());

    act(() => {
      result.current.setMode('tagLinked');
    });
    expect(result.current.mode).toBe('tagLinked');

    await act(async () => {
      resolveGet({ success: true, data: 'workRelationships' });
    });

    expect(result.current.mode).toBe('tagLinked');
  });

  it('does not let a late hydration undo a mode another surface set meanwhile (Story 87.10 rail)', async () => {
    let resolveGet: (value: unknown) => void = () => {};
    mockSettingsGet.mockReturnValue(
      new Promise((resolve) => {
        resolveGet = resolve;
      })
    );

    const { result } = renderHook(() => useGraphNodeModePersistence());

    // The Graph rail's radios write the store directly, not through setMode.
    act(() => {
      useUIStore.getState().setGraphViewMode('tagLinked');
    });

    await act(async () => {
      resolveGet({ success: true, data: 'workRelationships' });
    });

    expect(result.current.hydrated).toBe(true);
    expect(result.current.mode).toBe('tagLinked');
    // A deliberate choice: it is persisted once hydration ends.
    await waitFor(() =>
      expect(mockSettingsUpdate).toHaveBeenCalledWith({
        key: GRAPH_NODE_MODE_SETTING_KEY,
        value: 'tagLinked',
      })
    );
  });

  it('does not let the hydration timeout reset a mode another surface set meanwhile', async () => {
    vi.useFakeTimers();
    try {
      mockSettingsGet.mockReturnValue(new Promise(() => {}));

      const { result } = renderHook(() => useGraphNodeModePersistence());
      act(() => {
        useUIStore.getState().setGraphViewMode('tagLinked');
      });

      await act(async () => {
        vi.advanceTimersByTime(GRAPH_NODE_MODE_HYDRATION_TIMEOUT_MS + 1);
      });

      expect(result.current.hydrated).toBe(true);
      expect(useUIStore.getState().graphMode.graphViewMode).toBe('tagLinked');
    } finally {
      vi.useRealTimers();
    }
  });

  it('a late read still applies after the timeout wrote the default', async () => {
    vi.useFakeTimers();
    try {
      let resolveGet: (value: unknown) => void = () => {};
      mockSettingsGet.mockReturnValue(
        new Promise((resolve) => {
          resolveGet = resolve;
        })
      );

      const { result } = renderHook(() => useGraphNodeModePersistence());
      await act(async () => {
        vi.advanceTimersByTime(GRAPH_NODE_MODE_HYDRATION_TIMEOUT_MS + 1);
      });
      await act(async () => {
        resolveGet({ success: true, data: 'tagLinked' });
      });

      expect(result.current.mode).toBe('tagLinked');
    } finally {
      vi.useRealTimers();
    }
  });

  it('hydrates (unblocking the seed fetch) even if the read never settles', async () => {
    vi.useFakeTimers();
    try {
      // A promise that never resolves — a stalled main process.
      mockSettingsGet.mockReturnValue(new Promise(() => {}));

      const { result } = renderHook(() => useGraphNodeModePersistence());
      expect(result.current.hydrated).toBe(false);

      await act(async () => {
        vi.advanceTimersByTime(GRAPH_NODE_MODE_HYDRATION_TIMEOUT_MS);
      });

      expect(result.current.hydrated).toBe(true);
      expect(result.current.mode).toBe('workRelationships');
    } finally {
      vi.useRealTimers();
    }
  });

  // ── Regressions found by the follow-up review ────────────────────────────

  it('hydrates whatever the store ships as its default, not a hardcoded value', async () => {
    // The hook decides "another surface already chose a mode" by comparing the
    // store against its shipped default. If that sentinel is ever hand-copied
    // and the slice's default changes (Story 61.6 retires 'allRelationships'),
    // every mount reads as "already chosen", hydration stops running and AC5
    // dies silently. Seeding from the slice keeps this test honest.
    mockSettingsGet.mockResolvedValue({ success: true, data: 'tagLinked' });

    const { result } = renderHook(() => useGraphNodeModePersistence());

    await waitFor(() => expect(result.current.hydrated).toBe(true));
    expect(mockSettingsGet).toHaveBeenCalledWith({
      key: GRAPH_NODE_MODE_SETTING_KEY,
    });
    expect(result.current.mode).toBe('tagLinked');
  });

  it('collapses the store onto the default mode when the read rejects', async () => {
    // `GraphModeCanvas` maps the legacy 'allRelationships' store value to NO
    // relation filter at all, so leaving it there renders every relation type
    // in a graph the toggle labels "Companies". The story requires the DEFAULT
    // COMPANY MODE on the failure path, which is a store-level claim — asserting
    // only `result.current.mode` would miss it entirely.
    mockSettingsGet.mockRejectedValue(new Error('ipc down'));

    const { result } = renderHook(() => useGraphNodeModePersistence());

    await waitFor(() => expect(result.current.hydrated).toBe(true));
    await waitFor(() =>
      expect(useUIStore.getState().graphMode.graphViewMode).toBe(
        'workRelationships'
      )
    );
    expect(result.current.mode).toBe('workRelationships');
    // The default was never confirmed against the setting — writing it back
    // would erase whatever mode is actually stored.
    expect(mockSettingsUpdate).not.toHaveBeenCalled();
  });

  it('collapses the store onto the default mode when the read times out', async () => {
    vi.useFakeTimers();
    try {
      mockSettingsGet.mockReturnValue(new Promise(() => {}));

      const { result } = renderHook(() => useGraphNodeModePersistence());

      await act(async () => {
        vi.advanceTimersByTime(GRAPH_NODE_MODE_HYDRATION_TIMEOUT_MS + 1);
      });

      expect(result.current.hydrated).toBe(true);
      expect(useUIStore.getState().graphMode.graphViewMode).toBe(
        'workRelationships'
      );
      expect(mockSettingsUpdate).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('persists an explicit choice of the already-active option after a failed read', async () => {
    // After the failure path above the store already holds the default, so
    // clicking "Companies" changes nothing the persist EFFECT can observe —
    // its deps never fire. An explicit user action must still be saved.
    mockSettingsGet.mockRejectedValue(new Error('ipc down'));

    const { result } = renderHook(() => useGraphNodeModePersistence());
    await waitFor(() => expect(result.current.hydrated).toBe(true));
    await waitFor(() =>
      expect(useUIStore.getState().graphMode.graphViewMode).toBe(
        'workRelationships'
      )
    );
    expect(mockSettingsUpdate).not.toHaveBeenCalled();

    act(() => result.current.setMode('workRelationships'));

    await waitFor(() =>
      expect(mockSettingsUpdate).toHaveBeenCalledWith({
        key: GRAPH_NODE_MODE_SETTING_KEY,
        value: 'workRelationships',
      })
    );
  });

  it('does not persist the same mode twice across setMode and the effect', async () => {
    mockSettingsGet.mockResolvedValue({ success: true, data: null });

    const { result } = renderHook(() => useGraphNodeModePersistence());
    await waitFor(() => expect(result.current.hydrated).toBe(true));

    act(() => result.current.setMode('tagLinked'));
    await waitFor(() => expect(result.current.mode).toBe('tagLinked'));

    const tagWrites = mockSettingsUpdate.mock.calls.filter(
      (call) => (call[0] as { value: string }).value === 'tagLinked'
    );
    expect(tagWrites).toHaveLength(1);
  });
});
