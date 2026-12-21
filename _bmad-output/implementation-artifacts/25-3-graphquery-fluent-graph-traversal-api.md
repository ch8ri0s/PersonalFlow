# Story 25.3: GraphQuery — Fluent Graph Traversal API

Status: ready-for-dev

## Story

As a **developer**,
I want a `GraphQuery` fluent API that builds on `CTEBuilder` to express graph traversals with filtering, pagination, path tracking, and count variants,
so that I can write a degree-2 or degree-3 query in 3 lines instead of 70 — and Story 25.4 (GraphRecipes) has a clean L2 layer to build drop-in replacements on top of.

**Epic context:** Epic 25 Layered Hybrid architecture (ADR-001): **CTEBuilder (L1) → GraphQuery (L2) → GraphRecipes (L3)**. Story 25.3 is the L2 composition layer. It wraps `CTEBuilder` from Story 25.2 and adds the query concerns that don't belong in the recursive CTE primitive: relation-type filters, entity-type filters, pagination, path tracking, count variants, and the final SELECT projection.

**Audience:** Developer / maintainer. Not user-visible.

## Acceptance Criteria

1. **File created** at `src/services/kg/graph/GraphQuery.ts` with fluent API, EUPL-1.2 SPDX header, and TypeScript strict mode clean.
2. **Fluent API signature** — the following call must compile and return the correct SQL for a degree-3 traversal:
   ```typescript
   GraphQuery.from(entityId)
     .traverse({ direction: 'both', maxDepth: 3 })
     .filterRelations(['works_at'])
     .filterEntityTypes(['Contact'])
     .paginate(20, 0)
     .build();
   ```
3. **`.atExactDepth(n)` method** generates a query returning only Nth-degree connections (excluding depth 0 through n−1). This is the replacement for `DegreeConnectionHelper.getSecondDegreeCount()` and `getThirdDegreeCount()`.
4. **`.withPathTracking()` method** includes via-entity path information in result rows (uses `CTEBuilder.cycleDetection('json_array')` under the hood and projects the `path` column into the final SELECT).
5. **`.count()` method** generates a `SELECT COUNT(*)` variant of the same query configuration. Must share the WHERE-clause and CTE construction with `.build()` so filters stay in sync — no duplication.
6. **`.toSQL()` method** returns the raw SQL string for debugging (delegates to the internal `CTEBuilder` plus the L2 SELECT/filter/pagination wrapper).
7. **Result parity with `DegreeConnectionHelper`** — for degree 1, 2, and 3 counts and paginated connections, `GraphQuery` produces the same row sets as the existing helper on the seeded 10K/50K benchmark fixture. Row-for-row set equality, proven by a parity test. The `NOT IN (SELECT entity_id FROM first_degree)` exclusion pattern (DegreeConnectionHelper lines 60, 127) must be preserved as semantic behavior — 2nd-degree connections must exclude 1st-degree, 3rd-degree must exclude 1st and 2nd.
8. **Result parity with `EntityNetworkQueryBuilder`** — for `buildEntityNetworkQuery` calls, `GraphQuery` with equivalent configuration produces the same row set. Row-for-row set equality.
9. **Benchmark regression check** — running the Story 25.1 benchmark suite against queries built via `GraphQuery` (in equivalence mode) produces P95 values within **±5%** of the committed `tests/benchmarks/graph-baseline.json`. Fail and block merge on >5% regression.
10. **`is_current = 1` soft-delete filter** is preserved (inherited from `CTEBuilder` for the recursive CTE, applied explicitly in the L2 filter clause for entity type lookups).
11. **Unit tests** cover: `.traverse()` with each direction, `.filterRelations()`, `.filterEntityTypes()`, `.paginate()`, `.atExactDepth()` for degrees 1/2/3, `.withPathTracking()`, `.count()`, `.toSQL()`.

## Tasks / Subtasks

- [ ] **Task 1: Scaffold `GraphQuery` class** (AC: 1, 2, 6)
  - [ ] 1.1: Create `src/services/kg/graph/GraphQuery.ts` with SPDX header `// SPDX-License-Identifier: EUPL-1.2`
  - [ ] 1.2: Define the static entry point `GraphQuery.from(entityId: string): GraphQuery` — this is the factory, not `new GraphQuery(...)`
  - [ ] 1.3: Define the fluent methods returning `this`: `traverse({ direction, maxDepth })`, `filterRelations(types: string[])`, `filterEntityTypes(types: string[])`, `paginate(limit: number, offset: number)`, `atExactDepth(n: number)`, `withPathTracking()`
  - [ ] 1.4: Define the terminal methods: `build(): CTEQueryResult`, `count(): CTEQueryResult`, `toSQL(): string`
  - [ ] 1.5: Internally hold a `CTEBuilder` instance from Story 25.2 plus a list of L2 concerns (filters, pagination, path tracking, exact-depth flag)
  - [ ] 1.6: Export from the existing `src/services/kg/graph/index.ts` barrel (created in Story 25.2)
- [ ] **Task 2: Recursive CTE composition via CTEBuilder** (AC: 2, 4, 10)
  - [ ] 2.1: `.build()` first calls `this.cteBuilder.recursive('network').base(this.entityId).traverse({ direction: this.direction }).maxDepth(this.maxDepth)` to get the inner CTE
  - [ ] 2.2: When `.withPathTracking()` was called, set `cycleDetection('json_array')` on the CTEBuilder; otherwise `cycleDetection('none')`
  - [ ] 2.3: Wrap the CTE output with the L2 final SELECT — port `buildFinalSelect()` from `EntityNetworkQueryBuilder.ts` (line 105)
  - [ ] 2.4: The final SELECT joins on `entities e ON e.id = network.entity_id` to fetch entity properties for projection. Apply `AND e.is_current = 1` here for the entity-side soft-delete filter
- [ ] **Task 3: Relation and entity-type filters** (AC: 2, 5, 7, 8)
  - [ ] 3.1: `filterRelations(types)` — port `buildRelationTypeFilter()` from `EntityNetworkQueryBuilder.ts` (line 92). Adds `AND r.type IN (?, ?, ...)` and appends params
  - [ ] 3.2: `filterEntityTypes(types)` — new capability. Adds `AND e.type IN (?, ?, ...)` to the final SELECT's WHERE clause
  - [ ] 3.3: Filters must be applied to both `.build()` and `.count()` variants through a shared internal method — no duplicated filter construction
  - [ ] 3.4: Empty filter arrays are a no-op — `filterRelations([])` doesn't add any WHERE clause
- [ ] **Task 4: Pagination** (AC: 2, 5)
  - [ ] 4.1: `.paginate(limit, offset)` appends `LIMIT ? OFFSET ?` to `.build()`'s output. Must be the last clause after any ORDER BY
  - [ ] 4.2: `.paginate()` MUST NOT apply to `.count()` — counting a paginated subset is semantically wrong. `.count()` ignores pagination
  - [ ] 4.3: Default order: `ORDER BY depth ASC, entity_id ASC` — ensures deterministic pagination across identical result sets
- [ ] **Task 5: `atExactDepth()` and `DegreeConnectionHelper` parity** (AC: 3, 7)
  - [ ] 5.1: `.atExactDepth(n)` sets an internal flag that, in `.build()`, adds `WHERE depth = ?` (with `n` as the param) to the final SELECT
  - [ ] 5.2: For result parity with `DegreeConnectionHelper`, `atExactDepth(2)` must exclude 1st-degree connections AND the starting entity. Because CTEBuilder's base case emits `depth = 0`, filtering `WHERE depth = 2` automatically excludes depth 0 and depth 1 — so the exclusion is free as long as the filter is `=`, not `<=`
  - [ ] 5.3: For degree-2 and degree-3 counts specifically, `DegreeConnectionHelper` uses a `NOT IN (SELECT entity_id FROM first_degree)` pattern to exclude entities reachable at earlier depths. CTEBuilder's `cycleDetection('json_array')` handles this for the full recursion, but `atExactDepth` needs an additional filter: `AND entity_id NOT IN (SELECT entity_id FROM network WHERE depth < ?)`. Write a parity test (Task 7.2) to verify this produces the same row set as `DegreeConnectionHelper.getSecondDegreeCount()`
  - [ ] 5.4: Unit test for `atExactDepth(1)`, `atExactDepth(2)`, `atExactDepth(3)` against the tiny test fixture
- [ ] **Task 6: Path tracking and `.count()` variant** (AC: 4, 5)
  - [ ] 6.1: `.withPathTracking()` enables `CTEBuilder.cycleDetection('json_array')` AND adds `path` to the final SELECT projection
  - [ ] 6.2: `.count()` clones the internal state, forces no-pagination, forces SELECT to `COUNT(*)`, and returns the count query. Path tracking is allowed on count queries (affects recursion termination) but projection doesn't include the `path` column
  - [ ] 6.3: Unit test: a fluent chain with `.filterRelations(['works_at']).paginate(10, 0)` → `.build()` and `.count()` must produce queries whose WHERE clauses contain `r.type IN ('works_at')` identically; only the SELECT and tail (LIMIT) differ
- [ ] **Task 7: Result-parity tests against existing helpers** (AC: 7, 8)
  - [ ] 7.1: Shared test fixture (tiny, 20-entity in-memory DB) from Story 25.2's parity tests — reuse; don't create a new fixture
  - [ ] 7.2: For each of `DegreeConnectionHelper.getFirstDegreeCount`, `getSecondDegreeCount`, `getThirdDegreeCount`, run the old method and a `GraphQuery.from(entityId).traverse(...).atExactDepth(N).count()` call. Assert counts are equal
  - [ ] 7.3: For paginated 2nd-degree and 3rd-degree connections, run the old method and the GraphQuery equivalent with `.paginate(20, 0)`. Assert row-for-row set equality (sort by entity_id first)
  - [ ] 7.4: For `buildEntityNetworkQuery` at depth 1/2/3, run the old function and the GraphQuery equivalent. Assert row-for-row set equality
  - [ ] 7.5: All three directions (`outgoing`, `incoming`, `both`) must be tested for at least one parity case each
- [ ] **Task 8: Benchmark regression verification** (AC: 9)
  - [ ] 8.1: Extend `tests/benchmarks/graph-queries.benchmark.ts` — add a `graph_query_measurements` section alongside the existing `cte_builder_measurements` (from 25.2) and the base `queries` (from 25.1)
  - [ ] 8.2: For the 10 Query Matrix entries, run the `GraphQuery` equivalent and compare P95 against the Story 25.1 legacy baseline with the same ±5% rule
  - [ ] 8.3: If any query regresses >5%, fail the benchmark with a clear message. Do NOT auto-update the baseline
  - [ ] 8.4: Update `tests/benchmarks/graph-baseline.json` with the new `graph_query_measurements` section
- [ ] **Task 9: Non-breaking integration** (AC: 1)
  - [ ] 9.1: Do NOT modify `DegreeConnectionHelper.ts`, `EntityNetworkQueryBuilder.ts`, or `RelationshipNetworkService.ts`. Story 25.4 replaces the call sites and Story 25.5 instruments them. 25.3 only adds the new class
  - [ ] 9.2: Run `npm run typecheck` and `npm run lint -- --max-warnings=0` — both must pass
  - [ ] 9.3: Run `npm run test:unit` — must pass, no regressions in existing tests

## Dev Notes

### Layer boundaries (important)

Story 25.2 established L1 (CTEBuilder) with a hard rule: it only produces the recursive CTE itself, no final SELECT, no filters, no pagination. Story 25.3 is the L2 composition layer. **These belong to L2, not L1:**

- Relation type filter (`r.type IN (...)`)
- Entity type filter (`e.type IN (...)`)
- Final SELECT projection (columns, joins to `entities` table)
- Pagination (LIMIT/OFFSET)
- Exact-depth filter (`depth = N`)
- ORDER BY

**These remain in L1 and are accessed through CTEBuilder, never reimplemented:**

- Recursive CTE structure (`WITH RECURSIVE network(...) AS (base UNION ALL recursive)`)
- Direction handling (`outgoing`, `incoming`, `both`)
- Max depth enforcement (`WHERE n.depth < ?`)
- Cycle detection (`json_array` path tracking)
- `is_current = 1` on the relations table

If you find yourself writing `WITH RECURSIVE` inside `GraphQuery.ts`, stop — that's L1's job. Call `CTEBuilder` instead.

### Source tree components to touch

**Create:**

- `src/services/kg/graph/GraphQuery.ts` — the L2 fluent API

**Modify:**

- `src/services/kg/graph/index.ts` (from Story 25.2) — add `GraphQuery` export
- `tests/benchmarks/graph-queries.benchmark.ts` — add `graph_query_measurements` section
- `tests/benchmarks/graph-baseline.json` — add `graph_query_measurements` key

**Read only (measure parity against, do not modify):**

- `src/services/kg/search/helpers/DegreeConnectionHelper.ts` (291 lines) — the existing degree-query class
- `src/services/kg/relationship/helpers/EntityNetworkQueryBuilder.ts` (132 lines) — the existing entity network builder
- `src/services/kg/graph/CTEBuilder.ts` (from Story 25.2) — the L1 primitive this story wraps

**Must NOT touch in this story:**

- `NetworkCTEQueryBuilder.ts` — already ported by Story 25.2, leave alone
- `RelationshipNetworkService.ts` — orchestration layer, Story 25.4's territory
- Any of the existing helpers — Story 25.4 deletes them, not this story

### Key existing patterns to preserve

From `DegreeConnectionHelper.ts`:

- **Bidirectional expansion pattern** (lines 56, 60, 127): `CASE WHEN r.from_entity_id = fd.entity_id THEN r.to_entity_id ELSE r.from_entity_id END` — this is how the existing code handles "both" directions in a single CTE without UNION. CTEBuilder's `direction: 'both'` should already generate equivalent SQL (verify in Task 7). If CTEBuilder uses a different pattern that produces the same result set, that's fine — parity is measured by row equality, not SQL shape
- **Exclusion of earlier-degree entities** (lines 60, 127): `AND <next_entity> NOT IN (SELECT entity_id FROM first_degree)` — this is the pattern `atExactDepth` must replicate through a `WHERE depth < ?` exclusion. Task 5.3 covers this

From `EntityNetworkQueryBuilder.ts`:

- **Final SELECT structure** (line 105, `buildFinalSelect`): this is the template for GraphQuery's L2 projection. Port it as a private method inside GraphQuery
- **Relation type filter** (line 92, `buildRelationTypeFilter`): port into GraphQuery's `filterRelations` implementation
- **Param order** (line 84, `buildQueryParams`): the order `entity_id, maxDepth, <relation_type_params>` matters for prepared statements. Keep it consistent

### Previous story intelligence (from 25.1 and 25.2)

1. **SQLite global mock trap.** Same rule: tests needing real SQLite must `vi.unmock('better-sqlite3'); vi.unmock('better-sqlite3-multiple-ciphers');` at the top. This is the #1 pitfall for every story in Epic 25
2. **Deterministic seed.** Story 25.1's fixture is deterministic. Use it for all parity tests — both old and new queries hit identical rows, enabling row-for-row set equality assertions
3. **Shared tiny test fixture.** Story 25.2 established a 20-entity in-memory DB for unit/parity tests. Reuse the same fixture setup helper — don't invent a new one
4. **Benchmark harness is extended, not rebuilt.** Story 25.1 created `tests/benchmarks/graph-queries.benchmark.ts` and `graph-baseline.json`. Story 25.2 added a `cte_builder_measurements` section. Story 25.3 adds a `graph_query_measurements` section. All three are side-by-side in the same file
5. **EXPLAIN QUERY PLAN on recursive CTEs** shows outer shape only — do not assert on recursive step details
6. **`CTEBuilder` from Story 25.2 is the only source of recursive CTE SQL.** GraphQuery must call it — never reimplement the `WITH RECURSIVE` block

### Testing standards

- **Unit tests:** `tests/unit/services/kg/graph/GraphQuery.test.ts` — real SQLite with `vi.unmock`, in-memory 20-entity fixture. Fast enough for `test:fast`
- **Parity tests:** Same file, separate `describe` block. Run old helpers + new GraphQuery side-by-side, assert set equality
- **Benchmark tests:** Extended in `tests/benchmarks/graph-queries.benchmark.ts`. Run via `npm run test:benchmark` only. Compare against the baseline file, not absolute timings
- **No absolute-timing assertions.** Same rule as Stories 25.1 and 25.2
- **Set equality comparator:** Use `Array.from(new Set(...)).sort()` or a deterministic comparator keyed on `(entity_id, depth)`. Don't rely on result-row ordering unless `.paginate()` test explicitly asserts order

### Dependencies

- **Hard dependency on Story 25.1:** Benchmark suite and `graph-baseline.json` must exist
- **Hard dependency on Story 25.2:** `CTEBuilder` must exist and be exported from `src/services/kg/graph/index.ts`
- **No dependency on Story 25.4:** Do not preemptively build `GraphRecipes` methods. 25.3 is just GraphQuery, nothing more

### Risks and gotchas

1. **`NOT IN` subquery performance.** The exclusion pattern for `atExactDepth(2)` uses `WHERE entity_id NOT IN (SELECT entity_id FROM network WHERE depth < ?)`. On large fixtures this can be slow if SQLite materializes the subquery. Monitor the benchmark — if it regresses, consider `WHERE depth = ? AND entity_id NOT IN (network_depth_lt)` via a materialized sub-CTE
2. **Params order drift.** GraphQuery assembles params from three sources: CTEBuilder (base entity, maxDepth), filter methods (relation types, entity types), and pagination (limit, offset). The order MUST match the `?` placeholder order in the assembled SQL. Off-by-one is a silent bug. Write a dedicated test: a complex chain with all filters set, assert `params.length === expected` and specific values at specific indexes
3. **`.count()` and `.paginate()` mutual exclusion.** A user might reasonably call `.paginate(20, 0).count()` expecting the count of the paginated subset. The semantically correct answer is "count ignores pagination" (because COUNT(\*) of a paginated window is almost always nonsense). Task 4.2 enforces this. Add a unit test asserting that `.paginate(10, 0).count()` produces SQL without LIMIT/OFFSET
4. **`filterRelations([])` vs not calling it.** An empty array should behave identically to not calling the method. Task 3.4 covers this, but worth a dedicated test — it's a common off-by-one in fluent builders
5. **`atExactDepth` + `withPathTracking` interaction.** If a user sets both, the path column should still be included in projection even though only one depth is returned. Test this combination
6. **`DegreeConnectionHelper` is a class with `getDegreeStats()` that returns all three counts in one call.** GraphQuery doesn't have a "getAllDegreeStats" convenience — that's Story 25.4's GraphRecipes layer. Don't add it here; it violates the layer boundary
7. **`EntityNetworkQueryBuilder` param types.** The existing helper uses `any[]` for params. GraphQuery should use `unknown[]` per the strict-TS rule from Story 25.2's 1.5. If the benchmark's test helper complains, cast at the call site, don't weaken the GraphQuery API

### References

- Epic 25 specification: [`_bmad-output/planning-artifacts/epics/epic-25-expressive-graph-queries.md`](../planning-artifacts/epics/epic-25-expressive-graph-queries.md#epic-25-expressive-graph-queries), lines 4047–4073
- Previous stories (hard dependencies):
  - [`25-1-performance-baseline-and-benchmark-suite.md`](./25-1-performance-baseline-and-benchmark-suite.md)
  - [`25-2-ctebuilder-recursive-cte-building-blocks.md`](./25-2-ctebuilder-recursive-cte-building-blocks.md)
- Reference implementations to port and measure parity against:
  - [`src/services/kg/search/helpers/DegreeConnectionHelper.ts`](../../src/services/kg/search/helpers/DegreeConnectionHelper.ts) (291 lines)
  - [`src/services/kg/relationship/helpers/EntityNetworkQueryBuilder.ts`](../../src/services/kg/relationship/helpers/EntityNetworkQueryBuilder.ts) (132 lines)
- L1 layer this story depends on: [`src/services/kg/graph/CTEBuilder.ts`](../../src/services/kg/graph/CTEBuilder.ts) (created in Story 25.2)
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
