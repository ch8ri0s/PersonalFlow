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
