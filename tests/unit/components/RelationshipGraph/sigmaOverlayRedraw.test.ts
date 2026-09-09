// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * PERF-01 — the per-frame overlay redraw must not rediscover what has not
 * changed. Halo grouping (which visible nodes belong to which community, which
 * are bridges) is cached and only rebuilt when a node's visibility/community/
 * bridge state changes — a camera pan or a ForceAtlas2 position tick reuses it.
 */
import { describe, it, expect, vi } from 'vitest';
import { MultiGraph } from 'graphology';
import type Sigma from 'sigma';
import { createOverlayRedraw } from '../../../../src/renderer/src/components/RelationshipGraph/sigmaOverlayRedraw';
import { isPositionOnlyNodeUpdate } from '../../../../src/renderer/src/components/RelationshipGraph/drawCommunityHalos';

function makeFakeRenderer(): Sigma {
  return {
    graphToViewport: ({ x, y }: { x: number; y: number }) => ({ x, y }),
    getCamera: () => ({ ratio: 1 }),
    getDimensions: () => ({ width: 400, height: 300 }),
  } as unknown as Sigma;
}

function setup() {
  const graph = new MultiGraph();
  graph.addNode('a', { x: 0, y: 0, hidden: false, communityId: 0 });
  graph.addNode('b', { x: 20, y: 20, hidden: false, communityId: 0 });
  graph.addNode('c', { x: 50, y: 50, hidden: false, communityId: 1 });
  graph.addEdge('a', 'b', { relationType: 'works_at', isCurrent: true });

  const svg = document.createElementNS(
    'http://www.w3.org/2000/svg',
    'svg'
  ) as SVGSVGElement;
  const canvas = document.createElement('canvas');
  vi.spyOn(canvas, 'getContext').mockReturnValue({
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    setLineDash: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
  } as unknown as CanvasRenderingContext2D);

  const handle = createOverlayRedraw({
    graph,
    renderer: makeFakeRenderer(),
    halosRef: { current: svg },
    dashCanvasRef: { current: canvas },
    filterOptionsRef: { current: undefined },
  });
  return { graph, svg, handle };
}

describe('createOverlayRedraw — halo grouping cache (PERF-01)', () => {
  it('walks the node set once across repeated redraws when nothing changed', () => {
    const { graph, svg, handle } = setup();
    const walk = vi.spyOn(graph, 'forEachNode');

    handle.redraw();
    handle.redraw();
    handle.redraw();

    expect(walk).toHaveBeenCalledTimes(1);
    expect(svg.querySelectorAll('ellipse')).toHaveLength(1);
  });

  it('does not rebuild the grouping on position-only updates (layout ticks)', () => {
    const { graph, handle } = setup();
    const walk = vi.spyOn(graph, 'forEachNode');

    handle.redraw();
    graph.setNodeAttribute('a', 'x', 5);
    graph.mergeNodeAttributes('b', { x: 1, y: 2 });
    handle.redraw();

    expect(walk).toHaveBeenCalledTimes(1);
  });

  it('rebuilds the grouping when visibility, community or bridge state changes', () => {
    const { graph, svg, handle } = setup();
    const walk = vi.spyOn(graph, 'forEachNode');

    handle.redraw();
    graph.setNodeAttribute('b', 'hidden', true);
    handle.redraw();
    // 'a' is now a singleton → its halo goes away.
    expect(svg.querySelectorAll('ellipse')).toHaveLength(0);

    graph.setNodeAttribute('c', 'communityId', 0);
    handle.redraw();
    expect(svg.querySelectorAll('ellipse')).toHaveLength(1);

    graph.setNodeAttribute('c', 'isBridge', true);
    graph.setNodeAttribute('c', 'size', 8);
    handle.redraw();
    expect(svg.querySelectorAll('circle')).toHaveLength(1);

    expect(walk).toHaveBeenCalledTimes(4);
  });

  it('rebuilds the grouping when nodes are added or dropped', () => {
    const { graph, handle } = setup();
    const walk = vi.spyOn(graph, 'forEachNode');

    handle.redraw();
    graph.addNode('d', { x: 0, y: 0, hidden: false, communityId: 1 });
    handle.redraw();
    graph.dropNode('d');
    handle.redraw();

    expect(walk).toHaveBeenCalledTimes(3);
  });

  it('stops listening after dispose', () => {
    const { graph, handle } = setup();
    handle.redraw();
    handle.dispose();
    const walk = vi.spyOn(graph, 'forEachNode');

    graph.setNodeAttribute('b', 'hidden', true);
    handle.redraw();

    // Cache is not invalidated any more — the disposed handle is inert.
    expect(walk).not.toHaveBeenCalled();
  });
});

describe('isPositionOnlyNodeUpdate', () => {
  it('treats x/y set and merge payloads as position-only', () => {
    expect(isPositionOnlyNodeUpdate({ type: 'set', name: 'x' })).toBe(true);
    expect(isPositionOnlyNodeUpdate({ type: 'set', name: 'y' })).toBe(true);
    expect(
      isPositionOnlyNodeUpdate({ type: 'merge', data: { x: 1, y: 2 } })
    ).toBe(true);
  });

  it('treats anything touching another attribute as a grouping change', () => {
    expect(isPositionOnlyNodeUpdate({ type: 'set', name: 'hidden' })).toBe(
      false
    );
    expect(
      isPositionOnlyNodeUpdate({ type: 'merge', data: { x: 1, hidden: true } })
    ).toBe(false);
    expect(isPositionOnlyNodeUpdate({ type: 'replace' })).toBe(false);
    expect(isPositionOnlyNodeUpdate({ type: 'remove', name: 'x' })).toBe(false);
  });
});
