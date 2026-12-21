// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * Story 86.5 — what a new seed means for the camera, the focus and the
 * selection. Covers the I/O matrix rows "Selected node survives", "Selected
 * node removed" and "Initial load / view-mode switch" at the decision layer;
 * the canvas half (restore vs reset) is `sigmaCameraCarryOver.test.ts`.
 */

import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  isSelectionLost,
  nextSeedFrame,
  useSeedRefreshFrame,
  type SeedFrame,
  type UseSeedRefreshFrameOptions,
} from '../../../src/renderer/src/hooks/domain/useSeedRefreshFrame';

const seed = (...ids: string[]) => ids.map((id) => ({ id }));
const WORK = 'mode:workRelationships';

function loaded(seedNodes = seed('n1', 'n2')): SeedFrame {
  return nextSeedFrame(
    null,
    { seedNodes, origin: 'load', sourceKey: WORK },
    null
  );
}

describe('nextSeedFrame', () => {
  it('frames the first seed: no camera to keep, a fresh focus key', () => {
    const seedNodes = seed('n1');
    const frame = nextSeedFrame(
      null,
      { seedNodes, origin: 'refresh', sourceKey: WORK },
      null
    );

    expect(frame.keepCamera).toBe(false);
    expect(frame.focusKey).toBe(seedNodes);
  });

  it('a refresh of the source on screen keeps the camera and the focus key', () => {
    const first = loaded();
    const frame = nextSeedFrame(
      first,
      { seedNodes: seed('n1', 'n2', 'n9'), origin: 'refresh', sourceKey: WORK },
      'n1'
    );

    expect(frame.keepCamera).toBe(true);
    expect(frame.focusKey).toBe(first.focusKey);
  });

  it('keeps the focus key across consecutive refreshes', () => {
    const first = loaded();
    const second = nextSeedFrame(
      first,
      { seedNodes: seed('n1', 'n2'), origin: 'refresh', sourceKey: WORK },
      null
    );
    const third = nextSeedFrame(
      second,
      { seedNodes: seed('n1'), origin: 'refresh', sourceKey: WORK },
      null
    );

    expect(third.focusKey).toBe(first.focusKey);
  });

  it('a refresh that drops the focused node flags it, without discarding focus behind its back', () => {
    const first = loaded();
    const frame = nextSeedFrame(
      first,
      { seedNodes: seed('n2'), origin: 'refresh', sourceKey: WORK },
      'n1'
    );

    expect(frame.keepCamera).toBe(true);
    expect(frame.focusLost).toBe(true);
    // Unchanged, so `useFocusCamera` does not silently drop the focus: it is
    // cleared through `clearFocus` (camera reset, `onFocusCleared`).
    expect(frame.focusKey).toBe(first.focusKey);
  });

  it('a surviving or absent focus is never flagged lost', () => {
    const survives = nextSeedFrame(
      loaded(),
      { seedNodes: seed('n1'), origin: 'refresh', sourceKey: WORK },
      'n1'
    );
    const loadWithoutIt = nextSeedFrame(
      loaded(),
      { seedNodes: seed('n2'), origin: 'load', sourceKey: WORK },
      'n1'
    );

    expect(survives.focusLost).toBe(false);
    expect(loadWithoutIt.focusLost).toBe(false);
  });

  it('a load of the same source (a re-enable) frames the graph again', () => {
    const seedNodes = seed('n1', 'n2');
    const frame = nextSeedFrame(
      loaded(),
      { seedNodes, origin: 'load', sourceKey: WORK },
      null
    );

    expect(frame.keepCamera).toBe(false);
    expect(frame.focusKey).toBe(seedNodes);
  });

  it('a refresh of ANOTHER source (mode switch, leaving a focused network) frames the graph', () => {
    const toTags = nextSeedFrame(
      loaded(),
      { seedNodes: seed('t1'), origin: 'refresh', sourceKey: 'mode:tagLinked' },
      null
    );
    const leaveFocus = nextSeedFrame(
      nextSeedFrame(
        null,
        { seedNodes: seed('x'), origin: 'load', sourceKey: 'focus:x' },
        null
      ),
      { seedNodes: seed('n1'), origin: 'refresh', sourceKey: WORK },
      null
    );

    expect(toTags.keepCamera).toBe(false);
    expect(leaveFocus.keepCamera).toBe(false);
  });
});

describe('isSelectionLost', () => {
  const refreshed = nextSeedFrame(
    loaded(),
    { seedNodes: seed('n1', 'n9'), origin: 'refresh', sourceKey: WORK },
    null
  );

  it('is true only for a refresh that no longer seeds the selected node', () => {
    expect(isSelectionLost(refreshed, 'n2')).toBe(true);
    expect(isSelectionLost(refreshed, 'n1')).toBe(false);
    expect(isSelectionLost(refreshed, null)).toBe(false);
  });

  it('never closes the selection on a load — the mode handoff owns that', () => {
    expect(isSelectionLost(loaded(seed('n9')), 'n1')).toBe(false);
  });
});

describe('useSeedRefreshFrame', () => {
  type Props = Omit<
    UseSeedRefreshFrameOptions,
    'onSelectionLost' | 'onFocusLost'
  >;

  function renderFrame(initialProps: Props) {
    const onSelectionLost = vi.fn();
    const onFocusLost = vi.fn();
    const view = renderHook(
      (props: Props) =>
        useSeedRefreshFrame({ ...props, onSelectionLost, onFocusLost }),
      { initialProps }
    );
    return { ...view, onSelectionLost, onFocusLost };
  }

  const settled = { layoutSettled: true };
  const base: Props = {
    seedNodes: seed('n1', 'n2'),
    origin: 'load',
    sourceKey: WORK,
    focusedNodeId: null,
    selectedNodeId: 'n1',
    graphLayout: settled,
  };

  it('keeps node detail open when the selected node survives a refresh', () => {
    const { result, rerender, onSelectionLost } = renderFrame(base);

    rerender({ ...base, seedNodes: seed('n1', 'n2', 'n9'), origin: 'refresh' });

    expect(result.current.keepCamera).toBe(true);
    expect(onSelectionLost).not.toHaveBeenCalled();
  });

  it('closes node detail once when a refresh removes the selected node', () => {
    const { rerender, onSelectionLost } = renderFrame(base);
    const refreshed = {
      ...base,
      seedNodes: seed('n2'),
      origin: 'refresh' as const,
    };

    rerender(refreshed);
    rerender(refreshed);

    expect(onSelectionLost).toHaveBeenCalledTimes(1);
  });

  it('holds one frame per seed array, so a selection made on it never closes', () => {
    const { result, rerender, onSelectionLost } = renderFrame(base);
    const refreshed = {
      ...base,
      seedNodes: seed('n1'),
      origin: 'refresh' as const,
    };
    rerender(refreshed);
    const frame = result.current;

    rerender({ ...refreshed, selectedNodeId: 'not-seeded' });

    expect(result.current).toBe(frame);
    expect(onSelectionLost).not.toHaveBeenCalled();
  });

  describe('a refresh that removed the focused node', () => {
    const removed: Props = {
      ...base,
      seedNodes: seed('n2'),
      origin: 'refresh',
      focusedNodeId: 'n1',
    };

    it('clears focus once a newer graph state has settled — not on the outgoing one', () => {
      const { rerender, onFocusLost } = renderFrame(base);

      rerender(removed);
      expect(onFocusLost).not.toHaveBeenCalled();

      rerender({ ...removed, graphLayout: { layoutSettled: false } });
      expect(onFocusLost).not.toHaveBeenCalled();

      rerender({ ...removed, graphLayout: { layoutSettled: true } });
      rerender({ ...removed, graphLayout: { layoutSettled: true } });
      expect(onFocusLost).toHaveBeenCalledTimes(1);
    });

    it('clears focus even when the rebuilt graph never reports unsettled', () => {
      const { rerender, onFocusLost } = renderFrame(base);

      rerender(removed);
      rerender({ ...removed, graphLayout: { layoutSettled: true } });

      expect(onFocusLost).toHaveBeenCalledTimes(1);
    });

    it('never clears a focus that survived', () => {
      const { rerender, onFocusLost } = renderFrame({
        ...base,
        focusedNodeId: 'n1',
      });

      rerender({ ...removed, seedNodes: seed('n1', 'n9') });
      rerender({
        ...removed,
        seedNodes: seed('n1', 'n9'),
        graphLayout: { layoutSettled: true },
      });

      expect(onFocusLost).not.toHaveBeenCalled();
    });
  });
});
