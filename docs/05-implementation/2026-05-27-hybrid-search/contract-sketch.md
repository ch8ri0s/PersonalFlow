# Contract sketch — Hybrid Search (RRF + Heading Boost + MMR)

> Beat 2 contract draft. The slice ships an in-process IPC channel, not an HTTP API, so this sketch stays as Markdown — no OpenAPI artefact. The Zod schema in `src/electron/validation/searchSchemas.ts` is the executable companion CI reads from.

**Tribe:** PersonalFlow · **Slice owner:** Olivier · **Framed:** 2026-05-27 · **Frame doc:** [`frame.md`](./frame.md)

---

## 1. Boundary

Renderer (React + `window.api.search.hybrid()`) ↔ Electron main process (`SearchServiceFacade.hybridSearch` → `HybridSearchService`).

The contract has **two surfaces** because of the PersonalFlow snake/camel boundary (CLAUDE.md non-negotiable):

- **Renderer-facing API** (camelCase) — exposed via `src/main/preload/search.ts`.
- **IPC payload** (snake_case) — validated by Zod schema in `src/electron/validation/searchSchemas.ts`.

The preload bridge is itself a contract surface: it MUST be a pure, total translation between the two shapes (no defaulting, no field-dropping). Renderer-side fields with `undefined` map to absent IPC fields, not to `null`.

## 2. Direction

Renderer → main, asynchronous via `ipcRenderer.invoke()` returning `Promise<ServiceResult<HybridSearchResult[]>>`. No streaming, no progress events — single round-trip.

## 3. The shape

### Renderer-facing request (camelCase)

```ts
// src/main/preload/search.ts
search.hybrid(
  query: string,
  options?: {
    entityTypes?: EntityType[];          // optional filter; same as kg:search:semantic
    topK?: number;                       // default 5;  max 50
    candidateMultiplier?: number;        // default 3;  range 1–10
    rrfK?: number;                       // default 60; any positive int
    headingBoost?: number;               // default 0.05; range 0–1
    mmrLambda?: number;                  // default 0.7;  range 0–1 (1 = pure relevance, 0 = pure diversity)
    similarityThreshold?: number;        // default unset; range 0–1; applied to vector candidates only
  },
): Promise<ServiceResult<HybridSearchResult[]>>;
```

### IPC payload (snake_case) — what crosses the contextBridge

```ts
// validated by searchHybridSchema in src/electron/validation/searchSchemas.ts
type HybridSearchIPCPayload = {
  query: string;                         // min 1 char
  entity_types?: EntityType[];
  top_k?: number;                        // default 5;  max 50
  candidate_multiplier?: number;         // default 3;  range 1–10
  rrf_k?: number;                        // default 60
  heading_boost?: number;                // default 0.05; range 0–1
  mmr_lambda?: number;                   // default 0.7;  range 0–1
  similarity_threshold?: number;         // range 0–1
};
```

### Response — success

```ts
type ServiceResult<T> = {
  success: true;
  data: T;
  error: undefined;
  metadata?: {
    requestId: string;
    service: 'SearchServiceFacade';
    operation: 'hybridSearch';
  };
};

type HybridSearchResult<T = Entity> = SearchResult<T> & {
  score: number;            // normalised to [0, 1]; top result == 1.000
  bm25_rank?: number;       // 1-indexed; undefined if not in BM25 candidate list
  vector_rank?: number;     // 1-indexed; undefined if not in vector candidate list
  boosted_terms?: string[]; // query terms (length >= 3) found in entity.name
};
```

### Response — error

```ts
type ServiceResult<T> = {
  success: false;
  data: undefined;
  error: string;            // human-readable message
  code:
    | 'VALIDATION_ERROR'    // Zod rejected payload
    | 'SERVICE_UNAVAILABLE' // kgSearchService not initialised
    | 'BOTH_RETRIEVERS_FAILED' // BM25 + vector both threw or returned empty
    | 'RATE_LIMITED';       // > 60 calls in 60s window
  issues?: ZodIssue[];      // present iff code === 'VALIDATION_ERROR'
  retryAfter?: number;      // seconds, integer; present iff code === 'RATE_LIMITED'
  correlationId?: string;   // emitted by IPC factory on every error response
  requestId?: string;       // emitted by IPC factory on every error response
};
```

> **Implementation note:** `BOTH_RETRIEVERS_FAILED` requires `HybridSearchService.runPipeline` to throw a typed error (e.g. `HybridBothRetrieversFailedError`) and the IPC handler to translate it into the code. Plan Task 8 currently throws a generic `Error`; this slice adds a custom error class + handler-side mapping. See [`docs/superpowers/plans/2026-05-23-hybrid-search-rrf-mmr.md`](../../superpowers/plans/2026-05-23-hybrid-search-rrf-mmr.md) Companion Change A.

## 4. Result envelopes (PersonalFlow's IPC analogue of HTTP status codes)

| Envelope | Meaning | Body |
|---|---|---|
| `success: true` | Hybrid pipeline ran end-to-end; results may be empty if only some terms matched | `data: HybridSearchResult[]` (length 0–`top_k`) |
| `success: false, code: VALIDATION_ERROR` | Zod schema rejected the payload before reaching the service | `error`, `issues` |
| `success: false, code: SERVICE_UNAVAILABLE` | `services.kgSearchService` was undefined at handler dispatch | `error` |
| `success: false, code: BOTH_RETRIEVERS_FAILED` | BM25 rejected AND vector rejected (or both returned empty) | `error` ("Hybrid search: both BM25 and vector retrievers returned no candidates") |
| `success: false, code: RATE_LIMITED` | >60 calls per 60s window for this renderer | `error`, `retryAfter` |

All error envelopes additionally include `correlationId` and `requestId` per IPC factory convention (`src/electron/handlers/ipcHandlerFactory.ts:199-200`).

**Graceful degradation, NOT error:** when only ONE retriever rejects, the pipeline still returns `success: true` with the surviving retriever's contribution (Frame no-go #2; spec §4). The error envelope is reserved for the both-failed case.

## 5. Idempotency

Pure read operation. Two identical calls within the same database snapshot return identical results.

- No idempotency key required.
- Caching is **not** part of the contract — callers (e.g. a future renderer search hook) own their own cache layer if they need it.
- If entity writes occur between calls, results may differ. This is expected.

## 6. Audit

**Not applicable — read-only operation.** No `observations` row is written. Frame no-go #3 (audit trail) applies to state-changing operations only.

Observability emissions (NOT audit):

- `search_queries_total{type="hybrid"}` — counter, incremented per call (`MetricsMiddleware.trackSearchOperation`).
- `search_duration_ms{type="hybrid"}` — histogram, recorded per call.
- `search_results_count{type="hybrid"}` — summary, recorded per call.
- `logService.info('Hybrid search completed', ...)` — info-level log line; query text is NOT logged (privacy no-go #2). Only `queryLength`, `topK`, `resultCount` are emitted.

## 7. Performance budget

Measured at the IPC handler boundary (`factory.register` wrapper, before/after the service call).

| Metric | Target | How verified |
|---|---|---|
| **p50** | < 50 ms on 10K-entity DB | Perf-bench script under `scripts/` (to be added; Frame no-go #5 follow-up). |
| **p95** | ≤ `max(p95(fts), p95(semantic)) + 15 ms` on 10K-entity DB | Same script; both pure-modality baselines captured in the same run. Spec §8 criterion 7. |
| **p99** | TBD — set after first perf-bench run (target: ≤ 2 × p95) | Same script. Until set, treat as `manual review gate`. |
| **Cold start** | First call ≤ 250 ms ceiling (model load amortised across hybrid + semantic) | Perf-bench measures cold and warm separately; gate on the ceiling. |

Hot path overhead beyond the two retrievers: RRF map build (O(candidate_pool)), MMR greedy loop (O(top_k × candidate_pool × embedding_dim)). With defaults `top_k=5`, `candidate_multiplier=3`, `embedding_dim=384`, that's <30K float ops per query — well inside the 15ms ceiling.

## 8. Backward compatibility

**New channel; no prior version exists.** The contract for forward evolution:

- Adding new OPTIONAL fields to `HybridSearchOptions` → allowed without version bump (default behaviour unchanged).
- Adding new OPTIONAL fields to `HybridSearchResult` → allowed without version bump.
- Renaming or removing ANY field → requires `kg:search:hybrid/v2` and a 1-release deprecation overlap.
- Changing the meaning of an existing field (e.g. swapping `score` from normalised to raw) → requires `kg:search:hybrid/v2`.
- Tightening a numeric range (`max(top_k)` from 50 to 20) → requires version bump (renderer code may pass 30).
- Widening a numeric range → allowed without version bump.

**Companion no-go (Frame #6):** existing `kg:search:fullText` and `kg:search:semantic` are 100% behaviour-identical to pre-slice state. Diff guards:

- `tests/integration/kg/SearchServiceFacade.test.ts` — zero test diffs in this PR.
- `tests/integration/electron/ipc-contract.test.ts` — registration count for `fullText`/`semantic` unchanged.
- The default `LIMIT 100` introduced to `FullTextSearchService.fullTextSearch` (plan Task 7) — audit all callers; ensure none today requests more than 100 rows.

## 9. Open questions for beat 2

The four open questions parked in `frame.md §5` resolve as follows. Any unresolved items carry through to beat 3 as test obligations.

| # | Question | Resolution in this sketch |
|---|---|---|
| OQ-1 | Expose all tunables on IPC, or hardcode defaults? | **Expose all.** `searchHybridSchema` admits every tunable as optional with a documented default. Renderer's default `search.hybrid(query)` call passes none — server-side defaults kick in. A future settings UI can surface them without contract changes. |
| OQ-2 | Should `hybridSearchRaw()` (unnormalised scores) be exposed? | **Not in v1.** The four returned fields (`score`, `bm25_rank`, `vector_rank`, `boosted_terms`) give callers enough information to audit ranking. If a diagnostics consumer materialises, add the method as `protected` on `HybridSearchService` only — never expose via facade or IPC. |
| OQ-3 | Mock vs real embeddings in integration tests? | **Deterministic stubs**, seeded on `entity.name` so identical names produce identical vectors (this is what gives the MMR-diversity test its teeth). Real Transformers.js inside Vitest adds 5–10s per test and is non-deterministic without seeding. |
| OQ-4 | FTS `limit` default? | **Default = 100** when caller omits the arg. The LIKE fallback's existing 50-cap stays the LIKE default. All current `fullTextSearch(` call sites audited at merge time (Frame no-go #8). |

New questions surfaced while writing this sketch:

- **OQ-5 (resolved here):** Divide-by-zero in normalisation when all RRF+boost scores are 0? — `normaliseScores` guards via `denom = max > 0 ? max : 1`; the impossible-in-practice edge returns scores of 0 rather than NaN.
- **OQ-6 (resolved here):** `entity_types` filter strategy? — Filtered at retriever level (FTS and Semantic both honour `entity_types`). If a caller requests `entity_types: ['Contact']` with `top_k=5`, candidate pool is 15 contacts (5×3). Filter never applied post-hoc to a mixed pool.
- **OQ-7 (open — confirm in beat 3):** Rate limit budget. 60/min agreed in the plan, but the existing `kg:search:semantic` is 100/min. If renderer telemetry shows the search-bar UX hits the cap during type-ahead, raise to 100/min. Revisit at first user feedback.

---

## Beat-3 test obligations (extracted from this contract)

These become the Gherkin scenarios in beat 3:

1. **Happy path** — given a 10K-entity KG seeded with a recruiter-at-Stripe, when the renderer calls `search.hybrid('recruiter Stripe')`, then the recruiter is in `data[0..1]`.
2. **MMR diversity** — given 5 near-identical John Smiths, when the renderer calls `search.hybrid('John Smith', { mmrLambda: 0.5, topK: 5 })`, then at most 2 of `data[]` are John Smiths.
3. **Soft-delete race** — given a contact `is_current = 0` between FTS hit and hydration, when the renderer calls `search.hybrid('that contact')`, then `data[]` does not contain the soft-deleted id, AND `success: true`.
4. **Graceful degradation — FTS down** — given FTS throws, when `search.hybrid(...)` runs, then `success: true` with vector-only contributions.
5. **Graceful degradation — vector down** — symmetric.
6. **Both retrievers down** — `success: false, code: 'BOTH_RETRIEVERS_FAILED'`, no crash.
7. **Validation** — `search.hybrid('')` rejected before service dispatch with `code: 'VALIDATION_ERROR'`.
8. **Rate limit** — 61st call within 60s returns `code: 'RATE_LIMITED'` with `retryAfter` (seconds).
9. **Snake/camel boundary** — preload bridge emits snake_case payload; handler rejects camelCase payload (Zod refuses unknown keys).
10. **Backward compat** — `kg:search:fullText` integration test passes byte-identical to pre-slice baseline; `kg:search:semantic` likewise.
11. **Preload bridge totality** — given any subset of `options` keys present/absent in the renderer call, when the bridge translates to the IPC payload, then every present renderer key maps to its snake_case sibling with the same value; absent renderer keys do NOT appear in the IPC payload (no `null` defaulting). Unit test, not gherkin — see Companion Change B in the plan.

---

> _Promote to a Zod-derived OpenAPI fragment if this channel ever needs to leave Electron's process boundary. For now, this Markdown sketch + the `searchHybridSchema` Zod schema are the contract pair. CI reads the Zod schema directly._
