// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * Unit tests for the community-halo/bridge-glow SVG overlay — previously had
 * zero test coverage. Focused on the isolate-overlay bugfix: a node hidden by
 * click-to-isolate (`isolateState: 'out'`) must not be counted into a halo or
 * given a bridge glow ring, even though isolate deliberately never writes the
 * declutter-owned `hidden` attribute.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MultiGraph } from 'graphology';
import type Sigma from 'sigma';
import { drawCommunityHalos } from '../../../../src/renderer/src/components/RelationshipGraph/drawCommunityHalos';

function makeFakeRenderer(): Sigma {
  return {
    graphToViewport: ({ x, y }: { x: number; y: number }) => ({ x, y }),
    getCamera: () => ({ ratio: 1 }),
  } as unknown as Sigma;
}

const DIMS = { width: 400, height: 300 };

function makeSvg(): SVGSVGElement {
  return document.createElementNS(
    'http://www.w3.org/2000/svg',
    'svg'
  ) as SVGSVGElement;
}

/** Document order of overlay shapes — washes (ellipse) must precede glows (circle). */
function overlayPaintOrder(svg: SVGSVGElement): string[] {
  return Array.from(svg.querySelectorAll('ellipse, circle')).map(
    (el) => el.localName
  );
}

describe('drawCommunityHalos', () => {
  let svg: SVGSVGElement;

  beforeEach(() => {
    svg = makeSvg();
  });

  it('sets the SVG size from the given dimensions and only re-sets it on change', () => {
    const graph = new MultiGraph();
    const sizeCache = { w: 0, h: 0 };
    const setAttribute = vi.spyOn(svg, 'setAttribute');

    drawCommunityHalos({
      svg,
      dimensions: DIMS,
      graph,
      renderer: makeFakeRenderer(),
      sizeCache,
    });
    expect(svg.getAttribute('width')).toBe('400');
    expect(svg.getAttribute('height')).toBe('300');

    setAttribute.mockClear();
    drawCommunityHalos({
      svg,
      dimensions: DIMS,
      graph,
      renderer: makeFakeRenderer(),
      sizeCache,
    });
    expect(setAttribute).not.toHaveBeenCalled();
  });

  it('draws a halo ellipse for a visible 2+ node community', () => {
    const graph = new MultiGraph();
    graph.addNode('a', { x: 0, y: 0, hidden: false, communityId: 0 });
    graph.addNode('b', { x: 20, y: 20, hidden: false, communityId: 0 });

    drawCommunityHalos({
      svg,
      dimensions: DIMS,
      graph,
      renderer: makeFakeRenderer(),
      sizeCache: { w: 0, h: 0 },
    });

    expect(svg.querySelectorAll('ellipse')).toHaveLength(1);
  });

  it('excludes an isolated-out node from its community halo even though `hidden` is false', () => {
    const graph = new MultiGraph();
    graph.addNode('a', {
      x: 0,
      y: 0,
      hidden: false,
      communityId: 0,
      isolateState: 'in',
    });
    graph.addNode('b', {
      x: 20,
      y: 20,
      hidden: false,
      communityId: 0,
      isolateState: 'out',
    });

    drawCommunityHalos({
      svg,
      dimensions: DIMS,
      graph,
      renderer: makeFakeRenderer(),
      sizeCache: { w: 0, h: 0 },
    });

    // Only 'a' survives into the community -> singleton -> no halo drawn.
    expect(svg.querySelectorAll('ellipse')).toHaveLength(0);
  });

  it('includes an isolated-in node in its community halo even though `hidden` is true', () => {
    const graph = new MultiGraph();
    graph.addNode('a', {
      x: 0,
      y: 0,
      hidden: true,
      communityId: 0,
      isolateState: 'in',
    });
    graph.addNode('b', {
      x: 20,
      y: 20,
      hidden: true,
      communityId: 0,
      isolateState: 'in',
    });

    drawCommunityHalos({
      svg,
      dimensions: DIMS,
      graph,
      renderer: makeFakeRenderer(),
      sizeCache: { w: 0, h: 0 },
    });

    expect(svg.querySelectorAll('ellipse')).toHaveLength(1);
  });

  it('draws a bridge glow ring for a visible bridge node', () => {
    const graph = new MultiGraph();
    graph.addNode('a', {
      x: 0,
      y: 0,
      hidden: false,
      isBridge: true,
      size: 10,
    });

    drawCommunityHalos({
      svg,
      dimensions: DIMS,
      graph,
      renderer: makeFakeRenderer(),
      sizeCache: { w: 0, h: 0 },
    });

    expect(svg.querySelectorAll('circle')).toHaveLength(1);
  });

  it('does NOT draw a bridge glow ring for an isolated-out bridge node even when `hidden` is false', () => {
    const graph = new MultiGraph();
    graph.addNode('a', {
      x: 0,
      y: 0,
      hidden: false,
      isBridge: true,
      size: 10,
      isolateState: 'out',
    });

    drawCommunityHalos({
      svg,
      dimensions: DIMS,
      graph,
      renderer: makeFakeRenderer(),
      sizeCache: { w: 0, h: 0 },
    });

    expect(svg.querySelectorAll('circle')).toHaveLength(0);
  });

  it('DOES draw a bridge glow ring for an isolated-in bridge node even when `hidden` is true', () => {
    const graph = new MultiGraph();
    graph.addNode('a', {
      x: 0,
      y: 0,
      hidden: true,
      isBridge: true,
      size: 10,
      isolateState: 'in',
    });

    drawCommunityHalos({
      svg,
      dimensions: DIMS,
      graph,
      renderer: makeFakeRenderer(),
      sizeCache: { w: 0, h: 0 },
    });

    expect(svg.querySelectorAll('circle')).toHaveLength(1);
  });

  it('reuses the same SVG ellipse DOM node across consecutive redraws (PERF-01)', () => {
    const graph = new MultiGraph();
    graph.addNode('a', { x: 0, y: 0, hidden: false, communityId: 0 });
    graph.addNode('b', { x: 20, y: 20, hidden: false, communityId: 0 });
    const sizeCache = { w: 0, h: 0 };
    const renderer = makeFakeRenderer();

    drawCommunityHalos({ svg, dimensions: DIMS, graph, renderer, sizeCache });
    const first = svg.querySelector('ellipse');
    expect(first).not.toBeNull();
    const firstCx = first!.getAttribute('cx');

    // Simulate a camera pan: viewport projection shifts.
    (
      renderer as unknown as {
        graphToViewport: (p: { x: number; y: number }) => {
          x: number;
          y: number;
        };
      }
    ).graphToViewport = ({ x, y }: { x: number; y: number }) => ({
      x: x + 5,
      y: y + 5,
    });

    drawCommunityHalos({ svg, dimensions: DIMS, graph, renderer, sizeCache });
    const second = svg.querySelector('ellipse');
    expect(second).toBe(first);
    expect(svg.querySelectorAll('ellipse')).toHaveLength(1);
    expect(second!.getAttribute('cx')).not.toBe(firstCx);
  });

  it('reuses the same SVG circle DOM node for bridge glow across redraws (PERF-01)', () => {
    const graph = new MultiGraph();
    graph.addNode('a', {
      x: 0,
      y: 0,
      hidden: false,
      isBridge: true,
      size: 10,
    });
    const sizeCache = { w: 0, h: 0 };
    const renderer = makeFakeRenderer();

    drawCommunityHalos({ svg, dimensions: DIMS, graph, renderer, sizeCache });
    const first = svg.querySelector('circle');
    expect(first).not.toBeNull();

    drawCommunityHalos({ svg, dimensions: DIMS, graph, renderer, sizeCache });
    expect(svg.querySelector('circle')).toBe(first);
  });

  it('keeps community washes under reused bridge glows after isolate/clear churn', () => {
    const graph = new MultiGraph();
    graph.addNode('bridge', {
      x: 0,
      y: 0,
      hidden: false,
      isBridge: true,
      size: 10,
    });
    graph.addNode('a', { x: 10, y: 0, hidden: false, communityId: 0 });
    graph.addNode('b', { x: 30, y: 0, hidden: false, communityId: 0 });
    const sizeCache = { w: 0, h: 0 };
    const renderer = makeFakeRenderer();

    drawCommunityHalos({ svg, dimensions: DIMS, graph, renderer, sizeCache });
    expect(overlayPaintOrder(svg)).toEqual(['ellipse', 'circle']);
    const leftoverGlow = svg.querySelector('circle');
    expect(leftoverGlow).not.toBeNull();

    // Isolate: community members leave; the leftover bridge circle stays in the DOM.
    graph.setNodeAttribute('a', 'isolateState', 'out');
    graph.setNodeAttribute('b', 'isolateState', 'out');
    drawCommunityHalos({ svg, dimensions: DIMS, graph, renderer, sizeCache });
    expect(svg.querySelectorAll('ellipse')).toHaveLength(0);
    expect(svg.querySelector('circle')).toBe(leftoverGlow);

    // Clear isolate: a new community ellipse is created while the glow is reused.
    graph.setNodeAttribute('a', 'isolateState', 'in');
    graph.setNodeAttribute('b', 'isolateState', 'in');
    drawCommunityHalos({ svg, dimensions: DIMS, graph, renderer, sizeCache });
    expect(svg.querySelectorAll('ellipse')).toHaveLength(1);
    expect(svg.querySelector('circle')).toBe(leftoverGlow);
    expect(overlayPaintOrder(svg)).toEqual(['ellipse', 'circle']);
  });

  it('skips singleton communities', () => {
    const graph = new MultiGraph();
    graph.addNode('a', { x: 0, y: 0, hidden: false, communityId: 0 });

    drawCommunityHalos({
      svg,
      dimensions: DIMS,
      graph,
      renderer: makeFakeRenderer(),
      sizeCache: { w: 0, h: 0 },
    });

    expect(svg.querySelectorAll('ellipse')).toHaveLength(0);
  });

  it('draws no halos in Tags mode (tagged_with filter active)', () => {
    const graph = new MultiGraph();
    graph.addNode('a', { x: 0, y: 0, hidden: false, communityId: 0 });
    graph.addNode('b', { x: 20, y: 20, hidden: false, communityId: 0 });

    drawCommunityHalos({
      svg,
      dimensions: DIMS,
      graph,
      renderer: makeFakeRenderer(),
      filterByRelationType: ['tagged_with'],
      sizeCache: { w: 0, h: 0 },
    });

    expect(svg.querySelectorAll('ellipse')).toHaveLength(0);
  });

  it('is a no-op when svg ref is null', () => {
    const graph = new MultiGraph();
    graph.addNode('a', { x: 0, y: 0, hidden: false, communityId: 0 });

    expect(() =>
      drawCommunityHalos({
        svg: null,
        dimensions: DIMS,
        graph,
        renderer: makeFakeRenderer(),
        sizeCache: { w: 0, h: 0 },
      })
    ).not.toThrow();
  });
});
