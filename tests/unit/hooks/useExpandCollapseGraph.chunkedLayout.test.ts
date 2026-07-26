// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * Unit tests for the chunked ForceAtlas2 runner (Story 61.1, AC7).
 *
 * `requestAnimationFrame`/`cancelAnimationFrame` are stubbed to invoke their
 * callback synchronously — this collapses the frame-by-frame schedule into a
 * single call stack so behavior (frame count, final convergence, cancel) can
 * be asserted deterministically without real animation-frame timing, per the
 * project convention of asserting configuration/behavior rather than
 * wall-clock timing in unit tests.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MultiGraph } from 'graphology';
import { runForceLayoutOnVisibleNodesChunked } from '../../../src/renderer/src/hooks/domain/useExpandCollapseGraph.helpers';

function addNode(g: MultiGraph, id: string, x = 0, y = 0) {
  g.addNode(id, { x, y, hidden: false, entityType: 'Contact' });
}

describe('runForceLayoutOnVisibleNodesChunked', () => {
  let originalRAF: typeof window.requestAnimationFrame;
  let originalCAF: typeof window.cancelAnimationFrame;
  let frameCount: number;

  beforeEach(() => {
    frameCount = 0;
    originalRAF = window.requestAnimationFrame;
    originalCAF = window.cancelAnimationFrame;
    window.requestAnimationFrame = ((cb: (time: number) => void) => {
      frameCount++;
      cb(0);
      return frameCount;
    }) as typeof window.requestAnimationFrame;
    window.cancelAnimationFrame = vi.fn();
  });

  afterEach(() => {
    window.requestAnimationFrame = originalRAF;
    window.cancelAnimationFrame = originalCAF;
  });

  it('calls onComplete immediately for a graph with fewer than 2 visible nodes', () => {
    const g = new MultiGraph();
    addNode(g, 'only-one');
    const onComplete = vi.fn();

    runForceLayoutOnVisibleNodesChunked(g, { onComplete });

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(frameCount).toBe(0);
  });

  it('spreads the iteration budget across multiple frames', () => {
    const g = new MultiGraph();
    for (let i = 0; i < 10; i++) addNode(g, `n${i}`, i, 0);
    g.addEdge('n0', 'n1', { hidden: false });

    const onComplete = vi.fn();
    runForceLayoutOnVisibleNodesChunked(g, {
      iterationsPerFrame: 5,
      onComplete,
    });

    // 50-iteration budget (< 2000 nodes) at 5/frame = 10 frames.
    expect(frameCount).toBe(10);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('calls onFrame once per frame while layout is running', () => {
    const g = new MultiGraph();
    for (let i = 0; i < 4; i++) addNode(g, `n${i}`, i, 0);
    g.addEdge('n0', 'n1', { hidden: false });

    const onFrame = vi.fn();
    runForceLayoutOnVisibleNodesChunked(g, {
      iterationsPerFrame: 25,
      onFrame,
    });

    // 50-iteration budget at 25/frame = 2 frames.
    expect(onFrame).toHaveBeenCalledTimes(2);
  });

  it('excludes hidden nodes from the layout subgraph', () => {
    const g = new MultiGraph();
    addNode(g, 'visible-1', 0, 0);
    addNode(g, 'visible-2', 10, 0);
    g.addNode('hidden-1', {
      x: 999,
      y: 999,
      hidden: true,
      entityType: 'Contact',
    });
    g.addEdge('visible-1', 'visible-2', { hidden: false });

    runForceLayoutOnVisibleNodesChunked(g, { iterationsPerFrame: 50 });

    // Hidden node's position is untouched by the layout.
    expect(g.getNodeAttribute('hidden-1', 'x')).toBe(999);
    expect(g.getNodeAttribute('hidden-1', 'y')).toBe(999);
  });

  it('cancel() stops scheduling further frames and never fires onComplete', () => {
    const g = new MultiGraph();
    for (let i = 0; i < 4; i++) addNode(g, `n${i}`, i, 0);
    g.addEdge('n0', 'n1', { hidden: false });

    // Override RAF to capture (without invoking) the scheduled callback, so
    // cancel() can run before any "frame" would have fired.
    const pendingCallbacks: Array<(time: number) => void> = [];
    window.requestAnimationFrame = ((cb: (time: number) => void) => {
      pendingCallbacks.push(cb);
      return pendingCallbacks.length;
    }) as typeof window.requestAnimationFrame;

    const onComplete = vi.fn();
    const handle = runForceLayoutOnVisibleNodesChunked(g, {
      iterationsPerFrame: 5,
      onComplete,
    });
    handle.cancel();

    // Even if the captured frame callback fires after cancel, it must no-op.
    pendingCallbacks.forEach((cb) => cb(0));
    expect(onComplete).not.toHaveBeenCalled();
    expect(window.cancelAnimationFrame).toHaveBeenCalled();
  });
});
