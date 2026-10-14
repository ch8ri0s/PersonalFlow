// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * Story 86.5 — a refresh rebuild keeps the graph where it was: surviving
 * nodes keep their live coordinates (drags included), only new nodes are
 * placed, no layout runs, and the result is cached.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MultiGraph } from 'graphology';
import { renderHook, waitFor } from '@testing-library/react';

const mockGetGraphEdges = vi.fn();
vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  relationDirectClient: {
    getGraphEdges: (...args: unknown[]) => mockGetGraphEdges(...args),
  },
}));

/** The seed layout settles at once and leaves positions alone — and counts. */
const layoutRuns = vi.fn();
vi.mock(
  '../../../src/renderer/src/hooks/domain/useExpandCollapseGraph.helpers',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../../src/renderer/src/hooks/domain/useExpandCollapseGraph.helpers')
      >();
    return {
      ...actual,
      runForceLayoutOnVisibleNodesChunked: (
        _graph: MultiGraph,
        options: { onComplete: () => void }
      ) => {
        layoutRuns();
        options.onComplete();
        return { cancel: () => undefined };
      },
    };
  }
);

import {
  carrySurvivingPositions,
  placeNewNodes,
} from '../../../src/renderer/src/hooks/domain/useExpandCollapseGraph.carryOver';
import { layoutOrRestoreSeedPositions } from '../../../src/renderer/src/hooks/domain/useExpandCollapseGraph.seedLayout';
import {
  createGraphPositionCache,
  readCachedPositions,
  writeCachedPositions,
} from '../../../src/renderer/src/hooks/domain/useExpandCollapseGraph.positionCache';
import { useExpandCollapseGraph } from '../../../src/renderer/src/hooks/domain/useExpandCollapseGraph';
import type { SigmaNodeAttributes } from '../../../src/renderer/src/hooks/domain/useGraphSeed';

type Placed = Record<string, [number, number]>;

function graphOf(nodes: Placed, edges: Array<[string, string]> = []) {
  const graph = new MultiGraph();
  for (const [id, [x, y]] of Object.entries(nodes)) {
    graph.addNode(id, { x, y, hidden: false });
  }
  for (const [from, to] of edges) graph.addEdge(from, to);
  return graph;
}

const at = (graph: MultiGraph, id: string) => {
  const { x, y } = graph.getNodeAttributes(id);
  return [x, y];
};
const distance = (a: number[], b: number[]) =>
  Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('carrySurvivingPositions', () => {
  it('starts every surviving node from its live outgoing position', () => {
    const outgoing = graphOf({ a: [3, 4], b: [10, 0] });
    const incoming = graphOf({ a: [50, 50], b: [60, 60], c: [70, 70] });

    const newIds = carrySurvivingPositions(incoming, outgoing);

    expect(newIds).toEqual(new Set(['c']));
    expect(at(incoming, 'a')).toEqual([3, 4]);
    expect(at(incoming, 'b')).toEqual([10, 0]);
  });

  it('places only the new nodes, close to the survivors (not at their index seed)', () => {
    const outgoing = graphOf({ a: [0, 0], b: [10, 0] });
    const incoming = graphOf({ a: [0, 0], b: [0, 0], c: [900, 900] });

    carrySurvivingPositions(incoming, outgoing);

    expect(distance(at(incoming, 'c'), [5, 0])).toBeLessThan(1);
  });

  it('returns null when there is no settled outgoing graph or nothing survived', () => {
    const incoming = graphOf({ c: [1, 1] });

    expect(carrySurvivingPositions(incoming, null)).toBeNull();
    expect(
      carrySurvivingPositions(incoming, graphOf({ a: [0, 0] }))
    ).toBeNull();
  });
});

describe('placeNewNodes', () => {
  it('moves a new node next to its surviving neighbours and never moves a survivor', () => {
    const graph = graphOf({ a: [3, 4], b: [10, 0], c: [6, 2] }, [['c', 'a']]);

    placeNewNodes(graph, new Set(['c']));

    expect(at(graph, 'a')).toEqual([3, 4]);
    expect(at(graph, 'b')).toEqual([10, 0]);
    const placed = at(graph, 'c');
    expect(distance(placed, [3, 4])).toBeLessThan(1);
    expect(placed).not.toEqual([3, 4]);
  });

  it('leaves a new node with no surviving neighbour where it was', () => {
    const graph = graphOf({ a: [0, 0], c: [6, 2], d: [7, 7] }, [['c', 'd']]);

    placeNewNodes(graph, new Set(['c', 'd']));

    expect(at(graph, 'c')).toEqual([6, 2]);
    expect(at(graph, 'd')).toEqual([7, 7]);
  });
});

describe('layoutOrRestoreSeedPositions with carried ids', () => {
  it('places, caches and settles without a layout — even over a cache hit', () => {
    const cache = createGraphPositionCache();
    const graph = graphOf({ a: [3, 4], c: [6, 2] }, [['c', 'a']]);
    // A stale settled entry under the same signature must not undo drags.
    writeCachedPositions(
      cache,
      'workRelationships',
      'sig',
      graphOf({ a: [0, 0], c: [9, 9] })
    );
    layoutRuns.mockClear();
    const onSettled = vi.fn();

    const handle = layoutOrRestoreSeedPositions(graph, {
      cache,
      cacheable: true,
      mode: 'workRelationships',
      signature: 'sig',
      carriedNewIds: new Set(['c']),
      onSettled,
    });

    expect(handle).toBeNull();
    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(layoutRuns).not.toHaveBeenCalled();
    expect(at(graph, 'a')).toEqual([3, 4]);
    expect(readCachedPositions(cache, 'workRelationships', 'sig')?.a).toEqual({
      x: 3,
      y: 4,
    });
  });
});

describe('useExpandCollapseGraph refresh rebuild', () => {
  const COMPANY = '00000000-0000-0000-0000-00000000000a';
  const CONTACT = '00000000-0000-0000-0000-00000000000b';
  const NEW_CONTACT = '00000000-0000-0000-0000-00000000000c';

  function seed(
    id: string,
    entityType: string,
    x: number,
    y: number
  ): SigmaNodeAttributes {
    return {
      id,
      label: id,
      x,
      y,
      size: 10,
      color: '#000',
      entityType,
      isSeed: true,
      hiddenNeighborCount: 0,
    };
  }
  const worksAt = (from: string) => ({
    id: `r-${from}`,
    from_entity_id: from,
    to_entity_id: COMPANY,
    relation_type: 'works_at',
    is_current: true,
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('keeps survivors (a drag included) where they were and only places the new node', async () => {
    mockGetGraphEdges.mockResolvedValue({
      success: true,
      data: [worksAt(CONTACT)],
    });
    const { result, rerender } = renderHook(
      (props: { seedNodes: SigmaNodeAttributes[]; carry: boolean }) =>
        useExpandCollapseGraph({
          seedNodes: props.seedNodes,
          viewMode: 'workRelationships',
          layoutCacheEnabled: true,
          carryPositions: props.carry,
        }),
      {
        initialProps: {
          seedNodes: [
            seed(COMPANY, 'Company', 0, 0),
            seed(CONTACT, 'Contact', 10, 0),
          ],
          carry: false,
        },
      }
    );
    await waitFor(() =>
      expect(result.current.mirrorState.layoutSettled).toBe(true)
    );
    expect(layoutRuns).toHaveBeenCalledTimes(1);
    // The user drags the company.
    result.current.graph.mergeNodeAttributes(COMPANY, { x: 3, y: 4 });
    const outgoing = result.current.graph;

    mockGetGraphEdges.mockResolvedValue({
      success: true,
      data: [worksAt(CONTACT), worksAt(NEW_CONTACT)],
    });
    rerender({
      // Index-based seed positions of the refetch: all different.
      seedNodes: [
        seed(NEW_CONTACT, 'Contact', 90, 90),
        seed(COMPANY, 'Company', 50, 50),
        seed(CONTACT, 'Contact', 60, 60),
      ],
      carry: true,
    });
    await waitFor(() => {
      expect(result.current.graph).not.toBe(outgoing);
      expect(result.current.mirrorState.layoutSettled).toBe(true);
    });

    const graph = result.current.graph;
    expect(layoutRuns).toHaveBeenCalledTimes(1);
    expect(at(graph, COMPANY)).toEqual([3, 4]);
    expect(at(graph, CONTACT)).toEqual([10, 0]);
    expect(distance(at(graph, NEW_CONTACT), [3, 4])).toBeLessThan(1);
  });
});
