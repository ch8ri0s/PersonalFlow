# ADR-0002: Sigma.js + Graphology for Knowledge Graph rendering

**Status:** Accepted
**Date:** 2026-06-05
**PR:** #78

## Context

The Knowledge Graph view was rendered with ReactFlow. ReactFlow is a DOM/SVG-based
node-graph library tuned for editable flowcharts and diagrams, not for laying out and
panning hundreds of force-directed entity/relation nodes. As the graph grew (seed
expansion, neighbor BFS, community/bridge analytics), DOM-node rendering became the
bottleneck: large graphs stuttered, and ReactFlow gave no native graph-theory toolkit
(layouts, Louvain communities, centrality) — all of that had to be hand-rolled around a
rendering library that wasn't built for it.

Epic 30/31 needed: WebGL-class rendering for large graphs, deterministic force layouts,
expand/collapse with stable positions, and analytics overlays (community halos, bridge
highlighting, degree sizing). That combination is the native domain of the
Graphology (graph data model + algorithms) + Sigma.js (WebGL renderer) stack.

## Decision

Adopt **Graphology** as the in-memory graph data model and **Sigma.js** as the WebGL
renderer for the Knowledge Graph, and **remove ReactFlow** entirely.

- `SigmaGraphCanvas` + `SigmaEventHandlers` replace `ReactFlowGraph`; the legacy
  ReactFlow component and its helpers (`GraphExportButton`, `GraphLayoutSelector`,
  `GraphSizeWarning`, `knowledgeGraphHelpers`, the parallel `useGraphData` copies) are
  deleted.
  _Later note (2026-11-19): `SigmaEventHandlers` was removed in Epic 61 along with
  expand-on-click. Sigma pointer-event wiring now lives in
  `RelationshipGraph/sigmaEventBindings.ts`, split out of `SigmaGraphCanvas`._
- Graph state lives in Graphology; visual filtering is applied as a **lens** inside
  Sigma's `edgeReducer`/`nodeReducer` rather than by mutating the underlying graph.
- Domain classification (relation type, entity kind) is stored in **dedicated
  attributes** (`relationType`, …), never in the Graphology/Sigma-reserved `type`
  attribute, which selects the renderer program.
- The migration was introduced behind an `experimental.sigmaGraph` feature flag, then
  promoted to the sole renderer once stories 30.4/30.5/31.x landed.
- Renderer graph code calls core services through **typed IPC clients**, not
  `window.kg.*`; a `no-restricted-syntax` ESLint rule now forbids `window.kg.*` in the
  renderer.

## Consequences

- The Knowledge Graph gains WebGL rendering, deterministic mode-aware layouts
  (hub-spoke, layered bands, company-centered), and access to Graphology's algorithm
  ecosystem (Louvain communities, centrality/degree, bridge detection) as first-class
  building blocks.
- Future graph features must operate against the Graphology model and Sigma reducers —
  filtering, dimming, and styling are reducer concerns, not graph mutations. This keeps
  the source graph canonical and the view derived.
- A new failure mode is introduced: misusing the reserved `type` attribute crashes
  Sigma at first paint while typechecking cleanly. Contributors must store domain kinds
  in custom attributes.
- ReactFlow is no longer a dependency; any code referencing it is dead and was removed.
- Renderer↔backend graph access is now uniformly through typed IPC clients, enforced by
  lint, removing the untyped `window.kg.*` escape hatch.

## Alternatives considered

- **Keep ReactFlow, optimize around it** — rejected: DOM/SVG node rendering does not
  scale to the target graph sizes, and the analytics/layout toolkit would remain
  hand-rolled.
- **Custom canvas/WebGL renderer** — rejected: re-implements what Sigma.js already
  provides (camera, hit-testing, reducers) at high cost and risk.
- **Graphology data model with a different renderer** — rejected: Sigma.js is the
  purpose-built, tightly integrated renderer for Graphology, minimizing glue code.
