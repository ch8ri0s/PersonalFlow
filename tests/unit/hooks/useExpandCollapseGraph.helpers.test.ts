// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for useExpandCollapseGraph helper functions.
 * Focuses on runLayeredLayout and applyMinConnectionsFilter — the two functions
 * responsible for tag-mode layout and filtering.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { MultiGraph } from 'graphology';
import {
  runLayeredLayout,
  applyMinConnectionsFilter,
  countVisibleNodes,
  countVisibleEdges,
  buildForceAtlas2Settings,
  computeForceAtlas2IterationBudget,
  FORCE_ATLAS2_BARNES_HUT_THRESHOLD,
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

// ── runLayeredLayout ──────────────────────────────────────────────────────────

describe('runLayeredLayout', () => {
  it('parks hidden nodes at the origin so they cannot inflate the camera extent', () => {
    const g = makeGraph();
    addNode(g, 'tag1', 'Tag');
    addNode(g, 'c1', 'Contact');
    // Hidden contact stranded at a far-flung pre-filter position — must be
    // parked, otherwise the camera extent includes it and the visible bands
    // compress below minCameraRatio.
    addNode(g, 'cHidden', 'Contact', true, true);
    g.setNodeAttribute('cHidden', 'x', 70000);
    g.setNodeAttribute('cHidden', 'y', 0);

    runLayeredLayout(g);

    expect(g.getNodeAttribute('cHidden', 'x')).toBe(0);
    expect(g.getNodeAttribute('cHidden', 'y')).toBe(0);
    // Visible nodes still get their band positions
    expect(g.getNodeAttribute('tag1', 'y')).toBeGreaterThan(0);
    expect(g.getNodeAttribute('c1', 'y')).toBe(0);
  });

  it('places Tags at positive Y, Contacts at Y=0, Companies at negative Y', () => {
    const g = makeGraph();
    addNode(g, 'tag1', 'Tag');
    addNode(g, 'c1', 'Contact');
    addNode(g, 'co1', 'Company');

    runLayeredLayout(g);

    const tagY = g.getNodeAttribute('tag1', 'y') as number;
    const contactY = g.getNodeAttribute('c1', 'y') as number;
    const companyY = g.getNodeAttribute('co1', 'y') as number;

    expect(tagY).toBeGreaterThan(0);
    expect(contactY).toBe(0);
    expect(companyY).toBeLessThan(0);
  });

  it('spreads nodes in the same band horizontally with gap >= 30', () => {
    const g = makeGraph();
    addNode(g, 'c1', 'Contact');
    addNode(g, 'c2', 'Contact');
    addNode(g, 'c3', 'Contact');

    runLayeredLayout(g);

    const xs = ['c1', 'c2', 'c3'].map(
      (id) => g.getNodeAttribute(id, 'x') as number
    );
    xs.sort((a, b) => a - b);
    // Each adjacent pair must be >= 30 apart
    expect(xs[1] - xs[0]).toBeGreaterThanOrEqual(30);
    expect(xs[2] - xs[1]).toBeGreaterThanOrEqual(30);
  });

  it('skips hidden nodes in layout', () => {
    const g = makeGraph();
    addNode(g, 'tag1', 'Tag');
    addNode(g, 'tag2', 'Tag', true, true); // hidden
    addNode(g, 'c1', 'Contact');

    runLayeredLayout(g);

    // tag2 should not have been repositioned by layout (stays at 0,0)
    // tag1 should be at positive Y
    const tag1Y = g.getNodeAttribute('tag1', 'y') as number;
    expect(tag1Y).toBeGreaterThan(0);
  });

  it('places a single-node band at X=0', () => {
    const g = makeGraph();
    addNode(g, 'tag1', 'Tag');
    addNode(g, 'c1', 'Contact');
    addNode(g, 'c2', 'Contact');

    runLayeredLayout(g);

    expect(g.getNodeAttribute('tag1', 'x')).toBe(0);
  });

  it('shapes the bounding box to the viewport aspect ratio (fills the screen)', () => {
    // 6 contacts → band width 5 × 150 = 750 units. With tags above and
    // contacts below (companies hidden in tag mode), height = ySeparation,
    // so width / height must equal the requested aspect — the camera's
    // aspect-preserving zoom-to-fit then fills BOTH screen dimensions.
    const g = makeGraph();
    addNode(g, 'tag1', 'Tag');
    addNode(g, 'tag2', 'Tag');
    for (let i = 0; i < 6; i++) addNode(g, `c${i}`, 'Contact');

    const aspect = 2; // e.g. 1600×800 canvas
    runLayeredLayout(g, aspect);

    const contactXs = Array.from({ length: 6 }, (_v, i) =>
      Number(g.getNodeAttribute(`c${i}`, 'x'))
    );
    const width = Math.max(...contactXs) - Math.min(...contactXs);
    const height = Number(g.getNodeAttribute('tag1', 'y')); // contacts at y=0

    expect(width).toBe(750);
    expect(width / height).toBeCloseTo(aspect, 5);
  });

  it('halves the band separation when three levels are occupied', () => {
    // Tags (+1) to Companies (−1) spans 2 levels — total height must still
    // match the aspect, so each separation is half the two-band case.
    const g = makeGraph();
    addNode(g, 'tag1', 'Tag');
    for (let i = 0; i < 6; i++) addNode(g, `c${i}`, 'Contact');
    addNode(g, 'co1', 'Company');

    const aspect = 2;
    runLayeredLayout(g, aspect);

    const tagY = Number(g.getNodeAttribute('tag1', 'y'));
    const companyY = Number(g.getNodeAttribute('co1', 'y'));
    const height = tagY - companyY;

    expect(750 / height).toBeCloseTo(aspect, 5);
  });

  it('keeps a sane minimum width for tiny graphs (no degenerate box)', () => {
    const g = makeGraph();
    addNode(g, 'tag1', 'Tag');
    addNode(g, 'c1', 'Contact');

    runLayeredLayout(g, 2);

    // Single-node bands have width 0 — the 600-unit floor keeps the box
    // (and thus the separation) non-degenerate: 600 / 2 = 300.
    expect(Number(g.getNodeAttribute('tag1', 'y'))).toBeCloseTo(300, 5);
  });
});

// ── applyMinConnectionsFilter (Story 61.5: per-mode declutter policy) ─────────
//
// Story 61.5 replaced the configurable `minConnections` scalar with a fixed
// per-mode policy (`graphDeclutterPolicy.ts`): Tag-mode hubs always need >= 2
// distinct contacts, Company-mode hubs are never pruned. The signature also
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

  it('shows tags with >= 2 distinct contacts, hides tags with fewer', () => {
    applyMinConnectionsFilter(g, seedIdSet, 'tagLinked');

    expect(g.getNodeAttribute('tag-vip', 'hidden')).toBe(false); // 2 contacts
    expect(g.getNodeAttribute('tag-lead', 'hidden')).toBe(true); // 1 contact
    expect(g.getNodeAttribute('tag-empty', 'hidden')).toBe(true); // 0 contacts
  });

  it('shows contacts connected to a surviving tag, hides the rest', () => {
    applyMinConnectionsFilter(g, seedIdSet, 'tagLinked');

    // c1, c2 connect to tag-vip (survives) → shown.
    expect(g.getNodeAttribute('c1', 'hidden')).toBe(false);
    expect(g.getNodeAttribute('c2', 'hidden')).toBe(false);
    // c3 only connects to tag-lead (pruned) → hidden.
    expect(g.getNodeAttribute('c3', 'hidden')).toBe(true);
    // c4 has no tagged_with edge at all → hidden.
    expect(g.getNodeAttribute('c4', 'hidden')).toBe(true);
  });

  it('companies are always hidden in tag mode — off-topology, not a threshold result', () => {
    applyMinConnectionsFilter(g, seedIdSet, 'tagLinked');

    expect(g.getNodeAttribute('co1', 'hidden')).toBe(true);
    expect(g.getNodeAttribute('co2', 'hidden')).toBe(true);
  });

  it('overall visible count matches the survivors: 1 tag + 2 contacts', () => {
    applyMinConnectionsFilter(g, seedIdSet, 'tagLinked');
    // tag-vip + c1 + c2 = 3 visible.
    expect(countVisibleNodes(g)).toBe(3);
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
