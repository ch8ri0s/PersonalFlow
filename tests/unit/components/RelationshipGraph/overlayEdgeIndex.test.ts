// SPDX-License-Identifier: EUPL-1.2
/**
 * PERF-01 — overlay-edge index helpers so afterRender does not scan every
 * solid works_at edge when painting dashed/dotted overlays.
 */
import { describe, it, expect } from 'vitest';
import { MultiGraph } from 'graphology';
import {
  edgeNeedsCanvasOverlay,
  collectOverlayEdgeKeys,
} from '../../../../src/renderer/src/components/RelationshipGraph/drawDashedEdges';
import { INFERRED_EDGE_TYPE } from '../../../../src/renderer/src/components/RelationshipGraph/hooks/useInferredConnections';

describe('overlay edge indexing (PERF-01)', () => {
  it('detects tagged_with, knows, former works_at, and inferred edges', () => {
    expect(edgeNeedsCanvasOverlay({ relationType: 'tagged_with' })).toBe(true);
    expect(edgeNeedsCanvasOverlay({ relationType: 'knows' })).toBe(true);
    expect(
      edgeNeedsCanvasOverlay({ relationType: 'works_at', isCurrent: false })
    ).toBe(true);
    expect(
      edgeNeedsCanvasOverlay({ relationType: 'works_at', isCurrent: true })
    ).toBe(false);
    expect(edgeNeedsCanvasOverlay({ relationType: INFERRED_EDGE_TYPE })).toBe(
      true
    );
  });

  it('collects only overlay edge keys from a mixed graph', () => {
    const graph = new MultiGraph();
    graph.addNode('a');
    graph.addNode('b');
    graph.addNode('c');
    graph.addNode('d');
    const solid = graph.addEdge('a', 'b', {
      relationType: 'works_at',
      isCurrent: true,
    });
    const dashed = graph.addEdge('a', 'c', {
      relationType: 'works_at',
      isCurrent: false,
    });
    const tagged = graph.addEdge('a', 'd', { relationType: 'tagged_with' });

    const keys = collectOverlayEdgeKeys(graph);
    expect(keys).toContain(dashed);
    expect(keys).toContain(tagged);
    expect(keys).not.toContain(solid);
    expect(keys).toHaveLength(2);
  });
});
