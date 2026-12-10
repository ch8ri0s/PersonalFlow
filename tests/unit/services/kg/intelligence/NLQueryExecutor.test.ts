// SPDX-License-Identifier: EUPL-1.2
/**
 * NLQueryExecutor Unit Tests (Story 29.3)
 *
 * Tests the query plan executor that routes validated KGQueryPlan
 * objects to SearchServiceFacade / RelationshipServiceFacade methods.
 *
 * Story 91.5: `fts` plans and phone/email lookups go through the contacts
 * matcher (`searchContacts`; lookups limit 50, `fts` plans 100); graph seeds
 * keep `fullTextSearch`.
 *
 * CRITICAL: traverseRelations returns Entity objects { id, type, name, properties },
 * NOT Relation objects. The executor maps these directly to NLQueryResultItem.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';

// ─── Mocks ──────────────────────────────────────────────────────────────────

vi.mock('../../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// ─── Imports ────────────────────────────────────────────────────────────────

import { NLQueryExecutor } from '../../../../../src/services/kg/intelligence/NLQueryExecutor';
import type { KGQueryPlan } from '../../../../../src/services/kg/intelligence/nl-query-types';

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Entity objects returned by traverseRelations (NOT Relation records) */
function makeTraversedEntity(id: string, name: string, type = 'Contact') {
  return { id, type, name, properties: {} };
}

/** FTS search result shape from SearchServiceFacade */
function makeFTSResult(
  id: string,
  name: string,
  type = 'Contact',
  score = 1.0
) {
  return {
    entity: { id, type, name, properties: {} },
    score,
  };
}

/** Semantic search result shape from SearchServiceFacade */
function makeSemanticResult(
  id: string,
  name: string,
  type = 'Contact',
  similarity = 0.9
) {
  return {
    entity: { id, type, name, properties: {} },
    similarity,
    score: similarity,
  };
}

function basePlan(overrides: Partial<KGQueryPlan> = {}): KGQueryPlan {
  return {
    query_type: 'fts',
    search_terms: ['alice'],
    entity_types: ['Contact'],
    ...overrides,
  } as KGQueryPlan;
}

// ─── Test Suite ─────────────────────────────────────────────────────────────

describe('NLQueryExecutor', () => {
  let searchService: any;
  let relationshipService: any;
  let executor: NLQueryExecutor;

  beforeEach(() => {
    vi.clearAllMocks();

    searchService = {
      fullTextSearch: vi.fn().mockResolvedValue({
        success: true,
        data: [makeFTSResult('e1', 'Alice Smith')],
      }),
      searchContacts: vi.fn().mockResolvedValue({
        success: true,
        data: [makeFTSResult('e1', 'Alice Smith')],
      }),
      semanticSearch: vi.fn().mockResolvedValue({
        success: true,
        data: [makeSemanticResult('e1', 'Alice Smith')],
      }),
    };

    relationshipService = {
      traverseRelations: vi.fn().mockResolvedValue({
        success: true,
        data: [makeTraversedEntity('e2', 'Bob Jones')],
      }),
    };

    executor = new NLQueryExecutor(searchService, relationshipService);
  });

  // ─── FTS routing ────────────────────────────────────────────────────

  describe('FTS routing', () => {
    it('calls the contacts matcher with joined search terms', async () => {
      const plan = basePlan({
        search_terms: ['alice', 'smith'],
        entity_types: ['Contact'],
      });

      const result = await executor.execute(plan);

      // fullTextSearch's default limit, so post-filters see as many rows.
      expect(searchService.searchContacts).toHaveBeenCalledWith('alice smith', {
        entity_types: ['Contact'],
        limit: 100,
      });
      expect(searchService.fullTextSearch).not.toHaveBeenCalled();
      expect(result.answered_by).toBe('plan');
      expect(result.results).toHaveLength(1);
      expect(result.results[0].entity_id).toBe('e1');
      expect(result.results[0].name).toBe('Alice Smith');
      expect(result.total).toBe(1);
      expect(result.query_plan).toBe(plan);
    });

    it('returns empty results when FTS returns no data', async () => {
      searchService.searchContacts.mockResolvedValueOnce({
        success: true,
        data: [],
      });

      const result = await executor.execute(basePlan());

      expect(result.results).toHaveLength(0);
      expect(result.total).toBe(0);
    });

    it('returns empty results when FTS returns success: false', async () => {
      searchService.searchContacts.mockResolvedValueOnce({
        success: false,
        data: null,
      });

      const result = await executor.execute(basePlan());

      expect(result.results).toHaveLength(0);
    });
  });

  // ─── Semantic routing ───────────────────────────────────────────────

  describe('semantic routing', () => {
    it('calls semanticSearch with query and entity_types', async () => {
      const plan = basePlan({
        query_type: 'semantic',
        search_terms: ['marketing', 'people'],
        entity_types: ['Contact', 'Company'],
      });

      const result = await executor.execute(plan);

      expect(searchService.semanticSearch).toHaveBeenCalledWith({
        query: 'marketing people',
        entity_types: ['Contact', 'Company'],
      });
      expect(result.results).toHaveLength(1);
      expect(result.results[0].entity_id).toBe('e1');
    });

    it('maps similarity score to result score', async () => {
      searchService.semanticSearch.mockResolvedValueOnce({
        success: true,
        data: [makeSemanticResult('e1', 'Alice', 'Contact', 0.87)],
      });

      const plan = basePlan({ query_type: 'semantic' });
      const result = await executor.execute(plan);

      expect(result.results[0].score).toBe(0.87);
    });
  });

  // ─── Graph routing ──────────────────────────────────────────────────

  describe('graph routing', () => {
    it('uses FTS for seeds then traverseRelations for connected entities', async () => {
      searchService.fullTextSearch.mockResolvedValueOnce({
        success: true,
        data: [makeFTSResult('seed1', 'Seed Entity')],
      });
      relationshipService.traverseRelations.mockResolvedValueOnce({
        success: true,
        data: [makeTraversedEntity('connected1', 'Connected Contact')],
      });

      const plan = basePlan({
        query_type: 'graph',
        search_terms: ['alice'],
        entity_types: ['Contact'],
        filters: { relation_type: 'knows' },
      });

      const result = await executor.execute(plan);

      expect(searchService.fullTextSearch).toHaveBeenCalledWith('alice', [
        'Contact',
      ]);
      expect(relationshipService.traverseRelations).toHaveBeenCalledWith(
        'seed1',
        1,
        'knows',
        'both'
      );
      expect(result.results).toHaveLength(1);
      expect(result.results[0].entity_id).toBe('connected1');
      expect(result.results[0].name).toBe('Connected Contact');
    });

    it('returns empty when FTS finds no seeds', async () => {
      searchService.fullTextSearch.mockResolvedValueOnce({
        success: true,
        data: [],
      });

      const plan = basePlan({
        query_type: 'graph',
        search_terms: ['nonexistent'],
        entity_types: ['Contact'],
      });

      const result = await executor.execute(plan);

      expect(result.results).toHaveLength(0);
      expect(relationshipService.traverseRelations).not.toHaveBeenCalled();
    });
  });

  // ─── Company relation query ─────────────────────────────────────────

  describe('company relation query', () => {
    it('searches for company by name then traverses incoming relations', async () => {
      searchService.fullTextSearch.mockResolvedValueOnce({
        success: true,
        data: [makeFTSResult('company1', 'Google', 'Company')],
      });
      relationshipService.traverseRelations.mockResolvedValueOnce({
        success: true,
        data: [
          makeTraversedEntity('emp1', 'Alice Googler'),
          makeTraversedEntity('emp2', 'Bob Googler'),
        ],
      });

      const plan = basePlan({
        query_type: 'graph',
        search_terms: ['Google'],
        entity_types: ['Contact'],
        filters: {
          company_name: 'Google',
          relation_type: 'works_at',
        },
      });

      const result = await executor.execute(plan);

      // Company lookup uses FTS with 'Company' type
      expect(searchService.fullTextSearch).toHaveBeenCalledWith('Google', [
        'Company',
      ]);
      // traverseRelations uses 'incoming' direction for company queries
      expect(relationshipService.traverseRelations).toHaveBeenCalledWith(
        'company1',
        1,
        'works_at',
        'incoming'
      );
      expect(result.results).toHaveLength(2);
      expect(result.results[0].entity_id).toBe('emp1');
      expect(result.results[1].entity_id).toBe('emp2');
    });

    it('defaults to works_at when no relation_type specified', async () => {
      searchService.fullTextSearch.mockResolvedValueOnce({
        success: true,
        data: [makeFTSResult('company1', 'Acme', 'Company')],
      });
      relationshipService.traverseRelations.mockResolvedValueOnce({
        success: true,
        data: [],
      });

      const plan = basePlan({
        query_type: 'graph',
        search_terms: ['Acme'],
        entity_types: ['Contact'],
        filters: { company_name: 'Acme' },
      });

      await executor.execute(plan);

      expect(relationshipService.traverseRelations).toHaveBeenCalledWith(
        'company1',
        1,
        'works_at',
        'incoming'
      );
    });
  });

  // ─── Defensive re-check ─────────────────────────────────────────────

  describe('defensive re-check', () => {
    it('throws PLAN_INVALID for hand-crafted plan with invalid query_type', async () => {
      // Bypass TypeScript with cast to simulate LLM injection
      const plan = {
        query_type: 'sql_injection' as any,
        search_terms: ['test'],
        entity_types: ['Contact'],
      } as KGQueryPlan;

      await expect(executor.execute(plan)).rejects.toThrow(
        'NL_QUERY_PLAN_INVALID'
      );
    });

    it('throws PLAN_INVALID for invalid entity_type', async () => {
      const plan = {
        query_type: 'fts',
        search_terms: ['test'],
        entity_types: ['MaliciousType' as any],
      } as KGQueryPlan;

      await expect(executor.execute(plan)).rejects.toThrow(
        'NL_QUERY_PLAN_INVALID'
      );
    });

    it('throws PLAN_INVALID for invalid relation_type in filters', async () => {
      const plan = {
        query_type: 'graph',
        search_terms: ['test'],
        entity_types: ['Contact'],
        filters: { relation_type: 'malicious_rel' as any },
      } as KGQueryPlan;

      await expect(executor.execute(plan)).rejects.toThrow(
        'NL_QUERY_PLAN_INVALID'
      );
    });
  });

  // ─── Timeout ────────────────────────────────────────────────────────

  describe('timeout', () => {
    it('throws NL_QUERY_TIMEOUT after 3 seconds', async () => {
      // Mock a slow search that never resolves before the timeout
      searchService.searchContacts.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            setTimeout(() => resolve({ success: true, data: [] }), 10_000);
          })
      );

      const plan = basePlan();

      await expect(executor.execute(plan)).rejects.toThrow('NL_QUERY_TIMEOUT');
    }, 10_000);
  });

  // ─── Deduplication ──────────────────────────────────────────────────

  describe('deduplication', () => {
    it('deduplicates entities found from multiple seeds', async () => {
      // Two seeds both connect to the same entity
      searchService.fullTextSearch.mockResolvedValueOnce({
        success: true,
        data: [
          makeFTSResult('seed1', 'Seed One'),
          makeFTSResult('seed2', 'Seed Two'),
        ],
      });
      // seed1 connects to shared + unique1
      relationshipService.traverseRelations
        .mockResolvedValueOnce({
          success: true,
          data: [
            makeTraversedEntity('shared', 'Shared Contact'),
            makeTraversedEntity('unique1', 'Unique One'),
          ],
        })
        // seed2 connects to shared + unique2
        .mockResolvedValueOnce({
          success: true,
          data: [
            makeTraversedEntity('shared', 'Shared Contact'),
            makeTraversedEntity('unique2', 'Unique Two'),
          ],
        });

      const plan = basePlan({
        query_type: 'graph',
        search_terms: ['test'],
        entity_types: ['Contact'],
      });

      const result = await executor.execute(plan);

      // "shared" should appear only once
      const sharedResults = result.results.filter(
        (r) => r.entity_id === 'shared'
      );
      expect(sharedResults).toHaveLength(1);
      expect(result.results).toHaveLength(3); // shared + unique1 + unique2
    });
  });

  // ─── Post-processing filter ─────────────────────────────────────────

  describe('post-processing filter: last_interaction_before_days', () => {
    it('filters entities by last_interaction_at in-memory', async () => {
      const recentDate = new Date();
      recentDate.setDate(recentDate.getDate() - 10); // 10 days ago

      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 200); // 200 days ago

      searchService.searchContacts.mockResolvedValueOnce({
        success: true,
        data: [
          {
            entity: {
              id: 'recent',
              type: 'Contact',
              name: 'Recent Contact',
              properties: {},
              last_interaction_at: recentDate.toISOString(),
            },
            score: 1.0,
          },
          {
            entity: {
              id: 'old',
              type: 'Contact',
              name: 'Old Contact',
              properties: {
                // Story 89.5: a properties key is not the column — ignored.
                last_interaction_date: recentDate.toISOString(),
              },
              last_interaction_at: oldDate.toISOString(),
            },
            score: 0.8,
          },
          {
            entity: {
              id: 'no-interaction',
              type: 'Contact',
              name: 'No Interaction',
              properties: {},
            },
            score: 0.7,
          },
        ],
      });

      const plan = basePlan({
        filters: { last_interaction_before_days: 90 },
      });

      const result = await executor.execute(plan);

      // "recent" (10 days ago) should be excluded — more recent than 90 days
      // "old" (200 days ago) should be included — older than 90 days
      // "no-interaction" should be excluded — no interaction data means unknown
      const ids = result.results.map((r) => r.entity_id);
      expect(ids).not.toContain('recent');
      expect(ids).toContain('old');
      expect(ids).not.toContain('no-interaction');
      expect(result.total).toBe(1);
    });

    it('reads last_interaction_at on semantic and graph results too', async () => {
      const oldIso = new Date(Date.now() - 200 * 86_400_000).toISOString();
      const recentIso = new Date(Date.now() - 5 * 86_400_000).toISOString();

      searchService.semanticSearch.mockResolvedValueOnce({
        success: true,
        data: [
          {
            entity: {
              id: 'sem-old',
              type: 'Contact',
              name: 'Old',
              properties: {},
              last_interaction_at: oldIso,
            },
            similarity: 0.9,
          },
          {
            entity: {
              id: 'sem-recent',
              type: 'Contact',
              name: 'Recent',
              properties: {},
              last_interaction_at: recentIso,
            },
            similarity: 0.8,
          },
        ],
      });
      const semantic = await executor.execute(
        basePlan({
          query_type: 'semantic',
          filters: { last_interaction_before_days: 90 },
        })
      );
      expect(semantic.results.map((r) => r.entity_id)).toEqual(['sem-old']);
      expect(semantic.results[0].last_interaction_at).toBe(oldIso);

      searchService.fullTextSearch.mockResolvedValueOnce({
        success: true,
        data: [makeFTSResult('seed1', 'Seed')],
      });
      relationshipService.traverseRelations.mockResolvedValueOnce({
        success: true,
        data: [
          {
            ...makeTraversedEntity('g-old', 'Old'),
            last_interaction_at: oldIso,
          },
          {
            ...makeTraversedEntity('g-recent', 'Recent'),
            last_interaction_at: recentIso,
          },
          makeTraversedEntity('g-none', 'None'),
        ],
      });
      const graph = await executor.execute(
        basePlan({
          query_type: 'graph',
          search_terms: ['test'],
          filters: { last_interaction_before_days: 90 },
        })
      );
      expect(graph.results.map((r) => r.entity_id)).toEqual(['g-old']);
    });
  });

  // ─── Entity name fallback ──────────────────────────────────────────

  describe('entity mapping', () => {
    it('uses "Unknown" when entity name is null', async () => {
      relationshipService.traverseRelations.mockResolvedValueOnce({
        success: true,
        data: [{ id: 'e1', type: 'Contact', name: null, properties: {} }],
      });

      searchService.fullTextSearch.mockResolvedValueOnce({
        success: true,
        data: [makeFTSResult('seed1', 'Seed')],
      });

      const plan = basePlan({
        query_type: 'graph',
        search_terms: ['test'],
        entity_types: ['Contact'],
      });

      const result = await executor.execute(plan);

      expect(result.results[0].name).toBe('Unknown');
    });
  });

  // ─── Lookup (Story 91.5) ────────────────────────────────────────────

  describe('executeLookup', () => {
    it('answers through searchContacts with Contact and limit 50, no plan', async () => {
      searchService.searchContacts.mockResolvedValueOnce({
        success: true,
        data: [makeFTSResult('c1', 'Anna'), makeFTSResult('c2', 'Ben')],
      });

      const result = await executor.executeLookup('079 123 45 67');

      expect(searchService.searchContacts).toHaveBeenCalledWith(
        '079 123 45 67',
        { entity_types: ['Contact'], limit: 50 }
      );
      expect(result.results.map((r) => r.entity_id)).toEqual(['c1', 'c2']);
      expect(result.query_plan).toBeNull();
      expect(result.answered_by).toBe('lookup');
      expect(result.total).toBe(2);
    });

    it('returns no results when the matcher fails', async () => {
      searchService.searchContacts.mockResolvedValueOnce({
        success: false,
        error: 'boom',
      });

      const result = await executor.executeLookup('anna@example.com');

      expect(result.results).toEqual([]);
      expect(result.total).toBe(0);
    });
  });
});
