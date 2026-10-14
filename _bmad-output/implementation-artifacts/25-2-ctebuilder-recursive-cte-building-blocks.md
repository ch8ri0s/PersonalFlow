# Story 25.2: CTEBuilder — Recursive CTE Building Blocks

Status: ready-for-dev

## Story

As a **developer**,
I want a `CTEBuilder` class that generates type-safe recursive CTE SQL fragments with direction, depth, and optional cycle detection,
so that I can compose graph queries from reusable building blocks instead of writing raw SQL — and story 25.3 (GraphQuery) has a clean L1 layer to build on.

**Epic context:** Epic 25 Layered Hybrid architecture (ADR-001): **CTEBuilder (L1) → GraphQuery (L2) → GraphRecipes (L3)**. Story 25.2 is the L1 primitive. It must produce SQL that matches the current `NetworkCTEQueryBuilder.buildNetworkCTEQuery()` output when configured equivalently, AND support new cycle-detection and introspection features that the current helper does not have.

**Audience:** Developer / maintainer. Not user-visible.

## Acceptance Criteria

1. **File created** at `src/services/kg/graph/CTEBuilder.ts` with fluent API, EUPL-1.2 SPDX header, and TypeScript strict mode clean.
2. **Fluent API signature** — the following call must compile and run:
   ```typescript
   new CTEBuilder()
     .recursive('network')
     .base(entityId)
     .traverse({ direction: 'both' })
     .maxDepth(3)
     .cycleDetection('json_array')
     .build();
   ```
   returning `{ cteQuery: string, params: any[] }` with the same shape as the current `CTEQueryResult` interface.
3. **Equivalence mode** — when `cycleDetection('none')` is set, the generated SQL must be **functionally equivalent** to the current `buildNetworkCTEQuery()` output (same result set for same inputs, not byte-identical — see "Why not byte-identical" in Dev Notes). Equivalence is proven by a **result-parity test** that runs both old and new queries on the seeded 10K/50K benchmark fixture from Story 25.1 and asserts row-for-row set equality for all three directions (`incoming`, `outgoing`, `both`).
4. **Cycle detection mode** — when `cycleDetection('json_array')` is set, the generated SQL tracks the visited-entity path in a `json_array` column and skips rows whose `entity_id` already appears in the path. This is a **new capability** that `NetworkCTEQueryBuilder` does not have.
5. **`.toSQL()` method** returns the raw SQL string for debugging.
6. **`.explain(db)` method** runs `EXPLAIN QUERY PLAN` against the generated SQL and returns the plan as a string array.
7. **All three directions** (`incoming`, `outgoing`, `both`) are supported and produce correct SQL. Each direction has at least one unit test that asserts result parity against `NetworkCTEQueryBuilder`.
8. **Benchmark regression check** — running the Story 25.1 benchmark suite against queries built via `CTEBuilder` (in equivalence mode) produces P95 values within **±5%** of the committed `tests/benchmarks/graph-baseline.json`. If outside ±5%, the story is blocked and the maintainer escalates rather than merges.
9. **`is_current = 1` soft-delete filter** is preserved in all generated queries (currently on line 73 of `NetworkCTEQueryBuilder.ts`). Forgetting this would silently include deleted entities in results.
10. **Unit tests** cover: base case generation, each direction (outgoing/incoming/both), max depth enforcement, cycle detection enable/disable, `.toSQL()` output, and `.explain()` returning a non-empty plan.

## Tasks / Subtasks

- [ ] **Task 1: Scaffold `CTEBuilder` class** (AC: 1, 2, 5)
  - [ ] 1.1: Create `src/services/kg/graph/CTEBuilder.ts` with the SPDX header `// SPDX-License-Identifier: EUPL-1.2`
  - [ ] 1.2: Define the public interface: `recursive(name: string)`, `base(entityId: string)`, `traverse(opts: { direction })`, `maxDepth(n: number)`, `cycleDetection(mode: 'none' | 'json_array')`, `build(): CTEQueryResult`, `toSQL(): string`, `explain(db: Database): string[]`
  - [ ] 1.3: Each method returns `this` for fluent chaining; `build()`/`toSQL()`/`explain()` are terminal
  - [ ] 1.4: Import and re-export the existing `CTEQueryResult` interface from `NetworkCTEQueryBuilder.ts` so 25.3 can consume either
  - [ ] 1.5: Strict TypeScript — no `any` in the public API; `params: unknown[]` is acceptable if typing prepared-statement params cleanly is infeasible
- [ ] **Task 2: Equivalence-mode SQL generation** (AC: 3, 7, 9)
  - [ ] 2.1: Port `buildBaseCTE()` (line 42) into a private method on `CTEBuilder`. Preserve the exact column list: `entity_id, relation_id, from_id, to_id, type, props, depth`
  - [ ] 2.2: Port `buildRecursiveCTE()` (line 65) with the `is_current = 1` filter intact
  - [ ] 2.3: Port `getDirectionClause()` (line 80) verbatim for `outgoing`, `incoming`, and `both` directions
  - [ ] 2.4: Port `getRelationFields()` (line 116) — the projection must match
  - [ ] 2.5: Port `buildParams()` (line 136) — the prepared-statement parameter order must match so existing callers can swap in without changing their `.prepare(...).all(...params)` call sites
  - [ ] 2.6: Do NOT port `buildRelationTypeFilter()` or `buildSelectClause()` — those belong to L2 (GraphQuery, Story 25.3). CTEBuilder is L1 and only produces the recursive CTE itself, not the final SELECT
  - [ ] 2.7: Write a result-parity test: seed a tiny (20-entity) test DB, run the old `buildNetworkCTEQuery()` and the new `CTEBuilder` (equivalence mode) with identical inputs, assert the returned row sets are equal for all three directions
- [ ] **Task 3: Cycle detection mode** (AC: 4)
  - [ ] 3.1: When `cycleDetection('json_array')` is set, add a new column `path` to the CTE: `json_array(entity_id)` in the base case, `json_insert(n.path, '$[#]', r.<next_entity>)` in the recursive case
  - [ ] 3.2: Add a `WHERE` clause in the recursive case: `AND json_extract(n.path, '$[#]') IS NULL OR r.<next_entity> NOT IN (SELECT value FROM json_each(n.path))` — or equivalent — to skip already-visited entities
  - [ ] 3.3: Write a dedicated test: create a 3-node cycle (A→B→C→A), run with `cycleDetection('json_array')` and maxDepth 10, assert the result includes each node exactly once and terminates (no infinite loop, no recursion limit hit)
  - [ ] 3.4: Write a second test: same graph, run with `cycleDetection('none')` and maxDepth 5, assert SQLite's default behavior (rows will repeat; this is expected baseline behavior and must be preserved for equivalence mode)
- [ ] **Task 4: Introspection methods** (AC: 5, 6, 10)
  - [ ] 4.1: `.toSQL()` returns `this.build().cteQuery` — one line, no extra logic
  - [ ] 4.2: `.explain(db)` calls `db.prepare('EXPLAIN QUERY PLAN ' + this.build().cteQuery).all(...this.build().params)` and returns an array of strings (one per plan row). Cache the built query so `.explain()` doesn't run `.build()` twice
  - [ ] 4.3: Unit test for `.toSQL()`: assert it returns a string containing `WITH RECURSIVE`
  - [ ] 4.4: Unit test for `.explain()`: assert the returned array is non-empty and at least one row contains `network` (the CTE name)
- [ ] **Task 5: Benchmark regression verification** (AC: 8)
  - [ ] 5.1: Add a new benchmark variant in `tests/benchmarks/graph-queries.benchmark.ts` (from Story 25.1) that runs the 10 Query Matrix entries using `CTEBuilder` in equivalence mode — alongside the existing "legacy" measurements, not replacing them
  - [ ] 5.2: Load `tests/benchmarks/graph-baseline.json` and compare the new `CTEBuilder` P95 values against the legacy baseline: assert `new_p95 <= baseline_p95 * 1.05` per query
  - [ ] 5.3: If any query regresses >5%, fail the benchmark with a clear message naming the offending query and both P95 values. Do NOT auto-update the baseline
  - [ ] 5.4: If all queries pass, update the baseline JSON with a new top-level key `cte_builder_measurements` (not overwriting the `queries` section — 25.2 adds to the file, doesn't replace)
- [ ] **Task 6: Integration with existing code (non-breaking)** (AC: 3)
  - [ ] 6.1: Do NOT modify `NetworkCTEQueryBuilder.ts` or any of its callers in this story. 25.2 adds the new abstraction; 25.4 (GraphRecipes) replaces the old files. Keep them side-by-side temporarily
  - [ ] 6.2: Export `CTEBuilder` from a new barrel file `src/services/kg/graph/index.ts` so 25.3 has a clean import path
  - [ ] 6.3: Run `npm run typecheck` and `npm run lint -- --max-warnings=0` — both must pass
  - [ ] 6.4: Run `npm run test:unit` — must pass, no regressions in existing tests

## Dev Notes

### Why not byte-identical? (important architectural note)

Epic 25's original AC said "generates SQL identical to `NetworkCTEQueryBuilder.buildNetworkCTEQuery()` output." **This is impossible in the strict sense** for two reasons:

1. `NetworkCTEQueryBuilder` has no cycle detection. `CTEBuilder` with `cycleDetection('json_array')` adds a `path` column and a cycle-check `WHERE` clause. That's a new capability — the SQL cannot be identical.
2. String-level byte-identity is fragile anyway (whitespace, column aliases, comment style) and doesn't matter for correctness.

**What matters** is **result-set parity** in equivalence mode (`cycleDetection('none')`) and **benchmark non-regression** (±5% P95). That's what AC 3 and AC 8 encode. If the reviewer asks for literal byte-identity, push back and point them at this note.

### Source tree components to touch

**Create:**

- `src/services/kg/graph/CTEBuilder.ts` — the fluent builder
- `src/services/kg/graph/index.ts` — barrel export

**Modify:**

- `tests/benchmarks/graph-queries.benchmark.ts` (from Story 25.1) — add CTEBuilder variant
- `tests/benchmarks/graph-baseline.json` — add `cte_builder_measurements` section

**Read only (measure parity against, do not modify):**

- `src/services/kg/relationship/helpers/NetworkCTEQueryBuilder.ts` — the reference implementation to port

**Must NOT touch in this story:**

- `src/services/kg/relationship/RelationshipNetworkService.ts` — orchestration layer, belongs to Story 25.4
- `src/services/kg/search/helpers/DegreeConnectionHelper.ts` — belongs to Story 25.3/25.4
- `src/services/kg/relationship/helpers/EntityNetworkQueryBuilder.ts` — belongs to Story 25.4
- `NetworkCTEQueryBuilder.ts` itself — do not modify, do not delete. Story 25.4 deletes it after GraphRecipes replaces its call sites

### Architecture constraints

- **Layered Hybrid (ADR-001):** CTEBuilder is L1. It produces recursive CTE SQL fragments. It does NOT apply filters (relation type, entity type), pagination, or final projections — those belong to L2 (GraphQuery). Stay in your layer
- **SQLite only:** Use `json_array`, `json_insert`, `json_extract`, `json_each` — these are built-in to SQLite 3.38+ and the project's existing `better-sqlite3-multiple-ciphers` driver supports them. No new dependencies
- **Prepared statements:** The params order in `build()`'s return MUST match the `?` placeholder order in the generated SQL. Mismatch is a silent correctness bug — tests in Task 2.7 catch it only because the seed is deterministic
- **Soft delete:** `is_current = 1` filter is non-negotiable. Forgetting it returns deleted entities. Task 2.2 calls this out explicitly

### Previous story intelligence (from Story 25.1)

1. **SQLite global mock.** `tests/setup/vitest.setup.ts` mocks `better-sqlite3` globally. Any test that needs real SQLite (Tasks 2.7, 3.3, 3.4, 5.1) MUST `vi.unmock('better-sqlite3'); vi.unmock('better-sqlite3-multiple-ciphers');` at the top of the test file. This was the #1 trap in Story 25.1 and will remain the #1 trap for every story in Epic 25
2. **Benchmark infrastructure exists.** Story 25.1 creates `tests/benchmarks/graph-queries.benchmark.ts`, `tests/benchmarks/graph-baseline.json`, and the `npm run test:benchmark` script. Extend them, do not reinvent
3. **Deterministic seed.** Story 25.1's seed is deterministic (fixed RNG). Use the same seeded DB for the result-parity tests in this story — both the old and new queries hit the same rows, so parity can be asserted row-for-row
4. **EXPLAIN QUERY PLAN on recursive CTEs.** SQLite's output for recursive CTEs shows the outer shape and references the recursive subquery. It does NOT expand the recursive steps. That's expected — don't try to "fix" the output or assert on step-level plans
5. **Run via `npm run test:benchmark` only.** Don't invoke vitest directly on benchmark files — the native module ABI switcher (`pretest` hook) needs to run first

### Testing standards

- **Unit tests:** `tests/unit/services/kg/graph/CTEBuilder.test.ts` — uses the real SQLite (with `vi.unmock`) against an in-memory DB seeded with a tiny fixture (5–20 entities). Fast, focused, can run in `test:fast`
- **Benchmark regression:** Extends the Story 25.1 benchmark harness. Runs via `npm run test:benchmark` only. Compares against the committed baseline, not absolute timings
- **Result-parity test:** Shares the tiny test fixture with unit tests. Runs both old and new queries and asserts row-for-row `Set` equality using a stable comparator (sort by `entity_id, relation_id, depth`)
- **No absolute-timing assertions.** Same rule as Story 25.1. The baseline file is the source of truth; assertions are relative to it

### Dependencies

- **Hard dependency on Story 25.1:** The benchmark suite and `graph-baseline.json` must exist. If 25.1 is not merged, 25.2 cannot verify AC 8. Do not start 25.2 until 25.1 is green
- **No dependency on 25.3 or 25.4:** CTEBuilder is standalone. Don't preemptively build GraphQuery helpers or GraphRecipes methods — those are their own stories

### Risks and gotchas

1. **`json_array` index trick.** In SQLite, `json_array(n.entity_id)` in the base case and `json_insert(n.path, '$[#]', r.next_entity_id)` in the recursive case is the idiomatic cycle-detection pattern. `$[#]` appends to the end. Get this wrong and the cycle check silently breaks
2. **`NOT IN (SELECT value FROM json_each(n.path))`** can be slow on large paths. For Epic 25's scale (depth 3, maybe 10–100 intermediate nodes), it's fine. If the benchmark shows regression here, that's the first place to look
3. **Params order mismatch.** `buildParams()` in `NetworkCTEQueryBuilder.ts` line 136 is subtle — it conditionally appends relation-type filter params. Story 25.2 doesn't add the relation-type filter (that's 25.3), but `buildParams()` also passes `maxDepth` and `entityId` in a specific order. Copy the order exactly
4. **Recursive CTE with cycle detection can still hit SQLite's 1000-depth limit** on pathological graphs. Add a smoke test: a 10-node complete graph with `maxDepth(5)` must terminate without hitting the limit
5. **`.explain()` against a prepared statement requires params.** Don't call `.explain()` on the raw SQL string without params — SQLite may return a different plan when the statement can't be prepared. Use `db.prepare(sql).all(...params)` structure even for EXPLAIN
6. **Epic spec vs reality mismatch.** Epic 25's Story 25.2 AC says "SQL identical to current output." It's not — see "Why not byte-identical" above. The result-parity test is the correct interpretation. Flag this in the PR description so the reviewer knows why the implementation deviates from the epic wording

### References

- Epic 25 specification: [`_bmad-output/planning-artifacts/epics/epic-25-expressive-graph-queries.md`](../planning-artifacts/epics/epic-25-expressive-graph-queries.md#epic-25-expressive-graph-queries), lines 4002–4045
- Previous story (hard dependency): [`25-1-performance-baseline-and-benchmark-suite.md`](./25-1-performance-baseline-and-benchmark-suite.md)
- Reference implementation to port: [`src/services/kg/relationship/helpers/NetworkCTEQueryBuilder.ts`](../../src/services/kg/relationship/helpers/NetworkCTEQueryBuilder.ts) (181 lines)
- SQLite JSON1 extension docs: built-in since 3.38, available in `better-sqlite3-multiple-ciphers` — no docs link needed; use `json_array`, `json_insert`, `json_extract`, `json_each`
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
