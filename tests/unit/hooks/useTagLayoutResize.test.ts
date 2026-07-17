// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for useTagLayoutResize — re-fits the tag-mode layered layout when
 * the window resizes (debounced), bumping layoutVersion so the camera
 * refits to the reshaped bands.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { MultiGraph } from 'graphology';
import { useTagLayoutResize } from '../../../src/renderer/src/hooks/domain/useTagLayoutResize';

function buildTagGraph(): MultiGraph {
  const g = new MultiGraph();
  g.addNode('tag1', {
    entityType: 'Tag',
    isSeed: true,
    hidden: false,
    x: 0,
    y: 0,
    size: 10,
  });
  g.addNode('c1', {
    entityType: 'Contact',
    isSeed: true,
    hidden: false,
    x: 10,
    y: 0,
    size: 10,
  });
  return g;
}

const TAG_MODE_REF = {
  current: { filterByRelationType: ['tagged_with', 'works_at'] },
};
const WORK_MODE_REF = { current: { filterByRelationType: ['works_at'] } };

function fireResize(): void {
  window.dispatchEvent(new Event('resize'));
}

describe('useTagLayoutResize', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('re-runs the layered layout and bumps layoutVersion on resize in tag mode', () => {
    const graph = buildTagGraph();
    const syncMirror = vi.fn();

    renderHook(() => useTagLayoutResize(graph, TAG_MODE_REF, syncMirror));

    fireResize();
    expect(syncMirror).not.toHaveBeenCalled(); // debounced
    vi.advanceTimersByTime(300);

    expect(syncMirror).toHaveBeenCalledWith(undefined, undefined, true);
    // The layered layout actually ran: the tag moved to its top band (+Y)
    expect(Number(graph.getNodeAttribute('tag1', 'y'))).toBeGreaterThan(0);
  });

  it('debounces bursts of resize events into a single re-layout', () => {
    const graph = buildTagGraph();
    const syncMirror = vi.fn();

    renderHook(() => useTagLayoutResize(graph, TAG_MODE_REF, syncMirror));

    fireResize();
    vi.advanceTimersByTime(100);
    fireResize();
    vi.advanceTimersByTime(100);
    fireResize();
    vi.advanceTimersByTime(300);

    expect(syncMirror).toHaveBeenCalledTimes(1);
  });

  it('does nothing outside tag mode', () => {
    const graph = buildTagGraph();
    const syncMirror = vi.fn();

    renderHook(() => useTagLayoutResize(graph, WORK_MODE_REF, syncMirror));

    fireResize();
    vi.advanceTimersByTime(300);

    expect(syncMirror).not.toHaveBeenCalled();
  });

  it('does nothing for an empty graph', () => {
    const graph = new MultiGraph();
    const syncMirror = vi.fn();

    renderHook(() => useTagLayoutResize(graph, TAG_MODE_REF, syncMirror));

    fireResize();
    vi.advanceTimersByTime(300);

    expect(syncMirror).not.toHaveBeenCalled();
  });

  it('removes the listener and cancels the pending debounce on unmount', () => {
    const graph = buildTagGraph();
    const syncMirror = vi.fn();

    const { unmount } = renderHook(() =>
      useTagLayoutResize(graph, TAG_MODE_REF, syncMirror)
    );

    fireResize(); // pending debounce
    unmount();
    vi.advanceTimersByTime(300);
    fireResize(); // listener removed
    vi.advanceTimersByTime(300);

    expect(syncMirror).not.toHaveBeenCalled();
  });
});
