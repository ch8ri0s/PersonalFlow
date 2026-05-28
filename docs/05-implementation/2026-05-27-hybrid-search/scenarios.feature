# Gherkin scenarios — Hybrid Search (RRF + Heading Boost + MMR)
#
# Tribe: PersonalFlow · Slice owner: Olivier · Date: 2026-05-27
# Frame: ./frame.md · Contract: ./contract-sketch.md
#
# These scenarios encode the verifiable claims from the contract sketch's
# §"Beat-3 test obligations" + the universal no-go category checks pinned
# in frame.md. Obligation #11 (preload bridge totality) is deliberately
# absent here — the contract declares it as a unit test, not a gherkin
# scenario (see plan Task 14b for the test code).
#
# Mapping to contract-sketch.md obligations:
#   Scenario 1  → Obligation #1  (happy path: recruiter-at-Stripe)
#   Scenario 2  → Obligation #2  (MMR diversity: 5 John Smiths)
#   Scenario 3  → Obligation #3  (soft-delete race)
#   Scenario 4  → Obligation #4  (graceful degradation: FTS down)
#   Scenario 5  → Obligation #5  (graceful degradation: vector down)
#   Scenario 6  → Obligation #6  (both down → BOTH_RETRIEVERS_FAILED)
#   Scenario 7  → Obligation #7  (validation rejects empty)
#   Scenario 8  → Obligation #8  (rate limit on 61st call)
#   Scenario 9  → Obligation #10 (backward compat: fullText / semantic)
#   Scenario 10 → no-go #2 (privacy: no query text in logs)
#   Scenario 11 → no-go #5 (performance SLO: p95 ceiling)
#   Scenario 12 → no-go #3 (audit: no observation row written)
#   Scenario 13 → Obligation #9 (snake/camel boundary at handler level)
#
# Accessibility (frame.md no-go #1) — N/A this slice: no UI surface ships.
# The consumer-UI slice inherits axe-core + DialogDescription obligations.

Feature: Hybrid search lifts the right entity for natural-language queries
  As Sam, a PersonalFLOW user, on the local desktop app,
  I want to type a natural-language query like "recruiter at Stripe"
  So that I see the matching entity in the top results, even when neither
  exact-name match nor pure semantic match alone would surface it.

  Background:
    Given the local PersonalFLOW database contains 10000 entities
    And entity "alice-recruiter-stripe" exists as a Contact named "Alice Recruiter Stripe" with company_name "Stripe" and job_title "Senior Recruiter"
    And entity "stripe-co" exists as a Company named "Stripe"
    And the FTS5 index `entities_fts` is in sync with the entities table
    And the vector repository contains a 384-dimension embedding for every active entity
    And the renderer process is connected to the main process via IPC

  # ── Happy path ─────────────────────────────────────────────────────────
  Scenario: Sam finds Alice Recruiter Stripe via a natural-language query
    Given Sam's renderer invokes `window.api.search.hybrid("recruiter Stripe")`
    When the IPC handler `kg:search:hybrid` returns
    Then the response envelope is `success: true`
    And `data.length` is at most 5
    And `data[0..1]` contains entity id "alice-recruiter-stripe"
    And the top result has `score` equal to 1.0
    And every other result has `score` in the range [0, 1]
    And the response duration is below 50 ms p95 on a 10000-entity database
    And no `observations` row was inserted as a side effect of the search

  # ── MMR diversity edge case ────────────────────────────────────────────
  Scenario: MMR caps near-identical "John Smith" candidates in the top 5
    Given 5 Contacts exist all named "John Smith" with distinct city properties
    And 5 additional Contacts exist named "Person N Smith" for N from 1 to 5
    When Sam's renderer invokes `window.api.search.hybrid("John Smith", { topK: 5, mmrLambda: 0.5 })`
    Then the response envelope is `success: true`
    And `data.length` equals 5
    And at most 2 entries in `data` have name exactly equal to "John Smith"

  # ── Soft-delete race ───────────────────────────────────────────────────
  Scenario: Hybrid search excludes entities soft-deleted between FTS hit and hydration
    Given entity "ghost-1" exists as a Contact named "Ghost One"
    And entity "ghost-1" is marked `is_current = 0` after the FTS index has cached it
    When Sam's renderer invokes `window.api.search.hybrid("ghost")`
    Then the response envelope is `success: true`
    And `data` does not contain an entry whose entity id equals "ghost-1"
    And no exception propagates to the renderer

  # ── Graceful degradation: FTS down ─────────────────────────────────────
  Scenario: When FTS rejects, hybrid returns vector-only contributions
    Given `FullTextSearchService.fullTextSearch` throws "FTS table missing" for every call
    And `SemanticSearchService.semanticSearch` returns 3 successful candidates
    When Sam's renderer invokes `window.api.search.hybrid("any query")`
    Then the response envelope is `success: true`
    And `data.length` is greater than 0
    And every entry in `data` has `vector_rank` defined
    And every entry in `data` has `bm25_rank` undefined

  # ── Graceful degradation: vector down ──────────────────────────────────
  Scenario: When the vector retriever rejects, hybrid returns FTS-only contributions
    Given `SemanticSearchService.semanticSearch` throws "embeddings unavailable" for every call
    And `FullTextSearchService.fullTextSearch` returns 3 successful candidates
    When Sam's renderer invokes `window.api.search.hybrid("any query")`
    Then the response envelope is `success: true`
    And `data.length` is greater than 0
    And every entry in `data` has `bm25_rank` defined
    And every entry in `data` has `vector_rank` undefined

  # ── Both retrievers down ───────────────────────────────────────────────
  Scenario: When both retrievers fail, hybrid returns BOTH_RETRIEVERS_FAILED
    Given `FullTextSearchService.fullTextSearch` throws for every call
    And `SemanticSearchService.semanticSearch` throws for every call
    When Sam's renderer invokes `window.api.search.hybrid("any query")`
    Then the response envelope is `success: false`
    And `code` equals "BOTH_RETRIEVERS_FAILED"
    And `error` matches "/^Hybrid search: both BM25 and vector/"
    And the renderer process does NOT crash
    And the response includes `correlationId` and `requestId` per IPC factory convention

  # ── Validation error ───────────────────────────────────────────────────
  Scenario: Empty query string is rejected before reaching the service
    Given the renderer has not yet invoked any hybrid search this session
    When Sam's renderer invokes `window.api.search.hybrid("")`
    Then the response envelope is `success: false`
    And `code` equals "VALIDATION_ERROR"
    And `issues` is a non-empty array
    And `services.kgSearchService.hybridSearch` was not called

  # ── Rate limit ─────────────────────────────────────────────────────────
  Scenario: The 61st hybrid search call within a 60-second window is rate-limited
    Given Sam's renderer has made exactly 60 successful hybrid search calls in the past 60 seconds
    When Sam's renderer invokes `window.api.search.hybrid("anything")`
    Then the response envelope is `success: false`
    And `code` equals "RATE_LIMITED"
    And `retryAfter` is a positive integer in seconds
    And the response includes `correlationId` and `requestId`

  # ── Backward compatibility ─────────────────────────────────────────────
  Scenario: Existing fullText and semantic IPC channels remain byte-identical
    Given the integration suite `SearchServiceFacade.test.ts` from the pre-slice baseline
    When the same suite is executed against the post-slice build
    Then every assertion in the suite passes without code change
    And the IPC channel registration count for `kg:search:fullText` is unchanged
    And the IPC channel registration count for `kg:search:semantic` is unchanged

  # ── No-go: privacy (Frame #2) ──────────────────────────────────────────
  Scenario: Hybrid search never logs raw query text or entity names
    Given the application logger is captured into a sink for the duration of the test
    And Sam's renderer invokes `window.api.search.hybrid("very private query about Alice Recruiter")`
    When the request completes
    Then the captured log contains no line with the substring "very private query"
    And the captured log contains no line with the substring "Alice Recruiter"
    And every log line emitted by `HybridSearchService` contains only the keys queryLength, topK, candidateMultiplier, resultCount, duration

  # ── No-go: performance / SLO (Frame #5) ────────────────────────────────
  Scenario: Hybrid search p95 latency stays within budget on a 10K-entity DB
    Given the perf-bench fixture seeds 10000 active entities with deterministic embeddings
    And `p95(fullTextSearch)` is measured at B_fts milliseconds on the same fixture
    And `p95(semanticSearch)` is measured at B_sem milliseconds on the same fixture
    When 500 hybrid search calls are executed against the fixture
    Then the measured `p95(hybridSearch)` is less than or equal to `max(B_fts, B_sem) + 15` milliseconds
    And the measured `p50(hybridSearch)` is below 50 milliseconds
    And the measured cold-start (first call) latency is at most 250 milliseconds

  # ── No-go: audit trail (Frame #3) ──────────────────────────────────────
  Scenario: Hybrid search does not write any observations row
    Given the observations table has a known row count N before the search
    When Sam's renderer invokes `window.api.search.hybrid("anything")` and the response returns
    Then the observations table row count is exactly N
    And no INSERT, UPDATE, or DELETE was executed against the observations table during the search

  # ── No-go: domain conformance / snake-camel boundary (Frame #4) ────────
  Scenario: The IPC handler accepts only snake_case payload keys
    Given a malformed renderer call that bypasses the preload bridge and emits camelCase keys directly
    When `ipcRenderer.invoke('kg:search:hybrid', { query: 'q', topK: 5 })` is called
    Then Zod validation rejects the payload because `topK` is not a known key
    And the response envelope is `success: false` with `code` equal to "VALIDATION_ERROR"
    And `issues` mentions an unrecognized key

  # NOTE: Obligation #11 (preload bridge totality) is intentionally absent.
  # It is enforced by `tests/unit/main/preload/search.test.ts` per
  # plan Task 14b. Adding a gherkin scenario for an intra-renderer pure
  # function would couple beat-3 e2e tests to internals.
