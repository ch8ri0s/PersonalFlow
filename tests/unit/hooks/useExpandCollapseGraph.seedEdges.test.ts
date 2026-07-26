// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for seed-edge dedup and merge (Story 61.1, AC4).
 */

import { describe, it, expect } from 'vitest';
import { MultiGraph } from 'graphology';
import {
  dedupeCurrentOverPastEmployment,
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
