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
import { renderHook, act, waitFor } from '@testing-library/react';

const mockGetGraphEdges = vi.fn();
vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  relationDirectClient: {
    getGraphEdges: (...args: unknown[]) => mockGetGraphEdges(...args),
  },
}));

/** Counts `syncMirror` runs — `countVisibleEdges` is only ever called from it. */
const countVisibleEdgesCalls = vi.fn();
vi.mock(
  '../../../src/renderer/src/hooks/domain/useExpandCollapseGraph.helpers',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../../src/renderer/src/hooks/domain/useExpandCollapseGraph.helpers')
      >();
    return {
      ...actual,
      countVisibleEdges: (
        ...args: Parameters<typeof actual.countVisibleEdges>
      ) => {
        countVisibleEdgesCalls();
        return actual.countVisibleEdges(...args);
      },
    };
  }
);

import { runForceLayoutOnVisibleNodesChunked } from '../../../src/renderer/src/hooks/domain/useExpandCollapseGraph.helpers';
import { useExpandCollapseGraph } from '../../../src/renderer/src/hooks/domain/useExpandCollapseGraph';
import type { GraphNodeMode } from '../../../src/renderer/src/hooks/domain/useExpandCollapseGraph.positionCache';
import type { SigmaNodeAttributes } from '../../../src/renderer/src/hooks/domain/useGraphSeed';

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

  it('writes positions back with ONE attribute event per node per frame (PERF-01)', () => {
    // Sigma re-runs the node reducer on every `nodeAttributesUpdated`, so a
    // separate `x` and `y` write per node doubled reducer work on every frame.
    const g = new MultiGraph();
    for (let i = 0; i < 4; i++) addNode(g, `n${i}`, i, 0);
    g.addEdge('n0', 'n1', { hidden: false });
    const onUpdated = vi.fn();
    g.on('nodeAttributesUpdated', onUpdated);

    runForceLayoutOnVisibleNodesChunked(g, { iterationsPerFrame: 50 });

    // 50-iteration budget at 50/frame = 1 frame → 4 visible nodes → 4 events.
    expect(frameCount).toBe(1);
    expect(onUpdated).toHaveBeenCalledTimes(4);
    expect(onUpdated.mock.calls.every(([e]) => e.type === 'merge')).toBe(true);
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

/**
 * Mid-flight mode-toggle race (Story 61.4 e2e regression).
 *
 * A mode toggle flips the live mode ref immediately, but the previous mode's
 * graph re-seeds asynchronously. Two windows used to poison the declutter
 * survivor summary with the INCOMING mode while the OUTGOING mode's graph was
 * still the one being measured:
 *
 * 1. toggle while the seed-EDGE fetch is in flight → edges merged and policy
 *    run under the incoming mode's allowlist (a company graph "decluttered"
 *    as a tag graph hides everything);
 * 2. toggle while the chunked layout is still converging → `seededModeRef`
 *    was only stamped at layout settle, so every per-frame `syncMirror` fell
 *    back to the live mode and stamped the old graph's survivors with it.
 *
 * Either way the published `{mode: incoming, hubSurvivorCount: 0}` summary
 * made the empty-state decision unmount the canvas before the incoming mode's
 * graph ever mounted. These tests pin the fix: the populate pipeline captures
 * its mode ONCE, synchronously, at effect start, and `runDeclutterPolicy`
 * stamps `seededModeRef` in the same breath as `declutterRanRef`.
 */
describe('useExpandCollapseGraph — mode toggle during seed population', () => {
  /** 32-char hex ids — must satisfy the hook's UUID_RE seed-id filter. */
  const COMPANY_A = 'a'.repeat(32);
  const COMPANY_B = 'b'.repeat(32);
  const CONTACT_1 = '1'.repeat(32);
  const CONTACT_2 = '2'.repeat(32);
  const CONTACT_3 = '3'.repeat(32);

  const seedNode = (id: string, entityType: string): SigmaNodeAttributes => ({
    id,
    label: id.slice(0, 4),
    x: 0,
    y: 0,
    size: 10,
    color: '#000',
    entityType,
    isSeed: true,
    hiddenNeighborCount: 0,
  });

  /** Company-mode seed set: 2 company hubs, 1 employed + 2 loose contacts. */
  const companySeeds: SigmaNodeAttributes[] = [
    seedNode(COMPANY_A, 'Company'),
    seedNode(COMPANY_B, 'Company'),
    seedNode(CONTACT_1, 'Contact'),
    seedNode(CONTACT_2, 'Contact'),
    seedNode(CONTACT_3, 'Contact'),
  ];

  const worksAtEdges = [
    {
      id: 'rel-1',
      from_entity_id: CONTACT_1,
      to_entity_id: COMPANY_A,
      relation_type: 'works_at',
      properties: { is_current: true },
    },
    {
      id: 'rel-2',
      from_entity_id: CONTACT_1,
      to_entity_id: COMPANY_B,
      relation_type: 'works_at',
      properties: { is_current: false },
    },
  ];

  let originalRAF: typeof window.requestAnimationFrame;
  let originalCAF: typeof window.cancelAnimationFrame;
  /** Manually drained frame queue — layout stays "converging" until drained. */
  let rafQueue: Array<(time: number) => void>;

  beforeEach(() => {
    vi.clearAllMocks();
    rafQueue = [];
    originalRAF = window.requestAnimationFrame;
    originalCAF = window.cancelAnimationFrame;
    window.requestAnimationFrame = ((cb: (time: number) => void) => {
      rafQueue.push(cb);
      return rafQueue.length;
    }) as typeof window.requestAnimationFrame;
    window.cancelAnimationFrame = vi.fn();
  });

  afterEach(() => {
    window.requestAnimationFrame = originalRAF;
    window.cancelAnimationFrame = originalCAF;
  });

  const flushOneFrame = () => {
    const cb = rafQueue.shift();
    cb?.(0);
  };

  function renderGraphHook(initialMode: GraphNodeMode) {
    return renderHook(
      ({ viewMode }: { viewMode: GraphNodeMode }) =>
        useExpandCollapseGraph({ seedNodes: companySeeds, viewMode }),
      { initialProps: { viewMode: initialMode } }
    );
  }

  it('keeps the declutter summary stamped with the SEEDED mode when the mode flips while the layout is still converging', async () => {
    mockGetGraphEdges.mockResolvedValue({ success: true, data: worksAtEdges });

    const { result, rerender } = renderGraphHook('workRelationships');

    // Edge fetch resolves, policy runs, chunked layout starts (first frame
    // queued but NOT drained — the layout is still converging).
    await waitFor(() => expect(rafQueue.length).toBeGreaterThan(0));

    // Live mode flips to Tags while the Company graph is still settling.
    rerender({ viewMode: 'tagLinked' });

    // One layout frame fires → per-frame syncMirror publishes the summary.
    await act(async () => {
      flushOneFrame();
    });

    const declutter = result.current.mirrorState.declutter;
    expect(declutter).not.toBeNull();
    // The survivors were measured on the COMPANY graph — the summary must say
    // so. Stamping the live ('tagLinked') mode published
    // {mode: 'tagLinked', hubSurvivorCount: 0} and unmounted the canvas.
    expect(declutter?.mode).toBe('workRelationships');
    expect(declutter?.hubSurvivorCount).toBe(2);
  });

  it('publishes mirror state on the FIRST layout frame and at settle — not on every frame (PERF-01)', async () => {
    // Each `syncMirror` walks every node and edge, re-renders the graph host
    // and forces a full Sigma refresh. Positions are the only thing changing
    // mid-layout, and Sigma repaints those from graph events on its own.
    mockGetGraphEdges.mockResolvedValue({ success: true, data: worksAtEdges });

    const { result } = renderGraphHook('workRelationships');
    await waitFor(() => expect(rafQueue.length).toBeGreaterThan(0));
    countVisibleEdgesCalls.mockClear();

    // 50-iteration budget at 5/frame = 10 frames; drain all but the last.
    let framesFlushed = 0;
    await act(async () => {
      while (rafQueue.length > 0 && framesFlushed < 9) {
        flushOneFrame();
        framesFlushed++;
      }
    });
    expect(framesFlushed).toBe(9);
    expect(result.current.mirrorState.layoutSettled).toBe(false);
    // First frame published once (declutter summary + counts land early)…
    expect(countVisibleEdgesCalls).toHaveBeenCalledTimes(1);
    expect(result.current.mirrorState.declutter?.mode).toBe(
      'workRelationships'
    );

    // …and settle publishes the final state.
    await act(async () => {
      while (rafQueue.length > 0) flushOneFrame();
    });
    await waitFor(() =>
      expect(result.current.mirrorState.layoutSettled).toBe(true)
    );
  });

  it('merges edges and declutters under the mode captured at effect start when the mode flips mid edge-fetch', async () => {
    let resolveFetch!: (value: unknown) => void;
    mockGetGraphEdges.mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve;
      })
    );

    const { result, rerender } = renderGraphHook('workRelationships');
    await waitFor(() => expect(mockGetGraphEdges).toHaveBeenCalled());

    // Live mode flips while the Company graph's edge fetch is in flight.
    rerender({ viewMode: 'tagLinked' });

    await act(async () => {
      resolveFetch({ success: true, data: worksAtEdges });
    });

    // Drain the chunked layout to completion.
    await act(async () => {
      while (rafQueue.length > 0) flushOneFrame();
    });

    // Edges must be merged under the SEEDED mode's allowlist: reading the
    // live mode after the await stripped every works_at edge (tagLinked
    // allows only tagged_with) and left a company graph with zero edges.
    expect(result.current.graph.size).toBe(2);
    const declutter = result.current.mirrorState.declutter;
    expect(declutter?.mode).toBe('workRelationships');
    expect(declutter?.hubSurvivorCount).toBe(2);
  });
});
