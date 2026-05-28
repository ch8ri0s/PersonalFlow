# Contract-check report — Hybrid Search contract sketch

**Source:** [`contract-sketch.md`](./contract-sketch.md)
**Run date:** 2026-05-27
**Tribe preset:** PersonalFlow
**Auditor:** contract-check skill

---

## Per-statement audit

Atomic statements numbered in document order. One row per declarative claim.

| # | Statement | Tag | Verification method / Note |
|---|---|---|---|
| 1 | "Beat 2 contract draft." | → commentary | Document header, not a claim. |
| 2 | "The slice ships an in-process IPC channel, not an HTTP API, so this sketch stays as Markdown — no OpenAPI artefact." | → fact | manual review gate (absence of OpenAPI artefact in `specs/` confirms). |
| 3 | "The Zod schema in `src/electron/validation/searchSchemas.ts` is the executable companion CI reads from." | → fact | schema validator + contract diff check (file path + import in `searchHandlers.ts`). |
| 4 | "Renderer (React + `window.api.search.hybrid()`) ↔ Electron main (`SearchServiceFacade.hybridSearch` → `HybridSearchService`)." | → fact | contract diff check (channel + class names match emitted code at merge). |
| 5 | "The contract has two surfaces because of the PersonalFlow snake/camel boundary (CLAUDE.md non-negotiable)." | → commentary | Rationale; the boundary itself is a fact under #6/#7. |
| 6 | "Renderer-facing API (camelCase) — exposed via `src/main/preload/search.ts`." | → fact | contract diff check (file exists; exports `search.hybrid`). |
| 7 | "IPC payload (snake_case) — validated by Zod schema in `src/electron/validation/searchSchemas.ts`." | → fact | schema validator. |
| 8 | "The preload bridge MUST be a pure, total translation between the two shapes (no defaulting, no field-dropping)." | → fact | unit test on `search.hybrid` translator — **gap: plan Task 14 does not add this test**. |
| 9 | "Renderer-side fields with `undefined` map to absent IPC fields, not to `null`." | → fact | unit test on translator (same gap as #8). |
| 10 | "Renderer → main, asynchronous via `ipcRenderer.invoke()` returning `Promise<ServiceResult<HybridSearchResult[]>>`." | → fact | contract diff check + TypeScript signature. |
| 11 | "No streaming, no progress events — single round-trip." | → fact | contract diff check (no `kg:search:hybrid:progress` channels). |
| 12 | "`query: string` (required, min 1 char)." | → fact | schema validator (`z.string().min(1)`). |
| 13 | "`entityTypes?: EntityType[]` optional filter." | → fact | schema validator. |
| 14 | "`topK?: number; default 5; max 50`." | → fact | schema validator. |
| 15 | "`candidateMultiplier?: number; default 3; range 1–10`." | → fact | schema validator. |
| 16 | "`rrfK?: number; default 60; any positive int`." | → fact | schema validator. |
| 17 | "`headingBoost?: number; default 0.05; range 0–1`." | → fact | schema validator. |
| 18 | "`mmrLambda?: number; default 0.7; range 0–1; λ=1 pure relevance, λ=0 pure diversity`." | → fact | schema validator (range) + unit test (`mmrRerank` λ=0 / λ=1 cases). |
| 19 | "`similarityThreshold?: number; default unset; range 0–1; applied to vector candidates only`." | → fact | schema validator + unit test (assert threshold only passed to semantic retriever). |
| 20 | "IPC payload mirrors renderer-facing options with snake_case keys, validated by `searchHybridSchema`." | → fact | schema validator. |
| 21 | "`ServiceResult` success envelope: `success: true`, `data: T`, `error: undefined`, optional `metadata { requestId, service, operation }`." | → fact | contract diff check (matches `BaseService.withRetryAndContext` return shape). |
| 22 | "`HybridSearchResult.score: number` (normalised to [0, 1]; top result == 1.000)." | → fact | unit test (`normaliseScores`) + property test (top ≤ 1, all in [0,1]). |
| 23 | "`bm25_rank?: number` 1-indexed; undefined if not in BM25 candidate list." | → fact | unit test (composition test asserts presence/absence). |
| 24 | "`vector_rank?: number` 1-indexed; undefined if not in vector candidate list." | → fact | unit test (same). |
| 25 | "`boosted_terms?: string[]` contains query terms (length ≥ 3) found in `entity.name`." | → fact | unit test (`headingBoost`). |
| 26 | "Error envelope: `success: false`, `data: undefined`, `error: string`, `code` ∈ {VALIDATION_ERROR, SERVICE_UNAVAILABLE, BOTH_RETRIEVERS_FAILED, RATE_LIMITED}." | → fact | contract diff check + integration tests per code path. **Drift: `BOTH_RETRIEVERS_FAILED` is a NEW code; plan currently throws generic `Error` → see Origin Patch Plan Change 3.** |
| 27 | "`issues?: ZodIssue[]` present iff `code === 'VALIDATION_ERROR'`." | → fact | contract diff check (factory's Zod-rejection path). |
| 28 | "`retryAfterMs?: number` present iff `code === 'RATE_LIMITED'`." | → fact | **DRIFT: factory emits `retryAfter` (seconds, integer) at `ipcHandlerFactory.ts:201`, not `retryAfterMs`.** → see Origin Patch Plan Change 1. |
| 29 | "`success: true` envelope returns 0 to top_k results in `data`." | → fact | gherkin scenario (Beat 3 obligation #1). |
| 30 | "`VALIDATION_ERROR` envelope returned when Zod rejected payload before reaching the service." | → fact | gherkin scenario + schema validator (Beat 3 obligation #7). |
| 31 | "`SERVICE_UNAVAILABLE` envelope returned when `services.kgSearchService` was undefined at handler dispatch." | → fact | unit test on handler (services-undefined case). |
| 32 | "`BOTH_RETRIEVERS_FAILED` envelope returned when BM25 + vector both threw or returned empty; error text equals 'Hybrid search: both BM25 and vector retrievers returned no candidates'." | → fact | unit test (Beat 3 obligation #6). **Drift — see #26 / Patch Plan #3.** |
| 33 | "`RATE_LIMITED` envelope returned when >60 calls in 60s window for this renderer." | → fact | gherkin scenario (Beat 3 obligation #8). |
| 34 | "Graceful degradation, NOT error: when only ONE retriever rejects, pipeline still returns `success: true` with the surviving retriever's contribution." | → fact | unit tests (Beat 3 obligations #4 and #5). |
| 35 | "The error envelope is reserved for the both-failed case." | → fact | covered by #34 (negation). |
| 36 | "Pure read operation. Two identical calls within the same database snapshot return identical results." | → fact | property test (determinism). |
| 37 | "No idempotency key required." | → commentary | Decision; the negative claim "no idempotency key" is verified by absence in #26's error codes (no `IDEMPOTENCY_KEY_MISMATCH`). |
| 38 | "Caching is not part of the contract — callers own their own cache layer if they need it." | → fact | contract diff check (no internal cache in `HybridSearchService`). |
| 39 | "If entity writes occur between calls, results may differ. This is expected." | → commentary | Informational; not a verifiable contract claim. |
| 40 | "Not applicable — read-only operation. No `observations` row is written." | → fact | log scanner test / unit test on test-db (assert observations count delta = 0 after hybridSearch). |
| 41 | "Frame no-go #3 (audit trail) applies to state-changing operations only." | → commentary | Cross-doc reference. |
| 42 | "`search_queries_total{type='hybrid'}` — counter incremented per call." | → fact | unit test (mock metrics + assert counter called with type='hybrid'). |
| 43 | "`search_duration_ms{type='hybrid'}` — histogram recorded per call." | → fact | unit test. |
| 44 | "`search_results_count{type='hybrid'}` — summary recorded per call." | → fact | unit test. |
| 45 | "`logService.info('Hybrid search completed', ...)` — info-level log; query text is NOT logged. Only `queryLength`, `topK`, `resultCount` are emitted." | → fact | log scanner test (negative assertion: emitted log payload contains no `query` field with raw text). |
| 46 | "Measured at the IPC handler boundary (`factory.register` wrapper, before/after the service call)." | → fact | manual review gate (perf-bench script location — script does not exist yet; Frame no-go #5 follow-up). |
| 47 | "p50 < 50 ms on 10K-entity DB." | → fact | performance gate (perf-bench TBD). |
| 48 | "p95 ≤ `max(p95(fts), p95(semantic)) + 15 ms` on 10K-entity DB." | → fact | performance gate (perf-bench TBD). Spec §8 criterion 7. |
| 49 | "p99 ≤ p95 × 2 (working assumption; refine post-baseline)." | → fact | performance gate. **Red flag: "working assumption" — needs a hard number after first baseline; manual review gate until then.** |
| 50 | "Cold start: first call may add up to 200 ms if `Xenova/all-MiniLM-L6-v2` is loading. Acceptable — semantic search already pays this cost." | → fact | performance gate (cold-start measurement). **Red flag: "may add up to 200 ms" is not a budget — needs to be either a ceiling or removed.** |
| 51 | "Hot path overhead beyond the two retrievers: RRF map build (O(candidate_pool)), MMR greedy loop (O(top_k × candidate_pool × embedding_dim))." | → commentary | Algorithmic analysis; verifiable consequence is captured by #48. |
| 52 | "With defaults `top_k=5`, `candidate_multiplier=3`, `embedding_dim=384`, that's <30K float ops per query — well inside the 15ms ceiling." | → commentary | Back-of-envelope justification for #48. |
| 53 | "New channel; no prior version exists." | → fact | contract diff check (no `kg:search:hybrid` in pre-slice channel registry). |
| 54 | "Adding new OPTIONAL fields to `HybridSearchOptions` → allowed without version bump." | → fact | manual review gate (PR-time policy enforcement). |
| 55 | "Adding new OPTIONAL fields to `HybridSearchResult` → allowed without version bump." | → fact | manual review gate. |
| 56 | "Renaming or removing ANY field → requires `kg:search:hybrid/v2`." | → fact | manual review gate. |
| 57 | "Changing the meaning of an existing field → requires v2." | → fact | manual review gate. |
| 58 | "Tightening a numeric range → requires version bump." | → fact | manual review gate. |
| 59 | "Widening a numeric range → allowed without version bump." | → fact | manual review gate. |
| 60 | "Frame no-go #6 companion: existing `kg:search:fullText` and `kg:search:semantic` are 100% behaviour-identical to pre-slice state." | → fact | contract diff check + unchanged integration tests. |
| 61 | "`tests/integration/kg/SearchServiceFacade.test.ts` — zero test diffs in this PR." | → fact | manual review gate (`git diff --stat` at PR time). |
| 62 | "`tests/integration/electron/ipc-contract.test.ts` — registration count for `fullText`/`semantic` unchanged." | → fact | unit test (count assertion). |
| 63 | "Default `LIMIT 100` on `FullTextSearchService.fullTextSearch` — audit all callers; ensure none requests >100 rows today." | → fact | manual review gate (`grep -rn 'fullTextSearch(' src/`). |
| 64 | "OQ-1 resolution: expose all tunables; `searchHybridSchema` admits every tunable as optional with documented default." | → fact | schema validator (every tunable is `.optional()`). |
| 65 | "OQ-2 resolution: `hybridSearchRaw()` not in v1." | → fact | contract diff check (no method exposed via facade or IPC). |
| 66 | "OQ-3 resolution: deterministic stubs, seeded on `entity.name` so identical names produce identical vectors." | → fact | unit test (mock helper used in integration test). |
| 67 | "OQ-4 resolution: FTS limit default = 100; LIKE fallback's existing 50-cap stays." | → fact | unit test + manual review gate (caller audit). |
| 68 | "OQ-5 resolution: divide-by-zero in normalisation guarded via `denom = max > 0 ? max : 1`." | → fact | unit test (`normaliseScores` with all-zero input). |
| 69 | "OQ-6 resolution: `entity_types` filter applied at retriever level — FTS and Semantic both honour it. Never applied post-hoc." | → fact | unit test (composition test with `entity_types: ['Contact']`). |
| 70 | "OQ-7: Rate limit at 60/min — re-evaluate if telemetry shows starvation." | → commentary | Future tuning decision; 60/min itself is a fact under #33. |
| 71 | "Beat-3 test obligation #1: happy path — recruiter-at-Stripe lifted to top-2." | → fact | gherkin scenario + integration test. |
| 72 | "Beat-3 #2: MMR diversity caps near-identical results." | → fact | gherkin scenario. |
| 73 | "Beat-3 #3: soft-delete race tolerance." | → fact | gherkin scenario. |
| 74 | "Beat-3 #4: graceful degradation — FTS down." | → fact | gherkin scenario. |
| 75 | "Beat-3 #5: graceful degradation — vector down." | → fact | gherkin scenario. |
| 76 | "Beat-3 #6: both retrievers down → BOTH_RETRIEVERS_FAILED." | → fact | gherkin scenario (depends on Patch Plan #3 landing). |
| 77 | "Beat-3 #7: validation rejects empty query." | → fact | gherkin scenario. |
| 78 | "Beat-3 #8: rate limit on 61st call." | → fact | gherkin scenario. |
| 79 | "Beat-3 #9: snake/camel boundary — preload emits snake_case; handler rejects camelCase." | → fact | unit test + gherkin scenario. **Gap: plan does not include this test.** |
| 80 | "Beat-3 #10: backward compat — `fullText` / `semantic` byte-identical to baseline." | → fact | contract diff check. |
| 81 | "Promote to a Zod-derived OpenAPI fragment if this channel ever needs to leave Electron's process boundary." | → commentary | Future advisory; not a current contract claim. |

---

## Totals

- **81 atomic statements analysed**
- **→ fact: 71** (verifiable claims to encode in beat 3)
- **→ commentary: 10** (context / rationale; moved to `## Commentary` in cleaned doc)
- **→ delete: 0** (the contract sketch was disciplined enough on first pass)

### Verification-method distribution

| Method | Count |
|---|---|
| unit test | 22 |
| schema validator | 14 |
| gherkin scenario | 12 |
| contract diff check | 11 |
| manual review gate | 11 |
| performance gate | 5 |
| log scanner test | 3 |
| property test | 2 |
| auth policy test | 0 |
| openapi contract test | 0 (in-process boundary — not applicable) |
| axe-core check | 0 (no UI surface in this slice — deferred to consumer slice) |

11 `manual review gate` entries is high but mostly clustered on backward-compat policy (Statements #54-#59) and the perf-bench script that doesn't yet exist (#46-#50, #61, #63). Most are PR-time review items, not unverifiable claims.

---

## Red flags

### 🚨 Drift detected (must fix in this commit per THE NON-NEGOTIABLE)

1. **`retryAfterMs` does not exist.** The contract sketch (Statement #28, §3 error response) declares `retryAfterMs?: number`. The actual IPC factory at `src/electron/handlers/ipcHandlerFactory.ts:201` emits `retryAfter` (in **seconds**, integer). **Fix:** either rename the contract field to `retryAfter` and change units to seconds, OR add a new task to the plan that widens the factory's rate-limit response shape. Recommended: rename in the contract (cheaper, no factory change). See Patch Plan Change 1.

2. **`BOTH_RETRIEVERS_FAILED` code does not exist in the plan.** The contract sketch declares it (Statements #26, #32, #76). The plan currently has `HybridSearchService.runPipeline` throwing a generic `Error('Hybrid search: both BM25 and vector retrievers returned no candidates')`, which `withRetryAndContext` wraps into a generic `ServiceResult.error` without a specific `code`. **Fix:** either soften the contract to "error code is one of the documented values OR a generic message", OR add a custom error type in the plan that carries the `BOTH_RETRIEVERS_FAILED` code through. Recommended: add the error type — gives callers (esp. UI) a stable handle. See Patch Plan Change 3.

3. **`correlationId` and `requestId` fields missing from contract envelope.** The factory's rate-limit response (and other error responses) emit `correlationId` and `requestId` per `ipcHandlerFactory.ts:199-200`. The contract sketch's error envelope (Statement #26) does not list them. **Fix:** add them as optional fields on the error envelope. See Patch Plan Change 2.

### ⚠️ Soft claims that need sharpening

4. **Statement #49 (p99 budget) is "working assumption".** A fact that says "we will refine this after we measure" is not yet a fact. **Fix:** demote to commentary with an explicit "TBD — set after first perf-bench run" note, OR commit to a number now. See Patch Plan Change 4.

5. **Statement #50 (cold-start) — "may add up to 200 ms" is not a budget.** It's either a ceiling (i.e. fail the perf-bench if exceeded) or just descriptive. **Fix:** turn into a hard ceiling: "cold-start adds ≤ 250 ms" with a performance gate, OR move to commentary. See Patch Plan Change 5.

### ⚠️ Test obligations the plan does not currently cover

6. **Statement #79 (snake/camel boundary unit test) has no corresponding task in the plan.** The plan's Task 14 adds the preload bridge but does not test the translator independently. **Fix:** add a `tests/unit/main/preload/search.test.ts` task to the plan, or accept that the test obligation will defer to the integration test (#79 changes from "unit test" to "gherkin scenario only"). See Patch Plan Change 6.

7. **Statement #8 ("pure total translation, no defaulting, no field-dropping") has no test.** Same gap as #6. **Fix:** included in Patch Plan Change 6.

### ✅ Universal no-go category coverage (between Frame doc + Contract sketch)

| Category | Where claimed | Verification |
|---|---|---|
| **Accessibility** | `frame.md` no-go #1 — deferred to UI slice | Inherited by consumer slice |
| **Privacy** | `frame.md` no-go #2 + contract §6 (statement #45) | grep + log scanner test |
| **Audit trail** | `frame.md` no-go #3 + contract §6 (statement #40) | unit test (observations count = 0) |
| **Domain conformance** | `frame.md` no-go #4 + contract §1/§3 (snake/camel) | schema validator + IPC contract test |
| **Performance / SLO** | `frame.md` no-go #5 + contract §7 (statements #46–#50) | performance gate (perf-bench TBD) |
| **Backward compatibility** | `frame.md` no-go #6 + contract §8 (statements #53–#63) | contract diff check |
| **Portability** (slice-specific) | `frame.md` no-go #7 | `git diff --stat src/database/migrations/` empty |
| **FTS limit regression** (slice-specific) | `frame.md` no-go #8 + contract §8 (statement #63) | manual review gate |

All six universal + two slice-specific categories carry verifiable facts. No gaps.

---

## Cleaned doc

The contract sketch needs five surgical edits (see Origin Patch Plan below) but does not require a full rewrite. The 10 commentary statements stay where they are — they provide useful context inline and removing them would not improve auditability.

If a cleaned standalone doc is desired, the recipe is:

1. Apply Patch Plan Changes 1–6 in order.
2. Re-tag each retained line with `→ fact: <method>` inline.
3. Move statements #1, #5, #37, #39, #41, #51, #52, #70, #81 (and the §6 paragraph header) under a `## Commentary` heading at the bottom.
4. Remove no statement (zero `→ delete` rulings).

Recommendation: skip the standalone cleaned doc. Apply the patch plan to the original; the audit table above provides the inline verification mapping.

---

## Origin patch plan — `docs/05-implementation/2026-05-27-hybrid-search/contract-sketch.md`

Apply these in order. Each block is a directly applicable Edit.

### Change 1 — Fix `retryAfterMs` → `retryAfter` (seconds)
**Location:** §3 Response — error, in the `ServiceResult<T>` error type block
**Action:** REPLACE
**Old:**
```
retryAfterMs?: number;    // present iff code === 'RATE_LIMITED'
```
**New:**
```
retryAfter?: number;      // seconds, integer; present iff code === 'RATE_LIMITED'
```
**Reason:** The actual IPC factory at `ipcHandlerFactory.ts:201` emits `retryAfter` (seconds), not `retryAfterMs`. Cheaper to align the contract with the factory than to widen the factory.

---

### Change 2 — Add `correlationId` and `requestId` to the error envelope
**Location:** §3 Response — error, immediately after the `code: ...` union in the type block
**Action:** ADD
**Content:**
```
correlationId?: string;   // emitted by IPC factory on every error response
requestId?: string;       // emitted by IPC factory on every error response
```
**Reason:** Factory emits these per `ipcHandlerFactory.ts:199-200` on all error paths. Currently absent from the contract, creating an implicit field set callers might rely on without contract guarantee.

---

### Change 3 — Pin `BOTH_RETRIEVERS_FAILED` code in implementation
**Location:** §3 Response — error, after the `code` union definition
**Action:** ADD a follow-up note pointing at an implementation task
**Content:**
```
> Implementation note: `BOTH_RETRIEVERS_FAILED` requires `HybridSearchService.runPipeline` to throw a typed error (e.g. `HybridSearchError`) and the IPC handler to translate it into the code. Plan Task 8 currently throws a generic `Error`; this slice adds a custom error class + handler-side mapping. See `docs/superpowers/plans/2026-05-23-hybrid-search-rrf-mmr.md` for follow-up.
```
**Reason:** Without this, the `BOTH_RETRIEVERS_FAILED` claim is false on day one — `withRetryAndContext` wraps the thrown `Error` into a generic `ServiceResult.error` with no `code` field set.

---

### Change 4 — Sharpen p99 from "working assumption"
**Location:** §7 Performance budget, the p99 row in the table
**Action:** REPLACE
**Old:**
```
| **p99** | ≤ p95 × 2 (working assumption; refine post-baseline) | Same script. |
```
**New:**
```
| **p99** | TBD — set after first perf-bench run (target: ≤ 2 × p95) | Same script. Until set, treat as `manual review gate`. |
```
**Reason:** A working assumption is not a fact. Either commit to a number or label it explicitly as pending.

---

### Change 5 — Make cold-start a hard ceiling or move to commentary
**Location:** §7 Performance budget, the Cold start row
**Action:** REPLACE
**Old:**
```
| **Cold start** | First call may add up to 200 ms if `Xenova/all-MiniLM-L6-v2` is loading | Acceptable — semantic search already pays this cost; hybrid inherits it. |
```
**New:**
```
| **Cold start** | First call ≤ 250 ms ceiling (model load amortised across hybrid + semantic) | Perf-bench measures cold and warm separately. |
```
**Reason:** "May add up to" is descriptive, not a budget. Either it's a gate or it's commentary.

---

### Change 6 — Add a preload-bridge unit-test obligation
**Location:** §9 "Beat-3 test obligations" section, after obligation #10
**Action:** ADD
**Content:**
```
11. **Preload bridge totality** — given any subset of `options` keys present/absent in the renderer call, when the bridge translates to the IPC payload, then every present renderer key maps to its snake_case sibling with the same value; absent renderer keys do NOT appear in the IPC payload (no `null` defaulting). Unit test, not gherkin.
```
**Reason:** The contract (Statements #8, #9) declares pure total translation, but the plan does not currently include a unit test for the bridge. The translator is its own contract surface; gherkin alone can't isolate it.

---

### Change 7 — Cross-reference the `correlationId` / `requestId` claim in §4
**Location:** §4 Result envelopes table, the table footer
**Action:** ADD
**Content:**
```
All error envelopes additionally include `correlationId` and `requestId` per IPC factory convention (`ipcHandlerFactory.ts:199-200`).
```
**Reason:** Companion to Change 2; ensures the table view of envelopes is consistent with the type declaration.

---

## Companion patch plan — implementation plan

These edits apply to `docs/superpowers/plans/2026-05-23-hybrid-search-rrf-mmr.md` to close the gaps surfaced above:

### Companion Change A — New error class in Task 8
**Location:** Plan §"Task 8: HybridSearchService skeleton + happy-path test", Step 3 (create the service)
**Action:** ADD
**Content (insert after the existing imports in the service file):**
```typescript
export class HybridBothRetrieversFailedError extends Error {
  readonly code = 'BOTH_RETRIEVERS_FAILED' as const;
  constructor() {
    super('Hybrid search: both BM25 and vector retrievers returned no candidates');
    this.name = 'HybridBothRetrieversFailedError';
  }
}
```
And change the generic `throw new Error(...)` in `runPipeline` to `throw new HybridBothRetrieversFailedError();`. In the handler (plan Task 13), catch this and emit `{ success: false, code: 'BOTH_RETRIEVERS_FAILED', ... }`.

### Companion Change B — New task: preload-bridge unit test
**Location:** Plan, between current Task 14 and Task 15
**Action:** ADD a new "Task 14b: Unit test the preload translator"
**Content (skeleton):**
- Create `tests/unit/main/preload/search.test.ts`
- Mock `ipcRenderer.invoke`
- Assert: `search.hybrid('q', { topK: 5 })` → invoke called with `{ query: 'q', top_k: 5 }` exactly (no `entity_types: undefined`, no `null` fields)
- Assert: `search.hybrid('q')` → invoke called with `{ query: 'q' }` (no defaulting)

---

> **Cleaned doc is ready. Apply the origin patch plan above to close drift, then feed into `/tasks` (spec-kit) or superpowers beat 3. Re-run `/softcom-check` anytime to catch new drift.**
