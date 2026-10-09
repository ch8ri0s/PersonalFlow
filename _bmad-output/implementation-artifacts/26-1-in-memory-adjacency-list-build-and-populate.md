# Story 26.1: In-Memory Adjacency List — Build & Populate

Status: ready-for-dev

## Story

As a **developer**,
I want an `InMemoryGraphIndex` class that builds an adjacency list from the SQLite `relations` table on initialization,
so that neighbor lookups are O(1) instead of requiring a database query — setting up the infrastructure that Stories 26.2 (multi-hop traversal), 26.3 (incremental updates), and 26.4 (GraphRecipes integration) build on.

**Epic context:** Epic 26 targets sub-millisecond multi-hop traversals by building an in-memory adjacency list index scoped from Epic 25's baseline data. Story 26.1 is the foundation — **just the build step**. No traversal, no incremental updates, no integration. Those are 26.2, 26.3, 26.4 respectively.

**Audience:** Developer / maintainer. Not user-visible.

## Acceptance Criteria

1. **File created** at `src/services/kg/graph/InMemoryGraphIndex.ts` with EUPL-1.2 SPDX header, TypeScript strict mode clean.
2. **Class API exposes exactly** these public methods: `static build(db: DatabaseService): Promise<InMemoryGraphIndex>`, `getNeighbors(entityId: string, direction: 'incoming' | 'outgoing' | 'both'): string[]`, `getMemoryUsage(): number`, `getEntityCount(): number`, `getRelationCount(): number`. No `traverse()`, no `addRelation()`, no `rebuild()` — those belong to Stories 26.2 and 26.3.
3. **Build populates the adjacency list** from all `is_current = 1` relations in the `relations` table. Must use the application-level filtering workaround (see Dev Notes — `better-sqlite3` has a known bug with `is_current` in WHERE clauses).
4. **Soft-deleted relations are excluded.** Test with a fixture containing a mix of `is_current = 1` and `is_current = 0` relations and assert only active ones appear in the adjacency list.
5. **`getNeighbors` returns in O(1)** for any of the three directions. For `'both'`, return the union (deduplicated) of incoming and outgoing neighbors. Return an empty array for entities with no relations — do not throw.
6. **Memory budget: < 20MB for 100,000 entities and 500,000 relations.** Verified via `getMemoryUsage()` and an explicit assertion in the benchmark test.
7. **Build time: < 2 seconds for 100,000 entities and 500,000 relations** on the dev laptop. Verified via the benchmark test added in Task 7.
8. **Memory usage is logged** at `info` level at the end of `build()` via the existing `logger` from `src/utils/logger.ts`, with shape `{ op: 'InMemoryGraphIndex.build', entity_count, relation_count, memory_bytes, build_time_ms }`.
9. **Build is a no-op on empty databases.** An empty `relations` table produces an initialized but empty index, `getEntityCount() === 0`, `getRelationCount() === 0`, no error.
10. **`getNeighbors` is deterministic.** Calling it twice with the same arguments returns equal arrays (same order, same elements). Test asserts this.
11. **Unit tests** cover: empty DB, single entity no relations, two entities one relation (verify all three directions), soft-deleted relation excluded, 1000-entity fixture build, `getMemoryUsage` returns a plausible non-zero number, `getEntityCount` and `getRelationCount` are accurate.

## Tasks / Subtasks

- [ ] **Task 1: Scaffold `InMemoryGraphIndex` class** (AC: 1, 2)
  - [ ] 1.1: Create `src/services/kg/graph/InMemoryGraphIndex.ts` with SPDX header `// SPDX-License-Identifier: EUPL-1.2`
  - [ ] 1.2: Define internal state: `private outgoing: Map<string, string[]>` and `private incoming: Map<string, string[]>` — two maps for directional lookups. Do NOT use a single `neighbors: Map<string, { in, out }>` — the separate-map approach is faster for `getNeighbors(entityId, 'outgoing')` which is the hot path in Story 26.2
  - [ ] 1.3: Private constructor so the only way to create an index is via `static build(db)`. This prevents half-initialized instances
  - [ ] 1.4: Export from `src/services/kg/graph/index.ts` barrel (established in Stories 25.2–25.4)
- [ ] **Task 2: Implement `build(db)` with application-level `is_current` filter** (AC: 3, 4, 8, 9)
  - [ ] 2.1: Query all relations: `SELECT from_entity_id, to_entity_id, type, is_current FROM relations` — **include `is_current` in the SELECT list**, do NOT add `WHERE is_current = 1`. See Dev Notes for the `better-sqlite3` bug details
  - [ ] 2.2: In application code, iterate rows and skip any where `row.is_current !== 1`. This is the established workaround used by `RelationshipCRUDService` at `src/services/kg/relationship/RelationshipCRUDService.ts:214-215` and `:247-255`
  - [ ] 2.3: For each surviving row, push `to_entity_id` into `outgoing.get(from_entity_id)` (create the array if missing) AND push `from_entity_id` into `incoming.get(to_entity_id)`. Do NOT store the relation type in the adjacency list for Story 26.1 — that's Story 26.2's concern (relation type filtering during traversal)
  - [ ] 2.4: Count rows processed; log via `logger.info({ op: 'InMemoryGraphIndex.build', entity_count: this.getEntityCount(), relation_count: this.getRelationCount(), memory_bytes: this.getMemoryUsage(), build_time_ms })` at the end
  - [ ] 2.5: Wrap the query execution in try/catch; on error, log at `error` level with the SQL and rethrow so callers can handle it
  - [ ] 2.6: Empty DB: the loop doesn't run, both maps are empty, `getEntityCount() === 0`, no error
- [ ] **Task 3: Implement `getNeighbors(entityId, direction)`** (AC: 5, 10)
  - [ ] 3.1: For `direction === 'outgoing'`: return `this.outgoing.get(entityId) ?? []` — must return a fresh array copy if mutation risk exists, otherwise a direct reference is fine if you mark the return type as `readonly string[]`. Prefer the copy for safety; the cost is negligible
  - [ ] 3.2: For `direction === 'incoming'`: same with `this.incoming`
  - [ ] 3.3: For `direction === 'both'`: compute `[...new Set([...(this.outgoing.get(entityId) ?? []), ...(this.incoming.get(entityId) ?? [])])]` — deduplicate because a reciprocal relation (A→B and B→A) would otherwise produce duplicates
  - [ ] 3.4: Entities with no relations: return empty array, no throw. Test with an entity ID that doesn't exist in either map
  - [ ] 3.5: Determinism: the underlying `Map` iteration order is insertion order. As long as `build()` inserts in a deterministic order (it does — SQL query result order is stable for the same query against the same data), `getNeighbors` is deterministic. Add a unit test that asserts equal output from two successive calls
- [ ] **Task 4: Implement `getEntityCount()` and `getRelationCount()`** (AC: 2, 11)
  - [ ] 4.1: `getEntityCount()` returns the number of **unique** entities that appear in either the outgoing or incoming map. Use `new Set([...outgoing.keys(), ...incoming.keys()]).size`. An entity that has only incoming edges still counts
  - [ ] 4.2: `getRelationCount()` returns the total number of relation edges. Since each relation is stored in both maps (once in outgoing, once in incoming), the correct count is `sum(outgoing.values().length)` OR equivalently `sum(incoming.values().length)` — they are equal. Cache this value at the end of `build()` to avoid recomputing on every call
  - [ ] 4.2a: Cache the relation count in a private field set at the end of `build()`. `getRelationCount()` returns the cached value, not a live recomputation
- [ ] **Task 5: Implement `getMemoryUsage()`** (AC: 6, 8)
  - [ ] 5.1: Approximate memory usage by iterating the maps and summing: `2 * (bytes_per_key + bytes_per_array)` where `bytes_per_key ≈ entity_id_string_length * 2` (UTF-16 in Node) and `bytes_per_array = array.length * pointer_size (≈ 8 bytes)`. This is a rough estimate, not a precise GC measurement
  - [ ] 5.2: Do NOT use `process.memoryUsage()` — it reports process-wide heap, not per-index. The AC wants per-index memory
  - [ ] 5.3: Alternative: use `v8.serialize(obj).byteLength` for a more accurate snapshot. Acceptable if the benchmark test stays under the 20MB budget. Document the choice
  - [ ] 5.4: Assert the returned number is > 0 for a non-empty index and exactly 0 for an empty index (or a small constant representing the Map header overhead — whatever the chosen estimation method produces)
- [ ] **Task 6: Unit tests** (AC: 11)
  - [ ] 6.1: Create `tests/unit/services/kg/graph/InMemoryGraphIndex.test.ts`
  - [ ] 6.2: Set up real SQLite with `vi.unmock('better-sqlite3'); vi.unmock('better-sqlite3-multiple-ciphers');` at the top (same trap as every Epic 25 story)
  - [ ] 6.3: Test 1 — empty DB: `build(db)` completes, `getEntityCount() === 0`, `getRelationCount() === 0`, `getNeighbors('anything', 'both') === []`
  - [ ] 6.4: Test 2 — single entity, no relations: same as above but with one entity row and zero relation rows. Proves entities without relations don't break anything
  - [ ] 6.5: Test 3 — two entities, one relation (A→B): `getNeighbors('A', 'outgoing') === ['B']`, `getNeighbors('A', 'incoming') === []`, `getNeighbors('A', 'both') === ['B']`, `getNeighbors('B', 'outgoing') === []`, `getNeighbors('B', 'incoming') === ['A']`, `getNeighbors('B', 'both') === ['A']`
  - [ ] 6.6: Test 4 — reciprocal relations (A→B and B→A): `getNeighbors('A', 'both') === ['B']` (deduplicated, not `['B', 'B']`)
  - [ ] 6.7: Test 5 — soft-deleted relation: insert two relations, mark one as `is_current = 0`, build, assert only the active one appears
  - [ ] 6.8: Test 6 — 1000-entity fixture (deterministic seed): `build` completes, `getEntityCount()` is within expected range, `getMemoryUsage() > 0`
  - [ ] 6.9: Test 7 — determinism: call `getNeighbors(entityId, 'both')` twice, assert both calls return equal arrays (`toEqual`)
  - [ ] 6.10: Test 8 — unknown entity: `getNeighbors('nonexistent', 'both') === []`, no throw
- [ ] **Task 7: Benchmark test** (AC: 6, 7)
  - [ ] 7.1: Add `tests/benchmarks/in-memory-graph-index.benchmark.ts` (new file, separate from Story 25.1's `graph-queries.benchmark.ts` — different concern, different reporting section)
  - [ ] 7.2: Seed a 100,000-entity / 500,000-relation in-memory fixture. Reuse the deterministic seeder pattern from Story 25.1 but scale it up — the 10K seeder is at `scripts/seed-graph-bench.cjs` (or wherever 25.1's dev placed it); parameterize or add a `--scale=10x` flag
  - [ ] 7.3: Measure `InMemoryGraphIndex.build(db)` wall-clock time once (not 100 iterations — this is a build benchmark, not a query benchmark). Assert `build_time_ms < 2000`
  - [ ] 7.4: After build, measure `getMemoryUsage()` and assert `memory_bytes < 20_000_000` (20MB)
  - [ ] 7.5: Add the results to `tests/benchmarks/graph-baseline.json` under a new top-level key `in_memory_index_build` — do not touch the `queries`, `cte_builder_measurements`, `graph_query_measurements`, `post_migration_measurements`, or `instrumented_measurements` sections established by Epic 25
  - [ ] 7.6: Run via `npm run test:benchmark` (or extend if the script needs to discover the new file). Do NOT add to `test:fast` or CI — this is a local-only benchmark
  - [ ] 7.7: Note: the 100K/500K fixture takes ~30-60 seconds to seed. The build measurement itself should be <2s. Document the total benchmark runtime in the benchmark file header so devs know what to expect
- [ ] **Task 8: Typecheck and lint** (AC: 1)
  - [ ] 8.1: `npm run typecheck` — zero errors
  - [ ] 8.2: `npm run lint -- --max-warnings=0` — zero warnings
  - [ ] 8.3: `npm run test:unit` — all pass

## Dev Notes

### CRITICAL: `better-sqlite3` `is_current` bug

**This is the single most important piece of context for this story.**

`RelationshipCRUDService.ts` documents a known bug at lines 214-215, 247-248:

```
// WORKAROUND: better-sqlite3 bug - SELECT queries ignore is_current in WHERE clause
// Solution: Query without is_current filter, then filter in application code
```

If you write `SELECT ... FROM relations WHERE is_current = 1`, `better-sqlite3-multiple-ciphers` may return rows with `is_current = 0` anyway. The established workaround is:

1. Query without the `is_current` filter in the WHERE clause
2. `SELECT is_current` in the SELECT list
3. Filter in application code: `if (row.is_current !== 1) continue;`

Apply this workaround in Task 2.1–2.2. **If you try to be clever and use the WHERE clause, the unit test in Task 6.7 will fail** because soft-deleted relations will silently leak into the index. That's the correct behavior of the test — it catches the bug.

This bug affects SELECT and UPDATE. It does NOT affect INSERT. Story 26.3 (incremental updates) will need the UPDATE workaround too; Story 26.1 only hits the SELECT side.

### Source tree components to touch

**Create:**

- `src/services/kg/graph/InMemoryGraphIndex.ts` — the index class
- `tests/unit/services/kg/graph/InMemoryGraphIndex.test.ts` — unit tests
- `tests/benchmarks/in-memory-graph-index.benchmark.ts` — build benchmark

**Modify:**

- `src/services/kg/graph/index.ts` (established in Epic 25) — add `InMemoryGraphIndex` export
- `tests/benchmarks/graph-baseline.json` — add `in_memory_index_build` section
- `scripts/seed-graph-bench.cjs` (from Story 25.1) — parameterize for 100K scale, OR create a new `scripts/seed-graph-bench-100k.cjs` following the same deterministic pattern

**Read only (reference for workaround pattern, do not modify):**

- `src/services/kg/relationship/RelationshipCRUDService.ts` lines 214-215, 247-255 — the canonical `is_current` workaround

**Must NOT touch in this story:**

- Any existing query path in `NetworkSearchService` or `RelationshipNetworkService` — Epic 26 integration happens in Story 26.4, not here
- `GraphRecipes.ts` or `GraphQuery.ts` from Epic 25 — they continue to work via SQLite. Story 26.4 adds optional index fallback
- The seed script's existing 10K mode — don't break Story 25.1's benchmark; either parameterize or create a sibling 100K seeder

### Architecture constraints

- **Build-only in this story.** No `traverse()`, no `addRelation()`, no `rebuild()`. Those are explicitly later stories. Sizing discipline matters — resist the urge to add "just a simple traverse" because it'll bloat the story and break the 26.2/26.3 dependency chain
- **Two separate maps, not one combined.** `outgoing` and `incoming` as distinct `Map<string, string[]>` instances. A combined `Map<string, { in, out }>` requires an extra property lookup on every `getNeighbors` call, which matters for 26.2's hot path
- **No relation type in the adjacency list.** Just entity IDs. Relation type filtering is 26.2's concern and requires a richer structure (adjacency list of `{ neighborId, relationType }` tuples). Don't preemptively add it — 26.2 will refactor. Story 26.1's structure is `Map<string, string[]>`
- **Static factory, not public constructor.** `static build(db)` is the only way to instantiate. Private constructor. This prevents half-initialized state
- **No caching of entity-count-like values inside `getNeighbors`.** The entity counts are computed once at build time and cached in private fields (Task 4.2a). Hot-path `getNeighbors` must not recompute them

### Previous story intelligence (from Epic 25)

1. **SQLite global mock.** `tests/setup/vitest.setup.ts` globally mocks `better-sqlite3`. Any test needing real SQLite MUST add `vi.unmock('better-sqlite3'); vi.unmock('better-sqlite3-multiple-ciphers');` at the top. This is the #1 Epic 25/26 trap
2. **Deterministic seed.** Story 25.1's seed script is deterministic (fixed RNG). Reuse the pattern for 26.1's 100K fixture so results are stable across runs
3. **Benchmark JSON additive pattern.** `tests/benchmarks/graph-baseline.json` has existing keys: `queries`, `cte_builder_measurements`, `graph_query_measurements`, `post_migration_measurements`, `instrumented_measurements`. Add `in_memory_index_build` as a sibling; do not modify the existing sections
4. **Native module ABI.** `pretest` hook switches native modules to Node ABI. Always run benchmarks via `npm run test:benchmark`, never raw `vitest` or `node`
5. **Layer boundaries.** Epic 25 established L1 (CTEBuilder) / L2 (GraphQuery) / L3 (GraphRecipes). Epic 26's `InMemoryGraphIndex` is a **sibling to L1**, not a replacement. Stories 26.2 (traverse) and 26.4 (GraphRecipes integration) will make the connection. Story 26.1 is standalone infrastructure — it doesn't touch any of the L1/L2/L3 classes from Epic 25
6. **`bmad` cspell false positive.** Ignore

### Testing standards

- **Unit tests:** Real SQLite (via `vi.unmock`), in-memory DB seeded with a tiny fixture (2-20 entities), covers correctness not performance
- **Benchmark test:** Real SQLite, 100K/500K fixture, runs via `npm run test:benchmark`, covers memory + build time budgets
- **No mocks for the index itself.** The index is pure data structure manipulation; mocking it in tests would defeat the purpose
- **No absolute-timing assertions in unit tests.** Only the benchmark test asserts on time/memory budgets
- **`clearMetrics`-style state cleanup not needed.** Each test creates a fresh index via `InMemoryGraphIndex.build(db)` — no shared static state

### Dependencies

- **No hard dependency on Epic 25 stories.** Story 26.1 is pure new infrastructure. It reads from the `relations` table directly, doesn't touch Epic 25's classes
- **Soft dependency on Story 25.1's benchmark harness pattern.** Reuse the pattern, don't reinvent. If 25.1 hasn't shipped yet, you can still build 26.1 but the benchmark test in Task 7 will need to bootstrap its own seed infrastructure
- **Story 26.2 depends on this:** multi-hop traversal needs `getNeighbors`. Do not start 26.2 until 26.1 is merged
- **Story 26.3 depends on this:** incremental updates extend this class. Same rule
- **Story 26.4 depends on 26.2 and 26.3, not directly on 26.1**: GraphRecipes integration happens after traversal and incremental updates are both proven

### Risks and gotchas

1. **`is_current` bug** — covered above. If tests pass but soft-deleted relations leak in, you used a WHERE clause instead of application filtering. Task 6.7 catches this
2. **Memory budget of 20MB for 100K entities / 500K relations is tight.** Each entity_id is a UUID-ish string (~36 chars × 2 bytes UTF-16 = ~72 bytes). 500K relations means 500K outgoing entries + 500K incoming entries = 1M string references plus the arrays. Rough lower bound: ~50-80MB if using naive JavaScript Map/Array. If the benchmark fails the 20MB budget, the fix is to intern entity IDs (store unique strings once and reference them by index) — but do NOT do this preemptively. Measure first; optimize only if needed
3. **Memory estimation precision.** `getMemoryUsage()` is approximate. `v8.serialize(this).byteLength` is more accurate but slower. For Story 26.1, a rough estimate is acceptable because the budget gate is the benchmark, and the benchmark can use v8.serialize once rather than live tracking
4. **Determinism of `Map` iteration.** JavaScript `Map` iterates in insertion order, which is determined by the SQL query result order. SQLite returns rows in a stable order only if there's an ORDER BY or the query plan happens to be stable. For this story, insertion order doesn't matter for correctness — `getNeighbors` returns arrays, not sets, and the test asserts equality of the arrays from two successive calls (which will match because they read the same Map). Don't over-engineer ordering
5. **`getNeighbors('both')` deduplication.** A reciprocal edge (A→B and B→A) would produce `['B', 'B']` without dedup. Task 3.3's `new Set(...)` fix is correct. Missing this is a silent correctness bug in 26.2's traversal
6. **Entity count vs relation count semantics.** `getEntityCount()` = unique entities with ANY relation (in or out). `getRelationCount()` = total edges. An entity with 0 relations doesn't appear in the index — it's invisible until it gets a relation. This is correct for Story 26.1; 26.2's traversal will handle "start entity with no neighbors" as a termination case
7. **The seed script at 100K scale is slow.** Story 25.1's 10K seeder took ~60s per the dev notes. 10× the entities = ~10 minutes or more, depending on seeding strategy. Document this at the top of the benchmark file so the dev doesn't think it hung
8. **`v8.serialize` may not be available in all Node versions or may have quirks with Maps.** If the benchmark fails with a serialize error, fall back to manual estimation (Task 5.1). Do not spend more than 30 minutes debugging serialization — it's tooling, not the feature

### References

- Epic 26 specification: [`_bmad-output/planning-artifacts/epics/epic-26-instant-graph-navigation.md`](../planning-artifacts/epics/epic-26-instant-graph-navigation.md#epic-26-instant-graph-navigation), lines 4104–4129
- Canonical `is_current` workaround reference: [`src/services/kg/relationship/RelationshipCRUDService.ts`](../../src/services/kg/relationship/RelationshipCRUDService.ts) lines 214-215, 247-255
- Benchmark harness pattern: [`tests/benchmarks/graph-queries.benchmark.ts`](../../tests/benchmarks/graph-queries.benchmark.ts) (from Story 25.1)
- Baseline JSON to extend: [`tests/benchmarks/graph-baseline.json`](../../tests/benchmarks/graph-baseline.json)
- Graph barrel to extend: [`src/services/kg/graph/index.ts`](../../src/services/kg/graph/index.ts) (from Stories 25.2–25.4)
- Logger: [`src/utils/logger.ts`](../../src/utils/logger.ts)

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (1M context)

### Debug Log References

_(populated by dev agent during implementation)_

### Completion Notes List

_(populated by dev agent during implementation)_

### File List

_(populated by dev agent during implementation)_
