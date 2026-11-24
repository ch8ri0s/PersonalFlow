// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for useExpandCollapseGraph helper functions.
 *
 * Validates graph filtering, node counting, and edge counting with
 * realistic data scenarios matching real PersonalFLOW usage patterns.
 */
import { describe, it, expect } from 'vitest';
import { MultiGraph } from 'graphology';
import {
  countVisibleNodes,
  isNodeVisible,
  countVisibleEdges,
  clearIsolate,
  markIsolate,
  networkNodeToGraphNode,
  networkEdgeToGraphEdge,
  relationEdgeIsCurrent,
  computeInitialPosition,
  bfsReachableFromSeeds,
  spreadHorizontally,
  runHubSpokeLayout,
  runForceLayoutOnVisibleNodes,
  detectCommunities,
  resetCommunityFingerprint,
  markBridges,
  resetBridgeFingerprint,
  applyDegreeSizing,
  computeTagHubSize,
  TAG_HUB_MIN_SIZE,
  TAG_HUB_MAX_SIZE,
  INITIAL_POSITION_RADIUS,
} from '../useExpandCollapseGraph.helpers';

// ── Test Data Builders ──────────────────────────────────────────────────────────

/** Minimal seed node attributes */
function seedAttrs(entityType: string) {
  return {
    label: `${entityType} node`,
    x: 0,
    y: 0,
    size: 10,
    color: '#000',
    entityType,
    isSeed: true,
    hidden: false,
  };
}

/** Create a graph mimicking a real user's CRM data:
 *
 * Companies: NAGRA, Logitech, Acme
 * Contacts:
 *   - Alice → works_at NAGRA
 *   - Bob → works_at Logitech
 *   - Charlie → works_at NAGRA
 *   - Margot → works_at NAGRA + works_at Logitech (2 work links!)
 *   - Dave → works_at Acme
 *   - Eve → works_at Acme + knows Alice
 * Tags:
 *   - VIP → tagged_with Alice, tagged_with Margot
 *   - Tech → tagged_with Bob
 */
function buildRealisticGraph(): {
  graph: MultiGraph;
  seedIds: Set<string>;
} {
  const graph = new MultiGraph();

  // Companies
  graph.addNode('nagra', seedAttrs('Company'));
  graph.addNode('logitech', seedAttrs('Company'));
  graph.addNode('acme', seedAttrs('Company'));

  // Contacts
  graph.addNode('alice', seedAttrs('Contact'));
  graph.addNode('bob', seedAttrs('Contact'));
  graph.addNode('charlie', seedAttrs('Contact'));
  graph.addNode('margot', seedAttrs('Contact'));
  graph.addNode('dave', seedAttrs('Contact'));
  graph.addNode('eve', seedAttrs('Contact'));

  // Tags
  graph.addNode('vip', seedAttrs('Tag'));
  graph.addNode('tech', seedAttrs('Tag'));

  // works_at edges (the main relationship for work mode)
  graph.addEdge('alice', 'nagra', { relationType: 'works_at', hidden: false });
  graph.addEdge('bob', 'logitech', { relationType: 'works_at', hidden: false });
  graph.addEdge('charlie', 'nagra', {
    relationType: 'works_at',
    hidden: false,
  });
  graph.addEdge('margot', 'nagra', { relationType: 'works_at', hidden: false });
  graph.addEdge('margot', 'logitech', {
    relationType: 'works_at',
    hidden: false,
  });
  graph.addEdge('dave', 'acme', { relationType: 'works_at', hidden: false });
  graph.addEdge('eve', 'acme', { relationType: 'works_at', hidden: false });

  // Other relationship types (should NOT count for work mode filter)
  graph.addEdge('eve', 'alice', { relationType: 'knows', hidden: false });
  graph.addEdge('alice', 'vip', { relationType: 'tagged_with', hidden: false });
  graph.addEdge('margot', 'vip', {
    relationType: 'tagged_with',
    hidden: false,
  });
  graph.addEdge('bob', 'tech', { relationType: 'tagged_with', hidden: false });

  const seedIds = new Set([
    'nagra',
    'logitech',
    'acme',
    'alice',
    'bob',
    'charlie',
    'margot',
    'dave',
    'eve',
    'vip',
    'tech',
  ]);

  return { graph, seedIds };
}

// ── countVisibleNodes ─────────────────────────────────────────────────────────

describe('countVisibleNodes', () => {
  it('counts all nodes when none are hidden', () => {
    const { graph } = buildRealisticGraph();
    expect(countVisibleNodes(graph)).toBe(11); // 3 companies + 6 contacts + 2 tags
  });

  it('excludes hidden nodes', () => {
    const { graph } = buildRealisticGraph();
    graph.setNodeAttribute('alice', 'hidden', true);
    graph.setNodeAttribute('bob', 'hidden', true);
    expect(countVisibleNodes(graph)).toBe(9);
  });
});

// ── countVisibleEdges ─────────────────────────────────────────────────────────

describe('countVisibleEdges', () => {
  it('counts all edges when no filter is applied', () => {
    const { graph } = buildRealisticGraph();
    // 7 works_at + 1 knows + 3 tagged_with = 11
    expect(countVisibleEdges(graph)).toBe(11);
  });

  it('counts only works_at edges when filtered', () => {
    const { graph } = buildRealisticGraph();
    expect(countVisibleEdges(graph, ['works_at'])).toBe(7);
  });

  it('counts only tagged_with edges when filtered', () => {
    const { graph } = buildRealisticGraph();
    expect(countVisibleEdges(graph, ['tagged_with'])).toBe(3);
  });

  it('counts multiple relation types when filtered', () => {
    const { graph } = buildRealisticGraph();
    expect(countVisibleEdges(graph, ['works_at', 'tagged_with'])).toBe(10);
  });

  it('excludes hidden edges', () => {
    const { graph } = buildRealisticGraph();
    // Hide the first works_at edge we find
    let hiddenOne = false;
    graph.forEachEdge((edgeId, attrs) => {
      if (!hiddenOne && attrs.relationType === 'works_at') {
        graph.setEdgeAttribute(edgeId, 'hidden', true);
        hiddenOne = true;
      }
    });
    // One fewer works_at edge visible
    expect(countVisibleEdges(graph, ['works_at'])).toBe(6);
  });

  it('counts only edges between isolate-visible endpoints while isolating', () => {
    const { graph } = buildRealisticGraph();
    markIsolate(graph, 'alice');
    // 'in' = alice + 1-hop neighbors (nagra, eve, vip); the only edges with
    // BOTH endpoints 'in' are alice-nagra, eve-alice, alice-vip. The pre-fix
    // count (bare `hidden` attribute, which isolate never writes) was the
    // full-graph 11.
    expect(countVisibleEdges(graph)).toBe(3);
  });

  it("counts edges whose 'in' endpoint is declutter-hidden (isolate overrides)", () => {
    const { graph } = buildRealisticGraph();
    graph.setNodeAttribute('eve', 'hidden', true); // declutter-hidden neighbor
    markIsolate(graph, 'alice');
    // eve is 'in', and isolate overrides declutter hiding (mirrors
    // countVisibleNodes / the nodeReducer) — eve-alice still counts.
    expect(countVisibleEdges(graph)).toBe(3);
  });

  it('restores the full edge count after clearIsolate', () => {
    const { graph } = buildRealisticGraph();
    markIsolate(graph, 'alice');
    clearIsolate(graph);
    expect(countVisibleEdges(graph)).toBe(11);
  });
});

// ── networkNodeToGraphNode ──────────────────────────────────────────────────

describe('networkNodeToGraphNode', () => {
  it('maps entity fields and uses the entity name as label', () => {
    const gn = networkNodeToGraphNode({
      entity: {
        id: 'abc12345678',
        name: 'Alice',
        type: 'Contact',
        properties: { city: 'NY' },
      },
      depth: 1,
    });
    expect(gn.id).toBe('abc12345678');
    expect(gn.label).toBe('Alice');
    expect(gn.type).toBe('Contact');
    expect(gn.data?.entity?.properties).toEqual({ city: 'NY' });
    expect(gn.data?.entity?.id).toBe('abc12345678');
  });

  it('falls back to "<Type> <id-prefix>" when name is empty', () => {
    const gn = networkNodeToGraphNode({
      entity: { id: '0123456789ab', name: '', type: 'Company' },
      depth: 0,
    });
    expect(gn.label).toBe('Company 01234567');
  });

  it('defaults properties to an empty object when absent', () => {
    const gn = networkNodeToGraphNode({
      entity: { id: 'x'.repeat(12), name: 'X', type: 'Tag' },
      depth: 0,
    });
    expect(gn.data?.entity?.properties).toEqual({});
  });
});

// ── networkEdgeToGraphEdge ──────────────────────────────────────────────────

describe('networkEdgeToGraphEdge', () => {
  it('builds a deterministic id and humanizes the relation label', () => {
    const ge = networkEdgeToGraphEdge(
      { from: 'a', to: 'b', relationType: 'works_at', isCurrent: true },
      3
    );
    expect(ge.id).toBe('a-b-works_at-3');
    expect(ge.source).toBe('a');
    expect(ge.target).toBe('b');
    expect(ge.type).toBe('works_at');
    expect(ge.label).toBe('works at');
    expect(ge.data?.isCurrent).toBe(true);
  });

  it('passes through an undefined isCurrent', () => {
    const ge = networkEdgeToGraphEdge(
      { from: 'a', to: 'b', relationType: 'knows' },
      0
    );
    expect(ge.data?.isCurrent).toBeUndefined();
    expect(ge.label).toBe('knows');
  });

  it('derives former employment from properties.is_current, overriding the row flag', () => {
    // The wire isCurrent mirrors the row-level soft-delete column, which is
    // always true for fetched rows — properties.is_current is the real
    // employment currency and must win.
    const ge = networkEdgeToGraphEdge(
      {
        from: 'contact-1',
        to: 'company-1',
        relationType: 'works_at',
        isCurrent: true,
        properties: { title: 'CTO', is_current: false, end_date: '2024-01-01' },
      },
      0
    );
    expect(ge.data?.isCurrent).toBe(false);
  });

  it('accepts camelCased properties.isCurrent from the IPC deep transform', () => {
    const ge = networkEdgeToGraphEdge(
      {
        from: 'contact-1',
        to: 'company-1',
        relationType: 'works_at',
        isCurrent: true,
        properties: { title: 'CTO', isCurrent: false },
      },
      0
    );
    expect(ge.data?.isCurrent).toBe(false);
  });
});

// ── relationEdgeIsCurrent ───────────────────────────────────────────────────

describe('relationEdgeIsCurrent', () => {
  it('returns false when properties.is_current is false, even if the row flag is true', () => {
    expect(
      relationEdgeIsCurrent({
        is_current: true,
        properties: { is_current: false, title: 'CTO' },
      })
    ).toBe(false);
  });

  it('returns true when properties.is_current is true', () => {
    expect(
      relationEdgeIsCurrent({
        is_current: true,
        properties: { is_current: true },
      })
    ).toBe(true);
  });

  it('reads camelCased properties.isCurrent (IPC deep transform)', () => {
    expect(
      relationEdgeIsCurrent({
        is_current: true,
        properties: { isCurrent: false },
      })
    ).toBe(false);
  });

  it('falls back to the row flag when the property is absent', () => {
    expect(
      relationEdgeIsCurrent({ is_current: true, properties: { title: 'x' } })
    ).toBe(true);
    expect(relationEdgeIsCurrent({ is_current: false })).toBe(false);
  });

  it('ignores non-boolean property values and defaults to current', () => {
    expect(relationEdgeIsCurrent({ properties: { is_current: 'yes' } })).toBe(
      true
    );
    expect(relationEdgeIsCurrent({})).toBe(true);
  });
});

// ── computeInitialPosition ──────────────────────────────────────────────────

describe('computeInitialPosition', () => {
  it('places the first node to the right of its parent (angle 0)', () => {
    const p = computeInitialPosition(0, 0, 0, 4);
    expect(p.x).toBeCloseTo(INITIAL_POSITION_RADIUS);
    expect(p.y).toBeCloseTo(0);
  });

  it('offsets from the parent coordinates', () => {
    const p = computeInitialPosition(10, 20, 0, 4);
    expect(p.x).toBeCloseTo(10 + INITIAL_POSITION_RADIUS);
    expect(p.y).toBeCloseTo(20);
  });

  it('guards against total=0 (no division by zero)', () => {
    const p = computeInitialPosition(5, 5, 0, 0);
    expect(Number.isFinite(p.x)).toBe(true);
    expect(p.x).toBeCloseTo(5 + INITIAL_POSITION_RADIUS);
    expect(p.y).toBeCloseTo(5);
  });
});

// ── bfsReachableFromSeeds ────────────────────────────────────────────────────

function buildSeedGraph(): MultiGraph {
  const g = new MultiGraph();
  g.addNode('s1', { isSeed: true, hidden: false });
  g.addNode('s2', { isSeed: true, hidden: false });
  g.addNode('c1', { isSeed: false, hidden: false });
  g.addNode('c2', { isSeed: false, hidden: false });
  g.addNode('hiddenSeed', { isSeed: true, hidden: true });
  g.addNode('orphan', { isSeed: false, hidden: false });
  g.addEdge('s1', 'c1');
  g.addEdge('s2', 'c2');
  return g;
}

describe('bfsReachableFromSeeds', () => {
  it('returns seeds plus their non-hidden reachable neighbors', () => {
    const survivors = bfsReachableFromSeeds(buildSeedGraph());
    expect(survivors).toEqual(new Set(['s1', 's2', 'c1', 'c2']));
  });

  it('excludes hidden seeds and unreachable orphans', () => {
    const survivors = bfsReachableFromSeeds(buildSeedGraph());
    expect(survivors.has('hiddenSeed')).toBe(false);
    expect(survivors.has('orphan')).toBe(false);
  });

  it('does not traverse through hidden neighbors', () => {
    const g = buildSeedGraph();
    g.setNodeAttribute('c1', 'hidden', true);
    const survivors = bfsReachableFromSeeds(g);
    expect(survivors.has('c1')).toBe(false);
  });

  it("orphans an excluded node's exclusive children but re-adds the node itself", () => {
    const survivors = bfsReachableFromSeeds(buildSeedGraph(), 's1');
    // s1 is always a survivor (seeds are always visible)
    expect(survivors.has('s1')).toBe(true);
    // c1 was only reachable via s1 -> now orphaned
    expect(survivors.has('c1')).toBe(false);
    // the other branch is unaffected
    expect(survivors.has('s2')).toBe(true);
    expect(survivors.has('c2')).toBe(true);
  });
});

// ── spreadHorizontally ───────────────────────────────────────────────────────

describe('spreadHorizontally', () => {
  it('pushes overlapping nodes apart to at least the minimum gap', () => {
    const g = new MultiGraph();
    g.addNode('a', { x: 0, y: 0 });
    g.addNode('b', { x: 10, y: 0 });
    spreadHorizontally(g, ['a', 'b']);
    const xa = g.getNodeAttribute('a', 'x') as number;
    const xb = g.getNodeAttribute('b', 'x') as number;
    expect(Math.abs(xb - xa)).toBeGreaterThanOrEqual(50);
  });

  it('leaves already well-separated nodes untouched', () => {
    const g = new MultiGraph();
    g.addNode('a', { x: 0, y: 0 });
    g.addNode('b', { x: 500, y: 0 });
    spreadHorizontally(g, ['a', 'b']);
    expect(g.getNodeAttribute('a', 'x')).toBe(0);
    expect(g.getNodeAttribute('b', 'x')).toBe(500);
  });
});

// ── runHubSpokeLayout ────────────────────────────────────────────────────────

describe('runHubSpokeLayout', () => {
  it('gives Company nodes extra mass and runs without throwing', () => {
    const g = new MultiGraph();
    g.addNode('co', { entityType: 'Company', x: 0, y: 0 });
    g.addNode('p', { entityType: 'Contact', x: 10, y: 10 });
    g.addEdge('co', 'p');
    expect(() => runHubSpokeLayout(g, 5)).not.toThrow();
    expect(g.getNodeAttribute('co', 'mass')).toBe(5);
  });

  it('accepts custom force settings', () => {
    const g = new MultiGraph();
    g.addNode('a', { entityType: 'Contact', x: 0, y: 0 });
    g.addNode('b', { entityType: 'Contact', x: 5, y: 5 });
    g.addEdge('a', 'b');
    expect(() =>
      runHubSpokeLayout(g, 3, {
        attraction: 0.001,
        repulsion: 0.2,
        gravity: 0.01,
      })
    ).not.toThrow();
  });
});

// ── runForceLayoutOnVisibleNodes ─────────────────────────────────────────────

describe('runForceLayoutOnVisibleNodes', () => {
  it('returns early when fewer than 2 nodes are visible', () => {
    const g = new MultiGraph();
    g.addNode('a', { hidden: false, x: 5, y: 5, entityType: 'Contact' });
    g.addNode('b', { hidden: true, x: 9, y: 9, entityType: 'Contact' });
    runForceLayoutOnVisibleNodes(g);
    // only 1 visible -> no layout, positions unchanged
    expect(g.getNodeAttribute('a', 'x')).toBe(5);
    expect(g.getNodeAttribute('a', 'y')).toBe(5);
  });

  it('lays out visible nodes and leaves hidden nodes untouched', () => {
    const g = new MultiGraph();
    g.addNode('a', { hidden: false, x: 0, y: 0, entityType: 'Contact' });
    g.addNode('b', { hidden: false, x: 100, y: 0, entityType: 'Company' });
    g.addNode('h', { hidden: true, x: 50, y: 50, entityType: 'Contact' });
    g.addEdge('a', 'b');
    runForceLayoutOnVisibleNodes(g);
    expect(typeof g.getNodeAttribute('a', 'x')).toBe('number');
    expect(Number.isFinite(g.getNodeAttribute('a', 'x') as number)).toBe(true);
    // hidden node was not part of the simulation
    expect(g.getNodeAttribute('h', 'x')).toBe(50);
    expect(g.getNodeAttribute('h', 'y')).toBe(50);
  });
});

// ── detectCommunities ────────────────────────────────────────────────────────

describe('detectCommunities', () => {
  it('marks every node communityId=-1 when there are fewer than 3 nodes', () => {
    const g = new MultiGraph();
    g.addNode('a', {});
    g.addNode('b', {});
    resetCommunityFingerprint();
    detectCommunities(g);
    expect(g.getNodeAttribute('a', 'communityId')).toBe(-1);
    expect(g.getNodeAttribute('b', 'communityId')).toBe(-1);
  });

  it('assigns numeric community ids on a non-trivial graph', () => {
    const g = new MultiGraph();
    ['a', 'b', 'c', 'd'].forEach((id) => g.addNode(id, {}));
    g.addEdge('a', 'b');
    g.addEdge('c', 'd');
    resetCommunityFingerprint();
    detectCommunities(g);
    ['a', 'b', 'c', 'd'].forEach((id) =>
      expect(typeof g.getNodeAttribute(id, 'communityId')).toBe('number')
    );
  });

  it('no-ops when topology is unchanged, recomputes after a fingerprint reset', () => {
    const g = new MultiGraph();
    ['a', 'b', 'c', 'd'].forEach((id) => g.addNode(id, {}));
    g.addEdge('a', 'b');
    g.addEdge('c', 'd');
    resetCommunityFingerprint();
    detectCommunities(g);

    // Tamper, then call again with identical topology -> guarded no-op
    g.setNodeAttribute('a', 'communityId', 999);
    detectCommunities(g);
    expect(g.getNodeAttribute('a', 'communityId')).toBe(999);

    // After reset it recomputes and overwrites the tampered value
    resetCommunityFingerprint();
    detectCommunities(g);
    expect(g.getNodeAttribute('a', 'communityId')).not.toBe(999);
  });
});

// ── markBridges ──────────────────────────────────────────────────────────────

describe('markBridges', () => {
  it('marks all nodes isBridge=false for graphs smaller than 3 nodes', () => {
    const g = new MultiGraph();
    g.addNode('a', {});
    g.addNode('b', {});
    resetBridgeFingerprint();
    markBridges(g);
    expect(g.getNodeAttribute('a', 'isBridge')).toBe(false);
    expect(g.getNodeAttribute('b', 'isBridge')).toBe(false);
  });

  it('assigns a boolean isBridge to every node of a larger graph', () => {
    const g = new MultiGraph();
    ['l1', 'l2', 'bridge', 'r1', 'r2'].forEach((id) => g.addNode(id, {}));
    g.addEdge('l1', 'l2');
    g.addEdge('l1', 'bridge');
    g.addEdge('l2', 'bridge');
    g.addEdge('bridge', 'r1');
    g.addEdge('r1', 'r2');
    g.addEdge('bridge', 'r2');
    resetBridgeFingerprint();
    markBridges(g);
    g.forEachNode((id) =>
      expect(typeof g.getNodeAttribute(id, 'isBridge')).toBe('boolean')
    );
  });

  it('guards against redundant passes until the fingerprint is reset', () => {
    const g = new MultiGraph();
    ['a', 'b', 'c'].forEach((id) => g.addNode(id, {}));
    g.addEdge('a', 'b');
    g.addEdge('b', 'c');
    resetBridgeFingerprint();
    markBridges(g);
    g.setNodeAttribute('a', 'isBridge', 'TAMPERED');
    markBridges(g); // same topology -> no-op
    expect(g.getNodeAttribute('a', 'isBridge')).toBe('TAMPERED');
    resetBridgeFingerprint();
    markBridges(g);
    expect(typeof g.getNodeAttribute('a', 'isBridge')).toBe('boolean');
  });
});

// ── applyDegreeSizing ────────────────────────────────────────────────────────

describe('applyDegreeSizing', () => {
  it('sizes contacts and companies by visible degree, and tags by √(contact count)', () => {
    const g = new MultiGraph();
    g.addNode('contact', { entityType: 'Contact', size: 10 });
    g.addNode('company', { entityType: 'Company', size: 14 });
    g.addNode('tag', { entityType: 'Tag', size: 10 });
    g.addNode('c2', { entityType: 'Contact', size: 10 });
    g.addEdge('contact', 'company', { hidden: false });
    g.addEdge('contact', 'c2', { hidden: false });
    // self-loop is ignored
    g.addEdge('contact', 'contact', { hidden: false });
    applyDegreeSizing(g);
    // contact degree 2 -> 8 + 2*1.5 = 11
    expect(g.getNodeAttribute('contact', 'size')).toBe(11);
    // company degree 1 -> 14 + 1*0.8 = 14.8
    expect(g.getNodeAttribute('company', 'size')).toBeCloseTo(14.8);
    // tag with no tagged_with edge -> hub minimum (Story 61.2)
    expect(g.getNodeAttribute('tag', 'size')).toBe(TAG_HUB_MIN_SIZE);
    // c2 degree 1 -> 8 + 1.5 = 9.5
    expect(g.getNodeAttribute('c2', 'size')).toBe(9.5);
  });

  it('sizes a tag hub from its tagged_with edges to visible contacts (Story 61.2)', () => {
    const g = new MultiGraph();
    g.addNode('tag', { entityType: 'Tag', size: 10 });
    for (let i = 0; i < 4; i++) {
      g.addNode(`c${i}`, { entityType: 'Contact', size: 10, hidden: false });
      g.addEdge('tag', `c${i}`, {
        hidden: false,
        relationType: 'tagged_with',
      });
    }
    // Hidden contacts and non-tagged_with edges do not count toward hub size.
    g.addNode('hiddenContact', {
      entityType: 'Contact',
      size: 10,
      hidden: true,
    });
    g.addEdge('tag', 'hiddenContact', {
      hidden: false,
      relationType: 'tagged_with',
    });
    g.addNode('company', { entityType: 'Company', size: 14 });
    g.addEdge('tag', 'company', { hidden: false, relationType: 'works_at' });

    applyDegreeSizing(g);
    expect(g.getNodeAttribute('tag', 'size')).toBe(computeTagHubSize(4));
  });

  it('ignores hidden edges when counting degree', () => {
    const g = new MultiGraph();
    g.addNode('a', { entityType: 'Contact', size: 10 });
    g.addNode('b', { entityType: 'Contact', size: 10 });
    g.addEdge('a', 'b', { hidden: true });
    applyDegreeSizing(g);
    // no visible edges -> base size 8
    expect(g.getNodeAttribute('a', 'size')).toBe(8);
  });

  it('clamps a high-degree contact to the maximum size', () => {
    const g = new MultiGraph();
    g.addNode('hub', { entityType: 'Contact', size: 10 });
    for (let i = 0; i < 20; i++) {
      g.addNode(`n${i}`, { entityType: 'Contact', size: 10 });
      g.addEdge('hub', `n${i}`, { hidden: false });
    }
    applyDegreeSizing(g);
    // 8 + 20*1.5 = 38 -> clamped to 22
    expect(g.getNodeAttribute('hub', 'size')).toBe(22);
  });
});

// ── computeTagHubSize (Story 61.2) ───────────────────────────────────────────

describe('computeTagHubSize', () => {
  it('returns the minimum for zero, negative and NaN counts', () => {
    expect(computeTagHubSize(0)).toBe(TAG_HUB_MIN_SIZE);
    expect(computeTagHubSize(-3)).toBe(TAG_HUB_MIN_SIZE);
    expect(computeTagHubSize(Number.NaN)).toBe(TAG_HUB_MIN_SIZE);
  });

  it('grows monotonically with √(contact count)', () => {
    const one = computeTagHubSize(1);
    const four = computeTagHubSize(4);
    expect(one).toBeGreaterThan(TAG_HUB_MIN_SIZE);
    expect(four).toBeGreaterThan(one);
    // √4 = 2 × √1 above the base
    expect(four - TAG_HUB_MIN_SIZE).toBeCloseTo(2 * (one - TAG_HUB_MIN_SIZE));
  });

  it('clamps at the maximum for huge tags', () => {
    expect(computeTagHubSize(10_000)).toBe(TAG_HUB_MAX_SIZE);
  });
});

// ── isNodeVisible (DW-126) ────────────────────────────────────────────────────

describe('isNodeVisible', () => {
  function visibilityGraph(): MultiGraph {
    const g = new MultiGraph();
    g.addNode('seed', { entityType: 'Contact', isSeed: true });
    g.addNode('past', { entityType: 'Contact', isSeed: true });
    g.addNode('co', { entityType: 'Company', isSeed: true });
    g.addNode('friend', { entityType: 'Contact' });
    g.addNode('hidden', { entityType: 'Contact', hidden: true });
    g.addEdge('seed', 'co', { relationType: 'works_at', isCurrent: true });
    g.addEdge('past', 'co', { relationType: 'works_at', isCurrent: false });
    g.addEdge('friend', 'seed', { relationType: 'knows' });
    return g;
  }

  it('an unknown node is not visible', () => {
    expect(isNodeVisible(visibilityGraph(), 'nope')).toBe(false);
  });

  it('a declutter-hidden node is not visible', () => {
    expect(isNodeVisible(visibilityGraph(), 'hidden')).toBe(false);
  });

  it('hiding past employment hides a contact whose only edge is former employment', () => {
    const g = visibilityGraph();
    expect(isNodeVisible(g, 'past')).toBe(true);
    expect(isNodeVisible(g, 'past', { showOnlyCurrentEmployment: true })).toBe(
      false
    );
    expect(isNodeVisible(g, 'seed', { showOnlyCurrentEmployment: true })).toBe(
      true
    );
  });

  it('a relation filter hides a non-seed node with no matching edge but never a seed', () => {
    const g = visibilityGraph();
    const opts = { filterByRelationType: ['works_at'] };
    expect(isNodeVisible(g, 'friend', opts)).toBe(false);
    expect(
      isNodeVisible(g, 'friend', { filterByRelationType: ['knows'] })
    ).toBe(true);
    expect(
      isNodeVisible(g, 'seed', { filterByRelationType: ['tagged_with'] })
    ).toBe(true);
  });

  it('the isolate overlay wins: in is visible even when hidden, out is not', () => {
    const g = visibilityGraph();
    g.setNodeAttribute('hidden', 'isolateState', 'in');
    g.setNodeAttribute('seed', 'isolateState', 'out');
    expect(isNodeVisible(g, 'hidden')).toBe(true);
    expect(isNodeVisible(g, 'seed')).toBe(false);
  });

  it('countVisibleNodes is isNodeVisible summed over every node', () => {
    const g = visibilityGraph();
    const opts = {
      filterByRelationType: ['works_at'],
      showOnlyCurrentEmployment: true,
    };
    const expected = g.filterNodes((id) => isNodeVisible(g, id, opts)).length;
    expect(
      countVisibleNodes(
        g,
        opts.filterByRelationType,
        opts.showOnlyCurrentEmployment
      )
    ).toBe(expected);
    expect(expected).toBe(2); // seed + co
  });
});
