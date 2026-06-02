# Gherkin scenarios — BaseService Error Code Propagation
#
# Tribe: PersonalFlow · Slice owner: Olivier · Date: 2026-05-27
# Frame: ./frame.md · Contract: ./contract-sketch.md
#
# Internal-tooling slice with a developer-experience outcome. The "user" in
# scenarios is the **PersonalFlow developer/maintainer** observing behaviour
# through test output, returned envelope shapes, grep results, and CI gates.
# No end-user scenarios; no UI surface; no IPC payload changes.
#
# Mapping to contract-sketch.md §"Beat-3 test obligations":
#   Scenario 1  → Obligation #1  (string-code propagation)
#   Scenario 2  → Obligation #2  (numeric-code propagation)
#   Scenario 3  → Obligation #3  (plain Error backward-compat — no `code` key)
#   Scenario 4  → Obligation #4  (non-string-non-number code dropped)
#   Scenario 5  → Obligation #5 + no-go #5 (performance budget ≤ 0.5 ms p95)
#   Scenario 6  → Obligation #6 + no-go #8 (searchHandlers refactor — grep)
#   Scenario 7  → Obligation #6 + no-go #8 (hybrid integration tightens)
#   Scenario 8  → Obligation #7 + no-go #6 (regression sweep)
#   Scenario 9  → Obligation #8 + no-go #7 (no new migrations)
#   Scenario 10 → no-go #2 (privacy — codes are stable enums, no PII)
#   Scenario 11 → no-go #3 (audit-trail — no observations row written)
#
# Accessibility (no-go #1) — N/A this slice: no UI surface.

Feature: BaseService propagates typed error codes through to IPC handlers
  As a PersonalFlow developer who throws a typed error from any service method,
  I want the `code` field round-tripped through `withRetryAndContext`
  So that IPC handlers can `if (result.code === 'X')` directly without
  resorting to brittle message-matching on `result.error`.

  Background:
    Given the PersonalFlow main process is running on dev (PR #482 merged)
    And `src/utils/ServiceResultBuilder.ts:5-12` already declares `ServiceResult<T>` with `code?: number | string`
    And `src/services/BaseService.ts:300-336` is the `handleError` implementation under test
    And a test fixture service `ProbeService extends BaseService` is available

  # ── Happy path: string code ────────────────────────────────────────────
  Scenario: A service throws a typed error and the code reaches the envelope
    Given a class `MyTypedError extends Error` declares `readonly code = 'MY_CODE' as const`
    And a `ProbeService.failingMethod` throws `new MyTypedError()` inside `withRetryAndContext`
    When the developer awaits `service.failingMethod(context)`
    Then the returned `ServiceResult` has `success: false`
    And `result.error` equals the thrown error's message
    And `result.code` equals `'MY_CODE'`
    And `Object.keys(result)` contains `'code'` exactly once

  # ── Happy path variant: numeric code ───────────────────────────────────
  Scenario: A service throws an error with a numeric code and it propagates as a number
    Given an error instance `e = new Error('boom')` is decorated with `(e as any).code = 42`
    And a `ProbeService.failingMethod` throws `e`
    When the developer awaits `service.failingMethod(context)`
    Then `result.code` equals `42` (the literal number, not the string `'42'`)
    And `typeof result.code` equals `'number'`

  # ── Backward-compat: plain Error ───────────────────────────────────────
  Scenario: A plain Error with no code property produces a byte-identical envelope to today
    Given a `ProbeService.failingMethod` throws `new Error('plain message')`
    And a snapshot of today's pre-slice envelope is recorded as the baseline
    When the developer awaits `service.failingMethod(context)`
    Then `Object.keys(result).sort((a, b) => a.localeCompare(b))` does NOT contain `'code'`
    And `result` matches the recorded pre-slice baseline byte-for-byte (excluding fields with non-deterministic values like `requestId` and `timestamp`)

  # ── Defensive: non-string-non-number code is dropped ───────────────────
  Scenario: An error.code that is neither string nor number is silently dropped
    Given an error instance `e = new Error('boom')` is decorated with `(e as any).code = { nested: 'object' }`
    And a `ProbeService.failingMethod` throws `e`
    When the developer awaits `service.failingMethod(context)`
    Then `Object.keys(result)` does NOT contain `'code'`
    And no `[object Object]` string leaks anywhere in the response

  # ── No-go: performance / SLO ───────────────────────────────────────────
  Scenario: handleError per-call overhead stays within budget
    Given a vitest micro-benchmark fixture
    When the benchmark runs 10000 iterations of `handleError(new Error('x'))` (baseline)
    And the benchmark runs 10000 iterations of `handleError(decoratedError)` (with `code = 'X'`)
    Then `p95(decorated) - p95(baseline)` is less than or equal to 0.5 milliseconds

  # ── No-go: hybrid regression / grep gate ───────────────────────────────
  Scenario: The hybrid handler no longer message-matches on the FTS+vector failure
    Given the slice's changes have been applied to dev
    When the developer runs `grep -rn "startsWith.*Hybrid search: both BM25" src/electron/handlers/migrated/`
    Then the grep result is empty
    And the developer runs `grep -rn "Follow-up.*BaseService.handleError" src/electron/handlers/migrated/searchHandlers.ts`
    And that grep result is also empty (the follow-up note is also removed because the follow-up is done)

  # ── No-go: hybrid regression / integration assertion ───────────────────
  Scenario: The hybrid Both-retrievers-down integration test asserts on code, not message
    Given the existing integration test `tests/integration/kg/hybrid-search.test.ts` exercises the both-retrievers-fail path
    When the test runs against the post-slice build
    Then the assertion inspects `result.code === 'BOTH_RETRIEVERS_FAILED'` directly
    And no assertion in the file references the literal string `"Hybrid search: both BM25 and vector"`
    And the 3 existing hybrid integration scenarios still PASS

  # ── No-go: backward compatibility / regression sweep ───────────────────
  Scenario: All pre-existing service tests pass unchanged
    Given the full unit + integration suites are run against the post-slice build
    When `npx vitest run` completes
    Then every test that passed pre-slice still PASSES
    And `npm run typecheck` exits 0
    And `npm run lint -- --max-warnings=0` exits 0

  # ── No-go: portability ─────────────────────────────────────────────────
  Scenario: No new persistent state is introduced
    Given the slice's diff against pre-slice dev
    When `git diff --stat dev..feature/<slice-branch> -- src/database/migrations/` is run
    Then the output is empty

  # ── No-go: privacy ─────────────────────────────────────────────────────
  Scenario: Error codes carry no user-supplied content or PII
    Given the application logger is captured into a sink during a session that triggers BOTH_RETRIEVERS_FAILED
    And the captured `ServiceResult.code` value is collected
    When the test inspects each emitted code value
    Then every code value matches the pattern `^[A-Z][A-Z0-9_]*$` (uppercase + underscores + digits only — stable enum constants)
    And no code value contains user-supplied query text, entity names, AVS numbers, email addresses, or phone numbers
    And the developer-side audit grep `grep -rn "throw.*Error.*code.*=\s*\(query\|userInput\|input\)" src/services/` returns no matches

  # ── No-go: audit trail ─────────────────────────────────────────────────
  Scenario: handleError writes no observations row (read-only transformation)
    Given the `observations` table has known row count N before a failing service call
    When a service throws inside `withRetryAndContext` and `handleError` builds the envelope
    Then the `observations` table row count is still N
    And no INSERT, UPDATE, or DELETE statement was executed against the observations table during the error path
    And the existing `logger.error(formattedError, ...)` call at `BaseService.ts:315-322` logs exactly the same fields it logged pre-slice (no new fields added — `error.code` is NOT logged in this slice; that is a separate concern)

  # NOTE: Obligation #4 (non-string-non-number code) is the defensive negative-test.
  # Most beat-3 obligations are pure-unit tests; this scenarios.feature serves as the
  # human-readable contract narrative, with the actual vitest test files providing
  # the executable verification per beat-3-facts.md.
