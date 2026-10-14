# Story 25.5: Query Instrumentation & Slow Query Detection

Status: ready-for-dev

## Story

As a **developer**,
I want all graph queries instrumented with execution timing and slow-query detection using the existing `PerformanceMonitor` infrastructure,
so that I can identify performance bottlenecks in production without reinventing metrics tooling — and so Epic 25's refactored graph layer benefits from the same observability as the rest of the codebase.

**Epic context:** Story 25.5 closes out Epic 25. Stories 25.1–25.4 built the layered graph architecture (`CTEBuilder → GraphQuery → GraphRecipes`) and migrated `NetworkSearchService` and `RelationshipNetworkService`. Story 25.5 adds observability. **Important deviation from the original epic spec:** the AC in `epics.md` line 4073 says "add a timing wrapper" and implies new infrastructure. The codebase already has `PerformanceMonitor` (`src/utils/performanceMonitor.ts`) and `databasePerformanceMonitor.ts`. This story **integrates with existing infrastructure** rather than building a parallel one. See Dev Notes for rationale.

**Audience:** Developer / maintainer. Not user-visible.

## Acceptance Criteria

1. **Graph queries executed via `GraphRecipes` or `GraphQuery`** emit timing data through the existing `PerformanceMonitor` class (`src/utils/performanceMonitor.ts`). No new metrics infrastructure is created — reuse what exists.
2. **Slow-query threshold configurable** with a default matching the Epic 25 spec (**100ms**). This is separate from `PerformanceMonitor`'s default (50ms) — graph queries are slower than typical point lookups, so the higher threshold is intentional and must be documented where the instrumentation is wired in.
3. **Slow queries logged at WARN level** via the existing `logger` from `src/utils/logger.ts`, including the SQL string, bound params, and EXPLAIN QUERY PLAN output. A slow query that exceeds the threshold produces exactly **one** log line with all three pieces of information — not three separate lines.
4. **Metrics accessible** via `GraphQuery.getMetrics()` (static method) returning the last 100 query timings with the shape `{ sql: string, durationMs: number, timestamp: Date }[]`. If fewer than 100 queries have run, return whatever is available. This is independent from `PerformanceMonitor`'s aggregate metrics — it's a rolling window specifically for graph queries, used during debugging.
5. **Instrumentation overhead < 1ms per query** — verified via the Story 25.1 benchmark suite. Run the 10-query matrix with instrumentation enabled vs disabled; the delta must be under 1ms P95.
6. **Instrumentation is opt-in at the service layer**, not globally. Enabling/disabling happens at the `GraphRecipes` call site (e.g., a static `GraphRecipes.enableInstrumentation()` toggle). This prevents benchmark runs from being polluted by their own instrumentation unless explicitly requested.
7. **Unit tests** cover: normal-timing case emits debug log, slow-query case emits warn log with SQL+params+plan, `getMetrics()` returns the last 100 entries, enable/disable toggle works.
8. **No regression** in the Story 25.1 benchmark suite when instrumentation is **disabled**. P95 values must remain within ±5% of the post-migration baseline from Story 25.4.

## Tasks / Subtasks

- [ ] **Task 1: Integrate with existing `PerformanceMonitor`** (AC: 1, 2)
  - [ ] 1.1: Read `src/utils/performanceMonitor.ts` end-to-end before writing any code. Understand its `slowQueryThreshold`, metrics map shape, and how existing services consume it
  - [ ] 1.2: In `src/services/kg/graph/GraphQuery.ts` (from Story 25.3), add a private static `PerformanceMonitor` instance: `private static monitor = new PerformanceMonitor(100)` (100ms threshold — note the override from the 50ms default)
  - [ ] 1.3: Add a comment directly above the instantiation: `// Graph queries are recursive and traverse joins; 100ms threshold is intentional (higher than the default 50ms for point lookups)`
  - [ ] 1.4: Do NOT create a new monitor class. Do NOT duplicate the threshold logic. If `PerformanceMonitor`'s current API doesn't support the Epic 25 needs cleanly, extend it — don't parallel it
- [ ] **Task 2: Wrap query execution with timing** (AC: 1, 3, 5, 6)
  - [ ] 2.1: In `GraphQuery`, add a private method `executeInstrumented(db, sql, params)` that: (a) checks the static `instrumentationEnabled` flag, (b) records start time, (c) executes the query, (d) records duration, (e) calls `PerformanceMonitor.recordQuery(sql, duration)` if enabled
  - [ ] 2.2: When `duration > 100ms`, fetch the EXPLAIN QUERY PLAN output (using `CTEBuilder.explain()` pattern from Story 25.2) and log a **single** WARN entry: `logger.warn({ op: 'slow-graph-query', sql, params, plan, durationMs, threshold: 100 })`
  - [ ] 2.3: When `duration <= 100ms`, log a DEBUG entry: `logger.debug({ op: 'graph-query', sql, durationMs })`. Do NOT include params or plan in the debug log — too noisy
  - [ ] 2.4: Every execution path in `GraphQuery` (`build()` consumers) and `GraphRecipes` (all four methods) must go through `executeInstrumented`. A direct `.prepare(sql).all(...params)` call anywhere in `GraphRecipes.ts` is a bug
  - [ ] 2.5: Write a smoke test: mock `PerformanceMonitor.recordQuery` and assert it's called exactly once per `GraphRecipes.degreeStats` invocation (which internally runs three queries, so three calls)
- [ ] **Task 3: Rolling-window metrics API** (AC: 4, 7)
  - [ ] 3.1: Add a private static array `GraphQuery.recentQueries: Array<{ sql, durationMs, timestamp }>` with a fixed cap of 100 entries. When a new query completes, push the entry and slice if length > 100
  - [ ] 3.2: Add `GraphQuery.getMetrics(): Array<{ sql, durationMs, timestamp }>` returning a copy of the array (not the array itself — prevent external mutation)
  - [ ] 3.3: Add `GraphQuery.clearMetrics(): void` for test cleanup — unit tests will call this in `beforeEach`
  - [ ] 3.4: Unit test: run 150 queries, assert `getMetrics().length === 100` and that the returned array contains the 100 most recent (oldest was dropped)
  - [ ] 3.5: Unit test: run 5 queries, assert `getMetrics().length === 5` — no padding, no error
  - [ ] 3.6: Note: this rolling window is **separate** from `PerformanceMonitor`'s aggregate metrics. `PerformanceMonitor` keeps long-running aggregates (count, avg, min, max per unique SQL). The rolling window is a debugging affordance for "show me the last 100 graph queries that ran." Both exist because they answer different questions
- [ ] **Task 4: Opt-in toggle** (AC: 6)
  - [ ] 4.1: Add static methods `GraphQuery.enableInstrumentation()` and `GraphQuery.disableInstrumentation()`. Default state: **disabled** (so benchmarks don't self-pollute)
  - [ ] 4.2: Add `GraphQuery.isInstrumentationEnabled(): boolean` for tests
  - [ ] 4.3: In `NetworkSearchService` and `RelationshipNetworkService`, call `GraphQuery.enableInstrumentation()` once during initialization (e.g., in the constructor after `this.db` is established). This is the only place that flips the toggle in production
  - [ ] 4.4: Unit test: disable → run query → assert `getMetrics()` is empty AND `PerformanceMonitor.recordQuery` was NOT called
- [ ] **Task 5: Slow-query test** (AC: 3, 7)
  - [ ] 5.1: Write a unit test that forces a slow query: use a real SQLite in-memory DB, seed it with enough rows to make a depth-3 traversal take longer than 100ms OR mock `PerformanceMonitor.recordQuery` to simulate slow duration
  - [ ] 5.2: Assert the WARN log is emitted with all required fields: `op`, `sql`, `params`, `plan`, `durationMs`, `threshold`
  - [ ] 5.3: Assert the WARN log is emitted **exactly once** per slow query — not duplicated by both the wrapper and `PerformanceMonitor`'s internal slow-query detection
  - [ ] 5.4: If duplication is unavoidable because `PerformanceMonitor` also logs slow queries independently, resolve by disabling `PerformanceMonitor`'s internal slow logging for the graph-query monitor instance (e.g., set threshold to `Infinity` on the internal one and rely solely on GraphQuery's wrapper)
- [ ] **Task 6: Benchmark overhead verification** (AC: 5, 8)
  - [ ] 6.1: Extend `tests/benchmarks/graph-queries.benchmark.ts` with a new section: `instrumented_measurements` — run the 10 Query Matrix entries with `GraphQuery.enableInstrumentation()` before each, disable after
  - [ ] 6.2: Compare `instrumented_measurements.p95` to `post_migration_measurements.p95` (from Story 25.4) per query
  - [ ] 6.3: Assert each delta is `< 1ms`. Fail and escalate if any query exceeds the overhead budget
  - [ ] 6.4: Run the baseline **without** instrumentation once more (after Story 25.4's post-migration numbers) to confirm disabled-mode is still within ±5% of Story 25.4's numbers. This catches the case where merely importing the instrumentation code affects performance (e.g., via module load overhead)
  - [ ] 6.5: Update `tests/benchmarks/graph-baseline.json` with the new `instrumented_measurements` section alongside `post_migration_measurements`
- [ ] **Task 7: Wire instrumentation into production services** (AC: 6)
  - [ ] 7.1: In `NetworkSearchService` constructor (or `onInitialize` hook), call `GraphQuery.enableInstrumentation()` once after `this.db` is set
  - [ ] 7.2: Same for `RelationshipNetworkService`
  - [ ] 7.3: Do NOT enable from `main.ts` or a global init — services own their instrumentation so tests can opt out per service
  - [ ] 7.4: Run `npm run dev` and trigger a few graph queries (open a contact, view the network view). Tail logs and verify debug entries appear with `op: 'graph-query'` shape
- [ ] **Task 8: Type checks and lint** (AC: 7)
  - [ ] 8.1: `npm run typecheck` — zero errors
  - [ ] 8.2: `npm run lint -- --max-warnings=0` — zero warnings
  - [ ] 8.3: `npm run test:unit` — all pass
  - [ ] 8.4: `npm run test:integration` — all pass. No existing integration test should break because instrumentation is opt-in and starts disabled until explicitly enabled by the services

## Dev Notes

### Deviation from the epic spec (important)

Epic 25 line 4073 (Story 25.5 AC) says:

> "execution time is logged via the existing logger AND queries exceeding 100ms are logged at WARN level with the SQL, params, and EXPLAIN QUERY PLAN output AND query timing metrics are accessible via `GraphQuery.getMetrics()` for the last N queries AND the instrumentation adds <1ms overhead per query"

The spec implies building instrumentation from scratch. **The codebase already has:**

- `src/utils/performanceMonitor.ts` — `PerformanceMonitor` class with `slowQueryThreshold` (50ms default), aggregate metrics (count, total/min/max/avg duration per unique SQL), and existing consumers
- `src/utils/databasePerformanceMonitor.ts` — richer "database performance monitoring utility" with slow query alerts and query plan analysis
- `src/utils/electronLogger.ts` → `src/utils/logger.ts` — standardized logger with `warn`, `debug`, `error`, `info` levels

**Reinventing this would be a waste and introduce inconsistency.** The correct interpretation of AC #1 is "reuse existing infrastructure where it fits, build only the graph-specific glue." Specifically:

- **Aggregate metrics:** use `PerformanceMonitor` (long-running per-SQL aggregates)
- **Logger:** use `logger.warn` and `logger.debug` from the existing logger
- **Rolling window for `getMetrics()`:** this is the only new piece — `PerformanceMonitor` doesn't expose a "last N queries" array. Build it as a small static array in `GraphQuery`
- **100ms threshold:** override `PerformanceMonitor`'s 50ms default by passing `new PerformanceMonitor(100)` to the graph-specific instance

Document the deviation in the PR description so the reviewer knows you intentionally diverged from the epic wording.

### Why 100ms and not 50ms?

`PerformanceMonitor`'s default (50ms) is calibrated for point lookups. Graph queries involve recursive CTEs and joins across thousands of rows — a legitimate degree-3 traversal on the 10K/50K fixture takes tens of milliseconds. A 50ms threshold would log every well-behaved query as "slow," drowning the signal. 100ms is the epic's stated threshold and it matches reasonable graph-query expectations. Document this in Task 1.3 so future maintainers don't "fix" it by reverting to 50ms.

### Why opt-in instead of always-on?

Benchmark measurements (Story 25.1's `graph-queries.benchmark.ts`) need to run with instrumentation **disabled** so the benchmark doesn't measure its own overhead. If instrumentation auto-enables when `GraphQuery` is imported, benchmarks become unreliable. The opt-in toggle lets production services enable it and tests/benchmarks explicitly disable it.

### Source tree components to touch

**Modify:**

- `src/services/kg/graph/GraphQuery.ts` (from Story 25.3) — add static `PerformanceMonitor`, rolling-window array, enable/disable toggle, `executeInstrumented` method, `getMetrics` / `clearMetrics` methods
- `src/services/kg/graph/GraphRecipes.ts` (from Story 25.4) — route all query execution through `GraphQuery.executeInstrumented` (or equivalent). No direct `.prepare(sql).all(...)` calls
- `src/services/kg/search/NetworkSearchService.ts` — add `GraphQuery.enableInstrumentation()` call in constructor/init
- `src/services/kg/relationship/RelationshipNetworkService.ts` — same
- `tests/benchmarks/graph-queries.benchmark.ts` — add `instrumented_measurements` section
- `tests/benchmarks/graph-baseline.json` — add `instrumented_measurements` section

**Read only (reuse, don't modify):**

- `src/utils/performanceMonitor.ts` — understand API before integrating
- `src/utils/databasePerformanceMonitor.ts` — reference, not required to integrate with
- `src/utils/logger.ts` — reuse as-is

**Must NOT create:**

- A new performance monitor class
- A new logger wrapper
- A new slow-query alert type

### Previous story intelligence (from 25.1–25.4)

1. **SQLite global mock.** Unit tests needing real SQLite: `vi.unmock('better-sqlite3'); vi.unmock('better-sqlite3-multiple-ciphers');` at the top. Same trap as every Epic 25 story
2. **Benchmark harness extension pattern.** Each story in Epic 25 adds a new section to `graph-baseline.json`, never replacing. Story 25.1 → `queries`, 25.2 → `cte_builder_measurements`, 25.3 → `graph_query_measurements`, 25.4 → `post_migration_measurements`, 25.5 → `instrumented_measurements`. Keep the pattern
3. **Deterministic seed.** All unit tests use the same 20-entity in-memory fixture established in 25.2
4. **Layer boundaries.** L3 (`GraphRecipes`) calls L2 (`GraphQuery`) which calls L1 (`CTEBuilder`). Instrumentation lives in L2 (GraphQuery) because that's where query execution happens. Do NOT add instrumentation to L1 (CTEBuilder only generates SQL; it doesn't execute) or duplicate it in L3 (GraphRecipes delegates to L2)
5. **No absolute-timing assertions in benchmarks.** Relative to baseline only
6. **`bmad` cspell false positive.** Still a known issue, ignore

### Testing standards

- **Unit tests:** `tests/unit/services/kg/graph/GraphQuery.instrumentation.test.ts` (separate file from Story 25.3's `GraphQuery.test.ts` to keep instrumentation tests isolated). Real SQLite with `vi.unmock`
- **Integration test:** Verify `NetworkSearchService` and `RelationshipNetworkService` emit instrumentation logs when a query runs through them. Mock the logger at the module level, call a service method, assert the logger was called with the expected shape
- **Benchmark overhead test:** Task 6 — extends the existing benchmark harness, runs via `npm run test:benchmark` only
- **`clearMetrics()` in beforeEach.** The rolling window is static — tests must reset it between runs or they'll see leftovers from previous tests. Add `beforeEach(() => GraphQuery.clearMetrics())` to both unit test files

### Dependencies

- **Hard dependency on Story 25.1:** benchmark suite and baseline file
- **Hard dependency on Story 25.3:** `GraphQuery` must exist
- **Hard dependency on Story 25.4:** `GraphRecipes` must exist AND the migration of `NetworkSearchService` / `RelationshipNetworkService` must be complete (instrumentation wiring targets the post-migration code)

### Risks and gotchas

1. **Duplicate slow-query logging.** `PerformanceMonitor` may have its own internal slow-query logging. If so, the WARN log fires twice — once from `PerformanceMonitor` and once from the GraphQuery wrapper. Task 5.3 catches this via the "exactly once" assertion; Task 5.4 specifies the fix (set `PerformanceMonitor` threshold to `Infinity` and rely on the wrapper). Read `performanceMonitor.ts` carefully to understand whether it logs on its own or just records
2. **Module-load overhead.** Simply importing `PerformanceMonitor` triggers its static initialization. Task 6.4 explicitly measures disabled-mode performance post-import to catch this. If disabled-mode regresses >5% from Story 25.4's baseline, the fix is lazy import (`const monitor = require('...')` inside the first enable call)
3. **Static state pollution in tests.** The rolling-window array and enable/disable flag are static. Tests must reset them in `beforeEach` or risk cross-test contamination. Same for benchmark runs
4. **`GraphRecipes.degreeStats` calls GraphQuery three times internally** (once per degree). Each call increments the rolling window. That's correct behavior — three queries, three metrics entries — but the smoke test in Task 2.5 must assert `recordQuery` is called exactly three times, not once
5. **EXPLAIN QUERY PLAN on every slow query is expensive** when many queries are slow. At 100ms threshold on a healthy system, this should be rare. But if a dev forgets to re-index or there's a data spike, the instrumentation itself can become the bottleneck. Task 2.2 runs `.explain()` only on the slow path — never on the happy path. Don't "helpfully" cache plans or run them eagerly
6. **`logger.debug` in production** — debug logs are generally filtered out in production log configurations. If the dev wants to see "normal" query timings in production, they'd need to temporarily bump the log level. This is standard and not a story gap; just note it in the PR description
7. **`getMetrics()` returns a copy, not the array.** Forgetting `[...array]` or `array.slice()` lets external code mutate the rolling window. Task 3.2 requires a copy; add an explicit test that asserts the returned array is not the same reference as the internal one

### References

- Epic 25 specification: [`_bmad-output/planning-artifacts/epics/epic-25-expressive-graph-queries.md`](../planning-artifacts/epics/epic-25-expressive-graph-queries.md#epic-25-expressive-graph-queries), lines 4073–4093
- Previous stories (hard dependencies):
  - [`25-1-performance-baseline-and-benchmark-suite.md`](./25-1-performance-baseline-and-benchmark-suite.md)
  - [`25-2-ctebuilder-recursive-cte-building-blocks.md`](./25-2-ctebuilder-recursive-cte-building-blocks.md)
  - [`25-3-graphquery-fluent-graph-traversal-api.md`](./25-3-graphquery-fluent-graph-traversal-api.md)
  - [`25-4-graphrecipes-drop-in-replacements.md`](./25-4-graphrecipes-drop-in-replacements.md)
- Existing infrastructure to reuse:
  - [`src/utils/performanceMonitor.ts`](../../src/utils/performanceMonitor.ts) — `PerformanceMonitor` class, 50ms default threshold
  - [`src/utils/databasePerformanceMonitor.ts`](../../src/utils/databasePerformanceMonitor.ts) — slow query alerts and query plan analysis
  - [`src/utils/logger.ts`](../../src/utils/logger.ts) — electron-log wrapper
- ADR-001 (Layered Hybrid): referenced in Epic 25 overview

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (1M context)

### Debug Log References

_(populated by dev agent during implementation)_

### Completion Notes List

_(populated by dev agent during implementation)_

### File List

_(populated by dev agent during implementation)_
