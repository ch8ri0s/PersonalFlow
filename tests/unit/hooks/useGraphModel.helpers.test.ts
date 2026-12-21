// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for the pure useGraphModel helper functions — the
 * general-purpose suite for `useGraphModel.helpers.ts`. Topic suites
 * (carryOver, chunkedLayout, nodeVisibilityParity, sigmaNodeReducerHelpers,
 * useClearHiddenFocus) also import the module for their narrower concerns.
 *
 * Covers applyDeclutterPolicy (the per-mode declutter policy that decides
 * which hubs and nodes stay visible), the visibility predicate and visible
 * node/edge counters (checked against a realistic CRM-shaped graph), the
 * isolate overlay, relation currency, ForceAtlas2 tuning and layout, community
 * and bridge detection, and degree / tag-hub sizing.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MultiGraph } from 'graphology';
import forceAtlas2 from 'graphology-layout-forceatlas2';
import {
  applyDeclutterPolicy,
  countVisibleNodes,
  countVisibleEdges,
  buildForceAtlas2Settings,
  computeForceAtlas2IterationBudget,
  FORCE_ATLAS2_BARNES_HUT_THRESHOLD,
  isHiddenUnderIsolate,
  markIsolate,
  clearIsolate,
  isNodeVisible,
  relationEdgeIsCurrent,
  runForceLayoutOnVisibleNodes,
  detectCommunities,
  resetCommunityFingerprint,
  markBridges,
  resetBridgeFingerprint,
  applyDegreeSizing,
  computeTagHubSize,
  TAG_HUB_MIN_SIZE,
  TAG_HUB_MAX_SIZE,
  COMPANY_MASS,
} from '../../../src/renderer/src/hooks/domain/useGraphModel.helpers';
import { summarizeDeclutterSurvivors } from '../../../src/renderer/src/hooks/domain/graphDeclutterPolicy';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeGraph() {
  return new MultiGraph();
}

function addNode(
  g: MultiGraph,
  id: string,
  entityType: string,
  isSeed = true,
  hidden = false
) {
  g.addNode(id, { entityType, isSeed, hidden, x: 0, y: 0, size: 10 });
}

function addEdge(
  g: MultiGraph,
  from: string,
  to: string,
  relationType: string
) {
  g.addEdge(from, to, { relationType, hidden: false });
}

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
function buildRealisticGraph(): { graph: MultiGraph } {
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

  return { graph };
}

// ── applyDeclutterPolicy (Story 61.5: per-mode declutter policy) ──────────────
//
// Story 61.5 replaced the configurable `minConnections` scalar with a fixed
// per-mode policy (`graphDeclutterPolicy.ts`): Tag-mode hubs need >= 1 distinct
// contact (relaxed from 2), Company-mode hubs are never pruned. The signature also
// changed shape — the 3rd positional arg is now `mode: GraphNodeMode`, and the
// 4th is `isFocusedNetwork` (an early-return bypass), not the old `isTagMode`.

describe('applyDeclutterPolicy — tag mode (tagLinked)', () => {
  let g: MultiGraph;
  let seedIdSet: Set<string>;

  beforeEach(() => {
    g = makeGraph();
    // 3 tags, 4 contacts, 2 companies
    addNode(g, 'tag-vip', 'Tag');
    addNode(g, 'tag-lead', 'Tag');
    addNode(g, 'tag-empty', 'Tag'); // no contacts

    addNode(g, 'c1', 'Contact');
    addNode(g, 'c2', 'Contact');
    addNode(g, 'c3', 'Contact');
    addNode(g, 'c4', 'Contact'); // not tagged

    addNode(g, 'co1', 'Company');
    addNode(g, 'co2', 'Company'); // no contacts

    // tagged_with edges: Contact → Tag
    addEdge(g, 'c1', 'tag-vip', 'tagged_with');
    addEdge(g, 'c2', 'tag-vip', 'tagged_with');
    addEdge(g, 'c3', 'tag-lead', 'tagged_with');

    // works_at edges — irrelevant in tag mode, present to prove they're ignored.
    addEdge(g, 'c1', 'co1', 'works_at');
    addEdge(g, 'c2', 'co1', 'works_at');
    addEdge(g, 'c3', 'co1', 'works_at');

    seedIdSet = new Set([
      'tag-vip',
      'tag-lead',
      'tag-empty',
      'c1',
      'c2',
      'c3',
      'c4',
      'co1',
      'co2',
    ]);
  });

  it('shows tags with >= 1 distinct contact, hides tags with none', () => {
    applyDeclutterPolicy(g, seedIdSet, 'tagLinked');

    expect(g.getNodeAttribute('tag-vip', 'hidden')).toBe(false); // 2 contacts
    expect(g.getNodeAttribute('tag-lead', 'hidden')).toBe(false); // 1 contact
    expect(g.getNodeAttribute('tag-empty', 'hidden')).toBe(true); // 0 contacts
  });

  it('shows contacts connected to a surviving tag, hides the rest', () => {
    applyDeclutterPolicy(g, seedIdSet, 'tagLinked');

    // c1, c2 connect to tag-vip (survives) → shown.
    expect(g.getNodeAttribute('c1', 'hidden')).toBe(false);
    expect(g.getNodeAttribute('c2', 'hidden')).toBe(false);
    // c3 connects to tag-lead, which now survives at threshold 1 → shown.
    expect(g.getNodeAttribute('c3', 'hidden')).toBe(false);
    // c4 has no tagged_with edge at all → hidden.
    expect(g.getNodeAttribute('c4', 'hidden')).toBe(true);
  });

  it('companies are always hidden in tag mode — off-topology, not a threshold result', () => {
    applyDeclutterPolicy(g, seedIdSet, 'tagLinked');

    expect(g.getNodeAttribute('co1', 'hidden')).toBe(true);
    expect(g.getNodeAttribute('co2', 'hidden')).toBe(true);
  });

  it('overall visible count matches the survivors: 2 tags + 3 contacts', () => {
    applyDeclutterPolicy(g, seedIdSet, 'tagLinked');
    // tag-vip + tag-lead + c1 + c2 + c3 = 5 visible (tag-empty, c4, both
    // companies stay hidden).
    expect(countVisibleNodes(g)).toBe(5);
  });

  it('isFocusedNetwork=true bypasses the filter entirely — nothing is hidden', () => {
    applyDeclutterPolicy(g, seedIdSet, 'tagLinked', true);

    expect(countVisibleNodes(g)).toBe(9); // all 9 seeds still visible
    expect(g.getNodeAttribute('tag-empty', 'hidden')).toBe(false);
    expect(g.getNodeAttribute('co1', 'hidden')).toBe(false);
  });
});

describe('applyDeclutterPolicy — company mode (workRelationships)', () => {
  let g: MultiGraph;
  let seedIdSet: Set<string>;

  beforeEach(() => {
    g = makeGraph();
    addNode(g, 'co1', 'Company'); // 2 current employees
    addNode(g, 'co2', 'Company'); // 0 employees — must still survive (never-prune)
    addNode(g, 'c1', 'Contact');
    addNode(g, 'c2', 'Contact');
    addNode(g, 'c3', 'Contact'); // no works_at edge at all
    addNode(g, 'tag1', 'Tag'); // off-topology in Company mode

    addEdge(g, 'c1', 'co1', 'works_at');
    addEdge(g, 'c2', 'co1', 'works_at');
    addEdge(g, 'c3', 'tag1', 'tagged_with'); // irrelevant relation type, ignored

    seedIdSet = new Set(['co1', 'co2', 'c1', 'c2', 'c3', 'tag1']);
  });

  it('never prunes companies, even with zero employees (hubMinContacts: null)', () => {
    applyDeclutterPolicy(g, seedIdSet, 'workRelationships');

    expect(g.getNodeAttribute('co1', 'hidden')).toBe(false);
    expect(g.getNodeAttribute('co2', 'hidden')).toBe(false);
  });

  it('shows every contact, with or without a works_at edge (Story 90.8)', () => {
    applyDeclutterPolicy(g, seedIdSet, 'workRelationships');

    expect(g.getNodeAttribute('c1', 'hidden')).toBe(false);
    expect(g.getNodeAttribute('c2', 'hidden')).toBe(false);
    expect(g.getNodeAttribute('c3', 'hidden')).toBe(false); // no works_at edge
  });

  it('draws isolated contacts when no company exists (Story 90.8)', () => {
    const iso = makeGraph();
    addNode(iso, 'a', 'Contact');
    addNode(iso, 'b', 'Contact');
    // A previous pass may have hidden them; the policy must un-hide.
    iso.setNodeAttribute('b', 'hidden', true);

    applyDeclutterPolicy(iso, new Set(['a', 'b']), 'workRelationships');

    expect(iso.getNodeAttribute('a', 'hidden')).toBe(false);
    expect(iso.getNodeAttribute('b', 'hidden')).toBe(false);
    expect(summarizeDeclutterSurvivors(iso, 'workRelationships')).toEqual({
      hubSurvivorCount: 0,
      contactSurvivorCount: 2,
    });
  });

  it('tags are always hidden in Company mode — off-topology', () => {
    applyDeclutterPolicy(g, seedIdSet, 'workRelationships');

    expect(g.getNodeAttribute('tag1', 'hidden')).toBe(true);
  });

  it('isFocusedNetwork=true bypasses the filter entirely — nothing is hidden', () => {
    applyDeclutterPolicy(g, seedIdSet, 'workRelationships', true);

    expect(countVisibleNodes(g)).toBe(6); // all 6 seeds still visible
    expect(g.getNodeAttribute('c3', 'hidden')).toBe(false);
    expect(g.getNodeAttribute('tag1', 'hidden')).toBe(false);
  });
});

// ── countVisibleNodes / countVisibleEdges ─────────────────────────────────────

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

describe('countVisibleEdges', () => {
  it('counts all edges when no filter is applied', () => {
    const { graph } = buildRealisticGraph();
    // 7 works_at + 1 knows + 3 tagged_with = 11
    expect(countVisibleEdges(graph)).toBe(11);
  });

  it('does not count an edge to a hidden endpoint', () => {
    const { graph } = buildRealisticGraph();
    graph.setNodeAttribute('vip', 'hidden', true);
    // alice-vip and margot-vip drop out; the 9 other edges still count.
    expect(countVisibleEdges(graph)).toBe(9);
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

// ── showOnlyCurrentEmployment ("show past employment" toggle, Story 61.1 AC6) ──

describe('countVisibleNodes / countVisibleEdges — showOnlyCurrentEmployment', () => {
  function addWorksAtEdge(
    g: MultiGraph,
    from: string,
    to: string,
    isCurrent: boolean
  ) {
    g.addEdge(from, to, {
      relationType: 'works_at',
      isCurrent,
      hidden: false,
    });
  }

  it('excludes a contact whose only edge is former employment', () => {
    const g = makeGraph();
    addNode(g, 'c1', 'Contact');
    addNode(g, 'co1', 'Company');
    addWorksAtEdge(g, 'c1', 'co1', false);

    expect(countVisibleNodes(g, undefined, true)).toBe(1); // co1 only
    expect(countVisibleNodes(g, undefined, false)).toBe(2); // unaffected
  });

  it('keeps a contact visible when it has another edge besides former employment', () => {
    const g = makeGraph();
    addNode(g, 'c1', 'Contact');
    addNode(g, 'c2', 'Contact');
    addNode(g, 'co1', 'Company');
    addWorksAtEdge(g, 'c1', 'co1', false);
    g.addEdge('c1', 'c2', { relationType: 'reports_to', hidden: false });

    expect(countVisibleNodes(g, undefined, true)).toBe(3);
  });

  it('does not exclude Company nodes even with only former-employment edges', () => {
    const g = makeGraph();
    addNode(g, 'c1', 'Contact');
    addNode(g, 'co1', 'Company');
    addWorksAtEdge(g, 'c1', 'co1', false);

    // co1 stays visible — Company mode never prunes companies (FR-NG11).
    expect(countVisibleNodes(g, undefined, true)).toBe(1);
    expect(g.getNodeAttribute('co1', 'hidden')).toBe(false);
  });

  it('does not count a former-employment edge as visible', () => {
    const g = makeGraph();
    addNode(g, 'c1', 'Contact');
    addNode(g, 'co1', 'Company');
    addWorksAtEdge(g, 'c1', 'co1', false);

    expect(countVisibleEdges(g, undefined, true)).toBe(0);
    expect(countVisibleEdges(g, undefined, false)).toBe(1);
  });

  it('still counts a current works_at edge as visible', () => {
    const g = makeGraph();
    addNode(g, 'c1', 'Contact');
    addNode(g, 'co1', 'Company');
    addWorksAtEdge(g, 'c1', 'co1', true);

    expect(countVisibleEdges(g, undefined, true)).toBe(1);
  });
});

// ── ForceAtlas2 tuning (Story 61.1, AC7) ──────────────────────────────────────

describe('buildForceAtlas2Settings', () => {
  it('enables LinLog mode for the bipartite contact/company topology', () => {
    expect(buildForceAtlas2Settings(100).linLogMode).toBe(true);
  });

  it('enables Barnes-Hut only above the ~2k threshold', () => {
    expect(
      buildForceAtlas2Settings(FORCE_ATLAS2_BARNES_HUT_THRESHOLD)
        .barnesHutOptimize
    ).toBe(false);
    expect(
      buildForceAtlas2Settings(FORCE_ATLAS2_BARNES_HUT_THRESHOLD + 1)
        .barnesHutOptimize
    ).toBe(true);
  });

  it('scales scalingRatio with node count', () => {
    expect(buildForceAtlas2Settings(50).scalingRatio).toBe(10);
    expect(buildForceAtlas2Settings(200).scalingRatio).toBe(15);
    expect(buildForceAtlas2Settings(1000).scalingRatio).toBe(20);
  });
});

describe('computeForceAtlas2IterationBudget', () => {
  it('uses the higher iteration tier above 2000 nodes (FR-NG10)', () => {
    expect(computeForceAtlas2IterationBudget(2001)).toBe(100);
    expect(computeForceAtlas2IterationBudget(2000)).toBe(50);
    expect(computeForceAtlas2IterationBudget(10)).toBe(50);
  });

  it('gives Tag mode a longer budget than Company mode (Story 61.2)', () => {
    expect(computeForceAtlas2IterationBudget(10, 'tagLinked')).toBeGreaterThan(
      computeForceAtlas2IterationBudget(10, 'workRelationships')
    );
    expect(
      computeForceAtlas2IterationBudget(5000, 'tagLinked')
    ).toBeGreaterThan(
      computeForceAtlas2IterationBudget(5000, 'workRelationships')
    );
  });
});

// ── Per-mode ForceAtlas2 tuning (Story 61.2) ─────────────────────────────────

describe('buildForceAtlas2Settings — per-mode tuning', () => {
  it('defaults to Company-mode tuning when no mode is given', () => {
    expect(buildForceAtlas2Settings(100)).toEqual(
      buildForceAtlas2Settings(100, 'workRelationships')
    );
  });

  it('pulls tag hubs harder and spreads their spokes wider', () => {
    const company = buildForceAtlas2Settings(1000, 'workRelationships');
    const tag = buildForceAtlas2Settings(1000, 'tagLinked');
    expect(tag.gravity).toBeGreaterThan(company.gravity);
    expect(tag.scalingRatio).toBeGreaterThan(company.scalingRatio);
    // Structural settings stay shared across both modes.
    expect(tag.linLogMode).toBe(company.linLogMode);
    expect(tag.barnesHutOptimize).toBe(company.barnesHutOptimize);
  });
});

// ── isHiddenUnderIsolate (Story: click-to-isolate) ──────────────────────────────

describe('isHiddenUnderIsolate', () => {
  it("'in' forces visible, overriding declutter hidden", () => {
    expect(isHiddenUnderIsolate('in', true)).toBe(false);
    expect(isHiddenUnderIsolate('in', false)).toBe(false);
  });
  it("'out' forces hidden, overriding declutter visible", () => {
    expect(isHiddenUnderIsolate('out', false)).toBe(true);
    expect(isHiddenUnderIsolate('out', true)).toBe(true);
  });
  it('absent isolate state defers to the declutter hidden flag', () => {
    expect(isHiddenUnderIsolate(null, true)).toBe(true);
    expect(isHiddenUnderIsolate(undefined, false)).toBe(false);
  });
});

// ── markIsolate / clearIsolate (Story: click-to-isolate, Task 2) ──────────────

describe('markIsolate / clearIsolate', () => {
  function g3() {
    const g = new MultiGraph();
    addNode(g, 'a', 'Contact');
    addNode(g, 'b', 'Company');
    addNode(g, 'c', 'Contact');
    addNode(g, 'far', 'Contact'); // no edge to 'a'
    addEdge(g, 'a', 'b', 'works_at');
    addEdge(g, 'a', 'c', 'knows');
    return g;
  }

  it("marks the node and its 1-hop neighbors 'in', everything else 'out'", () => {
    const g = g3();
    markIsolate(g, 'a');
    expect(g.getNodeAttribute('a', 'isolateState')).toBe('in');
    expect(g.getNodeAttribute('b', 'isolateState')).toBe('in');
    expect(g.getNodeAttribute('c', 'isolateState')).toBe('in');
    expect(g.getNodeAttribute('far', 'isolateState')).toBe('out');
  });

  it('re-isolating around a different node recomputes from scratch', () => {
    const g = g3();
    markIsolate(g, 'a');
    markIsolate(g, 'far'); // far has no neighbors
    expect(g.getNodeAttribute('far', 'isolateState')).toBe('in');
    expect(g.getNodeAttribute('a', 'isolateState')).toBe('out');
    expect(g.getNodeAttribute('b', 'isolateState')).toBe('out');
  });

  it('clearIsolate resets every node to null', () => {
    const g = g3();
    markIsolate(g, 'a');
    clearIsolate(g);
    expect(g.getNodeAttribute('a', 'isolateState')).toBeNull();
    expect(g.getNodeAttribute('far', 'isolateState')).toBeNull();
  });

  it('markIsolate on a missing node is a no-op', () => {
    const g = g3();
    markIsolate(g, 'nope');
    expect(g.getNodeAttribute('a', 'isolateState')).toBeUndefined();
  });

  it('never touches the declutter-owned `hidden` attribute (regression guard)', () => {
    // Isolate must never write `hidden` — the Sigma nodeReducer and
    // countVisibleNodes derive isolate visibility from `isolateState` alone
    // (isHiddenUnderIsolate), leaving `hidden` as declutter's exclusive
    // domain. A future edit that "helpfully" syncs the two would silently
    // break declutter's own state once isolate clears.
    const g = g3();
    g.setNodeAttribute('a', 'hidden', false);
    g.setNodeAttribute('b', 'hidden', true); // declutter-hidden hub
    g.setNodeAttribute('c', 'hidden', false);
    g.setNodeAttribute('far', 'hidden', true); // declutter-hidden, isolated out
    const before: Record<string, boolean> = {};
    g.forEachNode((id) => {
      before[id] = g.getNodeAttribute(id, 'hidden') as boolean;
    });

    markIsolate(g, 'a');
    g.forEachNode((id) => {
      expect(g.getNodeAttribute(id, 'hidden')).toBe(before[id]);
    });

    clearIsolate(g);
    g.forEachNode((id) => {
      expect(g.getNodeAttribute(id, 'hidden')).toBe(before[id]);
    });
  });
});

// ── countVisibleNodes — isolate overlay (Task 4) ─────────────────────────────

describe('countVisibleNodes — isolate overlay', () => {
  it("counts 'in' nodes (even if declutter-hidden) and excludes 'out' nodes", () => {
    const g = new MultiGraph();
    addNode(g, 'sel', 'Contact'); // in
    addNode(g, 'nbr', 'Company', true, true); // in, but declutter hidden
    addNode(g, 'other', 'Contact'); // out
    g.setNodeAttribute('sel', 'isolateState', 'in');
    g.setNodeAttribute('nbr', 'isolateState', 'in');
    g.setNodeAttribute('other', 'isolateState', 'out');

    expect(countVisibleNodes(g)).toBe(2); // sel + nbr; other excluded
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
  it('feeds ForceAtlas2 Company hubs at COMPANY_MASS and Contacts at mass 1', () => {
    const g = new MultiGraph();
    g.addNode('a', { hidden: false, x: 0, y: 0, entityType: 'Contact' });
    g.addNode('b', { hidden: false, x: 100, y: 0, entityType: 'Company' });
    g.addEdge('a', 'b');
    const spy = vi.spyOn(forceAtlas2, 'assign');
    try {
      runForceLayoutOnVisibleNodes(g);
      expect(spy).toHaveBeenCalledTimes(1);
      const sub = spy.mock.calls[0]![0] as MultiGraph;
      expect(sub.getNodeAttribute('b', 'mass')).toBe(COMPANY_MASS);
      expect(sub.getNodeAttribute('a', 'mass')).toBe(1);
    } finally {
      spy.mockRestore();
    }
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
