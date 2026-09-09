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

  it('stays sub-quadratic for dense stacks (smoke timing)', () => {
    const n = 800;
    const { graph, ids } = buildGraph(Array.from({ length: n }, () => 0));
    const start = performance.now();
    spreadHorizontally(graph, ids);
    const elapsed = performance.now() - start;
    // All-pairs 20 passes at n=800 is ~6.4M ops; sort+linear should be well under 50ms.
    expect(elapsed).toBeLessThan(50);
    const xs = readXs(graph, ids).toSorted((a, b) => a - b);
    expect(xs[n - 1]! - xs[0]!).toBeGreaterThanOrEqual(50 * (n - 1) - 1);
  });
});
