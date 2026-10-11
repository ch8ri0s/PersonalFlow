# Contract sketch — Semantic Search Renderer Wiring

> Lightweight contract draft for beat 2. The IPC wire shapes already exist
> (PR #486 + the May 27 hybrid slice); this contract focuses on the
> **renderer hook surface** and the **fallback semantics** between
> `kg:search:hybrid` and `kg:search:fullText`. Promote relevant shapes to
> `src/electron/validation/searchSchemas.ts` once stable — they're already
> declared there as the source of truth.

**Tribe:** PersonalFlow _(Personal CRM / Local-first Desktop)_
**Slice:** Semantic Search Renderer Wiring
**Date:** 2026-06-01

---

## 1. Boundary

Two layered boundaries:

- **Engine boundary (already locked):** Electron main IPC handlers (`kg:search:hybrid`, `kg:search:fullText`) ↔ `SearchServiceFacade.hybridSearch()` / `.fullTextSearch()`. Wire shapes live in `src/electron/validation/searchSchemas.ts:55-64` (`searchHybridSchema`) and `:37-41` (`searchFullTextSchema`). This slice does **not** modify the engine boundary.
- **Renderer boundary (this slice's concern):** Network page search UI + Command Palette ↔ a new renderer hook `useNetworkSearch(...)` that wraps `searchClient.hybrid()` with a `searchClient.fullText()` fallback. Replaces the dead `useSemanticSearch.ts` hook.

## 2. Direction

Renderer → Main, async via `window.api.invoke(...)`. Read-only — no events emitted, no cache invalidation, no `kg:change` broadcast. One round-trip per debounced keystroke. AbortController cancels stale requests on input change.

## 3. The shape

### 3.1 IPC payload (wire) — already locked, documented for completeness

#### Request (`kg:search:hybrid`)

```ts
// Source: src/electron/validation/searchSchemas.ts:55-64
type HybridRequest = {
  query: string;                     // min length 1
  entity_types?: EntityType[];       // ['Contact', 'Company'] from Network page
  top_k?: number;                    // default 5, max 50
  candidate_multiplier?: number;     // default 3, range 1-10
  rrf_k?: number;                    // default 60
  heading_boost?: number;            // default 0.05, range 0-1
  mmr_lambda?: number;               // default 0.7, range 0-1
  similarity_threshold?: number;     // optional, range 0-1
};
```

Renderer sends `camelCase`; preload transforms to `snake_case` per CLAUDE.md non-negotiable.

#### Response (`HybridSearchResult[]` inside `ServiceResult`)

```ts
// Source: src/services/kg/SearchService.types.ts:61-66
type HybridSearchResult = {
  entity: Entity;                    // canonical KG shape (is_current: 1, ISO timestamps)
  score: number;                     // normalised to [0, 1]
  bm25_rank?: number;                // 1-indexed; undefined if entity not in BM25 lane
  vector_rank?: number;              // 1-indexed; undefined if entity not in vector lane
  boosted_terms?: string[];          // query terms that triggered name-match boost
  // Inherited from SearchResult:
  similarity?: number;               // raw cosine; only set when vector_rank defined
  relations?: Relation[];            // empty in hybrid path (out of scope)
  highlights?: string[];             // empty in hybrid path (out of scope)
};
```

#### Request (`kg:search:fullText`) — fallback path

```ts
// Source: src/electron/validation/searchSchemas.ts:37-41
type FullTextRequest = {
  query: string;
  entity_types?: EntityType[];
  limit?: number;                    // default 10, max 100
};
```

Response is `SearchResult[]` — a **structural subset** of `HybridSearchResult[]` (no `bm25_rank`, no `vector_rank`, no `boosted_terms`). Closing OQ-1 from the frame: **`HybridSearchResult` extends `SearchResult`**, so the renderer result-row component can consume either lane's output with the same picker code. No adapter needed; absence of optional fields drives the badge logic.

### 3.2 Renderer hook surface (NEW — this slice's primary deliverable)

```ts
// File: src/renderer/src/hooks/domain/useNetworkSearch.ts
// (replaces the dead useSemanticSearch.ts — see no-go "Dead-code retirement")

type UseNetworkSearchOptions = {
  entityTypes?: EntityType[];        // defaults to ['Contact', 'Company']
  debounceMs?: number;               // defaults to 200
  minQueryLength?: number;           // defaults to 2
  fallbackTimeoutMs?: number;        // defaults to 500
  topK?: number;                     // defaults to 10
};

type SearchLane = 'idle' | 'hybrid' | 'fullText';

type UseNetworkSearchReturn = {
  results: HybridSearchResult[];     // always hybrid shape, fullText results widened
  isSearching: boolean;              // debounced + in-flight
  lane: SearchLane;                  // 'hybrid' on success; 'fullText' after fallback
  fallbackUsed: boolean;             // true after a hybrid→fullText demotion this query
  error: SearchError | null;
  query: string;                     // debounced echo for tests
};

type SearchError =
  | { code: 'SERVICE_UNAVAILABLE'; message: string }   // embeddings not initialised
  | { code: 'TIMEOUT'; message: string }               // > fallbackTimeoutMs
  | { code: 'RATE_LIMIT'; message: string }            // > 60/min hybrid
  | { code: 'VALIDATION'; message: string };           // Zod rejection (dev-only)

function useNetworkSearch(
  query: string,
  options?: UseNetworkSearchOptions
): UseNetworkSearchReturn;
```

The hook widens `SearchResult` (from `fullText`) into the `HybridSearchResult` shape by setting `bm25_rank = undefined`, `vector_rank = undefined`, `boosted_terms = undefined`. Consumers SHOULD infer "this was a fallback row" from `lane === 'fullText'`, NOT from probing optional fields — this is a design convention enforced by `personalflow-frontend` review, not by CI. `→ fact: manual review gate (PR review by personalflow-frontend agent)`

### 3.3 Badge surface (in the existing result row component)

```tsx
// Pseudo-shape (real component already exists; this is the badge addition only)
{lane === 'hybrid' && result.vector_rank !== undefined && result.bm25_rank === undefined && (
  <Badge aria-label="Semantic match — found by meaning, not keyword">
    {t('search.badge.semantic')}
  </Badge>
)}
```

`aria-label` is mandatory (MEMORY: [[aria-label-requires-tabindex]] — badge is non-interactive but its container row IS focusable, so the badge inherits focus context). i18n key required.

## 4. Status codes — Error envelope mapping

| `ServiceResult` shape | Lane outcome | Renderer behaviour |
| --- | --- | --- |
| `{ success: true, data: HybridSearchResult[] }` | `hybrid` | Render; `lane='hybrid'`, `fallbackUsed=false` |
| `{ success: false, code: 'SERVICE_UNAVAILABLE' }` | demote | Fire `kg:search:fullText`; `lane='fullText'`, `fallbackUsed=true` |
| `{ success: false, code: 'RATE_LIMIT' }` | demote | Fire `kg:search:fullText` immediately (no retry); `lane='fullText'`, `fallbackUsed=true` |
| AbortController timeout > `fallbackTimeoutMs` | demote | Cancel hybrid in-flight, fire `kg:search:fullText`; `lane='fullText'`, `fallbackUsed=true`, `error.code='TIMEOUT'` |
| Zod validation rejection | hard fail | `error.code='VALIDATION'`; no fallback (dev-only; production paths never hit this) |
| `kg:search:fullText` also fails | hard fail | `lane='idle'`, `results=[]`, `error` populated |

## 5. Idempotency

Read-only; no idempotency key. Same query may fire repeatedly (debounced). Rate-limited at 60/min for hybrid, 200/min for fullText. The 60/min hybrid limit is the only place where a stable user typing fast could trip the fallback path — covered by a scenario.

## 6. Audit

This slice writes **zero** audit records and **zero** `kg:change` events. The check:

- Integration test asserts `mainWindow.webContents.send` is **not called** with `kg:change` during a search round-trip.
- Log-scanner architecture test in `tests/unit/architecture/no-pii-in-search-logs.test.ts` (see §10 row 2) is the privacy gate — no separate manual review needed.

## 7. Performance budget

Measured at the **renderer perceived** boundary — from `setQuery()` to `results` populated in the consuming component's render.

| Condition | p50 | p95 | p99 |
| --- | --- | --- | --- |
| Warm cache, `hybrid` lane, 10K entities | < 80 ms | < 200 ms | < 350 ms |
| Cold app start, first hybrid query (model load) | < 400 ms | < 800 ms | < 1200 ms |
| Fallback (`fullText` lane) on 10K entities | < 60 ms | < 150 ms | < 300 ms |
| End-to-end with `fallbackTimeoutMs=500` fired | < 600 ms | < 700 ms | < 850 ms |

Gates: vitest performance test reuses the May 27 slice's 10K-entity fixture; e2e Playwright test measures cold-start to first result via `performance.now()` markers around `inputValue` set → first `result-row` DOM attach.

## 8. Backward compatibility

- **`kg:search:fullText` channel:** unchanged. All existing callers (`Notes/wikiLinkSuggestion.ts`, `EntityOperationRouter.ts`, `bootstrapHelper.ts`, `searchHelper.ts`, Command Palette primary lane) keep their current behaviour. **Check:** the existing tests for these consumers pass unchanged in CI — see §10 row 6 for the test files. (A `git diff` allow-list is not enforceable in CI; the behavioural check is the consumer-tests-pass gate.)
- **`kg:search:hybrid` channel:** wire shape unchanged. This slice only adds consumers. **Check:** `tests/integration/electron/ipc-contract.test.ts` snapshot of channel registrations is unchanged.
- **`useSemanticSearch.ts`:** retired. Either renamed in-place to `useNetworkSearch.ts` with a refactored API, or deleted entirely. **Check:** post-merge grep for `useSemanticSearch` returns zero non-test imports.
- **Result-row component:** if shared between `fullText`-only consumers and the new hybrid lane, must remain shape-compatible. **Check:** existing snapshot tests pass unchanged; new tests cover `bm25_rank`/`vector_rank`/`boosted_terms` rendering.
- **Command Palette behaviour:** see §9 OQ-3 — frame leans toward keeping today's "BM25 primary + semantic fallback on empty results" pattern. If we keep it, `useCommandPaletteLogic.ts:213` continues to call `searchClient.semantic` (not hybrid). No change for ⌘K UX. **Locking this in §9 is part of beat 2.**

## 9. Open questions for beat 2

Locked by the schema read above:

- ~~OQ-1 (frame): hybrid envelope vs fullText shape~~ → **CLOSED.** `HybridSearchResult extends SearchResult`; no adapter needed.

Remaining:

- **OQ-2 — Cold-cache UX.** Three options: (a) skeleton rows during cold load; (b) spinner only, no rows; (c) "lexical first via fullText, swap to hybrid when ready". Recommendation: (a) skeleton — matches Network page pattern elsewhere. Lock here so beat 3 has a single UX.
- **OQ-3 — Command Palette.** Keep today's "BM25 primary, semantic fallback" (no change) OR upgrade ⌘K primary to hybrid? Recommendation: **keep today's**. ⌘K is latency-sensitive (< 50 ms feel target); hybrid adds 80-200 ms p50. Only the Network page migrates.
- **OQ-4 — Feature flag.** Settings table toggle (`settings.search.engine = 'hybrid' | 'fullText'`) defaulting to `hybrid`, OR hardcoded `hybrid` with no escape hatch? Recommendation: **settings toggle**, so a user on a slow machine can opt back to BM25 without re-installing. Costs ~30 LOC for the settings read + UI checkbox. Beat 2 closes whether the checkbox UI ships this slice or follows.
- **OQ-5 — `useSemanticSearch` fate.** Rename in-place to `useNetworkSearch` (preserves git blame, ~250 LOC refactor, test file renames) OR delete + write fresh (~150 LOC new + delete the old)? Recommendation: **rename + refactor**. Preserves history of the debounce/abort/fallback logic that's worth keeping.
- **OQ-6 — i18n keys.** Three new keys: `search.badge.semantic`, `search.fallback.lexicalOnly`, `search.error.serviceUnavailable`. Lock English + French copy in beat 2 (existing locale files are `en.json` and `fr.json`).

## 10. No-go checks (cross-reference to frame)

Every no-go from `frame.md` §3 maps to a verification artefact below:

| No-go | Check | Artefact |
| --- | --- | --- |
| Accessibility | axe-core on Network page + e2e aria-live assertion | `tests/unit/renderer/Network.a11y.test.tsx` + `tests/e2e/network-search.spec.ts` |
| Privacy | log-scanner regex on `useNetworkSearch.ts` consumers | `tests/unit/architecture/no-pii-in-search-logs.test.ts` (new) |
| Audit trail | `kg:change` not emitted during search | `tests/integration/renderer/search-no-emit.test.ts` (new) |
| Domain conformance | IPC snake/camel contract test unchanged | `tests/integration/electron/ipc-contract.test.ts` (existing) |
| Performance | p95 ≤ 250 ms warm, fallback ≤ 500 ms | `tests/performance/network-search.perf.test.ts` (new) |
| Backward compat | `fullText` consumers' `git diff` empty on non-renaming lines | manual review gate + CI on existing test files |
| Portability | zero new migrations | `git diff --stat src/database/migrations/` empty |
| Dead-code retirement | architecture test: `grep useSemanticSearch` in `src/renderer` excluding test files MUST return ≥1 import OR zero matches | `tests/unit/architecture/dead-hook-retired.test.ts` (new — mirror of `entity-import-guard.test.ts`) |

---

## 11. Open-question lock-in (post-contract-check, 2026-06-01)

| OQ | Decision | Rationale |
| --- | --- | --- |
| **OQ-2 Cold-cache UX** | **Skeleton rows** during cold load. 3 skeleton rows shown immediately when `query.length >= minQueryLength` while the first request is in-flight; replaced atomically when results arrive. | Matches existing Network page loading pattern; avoids the "lexical-then-swap" flicker that confuses Cmd+A selection. |
| **OQ-3 Command Palette** | **No change.** Keep `useCommandPaletteLogic.ts:213` calling `searchClient.semantic` as the empty-result fallback; primary lane stays `searchClient.fullText`. | ⌘K is latency-sensitive (< 50 ms feel target). Hybrid adds 80-200 ms p50 — unacceptable for the primary palette interaction. Only the Network page migrates. |
| **OQ-4 Feature flag** | **`settings.search.engine: 'hybrid' \| 'fullText'`** — new setting, default `'hybrid'`. Read by `useNetworkSearch` at hook init + reactively via the existing settings hook. Settings UI checkbox **deferred to a follow-up slice** (a hidden setting suffices for v1; the toggle is a debugging/escape hatch, not a primary user surface). | Lets a user on a slow machine drop back to BM25 without a re-install. Hidden v1 keeps the slice contained at 2 engineer-days. |
| **OQ-5 `useSemanticSearch` fate** | **Rename-in-place** to `useNetworkSearch.ts` with the refactored API from §3.2. Move the file via `git mv` to preserve blame. Update the test file (`useSemanticSearch.test.ts` → `useNetworkSearch.test.ts`) and adapt assertions. | Preserves history of the debounce / abort / fallback logic that's worth keeping. Avoids a fresh ~150 LOC write when ~70% of the existing code is reusable. |
| **OQ-6 i18n keys** | Three new keys with English + French copy locked: <ul><li>`search.badge.semantic` — EN: "Semantic match" · FR: "Correspondance sémantique"</li><li>`search.fallback.lexicalOnly` — EN: "Showing lexical results — semantic engine unavailable" · FR: "Résultats lexicaux uniquement — moteur sémantique indisponible"</li><li>`search.error.serviceUnavailable` — EN: "Search service unavailable" · FR: "Service de recherche indisponible"</li></ul> | Strings short enough to fit in the existing result-list header / inline affordance. French phrasing follows existing PersonalFLOW FR locale patterns (capitalized first word, no period on inline labels). |

**Exit-criteria satisfied:** contract drift closed (patches C1-C4), all open questions locked, 8 no-go categories have named checks, performance budgets numeric, error envelope exhaustive.

→ **Move to beat 3 (Facts):** write the gherkin scenarios for §4 status-code matrix, §7 performance budget, and §10 no-go traceability; then the test files implied by §10.

---

> _Promote relevant shapes to `src/electron/validation/searchSchemas.ts` (already source of truth) and `src/services/kg/SearchService.types.ts` (already source of truth). The renderer hook surface in §3.2 lives in `src/renderer/src/hooks/domain/useNetworkSearch.ts` — file does not yet exist; this contract is its spec._
