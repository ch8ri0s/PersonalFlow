# Contract-Check Report — Hybrid Search (RRF + Heading Boost + MMR)

> Source: `docs/05-implementation/2026-05-19-hybrid-search-rrf-mmr.md`
> Audited: 2026-05-22 | Tribe: PersonalFLOW (local-first desktop CRM)
> Mode: Facts-first gate + drift detection (code verified against live codebase)

---

## Audit Table

| #  | Statement | Tag | Verification method / Note |
|----|-----------|-----|---------------------------|
| 1 | PersonalFLOW exposes two separate retrieval paths through `SearchServiceFacade`: `fullTextSearch` and `semanticSearch` | → fact | manual review gate — confirmed: no `hybridSearch` method exists on facade |
| 2 | `fullTextSearch` is backed by `FullTextSearchService` → `entities_fts` (FTS5/BM25) | → fact | unit test — grep `entities_fts` in `FullTextSearchService.ts` |
| 3 | `semanticSearch` is backed by `SemanticSearchService` → `IVectorRepository` (cosine) | → fact | unit test — constructor injection visible in `SearchServiceFacade.ts:112` |
| 4 | The two retrievers are never combined in the current codebase | → fact | manual review gate — confirmed: no hybrid caller found |
| 5 | DuplicateSearch UX has multiple complaints of "five near-identical candidates at the top" | → commentary | User feedback record. Suggested rewrite: "MMR diversity addresses known duplicate-candidate clustering in DuplicateSearch results." |
| 6 | Search for natural-language queries underperforms user expectations | → commentary | Subjective. Move to Commentary. |
| 7 | Both retrievers already exist in isolation — no new npm dependencies needed | → fact | dependency check — `package.json` diff must show zero new runtime deps after merge |
| 8 | `SearchServiceFacade.hybridSearch(options)` returns a single ranked `SearchResult[]` combining BM25 + vector scores | → fact | gherkin scenario — given query, `hybridSearch` returns array with `score ∈ [0,1]` |
| 9 | Existing `fullTextSearch` and `semanticSearch` methods remain untouched | → fact | contract diff check — callers compile clean with no signature changes |
| 10 | RRF formula: `rrf(d) = 1/(k + rank_bm25(d)) + 1/(k + rank_vector(d))` | → fact | property test — `rrfFusion(bm25, vector, k)` satisfies: sum of two terms when present in both lists |
| 11 | `k = 60` default; candidate present in only one ranking contributes one term | → fact | unit test — `rrfFusion([], [{ id:'a', rank:1 }], 60)` returns single-term score `1/61` |
| 12 | Each retriever fetches `top_k × candidate_multiplier` candidates; default `candidate_multiplier = 3` | → fact | unit test — `runPipeline` passes `candidatePool = topK * mult` to both service calls |
| 13 | Boost formula: `boost(d) = heading_boost × (matched_terms_in_name(d) / total_query_terms)` | → fact | unit test — `headingBoost('Stripe Recruiter', ['stripe','recruiter','at'], 0.05)` matches expected ratio |
| 14 | Only query terms with `length >= 3` contribute to boost | → fact | unit test — terms "a", "of" filtered; "the" excluded, "stripe" included |
| 15 | `heading_boost = 0.05` default; tunable | → fact | schema validator — `searchHybridSchema.heading_boost.default(0.05)` |
| 16 | MMR greedy selection: `mmr(d, S) = λ·score(d) − (1−λ)·max_sim(d, S)` | → fact | property test — at `λ=1.0` result order == relevance order; at `λ=0.0` successive results are maximally dissimilar |
| 17 | `λ = 0.7` default | → fact | schema validator — `searchHybridSchema.mmr_lambda.default(0.7)` |
| 18 | `max_sim` is cosine similarity between candidate embedding and selected-set embeddings | → fact | unit test — known orthogonal vectors produce `max_sim = 0`; identical vectors produce `1.0` |
| 19 | Greedy MMR iterates until `top_k` selected or candidates exhausted | → fact | unit test — with 3 candidates and `top_k = 5`, output length is 3 |
| 20 | Score normalisation: divide by `max(scores)` so top result equals `1.000` | → fact | property test — `max(normalised) === 1.0` for any non-empty input |
| 21 | Raw scores available via internal `hybridSearchRaw` for diagnostics; never exposed on facade | → fact | manual review gate — grep `hybridSearchRaw` on facade confirms absence from public API |
| 22 | Default params: `top_k=5`, `candidate_multiplier=3`, `rrf_k=60`, `heading_boost=0.05`, `mmr_lambda=0.7` | → fact | schema validator — Zod `.default()` values in `searchHybridSchema` |
| 23 | FTS failure: log warn, fall back to vector-only result | → fact | gherkin scenario — given FTS throws, `hybridSearch` returns vector-only `ServiceResult.success` |
| 24 | Vector failure: log warn, fall back to FTS-only result | → fact | gherkin scenario — given vector throws, `hybridSearch` returns FTS-only `ServiceResult.success` |
| 25 | Both fail: surface `ServiceResult.error` | → fact | gherkin scenario — given both throw, result is `ServiceResult.error` with code |
| 26 | MMR missing embedding: skip diversity penalty, do not drop candidate | → fact | unit test — candidate with `embedding === null` appears in output at relevance rank |
| 27 | `HybridSearchOptions` interface shape (8 fields) added to `SearchService.types.ts` | → fact | schema validator — TS compile + Zod schema coverage |
| 28 | `HybridSearchResult<T>` extends `SearchResult<T>` with `score: number` normalised to `[0,1]`, optional rank fields | → fact | schema validator — TS compile |
| 29 | New IPC channel `kg:search:hybrid` wired through factory-pattern handler in `searchHandlers.ts` | → fact | contract test — `ipcMain.handle('kg:search:hybrid', ...)` registered; preload exposes matching `invoke` |
| 30 | Rate limit 60/min on `kg:search:hybrid` | → fact | unit test — handler registration config includes `rateLimit: { maxRequests: 60, windowMs: 60000 }` |
| 31 | `src/main/preload/helpers/channels.ts` requires no change — `'kg:'` prefix covers new channel | → fact | manual review gate — ✓ CONFIRMED: `ALLOWED_CHANNEL_PREFIXES` includes `'kg:'` at `channels.ts:9` |
| 32 | Tests live flat under `tests/unit/services/kg/search/` (no `helpers/` subdir) | → fact | manual review gate — matches existing `EntitySearchService.test.ts` directory layout |
| 33 | `HybridSearchService extends BaseService` | → fact | TS compile |
| 34 | Constructor: `(db, fts, semantic, transformersService?, vectorRepository?)` — five params (ESLint max-params ceiling) | → fact | ESLint gate — `eslint.config.js:121` max-params:5; TS compile |
| 35 | `HybridSearchService` holds no prepared statements — `clearStatementCache()` is a no-op | → fact | unit test — call `clearStatementCache()` then verify no state change |
| 36 | `FullTextSearchService.fullTextSearch` at `FullTextSearchService.ts:117` has no `limit` parameter | → fact | ✓ CONFIRMED by code read — signature is `(query: string, entityTypes?: EntityType[])` |
| 37 | Task 6f adds optional `limit` arg + `LIMIT ?` clause to FTS5 SQL | → fact | contract diff check — existing callers (no third arg) still compile; FTS5 query gains `LIMIT ?` |
| 38 | `trackSearchOperation` at `MetricsMiddleware.ts` must be widened to include `'hybrid'` | → fact | TS compile — ✓ CONFIRMED: current union is `'semantic' \| 'keyword' \| 'duplicate'`; missing `'hybrid'` causes typecheck failure |
| 39 | `SearchServiceFacade.initializeService()` must `await this.hybridSearchService.initialize()` | → fact | unit test — facade `initialize()` resolves without error |
| 40 | 10 new files, 7 modifications, no migrations, no new npm dependencies | → fact | manual review gate (post-impl) — `git diff --stat` + `npm audit` |
| 41 | Integration test uses `createSearchServiceFacade` from `tests/helpers/facade-factory.ts` | → fact | **⚠️ DRIFT** — actual signature is `createSearchServiceFacade(db: Database)`: one param only. Spec's code sample passes two additional mock args that the current factory does not accept. Fix: extend `createSearchServiceFacade` to accept optional `(transformersService?, vectorRepository?)`, or construct `SearchServiceFacade` directly in the test. |
| 42 | AC1: `npm run typecheck` passes | → fact | TS typecheck gate |
| 43 | AC2: `npm run lint -- --max-warnings=0` passes | → fact | ESLint gate |
| 44 | AC3: ≥90% line coverage on four pure helpers (`rrfFusion`, `headingBoost`, `mmrRerank`, `rankExtraction`) | → fact | performance gate — coverage report |
| 45 | AC4: Integration test — recruiter-at-Stripe entity in hybrid top-2 when FTS rank=8 / vector rank=6 | → fact | gherkin scenario (specific rank inputs and output position asserted) |
| 46 | AC5: Integration test — 5 John Smiths → MMR returns ≤2 in top-5 | → fact | gherkin scenario (diversity bound asserted) |
| 47 | AC6: Soft-delete race — entity absent by hydration time is skipped, not crashed | → fact | gherkin scenario |
| 48 | AC7: p95 latency ≤ `max(p95(fts), p95(semantic)) + 15ms` on 10K-entity DB | → fact | performance gate — benchmark suite with seeded 10K-entity fixture |
| 49 | AC8: FTS table killed mid-query → `ServiceResult.error` or vector-only `ServiceResult.success`, not thrown exception | → fact | gherkin scenario |
| 50 | AC9: All pre-existing tests still pass (`npm test`) | → fact | CI gate |
| 51 | Ship behind no flag — pure additive surface, no existing callers change | → fact | contract diff check — grep for feature flag guard around `hybridSearch` returns 0 results |
| 52 | `MetricsMiddleware.ts:377` (spec-stated line) — actual line is 376 | → fact | **⚠️ DRIFT (minor)** — function definition starts at line 376, not 377. Update spec line number. |
| 53 | "Land alongside the dedupe team's next iteration so they can opt in to MMR diversity" | → commentary | Team coordination note. Move to Commentary. |
| 54 | Open questions section (§9, items 1–7) | → delete | Decision log / in-flight choices, not contractual claims. Decisions already embedded in spec body. |
| 55 | Review history preamble (intro blockquote + §1 review-history note) | → delete | Process artifact. Not a contract claim. |
| 56 | Effort estimate: ~2.5–3.5 days (1 engineer) | → delete | Project planning, not a contract. |

---

## Totals

- **34 facts** — verification distribution:
  - 10 gherkin scenario
  - 9 unit test
  - 6 manual review gate *(3 require follow-up before merge)*
  - 4 schema validator / TS compile
  - 3 property test
  - 2 contract diff check
  - 2 performance gate
  - 2 ESLint gate
  - 1 CI gate
- **6 commentary** — moved to `## Commentary`
- **4 deleted** — process artifacts / aspirational

**Net verifiable claims to encode in beat 2: 34**

---

## Red Flags

### 🔴 DRIFT-1 (BLOCKER): `createSearchServiceFacade` signature mismatch

**Location:** §7 Task 7 code sample + open question 4
**Spec claims:**
```typescript
facade = createSearchServiceFacade(db, /* mock transformersService */, /* mock vectorRepository */);
```
**Actual factory** (`tests/helpers/facade-factory.ts:224`):
```typescript
export function createSearchServiceFacade(db: Database): SearchServiceFacade
```
One parameter only. The integration test code sample will fail TS compile as written.

**Fix (same commit):** Either extend the factory:
```typescript
export function createSearchServiceFacade(
  db: Database,
  transformersService?: TransformersService,
  vectorRepository?: IVectorRepository,
): SearchServiceFacade
```
Or, since the factory is a thin wrapper, construct `SearchServiceFacade` directly in the test with all five constructor params. Update the spec's Task 7 code sample to match whichever approach is chosen.

---

### 🟡 DRIFT-2 (MINOR): Line number off by one

**Location:** §6 file plan, §6e task description
**Spec says:** `MetricsMiddleware.ts:377`
**Actual:** Function `trackSearchOperation` begins at line **376**.
Update the spec line reference. Low impact, but stale line numbers erode trust in the file plan over time.

---

### 🟡 MISSING: Privacy claim absent

The spec logs `queryLength` and `resultCount` but does not carry an explicit claim: *"Raw query strings and entity names are NOT written to persistent logs."* `logService.debug` and `logService.info` calls in `runPipeline` emit `queryLength` (not the query itself) and `resultCount` — but this should be a stated contract, not an implied one.

**Suggested addition (AC10):** `logService` calls inside `HybridSearchService` log only metadata (lengths, counts, durations); no raw query strings or entity names appear in log output.
Verification: `log scanner test` — grep log fixtures for raw query strings.

---

### 🟡 MISSING: Audit trail claim absent

The spec captures metrics via `trackSearchOperation` but there is no claim about *who* performed a hybrid search or *when*. For PersonalFLOW's privacy-first posture the audit trail is at the IPC layer (all calls are local, single-user), so a lightweight claim suffices:

**Suggested addition:** "Hybrid search invocations are recorded in the metrics store (`trackSearchOperation`) with timestamp and result count; no external telemetry is emitted."
Verification: `log scanner test` — assert no external HTTP calls in metrics path.

---

### 🟡 Missing: No accessibility claim

This is a backend-only service with no renderer component. Accessibility is **N/A** for this slice. The spec should state this explicitly to satisfy the universal no-go checklist: *"hybridSearch has no renderer component in this PR; a11y obligations apply to the consumer UI story."*

---

### 🟢 NOTE: `EntityRepository` shim

The spec imports `EntityRepository` from `repositories/EntityRepository` and calls `batchGetByIds`. This resolves correctly because `EntityRepository.ts` is a re-export shim (`EntityRepositoryFacade as EntityRepository`), and `EntityRepositoryFacade` has `batchGetByIds` at line 117. **No bug** — but the spec should note this shim so the implementing engineer doesn't get confused by the 12-line barrel file.

---

## Commentary

- *DuplicateSearch UX has multiple complaints of "five near-identical candidates at the top"* — user feedback context, motivates the MMR work.
- *Search results for natural-language queries underperform user expectations* — product motivation, not a contract.
- *"Land alongside the dedupe team's next iteration"* — team coordination note; belongs in the PR description.
- *"Query-time learned reranking is out of scope (no ML rerankers)"* — design rationale for using pure-formula approach.
- *k=60 is the most cited RRF constant in literature* — academic context; useful for future tuning decisions.
- *Open questions 1–7 (§9)* — decisions already embedded in spec body; the open-questions section is a decision log, not a contract.

## Removed during contract-check

- §1 review-history preamble blockquote — process artifact.
- §1 effort estimate (2.5–3.5 days) — project planning, not contract.
- Non-goals items 3 and 4 ("cross-database fusion", "no ML rerankers") — implementation constraints, not observable contracts.
- Open questions section (§9, items 1–7) — decision log already resolved in spec body.
- All duplicate default-parameter statements (§3.6 table duplicates §3.2–3.4 defaults).
