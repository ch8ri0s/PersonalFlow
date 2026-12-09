import { describe, it, expect, beforeEach, vi } from 'vitest';
import { HybridSearchService } from '../../../../../src/services/kg/search/HybridSearchService';
import type { ServiceResult } from '../../../../../src/types/services';
import {
  SemanticSearchService,
  type SearchResult,
} from '../../../../../src/services/kg/search/SemanticSearchService';

// Light-weight mocks — we only assert composition behaviour.
function makeDb(): any {
  return {
    db: {
      prepare: () => ({
        get: () => ({ name: 'entities_fts' }),
        all: () => [],
        run: () => ({}),
      }),
    },
    isConnected: () => true,
    initialize: async () => {},
    shutdown: async () => {},
  };
}

function makeFts(results: string[]) {
  return {
    fullTextSearch: vi.fn(async (): Promise<ServiceResult<SearchResult[]>> => ({
      success: true,
      data: results.map((id) => ({
        entity: { id, name: id } as any,
        score: 1,
      })),
      error: undefined,
    })),
  };
}

function makeSemantic(results: string[]) {
  return {
    semanticSearch: vi.fn(async (): Promise<ServiceResult<SearchResult[]>> => ({
      success: true,
      data: results.map((id) => ({
        entity: { id, name: id, embedding: Float32Array.from([1, 0]) } as any,
        score: 1,
      })),
      error: undefined,
    })),
  };
}

// Patch EntityRepository.batchGetByIds via the global module mock.
vi.mock('../../../../../src/repositories/EntityRepository', () => ({
  EntityRepository: class {
    batchGetByIds(ids: string[]) {
      return ids.map((id) => ({
        id,
        name: id,
        type: 'Contact',
        embedding: Float32Array.from([1, 0]),
        is_current: 1,
      }));
    }
  },
}));

describe('HybridSearchService', () => {
  let svc: HybridSearchService;
  let fts: ReturnType<typeof makeFts>;
  let semantic: ReturnType<typeof makeSemantic>;

  beforeEach(async () => {
    fts = makeFts(['a', 'b', 'c']);
    semantic = makeSemantic(['b', 'd', 'e']);
    svc = new HybridSearchService(makeDb(), fts as any, semantic as any);
    await svc.initialize();
  });

  it('returns a fused, ranked list with normalised top score = 1.0', async () => {
    const result = await svc.hybridSearch({ query: 'a b c' });
    expect(result.success).toBe(true);
    expect(result.data).toBeDefined();
    expect(result.data!.length).toBeGreaterThan(0);
    // Highest-scoring entry is normalised to exactly 1.
    expect(result.data![0]?.score).toBeCloseTo(1, 5);
  });

  it('calls both retrievers with candidate_pool = top_k * candidate_multiplier', async () => {
    await svc.hybridSearch({ query: 'foo', top_k: 4, candidate_multiplier: 5 });
    // FTS receives (query, entityTypes, limit)
    expect(fts.fullTextSearch).toHaveBeenCalledWith('foo', undefined, 20);
    // Semantic receives the candidate-pool size via `limit`
    expect(semantic.semanticSearch).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 20, use_embeddings: true })
    );
  });

  it('honours top_k by truncating the final list', async () => {
    const result = await svc.hybridSearch({ query: 'a', top_k: 2 });
    expect(result.success).toBe(true);
    expect(result.data!.length).toBeLessThanOrEqual(2);
  });

  it('attaches bm25_rank and vector_rank when present in both rankings', async () => {
    // 'b' appears in both fts (rank 2) and semantic (rank 1)
    const result = await svc.hybridSearch({ query: 'b', top_k: 5 });
    const b = result.data!.find((r) => r.entity.id === 'b');
    expect(b?.bm25_rank).toBe(2);
    expect(b?.vector_rank).toBe(1);
  });

  describe('graceful degradation', () => {
    it('falls back to vector-only when FTS rejects', async () => {
      const ftsBroken = {
        fullTextSearch: vi.fn(async () => {
          throw new Error('FTS table missing');
        }),
      };
      const sem = makeSemantic(['x', 'y']);
      const s = new HybridSearchService(makeDb(), ftsBroken as any, sem as any);
      await s.initialize();
      const result = await s.hybridSearch({ query: 'q' });
      expect(result.success).toBe(true);
      expect(result.data!.length).toBeGreaterThan(0);
    });

    it('falls back to fts-only when vector rejects', async () => {
      const fts = makeFts(['a', 'b']);
      const semBroken = {
        semanticSearch: vi.fn(async () => {
          throw new Error('embeddings unavailable');
        }),
      };
      const s = new HybridSearchService(makeDb(), fts as any, semBroken as any);
      await s.initialize();
      const result = await s.hybridSearch({ query: 'q' });
      expect(result.success).toBe(true);
      expect(result.data!.length).toBeGreaterThan(0);
    });

    it('returns the full-text half when the embeddings model is absent (Story 91.3)', async () => {
      const fts = makeFts(['a', 'b']);
      const transformers = {
        isEmbeddingModelPresent: vi.fn().mockReturnValue(false),
        generateEmbedding: vi.fn(),
      };
      const vectorRepo = { searchSimilar: vi.fn() };
      const semantic = new SemanticSearchService(
        makeDb(),
        transformers as any,
        vectorRepo as any
      );
      const s = new HybridSearchService(makeDb(), fts as any, semantic);
      await s.initialize();

      const result = await s.hybridSearch({ query: 'q' });

      expect(result.success).toBe(true);
      expect(result.data!.map((r) => r.entity.id)).toEqual(['a', 'b']);
      expect(result.data!.every((r) => r.vector_rank === undefined)).toBe(true);
      expect(transformers.generateEmbedding).not.toHaveBeenCalled();
      expect(vectorRepo.searchSimilar).not.toHaveBeenCalled();
    });

    it('returns ServiceResult.error when both retrievers reject', async () => {
      const ftsBroken = {
        fullTextSearch: vi.fn(async () => {
          throw new Error('FTS down');
        }),
      };
      const semBroken = {
        semanticSearch: vi.fn(async () => {
          throw new Error('embeddings down');
        }),
      };
      const s = new HybridSearchService(
        makeDb(),
        ftsBroken as any,
        semBroken as any
      );
      await s.initialize();
      const result = await s.hybridSearch({ query: 'q' });
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      // Code now propagates through BaseService.handleError.
      expect((result as { code?: unknown }).code).toBe(
        'BOTH_RETRIEVERS_FAILED'
      );
    });

    it('returns ServiceResult.error when both retrievers return empty success', async () => {
      const ftsEmpty = makeFts([]);
      const semEmpty = makeSemantic([]);
      const s = new HybridSearchService(
        makeDb(),
        ftsEmpty as any,
        semEmpty as any
      );
      await s.initialize();
      const result = await s.hybridSearch({ query: 'q' });
      expect(result.success).toBe(false);
      // Assert on the typed code (contract surface) — the message text
      // remains for human-readability but is no longer load-bearing.
      expect((result as { code?: unknown }).code).toBe(
        'BOTH_RETRIEVERS_FAILED'
      );
    });
  });
});
