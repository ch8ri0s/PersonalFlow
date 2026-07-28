// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for useExpandCollapseGraph helper functions.
 *
 * Validates graph filtering, node counting, and edge counting with
 * realistic data scenarios matching real PersonalFLOW usage patterns.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { MultiGraph } from 'graphology';
import {
  applyMinConnectionsFilter,
  countVisibleNodes,
  countVisibleEdges,
  networkNodeToGraphNode,
  networkEdgeToGraphEdge,
  relationEdgeIsCurrent,
  computeInitialPosition,
  bfsReachableFromSeeds,
  collectExpandedNodeIds,
  spreadHorizontally,
  runLayeredLayout,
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
    expanded: false,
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

  it('counts company-only seed nodes even with a relation-type filter and zero edges (Work Relationships stat)', () => {
    // Mirrors the real Work Relationships topology: only Company seeds, no
    // seed-to-seed works_at edges possible. The Sigma nodeReducer already
    // exempts seed nodes from the "must have a matching edge" rule (they are
    // anchor points); the sidebar node-count stat must agree, or it reports
    // "0 nodes" for a graph that's visibly rendering hundreds of companies.
    const graph = new MultiGraph();
    graph.addNode('nagra', seedAttrs('Company'));
    graph.addNode('logitech', seedAttrs('Company'));
    const seedIds = new Set(['nagra', 'logitech']);
    applyMinConnectionsFilter(graph, seedIds, 2, false, ['works_at']);

    expect(countVisibleNodes(graph, ['works_at'])).toBe(2);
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
});

// ── applyMinConnectionsFilter (Work mode) ───────────────────────────────────

describe('applyMinConnectionsFilter — Work mode (filterByRelationType=[works_at])', () => {
  let graph: MultiGraph;
  let seedIds: Set<string>;

  beforeEach(() => {
    ({ graph, seedIds } = buildRealisticGraph());
  });

  it('minConnections=0 shows all nodes (no filtering)', () => {
    applyMinConnectionsFilter(graph, seedIds, 0, false, ['works_at']);
    expect(countVisibleNodes(graph)).toBe(11);
  });

  it('minConnections=1 shows only nodes with at least 1 works_at edge', () => {
    applyMinConnectionsFilter(graph, seedIds, 1, false, ['works_at']);

    // All contacts have at least 1 works_at → visible
    expect(graph.getNodeAttribute('alice', 'hidden')).toBe(false);
    expect(graph.getNodeAttribute('bob', 'hidden')).toBe(false);
    expect(graph.getNodeAttribute('charlie', 'hidden')).toBe(false);
    expect(graph.getNodeAttribute('margot', 'hidden')).toBe(false);
    expect(graph.getNodeAttribute('dave', 'hidden')).toBe(false);
    expect(graph.getNodeAttribute('eve', 'hidden')).toBe(false);

    // Companies: NAGRA (3 works_at), Logitech (2), Acme (2) → all visible
    expect(graph.getNodeAttribute('nagra', 'hidden')).toBe(false);
    expect(graph.getNodeAttribute('logitech', 'hidden')).toBe(false);
    expect(graph.getNodeAttribute('acme', 'hidden')).toBe(false);

    // Tags: no works_at edges → hidden
    expect(graph.getNodeAttribute('vip', 'hidden')).toBe(true);
    expect(graph.getNodeAttribute('tech', 'hidden')).toBe(true);
  });

  it('minConnections=2 shows only nodes with 2+ works_at neighbors', () => {
    applyMinConnectionsFilter(graph, seedIds, 2, false, ['works_at']);

    // Contacts with 1 works_at edge → hidden
    expect(graph.getNodeAttribute('alice', 'hidden')).toBe(true);
    expect(graph.getNodeAttribute('bob', 'hidden')).toBe(true);
    expect(graph.getNodeAttribute('charlie', 'hidden')).toBe(true);
    expect(graph.getNodeAttribute('dave', 'hidden')).toBe(true);
    expect(graph.getNodeAttribute('eve', 'hidden')).toBe(true);

    // Margot: 2 works_at edges (NAGRA + Logitech) → VISIBLE
    expect(graph.getNodeAttribute('margot', 'hidden')).toBe(false);

    // NAGRA: 3 works_at neighbors (Alice, Charlie, Margot) → VISIBLE
    expect(graph.getNodeAttribute('nagra', 'hidden')).toBe(false);

    // Logitech: 2 works_at neighbors (Bob, Margot) → VISIBLE
    expect(graph.getNodeAttribute('logitech', 'hidden')).toBe(false);

    // Acme: 2 works_at neighbors (Dave, Eve) → VISIBLE
    expect(graph.getNodeAttribute('acme', 'hidden')).toBe(false);

    // Tags: 0 works_at edges → hidden
    expect(graph.getNodeAttribute('vip', 'hidden')).toBe(true);
    expect(graph.getNodeAttribute('tech', 'hidden')).toBe(true);
  });

  it('minConnections=3 shows only nodes with 3+ works_at neighbors', () => {
    applyMinConnectionsFilter(graph, seedIds, 3, false, ['works_at']);

    // Only NAGRA has 3 works_at neighbors
    expect(graph.getNodeAttribute('nagra', 'hidden')).toBe(false);

    // Logitech and Acme have 2 → hidden
    expect(graph.getNodeAttribute('logitech', 'hidden')).toBe(true);
    expect(graph.getNodeAttribute('acme', 'hidden')).toBe(true);

    // No contact has 3+ works_at edges → all hidden
    expect(graph.getNodeAttribute('alice', 'hidden')).toBe(true);
    expect(graph.getNodeAttribute('margot', 'hidden')).toBe(true);
  });

  it('visible node/edge counts match after filtering with minConnections=2', () => {
    applyMinConnectionsFilter(graph, seedIds, 2, false, ['works_at']);

    // Visible nodes: Margot + NAGRA + Logitech + Acme = 4
    expect(countVisibleNodes(graph)).toBe(4);

    // Visible works_at edges: only those where both endpoints are visible
    // Margot→NAGRA, Margot→Logitech are both-visible pairs = 2 edges
    // Alice→NAGRA, Charlie→NAGRA, Bob→Logitech, Dave→Acme, Eve→Acme: one endpoint hidden
    const worksAtCount = countVisibleEdges(graph, ['works_at']);
    expect(worksAtCount).toBe(2);
  });
});

// ── applyMinConnectionsFilter (Without relation type filter — ALL mode) ─────

describe('applyMinConnectionsFilter — All mode (no filterByRelationType)', () => {
  let graph: MultiGraph;
  let seedIds: Set<string>;

  beforeEach(() => {
    ({ graph, seedIds } = buildRealisticGraph());
  });

  it('minConnections=2 counts ALL edge types for neighbor threshold', () => {
    // Without filter, all edge types count
    applyMinConnectionsFilter(graph, seedIds, 2, false);

    // Eve: works_at Acme + knows Alice = 2 neighbors → VISIBLE
    expect(graph.getNodeAttribute('eve', 'hidden')).toBe(false);

    // Alice: works_at NAGRA + knows Eve + tagged_with VIP = 3 neighbors → VISIBLE
    expect(graph.getNodeAttribute('alice', 'hidden')).toBe(false);

    // Bob: works_at Logitech + tagged_with Tech = 2 neighbors → VISIBLE
    expect(graph.getNodeAttribute('bob', 'hidden')).toBe(false);

    // Margot: works_at NAGRA + works_at Logitech + tagged_with VIP = 3 → VISIBLE
    expect(graph.getNodeAttribute('margot', 'hidden')).toBe(false);

    // Charlie: works_at NAGRA = 1 neighbor → HIDDEN
    expect(graph.getNodeAttribute('charlie', 'hidden')).toBe(true);

    // Dave: works_at Acme = 1 neighbor → HIDDEN
    expect(graph.getNodeAttribute('dave', 'hidden')).toBe(true);
  });

  it('demonstrates the bug fix: Eve has 2 neighbors in All mode but only 1 in Work mode', () => {
    // In Work mode (filter=[works_at]), Eve has 1 works_at neighbor → hidden with min=2
    applyMinConnectionsFilter(graph, seedIds, 2, false, ['works_at']);
    expect(graph.getNodeAttribute('eve', 'hidden')).toBe(true);

    // Reset hidden flags
    graph.forEachNode((id) => graph.setNodeAttribute(id, 'hidden', false));

    // In All mode (no filter), Eve has 2 neighbors (Acme + Alice) → visible with min=2
    applyMinConnectionsFilter(graph, seedIds, 2, false);
    expect(graph.getNodeAttribute('eve', 'hidden')).toBe(false);
  });
});

// ── applyMinConnectionsFilter (Company-only seed set — real Work Relationships
//    view mode topology, see useGraphSeed.ts workRelationships branch) ──────

describe('applyMinConnectionsFilter — Company-only seed set (Work Relationships view mode)', () => {
  /** Mirrors useGraphSeed's workRelationships mode: only Company nodes are
   * seeded, with zero edges (works_at is Contact→Company, and Contacts are
   * not seeded — they only appear once a Company node is expanded). */
  function buildCompanyOnlySeedGraph(): {
    graph: MultiGraph;
    seedIds: Set<string>;
  } {
    const graph = new MultiGraph();
    graph.addNode('nagra', seedAttrs('Company'));
    graph.addNode('logitech', seedAttrs('Company'));
    graph.addNode('acme', seedAttrs('Company'));
    const seedIds = new Set(['nagra', 'logitech', 'acme']);
    return { graph, seedIds };
  }

  it('keeps every seeded Company visible — no seed-to-seed works_at edge is ever possible', () => {
    const { graph, seedIds } = buildCompanyOnlySeedGraph();

    // Default Work Relationships min-connections (2) must not blank the view:
    // Contacts (the other side of every works_at edge) aren't seeded, so the
    // seed-to-seed connection count for every Company is structurally always
    // 0 — gating on it would hide every node regardless of real data.
    applyMinConnectionsFilter(graph, seedIds, 2, false, ['works_at']);

    expect(graph.getNodeAttribute('nagra', 'hidden')).toBe(false);
    expect(graph.getNodeAttribute('logitech', 'hidden')).toBe(false);
    expect(graph.getNodeAttribute('acme', 'hidden')).toBe(false);
    expect(countVisibleNodes(graph)).toBe(3);
  });

  it('still gates a mixed seed set (Contact present) exactly as before', () => {
    // Sanity check the fix is scoped to company-only seeding — as soon as a
    // single Contact is among the seeds (e.g. legend-narrowed All mode),
    // the existing seed-to-seed gating must keep applying unchanged.
    const { graph, seedIds } = buildCompanyOnlySeedGraph();
    graph.addNode('alice', seedAttrs('Contact'));
    seedIds.add('alice');
    graph.addEdge('alice', 'nagra', {
      relationType: 'works_at',
      hidden: false,
    });

    applyMinConnectionsFilter(graph, seedIds, 2, false, ['works_at']);

    // Alice↔NAGRA is the only edge — 1 connection each, below min=2 → hidden
    expect(graph.getNodeAttribute('alice', 'hidden')).toBe(true);
    expect(graph.getNodeAttribute('nagra', 'hidden')).toBe(true);
    // Logitech/Acme have 0 connections → hidden too
    expect(graph.getNodeAttribute('logitech', 'hidden')).toBe(true);
    expect(graph.getNodeAttribute('acme', 'hidden')).toBe(true);
  });
});

// ── applyMinConnectionsFilter (Tag mode) ────────────────────────────────────

describe('applyMinConnectionsFilter — Tag mode', () => {
  let graph: MultiGraph;
  let seedIds: Set<string>;

  beforeEach(() => {
    ({ graph, seedIds } = buildRealisticGraph());
  });

  it('minConnections=1 shows tags with at least 1 tagged contact', () => {
    applyMinConnectionsFilter(graph, seedIds, 1, true);

    // VIP: tagged_with Alice + Margot = 2 contacts → visible
    expect(graph.getNodeAttribute('vip', 'hidden')).toBe(false);
    // Tech: tagged_with Bob = 1 contact → visible
    expect(graph.getNodeAttribute('tech', 'hidden')).toBe(false);

    // Alice: connected to VIP (visible tag) → visible
    expect(graph.getNodeAttribute('alice', 'hidden')).toBe(false);
    // Margot: connected to VIP (visible tag) → visible
    expect(graph.getNodeAttribute('margot', 'hidden')).toBe(false);
    // Bob: connected to Tech (visible tag) → visible
    expect(graph.getNodeAttribute('bob', 'hidden')).toBe(false);

    // Charlie, Dave, Eve: no tagged_with edges → hidden
    expect(graph.getNodeAttribute('charlie', 'hidden')).toBe(true);
    expect(graph.getNodeAttribute('dave', 'hidden')).toBe(true);
    expect(graph.getNodeAttribute('eve', 'hidden')).toBe(true);
  });

  it('minConnections=2 shows only tags with 2+ tagged contacts', () => {
    applyMinConnectionsFilter(graph, seedIds, 2, true);

    // VIP: 2 tagged contacts → visible
    expect(graph.getNodeAttribute('vip', 'hidden')).toBe(false);
    // Tech: 1 tagged contact → hidden
    expect(graph.getNodeAttribute('tech', 'hidden')).toBe(true);

    // Only contacts linked to VIP are visible
    expect(graph.getNodeAttribute('alice', 'hidden')).toBe(false);
    expect(graph.getNodeAttribute('margot', 'hidden')).toBe(false);
    // Bob linked only to Tech (hidden) → hidden
    expect(graph.getNodeAttribute('bob', 'hidden')).toBe(true);
  });

  it('hides all companies in tag mode (avoids camera-extent corruption)', () => {
    applyMinConnectionsFilter(graph, seedIds, 2, true);

    // Companies have no tagged_with edges and sit in the bottom Y-band. Keeping
    // any of them graphology-visible corrupts graphExtent() and zooms the camera
    // away from the tag/contact bands (see applyMinConnectionsFilter Step 3), so
    // every company is hidden in tag mode regardless of contact visibility.
    expect(graph.getNodeAttribute('nagra', 'hidden')).toBe(true);
    expect(graph.getNodeAttribute('logitech', 'hidden')).toBe(true);
    expect(graph.getNodeAttribute('acme', 'hidden')).toBe(true);
  });
});

// ── Large scale scenario ────────────────────────────────────────────────────

describe('applyMinConnectionsFilter — Large scale (simulating user DB)', () => {
  it('with 500 contacts, most with 1 works_at, only multi-employer contacts pass min=2', () => {
    const graph = new MultiGraph();
    const seedIds = new Set<string>();

    // Create 10 companies
    for (let c = 0; c < 10; c++) {
      const companyId = `company-${c}`;
      graph.addNode(companyId, seedAttrs('Company'));
      seedIds.add(companyId);
    }

    // Create 500 contacts — each works_at exactly 1 company
    for (let i = 0; i < 500; i++) {
      const contactId = `contact-${i}`;
      const companyId = `company-${i % 10}`;
      graph.addNode(contactId, seedAttrs('Contact'));
      seedIds.add(contactId);
      graph.addEdge(contactId, companyId, {
        relationType: 'works_at',
        hidden: false,
      });
    }

    // Add 3 contacts with 2 works_at links (multi-employer)
    for (let j = 0; j < 3; j++) {
      const contactId = `multi-employer-${j}`;
      graph.addNode(contactId, seedAttrs('Contact'));
      seedIds.add(contactId);
      graph.addEdge(contactId, `company-${j}`, {
        relationType: 'works_at',
        hidden: false,
      });
      graph.addEdge(contactId, `company-${j + 1}`, {
        relationType: 'works_at',
        hidden: false,
      });
    }

    // Also sprinkle some knows/tagged_with edges that should NOT inflate counts
    for (let k = 0; k < 100; k++) {
      const from = `contact-${k}`;
      const to = `contact-${k + 1}`;
      graph.addEdge(from, to, { relationType: 'knows', hidden: false });
    }

    // Verify baseline
    expect(graph.order).toBe(513); // 10 companies + 500 contacts + 3 multi-employers
    expect(countVisibleNodes(graph)).toBe(513);

    // Apply filter: min 2 works_at connections
    applyMinConnectionsFilter(graph, seedIds, 2, false, ['works_at']);

    // Visible contacts: only the 3 multi-employer contacts
    let visibleContacts = 0;
    graph.forEachNode((id, attrs) => {
      if (attrs.entityType === 'Contact' && !attrs.hidden) visibleContacts++;
    });
    expect(visibleContacts).toBe(3);

    // Visible companies: those with 50+ single-employer contacts count as having
    // many works_at neighbors. Each company has ~50 contacts (500/10).
    // company-0 through company-9 each have 50 works_at neighbors → all pass min=2
    let visibleCompanies = 0;
    graph.forEachNode((id, attrs) => {
      if (attrs.entityType === 'Company' && !attrs.hidden) visibleCompanies++;
    });
    expect(visibleCompanies).toBe(10);

    // Total visible = 3 contacts + 10 companies = 13
    expect(countVisibleNodes(graph)).toBe(13);

    // Without the fix (counting all edge types), the 100 knows edges would inflate
    // contact neighbor counts, making ~100 contacts with 2+ total connections visible.
  });

  it('confirms knows edges inflate count without relation type filter', () => {
    const graph = new MultiGraph();
    const seedIds = new Set<string>();

    // 2 companies
    graph.addNode('compA', seedAttrs('Company'));
    graph.addNode('compB', seedAttrs('Company'));
    seedIds.add('compA');
    seedIds.add('compB');

    // 10 contacts, each works_at compA (1 work link only)
    for (let i = 0; i < 10; i++) {
      const id = `c-${i}`;
      graph.addNode(id, seedAttrs('Contact'));
      seedIds.add(id);
      graph.addEdge(id, 'compA', { relationType: 'works_at', hidden: false });
    }

    // Add knows edge between c-0 and c-1
    graph.addEdge('c-0', 'c-1', { relationType: 'knows', hidden: false });

    // With works_at filter: c-0 has 1 works_at neighbor → hidden at min=2
    applyMinConnectionsFilter(graph, seedIds, 2, false, ['works_at']);
    expect(graph.getNodeAttribute('c-0', 'hidden')).toBe(true);

    // Reset
    graph.forEachNode((id) => graph.setNodeAttribute(id, 'hidden', false));

    // Without filter: c-0 has 2 neighbors (compA + c-1) → visible at min=2
    // This was the bug — knows inflated the count in work mode
    applyMinConnectionsFilter(graph, seedIds, 2, false);
    expect(graph.getNodeAttribute('c-0', 'hidden')).toBe(false);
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

// ── collectExpandedNodeIds ───────────────────────────────────────────────────

describe('collectExpandedNodeIds', () => {
  it('returns the ids of nodes flagged expanded', () => {
    const g = new MultiGraph();
    g.addNode('a', { expanded: true });
    g.addNode('b', { expanded: false });
    g.addNode('c', { expanded: true });
    expect(collectExpandedNodeIds(g)).toEqual(new Set(['a', 'c']));
  });

  it('returns an empty set when nothing is expanded', () => {
    const g = new MultiGraph();
    g.addNode('a', { expanded: false });
    expect(collectExpandedNodeIds(g).size).toBe(0);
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

// ── runLayeredLayout ─────────────────────────────────────────────────────────

describe('runLayeredLayout', () => {
  it('assigns Tag to the top band, Contact to the middle, Company to the bottom', () => {
    const g = new MultiGraph();
    g.addNode('t1', { entityType: 'Tag', hidden: false, x: 0, y: 0 });
    g.addNode('c1', { entityType: 'Contact', hidden: false, x: 0, y: 0 });
    g.addNode('co1', { entityType: 'Company', hidden: false, x: 0, y: 0 });
    runLayeredLayout(g);
    expect(g.getNodeAttribute('t1', 'y')).toBeGreaterThan(0);
    expect(g.getNodeAttribute('c1', 'y')).toBe(0);
    expect(g.getNodeAttribute('co1', 'y')).toBeLessThan(0);
  });

  it('centers a single-node band at x=0 and spreads multi-node bands symmetrically', () => {
    const g = new MultiGraph();
    g.addNode('t1', { entityType: 'Tag', hidden: false, x: 0, y: 0 });
    g.addNode('c1', { entityType: 'Contact', hidden: false, x: 0, y: 0 });
    g.addNode('c2', { entityType: 'Contact', hidden: false, x: 0, y: 0 });
    runLayeredLayout(g);
    expect(g.getNodeAttribute('t1', 'x')).toBe(0);
    // two contacts: gap = 150, totalWidth = 150, startX = -75
    expect(g.getNodeAttribute('c1', 'x')).toBe(-75);
    expect(g.getNodeAttribute('c2', 'x')).toBe(75);
  });

  it('routes unknown entity types into the Contact band', () => {
    const g = new MultiGraph();
    g.addNode('weird', {
      entityType: 'Mystery',
      hidden: false,
      x: 999,
      y: 999,
    });
    runLayeredLayout(g);
    // unknown band Y defaults to 0 (Contact band)
    expect(g.getNodeAttribute('weird', 'y')).toBe(0);
    // and it was repositioned on X (single node -> 0)
    expect(g.getNodeAttribute('weird', 'x')).toBe(0);
  });

  it('parks hidden nodes at the origin instead of laying them into bands', () => {
    // Hidden nodes must not keep stale far-flung positions: they would
    // inflate the camera extent so the visible bands compress below
    // minCameraRatio and could never be zoomed apart.
    const g = new MultiGraph();
    g.addNode('hid', { entityType: 'Tag', hidden: true, x: 42, y: 42 });
    runLayeredLayout(g);
    expect(g.getNodeAttribute('hid', 'x')).toBe(0);
    expect(g.getNodeAttribute('hid', 'y')).toBe(0);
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
