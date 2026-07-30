---
title: 'Story 61.6d — Retire legend-click filtering + dead filter paths (kill 2 import cycles)'
type: 'refactor'
created: '2026-07-30'
baseline_revision: '3aeb8e112' # sequential split of 61.6 — runs after 61-6a/b/c
parent_spec: 'spec-61-6-retire-the-old-graph.md'
split_of: '61-6-retire-the-old-graph'
split_order: 'd of a→b→c→d→e'
status: 'backlog'
warnings: ['split-from-oversized-parent']
---

<intent-contract>

## Intent

**Problem:** The legend still filters on click (a `<button>` with `aria-pressed` and active styling), `KnowledgeGraphView` still carries never-passed `filterByJobTitle`/`filterByCompany`/`filterByTag` props, and `graphFilters.ts` still ships the dead branches and exports (`removeInsignificantHubs`, `removeOrphanedNodes`) those props fed. Removing the legend's props also breaks two madge import cycles that route through `GraphLegend.tsx`.

**Approach:** Make the legend informational, delete the dead filter props/paths, and take the near-free import-cycle win (5 → 3 cycles) that lives in the same file.

## Boundaries & Constraints

**Always:**

- `GraphLegend` stays and keeps exporting `ENTITY_COLORS` (5 consumers). Only its click-to-filter behaviour goes.
- `applyGraphFilters` and `applyGraphFiltersWithCenter` stay live — they never call the deleted helpers.
- **Keep `showOnlyCurrentEmployment`** on `KnowledgeGraphView` (`:116-118`) — it is live, derived from the past-employment toggle.
- In `KnowledgeGraphView`, **collapse the filter memo to its else-branch — do not delete it**: it still feeds `activeFilterOptions` and the whole live filter pipeline.
- Every deletion is a deletion. No shims.

**Never:**

- Do not delete `applyGraphFilters`, `showOnlyCurrentEmployment`, or `countVisible*`.
- Do not chase unrelated `check:components` violations. Do not fix the three backend cycles (apple-contacts, sync, linkedin) — out of scope.

## I/O & Edge-Case Matrix

| Scenario               | Input / State                             | Expected Output / Behavior                                                   | Error Handling    |
| ---------------------- | ----------------------------------------- | ---------------------------------------------------------------------------- | ----------------- |
| Legend edge-type click | User clicks a legend entry in either mode | Nothing filters; no `aria-pressed`, no active styling — purely informational | No error expected |

</intent-contract>

## Code Map

**Group C — job-title / company / tag filter inputs (props with no UI)**

- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` -- delete the never-passed props `filterByJobTitle`, `filterByCompany`, `filterByTag` (`:66-69`, `:90-93`, `:174-192`). **Keep `showOnlyCurrentEmployment`.**
- `src/renderer/src/components/RelationshipGraph/graphFilters.ts` -- delete the corresponding branches (`:16-18`, `:44-55`, `:185-231`, `:283-296`) and the dead exports `removeInsignificantHubs` (`:69`) and `removeOrphanedNodes` (`:110`) — both have zero callers. **`applyGraphFilters` itself stays live.**

**Group D — legend-click filtering (also kills 2 import cycles)**

- `src/renderer/src/components/RelationshipGraph/GraphLegend.tsx` -- delete `EDGE_TYPE_FILTER` (`:31-37`), the `filterOptions`/`onFilterChange` props (`:76-78`), `activeRelationTypes`/`isEdgeTypeActive` (`:92-98`), `handleEdgeTypeClick` (`:100-104`), and the `<button>` wrapper with its `onClick`/`aria-pressed`/active classes (`:131-157`) — revert to a plain non-interactive element. **Keep the `ENTITY_COLORS` export.**
  - Removing the props deletes `import type { GraphFilterOptions } from '../../hooks/domain/useExpandCollapseGraph'` (`:12`) → **kills madge cycle 4**.
  - Additionally change `:11` from the barrel `'../../hooks'` to the leaf `'../../hooks/app/useTranslation'` → **kills madge cycle 5**. Both cycles route through this file.
- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` -- delete `legendFilterOverride` / `handleLegendFilterChange` (`:154-165`) and the override branch of the filter memo (`:170-173`). **Collapse the memo to its else-branch.** Drop the two props at the render site (`:449-453`). **(Line numbers are pre-61.6a/c; re-locate.)**

**Tests (slice of Groups J/K):**

- DELETE blocks: `graphFilters.test.ts` (`:160-200` orphans, `:215-320` insignificant hubs, `:321-366`, `:368-401`).
- UPDATE: `KnowledgeGraphView.sigma.test.tsx:425` (`filterByRelationType` semantics after the memo collapse).
- NEW: a test asserting a legend click changes no filter state.

## Tasks & Acceptance

**Execution:**

- [ ] `GraphLegend.tsx` -- strip click-to-filter; switch `useTranslation` to the leaf import — informational legend **and** removes both graph import cycles.
- [ ] `KnowledgeGraphView.tsx` -- delete `legendFilterOverride` and the three never-passed filter props; collapse the filter memo to its else-branch.
- [ ] `graphFilters.ts` -- delete `removeInsignificantHubs`, `removeOrphanedNodes`, and the job-title/company/tag branches.
- [ ] Tests per the slice above (incl. the new legend-no-filter test).

**Acceptance Criteria:**

- Given the graph in either mode, when a legend edge-type entry is clicked, then no filtering occurs and the entry exposes no pressed/active state.
- Given `grep` across `src/`, then `removeInsignificantHubs` and `removeOrphanedNodes` have no definitions and no callers.
- Given `npm run check:circular`, then the two graph cycles through `GraphLegend.tsx` are gone and the total is **3, down from 5** (survivors: apple-contacts, sync, linkedin).
- Given `npm run typecheck` and `npm run lint`, then both are clean.

## Verification

- `npm run typecheck` / `npm run lint` — clean
- `npm run check:circular` — **3** cycles; neither `GraphLegend` cycle present
- `npx vitest run tests/unit/components/RelationshipGraph tests/unit/renderer` — green
