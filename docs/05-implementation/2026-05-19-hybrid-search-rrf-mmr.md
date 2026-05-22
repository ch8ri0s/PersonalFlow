# Hybrid Search (RRF + Heading Boost + MMR) — Implementation Plan

> Implementation plan for adding a single hybrid retrieval path to `SearchServiceFacade` that fuses FTS5 (BM25) with vector similarity, then reranks for diversity. Inspired by [girard-g/polaris](https://github.com/girard-g/polaris) (`docs/search.md`), adapted to PersonalFLOW's Knowledge Graph (entities + observations).

| Field | Value |
|---|---|
| **Date** | 2026-05-19 |
| **Status** | Reviewed; implementation-ready |
| **Owner** | _unassigned_ |
| **Reviewers** | personalflow-backend (review 2026-05-19), architect-review |
| **Effort** | ~2.5–3.5 days (1 engineer) — bumped from 2–3 days after review added the wiring tasks |
| **Depends on** | none (current FTS + semantic services are sufficient inputs) |
| **Related** | `docs/05-implementation/2026-05-19-sqlite-vec-native-knn.md` (independent, composes well) |

> **Review history.** Initial draft 2026-05-19. Implementation review by `personalflow-backend` agent on the same day identified five BLOCKER-class gaps (undefined `extractRanked` helper, undefined `SearchError`, missing `limit` arg on `FullTextSearchService.fullTextSearch`, return-type mismatch with the facade's `ServiceResult<T>` envelope, ambiguity over whether `HybridSearchService` constructs or injects the inner services). Sections 6, 6.5, 7 (Task 2 code sample), 7.6, and 9 were rewritten to resolve. The algorithm in section 3 was not changed.

---

## 1. Context

PersonalFLOW currently exposes **two separate retrieval paths** through `SearchServiceFacade`:

| Method | Backed by | Strength | Weakness |
|---|---|---|---|
| `fullTextSearch(query, entityTypes)` | `FullTextSearchService` → `entities_fts` (FTS5/BM25) | Exact-name matches, structured properties | Misses semantic intent ("the recruiter from Stripe") |
| `semanticSearch(options)` | `SemanticSearchService` → `IVectorRepository` (cosine) | Intent / paraphrase recall | Misses exact tokens; ranks "John Smith" below near-name embeddings |

The two are never combined. Callers must pick one, which forces a recall/precision tradeoff at the API layer. Polaris solves the same problem for Markdown docs by running both retrievers in parallel and fusing with **Reciprocal Rank Fusion (RRF)** + heading boost + **Maximal Marginal Relevance (MMR)** diversity reranking. The same pattern maps cleanly to KG entities.

### Why now

- DuplicateSearch UX has multiple complaints of "five near-identical candidates at the top." MMR diversity directly addresses this.
- Search results for natural-language queries ("who at Stripe did I meet last quarter?") underperform user expectations; a hybrid path closes the gap without changing the embedding model.
- Both retrievers already exist in isolation — fusion is a pure composition exercise with no new dependencies.

---

## 2. Goal

Introduce `SearchServiceFacade.hybridSearch(options)` returning a single ranked `SearchResult[]` that combines BM25 + vector scores. **Existing `fullTextSearch` and `semanticSearch` methods remain untouched** for callers that need pure-modality results.

### Non-goals

- Replacing `fullTextSearch` or `semanticSearch`. Both stay.
- Adding new embedding models or chunk-level retrieval (entities are the unit).
- Cross-database fusion (single KG database only).
- Query-time learned reranking (no ML rerankers — stays pure formula).

---

## 3. Algorithm Specification

### 3.1 Pipeline

```mermaid
flowchart LR
    Q[Query string] --> P1[Generate query embedding]
    Q --> A[FTS5 BM25<br/>top_k × candidate_multiplier]
    P1 --> B[Vector KNN<br/>top_k × candidate_multiplier]
    A --> RRF[Reciprocal Rank Fusion]
    B --> RRF
    RRF --> HB[Heading / name-match boost]
    HB --> MMR[MMR diversity rerank]
    MMR --> N[Normalise to 0–1]
    N --> R[Top-k results]
```

### 3.2 RRF score formula

For each candidate `d`:

```
rrf(d) = 1 / (k + rank_bm25(d)) + 1 / (k + rank_vector(d))
```

- `k = 60` (Polaris default, also the most cited RRF constant in literature)
- A candidate present in only one ranking still contributes one term (no zero penalty for single-modality hits)
- Each retriever fetches `top_k × candidate_multiplier` candidates (default `candidate_multiplier = 3`)

### 3.3 Heading / name-match boost

Polaris boosts chunks whose heading contains query terms. PersonalFLOW's analogue: boost entities whose **`name`** (or top-level structured property like `company_name`) contains query terms.

```
boost(d) = heading_boost * (matched_terms_in_name(d) / total_query_terms)
score(d) = rrf(d) + boost(d)
```

- Only terms with `length >= 3` contribute (drops "a", "of", "to" noise)
- `heading_boost = 0.05` (Polaris default; tunable)

### 3.4 MMR diversity rerank

Greedy selection (Carbonell & Goldstein 1998):

```
mmr(d, selected) = λ * score(d) − (1 − λ) * max_sim(d, selected)
```

- `λ = 0.7` (relevance 70%, diversity 30%)
- `max_sim` is cosine similarity between `d`'s embedding and embeddings of already-selected results
- Iterates until `top_k` selected or candidates exhausted

### 3.5 Score normalisation

Final step: divide all scores by `max(scores)` so the top result always equals `1.000`. Stable, comparable across queries, matches Polaris's UX. Raw scores remain available via an internal `hybridSearchRaw` method for diagnostics.

### 3.6 Default parameters

| Parameter | Default | Override via |
|---|---|---|
| `top_k` | 5 | `options.top_k` |
| `candidate_multiplier` | 3 | `options.candidate_multiplier` |
| `rrf_k` | 60 | `options.rrf_k` |
| `heading_boost` | 0.05 | `options.heading_boost` |
| `mmr_lambda` | 0.7 | `options.mmr_lambda` |

---

## 4. Graceful Degradation

Follow the Polaris pattern: degrade rather than fail.

| Failure | Behaviour |
|---|---|
| FTS table missing / query malformed | Log warn, fall back to vector-only; no MMR is fine (still emit `score = rrf_vector_only`) |
| Vector repository unavailable / embedding generation fails | Log warn, fall back to FTS-only |
| Both fail | Surface `ServiceResult` error (last-resort) |
| MMR cannot compute similarity (no embedding stored for a result) | Skip diversity penalty for that candidate; do not drop it |

---

## 5. API Contract

### 5.1 New types

Add to `src/services/kg/SearchService.types.ts`:

```typescript
export interface HybridSearchOptions {
  query: string;
  entity_types?: EntityType[];
  top_k?: number;                 // default 5
  candidate_multiplier?: number;  // default 3
  rrf_k?: number;                 // default 60
  heading_boost?: number;         // default 0.05
  mmr_lambda?: number;            // default 0.7
  similarity_threshold?: number;  // applied to vector candidates only
}

export interface HybridSearchResult<T = Entity> extends SearchResult<T> {
  score: number;                  // normalised to [0, 1]
  bm25_rank?: number;             // 1-indexed; undefined if not in BM25 results
  vector_rank?: number;           // 1-indexed; undefined if not in vector results
  boosted_terms?: string[];       // query terms that triggered name-match boost
}
```

### 5.2 New facade method

```typescript
// SearchServiceFacade.ts
async hybridSearch(
  options: HybridSearchOptions,
  context?: RequestContext
): Promise<ServiceResult<HybridSearchResult[]>>
```

### 5.3 IPC channel

New channel: `kg:search:hybrid`. Wired through the existing factory-pattern handler at `src/electron/handlers/migrated/searchHandlers.ts`. Zod schema (`searchHybridSchema`) lives in `src/electron/validation/searchSchemas.ts` next to siblings. Rate limit 60/min. Snake_case at the IPC boundary; the preload bridge at `src/main/preload/search.ts` translates from renderer-facing camelCase. **Full wiring code samples in §7 Task 6a–6g.**

---

## 6. File Plan

> Revised after `personalflow-backend` review on 2026-05-19. The original draft listed `src/preload/api/search.ts` (does not exist), omitted the Zod-schema file, conflated the helpers' test directory, and left FTS5 limit/metrics widening unspecified.

| Status | File | Responsibility |
|---|---|---|
| **NEW** | `src/services/kg/search/HybridSearchService.ts` | `extends BaseService`. Constructor takes `(db, fts, semantic, transformersService?, vectorRepository?)`. Returns `ServiceResult<HybridSearchResult[]>`. See §6.5. |
| **NEW** | `src/services/kg/search/helpers/rrfFusion.ts` | Pure function: takes two `RankedCandidate[]`, returns `Map<string, FusedScore>`. |
| **NEW** | `src/services/kg/search/helpers/headingBoost.ts` | Pure function: computes name-match boost per candidate. |
| **NEW** | `src/services/kg/search/helpers/mmrRerank.ts` | Pure function: MMR greedy selection. Accepts `Buffer \| Float32Array` embeddings and converts internally via `new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4)`. |
| **NEW** | `src/services/kg/search/helpers/rankExtraction.ts` | Pure function projecting `PromiseSettledResult<ServiceResult<SearchResult[]>>` → `RankedCandidate[]` using array index as rank. Replaces the undefined `extractRanked` referenced in the original draft. |
| **NEW** | `tests/unit/services/kg/search/HybridSearchService.test.ts` | Composition tests with mocked FTS/vector services. |
| **NEW** | `tests/unit/services/kg/search/rrfFusion.test.ts` | Property + golden tests for fusion formula. Co-located with the other search-service unit tests (flat directory, no `helpers/` subdir — matches existing `EntitySearchService.test.ts`). |
| **NEW** | `tests/unit/services/kg/search/headingBoost.test.ts` | Stopword filtering (`length >= 3`), partial matches, no-name entities. |
| **NEW** | `tests/unit/services/kg/search/mmrRerank.test.ts` | Diversity/relevance sweep; `λ=1` (pure relevance) and `λ=0` (pure diversity) extremes; missing-embedding skip. |
| **NEW** | `tests/integration/kg/hybrid-search.test.ts` | End-to-end against a seeded fixture via `tests/helpers/facade-factory.ts`. No `.integration.` infix — matches the dir convention. |
| **MODIFY** | `src/services/kg/SearchServiceFacade.ts:88-118` | Construct `HybridSearchService` injecting `this.fullTextSearchService` + `this.semanticSearchService` (so FTS5 is not double-initialised). Expose `hybridSearch()` passthrough. No `clearStatementCache()` propagation needed (HybridSearchService holds no prepared statements). |
| **MODIFY** | `src/services/kg/SearchService.types.ts` | Add `HybridSearchOptions` + `HybridSearchResult` types. |
| **MODIFY** | `src/services/kg/search/index.ts` | Re-export `HybridSearchService` + types. |
| **MODIFY** | `src/services/kg/search/FullTextSearchService.ts:117` | Accept an optional `limit` arg + add `LIMIT ?` to the FTS5 SQL (existing query at line 158 has no `LIMIT`; LIKE fallback at line 84 already does). Required so hybrid can request its candidate pool without pulling the full FTS result set. |
| **MODIFY** | `src/electron/validation/searchSchemas.ts:82-94` | Add `searchHybridSchema` and `hybrid: searchHybridSchema` to the `searchSchemas` map. |
| **MODIFY** | `src/electron/handlers/migrated/searchHandlers.ts:85-166` | New `kg:search:hybrid` factory registration inside `registerAdvancedSearchHandlers`. Rate-limit 60/min (between semantic's 100 and duplicate's 50). |
| **MODIFY** | `src/main/preload/search.ts:17` | Append `hybrid(query, options)` to `searchAPI`. camelCase ↔ snake_case translation at the IPC boundary (see `companyDashboard` example at lines 31–51). |
| **MODIFY** | `src/utils/metrics/MetricsMiddleware.ts:377` | Widen `trackSearchOperation` union to `'semantic' \| 'keyword' \| 'duplicate' \| 'hybrid'`. |

**Total: 10 new files, 7 modifications. No migrations. No new npm dependencies.**

Notes:
- `src/main/preload/helpers/channels.ts` does **not** change — the `'kg:'` prefix already covers `kg:search:hybrid` (see `ALLOWED_CHANNEL_PREFIXES`).
- Tests live flat under `tests/unit/services/kg/search/` (matching `EntitySearchService.test.ts`), not under a `helpers/` subdirectory.

---

## 6.5 Service Skeleton

Mirror the structure of `src/services/kg/search/SemanticSearchService.ts`. Required scaffolding:

```typescript
// src/services/kg/search/HybridSearchService.ts
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { Entity, EntityType } from '../EntityService.types';
import type { RequestContext } from '../../../types/RequestContext';
import type { TransformersService } from '../TransformersService';
import type { IVectorRepository } from '../../../repositories/interfaces/IVectorRepository';
import { logger } from '../../../utils/logger';
import { logService } from '../../../utils/logging';
import { trackSearchOperation } from '../../../utils/metrics';
import { EntityRepository } from '../../../repositories/EntityRepository';
import type { FullTextSearchService } from './FullTextSearchService';
import type { SemanticSearchService } from './SemanticSearchService';
import type { SearchResult } from './SemanticSearchService';
import type { HybridSearchOptions, HybridSearchResult } from '../SearchService.types';
import { rrfFusion, type RankedCandidate } from './helpers/rrfFusion';
import { headingBoost } from './helpers/headingBoost';
import { mmrRerank } from './helpers/mmrRerank';
import { extractRanked } from './helpers/rankExtraction';

export class HybridSearchService extends BaseService {
  private readonly entityRepository: EntityRepository;

  constructor(
    db: IDatabaseAccess,
    private readonly fts: FullTextSearchService,
    private readonly semantic: SemanticSearchService,
    private readonly transformersService?: TransformersService,
    private readonly vectorRepository?: IVectorRepository,
  ) {
    super('HybridSearchService', db as any);
    this.entityRepository = new EntityRepository(db);
  }

  protected async initializeService(): Promise<void> {
    // No additional initialization — both inner services are initialized
    // by SearchServiceFacade.initializeService() before this one.
  }

  clearStatementCache(): void {
    // No prepared statements held here. SearchServiceFacade clears the
    // inner FTS and EntitySearch caches directly.
  }

  async hybridSearch(
    options: HybridSearchOptions,
    context?: RequestContext,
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
      reqContext,
    );
  }

  // private runPipeline(...) implements the algorithm — see §7 Task 2.
}
```

Key invariants codified by this skeleton:

| Concern | Resolution |
|---|---|
| Base class | `extends BaseService` per every sibling in `src/services/kg/search/*` (e.g. `FullTextSearchService.ts:21`, `SemanticSearchService.ts:42`). |
| Return type | `Promise<ServiceResult<HybridSearchResult[]>>` — facade can be a thin passthrough, matching `SemanticSearchService.semanticSearch()` (`SemanticSearchService.ts:67-70`). |
| Request context | Optional `context?: RequestContext` parameter; default created via `this.createDefaultContext('hybridSearch')`. |
| Error handling | `this.withRetryAndContext` catches thrown `Error` and converts to `ServiceResult.error` (see `BaseService.ts:351-369`). No custom `SearchError` class. |
| Dependency injection | Inner services are **injected by `SearchServiceFacade`**, not constructed here. Avoids double FTS5 rebuild (`FullTextSearchService.initializeFTS():239`). |
| Parameter cap | Five constructor params is the ESLint `max-params: 5` ceiling (`eslint.config.js:121`). Sixth dependency must move to an options object. |

`SearchServiceFacade` (`src/services/kg/SearchServiceFacade.ts:88-118`) constructs hybrid as:

```typescript
this.hybridSearchService = new HybridSearchService(
  db,
  this.fullTextSearchService,
  this.semanticSearchService,
  transformersService,
  vectorRepository,
);
```

---

## 7. Task Breakdown

### Task 1 — Pure helpers (TDD)

Build the three pure helpers first; they have no dependencies on the database, services, or IPC. Easy to test exhaustively.

**`rrfFusion.ts`**
```typescript
export interface RankedCandidate { id: string; rank: number; }
export interface FusedScore { id: string; rrf_score: number;
  bm25_rank?: number; vector_rank?: number; }

export function rrfFusion(
  bm25: RankedCandidate[],
  vector: RankedCandidate[],
  k: number = 60
): Map<string, FusedScore> {
  const out = new Map<string, FusedScore>();
  for (const c of bm25) {
    out.set(c.id, { id: c.id, rrf_score: 1 / (k + c.rank), bm25_rank: c.rank });
  }
  for (const c of vector) {
    const existing = out.get(c.id);
    const term = 1 / (k + c.rank);
    if (existing) {
      existing.rrf_score += term;
      existing.vector_rank = c.rank;
    } else {
      out.set(c.id, { id: c.id, rrf_score: term, vector_rank: c.rank });
    }
  }
  return out;
}
```

Tests cover: identical lists (sum doubles), disjoint lists (each entry has single term), missing rank handling, `k` parameter influence.

**`headingBoost.ts`**
```typescript
export function headingBoost(
  name: string | null | undefined,
  queryTerms: string[],
  boostFactor: number = 0.05
): { boost: number; matchedTerms: string[] } {
  if (!name || queryTerms.length === 0) return { boost: 0, matchedTerms: [] };
  const haystack = name.toLowerCase();
  const eligible = queryTerms.filter((t) => t.length >= 3);
  if (eligible.length === 0) return { boost: 0, matchedTerms: [] };
  const matched = eligible.filter((t) =>
    haystack.includes(t.toLowerCase())
  );
  return {
    boost: boostFactor * (matched.length / eligible.length),
    matchedTerms: matched,
  };
}
```

**`mmrRerank.ts`** — greedy loop, cosine similarity between embeddings. Pure function; takes candidates with optional embeddings.

### Task 2 — `HybridSearchService.runPipeline`

Compose the helpers + the two existing search services. Roughly 150 LOC. The skeleton is in §6.5; this is the pipeline body invoked from `withRetryAndContext`. Code sample below was rewritten after the 2026-05-19 review to fix five blockers in the original draft (undefined `extractRanked` / `SearchError`, async `findByIds` with unsafe non-null assertion, missing FTS `limit` arg, bare-array return type).

```typescript
// inside HybridSearchService
private async runPipeline(
  options: HybridSearchOptions,
  startTime: number,
  reqContext: RequestContext,
): Promise<HybridSearchResult[]> {
  const topK = options.top_k ?? 5;
  const mult = options.candidate_multiplier ?? 3;
  const candidatePool = topK * mult;

  const [bm25Settled, vectorSettled] = await Promise.allSettled([
    // Task 6f adds the third `limit` arg to fullTextSearch.
    this.fts.fullTextSearch(options.query, options.entity_types, candidatePool),
    this.semantic.semanticSearch({
      query: options.query,
      entity_types: options.entity_types,
      limit: candidatePool,
      use_embeddings: true,
      similarity_threshold: options.similarity_threshold,
    }),
  ]);

  const bm25Ranked = extractRanked(bm25Settled);   // []  if rejected / unsuccessful
  const vectorRanked = extractRanked(vectorSettled); // [] if rejected / unsuccessful

  if (bm25Ranked.length === 0 && vectorRanked.length === 0) {
    // BaseService.withRetryAndContext catches and wraps in ServiceResult.error.
    throw new Error(
      'Hybrid search: both BM25 and vector retrievers returned no candidates',
    );
  }

  const fused = rrfFusion(bm25Ranked, vectorRanked, options.rrf_k ?? 60);
  const queryTerms = options.query.trim().split(/\s+/);

  // Sync hydration — matches SemanticSearchService.hydrateVectorResults
  // (SemanticSearchService.ts:227). Filters out is_current = 0 rows.
  const entityMap = new Map(
    this.entityRepository.batchGetByIds([...fused.keys()]).map((e) => [e.id, e]),
  );

  const boosted: Array<{
    entity: Entity;
    score: number;
    bm25_rank?: number;
    vector_rank?: number;
    boosted_terms?: string[];
  }> = [];

  for (const [id, fusedScore] of fused) {
    const entity = entityMap.get(id);
    if (!entity) {
      // Soft-deleted between candidate fetch and hydration. Skip; do not crash.
      logger.warn('Hybrid hydration: entity missing', { id });
      continue;
    }
    const { boost, matchedTerms } = headingBoost(
      entity.name,
      queryTerms,
      options.heading_boost ?? 0.05,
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
```

Notes:

- `trackSearchOperation('hybrid', …)` requires the metrics union widening in Task 6e. Without it the line fails typecheck.
- `extractRanked` is a pure helper (`helpers/rankExtraction.ts`). It returns `[]` for any unsuccessful or rejected promise; the both-empty case becomes the explicit `throw` above.
- `batchGetByIds` is synchronous and is the established hydration path for search services. Do not switch to async `findByIds` — see review issue 2.5.
- MMR similarity needs embeddings for selected candidates. `Entity.embedding` is `Buffer` (`entity.types.ts:46`); `mmrRerank` accepts both `Buffer` and `Float32Array`, converting via `new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4)`. Entities with `embedding === null` (mid-backfill) skip the diversity penalty rather than being dropped from results.

### Task 3 — Facade wiring

In `SearchServiceFacade.ts:88-118`, after the existing service constructions, add:

```typescript
this.hybridSearchService = new HybridSearchService(
  db,
  this.fullTextSearchService,
  this.semanticSearchService,
  transformersService,
  vectorRepository,
);
```

In `SearchServiceFacade.initializeService()` (line ~120), add `await this.hybridSearchService.initialize();` after the existing two `initialize()` calls. Then expose the thin passthrough:

```typescript
async hybridSearch(
  options: HybridSearchOptions,
  context?: RequestContext,
): Promise<ServiceResult<HybridSearchResult[]>> {
  return this.hybridSearchService.hybridSearch(options, context);
}
```

No `clearStatementCache` change needed — `HybridSearchService` holds no prepared statements.

### Task 4 — Test suite

| Test | What it covers |
|---|---|
| Unit — rrfFusion | Math correctness, edge cases (empty inputs, single-source hits, `k` sensitivity) |
| Unit — headingBoost | Stopword filtering (`length >= 3`), partial matches, no-name entities |
| Unit — mmrRerank | Diversity (5 near-identical candidates → MMR drops 4), λ=1 → pure relevance, λ=0 → pure diversity, `Buffer` input accepted, missing-embedding candidates kept (no diversity penalty) |
| Unit — rankExtraction | `PromiseSettledResult` rejected → `[]`. Fulfilled with `ServiceResult.success = false` → `[]`. Fulfilled success → array index becomes rank starting at 1. |
| Unit — HybridSearchService | Degradation: FTS throws → vector-only path; vector throws → FTS-only path; both throw → `ServiceResult.error`. Mocks for `fts`, `semantic`, `vectorRepository`, `transformersService`. |
| Integration | Seeded KG with 50 entities; assert `hybridSearch("recruiter Stripe")` returns the seeded recruiter-at-Stripe entity in top-2 even when neither pure path puts it there |
| Integration | Duplicate scenario: 5 contacts named "John Smith" with subtly different properties → MMR returns ≤2 in top-5 (diversity check) |
| Integration | Soft-delete race: an entity present in FTS results but `is_current = 0` by hydration time is skipped (logger warns; no crash). |

### Task 5 — Documentation

- Update `docs/04-specification/patterns/kg-development-patterns.md` with a "Hybrid Search" section pointing at this doc
- Add an entry to the search architecture diagram in `docs/04-specification/04-vector-architecture.md`

### Task 6 — IPC + preload wiring

> Added after 2026-05-19 review. Original draft conflated all wiring into a single bullet under Task 3; reviewer flagged the schema location, rate limit, `SERVICE_UNAVAILABLE` fallback, preload path, and metrics widening as missing detail.

#### 6a. Types (`src/services/kg/SearchService.types.ts`)

Add after the `SemanticSearchOptions` block (~line 49):

```typescript
export interface HybridSearchOptions {
  query: string;
  entity_types?: EntityType[];
  top_k?: number;
  candidate_multiplier?: number;
  rrf_k?: number;
  heading_boost?: number;
  mmr_lambda?: number;
  similarity_threshold?: number;
}

export interface HybridSearchResult<T = Entity> extends SearchResult<T> {
  score: number;
  bm25_rank?: number;
  vector_rank?: number;
  boosted_terms?: string[];
}
```

#### 6b. Zod schema (`src/electron/validation/searchSchemas.ts`)

Add before the `export const searchSchemas` block:

```typescript
export const searchHybridSchema = z.object({
  query: z.string().min(1),
  entity_types: z.array(entityTypeSchema).optional(),
  top_k: z.number().int().positive().max(50).optional().default(5),
  candidate_multiplier: z.number().int().min(1).max(10).optional().default(3),
  rrf_k: z.number().int().positive().optional().default(60),
  heading_boost: z.number().min(0).max(1).optional().default(0.05),
  mmr_lambda: z.number().min(0).max(1).optional().default(0.7),
  similarity_threshold: z.number().min(0).max(1).optional(),
});
```

And to the `searchSchemas` map (~line 82-94): `hybrid: searchHybridSchema`.

#### 6c. IPC handler (`src/electron/handlers/migrated/searchHandlers.ts`)

Inside `registerAdvancedSearchHandlers` (~line 85), after the `kg:search:fullText` block:

```typescript
factory.register({
  channel: 'kg:search:hybrid',
  schema: schemas.search.hybrid,
  rateLimit: { maxRequests: 60, windowMs: 60000 },
  handler: async (params) => {
    logger.debug('Hybrid search', params);
    const result = await services.kgSearchService?.hybridSearch({
      query: params.query,
      entity_types: params.entity_types,
      top_k: params.top_k,
      candidate_multiplier: params.candidate_multiplier,
      rrf_k: params.rrf_k,
      heading_boost: params.heading_boost,
      mmr_lambda: params.mmr_lambda,
      similarity_threshold: params.similarity_threshold,
    });
    if (!result) {
      return {
        success: false,
        error: 'Search service not available',
        code: 'SERVICE_UNAVAILABLE' as const,
      };
    }
    return result;
  },
});
```

Rate-limit budget (60/min) sits between semantic (100) and duplicate (50) — hybrid is more expensive than semantic but cheaper than duplicate detection.

#### 6d. Preload bridge (`src/main/preload/search.ts`)

Append to `searchAPI`. Renderer-facing surface is camelCase; IPC payload is snake_case (codified in `docs/04-specification/patterns/naming-conventions.md`):

```typescript
hybrid: (
  query: string,
  options?: {
    entityTypes?: string[];
    topK?: number;
    candidateMultiplier?: number;
    rrfK?: number;
    headingBoost?: number;
    mmrLambda?: number;
    similarityThreshold?: number;
  },
) =>
  ipcRenderer.invoke('kg:search:hybrid', {
    query,
    entity_types: options?.entityTypes,
    top_k: options?.topK,
    candidate_multiplier: options?.candidateMultiplier,
    rrf_k: options?.rrfK,
    heading_boost: options?.headingBoost,
    mmr_lambda: options?.mmrLambda,
    similarity_threshold: options?.similarityThreshold,
  }),
```

Matches the existing `companyDashboard` translation pattern at `src/main/preload/search.ts:31-51`. No change to `src/main/preload/helpers/channels.ts` — `'kg:'` prefix already covers `kg:search:hybrid`.

#### 6e. Metrics widening (`src/utils/metrics/MetricsMiddleware.ts:377`)

One-line change to the `trackSearchOperation` signature:

```typescript
searchType: 'semantic' | 'keyword' | 'duplicate' | 'hybrid',
```

Without this the `trackSearchOperation('hybrid', …)` call inside `HybridSearchService.runPipeline` fails typecheck.

#### 6f. FullText `limit` arg (`src/services/kg/search/FullTextSearchService.ts:117`)

Add an optional `limit` parameter and append `LIMIT ?` to the FTS5 SQL at line ~158:

```typescript
async fullTextSearch(
  query: string,
  entityTypes?: EntityType[],
  limit?: number, // NEW
): Promise<ServiceResult<SearchResult[]>>
```

The LIKE fallback at line 84 already has a hardcoded `LIMIT 50`; lift that to use the same parameter so behaviour is symmetric. Document a sensible default cap (e.g. 100) when `limit` is omitted, to avoid regressing existing callers.

#### 6g. Re-export (`src/services/kg/search/index.ts`)

```typescript
export { HybridSearchService } from './HybridSearchService';
export type { HybridSearchOptions, HybridSearchResult } from '../SearchService.types';
```

### Task 7 — Integration test setup

Use the canonical fixture builder at `tests/helpers/facade-factory.ts` rather than constructing services by hand. The pattern (see `tests/integration/kg/EntityServiceFacade.test.ts:24`):

```typescript
import { createSearchServiceFacade } from '../../helpers/facade-factory';
import { createTestDatabase } from '../../helpers/testDatabase';

let db: DatabaseService;
let facade: SearchServiceFacade;

beforeEach(async () => {
  db = await createTestDatabase();
  facade = createSearchServiceFacade(
    db,
    /* mock transformersService */,
    /* mock vectorRepository */,
  );
  await facade.initialize();
  // Seed: 50 entities, including 1 recruiter-at-Stripe and 5 John Smiths.
});
```

If `createSearchServiceFacade` does not exist in `facade-factory.ts` yet, add it alongside the existing `createEntityServiceFacade` / `createRelationshipServiceFacade` helpers.

Use **mock** embeddings (deterministic vectors per known seed) so the test is stable across machines and CI — see open question 4 in §9. Real Transformers.js inside Vitest adds 5–10s per test and is non-deterministic without seeding.

---

## 8. Acceptance Criteria

1. `npm run typecheck` passes
2. `npm run lint -- --max-warnings=0` passes
3. New unit tests achieve ≥90% line coverage on the four pure helpers (`rrfFusion`, `headingBoost`, `mmrRerank`, `rankExtraction`)
4. Integration test demonstrates the recruiter-at-Stripe scenario lifting from pure FTS rank 8 / vector rank 6 into hybrid top-2
5. Integration test demonstrates MMR diversity on the 5-John-Smiths fixture
6. Integration test demonstrates soft-delete race tolerance (entity removed between FTS hit and hydration is skipped, not crashed on)
7. p95 latency for `hybridSearch` ≤ `max(p95(fts), p95(semantic)) + 15ms` on a 10K-entity DB (overhead is RRF map + MMR loop, both `O(candidate_pool)`)
8. Graceful degradation: killing FTS table mid-query produces a result, not a thrown error to the caller (`ServiceResult.error` instead, or vector-only `ServiceResult.success`)
9. All pre-existing tests still pass and newly added tests pass (full `npm test` suite)

---

## 9. Risks & Open Questions

> Risks 5–8 and open questions 4–7 added 2026-05-19 after implementation review.

| Risk | Mitigation |
|---|---|
| MMR similarity requires embeddings — entities mid-backfill may have `embedding = NULL` | Skip MMR penalty for those, log a one-shot warning. Existing `EmbeddingBackfillService` will fill them in. |
| FTS5 BM25 ranks aren't monotonic across queries — comparing fused scores across sessions is not meaningful | Document explicitly. UI displays the normalised 0–1 score only. |
| `candidate_multiplier = 3` may under-fetch on long queries with rare terms | Tunable per call; consider raising the default to 4 if integration tests show recall problems. Decide at Task 4. |
| Hybrid path inherits both retrievers' bugs (e.g. FTS sanitisation edge cases) | Existing `sanitizeFtsQuery` (`FullTextSearchService.ts:70`) is already defensive; reuse it. No new sanitisation surface introduced. |
| `FullTextSearchService.fullTextSearch` has no `limit` parameter (`FullTextSearchService.ts:117-120`) — without Task 6f, hybrid pulls the full FTS result set into memory | Task 6f adds the optional `limit` arg + `LIMIT ?` clause. If deferred, `rankExtraction` must clamp the result to `topK * candidateMultiplier` before fusion. First option preferred. |
| `Entity.embedding` is `Buffer` (`entity.types.ts:46`) but cosine helpers in `mmrRerank` typically want `Float32Array` | `mmrRerank` accepts both; converts via `new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4)`. Reference reverse direction in `SqliteVecRepository.ts:49`. |
| Double FTS5 initialisation if `HybridSearchService` constructs its own `FullTextSearchService` instead of receiving the facade's instance | `HybridSearchService` constructor receives `this.fullTextSearchService` and `this.semanticSearchService` from `SearchServiceFacade`. Codified in §6.5. |
| `trackSearchOperation` type union does not include `'hybrid'` (`MetricsMiddleware.ts:377`) | One-line widen in Task 6e. Failing to land this drops hybrid-search metrics from the dashboard (or fails typecheck if cast). |

### Open questions

1. Should we expose tuning parameters on the IPC boundary at all, or hardcode defaults and add a settings UI later? **Recommendation:** expose them in `HybridSearchOptions` (renderer can pass them) but the default UI uses fixed defaults until a settings story lands.
2. Should `DuplicateSearchService` consume `HybridSearchService` for the proximity step? **Recommendation:** out of scope for this PR; raise as a follow-up after benchmarks.
3. Boost `properties.company_name` separately from `name`? **Recommendation:** v1 only boosts `name`. Iterate based on user feedback.
4. Should the integration test enable real `transformersService` + `vectorRepository`, or use the mock-AI helpers at `tests/helpers/mock-ai-services.ts`? **Recommendation:** use mock embeddings (deterministic vectors per known seed) so test results are stable across machines. Real Transformers.js inside Vitest adds 5–10s per test and is non-deterministic without seeding.
5. Should `HybridSearchService` expose a `hybridSearchRaw()` method (referenced in §3.5) for diagnostics, or only the normalised public method? **Recommendation:** add `hybridSearchRaw()` as `protected` on the service class only — never expose via the facade. Diagnostics consumers can subclass for tests. Keeps the IPC surface narrow.
6. Should `kg:search:semantic` and `kg:search:fullText` start delegating to `hybridSearch` with extreme `mmr_lambda` (1.0 for relevance-only) and a single retriever toggle? **Recommendation:** stay independent for v1. Folding pure-modality queries into the hybrid pipeline adds latency for callers that explicitly want one retriever (e.g. `DuplicateSearchService.findVectorDuplicates`). Revisit if/when telemetry shows hybrid dominates.
7. Where should `extractRanked` live — colocated inside `HybridSearchService` or as a sibling pure function? **Recommendation:** `helpers/rankExtraction.ts` (new file) as a pure function. Keeps `HybridSearchService` orchestration-only and makes the projection independently testable. Already reflected in the §6 file plan.

---

## 10. Rollout

- Ship behind no flag — pure additive surface, no callers change
- Add to the `SearchServiceFacade` public API doc
- Land alongside the dedupe team's next iteration so they can opt in to MMR diversity in suggestion lists

---

## 11. References

- Polaris search algorithm: <https://github.com/girard-g/polaris/blob/main/docs/search.md>
- RRF: Cormack, Clarke, Buettcher (2009), "Reciprocal Rank Fusion outperforms Condorcet and individual rank learning methods"
- MMR: Carbonell & Goldstein (1998), "The Use of MMR, Diversity-Based Reranking for Reordering Documents and Producing Summaries"
- PersonalFLOW current search: `src/services/kg/SearchServiceFacade.ts:152` (semantic), `:238` (FTS)
