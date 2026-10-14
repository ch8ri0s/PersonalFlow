---
epicNumber: 25
title: 'Expressive Graph Queries'
status: 'validated'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 25: Expressive Graph Queries

Developers can write graph traversal queries using a fluent, composable DSL with `.toSQL()` and `.explain()` transparency, replacing hand-crafted recursive CTEs. Includes performance baseline.

**FRs covered:** (extends Epic 3 — graph query DSL; covers performance NFR2, NFR3)

**Architecture:** Layered Hybrid (ADR-001) — CTEBuilder (L1) → GraphQuery (L2) → GraphRecipes (L3)

**FRs:** FR1-FR8, FR12, FR13 | **NFRs:** NFR1-NFR4

**Context:** PersonalFLOW's KG operations use hand-written recursive CTEs spread across 4 files (~450 lines). An assessment of swapping SQLite for Kuzu graph DB found it not viable (deprecated npm package, no encryption, no FTS/vector). This epic builds better abstractions over SQLite instead.

**Elicitation findings applied:**

1. Pre-mortem: DSL must expose `.toSQL()` and `.explain()` for debugging transparency
2. War Room: Profiling embedded as Story 25.1 (not a standalone epic)
3. ADR-001: Layered Hybrid architecture chosen over SQL-Transparent and Graph-Semantic alternatives

**Target files for refactoring:**

- `src/services/kg/search/helpers/DegreeConnectionHelper.ts` (291 lines)
- `src/services/kg/relationship/helpers/NetworkCTEQueryBuilder.ts` (182 lines)
- `src/services/kg/relationship/helpers/EntityNetworkQueryBuilder.ts` (133 lines)
- `src/services/kg/relationship/RelationshipNetworkService.ts` (570 lines)

### Story 25.1: Performance Baseline & Benchmark Suite

As a **developer**,
I want a benchmark test suite that measures P50/P95 timing for the top 10 graph queries against a 10K-entity fixture,
So that I have data-driven evidence of current bottlenecks before refactoring.

**Acceptance Criteria:**

**Given** a test database seeded with 10,000 entities and 50,000 relations
**When** I run `npm run test:benchmark`
**Then** P50 and P95 execution times are reported for: degree-1/2/3 counts, degree-2/3 connections with pagination, entity network (depth 1-3), network graph (depth 1-3), and path finding
**And** EXPLAIN QUERY PLAN output is captured for each query
**And** results are saved to a JSON fixture for comparison after refactoring

**Tasks:**

- [ ] 1.1: Create benchmark test fixture with seed script for 10K entities + 50K relations
- [ ] 1.2: Write benchmark harness that runs each graph query 100 times and computes P50/P95
- [ ] 1.3: Add EXPLAIN QUERY PLAN capture for each query
- [ ] 1.4: Save baseline results to `tests/benchmarks/graph-baseline.json`
- [ ] 1.5: Add `npm run test:benchmark` script to package.json

### Story 25.2: CTEBuilder — Recursive CTE Building Blocks

As a **developer**,
I want a `CTEBuilder` class that generates type-safe recursive CTE SQL fragments with direction, depth, and cycle detection support,
So that I can compose graph queries from reusable building blocks instead of writing raw SQL.

**Acceptance Criteria:**

**Given** a CTEBuilder instance
**When** I call `.recursive('network').base(entityId).traverse({ direction: 'both' }).maxDepth(3).cycleDetection('json_array').build()`
**Then** it generates SQL identical to the current `NetworkCTEQueryBuilder.buildNetworkCTEQuery()` output
**And** `.toSQL()` returns the raw SQL string for debugging
**And** `.explain()` returns the EXPLAIN QUERY PLAN output
**And** all three directions (incoming, outgoing, both) produce correct SQL
**And** the generated SQL passes the benchmark suite from Story 25.1 with no regression (±5%)

**Tasks:**

- [ ] 2.1: Create `src/services/kg/graph/CTEBuilder.ts` with fluent API
- [ ] 2.2: Implement base case generation (entity_id, depth 0, optional path tracking)
- [ ] 2.3: Implement recursive case for outgoing, incoming, and bidirectional directions
- [ ] 2.4: Implement cycle detection via `json_array` path tracking
- [ ] 2.5: Add `.toSQL()` and `.explain(db)` methods
- [ ] 2.6: Write unit tests comparing output to `NetworkCTEQueryBuilder` for all directions
- [ ] 2.7: Run benchmark suite to verify no regression

### Story 25.3: GraphQuery — Fluent Graph Traversal API

As a **developer**,
I want a `GraphQuery` fluent API that builds on `CTEBuilder` to express graph traversals with filtering, pagination, and path tracking,
So that I can write degree-2/3 queries in 3 lines instead of 70.

**Acceptance Criteria:**

**Given** a GraphQuery instance
**When** I call `GraphQuery.from(entityId).traverse({ direction: 'both', maxDepth: 3 }).filterRelations(['works_at']).filterEntityTypes(['Contact']).paginate(20, 0).build()`
**Then** it generates SQL equivalent to the current `DegreeConnectionHelper` and `EntityNetworkQueryBuilder` outputs
**And** `.atExactDepth(2)` generates a query returning only 2nd-degree connections (excluding depth 0 and 1)
**And** `.withPathTracking()` includes via-entity path information in results
**And** `.count()` generates a COUNT query variant from the same configuration
**And** `.toSQL()` is available at this layer

**Tasks:**

- [ ] 3.1: Create `src/services/kg/graph/GraphQuery.ts` with fluent API wrapping CTEBuilder
- [ ] 3.2: Implement `.traverse()`, `.filterRelations()`, `.filterEntityTypes()`, `.paginate()`
- [ ] 3.3: Implement `.atExactDepth(n)` for degree-specific queries
- [ ] 3.4: Implement `.withPathTracking()` for via-entity inclusion
- [ ] 3.5: Implement `.count()` variant that generates COUNT SQL
- [ ] 3.6: Write unit tests comparing output to `DegreeConnectionHelper` for degree 1/2/3
- [ ] 3.7: Write unit tests comparing output to `EntityNetworkQueryBuilder`

### Story 25.4: GraphRecipes — Drop-In Replacements

As a **developer**,
I want pre-built `GraphRecipes` that are drop-in replacements for the 4 existing CTE query files,
So that the refactor is complete and the old code can be deleted.

**Acceptance Criteria:**

**Given** the existing `DegreeConnectionHelper`, `NetworkCTEQueryBuilder`, `EntityNetworkQueryBuilder`, and `RelationshipNetworkService` graph methods
**When** they are replaced with `GraphRecipes.degreeStats()`, `GraphRecipes.degreeConnections()`, `GraphRecipes.entityNetwork()`, and `GraphRecipes.networkGraph()`
**Then** all existing integration tests pass without modification
**And** the benchmark suite shows no performance regression (±5%)
**And** the 4 original CTE builder files are deleted
**And** `RelationshipNetworkService` is updated to use GraphRecipes internally

**Tasks:**

- [ ] 4.1: Create `src/services/kg/graph/GraphRecipes.ts` with static methods
- [ ] 4.2: Implement `degreeStats(db, entityId)` replacing `DegreeConnectionHelper.getDegreeStats()`
- [ ] 4.3: Implement `degreeConnections(db, entityId, degree, options)` replacing degree-specific methods
- [ ] 4.4: Implement `entityNetwork(db, entityId, options)` replacing `buildEntityNetworkQuery()`
- [ ] 4.5: Implement `networkGraph(db, options)` replacing `buildNetworkCTEQuery()`
- [ ] 4.6: Update `RelationshipNetworkService` to use GraphRecipes internally
- [ ] 4.7: Verify all integration tests pass without modification
- [ ] 4.8: Run benchmark suite to confirm no regression
- [ ] 4.9: Delete `DegreeConnectionHelper.ts`, `NetworkCTEQueryBuilder.ts`, `EntityNetworkQueryBuilder.ts`

### Story 25.5: Query Instrumentation & Slow Query Detection

As a **developer**,
I want all graph queries instrumented with execution timing and slow query detection (>100ms),
So that I can identify performance bottlenecks in production.

**Acceptance Criteria:**

**Given** any graph query executed via GraphRecipes or GraphQuery
**When** the query executes
**Then** execution time is logged via the existing logger
**And** queries exceeding 100ms are logged at WARN level with the SQL, params, and EXPLAIN QUERY PLAN output
**And** query timing metrics are accessible via `GraphQuery.getMetrics()` for the last N queries
**And** the instrumentation adds <1ms overhead per query

**Tasks:**

- [ ] 5.1: Add timing wrapper to `GraphQuery.execute()` and `GraphRecipes` methods
- [ ] 5.2: Implement slow query detection with WARN-level logging (threshold: 100ms)
- [ ] 5.3: Add `GraphQuery.getMetrics()` returning last 100 query timings
- [ ] 5.4: Write unit tests for timing instrumentation
- [ ] 5.5: Verify instrumentation overhead is <1ms via benchmark suite

---
