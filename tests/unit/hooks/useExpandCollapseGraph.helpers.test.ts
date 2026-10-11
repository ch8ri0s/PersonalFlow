// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for useExpandCollapseGraph helper functions.
 * Covers applyMinConnectionsFilter (the per-mode declutter policy that decides
 * which hubs and nodes stay visible), the visible node/edge counters, and the
 * ForceAtlas2 tuning helpers.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { MultiGraph } from 'graphology';
import {
  applyMinConnectionsFilter,
  countVisibleNodes,
  countVisibleEdges,
  buildForceAtlas2Settings,
  computeForceAtlas2IterationBudget,
  FORCE_ATLAS2_BARNES_HUT_THRESHOLD,
  isHiddenUnderIsolate,
  markIsolate,
  clearIsolate,
} from '../../../src/renderer/src/hooks/domain/useExpandCollapseGraph.helpers';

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

// ── applyMinConnectionsFilter (Story 61.5: per-mode declutter policy) ─────────
//
// Story 61.5 replaced the configurable `minConnections` scalar with a fixed
// per-mode policy (`graphDeclutterPolicy.ts`): Tag-mode hubs need >= 1 distinct
// contact (relaxed from 2), Company-mode hubs are never pruned. The signature also
// changed shape — the 3rd positional arg is now `mode: GraphNodeMode`, and the
// 4th is `isFocusedNetwork` (an early-return bypass), not the old `isTagMode`.

describe('applyMinConnectionsFilter — tag mode (tagLinked)', () => {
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
    applyMinConnectionsFilter(g, seedIdSet, 'tagLinked');

    expect(g.getNodeAttribute('tag-vip', 'hidden')).toBe(false); // 2 contacts
    expect(g.getNodeAttribute('tag-lead', 'hidden')).toBe(false); // 1 contact
    expect(g.getNodeAttribute('tag-empty', 'hidden')).toBe(true); // 0 contacts
  });

  it('shows contacts connected to a surviving tag, hides the rest', () => {
    applyMinConnectionsFilter(g, seedIdSet, 'tagLinked');

    // c1, c2 connect to tag-vip (survives) → shown.
    expect(g.getNodeAttribute('c1', 'hidden')).toBe(false);
    expect(g.getNodeAttribute('c2', 'hidden')).toBe(false);
    // c3 connects to tag-lead, which now survives at threshold 1 → shown.
    expect(g.getNodeAttribute('c3', 'hidden')).toBe(false);
    // c4 has no tagged_with edge at all → hidden.
    expect(g.getNodeAttribute('c4', 'hidden')).toBe(true);
  });

  it('companies are always hidden in tag mode — off-topology, not a threshold result', () => {
    applyMinConnectionsFilter(g, seedIdSet, 'tagLinked');

    expect(g.getNodeAttribute('co1', 'hidden')).toBe(true);
    expect(g.getNodeAttribute('co2', 'hidden')).toBe(true);
  });

  it('overall visible count matches the survivors: 2 tags + 3 contacts', () => {
    applyMinConnectionsFilter(g, seedIdSet, 'tagLinked');
    // tag-vip + tag-lead + c1 + c2 + c3 = 5 visible (tag-empty, c4, both
    // companies stay hidden).
    expect(countVisibleNodes(g)).toBe(5);
  });

  it('isFocusedNetwork=true bypasses the filter entirely — nothing is hidden', () => {
    applyMinConnectionsFilter(g, seedIdSet, 'tagLinked', true);

    expect(countVisibleNodes(g)).toBe(9); // all 9 seeds still visible
    expect(g.getNodeAttribute('tag-empty', 'hidden')).toBe(false);
    expect(g.getNodeAttribute('co1', 'hidden')).toBe(false);
  });
});

describe('applyMinConnectionsFilter — company mode (workRelationships)', () => {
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
    applyMinConnectionsFilter(g, seedIdSet, 'workRelationships');

    expect(g.getNodeAttribute('co1', 'hidden')).toBe(false);
    expect(g.getNodeAttribute('co2', 'hidden')).toBe(false);
  });

  it('shows contacts with a works_at edge to a visible company, hides the rest', () => {
    applyMinConnectionsFilter(g, seedIdSet, 'workRelationships');

    expect(g.getNodeAttribute('c1', 'hidden')).toBe(false);
    expect(g.getNodeAttribute('c2', 'hidden')).toBe(false);
    expect(g.getNodeAttribute('c3', 'hidden')).toBe(true); // no works_at edge
  });

  it('tags are always hidden in Company mode — off-topology', () => {
    applyMinConnectionsFilter(g, seedIdSet, 'workRelationships');

    expect(g.getNodeAttribute('tag1', 'hidden')).toBe(true);
  });

  it('isFocusedNetwork=true bypasses the filter entirely — nothing is hidden', () => {
    applyMinConnectionsFilter(g, seedIdSet, 'workRelationships', true);

    expect(countVisibleNodes(g)).toBe(6); // all 6 seeds still visible
    expect(g.getNodeAttribute('c3', 'hidden')).toBe(false);
    expect(g.getNodeAttribute('tag1', 'hidden')).toBe(false);
  });
});

// ── countVisibleNodes / countVisibleEdges ─────────────────────────────────────

describe('countVisibleNodes', () => {
  it('counts only non-hidden nodes', () => {
    const g = makeGraph();
    addNode(g, 'n1', 'Contact');
    addNode(g, 'n2', 'Contact', true, true); // hidden
    addNode(g, 'n3', 'Company');

    expect(countVisibleNodes(g)).toBe(2);
  });
});

describe('countVisibleEdges', () => {
  it('counts only edges where both endpoints are visible', () => {
    const g = makeGraph();
    addNode(g, 'n1', 'Contact');
    addNode(g, 'n2', 'Tag', true, true); // hidden
    addNode(g, 'n3', 'Company');

    addEdge(g, 'n1', 'n2', 'tagged_with'); // n2 hidden → shouldn't count
    addEdge(g, 'n1', 'n3', 'works_at'); // both visible → counts

    expect(countVisibleEdges(g)).toBe(1);
  });

  it('respects filterByRelationType', () => {
    const g = makeGraph();
    addNode(g, 'n1', 'Contact');
    addNode(g, 'n2', 'Tag');
    addNode(g, 'n3', 'Company');

    addEdge(g, 'n1', 'n2', 'tagged_with');
    addEdge(g, 'n1', 'n3', 'works_at');

    expect(countVisibleEdges(g, ['tagged_with'])).toBe(1);
    expect(countVisibleEdges(g, ['works_at'])).toBe(1);
    expect(countVisibleEdges(g, ['tagged_with', 'works_at'])).toBe(2);
  });

  it('counts only edges between isolate-visible endpoints while isolating', () => {
    const g = makeGraph();
    addNode(g, 'n1', 'Contact');
    addNode(g, 'n2', 'Company');
    addNode(g, 'n3', 'Contact');
    addEdge(g, 'n1', 'n2', 'works_at'); // both 1-hop 'in' after isolate(n1)
    addEdge(g, 'n2', 'n3', 'works_at'); // n3 is 2 hops from n1 → 'out'

    markIsolate(g, 'n1');
    // Pre-fix count (bare `hidden` attribute, which isolate never writes)
    // was the full-graph 2 while isolating.
    expect(countVisibleEdges(g)).toBe(1);
  });

  it("counts edges whose 'in' endpoint is declutter-hidden (isolate overrides)", () => {
    const g = makeGraph();
    addNode(g, 'n1', 'Contact');
    addNode(g, 'n2', 'Company', true, true); // declutter-hidden neighbor
    addEdge(g, 'n1', 'n2', 'works_at');

    markIsolate(g, 'n1');
    // n2 is 'in', and isolate overrides declutter hiding (mirrors
    // countVisibleNodes / the nodeReducer) — the edge still counts.
    expect(countVisibleEdges(g)).toBe(1);
  });

  it('restores the pre-isolate edge count after clearIsolate', () => {
    const g = makeGraph();
    addNode(g, 'n1', 'Contact');
    addNode(g, 'n2', 'Company');
    addNode(g, 'n3', 'Contact');
    addEdge(g, 'n1', 'n2', 'works_at');
    addEdge(g, 'n2', 'n3', 'works_at');

    markIsolate(g, 'n1');
    clearIsolate(g);
    expect(countVisibleEdges(g)).toBe(2);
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
