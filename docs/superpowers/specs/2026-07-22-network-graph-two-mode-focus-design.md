# Network Graph Redesign: Two Focused Modes + Focus-Driven Camera

**Date**: 2026-07-22
**Status**: Approved design, pending implementation plan
**Approach**: Evolve the existing Sigma stack (Approach A — approved over fresh rebuild and engine switch)

## Problem

The Network page renders contacts, companies, and tags in one graph with five stacked
subtractive filters (relation type, employment status, job title, company, tag). Camera
control is manual only (zoom buttons); selecting a node opens a details panel but the
view does not react. The result answers no specific question well.

## Goals

- Two purpose-built modes: **Company relationships** and **Tags**.
- **Focus-driven camera**: selecting a contact/company/tag automatically zooms to its
  neighborhood; deselecting zooms back out.
- Handle 1k–5k contacts smoothly (heavy LinkedIn/Gmail/Apple Contacts imports).

## Non-goals

- Semantic zoom (zoom-level-dependent rendering).
- Re-seeding ego networks on click (graph content never changes on selection).
- A third "everything" mode — the current filter-everything graph is removed.
- Engine change (Sigma.js stays; sufficient at this scale).

## 1. Architecture

The Network page shell stays (`NetworkHeader`, `NetworkGraphContainer`). Changes:

- `useNetworkState` is rewritten around `mode: 'company' | 'tags'`, replacing the
  `selectedRelations` array, the degrees selector, and `KnowledgeGraphView`'s
  derived-seed-mode sniffing. The existing `GraphSeedMode` values
  `'workRelationships'` / `'tagLinked'` map from the two modes; `'allRelationships'`
  is deleted.
- `KnowledgeGraphView`'s five filter props collapse into one `mode` prop plus a
  Company-mode `showPastEmployment` toggle. `graphFilters.ts` shrinks to per-mode
  helpers.
- `SigmaCameraControls` (in `SigmaGraphCanvas.tsx`) gains `focusNode(nodeId)` and
  `resetView()`. Camera logic lives where the Sigma instance lives.
- The graph loads **fully per mode** (all contacts + companies, or all contacts +
  tags) — no expand-on-click. ForceAtlas2 (already a dependency,
  `graphology-layout-forceatlas2`) runs to convergence off-frame at load, then
  positions freeze. Frozen positions are the precondition for a reliable focus camera.

Position ownership is serialized to avoid fighting actors: layout runs once and
freezes → camera animates over frozen positions → any manual gesture (wheel, drag,
zoom buttons) cancels an in-flight camera animation (Sigma native behavior).

## 2. Mode definitions

### Company mode

- Nodes: contacts + companies (companies sized by headcount).
- Edges: `works_at` — solid for current employment, dashed/faded for past
  (reuse `drawDashedEdges.ts`). Interpersonal work edges (`reports_to`, `manages`,
  `colleagues`) render as thin secondary edges between contacts.
- Toggle: "show past employment" (default on).

### Tag mode

- Nodes: contacts + tag hubs sized by `sqrt(contact count)`.
- Edges: `tagged_with` only. Multi-tagged contacts settle between their tag hubs
  under ForceAtlas2.

### Both modes

- `removeInsignificantHubs` decluttering stays, but min-connections must count
  **contact↔hub edges** (mode topology): a mode that seeds only one side of a
  relation makes hub↔hub edge counts structurally zero (known trap).
- `removeOrphanedNodes` hides contacts with no edge in the current mode (see §5).

## 3. Focus camera

- **Click a node** → it becomes `selectedNodeId`. Compute the bounding box of the
  node + its **visible** direct neighbors (visible-only: Sigma's extent calculation
  counts hidden nodes and would over-zoom-out), then `camera.animate({x, y, ratio})`
  with ~15% padding, ~300ms ease. Non-neighborhood nodes dim to ~15% opacity via the
  existing hover-dimming reducer, driven by selection (selection wins over hover).
  `NodeDetailsPanel` opens as today.
- **Click another node while focused** → camera animates directly to the new
  neighborhood (no intermediate zoom-out) — fluid hopping contact → company →
  colleague.
- **Click empty canvas or Escape** → selection clears, camera animates back to the
  full visible extent, dimming lifts.
- Interaction grammar: hover = preview (light dim, no camera move); click =
  commitment (dim + camera move).
- Search-result selection triggers the same `focusNode` path — one focus mechanism,
  two entry points.

## 4. Controls & UI

- **Header**: segmented mode toggle **[Companies | Tags]** — keyboard-accessible,
  `aria-pressed`, i18n keys under the `network` namespace. Search and Refresh stay.
- **Per-mode**: Company mode's "past employment" toggle. No other filters survive.
- **Removed**: degrees selector, relation-type checkboxes, job-title/company/tag
  filter inputs, legend-click filtering. `GraphLegend` becomes purely informational.
- **Kept**: zoom in/out/reset buttons as manual overrides.
- **Node details**: unchanged for contacts. Company/tag nodes show a member list;
  clicking a member hops focus to them.

## 5. Empty, edge & error states

- **No companies / no tags** → mode-specific empty state with CTA ("Import from
  LinkedIn" / "Tag your contacts"), never a blank canvas.
- **Orphans** → hidden by default, with a count chip ("N contacts not shown — no
  tags") so data never silently disappears.
- **Mode switch while focused** → if the selected node exists in the new mode
  (contacts do; companies/tags don't), re-focus after the new layout settles;
  otherwise clear selection and show full extent.
- **Layout settling** → nodes render at seeded positions with the existing loading
  affordance; focus clicks during settle are queued until positions freeze.
- **Fetch failure** → existing `KnowledgeGraphView` error state unchanged.

## 6. Testing

- **Unit**: per-mode graph builders (node/edge sets, current-vs-past styling flags,
  hub pruning counting contact↔hub edges); focus bounding-box math (visible-only
  extent, padding, single-node case with all neighbors hidden).
- **Component** (vitest + happy-dom): mode toggle swaps datasets; node selection sets
  dim state and calls `focusNode`; stage click clears; search-result selection
  focuses.
- **e2e** (Playwright): one flow per mode — switch mode, click node, assert camera
  ratio changed and details panel opened, click empty space, assert camera reset.
  Existing graph e2e specs updated for removed filter controls.
- **CI gates**: diff coverage ≥80% on changed lines; `check:components` size limits
  (shrinking `KnowledgeGraphView` helps both).

## Decisions log

| Decision | Choice | Rejected alternatives |
| --- | --- | --- |
| Scope | Replace filter-everything graph | Add as third mode; separate page |
| Focus model | Camera-only focus over static full graph | Re-seed ego network; semantic zoom |
| Company mode content | Current + past employment, styled | Current only; companies as halo clusters |
| Tag representation | Tag hub nodes | Tag-colored clusters; zoom-dependent hybrid |
| Scale target | 1k–5k contacts | — |
| Implementation | Evolve existing Sigma stack | Fresh rebuild in graph-mode/; GPU engine |
