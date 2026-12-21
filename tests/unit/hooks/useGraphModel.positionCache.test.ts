// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment node
/**
 * Unit tests for the pure per-mode position cache behind Story 61.2's
 * "returning to a visited mode restores its frozen positions" requirement.
 * One test per row of the spec's I/O & Edge-Case Matrix.
 */

import { describe, it, expect } from 'vitest';
import { MultiGraph } from 'graphology';
import {
  EMPTY_SEED_SIGNATURE,
  applyCachedPositions,
  computeSeedSignature,
  createGraphPositionCache,
  readCachedPositions,
  refreshCachedPositions,
  writeCachedPositions,
} from '../../../src/renderer/src/hooks/domain/useGraphModel.positionCache';
import { DEFAULT_GRAPH_NODE_MODE } from '../../../src/renderer/src/hooks/domain/graphNodeMode';

function makeGraph(
  nodes: Array<{ id: string; x: number; y: number }>
): MultiGraph {
  const graph = new MultiGraph();
  for (const node of nodes) {
    graph.addNode(node.id, { x: node.x, y: node.y });
  }
  return graph;
}

describe('computeSeedSignature', () => {
  it('is independent of node order', () => {
    expect(computeSeedSignature(['a', 'b', 'c'], 4)).toBe(
      computeSeedSignature(['c', 'a', 'b'], 4)
    );
  });

  it('ignores duplicate ids (the id-SET is what matters)', () => {
    expect(computeSeedSignature(['a', 'b', 'a'], 2)).toBe(
      computeSeedSignature(['b', 'a'], 2)
    );
  });

  it('changes when a node is added or removed', () => {
    const base = computeSeedSignature(['a', 'b'], 1);
    expect(computeSeedSignature(['a', 'b', 'c'], 1)).not.toBe(base);
    expect(computeSeedSignature(['a'], 1)).not.toBe(base);
  });

  it('changes when only the merged edge count changes', () => {
    expect(computeSeedSignature(['a', 'b'], 1)).not.toBe(
      computeSeedSignature(['a', 'b'], 2)
    );
  });

  it('returns a stable sentinel for an empty, null or undefined seed list', () => {
    expect(computeSeedSignature([], 0)).toBe(EMPTY_SEED_SIGNATURE);
    expect(computeSeedSignature(null, 7)).toBe(EMPTY_SEED_SIGNATURE);
    expect(computeSeedSignature(undefined, 7)).toBe(EMPTY_SEED_SIGNATURE);
  });

  it('tolerates a non-finite edge count without throwing', () => {
    expect(() => computeSeedSignature(['a'], Number.NaN)).not.toThrow();
    expect(computeSeedSignature(['a'], Number.NaN)).toBe(
      computeSeedSignature(['a'], 0)
    );
  });

  it('takes exactly two parameters and emits no min-connections segment', () => {
    // Story 61.6b retired the third `minConnections` parameter and the `:m<n>`
    // key segment it fed. Asserted directly: the legacy-key test below builds
    // its fixture by string surgery, so it would still pass if a `:m` segment
    // were reintroduced here.
    expect(computeSeedSignature).toHaveLength(2);
    expect(computeSeedSignature(['a', 'b'], 3)).not.toMatch(/:m\d/);
    expect(computeSeedSignature(['a', 'b'], 3)).toMatch(
      /^n2:e3:[0-9a-z]+:[0-9a-z]+$/
    );
  });

  it('reads an entry stored under the old `:m<n>` key format as a plain miss', () => {
    const cache = createGraphPositionCache();
    const graph = makeGraph([
      { id: 'a', x: 1, y: 2 },
      { id: 'b', x: 3, y: 4 },
    ]);
    const signature = computeSeedSignature(['a', 'b'], 3);
    // Keys written before the min-connections segment was retired carried an
    // extra `:m<threshold>` after the edge count: `n2:e3:m0:<xor36>:<sum36>`.
    const legacyKey = signature.replace(/^(n\d+:e\d+)/, '$1:m0');
    expect(legacyKey).not.toBe(signature);

    writeCachedPositions(cache, DEFAULT_GRAPH_NODE_MODE, legacyKey, graph);

    // The signature is never parsed — an unknown format is a miss, not a throw.
    expect(() =>
      readCachedPositions(cache, DEFAULT_GRAPH_NODE_MODE, signature)
    ).not.toThrow();
    expect(
      readCachedPositions(cache, DEFAULT_GRAPH_NODE_MODE, signature)
    ).toBeNull();
  });
});

describe('readCachedPositions / writeCachedPositions', () => {
  it('returns the positions written under the same mode + signature', () => {
    const cache = createGraphPositionCache();
    const graph = makeGraph([
      { id: 'a', x: 10, y: 20 },
      { id: 'b', x: -5, y: 7 },
    ]);
    const signature = computeSeedSignature(['a', 'b'], 1);

    writeCachedPositions(cache, DEFAULT_GRAPH_NODE_MODE, signature, graph);

    expect(
      readCachedPositions(cache, DEFAULT_GRAPH_NODE_MODE, signature)
    ).toEqual({
      a: { x: 10, y: 20 },
      b: { x: -5, y: 7 },
    });
  });

  it('misses for an unvisited mode', () => {
    const cache = createGraphPositionCache();
    const graph = makeGraph([{ id: 'a', x: 1, y: 2 }]);
    const signature = computeSeedSignature(['a'], 0);

    writeCachedPositions(cache, 'workRelationships', signature, graph);

    expect(readCachedPositions(cache, 'tagLinked', signature)).toBeNull();
  });

  it('misses when the signature changed (data moved under a cached mode)', () => {
    const cache = createGraphPositionCache();
    const graph = makeGraph([{ id: 'a', x: 1, y: 2 }]);

    writeCachedPositions(
      cache,
      'workRelationships',
      computeSeedSignature(['a'], 0),
      graph
    );

    expect(
      readCachedPositions(
        cache,
        'workRelationships',
        computeSeedSignature(['a'], 1)
      )
    ).toBeNull();
  });

  it('skips nodes with non-numeric coordinates', () => {
    const cache = createGraphPositionCache();
    const graph = new MultiGraph();
    graph.addNode('good', { x: 3, y: 4 });
    graph.addNode('bad', { x: 'nope', y: 4 });
    graph.addNode('infinite', { x: Number.POSITIVE_INFINITY, y: 0 });

    writeCachedPositions(cache, 'tagLinked', 'sig', graph);

    expect(readCachedPositions(cache, 'tagLinked', 'sig')).toEqual({
      good: { x: 3, y: 4 },
    });
  });

  it('overwrites the previous entry for the same mode', () => {
    const cache = createGraphPositionCache();
    writeCachedPositions(
      cache,
      'tagLinked',
      'old',
      makeGraph([{ id: 'a', x: 1, y: 1 }])
    );
    writeCachedPositions(
      cache,
      'tagLinked',
      'new',
      makeGraph([{ id: 'a', x: 9, y: 9 }])
    );

    expect(readCachedPositions(cache, 'tagLinked', 'old')).toBeNull();
    expect(readCachedPositions(cache, 'tagLinked', 'new')).toEqual({
      a: { x: 9, y: 9 },
    });
  });
});

describe('applyCachedPositions', () => {
  it('writes cached coordinates back onto the graph', () => {
    const graph = makeGraph([
      { id: 'a', x: 0, y: 0 },
      { id: 'b', x: 0, y: 0 },
    ]);

    const applied = applyCachedPositions(graph, {
      a: { x: 11, y: 22 },
      b: { x: 33, y: 44 },
    });

    expect(applied).toBe(2);
    expect(graph.getNodeAttribute('a', 'x')).toBe(11);
    expect(graph.getNodeAttribute('b', 'y')).toBe(44);
  });

  it('skips nodes that are absent from the graph', () => {
    const graph = makeGraph([{ id: 'a', x: 0, y: 0 }]);

    const applied = applyCachedPositions(graph, {
      a: { x: 5, y: 6 },
      gone: { x: 99, y: 99 },
    });

    expect(applied).toBe(1);
    expect(graph.hasNode('gone')).toBe(false);
    expect(graph.getNodeAttribute('a', 'x')).toBe(5);
  });

  it('is a no-op for an empty position map', () => {
    const graph = makeGraph([{ id: 'a', x: 1, y: 2 }]);
    expect(applyCachedPositions(graph, {})).toBe(0);
    expect(graph.getNodeAttribute('a', 'x')).toBe(1);
  });
});

describe('refreshCachedPositions', () => {
  const SIGNATURE = computeSeedSignature(['a', 'b'], 1);

  it('overwrites the entry so a later read returns the re-laid-out positions', () => {
    const cache = createGraphPositionCache();
    const graph = makeGraph([
      { id: 'a', x: 1, y: 1 },
      { id: 'b', x: 2, y: 2 },
    ]);
    writeCachedPositions(cache, DEFAULT_GRAPH_NODE_MODE, SIGNATURE, graph);

    // A later re-layout moves the nodes without changing the signature.
    graph.setNodeAttribute('a', 'x', 100);
    graph.setNodeAttribute('b', 'y', 200);
    refreshCachedPositions(cache, DEFAULT_GRAPH_NODE_MODE, SIGNATURE, graph);

    expect(
      readCachedPositions(cache, DEFAULT_GRAPH_NODE_MODE, SIGNATURE)
    ).toEqual({ a: { x: 100, y: 1 }, b: { x: 2, y: 200 } });
  });

  it('leaves the cache untouched when no signature is known yet', () => {
    const cache = createGraphPositionCache();
    const graph = makeGraph([{ id: 'a', x: 1, y: 1 }]);
    writeCachedPositions(cache, DEFAULT_GRAPH_NODE_MODE, SIGNATURE, graph);

    graph.setNodeAttribute('a', 'x', 999);
    refreshCachedPositions(cache, DEFAULT_GRAPH_NODE_MODE, null, graph);

    // The pre-existing entry must survive intact — a null signature means the
    // seed effect has not run yet, so there is nothing to attribute this
    // layout to.
    expect(
      readCachedPositions(cache, DEFAULT_GRAPH_NODE_MODE, SIGNATURE)
    ).toEqual({ a: { x: 1, y: 1 } });
    expect(cache.size).toBe(1);
  });

  it('creates the entry when the mode has none yet', () => {
    const cache = createGraphPositionCache();
    const graph = makeGraph([{ id: 'a', x: 7, y: 8 }]);

    refreshCachedPositions(cache, 'tagLinked', SIGNATURE, graph);

    expect(readCachedPositions(cache, 'tagLinked', SIGNATURE)).toEqual({
      a: { x: 7, y: 8 },
    });
  });
});
