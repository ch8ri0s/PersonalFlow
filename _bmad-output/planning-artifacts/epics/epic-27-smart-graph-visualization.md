---
epicNumber: 27
title: 'Smart Graph Visualization'
status: 'validated'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 27: Smart Graph Visualization

Knowledge Graph view loads faster with server-side filtering and optimized rendering. Includes frontend perf baseline.

**FRs covered:** (extends Epic 14 — graph rendering quality; covers UX-DR rendering)

**FRs:** FR14-FR16 | **NFRs:** NFR6

**Target files:**

- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` (731 lines)
- `src/renderer/src/components/RelationshipGraph/graphFilters.ts`

### Story 27.1: Frontend Performance Baseline

As a **developer**,
I want React.Profiler and performance.measure() instrumentation around the graph view,
So that I know whether the bottleneck is backend query time, data transformation, or React rendering.

**Acceptance Criteria:**

**Given** the `KnowledgeGraphView` component
**When** graph data is loaded and rendered
**Then** three timing phases are measured: (1) IPC/data fetch, (2) data transformation (entity→node, relation→edge), (3) React render/layout
**And** timings are logged to console in development mode
**And** the baseline measurements are documented for comparison after optimization
**And** the instrumentation identifies which phase dominates (fetch vs transform vs render)

**Tasks:**

- [ ] 1.1: Add `performance.mark()` / `performance.measure()` around IPC fetch in `fetchGraphData`
- [ ] 1.2: Add timing around data transformation (entity→GraphNode, relation→GraphEdge)
- [ ] 1.3: Add `React.Profiler` wrapper around `ReactFlowGraph` component
- [ ] 1.4: Log phase timings to console in development mode
- [ ] 1.5: Document baseline measurements in `.scratch/graph-perf-baseline.md`

### Story 27.2: Backend Graph Query Endpoint

As a **user viewing the full network graph**,
I want the graph to load from a single optimized backend query instead of 3 parallel fetches,
So that the graph appears faster and the frontend does less work.

**Acceptance Criteria:**

**Given** a new IPC channel `kg:graph:visualize` with options `{ entityTypes, relationTypes, limit, filters }`
**When** called with `{ entityTypes: ['Contact', 'Company', 'Tag'], limit: 200 }`
**Then** it returns pre-assembled `{ nodes: GraphNode[], edges: GraphEdge[] }` ready for rendering
**And** response time is <200ms for databases with <50K entities
**And** server-side filtering supports: relation type, entity type, employment status (`is_current`), and tag filtering
**And** the endpoint uses `GraphRecipes` from Epic 25 internally
**And** only relations where both endpoints are in the result set are included (no dangling edges)

**Tasks:**

- [ ] 2.1: Create IPC handler for `kg:graph:visualize` channel
- [ ] 2.2: Create `GraphVisualizationService` using `GraphRecipes` for data assembly
- [ ] 2.3: Implement server-side filtering (relation type, entity type, employment, tags)
- [ ] 2.4: Implement synthetic tag creation server-side (moved from frontend)
- [ ] 2.5: Implement `removeInsignificantHubs` and `removeOrphanedNodes` server-side
- [ ] 2.6: Add Zod validation schema for the IPC channel
- [ ] 2.7: Add preload bridge for the new channel
- [ ] 2.8: Write integration tests for the endpoint
- [ ] 2.9: Write benchmark test confirming <200ms response

### Story 27.3: KnowledgeGraphView Migration to Backend Query — DROPPED (2026-07-06)

> Conflicts with Epic 30 (Sigma.js migration): 30 retires fetchShowAllGraphData() and the bulk-fetch model this story optimizes, replacing it with seed + lazy per-node expansion. Do not implement as written.

As a **user viewing the network graph**,
I want the graph view to use the new backend endpoint,
So that loading is faster and the component code is simpler.

**Acceptance Criteria:**

**Given** the `KnowledgeGraphView` component in `showAll` mode
**When** it renders
**Then** it calls `kg:graph:visualize` instead of the 3 parallel `getByType` + `kg:relation:query` calls
**And** client-side synthetic tag creation is moved server-side
**And** client-side relation filtering is replaced by server-side filtering params
**And** the component's `fetchGraphData` function is reduced by >50% in lines of code
**And** `removeInsignificantHubs` and `removeOrphanedNodes` logic moves server-side
**And** existing graph filter UI controls (`filterByRelationType`, `filterByJobTitle`, etc.) continue working by passing params to the backend

**Tasks:**

- [ ] 3.1: Update `KnowledgeGraphView` showAll mode to call `kg:graph:visualize`
- [ ] 3.2: Remove client-side synthetic tag creation code
- [ ] 3.3: Replace client-side `applyGraphFilters` with server-side filter params
- [ ] 3.4: Remove `removeInsignificantHubs` / `removeOrphanedNodes` from frontend
- [ ] 3.5: Verify all existing graph filter UI controls work via backend params
- [ ] 3.6: Update existing component tests
- [ ] 3.7: Verify `fetchGraphData` LOC reduced by >50%

### Story 27.4: Entity-Centered Graph Optimization — DROPPED (2026-07-06)

> Same conflict as 27.3 — superseded by Epic 30's interaction model. Note: Story 27.2's kg:graph:visualize backend endpoint (GraphRecipes-backed) remains salvageable as Epic 30's seed loader; Epics 25/26 are unaffected and still valid backend work.

As a **user viewing a specific contact's network**,
I want the entity-centered graph mode to also use the optimized backend pipeline,
So that both graph modes benefit from the same performance improvements.

**Acceptance Criteria:**

**Given** the `KnowledgeGraphView` component in entity-centered mode (with `entityId` prop)
**When** it renders
**Then** it calls `kg:graph:visualize` with `{ centerEntityId, depth, relationTypes, entityTypes }`
**And** the backend uses `GraphRecipes.entityNetwork()` or the in-memory index (if available from Epic 26)
**And** response time is <100ms for depth-2 graphs
**And** the `centerNodeId` and node sizing logic remains consistent with the current behavior

---
