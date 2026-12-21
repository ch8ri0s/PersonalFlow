---
epicNumber: 26
title: 'Instant Graph Navigation'
status: 'validated'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 26: Instant Graph Navigation

Multi-hop traversals respond in microseconds via in-memory adjacency list index. Scoped based on baseline data from Epic 25.

**FRs covered:** (extends Epic 3 — navigation latency; covers performance NFR2)

**FRs:** FR9-FR11 | **NFRs:** NFR5

### Story 26.1: In-Memory Adjacency List — Build & Populate

As a **developer**,
I want an `InMemoryGraphIndex` class that builds an adjacency list from the SQLite `relations` table on initialization,
So that neighbor lookups are O(1) instead of requiring database queries.

**Acceptance Criteria:**

**Given** a database with N entities and M relations
**When** `InMemoryGraphIndex.build(db)` is called
**Then** an adjacency list is populated with all `is_current = 1` relations
**And** soft-deleted relations (`is_current = 0`) are excluded
**And** memory usage is logged (must be <20MB for 100K entities)
**And** build time is <2 seconds for 100K entities
**And** the index exposes `getNeighbors(entityId, direction)` returning entity IDs in O(1)
**And** the index exposes `getMemoryUsage()` returning bytes used

**Tasks:**

- [ ] 1.1: Create `src/services/kg/graph/InMemoryGraphIndex.ts`
- [ ] 1.2: Implement `build(db)` that loads relations into Map-based adjacency list
- [ ] 1.3: Implement `getNeighbors(entityId, direction)` with O(1) lookup
- [ ] 1.4: Implement `getMemoryUsage()` tracking bytes used
- [ ] 1.5: Add soft-delete filtering (only `is_current = 1` relations)
- [ ] 1.6: Write unit tests for build, neighbor lookup, and memory budget
- [ ] 1.7: Write benchmark test for build time with 100K entities

### Story 26.2: Multi-Hop Traversal on In-Memory Index

As a **user exploring my contact network**,
I want multi-hop graph traversals (2-3 degrees) to respond instantly,
So that navigating relationships feels interactive, not sluggish.

**Acceptance Criteria:**

**Given** an initialized `InMemoryGraphIndex`
**When** `index.traverse(entityId, { maxDepth: 3, direction: 'both' })` is called
**Then** all reachable entities within 3 hops are returned with their depth and path
**And** cycle detection prevents infinite loops
**And** traversal completes in <1ms for graphs with <100K entities
**And** results are identical to the SQLite CTE queries from Epic 25 (verified by comparison tests)
**And** the traversal supports relation type filtering

**Tasks:**

- [ ] 2.1: Implement `traverse(entityId, options)` using BFS on adjacency list
- [ ] 2.2: Add cycle detection via visited set
- [ ] 2.3: Add relation type filtering during traversal
- [ ] 2.4: Write comparison tests verifying results match SQLite CTE output
- [ ] 2.5: Write benchmark test confirming <1ms for 100K-entity graph

### Story 26.3: Incremental Index Updates

As a **developer**,
I want the in-memory index to update incrementally when entities or relations are created, updated, or soft-deleted,
So that the index stays fresh without requiring a full rebuild.

**Acceptance Criteria:**

**Given** an initialized `InMemoryGraphIndex`
**When** a new relation is created via `RelationshipCRUDService`
**Then** the index adds the new adjacency entry without rebuilding
**When** a relation is soft-deleted (`is_current` set to 0)
**Then** the index removes the adjacency entry
**When** an entity is soft-deleted
**Then** all adjacency entries for that entity are removed
**And** incremental updates complete in <0.1ms each
**And** a `rebuild()` method is available as a fallback if the index drifts

**Tasks:**

- [ ] 3.1: Implement `addRelation(fromId, toId, relationType)` for incremental add
- [ ] 3.2: Implement `removeRelation(fromId, toId, relationType)` for soft-delete
- [ ] 3.3: Implement `removeEntity(entityId)` removing all adjacency entries
- [ ] 3.4: Implement `rebuild()` full rebuild from SQLite
- [ ] 3.5: Write unit tests for each incremental operation
- [ ] 3.6: Write consistency test: compare index state after incremental updates vs full rebuild

### Story 26.4: Integration with GraphRecipes

As a **developer**,
I want `GraphRecipes` to automatically use the in-memory index when available, falling back to SQLite CTEs when not,
So that the performance improvement is transparent to all consumers.

**Acceptance Criteria:**

**Given** `InMemoryGraphIndex` is initialized
**When** `GraphRecipes.entityNetwork()` or `GraphRecipes.degreeConnections()` is called
**Then** it uses the in-memory index for traversal instead of generating SQL CTEs
**And** when the index is not available (e.g., during startup), it falls back to SQL CTEs
**And** the benchmark suite from Story 25.1 shows >10x improvement for depth-3 queries
**And** results are identical between index and CTE paths (verified by comparison tests)

**Tasks:**

- [ ] 4.1: Add optional `index` parameter to `GraphRecipes` methods
- [ ] 4.2: Implement index-based traversal path in `entityNetwork()` and `degreeConnections()`
- [ ] 4.3: Implement automatic fallback to SQL CTE when index is null
- [ ] 4.4: Write comparison tests verifying identical results between paths
- [ ] 4.5: Run benchmark suite showing >10x improvement for depth-3

---
