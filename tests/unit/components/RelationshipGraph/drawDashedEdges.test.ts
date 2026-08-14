// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * Unit tests for the dashed-edge canvas overlay, including the
 * "show past employment" toggle's `hideFormerEmployment` suppression
 * (Story 61.1, AC6) — this module previously had zero test coverage.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MultiGraph } from 'graphology';
import type Sigma from 'sigma';
import { drawDashedEdges } from '../../../../src/renderer/src/components/RelationshipGraph/drawDashedEdges';

interface FakeContext2D {
  clearRect: ReturnType<typeof vi.fn>;
  beginPath: ReturnType<typeof vi.fn>;
  setLineDash: ReturnType<typeof vi.fn>;
  moveTo: ReturnType<typeof vi.fn>;
  lineTo: ReturnType<typeof vi.fn>;
  stroke: ReturnType<typeof vi.fn>;
  strokeStyle: string;
  lineWidth: number;
}

function makeFakeContext(): FakeContext2D {
  return {
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    setLineDash: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    strokeStyle: '',
    lineWidth: 0,
  };
}

function makeFakeRenderer(): Sigma {
  return {
    graphToViewport: ({ x, y }: { x: number; y: number }) => ({ x, y }),
  } as unknown as Sigma;
}

describe('drawDashedEdges', () => {
  let canvas: HTMLCanvasElement;
  let container: HTMLDivElement;
  let ctx: FakeContext2D;

  beforeEach(() => {
    canvas = document.createElement('canvas');
    container = document.createElement('div');
    Object.defineProperty(container, 'offsetWidth', { value: 400 });
    Object.defineProperty(container, 'offsetHeight', { value: 300 });
    ctx = makeFakeContext();
    vi.spyOn(canvas, 'getContext').mockReturnValue(
      ctx as unknown as CanvasRenderingContext2D
    );
  });

  it('draws a dashed line for former employment when hideFormerEmployment is not set', () => {
    const graph = new MultiGraph();
    graph.addNode('c1', { x: 0, y: 0, hidden: false });
    graph.addNode('co1', { x: 10, y: 10, hidden: false });
    graph.addEdge('c1', 'co1', {
      relationType: 'works_at',
      isCurrent: false,
      hidden: false,
    });

    drawDashedEdges({
      canvas,
      container,
      graph,
      renderer: makeFakeRenderer(),
    });

    expect(ctx.stroke).toHaveBeenCalledTimes(1);
  });

  it('suppresses former-employment edges entirely when hideFormerEmployment is true (AC6)', () => {
    const graph = new MultiGraph();
    graph.addNode('c1', { x: 0, y: 0, hidden: false });
    graph.addNode('co1', { x: 10, y: 10, hidden: false });
    graph.addEdge('c1', 'co1', {
      relationType: 'works_at',
      isCurrent: false,
      hidden: false,
    });

    drawDashedEdges({
      canvas,
      container,
      graph,
      renderer: makeFakeRenderer(),
      hideFormerEmployment: true,
    });

    expect(ctx.stroke).not.toHaveBeenCalled();
  });

  it('still draws current-employment-adjacent overlay styles (tagged_with) when hideFormerEmployment is true', () => {
    const graph = new MultiGraph();
    graph.addNode('c1', { x: 0, y: 0, hidden: false });
    graph.addNode('tag1', { x: 10, y: 10, hidden: false });
    graph.addEdge('c1', 'tag1', {
      relationType: 'tagged_with',
      hidden: false,
    });

    drawDashedEdges({
      canvas,
      container,
      graph,
      renderer: makeFakeRenderer(),
      hideFormerEmployment: true,
    });

    // hideFormerEmployment only suppresses works_at-former — other overlay
    // styles (tagged_with, knows, inferred) are unaffected.
    expect(ctx.stroke).toHaveBeenCalledTimes(1);
  });

  it('does not draw a current works_at edge on the dashed overlay (it renders solid via WebGL)', () => {
    const graph = new MultiGraph();
    graph.addNode('c1', { x: 0, y: 0, hidden: false });
    graph.addNode('co1', { x: 10, y: 10, hidden: false });
    graph.addEdge('c1', 'co1', {
      relationType: 'works_at',
      isCurrent: true,
      hidden: false,
    });

    drawDashedEdges({
      canvas,
      container,
      graph,
      renderer: makeFakeRenderer(),
    });

    expect(ctx.stroke).not.toHaveBeenCalled();
  });

  it('skips edges where either endpoint is hidden', () => {
    const graph = new MultiGraph();
    graph.addNode('c1', { x: 0, y: 0, hidden: false });
    graph.addNode('co1', { x: 10, y: 10, hidden: true });
    graph.addEdge('c1', 'co1', {
      relationType: 'works_at',
      isCurrent: false,
      hidden: false,
    });

    drawDashedEdges({
      canvas,
      container,
      graph,
      renderer: makeFakeRenderer(),
    });

    expect(ctx.stroke).not.toHaveBeenCalled();
  });

  // ── isolate overlay (click-to-isolate bugfix) ──────────────────────────────

  it('does NOT draw an edge touching an isolated-out node even when its `hidden` is false', () => {
    // tagged_with is drawn ONLY on this overlay (Sigma hides it from WebGL),
    // so this is the sole place isolate-out enforcement can happen for it.
    const graph = new MultiGraph();
    graph.addNode('c1', { x: 0, y: 0, hidden: false, isolateState: 'in' });
    graph.addNode('tag1', {
      x: 10,
      y: 10,
      hidden: false,
      isolateState: 'out',
    });
    graph.addEdge('c1', 'tag1', {
      relationType: 'tagged_with',
      hidden: false,
    });

    drawDashedEdges({
      canvas,
      container,
      graph,
      renderer: makeFakeRenderer(),
    });

    expect(ctx.stroke).not.toHaveBeenCalled();
  });

  it('DOES draw an edge touching an isolated-in node even when its `hidden` is true (declutter-hidden but isolate overrides)', () => {
    const graph = new MultiGraph();
    graph.addNode('c1', { x: 0, y: 0, hidden: true, isolateState: 'in' });
    graph.addNode('tag1', { x: 10, y: 10, hidden: true, isolateState: 'in' });
    graph.addEdge('c1', 'tag1', {
      relationType: 'tagged_with',
      hidden: false,
    });

    drawDashedEdges({
      canvas,
      container,
      graph,
      renderer: makeFakeRenderer(),
    });

    expect(ctx.stroke).toHaveBeenCalledTimes(1);
  });
});
