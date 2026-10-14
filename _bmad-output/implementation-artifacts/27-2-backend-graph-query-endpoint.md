# Story 27.2: Backend Graph Query Endpoint

Status: ready-for-dev

## Story

As a **user viewing the full network graph**,
I want the graph to load from a single optimized backend query instead of 4 parallel IPC calls plus heavy client-side processing,
so that the graph appears faster and the renderer (React Flow or Sigma.js) receives data that's already filtered, capped, and edge-cleaned.

**Epic context:** Story 27.1 instruments the existing path to produce a baseline. Story 27.2 builds the new backend endpoint that Stories 27.3 (full-network migration) and 27.4 (entity-centered migration) will call from the frontend. This story is **backend-only** — no frontend changes. The existing `fetchShowAllGraphData` in `KnowledgeGraphView.tsx` keeps working; 27.3 is where it gets replaced.

**Audience:** Developer / maintainer. Not user-visible yet — 27.3 is when users see the speedup.

## Acceptance Criteria

1. **New IPC channel** `kg:graph:visualize` registered via the existing factory pattern at `src/electron/handlers/migrated/`. Follow the same convention as `entityHandlers.ts` (Zod schema, `IPCHandlerFactory`, `services` injection).
2. **Request shape** (Zod-validated):
   ```typescript
   {
     mode: 'showAll' | 'entityCentered';
     centerEntityId?: string;                  // required when mode === 'entityCentered'
     entityTypes?: Array<'Contact' | 'Company' | 'Tag' | string>;  // default: ['Contact', 'Company', 'Tag']
     relationTypes?: string[];                 // optional filter
     maxDepth?: number;                        // for entityCentered; default 2
     limit?: number;                           // total node cap; default 200 (matches existing MAX_GRAPH_CONTACTS)
     filters?: {
       employmentStatus?: 'current' | 'all';   // 'current' = is_current=1 on employment relations
       tags?: string[];                        // tag IDs to restrict the graph to
       jobTitles?: string[];                   // title substring match
     };
   }
   ```
3. **Response shape** (pre-assembled for rendering, renderer-agnostic):
   ```typescript
   {
     nodes: GraphNode[];                       // renderer-agnostic shape, see Dev Notes
     edges: GraphEdge[];
     metadata: {
       totalEntities: number;                  // unfiltered count, for "showing N of M" UI
       cappedAt: number | null;                // the limit applied, if any
       durationMs: number;                     // server-side assembly time
     };
   }
   ```
4. **New service** `GraphVisualizationService` at `src/services/kg/search/GraphVisualizationService.ts` encapsulates the assembly logic. It calls `GraphRecipes` (from Story 25.4) and `InMemoryGraphIndex` (from Story 26.4) under the hood. The handler is thin — it just validates, calls the service, returns the result.
5. **Server-side filtering implemented** for all fields in the request `filters` object:
   - `entityTypes`: only entities of the specified types are returned
   - `relationTypes`: only relations of the specified types are returned (and nodes connected exclusively via filtered-out relations are excluded)
   - `employmentStatus: 'current'`: employment relations must have `is_current = 1` (applies the `better-sqlite3` workaround from Story 26.1)
   - `tags`: only entities connected to at least one of the specified tag entity IDs are included
   - `jobTitles`: only Contact entities whose title (from their properties JSON) matches at least one substring
6. **Server-side synthetic tag creation**: currently done client-side in `fetchShowAllGraphData`. Move to the service. Synthetic tag nodes are created for tags referenced by contacts but not yet present as entities — see "Synthetic tag creation" in Dev Notes for the exact logic.
7. **Server-side `removeInsignificantHubs` and `removeOrphanedNodes`**: ported from the existing client-side helpers in `src/renderer/src/components/RelationshipGraph/graphFilters.ts` or inline in `KnowledgeGraphView.tsx`. The port is a mechanical copy — do NOT change the algorithm. Client behavior after Story 27.3 must be identical.
8. **No dangling edges**: the response only includes relations where both the `from_entity_id` and `to_entity_id` are present in the `nodes` array. This is a correctness gate — client code shouldn't have to re-filter.
9. **Performance target: p95 response time < 200ms** for databases with ≤50K entities. Measured via a new integration test in Task 9.
10. **Uses `GraphRecipes` internally** (Epic 25, Story 25.4). Do NOT reimplement graph traversal. Do NOT write new recursive CTE SQL in this story — reuse `GraphRecipes.networkGraph()` for `showAll` mode and `GraphRecipes.entityNetwork()` for `entityCentered` mode. If `InMemoryGraphIndex` is available (Epic 26), pass it to the recipes for acceleration (Story 26.4's optional index parameter).
11. **Zod schema added** at `src/electron/validation/schemas.ts` (or a sibling file if the existing one is large). Must validate the full request shape including discriminated union on `mode`.
12. **Preload bridge updated** at `src/main/preload.ts` to expose `window.kg.graph.visualize(options)` — match the existing `window.kg.entity.*` / `window.kg.relation.*` conventions.
13. **Integration tests** cover: showAll mode returns pre-assembled nodes/edges; entityCentered mode returns depth-N subgraph; relation type filter excludes unwanted edges; dangling edge exclusion works; employmentStatus filter applies; tags filter applies; jobTitles filter applies; limit caps correctly; metadata.totalEntities is accurate; performance <200ms on 50K-entity fixture.
14. **Unit tests** for `GraphVisualizationService` cover each filter in isolation, synthetic tag creation logic, hub removal, orphan removal, edge filtering for dangling prevention.
15. **Non-breaking**: the existing `kg:entity:getByType` and `kg:relation:query` channels continue to work unchanged. Story 27.2 adds a new channel; removal of the old consumers happens in Story 27.3.

## Tasks / Subtasks

- [ ] **Task 1: Define request/response types** (AC: 2, 3)
  - [ ] 1.1: Create `src/services/kg/search/GraphVisualizationService.types.ts` with the `VisualizationRequest`, `VisualizationResponse`, `VisualizationFilters` interfaces matching AC 2 and AC 3
  - [ ] 1.2: Export a renderer-agnostic `GraphNode` / `GraphEdge` shape. See Dev Notes for the exact fields — it must support both React Flow (current) and Sigma.js (Epic 30). Do NOT import from `src/renderer/src/components/RelationshipGraph/types.ts` — that's renderer-specific. Define the backend shape independently and let the renderer map if needed
  - [ ] 1.3: Re-export from a barrel if the service directory has one (check `src/services/kg/search/index.ts`); otherwise import directly
- [ ] **Task 2: Scaffold `GraphVisualizationService`** (AC: 4, 10)
  - [ ] 2.1: Create `src/services/kg/search/GraphVisualizationService.ts` with SPDX `// SPDX-License-Identifier: EUPL-1.2`
  - [ ] 2.2: Class shape: `export class GraphVisualizationService extends BaseService` (match other services in `src/services/kg/search/` — check whether they extend `BaseService` or are standalone; follow the pattern)
  - [ ] 2.3: Constructor dependencies: `db: DatabaseService`, `graphIndex?: InMemoryGraphIndex | null` (optional, from Epic 26)
  - [ ] 2.4: Public method: `async visualize(request: VisualizationRequest): Promise<VisualizationResponse>`. Internally dispatches to `visualizeShowAll` or `visualizeEntityCentered` based on `request.mode`
  - [ ] 2.5: Register the service in the existing service manager — find how other `src/services/kg/search/` services are wired (likely in `src/services/serviceManager.ts` or similar) and add `GraphVisualizationService` alongside them
- [ ] **Task 3: Implement `visualizeShowAll`** (AC: 2, 5, 6, 7, 8, 10)
  - [ ] 3.1: Call `GraphRecipes.networkGraph(this.db, { entityTypes: request.entityTypes, relationTypes: request.relationTypes, limit: request.limit }, this.graphIndex)` — the `graphIndex` argument enables Epic 26's in-memory acceleration when available
  - [ ] 3.2: Apply server-side filters not covered by `GraphRecipes`: `employmentStatus`, `tags`, `jobTitles`. These are post-processing filters on the result. See Task 4 for each filter's implementation
  - [ ] 3.3: Create synthetic tag nodes (Task 5)
  - [ ] 3.4: Apply `removeInsignificantHubs` (Task 6)
  - [ ] 3.5: Apply `removeOrphanedNodes` (Task 7)
  - [ ] 3.6: Filter dangling edges: `edges = edges.filter(e => nodeIdSet.has(e.from) && nodeIdSet.has(e.to))` — build the `nodeIdSet` once, reuse. Do this AFTER all node-removing filters (hub removal, orphan removal) so edges pointing to removed nodes are properly excluded
  - [ ] 3.7: Assemble the `metadata` object: capture start time at method entry, `durationMs = performance.now() - startTime` at return, `totalEntities = <unfiltered count from the initial query>`, `cappedAt = request.limit ?? null`
  - [ ] 3.8: Return the `VisualizationResponse`
- [ ] **Task 4: Implement server-side filters** (AC: 5)
  - [ ] 4.1: **`employmentStatus: 'current'`** — filter relations where `type === 'works_at'` (or whichever type represents employment in the current schema; check `src/services/kg/relationship/helpers/` for the employment relation type constant). Keep only relations with `is_current === 1`. Use the `better-sqlite3` workaround from Story 26.1 — application-level filter after the SELECT
  - [ ] 4.2: **`tags`** — given a list of tag entity IDs, keep only entities that have at least one relation (any direction) to one of the specified tags. Iterate the returned nodes, check whether they connect to any of the filter tags, exclude if not. The tags themselves are kept if they appear in the filter list. Edge case: what if the filter tag ID doesn't exist in the database? Do NOT throw — silently skip unknown tag IDs
  - [ ] 4.3: **`jobTitles`** — given a list of substrings, keep only Contact entities whose `properties.title` field (case-insensitive) contains at least one substring. The properties JSON needs to be parsed first — check how other services handle this (probably `JSON.parse(entity.properties)`). Non-Contact entities (Company, Tag) are unaffected — the filter only applies to Contacts
  - [ ] 4.4: Filters are ANDed together: a node survives only if it passes ALL specified filters. An omitted filter is a no-op (no restriction)
  - [ ] 4.5: Unit test each filter in isolation with a tiny fixture (5 entities, mixed types)
- [ ] **Task 5: Synthetic tag creation** (AC: 6)
  - [ ] 5.1: Read the existing client-side synthetic tag logic in `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` AND `src/renderer/src/components/RelationshipGraph/graphFilters.ts` / `knowledgeGraphHelpers.tsx` — grep for "synthetic" or "tag" to find the relevant block
  - [ ] 5.2: Port the logic to `GraphVisualizationService`. The general shape: a Contact may have a `tags` field in its properties (or linked tag entities via a `has_tag` relation). Any tag string that appears in a Contact's `tags` field but doesn't exist as a Tag entity in the result should be created as a synthetic Tag node with `id = 'synthetic:' + tagName` (or whatever prefix the client uses), `type: 'Tag'`, `_synthetic: true`, and an edge from the Contact to the synthetic Tag
  - [ ] 5.3: Do NOT persist synthetic tags to the database. They exist only in the response. The frontend should not need to distinguish them from real tags except via the `_synthetic` flag (which should also be preserved for Story 27.3's consumer)
  - [ ] 5.4: Unit test: Contact with `tags: ['urgent', 'follow-up']` and no matching Tag entities → response has two synthetic Tag nodes and two Contact→Tag edges
  - [ ] 5.5: If the existing client code does NOT do synthetic tag creation (e.g., tags are only entity-based), SKIP this task and note it in the PR description. Don't add synthetic tags that weren't there before
- [ ] **Task 6: Port `removeInsignificantHubs`** (AC: 7)
  - [ ] 6.1: Read the existing implementation in `src/renderer/src/components/RelationshipGraph/graphFilters.ts` (or wherever it lives — grep for `removeInsignificantHubs` or `insignificantHubs`)
  - [ ] 6.2: Port the algorithm verbatim to a private method on `GraphVisualizationService`. Do NOT rewrite. If the algorithm is "remove nodes with only 1 connection," that stays the same. If it's more subtle (e.g., "remove tag nodes with fewer than N contact connections"), preserve that exactly
  - [ ] 6.3: Unit test: a fixture matching the client's test case (if one exists) to assert identical output
  - [ ] 6.4: If the client has no tests for `removeInsignificantHubs`, write one on a small synthetic graph (A with 1 edge, B with 5 edges) and assert A is removed, B survives
- [ ] **Task 7: Port `removeOrphanedNodes`** (AC: 7)
  - [ ] 7.1: Same process as Task 6 for `removeOrphanedNodes` — find the existing implementation, port verbatim, unit test
  - [ ] 7.2: Typical implementation: remove nodes with zero edges after filters are applied. Apply this LAST (after hub removal) because hub removal can itself produce new orphans
- [ ] **Task 8: IPC handler + Zod schema + preload bridge** (AC: 1, 11, 12)
  - [ ] 8.1: Create `src/electron/handlers/migrated/graphVisualizationHandlers.ts` (new file) following the factory pattern from `entityHandlers.ts`
  - [ ] 8.2: Register the `kg:graph:visualize` channel with the Zod schema (Task 8.3)
  - [ ] 8.3: Add the Zod schema to `src/electron/validation/schemas.ts`. Use `z.discriminatedUnion('mode', [...])` for the `showAll` vs `entityCentered` variants so the validator enforces `centerEntityId` presence correctly
  - [ ] 8.4: Wire the handler: import `GraphVisualizationService`, call `services.graphVisualizationService.visualize(request)`, return the result via the existing `ServiceResult` pattern
  - [ ] 8.5: Register the handler file in wherever handlers are collected (`src/electron/handlers/migrated/index.ts` or similar). Match the existing registration pattern
  - [ ] 8.6: Add preload bridge in `src/main/preload.ts`: `graph: { visualize: (options) => ipcRenderer.invoke('kg:graph:visualize', options) }` under the existing `kg` namespace
  - [ ] 8.7: Update the TypeScript declaration for `window.kg` (find `src/main/preload-api.d.ts` or similar) to include the new `graph.visualize` method with typed request/response
- [ ] **Task 9: Integration tests** (AC: 13)
  - [ ] 9.1: Create `tests/integration/handlers/graphVisualizationHandlers.test.ts`
  - [ ] 9.2: Add `vi.unmock('better-sqlite3'); vi.unmock('better-sqlite3-multiple-ciphers');` — this test hits real SQLite through the handler
  - [ ] 9.3: Test 1 — showAll mode on a 20-entity fixture: call the handler, assert `nodes.length > 0`, `edges.length > 0`, `metadata.totalEntities === 20`
  - [ ] 9.4: Test 2 — entityCentered mode with `centerEntityId` and `maxDepth: 2`: assert the center entity is in the result and all returned entities are within 2 hops
  - [ ] 9.5: Test 3 — `relationTypes: ['works_at']` filter: assert only `works_at` edges in the response
  - [ ] 9.6: Test 4 — dangling edge exclusion: set up a fixture where filters remove some nodes; assert no edge in the response references a node that was removed
  - [ ] 9.7: Test 5 — `employmentStatus: 'current'` filter: set up a contact with two `works_at` relations (one `is_current=1`, one `is_current=0`); assert only the current one is in the response
  - [ ] 9.8: Test 6 — `tags: [tagId]` filter: fixture with 3 contacts, 1 with the tag, 2 without; assert only the tagged contact (+ the tag itself) are in the response
  - [ ] 9.9: Test 7 — `jobTitles: ['Engineer']` filter: fixture with contacts of various titles; assert only those matching substring are returned
  - [ ] 9.10: Test 8 — `limit: 10` cap: fixture with 100 entities, assert `nodes.length <= 10` and `metadata.cappedAt === 10`
  - [ ] 9.11: Test 9 — Zod validation failure: call with `{ mode: 'entityCentered' }` but no `centerEntityId`; assert the handler returns a validation error, not a crash
  - [ ] 9.12: Test 10 — performance: benchmark against a 50K-entity fixture (reuse the Story 25.1 / 26.1 large fixture if available). Assert `durationMs < 200`. If the fixture isn't available, note it and skip
- [ ] **Task 10: Unit tests for the service** (AC: 14)
  - [ ] 10.1: Create `tests/unit/services/kg/search/GraphVisualizationService.test.ts`
  - [ ] 10.2: Unit test each filter in isolation on a 5-entity fixture
  - [ ] 10.3: Unit test `removeInsignificantHubs` with known input/output pairs
  - [ ] 10.4: Unit test `removeOrphanedNodes` similarly
  - [ ] 10.5: Unit test synthetic tag creation if applicable (Task 5.5)
  - [ ] 10.6: Unit test the dangling edge filter: construct nodes and edges manually, assert edges pointing to missing nodes are dropped
- [ ] **Task 11: Typecheck, lint, full test suite** (AC: 1, 15)
  - [ ] 11.1: `npm run typecheck` — zero errors
  - [ ] 11.2: `npm run lint -- --max-warnings=0` — zero warnings
  - [ ] 11.3: `npm run test:unit` — all pass
  - [ ] 11.4: `npm run test:integration` — all pass. Existing integration tests for `kg:entity:getByType`, `kg:relation:query`, and `KnowledgeGraphView` must continue to pass (AC 15)
  - [ ] 11.5: Run `npm run dev`, open DevTools, invoke `await window.kg.graph.visualize({ mode: 'showAll', limit: 50 })` manually, verify the response shape matches AC 3

## Dev Notes

### Renderer-agnostic response shape

Story 27.2 returns data that both React Flow (current) and Sigma.js (Epic 30) can consume. The renderers have slightly different expected shapes, so the backend provides a neutral shape that each can map from. Proposed minimal shape:

```typescript
interface GraphNode {
  id: string; // entity ID
  type: 'Contact' | 'Company' | 'Tag' | string;
  label: string; // display name
  metadata?: Record<string, unknown>; // source-specific properties (title, email, etc.)
  _synthetic?: boolean; // true for synthetic tag nodes (Task 5)
}

interface GraphEdge {
  id: string; // relation ID or synthetic composite key
  from: string; // source entity ID
  to: string; // target entity ID
  type: string; // relation type
  metadata?: Record<string, unknown>;
}
```

The renderer is responsible for mapping this to its own types (React Flow's `{ data, position, ... }` or Sigma.js/graphology's node attributes). The backend does NOT compute node positions — layout is a renderer concern.

### Why reuse `GraphRecipes` instead of direct SQL

- **Layer boundaries** from Epic 25: L3 (`GraphRecipes`) is the public consumer API for graph queries. Writing new SQL in `GraphVisualizationService` would create a fourth layer and break the architecture
- **Epic 26 acceleration for free**: passing `this.graphIndex` to `GraphRecipes.networkGraph()` (Story 26.4's optional parameter) gives the visualization endpoint instant access to the in-memory adjacency list when it's available. Without going through recipes, you'd have to duplicate the index integration logic
- **Benchmark infrastructure**: Stories 25.1 / 26.1 already benchmark `GraphRecipes`. Any perf regression shows up in the existing benchmark suite, not in a new one

### Synthetic tag creation — is it still needed?

The existing client-side code may or may not create synthetic tags depending on the current data model. **Before implementing Task 5, verify** by grepping `KnowledgeGraphView.tsx` and `graphFilters.ts` for "synthetic" or `_synthetic`. If no client code creates synthetic tags, Task 5 is a no-op — document it in the PR description and skip. Do not invent new behavior.

### The `better-sqlite3` `is_current` bug (repeat from Stories 26.x)

From `RelationshipCRUDService.ts:214-215, 247-255`: SELECT and UPDATE queries with `WHERE is_current = 1` are silently ignored by `better-sqlite3-multiple-ciphers`. Application-level filtering is required. Task 4.1's `employmentStatus: 'current'` filter hits this — must filter in JS after the SELECT, not in the WHERE clause. `GraphRecipes` already handles this internally (Stories 25.x), so the direct risk is in Task 4.1 where the service does its own post-processing.

### Source tree components to touch

**Create:**

- `src/services/kg/search/GraphVisualizationService.ts` — the service class
- `src/services/kg/search/GraphVisualizationService.types.ts` — request/response types
- `src/electron/handlers/migrated/graphVisualizationHandlers.ts` — the IPC handler
- `tests/integration/handlers/graphVisualizationHandlers.test.ts` — integration tests
- `tests/unit/services/kg/search/GraphVisualizationService.test.ts` — unit tests

**Modify:**

- `src/electron/validation/schemas.ts` — add Zod schema for the new channel
- `src/main/preload.ts` — expose `window.kg.graph.visualize`
- `src/main/preload-api.d.ts` (or equivalent) — add TypeScript declaration
- Service manager file (find it — probably `src/services/serviceManager.ts`) — register `GraphVisualizationService`
- Handler registration file (probably `src/electron/handlers/migrated/index.ts`) — register the new handler

**Read only (reference, do not modify):**

- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` (line 40 `fetchShowAllGraphData`) — source of the algorithms to port
- `src/renderer/src/components/RelationshipGraph/graphFilters.ts` — existing client-side filters
- `src/renderer/src/components/RelationshipGraph/knowledgeGraphHelpers.tsx` — synthetic tag logic (if present)
- `src/electron/handlers/migrated/entityHandlers.ts` — factory pattern reference
- `src/services/kg/graph/GraphRecipes.ts` — Epic 25 L3 API to call
- `src/services/kg/graph/InMemoryGraphIndex.ts` — Epic 26 optional acceleration

**Must NOT touch:**

- `KnowledgeGraphView.tsx` — Story 27.3 replaces the consumer. Story 27.2 is backend-only
- `ReactFlowGraph.tsx` or `SigmaGraphCanvas.tsx` — renderer-specific, not backend's concern
- Any file in Epic 30's Sigma.js codebase — out of scope for 27.2

### Architecture constraints

- **Thin handler, fat service.** The handler is 10–20 lines: parse, call service, return. All logic is in `GraphVisualizationService`. This matches the project's factory pattern convention
- **Use existing L3 API.** Call `GraphRecipes.networkGraph()` / `GraphRecipes.entityNetwork()`. Do NOT reach below to `GraphQuery` or `CTEBuilder`. If those recipes don't cover a case (e.g., specific filter combination), extend the recipes, not the visualization service
- **Renderer-agnostic response shape.** Backend doesn't know what renderer the client will use. Define a neutral shape (see above) and let the client map
- **Stateless service.** `GraphVisualizationService` has no caching, no in-memory state beyond the injected dependencies. Each call is independent
- **Non-breaking.** The existing channels (`kg:entity:getByType`, `kg:relation:query`) keep working. Story 27.3 is the one that removes them from the client. Story 27.2 only adds

### Previous story intelligence

- **Epic 25 L3 (`GraphRecipes`)** is the public API for graph queries. Use it
- **Epic 26 `InMemoryGraphIndex`** is an optional acceleration layer. Pass it through to recipes when available
- **`better-sqlite3` `is_current` bug** — application-level filtering required for any direct SELECT in Task 4.1
- **SQLite global mock trap** — integration tests need `vi.unmock('better-sqlite3')`
- **Factory pattern for IPC handlers** — see `entityHandlers.ts` and `src/electron/handlers/ipcHandlerFactory.ts`
- **Zod validation convention** — schemas live in `src/electron/validation/schemas.ts`
- **Service manager registration** — new services must be registered in the service manager so handlers can access them via `services.graphVisualizationService`
- **`bmad` cspell false positive** — ignore
- **Epic 30 coordination** — Story 27.2 is backend-only and renderer-agnostic. No collision with Epic 30. The response shape is neutral enough that both React Flow and Sigma.js can consume it

### Testing standards

- **Integration tests** hit the handler end-to-end via the factory. Real SQLite, real service, real Zod validation. No mocks for the main code path — mock only external dependencies that don't exist in tests (e.g., AI services)
- **Unit tests** for the service use a tiny in-memory DB with a 5–20 entity fixture. Fast, focused
- **Performance test** (Task 9.12) uses the 50K or 100K fixture from Stories 25.1 / 26.1 if available. Skip if not
- **No benchmark harness** is added for Story 27.2 — the 200ms AC is enforced via a single assertion in the integration test, not a full benchmark suite. If Story 27.3 or 27.4 needs more sophisticated measurement, they'll add it

### Dependencies

- **Hard dependency on Story 25.4** (`GraphRecipes`): the service calls `GraphRecipes.networkGraph()` and `GraphRecipes.entityNetwork()`. If 25.4 isn't merged, 27.2 can fall back to calling `GraphQuery` directly from Story 25.3, but that's more work. Recommend waiting for 25.4
- **Soft dependency on Story 26.4** (`InMemoryGraphIndex` integration with `GraphRecipes`): if available, Story 27.2 passes the index through for acceleration. If not, the recipes fall back to SQL. Either works correctness-wise; only performance differs
- **No dependency on Story 27.1**: 27.1 is instrumentation; 27.2 is the new endpoint. Either can be implemented first. Ideally 27.1 merges first so the baseline is captured before the refactor, but correctness-wise they're independent
- **Stories 27.3 and 27.4 depend on this story**: they call `window.kg.graph.visualize()` from the frontend
- **No dependency on Epic 30**: Story 27.2 is renderer-agnostic and backend-only

### Risks and gotchas

1. **`GraphRecipes.networkGraph()` may not accept all Epic 27 filters.** Story 25.4's `networkGraph` supports relation types and entity types but may not know about `employmentStatus`, `tags`, or `jobTitles`. These are post-processing filters in the service layer, applied AFTER the recipe call. Task 4 implements them in JS, not SQL. This is correct — recipes shouldn't grow ad-hoc filter APIs for every caller
2. **Synthetic tag creation may not exist.** Task 5.5 addresses this — verify before implementing. If the client never created synthetic tags, don't invent the behavior
3. **`removeInsignificantHubs` may have subtle semantics.** The algorithm may depend on node type ("remove hub only if it's a Tag with <N contacts"), or it may be uniform. Read the existing code carefully before porting. Getting this wrong silently changes what users see on the graph
4. **Preload bridge type declaration.** Adding a new `window.kg.graph.visualize` method requires updating the TypeScript declaration. If you forget, the renderer code in Story 27.3 will fail to compile. Task 8.7 catches this
5. **Service manager registration.** New services that aren't registered are invisible to handlers. The handler call `services.graphVisualizationService.visualize(...)` will crash with `undefined is not a function` if registration is missed. Task 2.5 and 8.5 cover this
6. **Zod discriminated union** — the `mode` field makes `centerEntityId` conditionally required. Use `z.discriminatedUnion('mode', [schemaForShowAll, schemaForEntityCentered])`. A naive `z.object` with `centerEntityId: z.string().optional()` lets invalid requests through (`entityCentered` with no `centerEntityId`)
7. **Dangling edge filter ordering.** If you apply the dangling edge filter BEFORE hub/orphan removal, edges pointing to hubs-about-to-be-removed survive initially. Then hubs are removed and their orphan edges re-appear. Correct order: all node-removing filters FIRST, dangling edge filter LAST. Task 3.6 is explicit about this
8. **`GraphRecipes.networkGraph()` result may already include all the entities and edges you need.** If so, Task 3's post-processing is just filtering a complete graph. If `networkGraph` returns only edges (and the service must also fetch entities separately), Task 3 needs an additional entity fetch step. Read the recipe's return shape before writing the service
9. **Performance target (200ms) is per-call.** The integration test in Task 9.12 runs once, not 100 iterations. If the single call is >200ms but the average is <200ms, that's a flaky test. Run 3 times and take the median if the 50K fixture is noisy
10. **Epic 30 will consume this endpoint too.** Sigma.js graph canvas in Story 30.x calls `fetchShowAllGraphData` (or a replacement). Once Story 27.3 moves the consumer to `kg:graph:visualize`, Epic 30 inherits the new endpoint automatically — **as long as** the response shape is renderer-agnostic. This is why Task 1.2 insists on defining `GraphNode`/`GraphEdge` independently from the React Flow types

### References

- Epic 27 specification: [`_bmad-output/planning-artifacts/epics/epic-27-smart-graph-visualization.md`](../planning-artifacts/epics/epic-27-smart-graph-visualization.md#epic-27-smart-graph-visualization), lines 4241–4269 (Story 27.2 ACs)
- Previous stories:
  - [`25-4-graphrecipes-drop-in-replacements.md`](./25-4-graphrecipes-drop-in-replacements.md) — `GraphRecipes` L3 API
  - [`26-4-integration-with-graphrecipes.md`](./26-4-integration-with-graphrecipes.md) — optional `InMemoryGraphIndex` passthrough
  - [`27-1-frontend-performance-baseline.md`](./27-1-frontend-performance-baseline.md) — baseline that this story will beat
- Epic 30 (renderer migration, parallel work): [`30-1-sigma-foundation-feature-flag-poc.md`](./30-1-sigma-foundation-feature-flag-poc.md) and siblings — this endpoint's response shape must be consumable by both React Flow and Sigma.js
- Reference implementation to port:
  - [`src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx`](../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx) lines 40+ (`fetchShowAllGraphData`)
  - [`src/renderer/src/components/RelationshipGraph/graphFilters.ts`](../../src/renderer/src/components/RelationshipGraph/graphFilters.ts)
- Factory pattern reference: [`src/electron/handlers/migrated/entityHandlers.ts`](../../src/electron/handlers/migrated/entityHandlers.ts)
- Zod schemas: [`src/electron/validation/schemas.ts`](../../src/electron/validation/schemas.ts)
- Preload bridge: [`src/main/preload.ts`](../../src/main/preload.ts)
- L3 graph API: [`src/services/kg/graph/GraphRecipes.ts`](../../src/services/kg/graph/GraphRecipes.ts) (from Story 25.4)

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (1M context)

### Debug Log References

_(populated by dev agent during implementation)_

### Completion Notes List

_(populated by dev agent during implementation)_

### File List

_(populated by dev agent during implementation)_
