# Story 25.1: Performance Baseline & Benchmark Suite

Status: ready-for-dev

## Story

As a **developer**,
I want a benchmark test suite that measures P50/P95 timing for the top 10 graph queries against a 10K-entity fixture,
so that I have data-driven evidence of current bottlenecks **before** refactoring and a comparison baseline to verify the Epic 25 refactor introduces no regression (±5%).

**Epic context:** Epic 25 replaces hand-written recursive CTEs (~450 LOC across 4 files) with a layered `CTEBuilder → GraphQuery → GraphRecipes` architecture (ADR-001). Story 25.1 is the first story and a **hard prerequisite** for 25.2–25.5 — every subsequent story's acceptance depends on this baseline existing for regression comparison.

**Audience:** Developer / maintainer. Not user-visible.

## Acceptance Criteria

1. A test database seeded with **10,000 entities and 50,000 relations** exists and is reproducible from a script.
2. Running `npm run test:benchmark` reports **P50 and P95 execution times** for every query listed in the Query Matrix (see Dev Notes).
3. **EXPLAIN QUERY PLAN** output is captured for each query and included in the baseline JSON.
4. Baseline results are saved to `tests/benchmarks/graph-baseline.json` with a schema that stories 25.2–25.5 can load and compare against.
5. The benchmark harness runs each query **100 times** and computes P50/P95 from the full distribution (not from a summary).
6. A new script entry `test:benchmark` is added to `package.json`. It runs the graph benchmark suite in a mode that does **not** conflict with the existing `benchmark:semantic-search` script or the existing `tests/benchmarks/AppleSyncStateRepository.benchmark.ts` pattern.
7. Benchmark tests are **excluded from the default test runs** (`test:fast`, `test:ci:unit`) by following the existing `performance-benchmarks.test.ts` exclusion pattern in `package.json`.
8. The 10K/50K fixture build time is **reported** at the start of the benchmark run so developers know what they're waiting for.
9. Running the benchmark twice in a row on the same seeded DB produces **stable** results: between two consecutive runs, each query's P50 must differ by **< 10%**. Fail loudly if drift exceeds this.
10. Running `npm run test:benchmark` when the fixture has not been seeded MUST fail with a clear error message pointing at the seed command (`npm run seed:graph-bench` or equivalent). It MUST NOT silently run against an empty DB and produce zeros.

## Tasks / Subtasks

- [ ] **Task 1: Seed fixture for 10K entities + 50K relations** (AC: 1, 8, 9)
  - [ ] 1.1: Create a new seed target that extends the existing `scripts/seed-database.cjs` pattern. Name it explicitly (e.g., `seed:graph-bench`) so it cannot be confused with the existing `seed:contacts` / `seed:relations` targets
  - [ ] 1.2: Deterministic seeding — use a fixed RNG seed so the same entities/relations are generated every run. This is required for AC 9 (stable results across runs)
  - [ ] 1.3: Relation distribution should be realistic: mix of 1-hop, 2-hop, 3-hop connectivity, with some dense "hub" nodes and some sparse leaves — not uniformly random
  - [ ] 1.4: Target a completion time under ~60s on a dev laptop; print progress every 1000 entities
  - [ ] 1.5: Seed script must be idempotent — running twice on the same DB file either refreshes the fixture cleanly or no-ops
- [ ] **Task 2: Benchmark harness** (AC: 2, 5)
  - [ ] 2.1: Create `tests/benchmarks/graph-queries.benchmark.ts` following the existing `AppleSyncStateRepository.benchmark.ts` pattern (same `createTestDbService` wrapper, same `describe`/`it` structure, run via Vitest)
  - [ ] 2.2: For each query in the Query Matrix, run 100 iterations and capture wall-clock time per iteration
  - [ ] 2.3: Compute P50 (median) and P95 from the 100-sample distribution. Do NOT use mean — P50/P95 are specified in the AC
  - [ ] 2.4: Include a warm-up phase of 5 iterations per query before recording the 100 measurement iterations (avoids first-run JIT/cache effects)
  - [ ] 2.5: Report results to stdout in a human-readable table AND write the raw JSON to the baseline file
- [ ] **Task 3: EXPLAIN QUERY PLAN capture** (AC: 3)
  - [ ] 3.1: For each query, run `EXPLAIN QUERY PLAN <sql>` once (not per iteration) and capture the full output
  - [ ] 3.2: Store the EXPLAIN output as an array of strings keyed by query name in the baseline JSON
  - [ ] 3.3: Verify every query produces a non-empty plan (smoke check against the harness itself)
  - [ ] 3.4: Note: SQLite's `EXPLAIN QUERY PLAN` for recursive CTEs shows the outer query shape and references the recursive subquery but does NOT expand the recursion steps. That's expected — don't try to "fix" it. If you see `SCAN TABLE` on a recursive CTE reference, that's normal SQLite output
- [ ] **Task 4: Baseline JSON artifact** (AC: 4)
  - [ ] 4.1: Save to `tests/benchmarks/graph-baseline.json` (git-tracked, not gitignored — stories 25.2–25.5 compare against this exact file). **Verify** the path is not matched by any pattern in `.gitignore` before committing — run `git check-ignore tests/benchmarks/graph-baseline.json`; if it prints the path, adjust `.gitignore` with a `!tests/benchmarks/graph-baseline.json` rule
  - [ ] 4.2: Schema defined below in Dev Notes; use it verbatim
  - [ ] 4.3: Include top-level metadata: `generated_at` (ISO 8601), `node_version`, `sqlite_version`, `entity_count`, `relation_count`, `iterations_per_query`, `warmup_iterations`
  - [ ] 4.4: Pretty-print the JSON (2-space indent) so diffs in later stories are human-readable
- [ ] **Task 5: package.json script + exclusion wiring** (AC: 6, 7)
  - [ ] 5.1: Add `"test:benchmark": "vitest run tests/benchmarks/graph-queries.benchmark.ts"` to `package.json`
  - [ ] 5.2: Update the existing `test:fast` exclusion glob to also exclude `**/*.benchmark.ts` if it doesn't already — verify by running `npm run test:fast` after and confirming the new file is skipped
  - [ ] 5.3: Do NOT add the new benchmark to `prep-sprint`. That script runs the semantic-search benchmark by design; the graph benchmark is too slow to run every sprint-prep cycle
  - [ ] 5.4: Add a one-line comment in `package.json` above the new script explaining it requires the seeded fixture (so future maintainers don't wonder why it errors on a fresh checkout)

## Query Matrix (what to benchmark)

These are the exact queries to measure. The list comes directly from Epic 25's AC and the target refactoring files. Each row maps to one entry in the baseline JSON.

| #   | Query name                      | Current implementation                                        | Notes                            |
| --- | ------------------------------- | ------------------------------------------------------------- | -------------------------------- |
| 1   | `degree1_count`                 | `DegreeConnectionHelper.getDegreeStats()` / degree-1 path     | Count of 1-hop neighbors         |
| 2   | `degree2_count`                 | `DegreeConnectionHelper` degree-2 path                        | Count of 2-hop neighbors         |
| 3   | `degree3_count`                 | `DegreeConnectionHelper` degree-3 path                        | Count of 3-hop neighbors         |
| 4   | `degree2_connections_paginated` | `DegreeConnectionHelper` with `paginate(20, 0)`               | First page                       |
| 5   | `degree3_connections_paginated` | `DegreeConnectionHelper` with `paginate(20, 0)`               | First page                       |
| 6   | `entity_network_depth1`         | `EntityNetworkQueryBuilder.buildEntityNetworkQuery()` depth 1 | Via `RelationshipNetworkService` |
| 7   | `entity_network_depth2`         | same, depth 2                                                 |                                  |
| 8   | `entity_network_depth3`         | same, depth 3                                                 |                                  |
| 9   | `network_graph_depth1`          | `NetworkCTEQueryBuilder.buildNetworkCTEQuery()` depth 1       |                                  |
| 10  | `network_graph_depth3`          | same, depth 3                                                 | Stress case                      |

Pick representative entity IDs from the seeded fixture: one hub node (high connectivity) and one leaf node (low connectivity) per query, and report both. Total measurements: **10 queries × 2 entity types × 100 iterations = 2,000 runs**. Estimate: ~2–5 minutes on a dev laptop.

## Dev Notes

### Architecture patterns and constraints

- **Layered Hybrid (ADR-001):** Stories 25.2–25.5 will build `CTEBuilder → GraphQuery → GraphRecipes` on top of this baseline. Story 25.1 itself is pure measurement — **do not** introduce any abstraction layers; just call the existing helpers directly so the baseline reflects current production code
- **SQLite only:** No Kuzu, no graphology, no external graph libraries. The assessment to swap SQLite was rejected (deprecated package, no encryption, no FTS/vector). Benchmark against SQLite recursive CTEs as they exist today
- **Immutable fixture:** The 10K/50K seed must be deterministic (fixed RNG seed) so that stories 25.2–25.5 measure against identical data. Any randomness destroys the regression comparison
- **No mocks for benchmarks:** This is an integration-level test against real SQLite. The existing `vitest.setup.ts` globally mocks `better-sqlite3` — add `vi.unmock('better-sqlite3'); vi.unmock('better-sqlite3-multiple-ciphers');` at the top of the benchmark file (per the project's test infrastructure notes in CLAUDE.md MEMORY)

### Source tree components to touch

**Create:**

- `tests/benchmarks/graph-queries.benchmark.ts` — the harness
- `tests/benchmarks/graph-baseline.json` — the output artifact (will be overwritten on each run, but committed as the canonical baseline for PR-time comparison by later stories)
- `scripts/seed-graph-bench.cjs` (or extend `scripts/seed-database.cjs`) — the fixture seeder

**Read only (measure against, do not modify):**

- `src/services/kg/search/helpers/DegreeConnectionHelper.ts` (291 LOC) — degree queries
- `src/services/kg/relationship/helpers/NetworkCTEQueryBuilder.ts` (182 LOC) — network CTE
- `src/services/kg/relationship/helpers/EntityNetworkQueryBuilder.ts` (133 LOC) — entity network
- `src/services/kg/relationship/RelationshipNetworkService.ts` (570 LOC) — orchestration layer

**Modify:**

- `package.json` — add `test:benchmark` script and update exclusions

### Baseline JSON schema (use verbatim)

```json
{
  "metadata": {
    "generated_at": "2026-04-09T17:00:00.000Z",
    "node_version": "v22.17.0",
    "sqlite_version": "3.45.0",
    "entity_count": 10000,
    "relation_count": 50000,
    "iterations_per_query": 100,
    "warmup_iterations": 5,
    "git_sha": "abc1234",
    "notes": "Story 25.1 baseline — pre-refactor measurements"
  },
  "queries": {
    "degree1_count": {
      "sql": "WITH RECURSIVE ...",
      "explain_query_plan": [
        "SEARCH TABLE entities USING INDEX ...",
        "SCAN TABLE relations ..."
      ],
      "measurements": {
        "hub_entity": {
          "entity_id": "ent_hub_001",
          "p50_ms": 2.3,
          "p95_ms": 5.7,
          "min_ms": 1.9,
          "max_ms": 18.4,
          "samples": 100
        },
        "leaf_entity": {
          "entity_id": "ent_leaf_001",
          "p50_ms": 0.8,
          "p95_ms": 1.4,
          "min_ms": 0.6,
          "max_ms": 3.2,
          "samples": 100
        }
      }
    }
    // ... one entry per query in the matrix
  }
}
```

**Why this schema:** Stories 25.2–25.5 will load this file, run the refactored query, and assert `new_p95 <= baseline_p95 * 1.05`. The per-query structure makes that comparison a one-line lookup. The `sql` field is present so future readers can see what was actually measured even after the code is refactored away.

### Testing standards

- **Benchmark tests are NOT unit tests.** They do not run in `test:fast`, `test:unit`, or `test:ci:unit`. They run only via `test:benchmark` (the new script this story adds) or the existing `npm run test` full suite
- **No assertions on absolute timing.** AC 9 requires stable results run-to-run, but the stability check is manual (run twice, eyeball) — do NOT add `expect(p95).toBeLessThan(10)` assertions. The baseline file IS the artifact; there's no "pass/fail" for Story 25.1 beyond "the file exists and has all 10 queries"
- **Smoke assertion:** At the end of the harness, assert that `graph-baseline.json` was written with 10 query entries. That's the only pass/fail for this story's test
- **Run locally, not in CI:** The 10K/50K fixture build is too slow for CI. Add a comment in the benchmark file header: `// Run locally via npm run test:benchmark. Not wired into CI.`

### Previous story intelligence

No previous story exists in Epic 25 — this IS the first story. However, the existing `tests/benchmarks/AppleSyncStateRepository.benchmark.ts` is a working reference for the Vitest-based benchmark pattern in this repo. **Mimic its structure exactly** for the `createTestDbService` wrapper, directory placement, and naming convention. Do not invent a new pattern.

### Project structure notes

- `tests/benchmarks/` exists and has one file already (AppleSyncState). This story adds the second file in that directory
- `scripts/` has existing seed infrastructure (`seed-database.cjs`). Extending it is preferred over a new file unless the extension becomes awkward — in that case, a new `scripts/seed-graph-bench.cjs` following the same `.cjs` + CLI args pattern is acceptable
- Naming: existing convention is `<Thing>.benchmark.ts` (PascalCase thing). This story's file should be `graph-queries.benchmark.ts` — lowercase kebab because the "thing" is a query suite, not a class. Alternatively `GraphQueries.benchmark.ts` to match the existing file's PascalCase; flag the choice in the PR and pick whichever the reviewer prefers

### Dependencies on later stories

**Story 25.1 must not depend on anything in 25.2–25.5.** If you find yourself wanting to write a helper that "will be used by CTEBuilder later," stop — 25.1 measures existing code only. The helpers will be measured by 25.2's own benchmark run comparing against this file.

### Risks and gotchas

1. **SQLite mock at the global level.** `tests/setup/vitest.setup.ts` globally mocks `better-sqlite3`. Benchmark files MUST `vi.unmock` both `better-sqlite3` and `better-sqlite3-multiple-ciphers` at the top or they'll benchmark a fake in-memory mock and produce meaningless numbers. This is the single most likely way to waste a day on this story
2. **Native module ABI.** The `pretest` hook switches native modules to Node ABI via `native-cache-manager.cjs`. If you run the benchmark outside the standard test runner, you may hit `Error: The module was compiled against a different Node.js version`. Always run via `npm run test:benchmark`, never via raw `vitest` or `node`
3. **First-run JIT effects.** The 5-iteration warm-up (Task 2.4) is not optional. Without it the first measured iteration is ~10× slower than steady-state and corrupts the P50 computation
4. **`RelationshipNetworkService` orchestration.** Some of the Query Matrix entries (e.g., `entity_network_depth*`) are not directly callable on the helper classes — they go through `RelationshipNetworkService`. Call through the service to measure the realistic production path, not the helper in isolation
5. **Recursive CTE depth limits.** SQLite's default recursion limit is 1000 — fine for depth 3 but make sure the seed fixture doesn't accidentally create a deeper chain that would blow it up
6. **Baseline drift over time.** Committing `graph-baseline.json` means every PR that touches graph code needs to re-run the benchmark and update it. This is intentional for Epic 25 but tell the reviewer explicitly so they know what to expect in subsequent stories
7. **Empty-DB silent failure.** If the fixture isn't seeded, SQLite recursive CTEs on an empty table return instantly with zero rows. The harness MUST detect this (e.g., assert `entityCount >= 10000` and `relationCount >= 50000` at startup) and fail with a pointer to the seed command. Silent zeros here would corrupt the baseline and nobody would notice until story 25.2 tries to compare against it

### References

- Epic 25 specification: [`_bmad-output/planning-artifacts/epics/epic-25-expressive-graph-queries.md`](../planning-artifacts/epics/epic-25-expressive-graph-queries.md#epic-25-expressive-graph-queries), lines 3949–4095
- ADR-001 (Layered Hybrid architecture): referenced in Epic 25, not read directly in this story
- Existing benchmark pattern: [`tests/benchmarks/AppleSyncStateRepository.benchmark.ts`](../../tests/benchmarks/AppleSyncStateRepository.benchmark.ts)
- Existing seed infrastructure: [`scripts/seed-database.cjs`](../../scripts/seed-database.cjs), invoked via `npm run seed:*`
- Test exclusion pattern: `package.json` `test:fast` script already excludes `**/performance-benchmarks.test.ts` — follow the same mechanism
- Global SQLite mock requirement: CLAUDE.md MEMORY.md, "Test Infrastructure" section ("Tests using real SQLite MUST add `vi.unmock('better-sqlite3')`")

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (1M context)

### Debug Log References

_(populated by dev agent during implementation)_

### Completion Notes List

_(populated by dev agent during implementation)_

### File List

_(populated by dev agent during implementation)_
