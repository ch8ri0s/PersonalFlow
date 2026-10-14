# Story 25.4: GraphRecipes — Drop-In Replacements

Status: ready-for-dev

## Story

As a **developer**,
I want pre-built `GraphRecipes` static methods that are drop-in replacements for the existing CTE helper functions and the `DegreeConnectionHelper` class,
so that `NetworkSearchService` and `RelationshipNetworkService` can be migrated to the new layered architecture and the old helper files can be deleted.

**Epic context:** Epic 25 Layered Hybrid architecture (ADR-001): **CTEBuilder (L1) → GraphQuery (L2) → GraphRecipes (L3)**. Story 25.4 is the L3 recipe layer. It wraps `GraphQuery` with task-specific static methods that match the existing helper method signatures, then migrates the two consuming services and deletes the obsolete helpers. **This is the deletion story** — the one where the old code goes away.

**Audience:** Developer / maintainer. Not user-visible.

## Acceptance Criteria

1. **File created** at `src/services/kg/graph/GraphRecipes.ts` with static methods, EUPL-1.2 SPDX header, TypeScript strict mode clean.
2. **`GraphRecipes.degreeStats(db, entityId)`** replaces `DegreeConnectionHelper.getDegreeStats()` — returns `{ degree1: number, degree2: number, degree3: number }` using three `GraphQuery.from(entityId).traverse(...).atExactDepth(n).count()` calls (or one optimized combined query if benchmark allows).
3. **`GraphRecipes.degreeConnections(db, entityId, degree, options)`** replaces `DegreeConnectionHelper.get{Second,Third}DegreePagedConnections()` — returns paginated connections for a specific degree with the same row shape as the existing methods.
4. **`GraphRecipes.entityNetwork(db, entityId, options)`** replaces `buildEntityNetworkQuery()` + the execution code in `RelationshipNetworkService.ts:536`. Returns the same `EntityNetworkQuery` shape.
5. **`GraphRecipes.networkGraph(db, options)`** replaces `buildNetworkCTEQuery()` + the execution code in `RelationshipNetworkService.ts:279` and `:339`. Returns the same result shape as the existing network graph queries.
6. **`NetworkSearchService` migrated** — the `degreeHelper` field, `getDegreeHelper()` method (line 207), and the constructor-line lazy instantiation (line 180) are replaced by direct calls to `GraphRecipes`. The import at line 11 is removed.
7. **`RelationshipNetworkService` migrated** — the imports at lines 22–23 are replaced with `import { GraphRecipes } from '../graph'`, and the three call sites at lines 279, 339, and 536 are rewritten to call `GraphRecipes` methods.
8. **All existing integration tests pass** without modification. This is the hard correctness gate. If any existing test fails, the migration is wrong and must be fixed — **do not modify the tests to make them pass**.
9. **Benchmark regression check** — running the Story 25.1 benchmark suite after the migration produces P95 values within **±5%** of the committed `tests/benchmarks/graph-baseline.json` for every query in the Query Matrix. Fail and block merge on >5% regression.
10. **Three helper files deleted**: `DegreeConnectionHelper.ts`, `NetworkCTEQueryBuilder.ts`, `EntityNetworkQueryBuilder.ts`. The `src/services/kg/relationship/helpers/index.ts` barrel is updated to remove the two network exports (lines 7–8).
11. **No dead imports or unused symbols** remain in the codebase after deletion. `npm run lint -- --max-warnings=0` catches this.
12. **`is_current = 1` soft-delete filter** is preserved end-to-end (inherited from CTEBuilder via GraphQuery — verify in the parity test, don't reimplement in GraphRecipes).

## Tasks / Subtasks

- [ ] **Task 1: Scaffold `GraphRecipes` class with static methods** (AC: 1, 2, 3, 4, 5)
  - [ ] 1.1: Create `src/services/kg/graph/GraphRecipes.ts` with SPDX header `// SPDX-License-Identifier: EUPL-1.2`
  - [ ] 1.2: Export a `class GraphRecipes` with **all static methods** — no constructor, no instance state. GraphRecipes is a namespace, not an object
  - [ ] 1.3: Add to the barrel at `src/services/kg/graph/index.ts` (from Stories 25.2 and 25.3)
  - [ ] 1.4: Each recipe takes a `db: DatabaseService` (or whatever type `NetworkSearchService`/`RelationshipNetworkService` use today — check their constructor signatures and match) as the first argument. Recipes do not assume ownership of the DB
  - [ ] 1.5: Each recipe returns the exact same shape as the method it replaces — **type-identical**, so call sites don't need downstream type changes
- [ ] **Task 2: Implement `degreeStats(db, entityId)`** (AC: 2, 12)
  - [ ] 2.1: Simplest implementation: three sequential `GraphQuery.from(entityId).traverse({ direction: 'both', maxDepth: N }).atExactDepth(N).count()` calls for N=1, 2, 3, returning `{ degree1, degree2, degree3 }`
  - [ ] 2.2: Before merging, run this against the 10K/50K benchmark fixture and check latency. If the three-query approach is significantly slower than `DegreeConnectionHelper.getDegreeStats()` (which uses a single combined CTE), optimize by composing the CTEs manually — but only if the benchmark shows regression
  - [ ] 2.3: Signature must match exactly: `static degreeStats(db: DatabaseService, entityId: string): { degree1: number; degree2: number; degree3: number }`. The `ConnectionDegreeStats` type from `DegreeConnectionHelper.ts:14` should be re-exported from `graph/index.ts` so call sites don't need to update imports
  - [ ] 2.4: Add unit test comparing `degreeStats` output to `DegreeConnectionHelper.getDegreeStats()` on the 20-entity fixture
- [ ] **Task 3: Implement `degreeConnections(db, entityId, degree, options)`** (AC: 3)
  - [ ] 3.1: Port the `DegreeConnection`, `DegreeConnectionResult`, `DegreeConnectionOptions` types from `DegreeConnectionHelper.ts` (lines 20, 27, 33) into `src/services/kg/graph/GraphRecipes.types.ts`. Re-export from `graph/index.ts`
  - [ ] 3.2: Implement using `GraphQuery.from(entityId).traverse({ direction: 'both', maxDepth: degree }).atExactDepth(degree).paginate(options.limit, options.offset)`
  - [ ] 3.3: Include the total count via a parallel `.count()` call so the returned `DegreeConnectionResult` has both `connections: []` and `total: number`
  - [ ] 3.4: Unit test: parity with `DegreeConnectionHelper.getSecondDegreePagedConnections(entityId, { limit: 20, offset: 0 })` on the benchmark fixture — row-for-row set equality plus matching total
- [ ] **Task 4: Implement `entityNetwork(db, entityId, options)`** (AC: 4)
  - [ ] 4.1: Port the `EntityNetworkQuery` type from `EntityNetworkQueryBuilder.ts:9` into the GraphRecipes types file, re-export
  - [ ] 4.2: Implement using `GraphQuery.from(entityId).traverse({ direction: options.direction || 'both', maxDepth: options.maxDepth })` with `filterRelations(options.relationTypes)` if provided
  - [ ] 4.3: Execute the built query against `db` and return results in the `EntityNetworkQuery` shape
  - [ ] 4.4: Unit test: parity with `buildEntityNetworkQuery` for depth 1, 2, and 3 on the benchmark fixture
- [ ] **Task 5: Implement `networkGraph(db, options)`** (AC: 5)
  - [ ] 5.1: Port the `NetworkQueryOptions` type usage from `RelationshipNetworkService.ts:279` and `:339`. Check whether this is already in `RelationshipService.types.ts` — it is; just import it
  - [ ] 5.2: Implement using `GraphQuery.from(options.entityId).traverse({ direction: options.direction, maxDepth: options.maxDepth })` with filters
  - [ ] 5.3: Verify both call sites (`:279` and `:339`) use compatible params — if they pass different options, write one recipe signature that covers both
  - [ ] 5.4: Unit test: parity with `buildNetworkCTEQuery` for all three directions and depths 1/2/3
- [ ] **Task 6: Migrate `NetworkSearchService`** (AC: 6, 8)
  - [ ] 6.1: In `src/services/kg/search/NetworkSearchService.ts`, remove the import at line 11 (`DegreeConnectionHelper`)
  - [ ] 6.2: Remove the `degreeHelper: DegreeConnectionHelper | null = null;` field at line 168
  - [ ] 6.3: Remove the `getDegreeHelper()` method at line 207 and the lazy instantiation at line 209
  - [ ] 6.4: Remove the instantiation at line 180 (`this.degreeHelper = new DegreeConnectionHelper(this.db!);`)
  - [ ] 6.5: Replace every call to `this.degreeHelper.*` with the equivalent `GraphRecipes.*` call (add `import { GraphRecipes } from '../graph'` at the top)
  - [ ] 6.6: Run the service's integration tests — `tests/integration/services/kg/search/NetworkSearchService.test.ts` (or wherever they live). All must pass unchanged
- [ ] **Task 7: Migrate `RelationshipNetworkService`** (AC: 7, 8)
  - [ ] 7.1: In `src/services/kg/relationship/RelationshipNetworkService.ts`, replace the imports at lines 22–23 (`buildNetworkCTEQuery`, `buildEntityNetworkQuery`) with `import { GraphRecipes } from '../graph'`
  - [ ] 7.2: Rewrite the call at line 279: previously `const { cteQuery, params } = buildNetworkCTEQuery(options, maxDepth, direction)` — now call `GraphRecipes.networkGraph(this.db, { ...options, maxDepth, direction })` which returns the query result directly (not the `{ cteQuery, params }` intermediate). The surrounding code that did `.prepare(cteQuery).all(...params)` is replaced by the recipe's internal execution
  - [ ] 7.3: Same transformation at line 339
  - [ ] 7.4: Same transformation at line 536 for `buildEntityNetworkQuery`
  - [ ] 7.5: If the existing code does post-processing on the raw rows from `.prepare(cteQuery).all(...params)`, move that post-processing OUT of the recipe and keep it in `RelationshipNetworkService`. Recipes return the clean result shape; service layers transform into their own response types
  - [ ] 7.6: Run the service's integration tests — all must pass unchanged
- [ ] **Task 8: Update the helpers barrel** (AC: 10)
  - [ ] 8.1: In `src/services/kg/relationship/helpers/index.ts`, remove lines 7 (`export * from './NetworkCTEQueryBuilder'`) and 8 (`export * from './EntityNetworkQueryBuilder'`)
  - [ ] 8.2: Run `npm run typecheck` — any file that imported the old types/functions from the barrel will fail compilation here. Fix those imports by pointing at `src/services/kg/graph` or by importing the re-exported types from `graph/index.ts`
- [ ] **Task 9: Delete the obsolete files** (AC: 10, 11)
  - [ ] 9.1: `git rm src/services/kg/search/helpers/DegreeConnectionHelper.ts`
  - [ ] 9.2: `git rm src/services/kg/relationship/helpers/NetworkCTEQueryBuilder.ts`
  - [ ] 9.3: `git rm src/services/kg/relationship/helpers/EntityNetworkQueryBuilder.ts`
  - [ ] 9.4: If the `search/helpers/index.ts` barrel exports `DegreeConnectionHelper`, remove that export too
  - [ ] 9.5: Run `npm run typecheck` — zero errors
  - [ ] 9.6: Run `npm run lint -- --max-warnings=0` — zero warnings. This catches dead imports
  - [ ] 9.7: Run `rg "DegreeConnectionHelper|NetworkCTEQueryBuilder|EntityNetworkQueryBuilder|buildNetworkCTEQuery|buildEntityNetworkQuery" src/` — must return zero matches. If any remain, they're dead code that slipped through lint
- [ ] **Task 10: Integration test gauntlet** (AC: 8)
  - [ ] 10.1: Run `npm run test:integration` — all must pass. No test file modifications allowed
  - [ ] 10.2: Run `npm run test:unit` — all must pass
  - [ ] 10.3: Run `npm test` (full suite) — all must pass
  - [ ] 10.4: Run `npm run test:e2e` for any graph-related flows (contact network view, relationship explorer). Manual smoke-test in the running app is also acceptable for this AC
- [ ] **Task 11: Benchmark regression verification** (AC: 9)
  - [ ] 11.1: Run `npm run test:benchmark`
  - [ ] 11.2: For each query in the Query Matrix, compare the post-migration P95 against the Story 25.1 legacy baseline with the ±5% rule
  - [ ] 11.3: If any query regresses >5%, fail and escalate. Likely causes: `degreeStats` using three queries instead of one combined CTE, or `entityNetwork` losing an index hit because of the new SELECT shape
  - [ ] 11.4: On pass, update `graph-baseline.json` with a final `post_migration_measurements` section and commit. This becomes the new canonical baseline for Story 25.5 and future work
  - [ ] 11.5: Add a one-line changelog note in the benchmark JSON metadata: `"notes": "Story 25.4 baseline — post-migration to GraphRecipes"`

## Dev Notes

### Why this story is the riskiest in Epic 25

Story 25.4 is the only story in Epic 25 that **modifies production code**. Stories 25.1–25.3 add new files alongside the old. This story:

- Rewrites two services (`NetworkSearchService`, `RelationshipNetworkService`) that are called from user-facing flows
- Deletes three helper files that have been in the codebase since early epics
- Must pass the full existing integration test suite **without modifying any test**

The correctness bar is high. The benchmark regression bar (±5%) is also unforgiving — a naive `degreeStats` that issues three queries may blow past that.

### Source tree components to touch

**Create:**

- `src/services/kg/graph/GraphRecipes.ts` — the L3 recipe layer
- `src/services/kg/graph/GraphRecipes.types.ts` — ported type definitions (`ConnectionDegreeStats`, `DegreeConnection`, `DegreeConnectionResult`, `DegreeConnectionOptions`, `EntityNetworkQuery`)

**Modify:**

- `src/services/kg/graph/index.ts` — add `GraphRecipes` + re-export ported types
- `src/services/kg/search/NetworkSearchService.ts` — remove `DegreeConnectionHelper` dependency, use `GraphRecipes`
- `src/services/kg/relationship/RelationshipNetworkService.ts` — remove `buildNetworkCTEQuery` and `buildEntityNetworkQuery` imports, use `GraphRecipes`
- `src/services/kg/relationship/helpers/index.ts` — remove exports for deleted files
- `tests/benchmarks/graph-queries.benchmark.ts` — add `post_migration_measurements` section
- `tests/benchmarks/graph-baseline.json` — update baseline metadata

**Delete:**

- `src/services/kg/search/helpers/DegreeConnectionHelper.ts` (291 lines)
- `src/services/kg/relationship/helpers/NetworkCTEQueryBuilder.ts` (181 lines)
- `src/services/kg/relationship/helpers/EntityNetworkQueryBuilder.ts` (132 lines)

**Must NOT modify in this story:**

- Any existing integration test — they are the acceptance gate. If tests fail, fix the migration, not the tests
- Any file in `tests/fixtures/` or `tests/helpers/` — these are fixture contracts

### Known call sites (gold — use these line numbers)

I grep'd these during context engineering. Use them as your navigation map:

| File                            | Line(s)     | What to change                                                 |
| ------------------------------- | ----------- | -------------------------------------------------------------- |
| `NetworkSearchService.ts`       | 11          | Remove `DegreeConnectionHelper` import                         |
| `NetworkSearchService.ts`       | 168         | Remove `degreeHelper` field                                    |
| `NetworkSearchService.ts`       | 180         | Remove instantiation                                           |
| `NetworkSearchService.ts`       | 207         | Remove `getDegreeHelper()` method                              |
| `NetworkSearchService.ts`       | 209         | Remove lazy re-instantiation                                   |
| `NetworkSearchService.ts`       | _(various)_ | Replace `this.degreeHelper.*` call sites with `GraphRecipes.*` |
| `RelationshipNetworkService.ts` | 22          | Remove `buildNetworkCTEQuery` import                           |
| `RelationshipNetworkService.ts` | 23          | Remove `buildEntityNetworkQuery` import                        |
| `RelationshipNetworkService.ts` | 279         | Replace with `GraphRecipes.networkGraph`                       |
| `RelationshipNetworkService.ts` | 339         | Replace with `GraphRecipes.networkGraph`                       |
| `RelationshipNetworkService.ts` | 536         | Replace with `GraphRecipes.entityNetwork`                      |
| `relationship/helpers/index.ts` | 7           | Remove `NetworkCTEQueryBuilder` barrel export                  |
| `relationship/helpers/index.ts` | 8           | Remove `EntityNetworkQueryBuilder` barrel export               |

No other files in `src/` import these symbols (verified by grep). If dev finds additional call sites during implementation, that means either (a) new code landed since this story was contexted — update the story — or (b) a dynamic import the grep missed. Treat any additional call site with suspicion.

### Architecture constraints

- **Recipes are static and stateless.** `GraphRecipes` holds no instance state. It takes `db` as an argument, not a constructor dependency. This is intentional — recipes are a namespace, not a service
- **Recipes don't own transformations.** The old `RelationshipNetworkService` does post-processing on raw rows after calling the helpers (verify in the source — there may be field renames, type coercions, etc.). That post-processing stays in the service. Recipes return clean shapes; services adapt to their response contracts
- **Type exports re-flow through `graph/index.ts`.** Every call site that imported `ConnectionDegreeStats` from `DegreeConnectionHelper` must now import from `'.../graph'`. Tasks 2.3, 3.1, 4.1 cover the type re-export
- **No `is_current = 1` reimplementation.** The soft-delete filter is already baked into `CTEBuilder` (Story 25.2) and flows up through `GraphQuery` (Story 25.3). Do NOT add it to GraphRecipes — that would be either a double filter (wrong) or a sign that GraphQuery is missing it (regression to investigate)

### Previous story intelligence (from 25.1, 25.2, 25.3)

1. **SQLite global mock.** Unit tests for GraphRecipes need `vi.unmock('better-sqlite3'); vi.unmock('better-sqlite3-multiple-ciphers');`. Same trap as every Epic 25 story
2. **Benchmark harness extension pattern.** Story 25.1 created the harness. Stories 25.2 and 25.3 added `cte_builder_measurements` and `graph_query_measurements` sections. Story 25.4 adds `post_migration_measurements` — the final baseline. Same add-don't-replace pattern
3. **Deterministic seed.** All parity tests use the shared 20-entity fixture. Don't create a new one
4. **Layer boundaries are non-negotiable.** If you find yourself wanting to write SQL directly in `GraphRecipes.ts`, stop. Call `GraphQuery`. If `GraphQuery` is missing something, go back to Story 25.3 and fix it there — don't paper over it in 25.4
5. **Result parity, not byte identity.** Stories 25.2 and 25.3 established that SQL equivalence is measured by result-set parity, not string-level SQL comparison. Apply the same rule here

### Testing standards

- **Unit tests:** `tests/unit/services/kg/graph/GraphRecipes.test.ts` — parity against each old helper using the shared in-memory fixture, real SQLite via `vi.unmock`
- **Integration tests:** Existing integration tests for `NetworkSearchService` and `RelationshipNetworkService` become the correctness oracle for the migration. Task 10 runs them unmodified as the acceptance gate
- **Benchmark regression:** Extended in `tests/benchmarks/graph-queries.benchmark.ts`. Runs only via `npm run test:benchmark`
- **No absolute-timing assertions.** Same rule as all Epic 25 stories

### Dependencies

- **Hard dependency on Story 25.1:** Benchmark suite and baseline file must exist
- **Hard dependency on Story 25.2:** `CTEBuilder` must exist and be exported
- **Hard dependency on Story 25.3:** `GraphQuery` must exist and expose `.atExactDepth()`, `.count()`, `.paginate()`, `.filterRelations()`, `.traverse()`, and the new L2 entity-type filter
- **No dependency on Story 25.5:** Query instrumentation is added in the next story. Do not add timing wrappers or slow-query logging in this story

### Risks and gotchas

1. **`degreeStats` performance cliff.** `DegreeConnectionHelper.getDegreeStats()` uses one combined CTE with `first_degree` and `second_degree` as shared CTE fragments — this is likely significantly faster than three independent GraphQuery counts. If Task 11.1 benchmark shows >5% regression on `degreeStats`, the fix is to add a new combined recipe method that builds the shared CTE fragments once. Do not try to optimize by caching — the query is data-dependent
2. **Post-processing drift.** `RelationshipNetworkService` at lines 279/339/536 likely does more than execute the query — field renames, type coercions, null handling. Read those call sites end-to-end before rewriting. The recipe returns clean data; any transformation needed by the service's response shape MUST stay in the service
3. **`NetworkSearchService` has a lazy-init pattern** (`getDegreeHelper()` at line 207) that handles the case where `db` becomes null and is re-established. When you replace the helper with `GraphRecipes.*` calls, you're calling functions with `this.db` as an argument — if `this.db` is null, the call will throw. The old lazy init existed for a reason. Mirror it: guard every `GraphRecipes.*` call with a `db` null check, or ensure the service's existing `ensureDb()` pattern is called first
4. **Deleted file → broken git history link.** Story 25.4 deletes three files. Anyone running `git blame` on related code in the future won't see the history. This is expected and acceptable — flag it in the PR description so reviewers know
5. **`helpers/index.ts` barrel may re-export more than just the two removals.** Read the full file before deleting lines 7–8. If other code imports via the barrel (e.g., `import { NetworkQueryOptions } from '../helpers'`), those callers will break. Fix by updating their imports to point at the type source directly
6. **Test fixture assumptions.** Some existing integration tests may hold references to `DegreeConnectionHelper` for setup. If so, they'll fail after deletion — fix by updating those references to `GraphRecipes`. The "don't modify tests" rule applies to the **assertions**, not the **setup/teardown**. Setup can be updated mechanically
7. **Benchmark baseline update timing.** Only update `graph-baseline.json` after the full test suite passes. Updating it earlier masks regressions
8. **Watch for circular dependencies.** `src/services/kg/graph/GraphRecipes.ts` imports from `'../graph'` (sibling barrel). The barrel already exports `CTEBuilder` and `GraphQuery`. Make sure `GraphRecipes.ts` imports directly from the sibling files, not from its own barrel, to avoid `import { GraphRecipes } from './index'` which would create a self-reference
9. **Stories 25.2 and 25.3's cspell flags.** The word `bmad` trips cspell in these story files. It's a known false positive; ignore

### References

- Epic 25 specification: [`_bmad-output/planning-artifacts/epics/epic-25-expressive-graph-queries.md`](../planning-artifacts/epics/epic-25-expressive-graph-queries.md#epic-25-expressive-graph-queries), lines 4075–4090 (Story 25.4 ACs)
- Previous stories (hard dependencies):
  - [`25-1-performance-baseline-and-benchmark-suite.md`](./25-1-performance-baseline-and-benchmark-suite.md)
  - [`25-2-ctebuilder-recursive-cte-building-blocks.md`](./25-2-ctebuilder-recursive-cte-building-blocks.md)
  - [`25-3-graphquery-fluent-graph-traversal-api.md`](./25-3-graphquery-fluent-graph-traversal-api.md)
- Files to delete:
  - [`src/services/kg/search/helpers/DegreeConnectionHelper.ts`](../../src/services/kg/search/helpers/DegreeConnectionHelper.ts) (291 lines)
  - [`src/services/kg/relationship/helpers/NetworkCTEQueryBuilder.ts`](../../src/services/kg/relationship/helpers/NetworkCTEQueryBuilder.ts) (181 lines)
  - [`src/services/kg/relationship/helpers/EntityNetworkQueryBuilder.ts`](../../src/services/kg/relationship/helpers/EntityNetworkQueryBuilder.ts) (132 lines)
- Files to migrate:
  - [`src/services/kg/search/NetworkSearchService.ts`](../../src/services/kg/search/NetworkSearchService.ts)
  - [`src/services/kg/relationship/RelationshipNetworkService.ts`](../../src/services/kg/relationship/RelationshipNetworkService.ts)

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (1M context)

### Debug Log References

_(populated by dev agent during implementation)_

### Completion Notes List

_(populated by dev agent during implementation)_

### File List

_(populated by dev agent during implementation)_
