/**
 * graphFilters - Unit Tests
 *
 * Tests the graph filtering utilities:
 * - applyGraphFilters with view-mode relation type filtering
 * - applyNodeTypeFilterForViewMode (works_at-only hides Tags, tagged_with-only hides Companies)
 * - removeOrphanedNodes
 */

import { describe, it, expect } from 'vitest';
import {
  applyGraphFilters,
  removeOrphanedNodes,
  applyGraphFiltersWithCenter,
} from '../graphFilters';
import type { GraphNode, GraphEdge } from '../types';

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

function makeNode(id: string, type: string, label = ''): GraphNode {
  return { id, type, label: label || `${type}-${id}`, data: {} };
}

function makeEdge(
  id: string,
  source: string,
  target: string,
  type: string,
  data: Partial<import('../types').GraphEdgeData> = {}
): GraphEdge {
  return { id, source, target, type, label: type, data };
}

const CONTACTS = [
  makeNode('c1', 'Contact', 'James Brown'),
  makeNode('c2', 'Contact', 'Emily Rodriguez'),
  makeNode('c3', 'Contact', 'Sarah Johnson'),
];

const COMPANIES = [
  makeNode('co1', 'Company', 'Acme Corp'),
  makeNode('co2', 'Company', 'StartupCo'),
];

const TAGS = [makeNode('t1', 'Tag', 'VIP'), makeNode('t2', 'Tag', 'Sales')];

const ALL_NODES = [...CONTACTS, ...COMPANIES, ...TAGS];

const WORKS_AT_EDGES = [
  makeEdge('e1', 'c1', 'co1', 'works_at', { isCurrent: true }),
  makeEdge('e2', 'c2', 'co2', 'works_at', { isCurrent: false }),
];

const TAGGED_WITH_EDGES = [
  makeEdge('e3', 'c1', 't1', 'tagged_with'),
  makeEdge('e4', 'c2', 't1', 'tagged_with'),
  makeEdge('e5', 'c3', 't2', 'tagged_with'),
];

const ALL_EDGES = [...WORKS_AT_EDGES, ...TAGGED_WITH_EDGES];

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('graphFilters', () => {
  describe('applyGraphFilters - view mode filtering', () => {
    it('returns all nodes and edges when no filterByRelationType is set', () => {
      const result = applyGraphFilters(ALL_NODES, ALL_EDGES, {});
      expect(result.nodes).toHaveLength(ALL_NODES.length);
      expect(result.edges).toHaveLength(ALL_EDGES.length);
    });

    describe('Work Relationships mode (works_at only)', () => {
      it('filters edges to only works_at', () => {
        const result = applyGraphFilters(ALL_NODES, ALL_EDGES, {
          filterByRelationType: ['works_at'],
        });
        expect(result.edges).toHaveLength(WORKS_AT_EDGES.length);
        expect(result.edges.every((e) => e.type === 'works_at')).toBe(true);
      });

      it('removes Tag nodes', () => {
        const result = applyGraphFilters(ALL_NODES, ALL_EDGES, {
          filterByRelationType: ['works_at'],
        });
        expect(result.nodes.some((n) => n.type === 'Tag')).toBe(false);
      });

      it('keeps Contact and Company nodes', () => {
        const result = applyGraphFilters(ALL_NODES, ALL_EDGES, {
          filterByRelationType: ['works_at'],
        });
        const types = new Set(result.nodes.map((n) => n.type));
        expect(types.has('Contact')).toBe(true);
        expect(types.has('Company')).toBe(true);
      });

      it('preserves isCurrent metadata on works_at edges', () => {
        const result = applyGraphFilters(ALL_NODES, ALL_EDGES, {
          filterByRelationType: ['works_at'],
        });
        const currentEdge = result.edges.find((e) => e.id === 'e1');
        const pastEdge = result.edges.find((e) => e.id === 'e2');
        expect(currentEdge?.data?.isCurrent).toBe(true);
        expect(pastEdge?.data?.isCurrent).toBe(false);
      });
    });

    describe('Tag Linked mode (tagged_with only)', () => {
      it('filters edges to only tagged_with', () => {
        const result = applyGraphFilters(ALL_NODES, ALL_EDGES, {
          filterByRelationType: ['tagged_with'],
        });
        expect(result.edges).toHaveLength(TAGGED_WITH_EDGES.length);
        expect(result.edges.every((e) => e.type === 'tagged_with')).toBe(true);
      });

      it('removes Company nodes', () => {
        const result = applyGraphFilters(ALL_NODES, ALL_EDGES, {
          filterByRelationType: ['tagged_with'],
        });
        expect(result.nodes.some((n) => n.type === 'Company')).toBe(false);
      });

      it('keeps Contact and Tag nodes', () => {
        const result = applyGraphFilters(ALL_NODES, ALL_EDGES, {
          filterByRelationType: ['tagged_with'],
        });
        const types = new Set(result.nodes.map((n) => n.type));
        expect(types.has('Contact')).toBe(true);
        expect(types.has('Tag')).toBe(true);
      });

      it('returns correct edge count (tagged_with only)', () => {
        const result = applyGraphFilters(ALL_NODES, ALL_EDGES, {
          filterByRelationType: ['tagged_with'],
        });
        expect(result.edges).toHaveLength(3);
      });
    });

    it('passes through all nodes when filterByRelationType is empty array', () => {
      const result = applyGraphFilters(ALL_NODES, ALL_EDGES, {
        filterByRelationType: [],
      });
      expect(result.nodes).toHaveLength(ALL_NODES.length);
      expect(result.edges).toHaveLength(ALL_EDGES.length);
    });
  });

  describe('removeOrphanedNodes', () => {
    it('removes nodes with no connections', () => {
      const nodes = [
        makeNode('a', 'Contact'),
        makeNode('b', 'Company'),
        makeNode('orphan', 'Tag'),
      ];
      const edges = [makeEdge('e1', 'a', 'b', 'works_at')];

      const result = removeOrphanedNodes(nodes, edges);
      expect(result).toHaveLength(2);
      expect(result.map((n) => n.id)).toEqual(['a', 'b']);
    });

    it('preserves specified node IDs even if orphaned', () => {
      const nodes = [makeNode('a', 'Contact'), makeNode('orphan', 'Tag')];
      const edges: GraphEdge[] = [];

      const result = removeOrphanedNodes(nodes, edges, new Set(['orphan']));
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('orphan');
    });

    it('returns all nodes when all are connected', () => {
      const nodes = [makeNode('a', 'Contact'), makeNode('b', 'Company')];
      const edges = [makeEdge('e1', 'a', 'b', 'works_at')];

      const result = removeOrphanedNodes(nodes, edges);
      expect(result).toHaveLength(2);
    });
  });

  describe('applyGraphFiltersWithCenter', () => {
    it('preserves center node when applying tag filter', () => {
      const result = applyGraphFiltersWithCenter(
        ALL_NODES,
        ALL_EDGES,
        { filterByTag: ['VIP'] },
        'c3' // c3 is not tagged with VIP, but should be preserved as center
      );
      expect(result.nodes.some((n) => n.id === 'c3')).toBe(true);
    });

    it('applies relation type filter with center node', () => {
      const result = applyGraphFiltersWithCenter(
        ALL_NODES,
        ALL_EDGES,
        { filterByRelationType: ['works_at'] },
        'c1'
      );
      expect(result.edges.every((e) => e.type === 'works_at')).toBe(true);
      expect(result.nodes.some((n) => n.type === 'Tag')).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // Node/edge correspondence tests (Task 10 — integration-level filtering)
  // -------------------------------------------------------------------------

  describe('node/edge correspondence with realistic data', () => {
    describe('Work Relationships mode — node and edge correctness', () => {
      const result = applyGraphFilters(ALL_NODES, ALL_EDGES, {
        filterByRelationType: ['works_at'],
      });

      it('renders only Contact and Company nodes (no Tag nodes)', () => {
        const types = result.nodes.map((n) => n.type);
        expect(types).not.toContain('Tag');
        expect(types.filter((t) => t === 'Contact')).toHaveLength(3);
        expect(types.filter((t) => t === 'Company')).toHaveLength(2);
      });

      it('renders only works_at edges (no tagged_with edges)', () => {
        expect(result.edges.every((e) => e.type === 'works_at')).toBe(true);
        expect(result.edges.some((e) => e.type === 'tagged_with')).toBe(false);
      });

      it('each Contact connects to the correct Company via source/target', () => {
        const c1Edge = result.edges.find((e) => e.source === 'c1');
        expect(c1Edge?.target).toBe('co1');

        const c2Edge = result.edges.find((e) => e.source === 'c2');
        expect(c2Edge?.target).toBe('co2');
      });

      it('node count matches expected (contacts + companies only)', () => {
        expect(result.nodes).toHaveLength(CONTACTS.length + COMPANIES.length);
      });

      it('edge count matches expected (works_at edges only)', () => {
        expect(result.edges).toHaveLength(WORKS_AT_EDGES.length);
      });

      it('current employment edge preserves isCurrent=true', () => {
        const currentEdge = result.edges.find((e) => e.id === 'e1');
        expect(currentEdge?.data?.isCurrent).toBe(true);
      });

      it('past employment edge preserves isCurrent=false', () => {
        const pastEdge = result.edges.find((e) => e.id === 'e2');
        expect(pastEdge?.data?.isCurrent).toBe(false);
      });
    });

    describe('Tag Linked mode — node and edge correctness', () => {
      const result = applyGraphFilters(ALL_NODES, ALL_EDGES, {
        filterByRelationType: ['tagged_with'],
      });

      it('renders only Contact and Tag nodes (no Company nodes)', () => {
        const types = result.nodes.map((n) => n.type);
        expect(types).not.toContain('Company');
        expect(types.filter((t) => t === 'Contact')).toHaveLength(3);
        expect(types.filter((t) => t === 'Tag')).toHaveLength(2);
      });

      it('renders only tagged_with edges (no works_at edges)', () => {
        expect(result.edges.every((e) => e.type === 'tagged_with')).toBe(true);
        expect(result.edges.some((e) => e.type === 'works_at')).toBe(false);
      });

      it('each Contact connects to the correct Tag via source/target', () => {
        const c1Edges = result.edges.filter((e) => e.source === 'c1');
        expect(c1Edges.map((e) => e.target)).toEqual(['t1']);

        const c2Edges = result.edges.filter((e) => e.source === 'c2');
        expect(c2Edges.map((e) => e.target)).toEqual(['t1']);

        const c3Edges = result.edges.filter((e) => e.source === 'c3');
        expect(c3Edges.map((e) => e.target)).toEqual(['t2']);
      });

      it('node count matches expected (contacts + tags only)', () => {
        expect(result.nodes).toHaveLength(CONTACTS.length + TAGS.length);
      });

      it('edge count matches expected (tagged_with edges only)', () => {
        expect(result.edges).toHaveLength(TAGGED_WITH_EDGES.length);
      });
    });

    describe('stats consistency — node/edge counts', () => {
      it('works_at mode counts match filtered data', () => {
        const result = applyGraphFilters(ALL_NODES, ALL_EDGES, {
          filterByRelationType: ['works_at'],
        });
        expect(result.nodes.length).toBe(5); // 3 contacts + 2 companies
        expect(result.edges.length).toBe(2); // 2 works_at edges
      });

      it('tagged_with mode counts match filtered data', () => {
        const result = applyGraphFilters(ALL_NODES, ALL_EDGES, {
          filterByRelationType: ['tagged_with'],
        });
        expect(result.nodes.length).toBe(5); // 3 contacts + 2 tags
        expect(result.edges.length).toBe(3); // 3 tagged_with edges
      });

      it('counts change when switching view mode', () => {
        const worksAt = applyGraphFilters(ALL_NODES, ALL_EDGES, {
          filterByRelationType: ['works_at'],
        });
        const tagged = applyGraphFilters(ALL_NODES, ALL_EDGES, {
          filterByRelationType: ['tagged_with'],
        });
        // Node count is same (5 each) but edge count differs
        expect(worksAt.nodes.length).toBe(tagged.nodes.length);
        expect(worksAt.edges.length).not.toBe(tagged.edges.length);
      });
    });
  });
});
