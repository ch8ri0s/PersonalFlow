// SPDX-License-Identifier: EUPL-1.2
/**
 * PERF-01 — spreadHorizontally must keep MIN_X_GAP without O(n²) all-pairs work.
 */
import { describe, it, expect } from 'vitest';
import { MultiGraph } from 'graphology';
import { spreadHorizontally } from '../../../src/renderer/src/hooks/domain/useExpandCollapseGraph.helpers';

function buildGraph(xs: number[]): { graph: MultiGraph; ids: string[] } {
  const graph = new MultiGraph();
  const ids = xs.map((x, i) => {
    const id = `n${i}`;
    graph.addNode(id, { x, y: 0 });
    return id;
  });
  return { graph, ids };
}

function readXs(graph: MultiGraph, ids: string[]): number[] {
  return ids.map((id) => graph.getNodeAttribute(id, 'x') as number);
}

describe('spreadHorizontally (PERF-01)', () => {
  it('separates overlapping nodes by at least MIN_X_GAP (50)', () => {
    const { graph, ids } = buildGraph([0, 0, 0, 0]);
    spreadHorizontally(graph, ids);
    const xs = readXs(graph, ids).toSorted((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) {
      expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(50 - 1e-6);
    }
  });

  it('leaves already-spaced nodes unchanged', () => {
    const { graph, ids } = buildGraph([0, 100, 200]);
    spreadHorizontally(graph, ids);
    expect(readXs(graph, ids)).toEqual([0, 100, 200]);
  });

  it('handles empty and single-node inputs', () => {
    const empty = new MultiGraph();
    expect(() => spreadHorizontally(empty, [])).not.toThrow();
    const { graph, ids } = buildGraph([42]);
    spreadHorizontally(graph, ids);
    expect(readXs(graph, ids)).toEqual([42]);
  });

  it('stays sub-quadratic for dense stacks (growth ratio)', () => {
    // A wall-clock budget flakes on shared CI runners, so compare growth
    // instead: 4x the nodes costs ~4.4x for sort+linear and ~16x for the old
    // all-pairs pack. Best of 5 runs per size damps scheduler noise.
    const bestOf = (n: number): number => {
      let best = Number.POSITIVE_INFINITY;
      for (let run = 0; run < 5; run++) {
        const { graph, ids } = buildGraph(Array.from({ length: n }, () => 0));
        const start = performance.now();
        spreadHorizontally(graph, ids);
        best = Math.min(best, performance.now() - start);
      }
      return best;
    };
    bestOf(500); // warm up the JIT before measuring
    const small = bestOf(500);
    const large = bestOf(2000);
    expect(large / Math.max(small, 0.05)).toBeLessThan(10);

    const n = 800;
    const { graph, ids } = buildGraph(Array.from({ length: n }, () => 0));
    spreadHorizontally(graph, ids);
    const xs = readXs(graph, ids).toSorted((a, b) => a - b);
    expect(xs[n - 1]! - xs[0]!).toBeGreaterThanOrEqual(50 * (n - 1) - 1);
  });
});
