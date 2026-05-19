# Hybrid Search (RRF + Heading Boost + MMR) — Implementation Plan

> Implementation plan for adding a single hybrid retrieval path to `SearchServiceFacade` that fuses FTS5 (BM25) with vector similarity, then reranks for diversity. Inspired by [girard-g/polaris](https://github.com/girard-g/polaris) (`docs/search.md`), adapted to PersonalFLOW's Knowledge Graph (entities + observations).

| Field | Value |
|---|---|
| **Date** | 2026-05-19 |
| **Status** | Proposed |
| **Owner** | _unassigned_ |
| **Reviewers** | personalflow-backend, architect-review |
| **Effort** | ~2–3 days (1 engineer) |
| **Depends on** | none (current FTS + semantic services are sufficient inputs) |
| **Related** | `docs/05-implementation/2026-05-19-sqlite-vec-native-knn.md` (independent, composes well) |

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

New channel: `kg:search:hybrid`. Wired through the existing factory-pattern handler at `src/electron/handlers/migrated/searchHandlers.ts`. Zod schema validates options. Snake_case at the IPC boundary, transformer flips to camelCase for the renderer.

---

## 6. File Plan

| Status | File | Responsibility |
|---|---|---|
| **NEW** | `src/services/kg/search/HybridSearchService.ts` | The hybrid pipeline. Composes `FullTextSearchService` + `SemanticSearchService` + new helpers. |
| **NEW** | `src/services/kg/search/helpers/rrfFusion.ts` | Pure function: takes two ranked lists, returns RRF-merged map. |
| **NEW** | `src/services/kg/search/helpers/headingBoost.ts` | Pure function: computes name-match boost per candidate. |
| **NEW** | `src/services/kg/search/helpers/mmrRerank.ts` | Pure function: MMR greedy selection given scores + embeddings. |
| **NEW** | `tests/unit/services/kg/search/helpers/rrfFusion.test.ts` | Property-based + golden tests for fusion formula. |
| **NEW** | `tests/unit/services/kg/search/helpers/mmrRerank.test.ts` | Diversity/relevance sweep + edge cases (empty selected, missing embeddings). |
| **NEW** | `tests/unit/services/kg/search/HybridSearchService.test.ts` | Composition tests with mocked FTS/vector services. |
| **NEW** | `tests/integration/kg/HybridSearch.integration.test.ts` | End-to-end against a seeded fixture KG. |
| **MODIFY** | `src/services/kg/SearchServiceFacade.ts` | Construct `HybridSearchService`; expose `hybridSearch()`; clear stmt cache. |
| **MODIFY** | `src/services/kg/SearchService.types.ts` | Add `HybridSearchOptions` + `HybridSearchResult` types. |
| **MODIFY** | `src/electron/handlers/migrated/searchHandlers.ts` | New `kg:search:hybrid` channel + Zod schema. |
| **MODIFY** | `src/preload/api/search.ts` (or equivalent renderer bridge) | Expose `window.api.search.hybrid(options)` typed via `HybridSearchOptions`. |

Total: 7 new files, 4 modifications. No migrations. No new npm dependencies.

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

### Task 2 — `HybridSearchService`

Compose the helpers + the two existing search services. Roughly 150 LOC.

```typescript
async hybridSearch(options: HybridSearchOptions): Promise<HybridSearchResult[]> {
  const topK = options.top_k ?? 5;
  const mult = options.candidate_multiplier ?? 3;
  const candidatePool = topK * mult;

  const [bm25Result, vectorResult] = await Promise.allSettled([
    this.fts.fullTextSearch(options.query, options.entity_types, candidatePool),
    this.semantic.semanticSearch({ ...options, limit: candidatePool, use_embeddings: true }),
  ]);

  // Degradation: log + fall back if one path fails
  const bm25Ranked = extractRanked(bm25Result);
  const vectorRanked = extractRanked(vectorResult);
  if (!bm25Ranked.length && !vectorRanked.length) {
    throw new SearchError('Both retrievers failed', { bm25Result, vectorResult });
  }

  const fused = rrfFusion(bm25Ranked, vectorRanked, options.rrf_k ?? 60);
  const queryTerms = options.query.trim().split(/\s+/);

  // Hydrate entity records once
  const entities = await this.entityRepository.findByIds([...fused.keys()]);

  const boosted = entities.map((e) => {
    const f = fused.get(e.id)!;
    const { boost, matchedTerms } = headingBoost(
      e.name, queryTerms, options.heading_boost ?? 0.05
    );
    return { entity: e, score: f.rrf_score + boost,
             bm25_rank: f.bm25_rank, vector_rank: f.vector_rank,
             boosted_terms: matchedTerms };
  });

  const reranked = mmrRerank(boosted, topK, options.mmr_lambda ?? 0.7);
  return normaliseScores(reranked);
}
```

### Task 3 — Facade + IPC wiring

- Construct `HybridSearchService` in `SearchServiceFacade` constructor next to the existing services
- Expose `hybridSearch` thin pass-through
- Add `kg:search:hybrid` handler with Zod schema
- Add preload bridge method

### Task 4 — Test suite

| Test | What it covers |
|---|---|
| Unit — rrfFusion | Math correctness, edge cases (empty inputs, single-source hits, `k` sensitivity) |
| Unit — headingBoost | Stopword filtering (`length >= 3`), partial matches, no-name entities |
| Unit — mmrRerank | Diversity (5 near-identical candidates → MMR drops 4), λ=1 → pure relevance, λ=0 → pure diversity |
| Unit — HybridSearchService | Degradation: FTS throws → vector-only path; vector throws → FTS-only path; both throw → error |
| Integration | Seeded KG with 50 entities; assert `hybridSearch("recruiter Stripe")` returns the seeded recruiter-at-Stripe entity in top-2 even when neither pure path puts it there |
| Integration | Duplicate scenario: 5 contacts named "John Smith" with subtly different properties → MMR returns ≤2 in top-5 (diversity check) |

### Task 5 — Documentation

- Update `docs/04-specification/patterns/kg-development-patterns.md` with a "Hybrid Search" section pointing at this doc
- Add an entry to the search architecture diagram in `docs/04-specification/04-vector-architecture.md`

---

## 8. Acceptance Criteria

1. `npm run typecheck` passes
2. `npm run lint -- --max-warnings=0` passes
3. New unit tests achieve ≥90% line coverage on the three helpers
4. Integration test demonstrates the recruiter-at-Stripe scenario lifting from pure FTS rank 8 / vector rank 6 into hybrid top-2
5. Integration test demonstrates MMR diversity on the 5-John-Smiths fixture
6. p95 latency for `hybridSearch` ≤ `max(p95(fts), p95(semantic)) + 15ms` on a 10K-entity DB (overhead is RRF map + MMR loop, both `O(candidate_pool)`)
7. Graceful degradation: killing FTS table mid-query produces a result, not a 500
8. No regression in `npm test` (full 13,400+ suite)

---

## 9. Risks & Open Questions

| Risk | Mitigation |
|---|---|
| MMR similarity requires embeddings — entities mid-backfill may have `embedding = NULL` | Skip MMR penalty for those, log a one-shot warning. Existing `EmbeddingBackfillService` will fill them in. |
| FTS5 BM25 ranks aren't monotonic across queries — comparing fused scores across sessions is not meaningful | Document explicitly. UI displays the normalised 0–1 score only. |
| `candidate_multiplier = 3` may under-fetch on long queries with rare terms | Tunable per call; consider raising the default to 4 if integration tests show recall problems. Decide at Task 4. |
| Hybrid path inherits both retrievers' bugs (e.g. FTS sanitisation edge cases) | Existing `sanitizeFtsQuery` is already defensive; reuse it. No new sanitisation surface introduced. |

### Open questions

1. Should we expose tuning parameters on the IPC boundary at all, or hardcode defaults and add a settings UI later? **Recommendation:** expose them in `HybridSearchOptions` (renderer can pass them) but the default UI uses fixed defaults until a settings story lands.
2. Should `DuplicateSearchService` consume `HybridSearchService` for the proximity step? **Recommendation:** out of scope for this PR; raise as a follow-up after benchmarks.
3. Boost `properties.company_name` separately from `name`? **Recommendation:** v1 only boosts `name`. Iterate based on user feedback.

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
