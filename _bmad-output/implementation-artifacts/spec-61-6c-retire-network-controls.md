---
title: 'Story 61.6c — Retire classic Network controls + unify the relation-filter producer'
type: 'refactor'
created: '2026-07-30'
baseline_revision: '3aeb8e112' # sequential split of 61.6 — runs after 61-6a/b
parent_spec: 'spec-61-6-retire-the-old-graph.md'
split_of: '61-6-retire-the-old-graph'
split_order: 'c of a→b→c→d→e'
status: 'backlog'
warnings: ['split-from-oversized-parent']
---

<intent-contract>

## Intent

**Problem:** The classic `/network` page still carries a depth selector and relation-type checkboxes — the last surface of the old N-hop, checkbox-filtered graph. The checkboxes are the classic host's producer of `filterByRelationType`; removing them without a replacement leaves classic mode passing `undefined`, i.e. every edge type unfiltered.

**Approach:** Delete the depth and relation controls, and extract the mode→relations derivation (`VIEW_MODE_RELATIONS`, currently inline in `GraphModeCanvas`) into a shared leaf module so **both** hosts derive the relation filter from one source. The new leaf must land in the same change that removes the checkboxes.

## Boundaries & Constraints

**Always:**

- `filterByRelationType` — the prop, the threading, and every consumer — **stays**. Only its _checkbox producer_ dies. `GraphModeCanvas.tsx:28-33` derives it from the active mode; that derivation becomes the single producer for both hosts.
- Classic `/network` keeps rendering the graph and stays routed (reachable via the `/reports` redirect and Dashboard bookmarks even though its nav item is commented out).
- Keep `refreshKey`, `refresh`, `selectedEntityId`, `setSelectedEntityId` in `useNetworkState` — all live.
- The NEW `graphModeRelations.ts` must import `GraphNodeMode` from `useExpandCollapseGraph.positionCache` (its existing home — **do not relocate `GraphNodeMode`**; 11 non-test modules import it from there). A leaf module (not a component export) keeps `pages/` out of a new import cycle.
- Every deletion is a deletion. No shims.

**Never:**

- Do not remove the classic Network page or its `/network` route.
- Do not reintroduce N-hop ego exploration; the degrees drop is deliberate.

## I/O & Edge-Case Matrix

| Scenario                       | Input / State                    | Expected Output / Behavior                                            | Error Handling    |
| ------------------------------ | -------------------------------- | --------------------------------------------------------------------- | ----------------- |
| Node click, classic `/network` | Click a node on the classic host | Dimming + focus camera; relation filter derived from the active mode  | No error expected |
| Mode switch                    | Toggle Company ↔ Tag             | Relation filter re-derived from the new mode for both hosts           | No error expected |
| Network page after this story  | User inspects controls           | No degrees selector or relation-type checkboxes; search still present | —                 |

</intent-contract>

## Code Map

**Group B — classic Network page controls (degrees, relation checkboxes)**

- `src/renderer/src/pages/Network/components/DepthControl.tsx`, `.../RelationsFilter.tsx` -- **DELETE both files.**
- `src/renderer/src/pages/Network/useNetworkState.ts` -- delete `degrees`/`setDegrees` (`:5`, `:37-38`) and `relationTypeOptions`/`toggleRelation`/`selectedRelations` (`:6-9`, `:13-30`). Keep `refreshKey`, `refresh`, `selectedEntityId`, `setSelectedEntityId`.
- `src/renderer/src/pages/Network/NetworkControls.tsx` -- reduces to `SearchInput` only (props 18 → ~11). Inline the pass-through wrapper if nothing remains.
- `src/renderer/src/pages/Network.tsx` -- drop the deleted props (`:11`, `:13`, `:26-29`, `:34-35`, `:113-118`, `:135`). It must now source `filterByRelationType` from the shared mode derivation, not from `selectedRelations`.
- `src/renderer/src/hooks/domain/graphModeRelations.ts` -- **NEW leaf module.** Export `relationsForMode(mode: GraphNodeMode): string[]`, moving `VIEW_MODE_RELATIONS` out of `graph-mode/GraphModeCanvas.tsx:28-33` so both hosts derive the relation filter from one source. Import the type from `useExpandCollapseGraph.positionCache`.
- `src/renderer/src/stores/ui/types.ts` / `graphSlice.ts` -- delete the fully dead store twins `degrees`, `selectedRelations`, `selectedTags` and actions `setGraphDegrees`, `setGraphRelations`, `setGraphTags` (`graphSlice.ts:24`, `:27`, `:155-160`).

**Tests + i18n (slice of Groups I/J):**

- DELETE blocks: `uiStore.test.ts` degrees blocks (`:954-968`).
- i18n: delete `network.{depth,relations,worksAt,tags,reportsTo,managerOf,colleagues}` from `en.json` + `fr.json` + `tests/setup/i18n-setup.ts`. **Grep each key for other consumers first** — `network.tags` in particular is a plausible collision. Any key deleted must be deleted from **both** locales (`locale-parity.test.ts`).

## Tasks & Acceptance

**Execution:**

- [ ] `graphModeRelations.ts` (**NEW**) + `GraphModeCanvas.tsx` -- extract `relationsForMode` and consume it from the graph-mode host — **must land before the Network trim below.**
- [ ] `pages/Network/` -- delete `DepthControl`/`RelationsFilter`; trim `useNetworkState`/`NetworkControls`/`Network.tsx`; source `filterByRelationType` from `relationsForMode`; keep live refresh/selection state.
- [ ] `stores/ui/types.ts`, `graphSlice.ts` -- delete the dead `degrees`/`selectedRelations`/`selectedTags` fields and actions.
- [ ] i18n `network.*` orphan keys from all three bundles.
- [ ] Tests per the slice above.

**Acceptance Criteria:**

- Given the Network page, then no degrees selector or relation-type checkboxes exist; zoom in/out/reset still work.
- Given the classic `/network` page in either mode, then edges are filtered by the mode-derived relation set — not left unfiltered by a missing producer.
- Given a mode switch, then the relation filter is re-derived from the new mode for both hosts.
- Given `locale-parity.test.ts`, then en and fr remain symmetric after the key deletions.
- Given `npm run typecheck` and `npm run lint`, then both are clean.

## Verification

- `npm run typecheck` / `npm run lint` — clean
- `npx vitest run tests/unit/stores tests/unit/architecture/locale-parity.test.ts` — green
- Manual: `/network` renders the graph with mode-derived edge filtering; no depth/relation controls
