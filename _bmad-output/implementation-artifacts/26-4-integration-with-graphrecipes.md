# Story 26.4: Integration with GraphRecipes

Status: ready-for-dev

## Story

As a **developer**,
I want `GraphRecipes` to automatically use the in-memory index when available and fall back to SQLite CTEs when not,
so that the performance improvement from Epic 26 is transparent to every consumer of the graph layer — no call-site changes, no feature flags, no two APIs to maintain.

**Epic context:** Story 26.4 closes out Epic 26. Stories 26.1–26.3 built the `InMemoryGraphIndex` (build, traverse, incremental updates). Story 26.4 wires it into Epic 25's `GraphRecipes` (the L3 layer). The index becomes an **optional acceleration path** — when present, reads use the adjacency list; when absent (e.g., during startup before the index finishes building, or on an app that disabled it), reads fall back to the existing SQLite CTE path. Both paths must produce identical results. The Epic 25 benchmark suite is the correctness oracle for the fallback; a new benchmark measures the >10x speedup for the index path.

**Audience:** User-visible via performance (interactive graph navigation). Internal implementation only.

## Acceptance Criteria

1. **`GraphRecipes` accepts an optional index parameter**: each of the four recipe methods (`degreeStats`, `degreeConnections`, `entityNetwork`, `networkGraph`) gains an optional trailing parameter `index?: InMemoryGraphIndex | null`. When present and non-null, the method uses the index; when null or undefined, it falls back to SQL CTEs.
2. **Non-breaking for existing callers**: every existing call site from Story 25.4 (`NetworkSearchService`, `RelationshipNetworkService`) continues to work without modification. The new parameter is strictly additive and optional.
3. **Index path uses `InMemoryGraphIndex.traverse()`** from Story 26.2. Do NOT call `getNeighbors()` directly in `GraphRecipes` — the traversal logic lives in the index, not scattered across recipes.
4. **SQL fallback path is unchanged**: when `index` is null/undefined, the method behaves exactly as it did after Story 25.4. The existing Epic 25 unit and integration tests continue to pass unmodified.
5. **Result identity between paths**: for any given input, `GraphRecipes.entityNetwork(db, entityId, options, index)` and `GraphRecipes.entityNetwork(db, entityId, options, null)` return results that are set-equal on entity IDs (ordering of `nodes` and specific `path` fields may differ per Story 26.2's parity tolerance — same rule applies). Task 7 enforces this with a comparison test on the shared 20-entity fixture.
6. **Two services wired up to create and maintain the index**: `NetworkSearchService` and `RelationshipNetworkService` each build an `InMemoryGraphIndex` at initialization, subscribe it to `RelationshipEventEmitter`, and pass it to every `GraphRecipes.*` call site from Story 25.4's migration. If the services share the same `RelationshipCRUDService` emitter, they should share the same index instance — duplicating the index wastes 20MB of memory and introduces drift risk.
7. **Graceful degradation**: if index build fails (DB error, memory pressure, etc.), the service catches the error, logs a `warn`, sets `index = null`, and continues to operate using the SQL fallback path. Users see slower graph navigation but no crash.
8. **Benchmark shows >10x improvement** on the Story 25.1 benchmark suite for depth-3 queries when the index path is used. Task 9 runs both paths (index enabled and index null) through the benchmark and asserts the ratio. If the speedup is <10x, the integration is suspect and must be investigated before merge.
9. **No regression on the SQL fallback path**: running the Story 25.1 benchmark suite with `index = null` produces P95 values within ±5% of Story 25.4's `post_migration_measurements`. Catches the case where passing `null` accidentally triggers some overhead (e.g., `null` check cost, unnecessary object allocation).
10. **Index lifecycle owned by the service layer**: `NetworkSearchService` and `RelationshipNetworkService` own the index lifetime. `GraphRecipes` is stateless — it just receives the index or not. Recipes do NOT build, rebuild, or dispose indexes.
11. **Unit tests** cover: each of four recipe methods with and without index produces equivalent results; index build failure in the service layer gracefully degrades; index subscription is unsubscribed on service shutdown; two services share one index when they share an emitter.

## Tasks / Subtasks

- [ ] **Task 1: Add optional `index` parameter to `GraphRecipes` methods** (AC: 1, 2, 3, 10)
  - [ ] 1.1: In `src/services/kg/graph/GraphRecipes.ts`, add `index?: InMemoryGraphIndex | null` as the final parameter to each of: `degreeStats(db, entityId, index?)`, `degreeConnections(db, entityId, degree, options, index?)`, `entityNetwork(db, entityId, options, index?)`, `networkGraph(db, options, index?)`
  - [ ] 1.2: Import `InMemoryGraphIndex` from `./InMemoryGraphIndex` (sibling in the graph/ directory)
  - [ ] 1.3: At the top of each method, branch: `if (index) { return this.<method>FromIndex(index, ...) } else { return this.<method>FromSql(db, ...) }`
  - [ ] 1.4: Extract the existing Story 25.4 implementation into private `*FromSql` methods. This is a mechanical refactor — the SQL code moves, doesn't change
  - [ ] 1.5: Add new private `*FromIndex` methods that take the index and use `index.traverse(...)` to produce the same result shape
  - [ ] 1.6: Public API is unchanged in shape — callers that pass no index get the SQL path. AC 2 is satisfied
- [ ] **Task 2: Implement `entityNetworkFromIndex`** (AC: 3, 5)
  - [ ] 2.1: Call `index.traverse(entityId, { maxDepth: options.maxDepth, direction: options.direction ?? 'both', relationTypes: options.relationTypes })` from Story 26.2
  - [ ] 2.2: Transform `TraversalResult.nodes` into the `EntityNetworkQuery` shape that the SQL path returns. This may require fetching entity properties (name, type, metadata) — the index only stores IDs and edges, not entity data. Use `db.prepare('SELECT * FROM entities WHERE id IN (...)').all(...)` to batch-fetch the properties for the traversed IDs
  - [ ] 2.3: Apply the `is_current = 1` filter for entities in application code (same `better-sqlite3` workaround pattern from Story 26.1 and Epic 25). Skip entities with `is_current = 0`
  - [ ] 2.4: Preserve the depth information from `TraversalResult` if the `EntityNetworkQuery` shape includes it. Check what the SQL path returns; match it exactly
  - [ ] 2.5: Unit test: call both `entityNetworkFromIndex` and `entityNetworkFromSql` with the same inputs on the 20-entity fixture, assert result parity (set-equal on entity IDs, same count, same depth buckets)
- [ ] **Task 3: Implement `degreeConnectionsFromIndex`** (AC: 3, 5)
  - [ ] 3.1: Call `index.traverse(entityId, { maxDepth: degree, direction: 'both' })` — need to traverse at least `degree` hops because the "Nth degree connections" are the nodes at exactly depth N
  - [ ] 3.2: Filter `TraversalResult.nodes` to `nodes.filter(n => n.depth === degree)` — only the exact-degree entities
  - [ ] 3.3: Apply pagination in application code: `const paginated = filtered.slice(options.offset, options.offset + options.limit)`
  - [ ] 3.4: Batch-fetch entity properties for the paginated IDs (same pattern as Task 2.2)
  - [ ] 3.5: Compute the total count as `filtered.length` (not the full traversal length) so the pagination metadata is correct
  - [ ] 3.6: Match the exact return shape of the SQL path — including the `NOT IN` exclusion semantics from Story 25.3 (Nth-degree excludes entities reachable at earlier depths). Because `traverse` uses BFS and records each entity at its shortest depth, `filter(n => n.depth === degree)` already excludes earlier-depth entities naturally
  - [ ] 3.7: Unit test parity against the SQL path on the shared fixture
- [ ] **Task 4: Implement `networkGraphFromIndex`** (AC: 3, 5)
  - [ ] 4.1: The SQL `networkGraph` returns all edges in the traversal, not just nodes. `TraversalResult` from Story 26.2 currently returns nodes with paths, not edge tuples. Reconstruct edges from the paths: for each node in the result, the edge to its parent is `path[path.length - 2] → path[path.length - 1]` (or skip if depth === 0)
  - [ ] 4.2: Fetch relation metadata for each reconstructed edge (from, to, type): `db.prepare('SELECT * FROM relations WHERE from_entity_id = ? AND to_entity_id = ? AND type = ? AND is_current = 1').get(...)`. Apply the `is_current` workaround
  - [ ] 4.3: Transform into the SQL path's return shape — check what `networkGraphFromSql` returns and match exactly
  - [ ] 4.4: **Known limitation**: the index path reconstructs edges from paths, so it may miss edges that aren't on any shortest-path chain. For typical "network graph" use (visualize my contact network), this is fine because the visualization only needs connected components, not every edge. But if the SQL path returns ALL edges in the induced subgraph, the index path must do the same — iterate `index.outgoing.get(nodeId)` for each node in the result to catch non-shortest edges. Pick the approach that matches the SQL path's actual output; the unit test (Task 4.5) enforces parity
  - [ ] 4.5: Unit test parity on the shared fixture
- [ ] **Task 5: Implement `degreeStatsFromIndex`** (AC: 3, 5)
  - [ ] 5.1: Call `index.traverse(entityId, { maxDepth: 3, direction: 'both' })` — one traversal covers all three degrees
  - [ ] 5.2: Count nodes at each depth: `degree1 = nodes.filter(n => n.depth === 1).length`, same for degree 2 and 3
  - [ ] 5.3: Return `{ degree1, degree2, degree3 }` matching the existing `ConnectionDegreeStats` type from Story 25.4
  - [ ] 5.4: This is the biggest win over SQL: one traversal vs three independent recursive CTE queries. Story 25.4 risk #1 warned about this; 26.4 resolves it
  - [ ] 5.5: Unit test parity against `degreeStatsFromSql` on the shared fixture
- [ ] **Task 6: Wire `NetworkSearchService` and `RelationshipNetworkService` to create and maintain the index** (AC: 6, 7, 10)
  - [ ] 6.1: In `NetworkSearchService` constructor (or the init hook — match the service's existing pattern), add a private field `private graphIndex: InMemoryGraphIndex | null = null;` and `private indexUnsubscribe: (() => void) | null = null;`
  - [ ] 6.2: In an async init method (the service may already have one; add one if not), build the index: `try { this.graphIndex = await InMemoryGraphIndex.build(this.db!); this.indexUnsubscribe = this.graphIndex.subscribeToEvents(relationshipEmitter); } catch (err) { logger.warn({ op: 'NetworkSearchService.buildIndex', error: String(err), message: 'Graph index build failed; falling back to SQL path' }); this.graphIndex = null; }`
  - [ ] 6.3: The `relationshipEmitter` must be obtained from the shared `RelationshipCRUDService` instance. If that instance is injected into the service, get the emitter via `crudService.getEventEmitter()` (Story 26.3 reference: `RelationshipCRUDService.getEventEmitter()` at line 77). If the two services (NetworkSearch and RelationshipNetwork) share one CRUD instance, they share one emitter — which means they can share one index (AC 6's optimization)
  - [ ] 6.4: Update every `GraphRecipes.*` call site in `NetworkSearchService` (from Story 25.4's migration) to pass `this.graphIndex` as the final argument
  - [ ] 6.5: Repeat for `RelationshipNetworkService` — if it shares the same `RelationshipCRUDService` as `NetworkSearchService`, refactor so the index is owned by one service and the other gets a reference. If they don't share, each gets its own (doubles memory but avoids coupling). Document the decision in the PR description
  - [ ] 6.6: Add a shutdown/dispose method to both services: `dispose() { if (this.indexUnsubscribe) this.indexUnsubscribe(); this.graphIndex = null; }`. Call it from the existing service lifecycle hooks if they exist
  - [ ] 6.7: Graceful degradation test: mock `InMemoryGraphIndex.build` to throw, assert the service continues to function via the SQL path (no crash, no missing methods)
- [ ] **Task 7: Comparison test — index vs SQL path produces equivalent results** (AC: 5)
  - [ ] 7.1: Create `tests/unit/services/kg/graph/GraphRecipes.integration.test.ts`
  - [ ] 7.2: Add `vi.unmock('better-sqlite3'); vi.unmock('better-sqlite3-multiple-ciphers');`
  - [ ] 7.3: Set up the shared 20-entity fixture (reuse the helper from Stories 25.2 and 26.2)
  - [ ] 7.4: Build an `InMemoryGraphIndex` from the fixture
  - [ ] 7.5: For each recipe method, call it twice: once with `index`, once with `null`. Assert the results are set-equal (entity IDs match, counts match, depth buckets match). Use the `serializeForComparison` helper pattern — don't `toEqual` directly because `path` fields may differ
  - [ ] 7.6: Do this for at least three entity scenarios: a hub entity (high connectivity), a leaf entity (low connectivity), an isolated entity (no relations)
  - [ ] 7.7: Test all three directions for `entityNetwork` and `networkGraph`
  - [ ] 7.8: Test pagination for `degreeConnections`: compare page 1 of each path, assert same rows
- [ ] **Task 8: Service-level integration tests** (AC: 2, 6, 7)
  - [ ] 8.1: Existing integration tests for `NetworkSearchService` and `RelationshipNetworkService` must pass **without modification**. This is the non-breaking contract (AC 2)
  - [ ] 8.2: If any test fails because of the index wiring, the failure indicates either: (a) a bug in the index path (fix the recipe), (b) a bug in the service wiring (fix the service), or (c) a test that was coupled to the SQL path's exact behavior (rare, but possible — flag to the reviewer rather than modify the test silently)
  - [ ] 8.3: Add one new integration test: `test('GraphRecipes uses index when available')` — create a service with the index wired, call a recipe, verify via a spy that `index.traverse` was called (and `db.prepare` for graph CTEs was NOT called)
  - [ ] 8.4: Add one new integration test: `test('GraphRecipes falls back to SQL when index build fails')` — mock `InMemoryGraphIndex.build` to throw, instantiate the service, call a recipe, verify the result is correct (matches the SQL path's output) and no crash
- [ ] **Task 9: Benchmark — >10x speedup verification** (AC: 8, 9)
  - [ ] 9.1: Extend `tests/benchmarks/graph-queries.benchmark.ts` with a new `index_accelerated_measurements` section
  - [ ] 9.2: Build the 100K/500K fixture, build an `InMemoryGraphIndex` from it
  - [ ] 9.3: For each of the 10 Query Matrix entries from Story 25.1, run the recipe twice: once with the index, once with `null`. Measure P95 for both paths
  - [ ] 9.4: For depth-3 queries (the ones where the speedup should be most dramatic), assert `index_path_p95 <= sql_path_p95 / 10`. Fail if the ratio is less than 10x
  - [ ] 9.5: For depth-1 queries, do NOT require 10x — at depth 1 the CTE overhead is small and the speedup may be modest. Assert only that `index_path_p95 <= sql_path_p95` (no regression)
  - [ ] 9.6: Separately verify the SQL fallback path has not regressed: compare `sql_path_p95` against the Story 25.4 `post_migration_measurements.p95` with the ±5% rule (AC 9)
  - [ ] 9.7: Update `tests/benchmarks/graph-baseline.json` with the new `index_accelerated_measurements` section
  - [ ] 9.8: Manual inspection: print the speedup ratio per query to stdout during benchmark run. A dev reading the benchmark output should see at a glance "degree3_count: 250ms → 1.2ms = 208x" or similar
- [ ] **Task 10: Typecheck, lint, full test suite** (AC: 1, 4)
  - [ ] 10.1: `npm run typecheck` — zero errors
  - [ ] 10.2: `npm run lint -- --max-warnings=0` — zero warnings
  - [ ] 10.3: `npm run test:unit` — all pass
  - [ ] 10.4: `npm run test:integration` — all pass. This is the AC 4 gate — no modification of existing tests allowed
  - [ ] 10.5: `npm run test:benchmark` — all pass including the new speedup assertions

## Dev Notes

### Why `GraphRecipes` stays stateless and services own the index

Alternative designs considered:

1. **`GraphRecipes` owns the index as a static field.** Rejected because it's global mutable state, hard to test, and couples recipes to a specific index lifecycle. Services might want separate indexes for separate databases (e.g., test fixtures)
2. **Singleton `GraphIndexManager` that recipes pull from.** Adds a class for no real value; recipes still depend on lifecycle, just indirectly
3. **`GraphRecipes` stays stateless; services pass the index as a parameter.** Chosen. Clean separation: recipes are pure functions of `(db, args, optional index)`. Services own lifecycle. Testing is trivial — pass `null` for SQL-only tests, pass a real index for integration tests

This matches the "recipes are a namespace, not an object" decision from Story 25.4.

### The four recipe methods are NOT equally easy to port

- **`degreeStats`**: Trivial port. One traversal → filter by depth → count. This is where the biggest speedup lives (Story 25.4 risk #1) and the work is smallest
- **`degreeConnections`**: Straightforward. Traverse + filter + paginate + fetch properties
- **`entityNetwork`**: Medium. Need to batch-fetch entity properties for the traversed IDs and match the SQL path's return shape exactly
- **`networkGraph`**: Hardest. The SQL path returns edges, not just nodes. `TraversalResult` stores paths, so edges can be reconstructed from adjacent path entries, but edges not on any shortest path may be missed. Task 4.4 documents the limitation and the fix (iterate `index.outgoing` directly for each result node)

Spend the most review time on `networkGraph`. The other three are mechanical.

### Single index instance across services

`NetworkSearchService` and `RelationshipNetworkService` both consume the graph layer. If they construct separate `InMemoryGraphIndex` instances, that's 2× the memory (20MB × 2 = 40MB for a 100K-entity database). Not catastrophic, but wasteful.

**Preferred pattern**: one service owns the index, the other receives a reference. Concretely:

```typescript
// In app initialization:
const crudService = new RelationshipCRUDService(...);
const emitter = crudService.getEventEmitter();
const index = await InMemoryGraphIndex.build(db);
index.subscribeToEvents(emitter);

const networkSearchService = new NetworkSearchService(db, crudService, index);
const relationshipNetworkService = new RelationshipNetworkService(db, crudService, index);
```

Both services receive the same index reference. One emitter, one index, drift-free. If the services are constructed through a factory or DI container, plumb the index through the container.

**If that's a bigger refactor than Story 26.4's scope allows**, fall back to each service building its own. Flag it in the PR description as follow-up work. The correctness of Story 26.4 does not depend on sharing; performance does.

### Graceful degradation is load-bearing

Task 6.2 wraps `InMemoryGraphIndex.build` in a try/catch. Build can fail because:

- Database connection not yet established
- Insufficient memory (unlikely on desktops, but possible on constrained environments)
- Schema migration in progress
- Encryption key not yet loaded (SQLite-multiple-ciphers)

Without the try/catch, a build failure takes the whole service down. With it, the service logs a warning and keeps serving requests via SQL — slower, but correct. AC 7 requires this.

**Do not retry the build automatically.** If it fails, it stays failed until the service restarts or a manual `rebuild(db)` call succeeds. Auto-retry is a foot-gun for startup-time races.

### Source tree components to touch

**Modify:**

- `src/services/kg/graph/GraphRecipes.ts` (from Story 25.4) — add `index?` parameter to each method, extract `*FromSql` privates, add `*FromIndex` privates
- `src/services/kg/search/NetworkSearchService.ts` (from Story 25.4) — add index lifecycle (build, subscribe, pass to recipes, dispose)
- `src/services/kg/relationship/RelationshipNetworkService.ts` (from Story 25.4) — same
- `tests/benchmarks/graph-queries.benchmark.ts` — add `index_accelerated_measurements` section
- `tests/benchmarks/graph-baseline.json` — add matching section

**Create:**

- `tests/unit/services/kg/graph/GraphRecipes.integration.test.ts` — comparison tests for index vs SQL paths
- `tests/integration/services/kg/graph/graph-recipes-index-integration.test.ts` (or similar, matching the existing integration test directory) — service-level graceful-degradation tests

**Read only (reference, do not modify):**

- `src/services/kg/graph/InMemoryGraphIndex.ts` (from Stories 26.1–26.3) — the index class
- `src/services/kg/events/RelationshipEventEmitter.ts` — the event emitter
- `src/services/kg/relationship/RelationshipCRUDService.ts` line 77 — `getEventEmitter()` accessor

**Must NOT touch:**

- Any existing test file — AC 4 and AC 2 require the Epic 25 test suite to pass unmodified
- `CTEBuilder.ts` or `GraphQuery.ts` — the SQL path is through those, unchanged

### Architecture constraints

- **Stateless recipes.** `GraphRecipes` has no instance state. Index is always passed as a parameter
- **Additive API.** Existing call sites work without modification (AC 2)
- **Single branch per method.** `if (index) { /* index path */ } else { /* SQL path */ }`. Do NOT introduce middle paths, hybrid modes, or cache layers in Story 26.4
- **Services own the index.** Not `GraphRecipes`, not a global singleton. The service constructs, subscribes, and disposes
- **Fallback is silent but logged.** Users see degraded performance; logs show the warning. No UI-visible "degraded mode" indicator in this story
- **No index-level metrics.** Story 25.5 added instrumentation for query latency. Don't add parallel instrumentation for the index in this story — it's scope creep. If the index speedup warrants visibility, add a separate story

### Previous story intelligence

**From Stories 26.1–26.3:**

- Adjacency structure: `Map<string, Array<{neighborId, relationType}>>`
- Index is single-threaded safe on Electron main process
- Event subscription pattern: `subscribeToEvents(emitter)` returns an unsubscribe function
- `rebuild(db)` is the safety valve for drift

**From Story 25.4:**

- `GraphRecipes` is a static class, methods take `(db, args)`
- `NetworkSearchService` and `RelationshipNetworkService` were migrated to call `GraphRecipes.*`
- `degreeStats` is the biggest perf win — flagged as risk #1 in 25.4

**From Epic 25 generally:**

- SQLite global mock trap: `vi.unmock` required
- Benchmark JSON is additive
- `bmad` cspell false positive
- `is_current` bug — application-level filtering
- Shared 20-entity test fixture

### Testing standards

- **Unit tests:** `GraphRecipes.integration.test.ts` runs both paths on the 20-entity fixture and asserts equivalence
- **Service integration tests:** Exercise the service constructor and verify the graceful-degradation behavior
- **Benchmark test:** Extended in the existing file, runs via `npm run test:benchmark` only
- **Non-modification of existing tests:** AC 2 and AC 4. Any test that breaks is a real breakage, not a test-to-update
- **Speedup ratio assertion:** Task 9.4. This is a strict gate — if the index path is less than 10× faster than SQL for depth-3, something is wrong (likely: index-path code is doing more work than necessary, maybe re-fetching from DB)

### Dependencies

- **Hard dependency on Story 25.4:** `GraphRecipes` must exist with the four methods, services already migrated
- **Hard dependency on Story 26.1:** `InMemoryGraphIndex` must exist with `build`, `getNeighbors`, `getMemoryUsage`
- **Hard dependency on Story 26.2:** `traverse()` must exist
- **Hard dependency on Story 26.3:** `subscribeToEvents()` must exist, incremental updates must work
- **No dependency on Story 25.5:** instrumentation is orthogonal; doesn't affect correctness
- **Last story in Epic 26:** when this merges, Epic 26 is done

### Risks and gotchas

1. **`networkGraph` edge reconstruction is subtle.** Task 4.4 covers this. If the SQL path returns ALL edges in the induced subgraph (including non-shortest), the index path must iterate `outgoing` maps for each result node, not just use paths. Read `networkGraphFromSql` carefully before writing the index path
2. **Entity properties must be fetched from the DB.** The index stores only IDs and edge metadata, not entity `name`, `type`, `metadata`. For `entityNetwork` and `networkGraph`, the index path must batch-fetch entities after traversal. Use `IN (?, ?, ...)` with parameter-list construction, not individual SELECTs in a loop (would be slower than the SQL path and negate the win)
3. **The `is_current` filter applies to the entity fetch too.** The index already filters `is_current = 0` relations from Story 26.1, but the entity fetch in Task 2.2 must also filter soft-deleted entities. Apply the application-level filter workaround
4. **Services sharing one index requires careful construction order.** If the DI container or factory constructs `NetworkSearchService` before `RelationshipCRUDService`, the emitter isn't available yet. Task 6.2 handles this by catching the build error, but the intended design is that `RelationshipCRUDService` is constructed first, then its emitter is passed to services that need it. Document the required order if there's ambiguity
5. **Benchmark speedup ratio may vary by query.** `degreeStats` depth-3 should see 100× or more (Story 25.4 risk #1 estimated 50-100× on the 10K fixture). `entityNetwork` depth-1 might see only 2-3× because SQL is already fast for single-hop. Task 9.5 relaxes the assertion for depth-1. If depth-3 degree stats doesn't hit 10×, something is wrong — likely the index path is doing unnecessary DB lookups or the traversal is not actually using the index
6. **Graceful degradation can mask bugs.** If the index build fails silently and the warn log is buried in verbose output, the dev might think the index is working when it's not. Task 9.3's explicit spy (verify `index.traverse` was called, `db.prepare` for CTEs was NOT) catches this
7. **Two services, two indexes** is acceptable but suboptimal. If the shared-index refactor is out of scope for Story 26.4, do the simpler "each service builds its own" and flag as follow-up. Don't leave the story in an incomplete state trying to wire up a complex DI change
8. **Event subscription leak on shutdown.** Task 6.6 requires a dispose method. If Electron doesn't call it during app shutdown (or the service isn't owned by a lifecycle manager), the subscription leaks memory on hot reload in dev mode. Acceptable for production (app exits, everything's freed) but annoying in dev. Add the dispose method even if nothing currently calls it — Story 26.4 completes the API; future lifecycle work wires it up
9. **`InMemoryGraphIndex.build` is async but services' existing init may be sync.** If the service constructor is sync and the build is async, you need an async init method. Story 26.1's `build(db)` is async because the DB query is async. Don't convert it to sync — use an init method on the service and document the async initialization

### References

- Epic 26 specification: [`_bmad-output/planning-artifacts/epics/epic-26-instant-graph-navigation.md`](../planning-artifacts/epics/epic-26-instant-graph-navigation.md#epic-26-instant-graph-navigation), lines 4182–4205 (Story 26.4 ACs)
- Previous stories (hard dependencies):
  - [`25-4-graphrecipes-drop-in-replacements.md`](./25-4-graphrecipes-drop-in-replacements.md)
  - [`26-1-in-memory-adjacency-list-build-and-populate.md`](./26-1-in-memory-adjacency-list-build-and-populate.md)
  - [`26-2-multi-hop-traversal-on-in-memory-index.md`](./26-2-multi-hop-traversal-on-in-memory-index.md)
  - [`26-3-incremental-index-updates.md`](./26-3-incremental-index-updates.md)
- Event emitter reference: [`src/services/kg/events/RelationshipEventEmitter.ts`](../../src/services/kg/events/RelationshipEventEmitter.ts)
- Emitter accessor: [`src/services/kg/relationship/RelationshipCRUDService.ts:77`](../../src/services/kg/relationship/RelationshipCRUDService.ts) — `getEventEmitter()`
- Services to wire: [`NetworkSearchService.ts`](../../src/services/kg/search/NetworkSearchService.ts), [`RelationshipNetworkService.ts`](../../src/services/kg/relationship/RelationshipNetworkService.ts)
- Benchmark: [`tests/benchmarks/graph-queries.benchmark.ts`](../../tests/benchmarks/graph-queries.benchmark.ts)

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (1M context)

### Debug Log References

_(populated by dev agent during implementation)_

### Completion Notes List

_(populated by dev agent during implementation)_

### File List

_(populated by dev agent during implementation)_
