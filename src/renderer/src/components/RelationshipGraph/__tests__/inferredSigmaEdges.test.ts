// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { MultiGraph } from 'graphology';
import {
  syncInferredEdges,
  clearInferredEdges,
  inferredEdgeKey,
  pointToSegmentDistance,
  hitTestInferredEdges,
  type InferredEdgeRef,
} from '../inferredSigmaEdges';
import { INFERRED_EDGE_TYPE } from '../hooks/useInferredConnections';
import type { InferredConnection } from '../../../ipc/operations/relationOperations';

function conn(
  from: string,
  to: string,
  overrides: Partial<InferredConnection> = {}
): InferredConnection {
  return {
    fromEntityId: from,
    toEntityId: to,
    signalType: 'co_attendance',
    confidence: 0.6,
    evidence: `Co-attended 2 meetings`,
    breakdown: {
      coAttendance: {
        sharedMeetingCount: 2,
        mostRecentMeeting: { title: 'Q3', at: '2026-05-01T00:00:00.000Z' },
        organizerLink: false,
        recurringLink: false,
      },
    },
    ...overrides,
  };
}

function graphWith(nodeIds: string[]): MultiGraph {
  const g = new MultiGraph();
  nodeIds.forEach((id, i) => g.addNode(id, { x: i, y: 0, label: id }));
  return g;
}

describe('syncInferredEdges', () => {
  it('adds a dashed inferred edge for a valid focal pair', () => {
    const g = graphWith(['focal', 'other']);
    const refs = syncInferredEdges(g, [conn('focal', 'other')], 'focal');

    expect(refs).toHaveLength(1);
    const key = inferredEdgeKey('focal', 'other');
    expect(g.hasEdge(key)).toBe(true);
    expect(g.getEdgeAttribute(key, 'relationType')).toBe(INFERRED_EDGE_TYPE);
    expect(g.getEdgeAttribute(key, 'hidden')).toBe(false);
    expect(refs[0]).toMatchObject({ source: 'focal', target: 'other', key });
  });

  it('skips a pair whose endpoint node is not in the graph', () => {
    const g = graphWith(['focal']); // 'ghost' missing
    const refs = syncInferredEdges(g, [conn('focal', 'ghost')], 'focal');
    expect(refs).toHaveLength(0);
    expect(g.size).toBe(0);
  });

  it('skips a pair that already has a real edge', () => {
    const g = graphWith(['focal', 'other']);
    g.addEdge('focal', 'other', { relationType: 'works_at' });
    const refs = syncInferredEdges(g, [conn('focal', 'other')], 'focal');
    expect(refs).toHaveLength(0);
    expect(g.hasEdge(inferredEdgeKey('focal', 'other'))).toBe(false);
  });

  it('ignores connections not anchored on the focal contact', () => {
    const g = graphWith(['focal', 'a', 'b']);
    const refs = syncInferredEdges(g, [conn('a', 'b')], 'focal');
    expect(refs).toHaveLength(0);
  });

  it('replaces previous inferred edges on each sync', () => {
    const g = graphWith(['focal', 'a', 'b']);
    syncInferredEdges(g, [conn('focal', 'a')], 'focal');
    const refs = syncInferredEdges(g, [conn('focal', 'b')], 'focal');
    expect(refs).toHaveLength(1);
    expect(g.hasEdge(inferredEdgeKey('focal', 'a'))).toBe(false);
    expect(g.hasEdge(inferredEdgeKey('focal', 'b'))).toBe(true);
  });

  it('clears all inferred edges, leaving real edges intact', () => {
    const g = graphWith(['focal', 'a']);
    g.addEdge('focal', 'a', { relationType: 'knows' });
    syncInferredEdges(g, [conn('focal', 'a')], 'focal'); // skipped (already related)
    g.addEdgeWithKey(inferredEdgeKey('focal', 'a'), 'focal', 'a', {
      relationType: INFERRED_EDGE_TYPE,
    });
    const removed = clearInferredEdges(g);
    expect(removed).toBe(1);
    expect(g.hasEdge(inferredEdgeKey('focal', 'a'))).toBe(false);
    // the real 'knows' edge survives
    expect(g.filterEdges((_e, a) => a.relationType === 'knows')).toHaveLength(
      1
    );
  });
});

describe('pointToSegmentDistance', () => {
  it('measures perpendicular distance to the segment', () => {
    expect(
      pointToSegmentDistance({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })
    ).toBe(3);
  });
  it('clamps to the nearest endpoint past the segment', () => {
    expect(
      pointToSegmentDistance({ x: -4, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 })
    ).toBe(4);
  });
});

describe('hitTestInferredEdges', () => {
  const refs: InferredEdgeRef[] = [
    {
      key: 'inferred:a:b',
      source: 'a',
      target: 'b',
      evidence: 'x',
      confidence: 0.5,
      signalType: 'co_attendance',
    },
  ];
  const positions = new Map([
    ['a', { x: 0, y: 0 }],
    ['b', { x: 100, y: 0 }],
  ]);

  it('returns the edge when the point is within threshold', () => {
    expect(hitTestInferredEdges(refs, positions, { x: 50, y: 3 })).toBe(
      refs[0]
    );
  });
  it('returns null when the point is beyond threshold', () => {
    expect(hitTestInferredEdges(refs, positions, { x: 50, y: 20 })).toBeNull();
  });
  it('returns null when endpoint positions are unknown', () => {
    expect(hitTestInferredEdges(refs, new Map(), { x: 50, y: 0 })).toBeNull();
  });
});
