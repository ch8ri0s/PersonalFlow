# Story 26.3: Incremental Index Updates

Status: ready-for-dev

## Story

As a **developer**,
I want the `InMemoryGraphIndex` to update incrementally when relations are created, updated, or soft-deleted,
so that the index stays fresh without requiring a full rebuild — and so neighbor lookups from Stories 26.2 and 26.4 reflect the current database state at all times.

**Epic context:** Story 26.1 built the index, 26.2 added traversal. Without 26.3, the index drifts the moment any relation changes in the database, and `traverse()` returns stale results. Story 26.3 closes the gap by subscribing to the existing `RelationshipEventEmitter` lifecycle hooks in `RelationshipCRUDService` — **no invasive changes to CRUD code needed**. The hooks already exist. 26.3 just wires into them.

**Audience:** Developer / maintainer. Not user-visible directly, but it's the precondition for 26.4's "transparent in-memory acceleration" user outcome.

## Acceptance Criteria

1. **Methods added** to `InMemoryGraphIndex`: `addRelation(fromId: string, toId: string, relationType: string): void`, `removeRelation(fromId: string, toId: string, relationType: string): void`, `removeEntity(entityId: string): void`, `rebuild(db: DatabaseService): Promise<void>`.
2. **`addRelation` is idempotent**: calling it twice with the same `(fromId, toId, relationType)` produces the same state as calling it once. No duplicate edges in the adjacency list.
3. **`removeRelation` is safe on missing edges**: calling it with a `(fromId, toId, relationType)` triple that isn't in the index is a no-op, not an error.
4. **`removeEntity` removes all adjacency entries** where `entityId` appears as either a source or a target. After removal, `getNeighbors(entityId, 'both')` returns `[]`, and no other entity's neighbor list contains `entityId`. Task 7 has an explicit consistency test for this.
5. **`rebuild(db)` is a full reload**: drops all state, re-runs the `build()` logic from Story 26.1 against the current database. Used as a fallback when incremental drift is detected or as a safety valve after bulk imports.
6. **Incremental operations complete in < 0.1ms each** on a 100K-entity / 500K-relation index. Verified via benchmark in Task 9.
7. **Event subscription wiring**: `InMemoryGraphIndex` exposes a method `subscribeToEvents(emitter: RelationshipEventEmitter): () => void` that returns an unsubscribe function. It subscribes to `afterCreate` and `afterDelete` events and updates the index accordingly. No subscription to `beforeCreate`/`beforeDelete` — the index should only reflect committed state.
8. **`updateRelation` handling**: `RelationshipEventEmitter` has `afterUpdate`. An update that changes the `is_current` flag from 1 to 0 is semantically a soft delete and must trigger `removeRelation`. An update that changes other fields (e.g. `type`, `metadata`) must NOT shift the adjacency structure unless the relation type changed — in which case it's `removeRelation(old type) + addRelation(new type)`. Task 5 covers this.
9. **Consistency test**: run a scripted sequence of CRUD operations against the database AND fire the matching events at the subscribed index. At the end, compare the incremental-index state against a freshly rebuilt index from the final database state. They MUST be structurally equal (same entities, same edges, same relation types). Task 8 implements this.
10. **Thread-safety is NOT a concern.** Electron main process is single-threaded for JavaScript. Incremental updates run on the event loop; no locks needed. Document this assumption in the class-level JSDoc.
11. **Unit tests** cover: addRelation idempotency, removeRelation on missing edge (no throw), removeRelation on existing edge (edge removed), removeEntity on entity with incoming/outgoing/both edges, removeEntity on unknown entity (no throw), rebuild after drift, event subscription triggers updates, unsubscribe stops updates.

## Tasks / Subtasks

- [ ] **Task 1: Implement `addRelation(fromId, toId, relationType)`** (AC: 1, 2)
  - [ ] 1.1: Get or create the outgoing array: `const out = this.outgoing.get(fromId) ?? []; if (!this.outgoing.has(fromId)) this.outgoing.set(fromId, out);`
  - [ ] 1.2: Check for duplicate: `const exists = out.some(t => t.neighborId === toId && t.relationType === relationType); if (exists) return;` — this is the idempotency guard (AC 2)
  - [ ] 1.3: Push `{ neighborId: toId, relationType }` into the outgoing array
  - [ ] 1.4: Same for incoming: `const inArr = this.incoming.get(toId) ?? []; if (!this.incoming.has(toId)) this.incoming.set(toId, inArr); inArr.push({ neighborId: fromId, relationType });`
  - [ ] 1.5: Increment the cached `relationCount` field (from Story 26.1, Task 4.2a) only when the edge was actually new (i.e., after the idempotency check passed)
  - [ ] 1.6: **Do NOT re-query the database.** `addRelation` is pure in-memory mutation. The database write happens in `RelationshipCRUDService`; `addRelation` just reflects it
  - [ ] 1.7: Performance target: O(degree) per call where `degree = max(outgoing[fromId].length, incoming[toId].length)` due to the idempotency check. For the 100K fixture with average degree ~5, this is effectively O(1)
- [ ] **Task 2: Implement `removeRelation(fromId, toId, relationType)`** (AC: 1, 3)
  - [ ] 2.1: Fetch `const out = this.outgoing.get(fromId); if (!out) return;` — no-op if the source has no outgoing edges
  - [ ] 2.2: Find the exact tuple index: `const idx = out.findIndex(t => t.neighborId === toId && t.relationType === relationType);`
  - [ ] 2.3: If `idx === -1`, no-op (edge doesn't exist). Return without error. This is AC 3
  - [ ] 2.4: Remove with `out.splice(idx, 1)`. If the array is now empty, `this.outgoing.delete(fromId)` to keep the map clean and `getEntityCount` accurate
  - [ ] 2.5: Same dance for incoming: find and remove the reciprocal tuple in `this.incoming.get(toId)`. Handle the symmetric delete-if-empty
  - [ ] 2.6: Decrement `relationCount`
  - [ ] 2.7: Performance target: O(degree) due to `findIndex`. Same "effectively O(1)" argument as Task 1.7
- [ ] **Task 3: Implement `removeEntity(entityId)`** (AC: 4)
  - [ ] 3.1: For every outgoing edge from `entityId`, remove the reciprocal incoming entry in the target's `incoming` list. Reuse `removeRelation` is tempting but risks O(degree²) — instead, iterate the tuples directly: `const out = this.outgoing.get(entityId) ?? []; for (const tuple of out) { const targetIncoming = this.incoming.get(tuple.neighborId); if (targetIncoming) { const i = targetIncoming.findIndex(t => t.neighborId === entityId && t.relationType === tuple.relationType); if (i !== -1) targetIncoming.splice(i, 1); if (targetIncoming.length === 0) this.incoming.delete(tuple.neighborId); } }`
  - [ ] 3.2: Mirror operation for incoming edges into `entityId`: iterate `this.incoming.get(entityId) ?? []`, remove reciprocal outgoing entries
  - [ ] 3.3: Delete the entity's own entries: `this.outgoing.delete(entityId); this.incoming.delete(entityId);`
  - [ ] 3.4: Decrement `relationCount` by the total count of edges removed (tracked in a local counter)
  - [ ] 3.5: Unknown entity: if both maps return undefined, no-op. AC 4 and Task 11 cover this
  - [ ] 3.6: Performance target: O(degree) where `degree` is the sum of in and out edges for the removed entity. For the 100K fixture this is typically <100 operations
- [ ] **Task 4: Implement `rebuild(db)`** (AC: 5)
  - [ ] 4.1: Clear state: `this.outgoing.clear(); this.incoming.clear(); this.relationCount = 0;`
  - [ ] 4.2: Call the existing `build` logic — extract Story 26.1's `build()` private helper into a private instance method `loadFromDatabase(db)` if needed, so both `static build()` and the new `rebuild()` can share the code path
  - [ ] 4.3: Log at `info` level via the existing logger: `logger.info({ op: 'InMemoryGraphIndex.rebuild', entity_count, relation_count, memory_bytes, rebuild_time_ms })`
  - [ ] 4.4: `rebuild` is async because `build` is async. Do NOT make it sync — the DB query is I/O bound
- [ ] **Task 5: Implement `subscribeToEvents(emitter)`** (AC: 7, 8)
  - [ ] 5.1: Add the method signature: `subscribeToEvents(emitter: RelationshipEventEmitter): () => void`
  - [ ] 5.2: Subscribe to `afterCreate`: `const createHandler = (payload: RelationshipEventPayload) => { this.addRelation(payload.relation.from_entity_id, payload.relation.to_entity_id, payload.relation.type); };` — then `emitter.on('afterCreate', createHandler);`
  - [ ] 5.3: Subscribe to `afterDelete`: `const deleteHandler = (payload) => { this.removeRelation(payload.relation.from_entity_id, payload.relation.to_entity_id, payload.relation.type); };`
  - [ ] 5.4: Subscribe to `afterUpdate` per AC 8:
    ```typescript
    const updateHandler = (payload: RelationshipEventPayload) => {
      const old = payload.oldRelation;
      const current = payload.relation;
      if (!old) return; // defensive — afterUpdate should always carry oldRelation
      // Case A: soft delete (is_current 1→0)
      if (old.is_current === 1 && current.is_current === 0) {
        this.removeRelation(old.from_entity_id, old.to_entity_id, old.type);
        return;
      }
      // Case B: soft undelete (is_current 0→1)
      if (old.is_current === 0 && current.is_current === 1) {
        this.addRelation(
          current.from_entity_id,
          current.to_entity_id,
          current.type
        );
        return;
      }
      // Case C: type change
      if (old.type !== current.type) {
        this.removeRelation(old.from_entity_id, old.to_entity_id, old.type);
        this.addRelation(
          current.from_entity_id,
          current.to_entity_id,
          current.type
        );
        return;
      }
      // Case D: unrelated field change (metadata, etc.) — no adjacency change
    };
    ```
  - [ ] 5.5: Return an unsubscribe function that calls `emitter.off('afterCreate', createHandler); emitter.off('afterDelete', deleteHandler); emitter.off('afterUpdate', updateHandler);` in that order
  - [ ] 5.6: **Do NOT subscribe to `beforeCreate`, `beforeUpdate`, `beforeDelete`.** The index reflects committed state only. Before-events fire for validation/rollback scenarios and would cause the index to lead the database
  - [ ] 5.7: Do NOT subscribe to entity-level events. `RelationshipEventEmitter` is for relationships; entity deletion events are emitted from a different emitter (if one exists). `removeEntity()` remains a manual API for now — Story 26.4 or a future story can wire it to an entity event emitter if one is added
- [ ] **Task 6: Update class-level JSDoc** (AC: 10)
  - [ ] 6.1: Add a "Concurrency" section noting: `// Concurrency: InMemoryGraphIndex is single-threaded by design. Electron's main process runs one JS thread, and all index mutations happen on the event loop. No locks or atomicity primitives are needed. If this assumption ever breaks (e.g., Worker threads directly mutating the index), add explicit synchronization.`
  - [ ] 6.2: Document the event-subscription pattern with a usage example in the JSDoc, showing how a service would wire it up at construction time
- [ ] **Task 7: Unit tests for incremental operations** (AC: 2, 3, 4, 11)
  - [ ] 7.1: Create `tests/unit/services/kg/graph/InMemoryGraphIndex.incremental.test.ts` (separate file from 26.1's build tests and 26.2's traverse tests)
  - [ ] 7.2: Add `vi.unmock('better-sqlite3'); vi.unmock('better-sqlite3-multiple-ciphers');`
  - [ ] 7.3: Test — `addRelation` idempotency: add the same edge twice, assert `getNeighbors('A', 'outgoing') === ['B']` (length 1, not 2), assert `getRelationCount() === 1`
  - [ ] 7.4: Test — `removeRelation` on missing edge: build an index with A→B, call `removeRelation('X', 'Y', 'anything')`. Assert no throw, state unchanged
  - [ ] 7.5: Test — `removeRelation` on existing edge: build with A→B, call `removeRelation('A', 'B', 'works_at')`. Assert `getNeighbors('A', 'outgoing') === []` and `getNeighbors('B', 'incoming') === []`
  - [ ] 7.6: Test — `removeRelation` with relation type mismatch: build with A→B (type='works_at'), call `removeRelation('A', 'B', 'knows')`. Assert edge still exists (type mismatch, not removed)
  - [ ] 7.7: Test — `removeEntity` on entity with outgoing only: A→B, remove A. Assert `getNeighbors('A', 'both') === []`, `getNeighbors('B', 'incoming') === []`, `getEntityCount()` decreased correctly
  - [ ] 7.8: Test — `removeEntity` on entity with incoming only: A→B, remove B. Assert symmetric cleanup
  - [ ] 7.9: Test — `removeEntity` on entity with both: A→B→C plus A→C, remove B. Assert only the A→C edge remains, and B is fully gone
  - [ ] 7.10: Test — `removeEntity` on unknown entity: no throw, state unchanged
  - [ ] 7.11: Test — `rebuild` after drift: build, then manually mutate the DB bypassing events (direct SQL insert), then call `rebuild(db)`. Assert the new edge is visible
- [ ] **Task 8: Consistency test — event-driven vs fresh-rebuild equivalence** (AC: 9)
  - [ ] 8.1: In the same test file, create a describe block `describe('event-driven incremental updates match fresh rebuild')`
  - [ ] 8.2: Set up a real SQLite DB with a 20-entity fixture. Build index A via `InMemoryGraphIndex.build(db)`. Subscribe A to the emitter
  - [ ] 8.3: Create a `RelationshipCRUDService` instance pointed at the same DB (or a mock that emits the right events). Perform a scripted sequence: create 5 relations, update 2 of them (one type change, one soft delete), delete 1 entity
  - [ ] 8.4: After each CRUD call, the events fire and index A updates incrementally
  - [ ] 8.5: At the end, build index B via a fresh `InMemoryGraphIndex.build(db)` from the same DB
  - [ ] 8.6: Assert A and B are structurally equal. Helper: iterate both maps, sort keys and values, deep-equal the normalized form. Can't `toEqual` directly on Maps; write a helper `serializeIndex(index): { outgoing: Record<string, {neighborId, relationType}[]>, incoming: Record<string, {neighborId, relationType}[]>, relationCount: number }` and compare the serialized forms
  - [ ] 8.7: If the test fails, either the event handlers are buggy or the event emitter is not firing as expected. Check both
- [ ] **Task 9: Benchmark — incremental update latency** (AC: 6)
  - [ ] 9.1: Extend `tests/benchmarks/in-memory-graph-index.benchmark.ts` with an `incremental_update_measurements` section
  - [ ] 9.2: Build the 100K/500K fixture once (inherit from Story 26.1's build phase)
  - [ ] 9.3: Measure `addRelation` 1000 times with fresh entity ID pairs (don't reuse — idempotency short-circuits would skew the measurement). Compute P50, P95. Assert P95 < 0.1ms (100 microseconds)
  - [ ] 9.4: Measure `removeRelation` 1000 times. Use edges that actually exist in the fixture so the removal path is hit. Compute P50, P95, assert P95 < 0.1ms
  - [ ] 9.5: Measure `removeEntity` 100 times (not 1000 — this is a heavier operation). Pick entities with degree around the fixture average (~10). Compute P50, P95, assert P95 < 1ms (relaxed budget because it's proportional to degree)
  - [ ] 9.6: Do NOT benchmark `rebuild()` — that's just the build benchmark from Story 26.1 repeated
  - [ ] 9.7: Add the results to `tests/benchmarks/graph-baseline.json` under `in_memory_index_incremental` (sibling to `in_memory_index_build` and `in_memory_index_traverse`)
- [ ] **Task 10: Typecheck, lint, tests** (AC: 1)
  - [ ] 10.1: `npm run typecheck` — zero errors
  - [ ] 10.2: `npm run lint -- --max-warnings=0` — zero warnings
  - [ ] 10.3: `npm run test:unit` — all pass. Stories 26.1 and 26.2's tests must still pass
  - [ ] 10.4: `npm run test:benchmark` — all pass including the new incremental section

## Dev Notes

### Why subscribe to events, not modify CRUD code

`RelationshipCRUDService` already has a `RelationshipEventEmitter` with all six lifecycle hooks (`beforeCreate`, `afterCreate`, `beforeUpdate`, `afterUpdate`, `beforeDelete`, `afterDelete`). The event emitter is wired at line 49 (`this.eventEmitter = new RelationshipEventEmitter()`) and fires events at lines 175 (`afterCreate`), and similar positions for update and delete.

**This is the clean integration point.** Story 26.3 does not modify `RelationshipCRUDService`. It subscribes to the emitter, reacts to events, and updates the index. When the subscription is disposed (via the returned unsubscribe function), the index stops tracking changes — for tests or for clean shutdown.

Alternative patterns rejected:

- **Modifying CRUD methods directly to call `index.addRelation()`** — tight coupling, two sources of truth, hard to test
- **Polling the database** — wasted work, drift window equal to polling interval, violates AC 6's latency budget
- **Database triggers** — not portable, hidden behavior, no JavaScript visibility
- **Direct observation of the SQLite WAL** — extreme overkill, requires WAL mode, not available on all installations

The event-subscription pattern matches the established architecture. The emitter was designed for exactly this kind of reactive workflow — its class JSDoc even lists "Updating entity timestamps when relationships change" as an example use case.

### The `afterUpdate` complexity is real

Relationships can be updated to flip `is_current`, change type, change metadata, or change any combination. Task 5.4 enumerates the four cases:

| Case              | Old             | New              | Index action                               |
| ----------------- | --------------- | ---------------- | ------------------------------------------ |
| A (soft delete)   | `is_current: 1` | `is_current: 0`  | `removeRelation(old)`                      |
| B (soft undelete) | `is_current: 0` | `is_current: 1`  | `addRelation(new)`                         |
| C (type change)   | type: 'knows'   | type: 'works_at' | `removeRelation(old)` + `addRelation(new)` |
| D (other change)  | metadata: {...} | metadata: {...'} | no-op                                      |

**Do not skip case B.** Soft undelete is a real operation in the codebase (the undo flow after a merge, for instance). If case B is missing, undoing a merge will leave the index missing the restored edges until a full rebuild.

**Do not conflate cases.** Each case is a distinct branch. A generic "remove old + add new" approach would work for cases A and C but double-counts case D and silently adds a dupe (the idempotency check saves you, but the write is wasted).

### Why `removeEntity` is kept as a manual API

`RelationshipEventEmitter` is for relationships. Entity deletion doesn't fire on this emitter. Two options:

1. **Find an entity event emitter** if one exists in the codebase, and subscribe to it
2. **Keep `removeEntity` as a manual API** that the caller invokes at the same time they delete an entity

Task 5.7 explicitly chooses option 2 for this story. Rationale: adding a new subscription to an entity emitter is scope creep, and there may not be one. `removeEntity` is available for callers that need it; Story 26.4 or a future story can wire it up to an entity emitter if one exists.

If a quick grep reveals an `EntityEventEmitter` or similar, note it in the PR description but don't wire it in this story.

### Source tree components to touch

**Modify:**

- `src/services/kg/graph/InMemoryGraphIndex.ts` (from Stories 26.1 and 26.2) — add `addRelation`, `removeRelation`, `removeEntity`, `rebuild`, `subscribeToEvents`, update class JSDoc
- `tests/benchmarks/in-memory-graph-index.benchmark.ts` — add `incremental_update_measurements` section
- `tests/benchmarks/graph-baseline.json` — add `in_memory_index_incremental` sibling section

**Create:**

- `tests/unit/services/kg/graph/InMemoryGraphIndex.incremental.test.ts` — unit tests + consistency test

**Read only (integration reference, do not modify):**

- `src/services/kg/events/RelationshipEventEmitter.ts` — the emitter class with six lifecycle hooks
- `src/services/kg/relationship/RelationshipCRUDService.ts` lines 49, 144, 175, 187–196, 237, 291 — where events are emitted (reference for the consistency test)

**Must NOT touch in this story:**

- `RelationshipCRUDService.ts` — the emitter is already wired; don't add new emit calls
- `GraphRecipes`, `GraphQuery`, `CTEBuilder` — Story 26.4 integrates the index with those
- Any existing test that covers `RelationshipCRUDService` — must remain green unchanged

### Architecture constraints

- **Event-driven, not polling.** The only way the index learns about changes is through the emitter subscription. Polling the database would violate AC 6
- **Single-threaded assumption.** Task 6 documents this. Electron main process is JS-single-threaded; no locks needed. If this ever changes (Worker threads mutating the index directly), the class needs explicit synchronization
- **Incremental ops are pure memory mutation.** No database access from `addRelation`, `removeRelation`, `removeEntity`. Only `rebuild` touches the DB
- **Rebuild as safety valve.** If the index ever drifts (bug, event loss, manual SQL intervention), `rebuild()` is the escape hatch. Don't optimize it for incremental use — it's a full reload by design
- **`addRelation` idempotency is the signature invariant.** Multiple subscribers, duplicate events, or replaying an event log all work cleanly because the second call is a no-op. Preserving this is worth the O(degree) cost of the `some()` check

### Previous story intelligence

**From Story 26.1:**

- `better-sqlite3` `is_current` bug — only affects SELECT/UPDATE queries. `rebuild()` hits this path and must use the same application-level filter workaround that `build()` uses (it will automatically since `rebuild` reuses the build logic via Task 4.2)
- Two separate maps (`outgoing`, `incoming`) — not a combined one
- `relationCount` is cached; incremental operations must update the cached value (Tasks 1.5, 2.6, 3.4)

**From Story 26.2:**

- Adjacency structure is `Map<string, Array<{ neighborId, relationType }>>` — the incremental operations mutate these arrays directly
- Determinism of `getNeighbors` is preserved because insertion order is stable and incremental ops don't reshuffle arrays

**From Epic 25:**

- SQLite global mock trap — `vi.unmock` required
- Benchmark JSON additive pattern — add new keys, never overwrite
- `bmad` cspell false positive — ignore

### Testing standards

- **Unit tests:** `InMemoryGraphIndex.incremental.test.ts` — real SQLite via `vi.unmock`, tiny in-memory fixture for correctness
- **Consistency test:** Task 8 — the most important test in this story. If it passes, the event handlers are correct
- **Benchmark test:** extended in the existing benchmark file. Runs via `npm run test:benchmark` only
- **No absolute-timing assertions in unit tests.** Only the benchmark asserts on budgets
- **State cleanup between tests.** Each test creates a fresh index via `InMemoryGraphIndex.build(db)` — no shared state across tests, just like Stories 26.1 and 26.2

### Dependencies

- **Hard dependency on Story 26.1:** the class must exist with `build`, `getNeighbors`, `getMemoryUsage`, `getEntityCount`, `getRelationCount`
- **Hard dependency on Story 26.2:** the adjacency structure must be `Array<{ neighborId, relationType }>`, not `string[]`. If 26.2 hasn't merged yet, the refactor from Task 1 of 26.2 must happen here instead — scope creep, flag to team
- **Soft dependency on `RelationshipEventEmitter`:** it already exists and is wired. No action needed other than subscribing in Task 5
- **Story 26.4 depends on this:** GraphRecipes integration calls `traverse()` AND requires the index to stay current. Without 26.3, 26.4 would produce stale results
- **No dependency on Epic 25 stories at runtime.** The consistency test in Task 8 creates its own `RelationshipCRUDService` instance or uses a mock

### Risks and gotchas

1. **Event handlers are async in the emitter signature but the index operations are sync.** `addRelation`, `removeRelation`, `removeEntity` are synchronous. The handlers wrapping them can be sync — `(payload) => this.addRelation(...)` without `async`. The emitter's `emit` / `emitAsync` methods accept both. Don't add `await` where it's not needed
2. **Event loss during subscription setup.** If CRUD operations happen between `build()` and `subscribeToEvents()`, those changes are missed. Mitigation: subscribe BEFORE calling `build()`, queue events, then replay them after build completes. This is complex — for Story 26.3, the simpler rule is "subscribe immediately after build, and tolerate the race window." Document this in the class JSDoc. Stories that need zero-drift can call `rebuild()` afterward
3. **`afterUpdate` with `oldRelation` missing.** Task 5.4's handler checks `if (!old) return;` defensively. If the emitter's `afterUpdate` ever fires without `oldRelation`, the index silently ignores the event — safer than crashing but means a drift bug waiting to happen. Add a `logger.warn` in that branch so it's visible if it happens
4. **`removeEntity` reusing `removeRelation` would be O(degree²).** Task 3.1 explicitly iterates the tuples directly. A naive `for (const t of out) removeRelation(entityId, t.neighborId, t.relationType)` would be O(degree × degree) because each `removeRelation` does its own `findIndex`. The direct approach is O(degree)
5. **Cached `relationCount` drift.** Every path that modifies edges must update the counter. Tasks 1.5, 2.6, 3.4 all call this out. A missing update causes `getRelationCount()` to lie. Mitigation: the consistency test in Task 8 catches it because `serializeIndex` includes `relationCount`
6. **`Set` vs `Array` for adjacency tuples.** A `Set<{neighborId, relationType}>` would give O(1) `has()` but JS Sets compare objects by reference, not structure — so `set.has({a, b})` never works. Arrays with `findIndex` is correct. Do not try to optimize this with a Set unless you introduce a canonicalization step (e.g., `set.has('from:to:type' as a string key)`)
7. **Benchmark run-ordering interference.** Running `addRelation` 1000 times without cleanup leaves 1000 extra edges in the index. Then `removeRelation` runs against those edges — not the pre-existing fixture edges. If the benchmark file runs the suites in order and the index persists, Task 9.4's "use edges that actually exist in the fixture" must account for the edges added by Task 9.3. Safer: `await rebuild(db)` between the two measurements
8. **`updateRelation` in the event payload.** Check whether `RelationshipCRUDService.updateRelation` (line 291) actually includes `oldRelation` in the `afterUpdate` payload. If not, the Task 5.4 handler's Case A, B, C logic breaks (it needs `old.is_current`). Read the update emitter call before writing the handler

### References

- Epic 26 specification: [`_bmad-output/planning-artifacts/epics/epic-26-instant-graph-navigation.md`](../planning-artifacts/epics/epic-26-instant-graph-navigation.md#epic-26-instant-graph-navigation), lines 4155–4180 (Story 26.3 ACs)
- Previous stories (hard dependencies):
  - [`26-1-in-memory-adjacency-list-build-and-populate.md`](./26-1-in-memory-adjacency-list-build-and-populate.md)
  - [`26-2-multi-hop-traversal-on-in-memory-index.md`](./26-2-multi-hop-traversal-on-in-memory-index.md)
- Event emitter reference: [`src/services/kg/events/RelationshipEventEmitter.ts`](../../src/services/kg/events/RelationshipEventEmitter.ts)
- Emitter wiring and event emission: [`src/services/kg/relationship/RelationshipCRUDService.ts`](../../src/services/kg/relationship/RelationshipCRUDService.ts) lines 49, 144, 175, 187–196, 237, 291
- Benchmark file to extend: [`tests/benchmarks/in-memory-graph-index.benchmark.ts`](../../tests/benchmarks/in-memory-graph-index.benchmark.ts)

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (1M context)

### Debug Log References

_(populated by dev agent during implementation)_

### Completion Notes List

_(populated by dev agent during implementation)_

### File List

_(populated by dev agent during implementation)_
