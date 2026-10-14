// SPDX-License-Identifier: EUPL-1.2
/**
 * NetworkGraphContainer — unit tests (Story 61.6c).
 *
 * This is the only proof of the story's headline AC: after the relation-type
 * checkboxes were deleted, the classic `/network` host derives
 * `filterByRelationType` from the active node mode instead of from a prop —
 * and in particular never hands `KnowledgeGraphView` `undefined`, which every
 * downstream consumer reads as "no filter at all".
 *
 * `KnowledgeGraphView` is mocked (it owns Sigma/WebGL and its own IPC seed
 * fetch); the store is the real `uiStore`, driven through `setGraphViewMode`.
 */

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, act } from '@testing-library/react';
import type { GraphNodeMode } from '../../../hooks/domain/useExpandCollapseGraph.positionCache';

const { capturedProps, settingsGet, settingsUpdate } = vi.hoisted(() => ({
  capturedProps: [] as Array<Record<string, unknown>>,
  settingsGet: vi.fn(() => Promise.resolve({ data: null })),
  settingsUpdate: vi.fn(() => Promise.resolve({ data: null })),
}));

vi.mock('../../../ipc/clients', () => ({
  settingsClient: { get: settingsGet, update: settingsUpdate },
}));

vi.mock('../../../components/RelationshipGraph/KnowledgeGraphView', () => ({
  KnowledgeGraphView: (props: Record<string, unknown>) => {
    capturedProps.push(props);
    return React.createElement('div', {
      'data-testid': 'mock-knowledge-graph-view',
    });
  },
}));

import { NetworkGraphContainer } from '../NetworkGraphContainer';
import { useUIStore } from '../../../stores/uiStore';

/** Props the mocked graph received on its most recent render. */
function lastGraphProps(): Record<string, unknown> {
  const props = capturedProps.at(-1);
  expect(props).toBeDefined();
  return props as Record<string, unknown>;
}

function renderInMode(mode: GraphNodeMode) {
  act(() => {
    useUIStore.getState().setGraphViewMode(mode);
  });
  return render(<NetworkGraphContainer />);
}

describe('NetworkGraphContainer', () => {
  beforeEach(() => {
    capturedProps.length = 0;
    settingsGet.mockClear();
    settingsUpdate.mockClear();
    act(() => {
      // Back to the store's shipped default between tests.
      useUIStore.getState().setGraphViewMode('workRelationships');
    });
  });

  it('derives works_at from Company mode', () => {
    renderInMode('workRelationships');
    expect(lastGraphProps().filterByRelationType).toEqual(['works_at']);
  });

  it('derives tagged_with from Tag mode', () => {
    renderInMode('tagLinked');
    expect(lastGraphProps().filterByRelationType).toEqual(['tagged_with']);
  });

  it('collapses the legacy allRelationships value onto Company mode', () => {
    // The pre-61.6e shipped initial value, which can still sit in a stale
    // persisted setting. Before 61.6c it mapped to NO relation filter, so the
    // classic host rendered knows/colleagues/tagged_with edges in a graph the
    // toggle labels "Companies". The cast keeps this runtime proof alive now
    // that the store type no longer admits the legacy value.
    renderInMode('allRelationships' as unknown as GraphNodeMode);
    expect(lastGraphProps().filterByRelationType).toEqual(['works_at']);
  });

  it('never passes undefined or an empty filter for any store value', () => {
    const modes: GraphNodeMode[] = ['workRelationships', 'tagLinked'];
    for (const mode of modes) {
      const { unmount } = renderInMode(mode);
      const filter = lastGraphProps().filterByRelationType as
        | string[]
        | undefined;
      expect(filter).toBeDefined();
      expect(filter).not.toHaveLength(0);
      unmount();
    }
  });

  it('re-derives the filter when the mode changes', () => {
    renderInMode('workRelationships');
    expect(lastGraphProps().filterByRelationType).toEqual(['works_at']);

    act(() => {
      useUIStore.getState().setGraphViewMode('tagLinked');
    });

    expect(lastGraphProps().filterByRelationType).toEqual(['tagged_with']);
  });

  it('passes a stable array reference across re-renders in the same mode', () => {
    const { rerender } = renderInMode('workRelationships');
    const first = lastGraphProps().filterByRelationType;

    rerender(<NetworkGraphContainer />);

    expect(lastGraphProps().filterByRelationType).toBe(first);
  });

  it('does not run the mode-persistence hook itself', () => {
    // The container reads the store field directly and deliberately does NOT
    // call `useGraphNodeModePersistence()` — that hook already runs one layer
    // down inside `KnowledgeGraphView` (mocked away here), and a second call
    // would fire a duplicate `kg:settings:get` plus a duplicate fire-and-forget
    // `update` on every classic-host mount. This is the only thing standing
    // between that invariant and a future "tidy-up" that inlines the hook.
    //
    // Both modes are exercised because the hook takes different branches: from
    // the store's shipped default ('workRelationships') it runs the hydration
    // READ, and from an already-chosen mode it skips hydration but fires the
    // persist WRITE. One mode alone would leave half the invariant unguarded.
    const { unmount } = renderInMode('workRelationships');
    expect(settingsGet).not.toHaveBeenCalled();
    unmount();

    renderInMode('tagLinked');
    expect(settingsGet).not.toHaveBeenCalled();
    expect(settingsUpdate).not.toHaveBeenCalled();
  });

  it('still threads the focus seam through to the graph', () => {
    const graphFocusRef = React.createRef<never>() as React.MutableRefObject<
      never | null
    >;
    const onGraphRevisionChange = vi.fn();

    act(() => {
      useUIStore.getState().setGraphViewMode('workRelationships');
    });
    render(
      <NetworkGraphContainer
        graphFocusRef={graphFocusRef}
        onGraphRevisionChange={onGraphRevisionChange}
      />
    );

    expect(lastGraphProps().graphFocusRef).toBe(graphFocusRef);
    expect(lastGraphProps().onGraphRevisionChange).toBe(onGraphRevisionChange);
  });

  it('passes no onEscapeOverlays: Escape clears the graph in one press (Story 86.10)', () => {
    renderInMode('workRelationships');
    // The Classic host has no search overlay; only Graph mode's canvas
    // hands the graph's Escape handler an overlay to close first.
    expect(lastGraphProps()).not.toHaveProperty('onEscapeOverlays');
  });
});
