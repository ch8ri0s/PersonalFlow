---
title: 'Story 40.3: Observability for entity write latency'
type: 'feature'
created: '2026-11-15'
baseline_revision: '384fba813c7182731c4b8ced95fe9ecbfb5d9500'
status: 'done'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/planning-artifacts/epics/epic-40-universal-audit-log.md'
  - '{project-root}/docs/05-implementation/40-1-entity-write-inventory/inventory.md'
warnings: []
deferred:
  - summary: >-
      Packaged builds drop the debug latency entries, so only budget overruns (warn) reach production logs.
    evidence: |-
      src/utils/electronLogger.ts debug() returns early when NODE_ENV is production and options.level is not 'debug' (default level 'info'). p50/p95 from duration_ms is available in dev sessions or with the log level raised; making debug visible in production is a logger-level decision outside this story.
    location: >-
      src/utils/electronLogger.ts:131
    severity: medium
  - summary: >-
      The perf harness runs with the logger mocked, so it does not measure the cost of a real debug write per row in dev builds.
    evidence: |-
      tests/setup/vitest.setup.base.ts mocks src/utils/logger globally; entity-update-latency.perf.test.ts p95 (1.06 ms) therefore excludes electron-log file I/O. Settling it needs a perf run against the real electron-log transport.
    location: >-
      tests/performance/entity-update-latency.perf.test.ts
    severity: low (unverified)
---

<intent-contract>

## Intent

**Problem:** Story 40.2 routed every entity property write through `writeEntityWithAudit`, but nothing reports how long that write takes in a running app, so a regression past the NFR1 budget (5 ms p95) is invisible until someone reruns the perf harness (NFR7).

**Approach:** Time the body of `writeEntityWithAudit` with `performance.now()` and, after the UPDATE succeeds, emit one structured log entry through the existing `logger`: `debug` normally, `warn` with `budget_ms` / `overrun_ms` when the duration exceeds the NFR1 budget. The budget moves into production code as an exported constant and the tests util re-exports it, so there is one source of truth.

## Boundaries & Constraints

**Always:** keep `writeEntityWithAudit` synchronous (no await, no transaction, no allocation beyond the log object); log keys are snake_case (`op`, `entity_id`, `field_count`, `duration_ms`, `budget_ms`, `overrun_ms`); `field_count` is `changed.length` (the return value); log only after the UPDATE matched exactly one row; durations rounded to 2 decimals.

**Never:** log field names, old/new values or `write.update.params` (contact PII); edit the callers (`EntityBatchService.ts`, `EntityUpdateService.ts`), the facades, `graphChange/`, handlers or the ratchet baseline; add a logging dependency or percentile/metrics aggregation code (AC3 is met by the raw `duration_ms` values); change the budget value (5 ms).

## I/O & Edge-Case Matrix

| Scenario                   | Input / State                     | Expected Output / Behavior                                                                                       | Error Handling |
| -------------------------- | --------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------- |
| Fast write                 | duration < 5 ms, 2 fields changed | `logger.debug('writeEntityWithAudit', { op, entity_id, field_count: 2, duration_ms })`; no warn                  | none           |
| At budget                  | duration exactly 5 ms             | `debug` (warn only when duration _exceeds_ the budget)                                                           | none           |
| Slow write                 | duration 12.345 ms                | `logger.warn(..., { op, entity_id, field_count, duration_ms: 12.35, budget_ms: 5, overrun_ms: 7.35 })`; no debug | none           |
| Unaudited type / no change | `field_count: 0`                  | still logged (every successful call)                                                                             | none           |
| UPDATE matches 0 rows      | `changes !== 1`                   | throws as before; no latency log                                                                                 | existing error |

</intent-contract>

## Code Map

- `src/services/kg/audit/EntityAuditWriter.ts` -- `writeEntityWithAudit` (module function, ~L86-124) is the only production change; add `NFR1_P95_BUDGET_MS` export and a private `logWriteLatency` helper. Logger import: `../../../utils/logger` (`logger.debug/warn(message, data)`).
- `tests/performance/utils/entityWriteBudget.ts` -- currently defines `NFR1_P95_BUDGET_MS = 5`; change to a re-export from `EntityAuditWriter` (production cannot import from `tests/`).
- `tests/unit/architecture/entity-write-inventory.test.ts:145-148` -- parses `NFR1 budget = N ms p95` from the 40.1 inventory doc and compares to the util constant; must stay green unchanged.
- `tests/unit/services/kg/audit/EntityAuditWriter.test.ts` -- real SQLite + TransactionManager suite; extend with logging tests. `logger` is already globally mocked by `tests/setup/vitest.setup.base.ts`, so import it and assert on `vi.mocked(logger.debug|warn)`.
- Read-only callers (hot path, inside caller txn): `src/services/kg/batch/EntityBatchService.ts:295`, `src/services/kg/crud/EntityUpdateService.ts:145`.
- Other suites exercising the function, must stay green: `tests/unit/services/kg/audit/entityWritePaths.audit.test.ts`, `tests/integration/observation-audit-trail.test.ts`, `tests/performance/entity-update-latency.perf.test.ts`.

## Tasks & Acceptance

**Execution:**

- `src/services/kg/audit/EntityAuditWriter.ts` -- export `NFR1_P95_BUDGET_MS = 5`; capture `performance.now()` at entry, and after the `changes` check call a helper that logs debug or warn per the matrix -- NFR7 instrumentation.
- `tests/performance/utils/entityWriteBudget.ts` -- replace the literal with `export { NFR1_P95_BUDGET_MS } from` the production module -- single source of truth.
- `tests/unit/services/kg/audit/EntityAuditWriter.test.ts` -- add a `latency logging (Story 40.3)` block covering every matrix row, mocking `performance.now` via `vi.spyOn` (restored in `afterEach`) and asserting no PII keys in the payload.

**Acceptance Criteria:**

- Given a successful `writeEntityWithAudit` call, when it returns, then exactly one latency log entry was emitted with `op: 'writeEntityWithAudit'`, `entity_id`, `field_count` and `duration_ms`, and the payload contains no other keys than those (plus `budget_ms`/`overrun_ms` on warn).
- Given the perf harness, when `tests/performance/entity-update-latency.perf.test.ts` runs, then p95 stays at or under 5 ms.

## Spec Change Log

## Review Triage Log

### 2026-11-15 — Review pass

Run note: no subagent tool was available in this session, so the four review lenses (blind, edge-case, verification-gap, intent-alignment) were run inline by the implementing agent, as authorized by the orchestrator brief.

- verdicts: 7 findings — high 0, medium 1, low 3, false 2, maybe-false 1
- findings:
  - `[low]` `[patch]` inventory.md still says the budget constant lives in `tests/performance/utils/entityWriteBudget.ts` — patched: docs/05-implementation/40-1-entity-write-inventory/inventory.md:56 now names `EntityAuditWriter.ts` and the re-export; guard test re-run green.
  - `[medium]` `[defer]` debug entries are dropped in packaged builds (electronLogger.debug early-returns in production at default level `info`), so AC3's p50/p95 holds in dev sessions only — pre-existing logger behavior; deferred.
  - `[maybe-false]` `[defer]` per-row debug write cost in dev is unmeasured because the perf harness mocks the logger — would be low if true; deferred with what would settle it.
  - `[low]` `[reject]` the log object is allocated even when production debug is a no-op — one small object per write, mandated by AC1 (log on every call); guarding it adds a level check against the logger's internals.
  - `[low]` `[reject]` the `performance.now` spy in tests assumes no other call in the write path — tests assert exact durations and pass, so a stray call would fail loudly rather than pass silently.
  - `[false]` `[reject]` "payload could leak PII" — `toHaveBeenCalledWith` uses exact equality on the payload object, so any extra key (field name, value, params) fails the fast and slow tests.
  - `[false]` `[reject]` "binary rounding could print 12.34 for 12.345" — the slow test asserts 12.35 / 7.35 and passes.

## Design Notes

The stale story text asked for a `private readonly nfr1BudgetMs` with a 50 ms default; there is no class and the budget recorded by 40.1 is 5 ms p95, so the constant is module-level and named after the existing `NFR1_P95_BUDGET_MS`. It compares a single call against a p95 budget on purpose: a per-call overrun is a signal, not a violation, which is why it is `warn` and not an error.

## Verification

**Commands:**

- `npx vitest run tests/unit/services/kg/audit tests/unit/architecture/entity-write-inventory.test.ts` -- expected: all pass
- `npx vitest run --project node-db tests/integration/observation-audit-trail.test.ts tests/performance/entity-update-latency.perf.test.ts` -- expected: pass, p95 <= 5 ms
- `npm run typecheck && npm run lint` -- expected: clean

## Auto Run Result

Status: done

**Summary:** `writeEntityWithAudit` now times its body with `performance.now()` and, after the UPDATE matched one row, logs `{ op, entity_id, field_count, duration_ms }` at `debug`, or at `warn` with `budget_ms` / `overrun_ms` when the duration exceeds `NFR1_P95_BUDGET_MS` (5 ms; exactly at budget stays `debug`). The budget constant moved into production code; the perf util re-exports it.

**Files changed:**

- `src/services/kg/audit/EntityAuditWriter.ts` -- `NFR1_P95_BUDGET_MS` export, `logWriteLatency` helper, timing around the write.
- `tests/performance/utils/entityWriteBudget.ts` -- re-exports the production constant (single source of truth).
- `tests/unit/services/kg/audit/EntityAuditWriter.test.ts` -- 5 tests covering every matrix row.
- `docs/05-implementation/40-1-entity-write-inventory/inventory.md` -- budget location updated (review patch).

**Review:** 7 findings; 1 patch (low, doc drift), 2 deferred (production debug visibility, unmeasured real-logger cost), 4 rejected (2 false, 2 low; reasons in the triage log). Follow-up review: false (no high or two medium patches; patched counts: low 1).

**Verification:** `npx vitest run tests/unit/services/kg/audit tests/unit/architecture/entity-write-inventory.test.ts` 47/47 pass; `npx vitest run --project node-db tests/integration/observation-audit-trail.test.ts tests/performance/entity-update-latency.perf.test.ts` 4/4 pass, p95 1.058 ms (budget 5 ms); `npm run typecheck` exit 0; `npm run lint` exit 0; `npm run check:circular` no cycle; EntityAuditWriter.ts has no uncovered lines in the unit lcov.

**Residual risks:** see `deferred` in frontmatter.
