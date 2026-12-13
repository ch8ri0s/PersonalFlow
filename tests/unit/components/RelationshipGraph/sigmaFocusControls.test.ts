// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for the Sigma glue behind the focus-driven camera (Story 61.3).
 *
 * Sigma is imported type-only by the module under test, so these tests drive
 * it with plain fakes — no WebGL, no renderer instance.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MultiGraph } from 'graphology';
import type Sigma from 'sigma';
import {
  attachCameraGestureCancellation,
  cancelCameraAnimation,
  createFocusCameraOperations,
  scheduleResetView,
} from '../../../../src/renderer/src/components/RelationshipGraph/sigmaFocusControls';
import type { FocusCameraOperations } from '../../../../src/renderer/src/components/RelationshipGraph/sigmaFocusControls';
import { MIN_FOCUS_RATIO } from '../../../../src/renderer/src/components/RelationshipGraph/focusCamera';

interface DisplayEntry {
  x: number;
  y: number;
  hidden?: boolean;
}

function makeGraph(ids: string[], edges: Array<[string, string]> = []) {
  const graph = new MultiGraph();
  for (const id of ids) graph.addNode(id, { x: 0, y: 0 });
  for (const [a, b] of edges) graph.addEdge(a, b, {});
  return graph;
}

function makeRenderer(options: {
  display: Record<string, DisplayEntry | undefined>;
  camera?: { x: number; y: number; ratio: number };
  dimensions?: { width: number; height: number };
  isAnimating?: boolean;
}) {
  const state = options.camera ?? { x: 0, y: 0, ratio: 1 };
  const animate = vi.fn();
  const cancelAnimation = vi.fn();
  const camera = {
    getState: vi.fn(() => state),
    animate,
    isAnimating: vi.fn(() => options.isAnimating ?? false),
    cancelAnimation,
  };
  const captor = {
    isMouseDown: false,
    on: vi.fn(),
    off: vi.fn(),
  };
  const renderer = {
    getCamera: () => camera,
    getMouseCaptor: () => captor,
    getDimensions: () => options.dimensions ?? { width: 200, height: 200 },
    // Maps viewport (0..200) onto framed-graph (-100..100), y flipped.
    viewportToFramedGraph: ({ x, y }: { x: number; y: number }) => ({
      x: x - 100,
      y: 100 - y,
    }),
    // sigma 4 display data: `hidden` fixtures map onto `visibility`.
    getNodeDisplayData: (id: string) => {
      const entry = options.display[id];
      if (entry === undefined) return undefined;
      return {
        x: entry.x,
        y: entry.y,
        visibility: entry.hidden === true ? 'hidden' : 'visible',
      };
    },
  };
  return {
    renderer: renderer as unknown as Sigma,
    camera,
    captor,
    animate,
    cancelAnimation,
  };
}

describe('createFocusCameraOperations — focusNode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('frames the node plus its visible neighbors', () => {
    const graph = makeGraph(
      ['a', 'b', 'c'],
      [
        ['a', 'b'],
        ['a', 'c'],
      ]
    );
    const { renderer, animate } = makeRenderer({
      display: {
        a: { x: 0, y: 0 },
        b: { x: 70, y: 0 },
        c: { x: 0, y: 40 },
      },
    });

    createFocusCameraOperations(renderer, graph).focusNode('a');

    expect(animate).toHaveBeenCalledTimes(1);
    const [target, opts] = animate.mock.calls[0];
    expect(target.x).toBe(35);
    expect(target.y).toBe(20);
    expect(target.ratio).toBeCloseTo(0.5, 10);
    expect(opts).toEqual({ duration: 300, easing: 'quadraticInOut' });
  });

  it('excludes neighbors that are hidden on screen', () => {
    const graph = makeGraph(
      ['a', 'b', 'c'],
      [
        ['a', 'b'],
        ['a', 'c'],
      ]
    );
    const { renderer, animate } = makeRenderer({
      display: {
        a: { x: 0, y: 0 },
        b: { x: 70, y: 0 },
        c: { x: 900, y: 900, hidden: true },
      },
    });

    createFocusCameraOperations(renderer, graph).focusNode('a');

    const [target] = animate.mock.calls[0];
    expect(target.x).toBe(35);
    expect(target.y).toBe(0);
  });

  it('never zooms out past the full visible extent (giant hub)', () => {
    // Every node is a neighbour of `hub`, so the focus bbox equals the
    // reset bbox — the target ratio must equal the reset ratio.
    const graph = makeGraph(
      ['hub', 'x', 'y'],
      [
        ['hub', 'x'],
        ['hub', 'y'],
      ]
    );
    const { renderer, animate } = makeRenderer({
      display: {
        hub: { x: 0, y: 0 },
        x: { x: -400, y: 0 },
        y: { x: 400, y: 0 },
      },
    });

    createFocusCameraOperations(renderer, graph).focusNode('hub');

    const [target] = animate.mock.calls[0];
    // 800-wide bbox in a 200-wide view -> 4 / 0.7, the same on both paths.
    expect(target.ratio).toBeCloseTo(4 / 0.7, 10);
  });

  it('clamps zoom-in for a node with no visible neighbor', () => {
    const graph = makeGraph(['lonely']);
    const { renderer, animate } = makeRenderer({
      display: { lonely: { x: 30, y: -30 } },
    });

    createFocusCameraOperations(renderer, graph).focusNode('lonely');

    expect(animate.mock.calls[0][0]).toEqual({
      x: 30,
      y: -30,
      ratio: MIN_FOCUS_RATIO,
    });
  });

  it('does nothing for an unknown node', () => {
    const graph = makeGraph(['a']);
    const { renderer, animate } = makeRenderer({
      display: { a: { x: 0, y: 0 } },
    });

    createFocusCameraOperations(renderer, graph).focusNode('missing');

    expect(animate).not.toHaveBeenCalled();
  });

  it('does nothing while the container is unmeasured', () => {
    const graph = makeGraph(['a']);
    const { renderer, animate } = makeRenderer({
      display: { a: { x: 0, y: 0 } },
      dimensions: { width: 0, height: 0 },
    });

    createFocusCameraOperations(renderer, graph).focusNode('a');

    expect(animate).not.toHaveBeenCalled();
  });

  it('does nothing when the focused node itself is hidden and alone', () => {
    const graph = makeGraph(['a']);
    const { renderer, animate } = makeRenderer({
      display: { a: { x: 0, y: 0, hidden: true } },
    });

    createFocusCameraOperations(renderer, graph).focusNode('a');

    expect(animate).not.toHaveBeenCalled();
  });
});

describe('createFocusCameraOperations — resetView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('frames every visible node', () => {
    const graph = makeGraph(['a', 'b', 'c']);
    const { renderer, animate } = makeRenderer({
      display: {
        a: { x: -70, y: 0 },
        b: { x: 70, y: 0 },
        c: { x: 900, y: 900, hidden: true },
      },
      camera: { x: 50, y: 50, ratio: 1 },
    });

    createFocusCameraOperations(renderer, graph).resetView();

    const [target] = animate.mock.calls[0];
    expect(target.x).toBe(0);
    expect(target.y).toBe(0);
    expect(target.ratio).toBeCloseTo(1, 10);
  });

  it('skips the animation when the view already frames the full extent', () => {
    const graph = makeGraph(['a', 'b']);
    const { renderer, animate } = makeRenderer({
      display: { a: { x: -70, y: 0 }, b: { x: 70, y: 0 } },
      camera: { x: 0, y: 0, ratio: 1 },
    });

    createFocusCameraOperations(renderer, graph).resetView();

    expect(animate).not.toHaveBeenCalled();
  });

  it('does nothing when nothing is visible', () => {
    const graph = makeGraph(['a']);
    const { renderer, animate } = makeRenderer({
      display: { a: { x: 0, y: 0, hidden: true } },
    });

    createFocusCameraOperations(renderer, graph).resetView();

    expect(animate).not.toHaveBeenCalled();
  });
});

describe('createFocusCameraOperations — isNodeVisible (Story 61.4)', () => {
  function isVisible(
    display: Record<string, DisplayEntry | undefined>,
    nodeId: string
  ): boolean {
    const graph = makeGraph(Object.keys(display));
    const { renderer } = makeRenderer({ display });
    return createFocusCameraOperations(renderer, graph).isNodeVisible(nodeId);
  }

  it('reports a node the reducer left visible', () => {
    expect(isVisible({ a: { x: 10, y: -5 } }, 'a')).toBe(true);
    expect(isVisible({ a: { x: 0, y: 0, hidden: false } }, 'a')).toBe(true);
  });

  it('reports a reducer-hidden node as not visible', () => {
    // Filter, past-employment and tag hides all surface as this one flag.
    expect(isVisible({ a: { x: 900, y: 900, hidden: true } }, 'a')).toBe(false);
  });

  it('reports an absent node as not visible', () => {
    // `undefined?.hidden !== true` would wrongly read as visible here.
    expect(isVisible({ a: { x: 0, y: 0 } }, 'missing')).toBe(false);
  });

  it('agrees with the framing path about which nodes count', () => {
    const graph = makeGraph(['a', 'b'], [['a', 'b']]);
    const { renderer, animate } = makeRenderer({
      display: { a: { x: 0, y: 0 }, b: { x: 900, y: 900, hidden: true } },
    });
    const ops = createFocusCameraOperations(renderer, graph);

    ops.focusNode('a');

    // `b` is excluded from the bbox and reported invisible — one rule.
    expect(ops.isNodeVisible('b')).toBe(false);
    expect(animate.mock.calls[0][0]).toMatchObject({ x: 0, y: 0 });
  });
});

describe('createFocusCameraOperations — countHiddenSeedsByType (Story 61.5)', () => {
  function makeSeedGraph(
    nodes: Array<{
      id: string;
      entityType: string;
      isSeed?: boolean;
    }>
  ) {
    const graph = new MultiGraph();
    for (const { id, entityType, isSeed = true } of nodes) {
      graph.addNode(id, { x: 0, y: 0, entityType, isSeed });
    }
    return graph;
  }

  it('buckets hidden seeds by entityType', () => {
    const graph = makeSeedGraph([
      { id: 'c1', entityType: 'Contact' },
      { id: 'c2', entityType: 'Contact' },
      { id: 'c3', entityType: 'Contact' },
      { id: 'tag1', entityType: 'Tag' },
    ]);
    const { renderer } = makeRenderer({
      display: {
        c1: { x: 0, y: 0 }, // visible
        c2: { x: 0, y: 0, hidden: true },
        c3: { x: 0, y: 0, hidden: true },
        tag1: { x: 0, y: 0, hidden: true },
      },
    });

    const counts = createFocusCameraOperations(
      renderer,
      graph
    ).countHiddenSeedsByType();

    expect(counts).toEqual({ Contact: 2, Tag: 1 });
  });

  it('excludes non-seed nodes even when hidden', () => {
    const graph = makeSeedGraph([
      { id: 'expanded', entityType: 'Contact', isSeed: false },
    ]);
    const { renderer } = makeRenderer({
      display: { expanded: { x: 0, y: 0, hidden: true } },
    });

    const counts = createFocusCameraOperations(
      renderer,
      graph
    ).countHiddenSeedsByType();

    expect(counts).toEqual({});
  });

  it('reports an empty object when every seed is visible', () => {
    const graph = makeSeedGraph([{ id: 'c1', entityType: 'Contact' }]);
    const { renderer } = makeRenderer({
      display: { c1: { x: 0, y: 0 } },
    });

    const counts = createFocusCameraOperations(
      renderer,
      graph
    ).countHiddenSeedsByType();

    expect(counts).toEqual({});
  });

  it('agrees with isNodeVisible about which nodes count as hidden', () => {
    // Absent-from-the-cache counts as hidden too (isNodeVisible's own rule).
    const graph = makeSeedGraph([{ id: 'ghost', entityType: 'Contact' }]);
    const { renderer } = makeRenderer({ display: {} });
    const ops = createFocusCameraOperations(renderer, graph);

    expect(ops.isNodeVisible('ghost')).toBe(false);
    expect(ops.countHiddenSeedsByType()).toEqual({ Contact: 1 });
  });

  it('falls back to "Unknown" for a seed with no entityType attribute', () => {
    const graph = new MultiGraph();
    graph.addNode('mystery', { x: 0, y: 0, isSeed: true });
    const { renderer } = makeRenderer({
      display: { mystery: { x: 0, y: 0, hidden: true } },
    });

    const counts = createFocusCameraOperations(
      renderer,
      graph
    ).countHiddenSeedsByType();

    expect(counts).toEqual({ Unknown: 1 });
  });

  it("excludes an isolate-'out' seed even though its post-reducer display is hidden", () => {
    // During isolate, the nodeReducer hides every 'out' node — including
    // seeds — so the raw post-reducer `hidden` flag alone can't tell "hidden
    // by isolate" from "hidden by declutter". This chip is declutter-only
    // copy; the separate isolate hint covers the isolate case.
    const graph = new MultiGraph();
    graph.addNode('isolatedOut', {
      x: 0,
      y: 0,
      entityType: 'Contact',
      isSeed: true,
      isolateState: 'out',
    });
    graph.addNode('declutterHidden', {
      x: 0,
      y: 0,
      entityType: 'Contact',
      isSeed: true,
    });
    const { renderer } = makeRenderer({
      display: {
        isolatedOut: { x: 0, y: 0, hidden: true },
        declutterHidden: { x: 0, y: 0, hidden: true },
      },
    });

    const counts = createFocusCameraOperations(
      renderer,
      graph
    ).countHiddenSeedsByType();

    // Only the declutter-hidden seed is counted; the isolate-out one is not.
    expect(counts).toEqual({ Contact: 1 });
  });

  it("also excludes an isolate-'in' seed that is somehow reported hidden", () => {
    const graph = new MultiGraph();
    graph.addNode('isolatedIn', {
      x: 0,
      y: 0,
      entityType: 'Company',
      isSeed: true,
      isolateState: 'in',
    });
    const { renderer } = makeRenderer({
      display: { isolatedIn: { x: 0, y: 0, hidden: true } },
    });

    const counts = createFocusCameraOperations(
      renderer,
      graph
    ).countHiddenSeedsByType();

    expect(counts).toEqual({});
  });
});

describe('scheduleResetView', () => {
  /** Minimal Sigma stub exposing just the once/refresh surface this uses. */
  function makeSchedulerRenderer() {
    let afterRenderCb: (() => void) | undefined;
    const once = vi.fn((event: string, cb: () => void) => {
      if (event === 'afterRender') afterRenderCb = cb;
    });
    const refresh = vi.fn();
    const renderer = { once, refresh } as unknown as Sigma;
    return {
      renderer,
      once,
      refresh,
      fireAfterRender: () => afterRenderCb?.(),
    };
  }

  it('registers an afterRender handler and refreshes, then resets on that frame', () => {
    const resetView = vi.fn();
    const focusOps = { resetView } as unknown as FocusCameraOperations;
    const { renderer, once, refresh, fireAfterRender } =
      makeSchedulerRenderer();

    scheduleResetView(renderer, focusOps);

    expect(once).toHaveBeenCalledWith('afterRender', expect.any(Function));
    expect(refresh).toHaveBeenCalledTimes(1);
    // resetView must not fire until the render actually lands.
    expect(resetView).not.toHaveBeenCalled();

    fireAfterRender();
    expect(resetView).toHaveBeenCalledTimes(1);
  });

  it('is a no-op — never throws — when the renderer is null', () => {
    const resetView = vi.fn();
    const focusOps = { resetView } as unknown as FocusCameraOperations;

    expect(() => scheduleResetView(null, focusOps)).not.toThrow();
    expect(resetView).not.toHaveBeenCalled();
  });

  it('tolerates null focusOps when the afterRender frame lands', () => {
    const { renderer, fireAfterRender } = makeSchedulerRenderer();

    scheduleResetView(renderer, null);
    expect(() => fireAfterRender()).not.toThrow();
  });
});

describe('cancelCameraAnimation', () => {
  it('stops an in-flight animation where it is', () => {
    const { renderer, animate, cancelAnimation } = makeRenderer({
      display: {},
      camera: { x: 3, y: 4, ratio: 0.5 },
      isAnimating: true,
    });

    cancelCameraAnimation(renderer);

    expect(cancelAnimation).toHaveBeenCalledTimes(1);
    expect(animate).not.toHaveBeenCalled();
  });

  it('is a no-op when no animation is running', () => {
    const { renderer, animate, cancelAnimation } = makeRenderer({
      display: {},
      isAnimating: false,
    });

    cancelCameraAnimation(renderer);

    expect(cancelAnimation).not.toHaveBeenCalled();
    expect(animate).not.toHaveBeenCalled();
  });
});

describe('attachCameraGestureCancellation', () => {
  function setup(isNodeDragging = () => false) {
    const parts = makeRenderer({ display: {}, isAnimating: true });
    const detach = attachCameraGestureCancellation(
      parts.renderer,
      isNodeDragging
    );
    const handlers = Object.fromEntries(
      parts.captor.on.mock.calls as Array<[string, () => void]>
    );
    return { ...parts, detach, handlers };
  }

  it('cancels on wheel', () => {
    const { handlers, cancelAnimation } = setup();

    handlers.wheel();

    expect(cancelAnimation).toHaveBeenCalledTimes(1);
  });

  it('cancels on a stage drag', () => {
    const { handlers, captor, cancelAnimation } = setup();
    captor.isMouseDown = true;

    handlers.mousemovebody();

    expect(cancelAnimation).toHaveBeenCalledTimes(1);
  });

  it('ignores a plain hover (mousemovebody without a button down)', () => {
    const { handlers, cancelAnimation } = setup();

    handlers.mousemovebody();

    expect(cancelAnimation).not.toHaveBeenCalled();
  });

  it('ignores a node drag — that is not a camera gesture', () => {
    const { handlers, captor, cancelAnimation } = setup(() => true);
    captor.isMouseDown = true;

    handlers.mousemovebody();

    expect(cancelAnimation).not.toHaveBeenCalled();
  });

  it('detaches both listeners', () => {
    const { detach, captor } = setup();

    detach();

    const removed = captor.off.mock.calls.map(([event]) => event);
    expect(removed.sort((a, b) => a.localeCompare(b))).toEqual([
      'mousemovebody',
      'wheel',
    ]);
  });
});
