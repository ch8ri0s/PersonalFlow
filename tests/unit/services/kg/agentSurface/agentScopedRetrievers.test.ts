// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.5 — the scoped branches of the individual retrievers, over real
 * SQLite: the LIKE fallback of full-text search, semantic hydration (D2:
 * hidden-employer contacts dropped) and the duplicate scan's candidates.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logError: vi.fn(),
}));

import type Database from 'better-sqlite3';
import { createDatabaseWrapper } from '../../../../helpers/facade-factory';
import { FullTextSearchService } from '../../../../../src/services/kg/search/FullTextSearchService';
import { SemanticSearchService } from '../../../../../src/services/kg/search/SemanticSearchService';
import { HybridSearchService } from '../../../../../src/services/kg/search/HybridSearchService';
import { DuplicateScanService } from '../../../../../src/services/kg/workflows/DuplicateScanService';
import { createAgentReadScope } from '../../../../../src/types/kg/agentReadScope';
import { createAgentScopeDb } from './agentScopeFixture';

describe('scoped retrievers (Story 72.5)', () => {
  let raw: Database.Database;
  let wrapper: ReturnType<typeof createDatabaseWrapper>;
  const scope = createAgentReadScope({
    legacy_hidden_company_contact_ids: ['lea'],
  });

  beforeEach(() => {
    raw = createAgentScopeDb();
    wrapper = createDatabaseWrapper(raw);
  });
  afterEach(() => raw.close());

  it('the LIKE fallback (no FTS table) is scoped and company-blind', async () => {
    const fts = new FullTextSearchService(wrapper);
    const ids = async (q: string, withScope = true) =>
      (
        await (withScope
          ? fts.fullTextSearch(q, undefined, 20, scope)
          : fts.fullTextSearch(q, undefined, 20))
      ).data!.map((r) => r.entity.id);

    expect(await ids('Secret')).toEqual(['walt']);
    expect(await ids('Zanzibar')).toEqual([]);
    expect(await ids('Acme')).toEqual([]);
    expect(await ids('generale')).toEqual([]);
    expect(await ids('Vera')).toEqual(['vera']);
    // Unscoped, the same fallback still sees everything it saw before.
    expect((await ids('Secret', false)).sort()).toEqual([
      'carl',
      'email-c',
      'walt',
    ]);
  });

  it('semantic hits are hydrated in scope, without hidden-employer contacts', async () => {
    const vectorRepository = {
      searchSimilar: vi.fn().mockResolvedValue(
        ['carl', 'vera', 'lea', 'ada', 'note-c', 'audit'].map((id) => ({
          id,
          similarity: 0.9,
        }))
      ),
    };
    const transformers = {
      isEmbeddingModelPresent: () => true,
      generateEmbedding: vi
        .fn()
        .mockResolvedValue({ success: true, data: { embedding: [0.1] } }),
    };
    const semantic = new SemanticSearchService(
      wrapper,
      transformers as never,
      vectorRepository as never
    );
    const scoped = await semantic.semanticSearch(
      { query: 'x', use_embeddings: true, limit: 5 },
      undefined,
      scope
    );
    expect(scoped.data!.map((r) => r.entity.id)).toEqual(['ada']);
    expect(vectorRepository.searchSimilar.mock.calls[0][1].limit).toBe(10);

    const unscoped = await semantic.semanticSearch({
      query: 'x',
      use_embeddings: true,
      limit: 5,
    });
    expect(unscoped.data!.map((r) => r.entity.id)).toEqual([
      'carl',
      'vera',
      'lea',
      'ada',
      'note-c',
      'audit',
    ]);
    expect(vectorRepository.searchSimilar.mock.calls[1][1].limit).toBe(5);
  });

  /** A vector index that returns `ranked` in order, `limit` at a time. */
  function semanticOver(ranked: string[]) {
    const vectorRepository = {
      searchSimilar: vi.fn(async (_e: unknown, opts: { limit: number }) =>
        ranked.slice(0, opts.limit).map((id) => ({ id, similarity: 0.9 }))
      ),
    };
    const transformers = {
      // Story 91.3: semanticSearch checks the model is on disk first.
      isEmbeddingModelPresent: () => true,
      generateEmbedding: vi
        .fn()
        .mockResolvedValue({ success: true, data: { embedding: [0.1] } }),
    };
    return {
      vectorRepository,
      semantic: new SemanticSearchService(
        wrapper,
        transformers as never,
        vectorRepository as never
      ),
    };
  }

  it('the scoped semantic leg fills its page past hidden hits (review #4)', async () => {
    // Six hidden vectors rank first; five visible ones follow.
    const { semantic, vectorRepository } = semanticOver([
      'carl',
      'note-c',
      'note-s',
      'email-c',
      'audit',
      'setting',
      'ada',
      'bob',
      'dora',
      'eve',
      'walt',
    ]);
    const scoped = await semantic.semanticSearch(
      { query: 'x', use_embeddings: true, limit: 5 },
      undefined,
      scope
    );
    expect(scoped.data!.map((r) => r.entity.id)).toEqual([
      'ada',
      'bob',
      'dora',
      'eve',
      'walt',
    ]);
    // Bounded: it stops once the index has nothing more to give.
    expect(
      vectorRepository.searchSimilar.mock.calls.length
    ).toBeLessThanOrEqual(5);
  });

  it('hybrid search hands the scope to its vector leg (review #3)', async () => {
    const { semantic } = semanticOver([
      'carl',
      'note-c',
      'audit',
      'vera',
      'lea',
      'ada',
    ]);
    const hybrid = new HybridSearchService(
      wrapper,
      new FullTextSearchService(wrapper),
      semantic
    );
    const result = await hybrid.hybridSearch(
      { query: 'nothing-matches-this-text', top_k: 10 },
      undefined,
      scope
    );
    expect(result.success, result.error).toBe(true);
    expect(result.data!.map((r) => r.entity.id)).toEqual(['ada']);
  });

  it('the duplicate scan reads only in-scope candidates', async () => {
    const scan = new DuplicateScanService(wrapper as never);
    const scoped = await scan.runFullScan(
      { persist: false, similarity_threshold: 0.3 },
      scope
    );
    const unscoped = await scan.runFullScan({
      persist: false,
      similarity_threshold: 0.3,
    });
    expect(scoped.data!.total_entities).toBe(7);
    expect(unscoped.data!.total_entities).toBe(8);
    const pairIds = scoped.data!.suggestions.flatMap((p) => [
      p.contact1_id,
      p.contact2_id,
    ]);
    expect(pairIds).not.toContain('carl');
  });

  it('an agent-scoped scan never reads stored-state fields (DW-358)', async () => {
    // The stored state is not agent-scope filtered and the match reasons
    // carry the compared values, so a scoped scan scores the properties.
    const reader = {
      loadStoredFieldsBatch: vi.fn(() => new Map()),
      loadLiveConnectors: vi.fn(() => new Map()),
    };
    const scan = new DuplicateScanService(wrapper as never, undefined, reader);

    const scoped = await scan.runFullScan(
      { persist: false, similarity_threshold: 0.3 },
      scope
    );
    expect(scoped.success, scoped.error).toBe(true);
    expect(reader.loadStoredFieldsBatch).not.toHaveBeenCalled();

    const unscoped = await scan.runFullScan({
      persist: false,
      similarity_threshold: 0.3,
    });
    expect(unscoped.success, unscoped.error).toBe(true);
    expect(reader.loadStoredFieldsBatch).toHaveBeenCalled();
  });
});
