// SPDX-License-Identifier: EUPL-1.2
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { Entity } from '../EntityService.types';
import type { RequestContext } from '../../../types/RequestContext';
import { logger } from '../../../utils/logger';
import { logService } from '../../../utils/logging';
import { trackSearchOperation } from '../../../utils/metrics';
import { EntityRepository } from '../../../repositories/EntityRepository';
import type { FullTextSearchService } from './FullTextSearchService';
import type { SemanticSearchService } from './SemanticSearchService';
import type {
  HybridSearchOptions,
  HybridSearchResult,
} from '../SearchService.types';
import { rrfFusion } from './helpers/rrfFusion';
import { headingBoost } from './helpers/headingBoost';
import { mmrRerank, type ScoredCandidate } from './helpers/mmrRerank';
import { extractRanked } from './helpers/rankExtraction';

/**
 * Thrown when both BM25 and vector retrievers fail or return empty.
 * The IPC handler in Task 13 catches this and emits
 * `{ success: false, code: 'BOTH_RETRIEVERS_FAILED', ... }` so the contract
 * surface stays faithful to `contract-sketch.md` (Change 3 / Companion A
 * landed via /softcom-check 2026-05-27).
 */
export class HybridBothRetrieversFailedError extends Error {
  readonly code = 'BOTH_RETRIEVERS_FAILED' as const;
  constructor() {
    super(
      'Hybrid search: both BM25 and vector retrievers returned no candidates'
    );
    this.name = 'HybridBothRetrieversFailedError';
  }
}

export class HybridSearchService extends BaseService {
  private readonly entityRepository: EntityRepository;

  /**
   * Inner retrievers (FTS + semantic) are injected by `SearchServiceFacade`
   * to keep FTS5 single-init. `transformersService` and `vectorRepository`
   * — the embedding-generation dependencies — are consumed by the injected
   * `SemanticSearchService` itself, not this class. They were previously
   * passed through here but never read; removed 2026-05-29 (PR #482 review
   * follow-up).
   */
  constructor(
    db: IDatabaseAccess,
    private readonly fts: FullTextSearchService,
    private readonly semantic: SemanticSearchService
  ) {
    super('HybridSearchService', db as any);
    this.entityRepository = new EntityRepository(db);
  }

  protected async initializeService(): Promise<void> {
    // Inner services are initialized by SearchServiceFacade before us.
  }

  clearStatementCache(): void {
    // No prepared statements held here.
  }

  async hybridSearch(
    options: HybridSearchOptions,
    context?: RequestContext
  ): Promise<ServiceResult<HybridSearchResult[]>> {
    const reqContext = context || this.createDefaultContext('hybridSearch');
    const startTime = performance.now();

    logService.debug('Performing hybrid search', reqContext, {
      service: 'HybridSearchService',
      operation: 'hybridSearch',
      metadata: {
        queryLength: options.query.length,
        topK: options.top_k ?? 5,
        candidateMultiplier: options.candidate_multiplier ?? 3,
      },
    });

    return this.withRetryAndContext(
      async () => this.runPipeline(options, startTime, reqContext),
      'hybridSearch',
      reqContext
    );
  }

  private async runPipeline(
    options: HybridSearchOptions,
    startTime: number,
    reqContext: RequestContext
  ): Promise<HybridSearchResult[]> {
    const topK = options.top_k ?? 5;
    const mult = options.candidate_multiplier ?? 3;
    const candidatePool = topK * mult;

    const [bm25Settled, vectorSettled] = await Promise.allSettled([
      this.fts.fullTextSearch(
        options.query,
        options.entity_types,
        candidatePool
      ),
      this.semantic.semanticSearch({
        query: options.query,
        entity_types: options.entity_types,
        limit: candidatePool,
        use_embeddings: true,
        similarity_threshold: options.similarity_threshold,
      }),
    ]);

    const bm25Ranked = extractRanked(bm25Settled);
    const vectorRanked = extractRanked(vectorSettled);

    if (bm25Ranked.length === 0 && vectorRanked.length === 0) {
      throw new HybridBothRetrieversFailedError();
    }

    const fused = rrfFusion(bm25Ranked, vectorRanked, options.rrf_k ?? 60);
    const queryTerms = options.query.trim().split(/\s+/);

    const entityMap = new Map(
      this.entityRepository
        .batchGetByIds([...fused.keys()])
        .map((e) => [e.id, e as unknown as Entity])
    );

    const boosted: ScoredCandidate[] = [];

    for (const [id, fusedScore] of fused) {
      const entity = entityMap.get(id);
      if (!entity) {
        logger.warn('Hybrid hydration: entity missing', { id });
        continue;
      }
      const { boost, matchedTerms } = headingBoost(
        entity.name,
        queryTerms,
        options.heading_boost ?? 0.05
      );
      boosted.push({
        entity,
        score: fusedScore.rrf_score + boost,
        bm25_rank: fusedScore.bm25_rank,
        vector_rank: fusedScore.vector_rank,
        boosted_terms: matchedTerms.length > 0 ? matchedTerms : undefined,
      });
    }

    const reranked = mmrRerank(boosted, topK, options.mmr_lambda ?? 0.7);
    const normalised = normaliseScores(reranked);

    const duration = performance.now() - startTime;
    trackSearchOperation('hybrid', normalised.length, duration);
    logService.info('Hybrid search completed', reqContext, {
      service: 'HybridSearchService',
      operation: 'hybridSearch',
      performance: { duration },
      metadata: { resultCount: normalised.length },
    });

    return normalised;
  }
}

function normaliseScores(rows: ScoredCandidate[]): HybridSearchResult[] {
  if (rows.length === 0) return [];
  const max = rows.reduce((m, r) => (r.score > m ? r.score : m), 0);
  // Guard against the impossible-in-practice max=0 (would divide-by-zero in
  // .map below). For any positive max — even 0.016 from raw RRF scores — we
  // want THAT value as the divisor so the top result normalises to 1.0.
  const denom = max || 1;
  return rows.map((r) => ({
    entity: r.entity,
    score: r.score / denom,
    bm25_rank: r.bm25_rank,
    vector_rank: r.vector_rank,
    boosted_terms: r.boosted_terms,
  }));
}
