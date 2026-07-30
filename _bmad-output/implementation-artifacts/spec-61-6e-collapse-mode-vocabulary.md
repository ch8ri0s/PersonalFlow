---
title: 'Story 61.6e — Collapse the mode vocabulary + retire the duplicate detail panel'
type: 'refactor'
created: '2026-07-30'
baseline_revision: '3aeb8e112' # sequential split of 61.6 — runs LAST (a→b→c→d→e); cross-cutting, so after the others slim their files
parent_spec: 'spec-61-6-retire-the-old-graph.md'
split_of: '61-6-retire-the-old-graph'
split_order: 'e of a→b→c→d→e'
status: 'backlog'
warnings: ['split-from-oversized-parent', 'cross-cutting-type-collapse']
---

<intent-contract>

## Intent

**Problem:** Two leftovers of the old graph remain: a third `allRelationships` view mode that makes `GraphViewMode` a 3-value type overlapping the 2-value `GraphNodeMode`, and an unstyled duplicate `NodeDetailsPanel` that renders a raw i18n key and double-mounts with Story 61.4's `NodeDetailOverlay` on every graph-mode click.

**Approach:** Collapse the three overlapping mode types onto one (`GraphNodeMode`), remove `allRelationships`, and delete the duplicate detail panel. This is the cross-cutting cleanup, so it runs **last** — after 61.6a–d have already slimmed the files it touches. The `allRelationships` **allowlist coercion** stays: it is the only reason removing the union member is safe on disk.

## Boundaries & Constraints

**Always:**

- `normalizeGraphNodeMode` (`useGraphNodeModePersistence.ts:76-80`) survives **verbatim**, including its "never throws / legacy `allRelationships` falls back" contract. It is an allowlist — the only coercion between the free-form setting `app.networkGraphMode` and `getDeclutterPolicy`, which Story 61.5 made **throw** on an unknown mode. Feeding a store value straight through crashes the canvas on a stale setting.
- **Do not re-literalize `LEGACY_DEFAULT_GRAPH_VIEW_MODE`** (`useGraphNodeModePersistence.ts:45`) — it is derived from the slice default and must stay derived for the "another surface chose deliberately" guard.
- `useUIStore` has **no `persist` middleware** — `graphViewMode` never touches disk. The only on-disk value is `app.networkGraphMode`, guarded by `normalizeGraphNodeMode`. **No migration script needed.**
- Every deletion is a deletion. No shims.

**Never:**

- Do not delete or inline `normalizeGraphNodeMode`.
- Do not relocate `GraphNodeMode` from `useExpandCollapseGraph.positionCache` (11 non-test importers).

## I/O & Edge-Case Matrix

| Scenario                         | Input / State                                           | Expected Output / Behavior                                                     | Error Handling                        |
| -------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------- |
| Stale persisted mode             | setting `app.networkGraphMode` === `'allRelationships'` | Coerced to `workRelationships`; canvas renders normally                        | Must never reach `getDeclutterPolicy` |
| Non-string / null persisted mode | setting absent or malformed                             | Coerced to default; no throw                                                   | Same allowlist path                   |
| Node click, panel                | Click a node in graph mode                              | Exactly **one** detail surface renders (`NodeDetailOverlay`)                   | —                                     |
| Classic `/network` node click    | Click a node on the classic host                        | Loses its node-detail surface (never passed `onNodeClick`) — flagged, accepted | —                                     |

</intent-contract>

## Code Map

**Group E — `allRelationships` and the three overlapping mode types**

- `src/renderer/src/stores/ui/types.ts:19-22` -- collapse the 3-value `GraphViewMode` onto the 2-value `GraphNodeMode`; `stores/ui/graphSlice.ts:25` default → `'workRelationships'`.
- `src/renderer/src/hooks/domain/useGraphSeed.ts:220-223` -- delete the third `GraphSeedMode` copy and the `viewMode = 'allRelationships'` default param (`:227`, `:261-263`).
- `src/renderer/src/components/sidebar/GraphSidebar.tsx:84-101` -- delete the third view-mode card (testid `graph-sidebar-viewmode-allRelationships`).
- Type-collapse touch list: `stores/ui/types.ts` (19-22, 41, 101), `graphSlice.ts` (11, 25, 173), `stores/uiStore.ts:38`, `stores/index.ts:22`, `graph-mode/GraphModeCanvas.tsx` (21, 28), `GraphSidebar.tsx` (13, 75-101), `useGraphSeed.ts` (220-230, 241), `useGraphDeclutterDisclosure.ts` (26, 68, 141), `hooks/domain/index.ts:60`, `useGraphNodeModePersistence.ts`. **(Line numbers are pre-61.6a–d; re-locate.)**

**Group H — duplicate node-detail panel** _(deliberate reading — flag for review)_

- `src/renderer/src/components/RelationshipGraph/NodeDetailsPanel.tsx` -- **DELETE.** Mounted at `KnowledgeGraphView.tsx` with `connections={[]}`; `useGraphSelectionDetails.ts` hands it `properties: {}`; its classNames appear in no CSS; its bridge chip calls `nodeDetails.connectsCommunities` / `nodeDetails.bridgeContact`, which exist in **neither** locale. In graph mode it renders _simultaneously_ with `graph-mode/overlays/NodeDetailOverlay.tsx` on one click.
- `src/renderer/src/components/RelationshipGraph/useGraphSelectionDetails.ts` -- **DELETE** (sole consumer is the panel).
- `src/renderer/src/components/RelationshipGraph/index.ts` -- drop the `NodeDetailsPanel` export.
- **Consequence to confirm at review:** classic `/network` loses its only node-detail surface (it never passes `onNodeClick`, so never mounts the overlay). Accepted per the deferred-work ledger's assignment of this panel to 61.6.

**Tests + i18n (slice of Groups I/J):**

- UPDATE: `uiStore.test.ts:946` (`defaults to allRelationships` → `workRelationships`), fixtures `:57-59`, `:1089-1090`; `uiStore.viewMode.test.ts` (`:72`, `:76`).
- **KEEP — do not delete:** `useGraphNodeModePersistence.test.ts:55`, `:167` (legacy `allRelationships` coercion) — this story's regression guard.
- i18n: delete `graphMode.sidebar.allRelationships` / `allRelationshipsDesc` from `en.json` + `fr.json` + `tests/setup/i18n-setup.ts` (both locales; parity asserted).
- e2e: `graph-mode-aware-layout.spec.ts` `switchToFilterMode()` (`:164-206`) → two modes; retarget the mode-loop tests. `GraphModePage.ts` — drop `'allRelationships'` from the union (`:16`); delete zero-caller helpers.

## Tasks & Acceptance

**Execution:**

- [ ] `stores/ui/types.ts`, `graphSlice.ts`, `stores/uiStore.ts`, `stores/index.ts` -- collapse `GraphViewMode` onto `GraphNodeMode`, drop `allRelationships`.
- [ ] `useGraphSeed.ts`, `useGraphDeclutterDisclosure.ts`, `GraphModeCanvas.tsx`, `hooks/domain/index.ts` -- consume the single mode type; delete the third `GraphSeedMode` copy.
- [ ] `GraphSidebar.tsx` -- delete the third view-mode card.
- [ ] `NodeDetailsPanel.tsx`, `useGraphSelectionDetails.ts`, `index.ts` -- delete the panel, its data hook, and its export.
- [ ] i18n + tests + e2e per the slices above; **keep** the two legacy-mode `useGraphNodeModePersistence` tests.

**Acceptance Criteria:**

- Given `grep` across `src/`, then `allRelationships` has no definitions and no callers **except** inside `normalizeGraphNodeMode`'s allowlist coercion.
- Given `app.networkGraphMode === 'allRelationships'` on disk, then it coerces to `workRelationships` and the canvas renders (never reaches `getDeclutterPolicy`).
- Given a node click in graph mode, then exactly **one** detail surface renders.
- Given `locale-parity.test.ts`, then en and fr remain symmetric after the key deletions.
- Given `npm run typecheck` and `npm run lint`, then both are clean.
- Given `npm run check:components`, then the total violation set is **strictly smaller than the 69-entry baseline** with no new entry attributable to Epic 61.6.

## Verification

- `npm run typecheck` / `npm run lint` — clean
- `npx vitest run tests/unit/stores tests/unit/hooks tests/unit/architecture/locale-parity.test.ts src/renderer/src/hooks/domain/__tests__` — green
- `npm run check:components` — total < 69
- `grep -rn 'allRelationships' src/` — only inside `normalizeGraphNodeMode`
