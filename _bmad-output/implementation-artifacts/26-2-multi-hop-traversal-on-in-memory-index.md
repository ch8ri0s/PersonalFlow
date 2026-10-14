# Story 26.2: Multi-Hop Traversal on In-Memory Index

Status: ready-for-dev

## Story

As a **user exploring my contact network**,
I want multi-hop graph traversals (2–3 degrees) to respond instantly,
so that navigating relationships feels interactive instead of sluggish.

**Epic context:** Story 26.1 built the `InMemoryGraphIndex` with build + `getNeighbors` only. Story 26.2 adds the traversal engine on top — breadth-first search with cycle detection, relation-type filtering, depth tracking, and path reconstruction. This is the piece that delivers Epic 26's "microsecond multi-hop traversal" promise. Story 26.3 makes it stay fresh via incremental updates; 26.4 wires it into `GraphRecipes`. Story 26.2 is pure algorithm work — no integration yet.

**Audience:** Functionally user-visible (interactive feel), but the work itself is internal. No UI changes.

## Acceptance Criteria

1. **Method added** to `InMemoryGraphIndex` (from Story 26.1): `traverse(entityId: string, options: TraverseOptions): TraversalResult`.
2. **`TraverseOptions` shape** (new type exported from `InMemoryGraphIndex.ts`):
   ```typescript
   interface TraverseOptions {
     maxDepth: number; // required, must be >= 1
     direction: 'incoming' | 'outgoing' | 'both'; // required
     relationTypes?: string[]; // optional; empty or omitted = all types
     maxResults?: number; // optional; defaults to Infinity
   }
   ```
3. **`TraversalResult` shape** (new type):
   ```typescript
   interface TraversalResult {
     nodes: Array<{
       entityId: string;
       depth: number; // 0 for the starting entity, up to maxDepth
       path: string[]; // entity IDs from start to this node, inclusive
     }>;
     truncated: boolean; // true if maxResults was hit before the BFS completed
   }
   ```
4. **BFS semantics**: the starting entity is always included at depth 0 with `path = [entityId]`. Each subsequent depth level is fully processed before descending. Results are returned in depth-ascending order; within the same depth, order matches `getNeighbors()` iteration order (deterministic from Story 26.1).
5. **Cycle detection** via a visited `Set<string>`. Each entity appears in `nodes` at most once, at the **shortest** depth it can be reached from the starting entity. Revisiting an entity at a deeper path does NOT produce a second entry.
6. **Relation type filter**: when `options.relationTypes` is a non-empty array, only edges whose relation type is in the filter are traversed. An empty array or omitted field means "all types, no filter."
7. **Requires richer adjacency structure**: Story 26.1 stored `Map<string, string[]>` (neighbor IDs only). This story extends it to `Map<string, Array<{ neighborId: string, relationType: string }>>` so relation-type filtering can happen during BFS. The extension is **additive** — `getNeighbors()` still returns `string[]` by extracting just `neighborId`, so Story 26.1's public API is unchanged.
8. **Performance**: `traverse(entityId, { maxDepth: 3, direction: 'both' })` completes in **< 1ms** on a 100,000-entity / 500,000-relation fixture. Verified via an extension of Story 26.1's benchmark.
9. **Result parity with SQLite CTE queries** from Epic 25: for the same entity and the same `{ maxDepth, direction }` options, `InMemoryGraphIndex.traverse()` returns the same set of entity IDs as `GraphRecipes.entityNetwork()` (from Story 25.4). Row-for-row set equality (comparing `nodes.map(n => n.entityId)` vs the SQL result's entity ID column), sorted for stable comparison. Tested on the shared 20-entity fixture.
10. **`maxResults` truncation**: when the BFS accumulates `maxResults` nodes, it terminates early, sets `truncated: true`, and returns what it has. No partial-depth entries — always terminate at a clean boundary (end of the current neighbor expansion).
11. **Unit tests** cover: single entity no neighbors (returns just the start node at depth 0), linear chain A→B→C with maxDepth 2, cycle A→B→A with maxDepth 5 (terminates at depth 1 for B, depth 0 for A, no infinite loop), relation type filter (two edge types, filter excludes one), all three directions on a small graph, maxResults truncation, maxDepth 0 edge case (returns just the start node), unknown entity ID (returns just that entity at depth 0 with empty `path[0] === entityId`).
12. **No mutation of the index during traversal**. `traverse()` is pure — reading from the maps only. A `const result = index.traverse(...)` followed by index inspection must show the index unchanged.

## Tasks / Subtasks

- [ ] **Task 1: Extend adjacency structure to carry relation type** (AC: 7)
  - [ ] 1.1: Change the private fields from `Map<string, string[]>` to `Map<string, Array<{ neighborId: string, relationType: string }>>` in both `outgoing` and `incoming`
  - [ ] 1.2: Update `build()` to include `type` in the SELECT list and store the richer tuple. Story 26.1's SELECT already should be `SELECT from_entity_id, to_entity_id, type, is_current FROM relations` — verify `type` is there; if not, add it
  - [ ] 1.3: Update `getNeighbors(entityId, direction)` to map the richer tuples back to `string[]` — extract `.neighborId` for each. Public API unchanged; existing Story 26.1 tests still pass
  - [ ] 1.4: Run Story 26.1's unit test suite — all must pass without modification. If any fails, the refactor broke the public API contract; fix the mapping in `getNeighbors`
  - [ ] 1.5: Update `getMemoryUsage()` to account for the new tuple size. Each tuple adds ~type-string-length bytes per edge. Re-run the benchmark test — 20MB budget may be tighter now. If it fails, that's a real signal; escalate before continuing
- [ ] **Task 2: Define `TraverseOptions` and `TraversalResult` types** (AC: 2, 3)
  - [ ] 2.1: Export both interfaces from `InMemoryGraphIndex.ts`. They are public API consumed by Stories 26.3 (consistency tests) and 26.4 (GraphRecipes integration)
  - [ ] 2.2: Validate `options.maxDepth >= 1` at the top of `traverse()` — throw a `RangeError` with a clear message if not. `maxDepth === 0` is allowed if the dev wants just the start node; special-case it separately
  - [ ] 2.3: Default `options.maxResults` to `Infinity` if undefined. Default `options.relationTypes` to `undefined` (meaning no filter)
- [ ] **Task 3: Implement BFS core** (AC: 1, 4, 5, 10, 12)
  - [ ] 3.1: Initialize: `const visited = new Set<string>([entityId])`, `const nodes: TraversalResult['nodes'] = [{ entityId, depth: 0, path: [entityId] }]`, `let truncated = false`
  - [ ] 3.2: Use a queue: `const queue: Array<{ id: string, depth: number, path: string[] }> = [{ id: entityId, depth: 0, path: [entityId] }]`
  - [ ] 3.3: BFS loop: `while (queue.length > 0 && nodes.length < maxResults)`, pop the front entry, skip if `depth >= maxDepth`, otherwise expand neighbors
  - [ ] 3.4: For each neighbor, skip if already in `visited`. Otherwise add to visited, push `{ entityId: neighborId, depth: depth + 1, path: [...parentPath, neighborId] }` to `nodes`, enqueue `{ id: neighborId, depth: depth + 1, path: [...parentPath, neighborId] }`
  - [ ] 3.5: After each neighbor addition, check `nodes.length >= maxResults`. If hit, set `truncated = true` and break out of the BFS loop cleanly — don't leave the queue in an inconsistent state, don't return from deep inside a nested loop without setting the flag
  - [ ] 3.6: Use `Array.shift()` for the queue dequeue. At Epic 26's scale (3 hops, <1000 neighbors per hop typically), a real deque isn't needed. If the benchmark shows shift as a bottleneck, swap to an index-based dequeue later — but not preemptively
- [ ] **Task 4: Direction handling in BFS** (AC: 4)
  - [ ] 4.1: Inside the BFS expansion, fetch neighbors based on `options.direction`. Do NOT reuse `getNeighbors()` — it returns `string[]` (deduped for 'both'), losing the relation type and giving wrong results for filtering. Go directly to the underlying `outgoing`/`incoming` maps
  - [ ] 4.2: For `'outgoing'`: iterate `this.outgoing.get(currentId) ?? []`
  - [ ] 4.3: For `'incoming'`: iterate `this.incoming.get(currentId) ?? []`
  - [ ] 4.4: For `'both'`: iterate outgoing first, then incoming. Deduplication is handled by the `visited` set — no explicit dedup needed here
- [ ] **Task 5: Relation type filter** (AC: 6)
  - [ ] 5.1: If `options.relationTypes` is a non-empty array, construct a `Set` from it ONCE at the top of `traverse()` (not per-neighbor — Set construction in a loop is a common perf regression)
  - [ ] 5.2: In the neighbor expansion (Task 4), skip any tuple where `!relationTypeSet.has(tuple.relationType)`
  - [ ] 5.3: Empty array `[]` or undefined means no filter — the Set is undefined and the check is skipped
  - [ ] 5.4: Edge case: if `relationTypes: ['nonexistent_type']`, the result is just the starting entity at depth 0 (no neighbors match the filter). Add a unit test for this
- [ ] **Task 6: Edge cases** (AC: 4, 11)
  - [ ] 6.1: `maxDepth === 0`: return `{ nodes: [{ entityId, depth: 0, path: [entityId] }], truncated: false }`. No BFS loop. Special-case at the top of `traverse()`
  - [ ] 6.2: Unknown entity ID (not in either map): the BFS loop runs, expands no neighbors, returns just the start node. Do NOT throw. This matches the semantics of Story 26.1's `getNeighbors` on unknown entities
  - [ ] 6.3: `maxResults === 0` or negative: throw `RangeError`. A 0-result traversal makes no sense; callers should not call `traverse()` at all
  - [ ] 6.4: Cycle: A→B→A with maxDepth 5. Starts at A (depth 0, visited={A}), expands to B (depth 1, visited={A,B}, path=[A,B]), expands B's neighbors back to A — A is in visited, skipped. Queue drains. Returns `[{A,0,[A]},{B,1,[A,B]}]`, truncated=false
  - [ ] 6.5: Start entity has no relations: returns just `[{entityId, 0, [entityId]}]`. Used by Task 3.1's initialization, which already handles this correctly
- [ ] **Task 7: Unit tests** (AC: 11)
  - [ ] 7.1: Create `tests/unit/services/kg/graph/InMemoryGraphIndex.traverse.test.ts` (separate file from Story 26.1's build/getNeighbors tests, so the traversal suite is scannable)
  - [ ] 7.2: Add `vi.unmock('better-sqlite3'); vi.unmock('better-sqlite3-multiple-ciphers');` at the top
  - [ ] 7.3: Test 1 — single entity, no neighbors: `traverse(entityId, { maxDepth: 3, direction: 'both' })` returns `{ nodes: [{entityId, 0, [entityId]}], truncated: false }`
  - [ ] 7.4: Test 2 — linear chain A→B→C, maxDepth: 2: returns A at 0, B at 1, C at 2. Three nodes total. `paths` are `[A], [A,B], [A,B,C]`
  - [ ] 7.5: Test 3 — linear chain A→B→C→D, maxDepth: 2: returns only A, B, C (D is out of depth). Three nodes
  - [ ] 7.6: Test 4 — cycle A→B→A with maxDepth: 5: returns A at 0, B at 1. Two nodes. No infinite loop
  - [ ] 7.7: Test 5 — relation type filter: two edges A→B (type='works_at') and A→C (type='knows'), filter `['works_at']`. Returns A at 0, B at 1. C is excluded
  - [ ] 7.8: Test 6 — `direction: 'incoming'` on A→B: `traverse('B', { maxDepth: 1, direction: 'incoming' })` returns B at 0, A at 1. Proves reverse direction works
  - [ ] 7.9: Test 7 — `direction: 'both'` on cycle A⇌B: returns A at 0, B at 1. Bidirectional works; no duplicate entries from reciprocal edges (visited set handles it)
  - [ ] 7.10: Test 8 — `maxResults: 2` on a star graph (A connected to 10 leaves): returns A + first 2 leaves = 3 nodes, `truncated: true`
  - [ ] 7.11: Test 9 — `maxDepth: 0`: returns just the start node. `truncated: false`
  - [ ] 7.12: Test 10 — unknown entity ID: returns just that ID at depth 0, empty expansion
  - [ ] 7.13: Test 11 — `maxResults: 0` throws `RangeError`
  - [ ] 7.14: Test 12 — `relationTypes: ['nonexistent']`: returns just the start node (no matching edges)
  - [ ] 7.15: Test 13 — determinism: two successive `traverse` calls with identical arguments return deeply equal results (including same `nodes` ordering)
- [ ] **Task 8: Parity test against SQLite CTE queries** (AC: 9)
  - [ ] 8.1: Extend `tests/unit/services/kg/graph/InMemoryGraphIndex.traverse.test.ts` with a parity describe-block. Reuse the shared 20-entity fixture from Epic 25 (Story 25.2's tiny fixture helper) — do not create a new one
  - [ ] 8.2: For each of (`maxDepth: 1, 2, 3`) × (`direction: 'outgoing', 'incoming', 'both'`) = 9 cases:
    - Build an `InMemoryGraphIndex` from the fixture
    - Call `index.traverse(entityId, { maxDepth, direction })`
    - Call `GraphRecipes.entityNetwork(db, entityId, { maxDepth, direction })` (from Story 25.4)
    - Extract entity IDs from both results, sort both arrays
    - Assert set equality
  - [ ] 8.3: Parity tolerance: the SQLite CTE may return entities via paths the in-memory BFS doesn't consider "shortest" (depending on SQL execution order). The result **set** must be equal; the depth assignment per entity may differ on pathological graphs. For the shared fixture, assert set equality only — not depth equality. Document this acceptable divergence in a comment in the test
  - [ ] 8.4: Picked one hub entity and one leaf entity from the fixture for the parity pairs
- [ ] **Task 9: Benchmark — traversal latency on 100K fixture** (AC: 8)
  - [ ] 9.1: Extend `tests/benchmarks/in-memory-graph-index.benchmark.ts` (created in Story 26.1) with a `traverse_measurements` section
  - [ ] 9.2: Build the index on the 100K/500K fixture once (inherit from 26.1's build phase — do not re-seed)
  - [ ] 9.3: For each of (`maxDepth: 1, 2, 3`) × (`direction: 'both'`) = 3 cases, pick one hub entity and one leaf entity. Run `index.traverse()` 100 times with 5 warm-up iterations (same protocol as Story 25.1). Compute P50, P95
  - [ ] 9.4: Assert each P95 < 1ms (1.0 in milliseconds)
  - [ ] 9.5: Add the results to `tests/benchmarks/graph-baseline.json` under a new subkey `in_memory_index_traverse` (sibling to Story 26.1's `in_memory_index_build`)
  - [ ] 9.6: If the hub-entity depth-3 case exceeds 1ms, escalate — don't merge. Likely causes: Array.shift as O(n) dequeue, relation type Set constructed per neighbor, path array spread-copying on every push
- [ ] **Task 10: Typecheck, lint, tests** (AC: 1)
  - [ ] 10.1: `npm run typecheck` — zero errors
  - [ ] 10.2: `npm run lint -- --max-warnings=0` — zero warnings
  - [ ] 10.3: `npm run test:unit` — all pass. Story 26.1's tests must still pass (Task 1.4)
  - [ ] 10.4: `npm run test:benchmark` — runs the new traverse benchmark and the Story 26.1 build benchmark. All pass

## Dev Notes

### Why BFS and not DFS

BFS guarantees that each entity is discovered at its **shortest** path from the start — which is the semantically correct "depth" for graph degree queries. DFS would return the first path found, which may be longer than necessary. The `visited` set would still prevent infinite loops under DFS, but the `depth` field would be misleading.

This matters for AC #9 (parity with SQLite CTE queries). SQL recursive CTEs effectively do a BFS too (each recursion level = one depth). BFS-on-adjacency-list is the right algorithm for parity.

### Why we cannot reuse `getNeighbors` in the BFS

Story 26.1's `getNeighbors(entityId, direction)` returns `string[]` and deduplicates for `'both'`. That's the right API for external consumers. But inside `traverse`:

- We need the relation type per edge (for filtering) — `getNeighbors` strips it
- We need direction-specific iteration (outgoing first, then incoming for `'both'`) so the visited-set dedup handles reciprocal edges correctly
- We want to avoid the array copy that Task 3.1 of Story 26.1 added for safety

Go directly to `this.outgoing.get(id)` and `this.incoming.get(id)` in the BFS loop. Task 4.1 states this explicitly.

### Why `path` is an array, not a linked list

Task 3.4 pushes `[...parentPath, neighborId]` into each queue entry. This is O(depth) per push, not O(1). At Epic 26's scale (maxDepth 3), that's 3 copies of a small array per node — negligible.

A linked list would give O(1) push but requires O(depth) reconstruction to return the path as an array in `TraversalResult.nodes`. The spread approach pushes the cost to traversal time (which is fine at Epic 26 scale) rather than result-assembly time.

If Task 9.4's benchmark fails because of path-copying overhead, switch to storing parent pointers and reconstructing paths only at the end. But measure first.

### Source tree components to touch

**Modify:**

- `src/services/kg/graph/InMemoryGraphIndex.ts` (from Story 26.1) — extend adjacency structure, add `traverse()`, add type exports
- `src/services/kg/graph/index.ts` — re-export `TraverseOptions` and `TraversalResult`

**Create:**

- `tests/unit/services/kg/graph/InMemoryGraphIndex.traverse.test.ts` — traversal unit tests + parity tests

**Extend:**

- `tests/benchmarks/in-memory-graph-index.benchmark.ts` (from Story 26.1) — add `traverse_measurements` section
- `tests/benchmarks/graph-baseline.json` — add `in_memory_index_traverse` subkey

**Must NOT touch:**

- Story 26.1's `getNeighbors` public API — it still returns `string[]`. Task 1.3 maintains backward compatibility
- Any file in Epic 25's L1/L2/L3 layers — Story 26.4 integrates, not this story
- `RelationshipNetworkService.ts` or `NetworkSearchService.ts` — integration is 26.4

### Architecture constraints

- **Pure function semantics.** `traverse()` reads the index and returns a result. It does NOT modify any state. No caching, no memoization. If parity or perf demand memoization later, it belongs to Story 26.4's integration layer
- **No async.** `traverse()` is synchronous. It operates on in-memory data; there's nothing to await. Keeping it sync simplifies Epic 26.4's integration because `GraphRecipes` methods are also synchronous for the in-memory path
- **Public API expansion is minimal.** Only `traverse()`, `TraverseOptions`, `TraversalResult` are added. Story 26.1's API remains intact
- **No premature optimization.** Use `Array.shift()`, use `[...path, next]`, use `new Set(relationTypes)` once at the top. Measure. Only optimize if the benchmark (Task 9) fails

### Previous story intelligence

**From Story 26.1:**

- The adjacency structure is two separate maps (`outgoing`, `incoming`), not a combined one
- The `is_current` bug means you must filter in application code — but 26.1 already handled that in `build()`. 26.2 doesn't touch the build path; it consumes the already-filtered maps
- 100K/500K fixture is slow to seed (~10 min). Don't re-seed per test; reuse between build and traverse benchmarks in the same run

**From Epic 25:**

- SQLite global mock trap: `vi.unmock('better-sqlite3'); vi.unmock('better-sqlite3-multiple-ciphers');` at the top of tests needing real SQLite
- Deterministic seed from Story 25.1 → the parity test in Task 8 uses the same shared 20-entity fixture from Story 25.2
- `bmad` cspell false positive — ignore
- Benchmark JSON is additive: add new keys, never overwrite existing ones
- Layer boundaries: `InMemoryGraphIndex` is a sibling to Epic 25's L1 (`CTEBuilder`), not a replacement. Stories 26.4 makes the bridge

### Testing standards

- **Unit tests:** `tests/unit/services/kg/graph/InMemoryGraphIndex.traverse.test.ts`. Real SQLite via `vi.unmock`. In-memory DB with tiny fixtures (2–20 entities) for correctness tests
- **Parity tests:** Same file, separate describe block. Shared 20-entity fixture from Epic 25
- **Benchmark:** Extended in the existing Story 26.1 benchmark file. Runs via `npm run test:benchmark` only
- **No absolute-timing assertions** except in the benchmark file. Unit tests cover correctness; benchmarks cover performance
- **Deep equality for `TraversalResult`:** use `expect(result).toEqual(expected)`. The `path` array ordering is deterministic so deep equality works

### Dependencies

- **Hard dependency on Story 26.1:** `InMemoryGraphIndex` must exist. 26.2 extends it in-place; it's not a separate class
- **Soft dependency on Story 25.4:** the parity test in Task 8 calls `GraphRecipes.entityNetwork()`. If 25.4 isn't merged, use `buildEntityNetworkQuery` directly — it's still in the codebase until 25.4 deletes it
- **Soft dependency on Story 25.1:** the benchmark uses the 100K fixture seeder pattern. If 25.1 hasn't extended the seeder to 100K yet, do it as part of this story (small task)
- **Story 26.3 depends on this:** incremental updates work on the richer adjacency structure added in Task 1
- **Story 26.4 depends on this:** GraphRecipes integration calls `traverse()`

### Risks and gotchas

1. **Adjacency structure refactor breaks Story 26.1 tests.** Task 1.4 mitigates by running the existing test suite. If a test fails, `getNeighbors`'s mapping is wrong — fix the `.map(t => t.neighborId)` call, not the tests
2. **Relation type Set constructed per neighbor = perf killer.** Task 5.1 requires constructing the Set ONCE at the top of `traverse()`. Forgetting this turns a `Set.has()` O(1) check into a `.includes()` that's O(n) on every edge. Risk #5 from Story 25.3 is the same pattern — it's a repeat offender in graph traversal code
3. **`Array.shift()` is O(n) on JavaScript arrays.** At maxDepth 3 with ~500 nodes in the queue at peak, this is ~500 × 500 = 250K operations per traverse — probably fine. At maxDepth 5 or higher it becomes a bottleneck. Task 3.6 acknowledges this; Task 9.6 catches it if the benchmark fails
4. **`visited` set insertion order.** The `Set<string>` preserves insertion order, but we don't rely on that — we just check membership. The ordering of `nodes` in the result comes from the BFS expansion order, which is determined by the queue, which is FIFO. Both are stable for the same input
5. **Path arrays cost memory.** At 500K reachable entities each with a depth-3 path of ~3 strings × 36 chars × 2 bytes = ~216 bytes per path + array overhead. 500K × 216 = 108MB. **This explodes the 20MB budget from Story 26.1.** But note: the 20MB budget is for the index, not the traversal result. `TraversalResult.nodes` is a transient return value — it's allocated per call and GC'd after the caller is done. The 20MB budget does not apply to traversal results
6. **`maxResults` truncation correctness.** Task 3.5 explicitly sets the flag before breaking. A subtle bug is to `return { nodes, truncated: true }` from inside the inner loop without accounting for remaining queue entries — the `nodes` array will be correct but callers might be confused if they expect `truncated: false` when the BFS happens to terminate exactly at the limit. Define: `truncated === true` iff `nodes.length === maxResults` AND the queue is non-empty when we stop. Test this explicitly
7. **Parity with SQLite may diverge on pathological graphs.** A graph with multiple shortest paths (A→B via C and A→B via D, both 2 hops) will have B at depth 2 in both, but the `path` field will differ because BFS picks the first-expanded. SQLite CTEs may pick a different one. AC #9 covers this: assert set equality of entity IDs, not path equality. Task 8.3 documents the acceptable divergence
8. **Start-entity-with-no-neighbors vs unknown-entity.** Both return just the start node. The difference is cosmetic — one is a real entity with zero edges, the other is a nonexistent ID. `traverse` returns the same shape for both. This is correct per AC #11 but could confuse callers expecting an error for unknown IDs. 26.4's integration layer can decide whether to validate; 26.2 does not

### References

- Epic 26 specification: [`_bmad-output/planning-artifacts/epics/epic-26-instant-graph-navigation.md`](../planning-artifacts/epics/epic-26-instant-graph-navigation.md#epic-26-instant-graph-navigation), lines 4131–4153 (Story 26.2 ACs)
- Previous story (hard dependency): [`26-1-in-memory-adjacency-list-build-and-populate.md`](./26-1-in-memory-adjacency-list-build-and-populate.md)
- Parity reference (for Task 8): [`25-4-graphrecipes-drop-in-replacements.md`](./25-4-graphrecipes-drop-in-replacements.md) and `GraphRecipes.entityNetwork()`
- Shared 20-entity fixture: from Story 25.2's test setup helper
- Benchmark file to extend: [`tests/benchmarks/in-memory-graph-index.benchmark.ts`](../../tests/benchmarks/in-memory-graph-index.benchmark.ts) (from Story 26.1)
- Baseline JSON: [`tests/benchmarks/graph-baseline.json`](../../tests/benchmarks/graph-baseline.json)

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (1M context)

### Debug Log References

_(populated by dev agent during implementation)_

### Completion Notes List

_(populated by dev agent during implementation)_

### File List

_(populated by dev agent during implementation)_
