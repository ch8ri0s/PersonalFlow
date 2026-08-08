// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for seed-edge dedup and merge (Story 61.1, AC4).
 */

import { describe, it, expect } from 'vitest';
import { MultiGraph } from 'graphology';
import {
  dedupeCurrentOverPastEmployment,
  filterRelationsForMode,
  makeModeNeighborFilter,
  mergeSeedEdges,
  type RelationRow,
} from '../../../src/renderer/src/hooks/domain/useExpandCollapseGraph.seedEdges';

function currentWorksAt(overrides: Partial<RelationRow> = {}): RelationRow {
  return {
    id: 'rel-current',
    from_entity_id: 'contact-1',
    to_entity_id: 'company-1',
    relation_type: 'works_at',
    properties: { is_current: true },
    ...overrides,
  };
}

function pastWorksAt(overrides: Partial<RelationRow> = {}): RelationRow {
  return {
    id: 'rel-past',
    from_entity_id: 'contact-1',
    to_entity_id: 'company-1',
    relation_type: 'works_at',
    properties: { is_current: false },
    ...overrides,
  };
}

describe('dedupeCurrentOverPastEmployment', () => {
  it('drops the past works_at edge when a current one exists for the same pair', () => {
    const result = dedupeCurrentOverPastEmployment([
      currentWorksAt(),
      pastWorksAt(),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('rel-current');
  });

  it('keeps a past works_at edge when no current edge exists for that pair', () => {
    const result = dedupeCurrentOverPastEmployment([pastWorksAt()]);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('rel-past');
  });

  it('does not drop a past edge to a DIFFERENT company than the current one', () => {
    const result = dedupeCurrentOverPastEmployment([
      currentWorksAt({ id: 'rel-a', to_entity_id: 'company-1' }),
      pastWorksAt({ id: 'rel-b', to_entity_id: 'company-2' }),
    ]);
    expect(result.map((r) => r.id).sort()).toEqual(['rel-a', 'rel-b']);
  });

  it('passes through non-works_at relations unfiltered', () => {
    const reportsTo: RelationRow = {
      id: 'rel-reports',
      from_entity_id: 'contact-1',
      to_entity_id: 'contact-2',
      relation_type: 'reports_to',
    };
    const result = dedupeCurrentOverPastEmployment([
      currentWorksAt(),
      pastWorksAt(),
      reportsTo,
    ]);
    expect(result.map((r) => r.id).sort()).toEqual([
      'rel-current',
      'rel-reports',
    ]);
  });

  it('does not dedupe past edges lacking an id (defensive — malformed response)', () => {
    const result = dedupeCurrentOverPastEmployment([
      currentWorksAt(),
      pastWorksAt({ id: undefined }),
    ]);
    // The current-pair key is still recorded (current edge has an id), and the
    // past edge — despite missing its own id — is still the SAME (from,to)
    // pair, so it is dropped. This test documents that "no id" only protects
    // a relation from being the SOURCE of a dedup key, not from being a target.
    expect(result).toHaveLength(1);
  });
});

describe('mergeSeedEdges', () => {
  function makeGraphWithNodes(ids: string[]): MultiGraph {
    const g = new MultiGraph();
    for (const id of ids) {
      g.addNode(id, { isSeed: true, x: 0, y: 0 });
    }
    return g;
  }

  it('merges a single edge even when the relation appears in both endpoints seed arrays', () => {
    const g = makeGraphWithNodes(['contact-1', 'company-1']);
    const seedIdSet = new Set(['contact-1', 'company-1']);
    const rel = currentWorksAt();
    // Simulates fetchSeedRelations's mergedMap shape: the same relation under
    // both of its endpoints' arrays.
    const mergedMap: Record<string, RelationRow[]> = {
      'contact-1': [rel],
      'company-1': [rel],
    };

    mergeSeedEdges(g, mergedMap, seedIdSet);

    expect(g.size).toBe(1);
    expect(g.edges('contact-1', 'company-1')).toHaveLength(1);
  });

  it('only merges the current edge when a contact has both current and past employment at the same company', () => {
    const g = makeGraphWithNodes(['contact-1', 'company-1']);
    const seedIdSet = new Set(['contact-1', 'company-1']);
    const current = currentWorksAt();
    const past = pastWorksAt();
    const mergedMap: Record<string, RelationRow[]> = {
      'contact-1': [current, past],
      'company-1': [current, past],
    };

    mergeSeedEdges(g, mergedMap, seedIdSet);

    const edgeIds = g.edges('contact-1', 'company-1');
    expect(edgeIds).toHaveLength(1);
    expect(g.getEdgeAttribute(edgeIds[0], 'isCurrent')).toBe(true);
  });

  it('skips relations where an endpoint is not a seed', () => {
    const g = makeGraphWithNodes(['contact-1', 'company-1']);
    const seedIdSet = new Set(['contact-1', 'company-1']);
    const mergedMap: Record<string, RelationRow[]> = {
      'contact-1': [
        {
          id: 'rel-x',
          from_entity_id: 'contact-1',
          to_entity_id: 'company-not-seeded',
          relation_type: 'works_at',
        },
      ],
    };

    mergeSeedEdges(g, mergedMap, seedIdSet);

    expect(g.size).toBe(0);
  });

  it('skips self-referential relations', () => {
    const g = makeGraphWithNodes(['contact-1']);
    const seedIdSet = new Set(['contact-1']);
    const mergedMap: Record<string, RelationRow[]> = {
      'contact-1': [
        {
          id: 'rel-self',
          from_entity_id: 'contact-1',
          to_entity_id: 'contact-1',
          relation_type: 'knows',
        },
      ],
    };

    mergeSeedEdges(g, mergedMap, seedIdSet);

    expect(g.size).toBe(0);
  });
});

// ── Per-mode relation allowlist (Story 61.2) ─────────────────────────────────

describe('filterRelationsForMode', () => {
  function rel(relationType: string): RelationRow {
    return {
      id: `rel-${relationType}`,
      from_entity_id: 'contact-1',
      to_entity_id: 'contact-2',
      relation_type: relationType,
    };
  }

  it('keeps every relation type when no mode is given', () => {
    const relations = [rel('works_at'), rel('knows'), rel('tagged_with')];
    expect(filterRelationsForMode(relations)).toHaveLength(3);
  });

  it('keeps every relation type in Company mode (no allowlist entry)', () => {
    const relations = [
      rel('works_at'),
      rel('colleagues'),
      rel('reports_to'),
      rel('manages'),
    ];
    expect(filterRelationsForMode(relations, 'workRelationships')).toHaveLength(
      4
    );
  });

  it('keeps only tagged_with in Tag mode', () => {
    const relations = [
      rel('tagged_with'),
      rel('works_at'),
      rel('knows'),
      rel('colleagues'),
      rel('reports_to'),
    ];
    const kept = filterRelationsForMode(relations, 'tagLinked');
    expect(kept.map((r) => r.relation_type)).toEqual(['tagged_with']);
  });
});

describe('mergeSeedEdges — mode allowlist', () => {
  function seedGraph(ids: string[]): MultiGraph {
    const g = new MultiGraph();
    for (const id of ids) g.addNode(id, { isSeed: true, x: 0, y: 0 });
    return g;
  }

  it('drops seed-to-seed contact↔contact relations in Tag mode', () => {
    const g = seedGraph(['contact-1', 'contact-2', 'tag-1']);
    const seedIdSet = new Set(['contact-1', 'contact-2', 'tag-1']);
    const tagged: RelationRow = {
      id: 'r1',
      from_entity_id: 'contact-1',
      to_entity_id: 'tag-1',
      relation_type: 'tagged_with',
    };
    const colleagues: RelationRow = {
      id: 'r2',
      from_entity_id: 'contact-1',
      to_entity_id: 'contact-2',
      relation_type: 'colleagues',
    };

    mergeSeedEdges(
      g,
      { 'contact-1': [tagged, colleagues] },
      seedIdSet,
      'tagLinked'
    );

    expect(g.size).toBe(1);
    expect(g.edges('contact-1', 'tag-1')).toHaveLength(1);
    expect(g.edges('contact-1', 'contact-2')).toHaveLength(0);
  });

  it('keeps contact↔contact relations in Company mode', () => {
    const g = seedGraph(['contact-1', 'contact-2']);
    const seedIdSet = new Set(['contact-1', 'contact-2']);
    const colleagues: RelationRow = {
      id: 'r2',
      from_entity_id: 'contact-1',
      to_entity_id: 'contact-2',
      relation_type: 'colleagues',
    };

    mergeSeedEdges(
      g,
      { 'contact-1': [colleagues] },
      seedIdSet,
      'workRelationships'
    );

    expect(g.size).toBe(1);
  });
});

describe('makeModeNeighborFilter', () => {
  const edges = [
    { from: 'tag-1', to: 'contact-1', relationType: 'tagged_with' },
    { from: 'contact-1', to: 'company-1', relationType: 'works_at' },
    { from: 'tag-1', to: 'company-2', relationType: 'tagged_with' },
    { from: 'contact-9', to: 'contact-8', relationType: 'knows' },
  ];

  it('admits every neighbour in a mode with no allowlist', () => {
    const { allowedRelations, isAllowedNeighbor } = makeModeNeighborFilter(
      'workRelationships',
      edges,
      'contact-1'
    );

    expect(allowedRelations).toBeUndefined();
    expect(isAllowedNeighbor('company-1', 'Company')).toBe(true);
    expect(isAllowedNeighbor('anything', 'Whatever')).toBe(true);
  });

  it('drops a neighbour reached only by a disallowed relation type', () => {
    const { isAllowedNeighbor } = makeModeNeighborFilter(
      'tagLinked',
      edges,
      'contact-1'
    );

    // works_at is not in Tag mode's allowlist — the employer stays out.
    expect(isAllowedNeighbor('company-1', 'Company')).toBe(false);
    expect(isAllowedNeighbor('tag-1', 'Tag')).toBe(true);
  });

  it('drops a Company that carries a genuine tagged_with edge', () => {
    // `normalizeEntityTags` writes `tagged_with` off `properties.tags` for ANY
    // entity, so a tagged Company passes the relation allowlist. AC1 says only
    // Contact and Tag nodes render, so the entity type has to gate it too.
    const { isAllowedNeighbor } = makeModeNeighborFilter(
      'tagLinked',
      edges,
      'tag-1'
    );

    expect(isAllowedNeighbor('contact-1', 'Contact')).toBe(true);
    expect(isAllowedNeighbor('company-2', 'Company')).toBe(false);
  });

  it('fails closed when the entity type is unknown', () => {
    // An allowlist that admits what it cannot identify is not an allowlist.
    // `NetworkNode.entity.type` is a required string, so a missing type means
    // the network response broke its own contract — and letting it through is
    // precisely the AC1 breach (a Company in the tag graph) this gate exists
    // to stop. Rejecting costs at worst one node the user can still reach by
    // switching modes.
    const { isAllowedNeighbor } = makeModeNeighborFilter(
      'tagLinked',
      edges,
      'tag-1'
    );

    expect(isAllowedNeighbor('company-2')).toBe(false);
    expect(isAllowedNeighbor('contact-8')).toBe(false);
    // A known-good type on an allowed edge is still admitted.
    expect(isAllowedNeighbor('contact-1', 'Contact')).toBe(true);
  });

  it('matches an allowed edge in either direction', () => {
    const { isAllowedNeighbor } = makeModeNeighborFilter(
      'tagLinked',
      [{ from: 'contact-1', to: 'tag-7', relationType: 'tagged_with' }],
      'tag-7'
    );

    expect(isAllowedNeighbor('contact-1', 'Contact')).toBe(true);
  });

  it('ignores edges that do not touch the expanded node', () => {
    const { isAllowedNeighbor } = makeModeNeighborFilter(
      'tagLinked',
      edges,
      'tag-1'
    );

    // contact-8 is tagged nowhere near tag-1 — a per-candidate scan that forgot
    // to anchor on the expanded node would have admitted it.
    expect(isAllowedNeighbor('contact-8', 'Contact')).toBe(false);
  });
});
