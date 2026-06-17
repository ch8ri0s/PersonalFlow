# Gherkin scenarios — Semantic Search Renderer Wiring
#
# Tribe: PersonalFlow · Slice owner: Olivier · Date: 2026-06-01
# Frame: ./frame.md · Contract: ./contract-sketch.md · Audit: ./contract-check-report.md
#
# Each scenario is a verifiable claim from the contract sketch lifted into
# executable form. Mapping to contract-sketch.md sections:
#
#   Scenario  1 → §4 row 1     (happy path: hybrid SUCCESS)
#   Scenario  2 → §4 row 2     (SERVICE_UNAVAILABLE → fullText fallback)
#   Scenario  3 → §4 row 3     (RATE_LIMIT → fullText fallback)
#   Scenario  4 → §4 row 4     (TIMEOUT > 500ms → fullText fallback)
#   Scenario  5 → §4 row 6     (both lanes fail → hard error)
#   Scenario  6 → §2 + §3.2    (AbortController cancels stale request)
#   Scenario  7 → §11 OQ-2     (cold-cache: skeleton rows)
#   Scenario  8 → §3.3 badge   (semantic-only badge appears on vector-only matches)
#   Scenario  9 → §11 OQ-4     (settings toggle: hybrid → fullText engine)
#   Scenario 10 → §11 OQ-3     (Command Palette unchanged: ⌘K stays BM25-primary)
#   Scenario 11 → §10 row 1    (no-go: accessibility — axe-core + aria-live)
#   Scenario 12 → §10 row 2    (no-go: privacy — no query string in logs)
#   Scenario 13 → §10 row 3    (no-go: audit — no kg:change emitted)
#   Scenario 14 → §10 row 5    (no-go: performance — p95 ≤ 250 ms warm)
#   Scenario 15 → §10 row 6    (no-go: backward compat — fullText consumers unchanged)
#   Scenario 16 → §10 row 8    (no-go: dead-code retirement — useSemanticSearch retired)

Feature: Network page search surfaces semantically related entities
  As Sam, a PersonalFLOW user, on the local desktop app,
  I want to type a contact query like "VP engineering at Stripe"
  So that I see the right person even when their stored title is phrased
  differently — without paying a latency cost when the semantic engine is
  unavailable or my machine is offline.

  Background:
    Given the local PersonalFLOW database contains 10000 entities
    And entity "alice-eng-lead-stripe" exists as a Contact named "Alice Chen" with company_name "Stripe" and job_title "Engineering Lead, Stripe"
    And entity "stripe-co" exists as a Company named "Stripe"
    And the FTS5 index `entities_fts` is in sync with the entities table
    And the vector repository contains a 384-dimension embedding for every active entity
    And Sam is on the Network page with the search input focused
    And the setting `settings.search.engine` is `"hybrid"` (default)

  # ─────────────────────────────────────────────────────────────────────────
  # §4 — Status-code matrix (6 outcomes)
  # ─────────────────────────────────────────────────────────────────────────

  Scenario: 1 — Hybrid lane returns relevant results for a natural-language query
    When Sam types "VP eng at Stripe" into the Network search input
    And the debounce window of 200 ms elapses
    And the IPC channel `kg:search:hybrid` resolves with `success: true`
    Then the result list displays entity id "alice-eng-lead-stripe" in the top 5
    And the hook state has `lane === "hybrid"`
    And the hook state has `fallbackUsed === false`
    And `error` is `null`
    And no call to `kg:search:fullText` was made for this query

  Scenario: 2 — SERVICE_UNAVAILABLE demotes to fullText lane
    Given the embedding service is not initialised on app start
    When Sam types "Alice" into the Network search input
    And the IPC channel `kg:search:hybrid` resolves with `success: false` and `code: "SERVICE_UNAVAILABLE"`
    Then the hook fires `kg:search:fullText` with the same query
    And the result list displays entity id "alice-eng-lead-stripe" if it matches by BM25
    And the hook state has `lane === "fullText"`
    And the hook state has `fallbackUsed === true`
    And the inline affordance "Showing lexical results — semantic engine unavailable" is visible
    And the affordance has i18n key `search.fallback.lexicalOnly`

  Scenario: 3 — RATE_LIMIT (61st hybrid call within 60s) demotes to fullText lane
    Given Sam has issued 60 hybrid searches in the last 60 seconds
    When Sam types a new query "Stripe" and the debounce elapses
    And the IPC channel `kg:search:hybrid` resolves with `success: false` and `code: "RATE_LIMIT"`
    Then the hook fires `kg:search:fullText` with the same query immediately (no retry)
    And the hook state has `lane === "fullText"`
    And the hook state has `fallbackUsed === true`

  Scenario: 4 — Renderer-side 500 ms timeout aborts hybrid and demotes to fullText
    Given the IPC channel `kg:search:hybrid` will take 800 ms to resolve
    When Sam types "Alice" and the debounce elapses
    And 500 ms passes without the hybrid response
    Then the renderer aborts the in-flight hybrid request via AbortController
    And the hook fires `kg:search:fullText` with the same query
    And the hook state has `lane === "fullText"`
    And the hook state has `error.code === "TIMEOUT"`
    And the total renderer-perceived latency is below 700 ms p95

  Scenario: 5 — Both lanes fail surfaces a hard error to the user
    Given the IPC channel `kg:search:hybrid` resolves with `success: false` and `code: "SERVICE_UNAVAILABLE"`
    And the IPC channel `kg:search:fullText` also resolves with `success: false`
    When Sam types "Alice" and the debounce elapses
    Then the hook state has `lane === "idle"`
    And `results` is an empty array
    And `error` is populated with a localised message
    And the user-visible error uses i18n key `search.error.serviceUnavailable`

  # ─────────────────────────────────────────────────────────────────────────
  # §2 / §3.2 — Cancellation semantics
  # ─────────────────────────────────────────────────────────────────────────

  Scenario: 6 — Typing a new query cancels the in-flight request
    Given Sam typed "Ali" and the hybrid request is in flight
    When Sam types one more character, making the query "Alic", and the debounce elapses
    Then the AbortController for "Ali" is aborted
    And no result row from the "Ali" request is rendered
    And a fresh hybrid request for "Alic" is issued
    And the result list reflects only the "Alic" response

  # ─────────────────────────────────────────────────────────────────────────
  # §11 OQ-2 — Cold-cache UX (skeleton rows)
  # ─────────────────────────────────────────────────────────────────────────

  Scenario: 7 — Cold app start shows skeleton rows during first hybrid request
    Given the app has just started and the Transformers.js embedding model is not yet loaded
    When Sam types "Alice" and the debounce elapses
    Then 3 skeleton rows are rendered immediately
    And the skeleton rows have `aria-busy="true"`
    And when the hybrid response arrives within 800 ms p95
    Then the skeleton rows are replaced atomically by the real results
    And no intermediate fullText results were rendered between skeleton and final

  # ─────────────────────────────────────────────────────────────────────────
  # §3.3 — Semantic-match badge
  # ─────────────────────────────────────────────────────────────────────────

  Scenario: 8 — Vector-only matches receive the "semantic match" badge
    When Sam types "VP eng at Stripe" and the hybrid response arrives
    And the result for "alice-eng-lead-stripe" has `vector_rank === 1` and `bm25_rank === undefined`
    Then that result row displays a badge with i18n key `search.badge.semantic`
    And the badge has an `aria-label` reading "Semantic match — found by meaning, not keyword"
    And result rows where `bm25_rank` is defined do NOT display the badge

  # ─────────────────────────────────────────────────────────────────────────
  # §11 OQ-4 — Settings engine toggle
  # ─────────────────────────────────────────────────────────────────────────

  Scenario: 9 — User sets `settings.search.engine` to `"fullText"` to bypass hybrid
    Given Sam has set `settings.search.engine` to `"fullText"` via the hidden setting
    When Sam types "Alice" and the debounce elapses
    Then the hook fires `kg:search:fullText` directly
    And no call to `kg:search:hybrid` is made
    And the hook state has `lane === "fullText"`
    And the hook state has `fallbackUsed === false` (this is intentional, not a fallback)

  # ─────────────────────────────────────────────────────────────────────────
  # §11 OQ-3 — Command Palette unchanged
  # ─────────────────────────────────────────────────────────────────────────

  Scenario: 10 — Command Palette ⌘K still uses BM25 primary + semantic empty-result fallback
    Given Sam opens the Command Palette via ⌘K
    When Sam types "Alice"
    Then the Command Palette fires `kg:search:fullText` as the primary lane
    And the Command Palette never fires `kg:search:hybrid`
    And only if `kg:search:fullText` returns zero results does `kg:search:semantic` fire as the fallback
    And the line `useCommandPaletteLogic.ts` calling `searchClient.semantic` is preserved verbatim from pre-slice state

  # ─────────────────────────────────────────────────────────────────────────
  # §10 — No-go traceability
  # ─────────────────────────────────────────────────────────────────────────

  Scenario: 11 — Accessibility — Network search has no WCAG AA violations and announces results
    Given Sam is on the Network page with the search input focused
    When axe-core scans the rendered page after a hybrid response of 5 results
    Then no violations of impact "serious" or "critical" are reported
    And an `aria-live="polite"` region contains the text "5 results"
    And keyboard navigation reaches every result row via Tab in DOM order

  Scenario: 12 — Privacy — no raw query string appears in application logs
    Given Sam types "Alice Chen secret project" into the Network search input
    When the debounce elapses and the hybrid request completes
    Then no entry in the application log matches the regex `/logger\.(info|debug|error|warn)\([^)]*query[^L]/`
    And log entries about the search contain only `{ queryLength, resultCount, durationMs, lane }` metadata
    And the string "Alice Chen secret project" does not appear anywhere in the log output

  Scenario: 13 — Audit — search round-trip emits zero `kg:change` events
    Given the main process exposes `mainWindow.webContents.send` as a spy
    When Sam types "Alice" and the hybrid response arrives
    Then `mainWindow.webContents.send` was called zero times with channel `kg:change`
    And no observation row is inserted as a side effect of the search

  Scenario: 14 — Performance — p95 renderer-perceived latency below 250 ms on warm cache
    Given the local database has 10000 entities seeded
    And the Transformers.js model is already loaded (warm cache)
    When Sam issues 100 hybrid queries with varying inputs through the Network search
    Then the p95 of renderer-perceived latency (input set → first result row attached to DOM) is below 250 ms
    And the p50 is below 80 ms
    And the p99 is below 350 ms

  Scenario: 15 — Backward compatibility — fullText consumers behave identically
    Given the existing tests for `Notes/wikiLinkSuggestion.ts`, `EntityOperationRouter.ts`, `bootstrapHelper.ts`, and `searchHelper.ts` pass before this slice
    When this slice's changes are applied and the same tests run
    Then every one of those existing tests passes unchanged
    And the IPC contract snapshot for `kg:search:fullText` and `kg:search:hybrid` is unchanged

  Scenario: 16 — Dead-code retirement — `useSemanticSearch` is retired
    When a grep for `useSemanticSearch` is run across `src/renderer` excluding `*.test.*` files
    Then either the grep returns at least 1 non-test import OR the file `src/renderer/src/hooks/domain/useSemanticSearch.ts` no longer exists
    And if the file is retained, it has been renamed in-place to `useNetworkSearch.ts` and its API matches the §3.2 contract
