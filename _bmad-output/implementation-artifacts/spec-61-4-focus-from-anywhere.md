---
title: 'Story 61.4 — Focus from anywhere (search, member lists, mode switch)'
type: 'feature'
created: '2026-07-28'
baseline_revision: '5c33942da59fe4faca7bdd96dd18df2551d00323'
status: 'done' # shipped c12b6a6f4; owed adversarial review ran 2026-08-01 (db1cc9876); merged to dev via PR #720 (2026-08-07)
review_loop_iteration: 1
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-61-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-61-3-focus-driven-camera.md'
  - '{project-root}/src/renderer/CLAUDE.md'
warnings:
  - multiple-goals
  - oversized
---

<intent-contract>

## Intent

**Problem:** Story 61.3 made _clicking_ a node drive the camera, but every other route to a node is broken or absent: the classic Network page's search calls `refresh()` (`Network.tsx:76`), remounting the graph via `key={refreshKey}` (`:115`) and destroying the frozen layout 61.1 built; graph mode's search overlay re-seeds a 2-hop network (`GraphSearchOverlay.tsx:43-49`) instead of focusing; company/tag panels collapse their members into one non-interactive string (`NodeDetailOverlay.tsx:194-207`); and a mode switch discards focus through a path that bypasses `clearFocus` (`useFocusCamera.ts:106-117`), leaving a stale details panel open.

**Approach:** One focus entry point, reached three new ways. Expose the canvas's _own_ click handler plus the post-reducer visibility predicate through the existing imperative-ref seam, point search, member lists and mode switching at it, and decide "is this match in the current view?" and "what happens to focus across a mode switch?" in two pure, unit-tested modules.

## Boundaries & Constraints

**Always:**

- "Identical focus path" means **invoking** `SigmaGraphCanvas`'s own `handleNodeClick` (`:379-397`), never re-implementing it. That one function owns dimming (`expandCollapse.selectNode`), expansion, the inferred-edge overlay, and the `onNodeClick` prop that reaches `enrichedNodeClick` → `requestFocus` + panel. `KnowledgeGraphView.enrichedNodeClick` (`:260-279`) is only the outer half and **does not dim** — routing search/member clicks there instead would silently ship focus without dimming.
- Visibility is the post-`nodeReducer` flag `renderer.getNodeDisplayData(id)?.hidden !== true`, per the rule already documented at `sigmaFocusControls.ts:42-58`. It is the only source that collapses graphology's `hidden`, the reducer's filter / past-employment / tag hides and the seed exemptions into one boolean. **Never** derive a second predicate from entity type + mode.
- Node ids are raw entity ids, identical in both modes (`useGraphSeed.ts:151` `id: entity.id`), so `focusedNodeId` is reusable across a mode switch with no id mapping.
- Selecting a not-in-view match is a **deliberate** no-op: camera, dimming, chip and selection all untouched. Do not rely on the accidental no-op (`sigmaFocusControls.focusNode` guards only `hasNode`, so a hidden node yields an empty point set and no camera move — but still sets `focusedNodeId` and dims everything).
- All new decision logic lives in pure modules with no Sigma, graphology or React import. `SigmaGraphCanvas.tsx` is coverage-excluded (`vitest.config.ts:74-79`) **and** sits at ~662 of its `max-lines: 700` budget (`eslint.config.js:490`) — additions there are thin wiring only, ≤5 lines.
- `NodeDetailOverlay.tsx` is at 391 code-lines against a 400-line `check:components` warning threshold (`scripts/check-component-sizes.cjs:12-17`, `:178`), so the member list must be **extracted** to a child component, not added inline. Its JSX depth cap is 6.
- New user-facing strings land in `en.json`, `fr.json` **and** `tests/setup/i18n-setup.ts` (its `graphMode` bundle is a subset — omitting it renders raw keys under happy-dom; omitting `fr.json` fails `tests/unit/architecture/locale-parity.test.ts`).
- Any `.sort()` takes an explicit comparator (S2871); no nested ternaries (S3358); new functions under cognitive complexity 15 (S3776).

**Block If:**

- `SigmaGraphCanvas.tsx` cannot absorb the two new ref methods within its ~38 countable lines of `max-lines` headroom without restructuring code this story does not own.
- The mode-switch re-focus cannot be made to wait for the **new** graph's `layoutSettled` false→true transition without editing `useFocusCamera`'s graph-identity discard (`:106-117`), whose header comment records that an undrained queue hangs forever because the chunked layout runner's `cancel()` never fires `onComplete`.

**Never:**

- No trigger/keybinding for `openGraphSearch`. Verified: it has no production caller (only `types.ts:88` + `graphSlice.ts:68-75` and tests), so `GraphSearchOverlay` is unreachable today and ⌘K opens the _global_ CommandPalette. Resolving that two-palette collision is a UX decision outside these ACs — retarget the overlay's `handleSelect` so it is correct when reached, and record the missing trigger as deferred work.
- No CommandPalette change. `useCommandPaletteLogic.ts:333-340` navigates, which is a dead click while `viewMode === 'graph'` (`AppRoutes.tsx:124-130`); it is the app-wide palette, not "the graph search".
- No member list in the classic `NodeDetailsPanel`. Verified unstyled — none of `node-details-panel` / `connections-list` / `bridge-indicator` appear in any `.css` under `src/` — and it is fed `connections={[]}` (`KnowledgeGraphView.tsx:336`) with `properties: {}` (`:205`). Converging the two panels belongs to 61.6. AC3 is delivered in `NodeDetailOverlay`.
- No count chip, pruning change, or mode-specific empty state — Story 61.5.
- No removal of the degrees selector, relation-type checkboxes or filter inputs — Story 61.6.
- No change to what `expandCollapse.handleNodeClick` fetches, and no edge dimming.

## I/O & Edge-Case Matrix

Two pure modules. `isVisible` is the injected visibility probe.

| Scenario                            | Input / State                                           | Expected Output / Behavior                                 | Error Handling |
| ----------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------- | -------------- |
| Result visible in current mode      | `isVisible(id) === true`                                | `notInThisView: false`                                     | none           |
| Result absent from the graph        | `isVisible(id) === false` (no node)                     | `notInThisView: true`                                      | none           |
| Result present but reducer-hidden   | `isVisible(id) === false` (orphan / pruned / filtered)  | `notInThisView: true`                                      | none           |
| No probe available                  | `isVisible` is `undefined` (canvas unmounted, ref null) | every result `notInThisView: false` — never falsely flag   | no throw       |
| Empty result list                   | `[]`                                                    | `[]`                                                       | no throw       |
| Mode switch, focused Contact        | `{ nodeId, entityType: 'Contact' }`                     | `{ action: 'refocus', nodeId }`                            | none           |
| Mode switch, focused Company or Tag | `entityType: 'Company' \| 'Tag'`                        | `{ action: 'reset' }` — clear selection, frame full extent | none           |
| Mode switch, unknown entity type    | `entityType` absent or `''`                             | `{ action: 'reset' }` — fails **closed**                   | no throw       |
| Mode switch, nothing focused        | `nodeId === null`                                       | `{ action: 'none' }`                                       | none           |
| Re-focus target hidden in new mode  | armed `refocus`, `isVisible(nodeId) === false` at fire  | degrades to `reset` — no camera move to an invisible node  | none           |

</intent-contract>

## Code Map

- `src/renderer/src/components/RelationshipGraph/graphSearchVisibility.ts` -- **NEW.** Pure: `annotateSearchResults(results, isVisible?)` → `Array<T & { notInThisView: boolean }>`. Generic over the result shape so both shells' result types work unchanged. No Sigma/React import.
- `src/renderer/src/hooks/domain/modeFocusHandoff.ts` -- **NEW.** Pure: `decideModeSwitchFocus({ focusedNodeId, focusedEntityType })` → `{ action: 'refocus' | 'reset' | 'none'; nodeId?: string }`, plus `MODE_PORTABLE_ENTITY_TYPES = ['Contact']` (Contacts are the only type both modes seed — `useGraphSeed.ts:177-194` vs `:202-218`, and `MODE_ENTITY_ALLOWLIST` at `useExpandCollapseGraph.seedEdges.ts:199-203`).
- `src/renderer/src/hooks/domain/useModeFocusHandoff.ts` -- **NEW.** The two-phase wait: on `graphNodeMode` change capture the decision, then arm on the new graph's `layoutSettled === false` and fire on `true`. Fires `requestFocus(nodeId)` or `resetView()`. Drops the intent on a further mode change or unmount. Leaf module — must not import `SigmaGraphCanvas` (`.sentrux` cycle cap).
- `src/renderer/src/components/RelationshipGraph/sigmaFocusControls.ts` -- add `isNodeVisible(nodeId)` to `FocusCameraOperations`/`createFocusCameraOperations` (`:25-30`, `:67-113`), reusing the existing `getNodeDisplayData` rule at `:50-58`. Coverage-included, so the predicate is testable here rather than in the canvas.
- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` -- extend `SigmaCameraControls` (`:40-49`) with `selectNode(nodeId)` and `isNodeVisible(nodeId)`; populate both at the existing ref site (`:705-713`) as `selectNode: handleNodeClick` and from `createFocusCameraOperations`. **Thin wiring only** — ~38 countable lines of headroom, one `sonarjs/cognitive-complexity` suppression already banked (`eslint-suppressions.json:362`).
- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` -- new optional props `graphFocusRef` and `onGraphRevisionChange`. Populate `graphFocusRef` with `{ focusEntity, isEntityVisible }` where `focusEntity` guards on visibility then calls `cameraRef.current.selectNode(id)` — delegating to the real click path so "identical" is structural. Capture `focusedEntityTypeRef` inside `enrichedNodeClick` (`:272-275` already reads `entityType`) — it must be captured **before** the graph is replaced, and every focus route funnels through this one handler. Mount `useModeFocusHandoff`; clear selection immediately on a `reset` decision. `handleFocusCleared` (`:213`) also clears the type ref.
- `src/renderer/src/pages/Network.tsx` -- `handlePickEntity` (`:68-77`) stops calling `refresh()` — that remount is what destroys the frozen layout — and calls `graphFocusRef.current?.focusEntity(id)` instead. Owns `graphFocusRef` + `graphRevision`, and memoizes annotated results keyed on `[results, graphRevision]`. `selectedEntityId` stays as-is: it is read only by `useBootstrapEntity`'s own guard.
- `src/renderer/src/pages/Network/NetworkGraphContainer.tsx` -- drill `graphFocusRef` and `onGraphRevisionChange` through to `KnowledgeGraphView` (`:18-21`).
- `src/renderer/src/pages/Network/NetworkControls.tsx` + `src/renderer/src/pages/Network/components/SearchInput.tsx` -- results carry `notInThisView`; render a badge next to the existing semantic badge (`SearchInput.tsx:146-155` is the precedent for markup, `aria-label` and `data-testid`) and skip the camera on select. Do **not** copy that badge's hardcoded English aria suffix.
- `src/renderer/src/graph-mode/GraphModeCanvas.tsx` -- owns `graphFocusRef` + `graphRevision` and passes focus/visibility callbacks to both lazy overlays (it is the common parent of `KnowledgeGraphView` `:64-69`, `GraphSearchOverlay` `:74` and `NodeDetailOverlay` `:79`, so no store-held callables are needed).
- `src/renderer/src/graph-mode/overlays/GraphSearchOverlay.tsx` -- `handleSelect` (`:43-49`) stops calling `setGraphCenterEntity` (a full re-seed with a different semantic) and calls `focusEntity` + `closeGraphSearch()`; results annotated and badged as above.
- `src/renderer/src/graph-mode/overlays/NodeDetailOverlay.tsx` -- replace `pushContactsRow`'s flattened string (`:194-207`) with the extracted member list for the Company (`works_at`) and Tag (`tagged_with`) branches (`:210-239`). `fetchRelatedContacts` (`:101-136`) already returns stable ids — reuse unchanged.
- `src/renderer/src/graph-mode/overlays/NodeDetailMemberList.tsx` -- **NEW.** Buttons per member carrying `contact.id`, with a translated heading, `notInThisView` state for members absent from the graph, and stable `key={contact.id}`. Extracted to respect the 400-line warning threshold and the JSX-depth-6 cap.
- `src/renderer/src/i18n/locales/en.json` -- `graphMode.search.*` at `:3077-3085` gains `notInView` + `notInViewHint`; `graphMode.nodeDetail.*` at `:3086-3094` gains `members.title` + `members.empty`. Mirror in `fr.json` and `tests/setup/i18n-setup.ts:973+`.
- `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` -- `MockSigma`/`mockCamera` (`:50-75`) must gain the new ref methods or every test here throws on mount.
- `tests/e2e/graph-interactions.spec.ts` -- the focus flow added by 61.3; extend it. Search ACs must drive the **classic** page search (graph mode's overlay is unreachable); member-list AC is graph-mode only.

## Tasks & Acceptance

**Execution:**

- [x] `src/renderer/src/components/RelationshipGraph/graphSearchVisibility.ts` -- **NEW.** `annotateSearchResults` per the I/O matrix, generic over the result shape, treating an absent probe as "not flagged" -- keeps badge logic out of two shells' components and testable without Sigma.
- [x] `src/renderer/src/hooks/domain/modeFocusHandoff.ts` -- **NEW.** `decideModeSwitchFocus` + `MODE_PORTABLE_ENTITY_TYPES`, failing closed to `reset` on an unknown entity type -- 61.2's `makeModeNeighborFilter` shipped failing _open_ and it was a review finding; do not repeat it.
- [x] `src/renderer/src/components/RelationshipGraph/sigmaFocusControls.ts` -- add `isNodeVisible` reusing the `getNodeDisplayData` rule -- one visibility source, in a coverage-included file.
- [x] `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` -- extend `SigmaCameraControls` with `selectNode` + `isNodeVisible` and populate them at the existing ref site -- exposing the canvas's own click handler is what makes the focus path identical rather than merely equivalent. Keep the diff ≤5 countable lines.
- [x] `src/renderer/src/hooks/domain/useModeFocusHandoff.ts` -- **NEW.** Two-phase arm-then-fire on the new graph's `layoutSettled` transition, degrading `refocus` to `reset` when the target is not visible in the new mode -- firing at mode-change time would drain against the outgoing graph while `cameraRef.current` is transiently null during Sigma re-creation (`SigmaGraphCanvas.tsx:754` → `:705-713`).
- [x] `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` -- add `graphFocusRef` + `onGraphRevisionChange`, capture `focusedEntityTypeRef` in `enrichedNodeClick`, mount `useModeFocusHandoff`, clear selection on `reset` -- one component owns the seam both shells consume; emit the revision from an effect keyed on `[layoutVersion, activeFilterOptions, showOnlyCurrentEmployment, graphNodeMode]` so badges re-render on every visibility-affecting input.
- [x] `src/renderer/src/pages/Network.tsx` + `.../Network/NetworkGraphContainer.tsx` -- own and drill the ref, replace `refresh()` in `handlePickEntity` with `focusEntity`, annotate results -- the remount is the bug: it discards 61.1's frozen positions on every search selection.
- [x] `src/renderer/src/pages/Network/NetworkControls.tsx` + `.../components/SearchInput.tsx` -- thread `notInThisView` and render the badge -- AC2's flag, modelled on the existing semantic badge.
- [x] `src/renderer/src/graph-mode/GraphModeCanvas.tsx` + `.../overlays/GraphSearchOverlay.tsx` -- own the ref, pass callbacks to both overlays, retarget `handleSelect` off `setGraphCenterEntity` onto `focusEntity` -- the overlay currently re-seeds instead of focusing, which is the wrong semantic even while unreachable.
- [x] `src/renderer/src/graph-mode/overlays/NodeDetailMemberList.tsx` -- **NEW**, plus wire it into `NodeDetailOverlay.tsx`'s Company/Tag branches -- clickable members with stable ids; extracted because the overlay has 9 lines before its size warning.
- [x] `src/renderer/src/i18n/locales/en.json`, `.../fr.json`, `tests/setup/i18n-setup.ts` -- add `graphMode.search.notInView`/`notInViewHint` and `graphMode.nodeDetail.members.title`/`empty` to all three -- omitting the test bundle renders raw keys; omitting `fr.json` fails locale parity.
- [x] `tests/unit/components/RelationshipGraph/graphSearchVisibility.test.ts` -- **NEW.** Every annotation row of the I/O matrix, including the absent-probe and empty-list cases.
- [x] `tests/unit/hooks/modeFocusHandoff.test.ts` -- **NEW.** Every decision row, including fail-closed on an unknown type.
- [x] `tests/unit/hooks/useModeFocusHandoff.test.ts` -- **NEW.** Cover: Contact re-focuses only after false→true on the new graph; firing is not attempted at mode-change time; a second mode change drops the intent; a hidden target degrades to `resetView`; unmount drops the intent.
- [x] `tests/unit/components/RelationshipGraph/sigmaFocusControls.test.ts` -- extend for `isNodeVisible`: visible, reducer-hidden, and absent-node cases.
- [x] `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` -- extend `MockSigma`/`mockCamera` with the new ref methods and assert `focusEntity` refuses a hidden node while delegating a visible one to `selectNode`.
- [x] `tests/unit/components/NodeDetailOverlay.test.tsx` -- extend the existing tag (`:60-108`) and company (`:139-176`) cases to assert per-member buttons and that clicking one invokes the focus callback with that member's id.
- [x] `tests/e2e/graph-interactions.spec.ts` -- add: classic search → select a visible result → camera ratio changes and no graph remount; select a Company result while Tag mode is active → badge present and ratio unchanged; graph mode, focus a company → click a member → focus hops; focus a contact → toggle mode → same contact re-focused after settle. Reuse `waitForStableLayout` from `tests/e2e/pages/GraphModePage.ts`.

**Acceptance Criteria:**

- Given a search result that is visible in the current mode, when it is selected in either shell, then the canvas's own click path runs — camera framing, the existing `shouldDim` dimming, focus chip and details panel — and the graph is **not** remounted or re-seeded.
- Given a search result that is not in the current view, when results render, then it carries a flagged badge with an accessible name, and selecting it leaves camera, dimming, chip and selection unchanged.
- Given a focused Company or Tag in graph mode, when its details panel renders, then each member is an individually focusable control, and activating one hops focus to that contact with the same animation, dimming and panel behavior as clicking the node.
- Given a focused Contact, when the mode is switched, then that same contact is re-focused once the **new** mode's layout settles — and if it is not visible in the new mode, the camera frames the full visible extent instead of moving to an invisible node.
- Given a focused Company or Tag, when the mode is switched, then selection and the details panel clear immediately and the camera frames the new mode's full visible extent using the shared `resetView` definition.
- Given a member listed in the panel that has no node in the graph (the IPC list is capped at 50 while expansion caps neighbors at 20), when it is activated, then nothing moves and it is flagged like a not-in-view search result.
- Given all of the above, when `npm run check:components` runs, then the violation/warning set is no larger than the 58/11 baseline and none of this story's files appear in it.

## Spec Change Log

- 2026-07-28 (implementation): the Design Notes' two-phase pseudocode arms only
  on an observed `layoutSettled === false`. That leaves a real hole a unit test
  caught: when a **second** mode switch lands while the layout is _already_
  unsettled, `false` never changes value, the `layoutSettled`-keyed effect never
  re-runs, and the intent is never armed — so it never fires. `useModeFocusHandoff`
  therefore arms at capture time with `armedRef.current = !layoutSettled`, which
  subsumes the pseudocode's arm-on-false branch. No contract change; the
  observable behaviour is still "fires only on the new graph's settle".

## Review Triage Log

- 2026-07-28 (manual verification, not the automated review pass): the dev session completed all 15 execution tasks (per this spec) but then hit a **transient network failure** (`API Error: Unable to connect to API (ENOTFOUND)`) mid-session, which the orchestrator correctly classified as an environment fault (not a content timeout) and paused the run rather than silently retrying. Manually verified the resulting work before committing: `npm run typecheck` clean, `npm run lint` clean, `npx vitest run` on all new/extended test files — 79/79 green; broader sweep (`tests/unit/renderer tests/unit/hooks tests/unit/components/RelationshipGraph tests/unit/components/NodeDetailOverlay.test.tsx tests/unit/stores tests/unit/architecture/locale-parity.test.ts`) — 2161/2161 green, no regressions. `check:circular` — same 5 pre-existing cycles, none new. `check:components` flags `SigmaGraphCanvas.tsx` (FILE_SIZE 666/500) — confirmed **pre-existing**: the file was already ~634 effective lines (over the 500 threshold) at the commit right after Story 61.1 merged, before this story touched it; AC7's "none of this story's files appear in it" bar was already unsatisfiable at baseline, not a regression introduced here. Read every changed/new file against the 7 ACs and the I/O matrix; all wired correctly. e2e specs updated but not executed (needs `npm run build:electron`) — flagging for `npm run test:e2e` before merge, per the 61.1/61.3 precedent. The automated review pass never ran (session died before reaching it) — recommend running it (or an equivalent fresh-context review) before merge.

## Design Notes

**Why the seam is a parent-owned ref, not a store field.** Both search surfaces and the details overlay are _siblings_ of `KnowledgeGraphView`, never descendants — `GraphModeCanvas` renders all three (`:64-81`), and on the classic side `Network.tsx` renders `SearchInput` and `NetworkGraphContainer` side by side. So a ref owned by that common parent reaches everything with no store-held callables and no new global state. The codebase already uses exactly this idiom for `resetToSeedRef`, `cameraRef` and `graphRef` (`SigmaGraphCanvas.tsx:114-117`).

**Why `selectNode` and not `enrichedNodeClick`.** The four effects of a click are split across two files: dimming, expansion and the inferred-edge overlay live in `SigmaGraphCanvas.handleNodeClick` (`:379-397`); camera + panel live in `enrichedNodeClick`, which `handleNodeClick` calls last. Only the lower function reaches all four, so the ref must expose _it_. Calling `enrichedNodeClick` instead would ship a focus that frames and opens the panel but never dims — passing a naive test while visibly wrong.

**A ref pull needs a re-render signal.** `isEntityVisible` is a pull through a ref, and refs do not re-render. Without a signal, a Company result badged "in view" in Company mode stays unbadged after switching to Tag mode. Hence `onGraphRevisionChange`: an incrementing counter emitted whenever any _input_ to the three hide layers changes, used as the annotation memo's key. Keying on `layoutVersion` alone is not enough — the past-employment and relation filters change visibility inside the `nodeReducer` without a layout bump.

**The two-phase wait is the whole risk.** At the instant `graphNodeMode` changes, the outgoing graph is still on screen and its `layoutSettled` is still `true` (the mode-switch cleanup effect at `useExpandCollapseGraph.ts:347-365` bumps `layoutVersion` but leaves `layoutSettled` alone). A naive `requestFocus` there takes the settled branch (`useFocusCamera.ts:68-73`), calls `cameraRef.current?.focusNode` against a ref that is transiently `null` during Sigma re-creation, and sets `focusedNodeId` with **no queue to drain** — a silently focused graph that never moves. So the intent must observe the new graph's `false` before acting on its `true`:

```ts
// armed only after the NEW graph reports "layout restarting"
if (intent && !layoutSettled) armedRef.current = true;
if (intent && armedRef.current && layoutSettled) {
  armedRef.current = false;
  if (intent.action === 'refocus' && isEntityVisible(intent.nodeId))
    requestFocus(intent.nodeId);
  else cameraRef.current?.resetView();
}
```

**Ordering against `useFocusCamera`'s discard.** `useFocusCamera` nulls focus on any new `graphKey` (`:106-117`) and deliberately bypasses `clearFocus`, so `onFocusCleared` never fires and `selectedNodeId` survives a mode switch today. The handoff hook must therefore capture its decision from a ref written at focus time — not from `focusedNodeId`, which is already `null` by the time the new graph arrives — and must be mounted **after** `useFocusCamera` so its effects run later in the same commit.

## Verification

**Commands:**

- `npm run typecheck` -- expected: clean on both projects
- `npm run lint` -- expected: 0 errors/warnings; no new suppression in `eslint-suppressions.json`
- `npx vitest run tests/unit/components/RelationshipGraph/graphSearchVisibility.test.ts tests/unit/hooks/modeFocusHandoff.test.ts tests/unit/hooks/useModeFocusHandoff.test.ts tests/unit/components/RelationshipGraph/sigmaFocusControls.test.ts` -- expected: all green
- `npx vitest run tests/unit/renderer tests/unit/hooks tests/unit/components/RelationshipGraph tests/unit/components/NodeDetailOverlay.test.tsx` -- expected: green, no regression from the extended Sigma mock
- `npx vitest run tests/unit/architecture/locale-parity.test.ts` -- expected: green
- `npm run check:circular` -- expected: no new cycle (baseline 5; `.sentrux` cap 21)
- `npm run check:components` -- expected: **no worse than the 58 violations / 11 warnings baseline**, and none of this story's files present. The gate already exits non-zero repo-wide, so compare the sets — do not read the exit code as a verdict.
- `node scripts/diff-coverage.cjs --base origin/dev --min 80` -- expected: ≥80% on changed lines. Grep the output for `OBSERVE MODE`: with no `coverage/lcov.info` the script prints that and exits 0, so a pass without a coverage run is meaningless.

**Manual checks (if no CLI):**

- e2e is not runnable here (needs `npm run build:electron` + an Electron launch). Record which specs were updated and flag them for a local `npm run test:e2e` before merge, per the 61.1/61.3 precedent.
- Confirm by inspection that no code path re-derives visibility from entity type + mode, and that `SigmaGraphCanvas.tsx` grew by ≤5 countable lines.
