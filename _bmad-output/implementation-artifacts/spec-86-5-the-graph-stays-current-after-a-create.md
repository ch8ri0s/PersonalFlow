---
title: 'Story 86.5 — The graph stays current after a create'
type: 'bugfix'
created: '2026-10-14'
status: 'done'
baseline_commit: '8ebc59303e951f88682d86a4f0dcdea2194b4313'
route: 'dispatch'
review_loop_iteration: 1
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-86-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** In Graph mode the top-bar add-contact flow creates the contact twice — the form's own workflow creates it, then `GraphLayout.handleContactCreated` creates it again through `dataService` — and the graph never refreshes on its own: `triggerGraphRefresh` writes a `graphRefreshTrigger` nothing reads, so removing the second create would leave the graph stale.

**Approach:** Make every global post-create callback close-only, delete `graphRefreshTrigger` / `triggerGraphRefresh`, and have the graph canvas refresh itself from `kg:change`: refetch its seed while keeping the camera, and keep the selection when the selected node still exists (Story 86.5; AR8 / AD-108; parent AD-16).

## Boundaries & Constraints

**Always:**

- `graph-mode/GraphLayout.tsx` `handleContactCreated` only closes the modal (same as `layout/ShellOverlays.tsx`); it no longer imports or calls `dataService`. The company modal keeps creating through its own form; no global callback creates. One create call per submit, in both modes.
- `graphRefreshTrigger`, `triggerGraphRefresh` and their types are deleted (`stores/ui/graphSlice.ts`, `stores/ui/types.ts`); nothing references them.
- The seed hook behind the graph canvas (`hooks/domain/useGraphSeed.ts`, and the focused-entity seed hook too if it can refetch) subscribes through the existing renderer path, `dataService.subscribe(entityType, cb)` for `contact`, `company` and `entity` changes, while it is enabled; each delivered change batch schedules one `refetch()` behind a trailing debounce of 500 ms (on top of the subscription manager's own 150 ms), so a burst of changes refetches once; all subscriptions and the pending timer are removed on unmount or when disabled. Both hosts of `KnowledgeGraphView` (the Graph-mode canvas and the Classic `/network` page) get it.
- A refetch keeps the camera: the canvas captures the Sigma camera state (`x`, `y`, `ratio`, `angle`) before the graph is rebuilt and restores it on the rebuilt instance instead of `animatedReset`; the initial load, a view-mode switch and an explicit reset still frame the graph as today.
- A refetch keeps the selection when the selected node (`graphMode.selectedNodeId`, node detail open) is still in the new seed; when it is gone, node detail closes (`closeNodeDetail`).

**Never:**

- No new IPC channel or event; no change to `kg:change` broadcasting or the subscription manager's debounce.
- No new layout engine: a refetch that adds or removes nodes may re-lay out the graph through the existing position cache / layout path (documented limit); unchanged node sets keep their cached positions.
- Do not touch Escape handling (86.10), `navigateClassic` (86.6) or the Graph-mode shell move (86.7).

## I/O & Edge-Case Matrix

| Scenario                        | Input / State                                               | Expected Output / Behavior                                                 | Error Handling                               |
| ------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------- | -------------------------------------------- |
| Create in Graph mode            | submit the top-bar add-contact form                         | entity created once; modal closes; no `dataService` create from the layout | create error stays in the form               |
| Create in Classic               | submit add-contact / add-company                            | created once; modal closes                                                 | as today                                     |
| Change arrives                  | a `contact` change is delivered while the canvas is mounted | one seed refetch after the debounce; camera state equal to before          | refetch error keeps the old graph (as today) |
| Burst                           | 20 changes within 300 ms                                    | exactly one refetch                                                        | N/A                                          |
| Selected node survives          | node `n1` open in detail, change adds `n9`                  | detail stays open on `n1`                                                  | N/A                                          |
| Selected node removed           | node `n1` open, change deletes `n1`                         | node detail closes                                                         | N/A                                          |
| Unmount                         | canvas unmounts with a refetch pending                      | no refetch, no subscription left                                           | N/A                                          |
| Initial load / view-mode switch | first seed, or Work ↔ Tag view                              | graph framed as today (reset), not a restored camera                       | N/A                                          |

</frozen-after-approval>

## Code Map

All paths under `src/renderer/src/` unless noted.

- `graph-mode/GraphLayout.tsx:94,105-123,175-181,186-190` -- `triggerGraphRefresh` writer; `handleContactCreated` dynamically imports `services/UnifiedDataService` and calls `dataService.query({ entityType:'contact', operation:'create' })` then closes + triggers; `ContactModal` / `CompanyModal` wiring. Compare `layout/ShellOverlays.tsx:67-73` (close-only).
- `components/ContactModal/variants/FormVariant.tsx:131-139,243-271` -- the form already creates via `workflowHook.createContact`, then calls `onSubmit` and `onCancel`; `ContactModal.tsx:118-141` (`onSubmit.length === 2` dispatch). `CompanyModal` creates itself (`useCompanyForm.ts:211-221`).
- `stores/ui/graphSlice.ts:3-4,35,138-143`, `stores/ui/types.ts:90,104` -- the trigger to delete; its only test `stores/__tests__/uiStore.viewMode.test.ts:380-388`.
- Subscription path: `services/unifiedData/UnifiedDataFacade.ts:62-67,239-254` (`dataService.subscribe` returns an unsubscribe), `SubscriptionManager.ts:37,77-129` (150 ms trailing debounce, one `Change[]` per type), `Change` type `UnifiedDataFacade.types.ts:26-31`; example subscriber `hooks/…/useUnifiedData.ts:267-279`. Types arrive lowercased (`kgChangeBroadcast.ts:47-58`); `relationHandlers.ts` broadcasts nothing (relation-only edits fire no event — out of scope).
- Seed: `hooks/domain/useGraphSeed.ts:174-277` (`fetchSeed`, stale-request guard :244-248, `refetch` returned :277, unused today); called from `components/RelationshipGraph/KnowledgeGraphView.tsx:131-140` (`useGraphSeed`, or `useFocusedNetworkSeed` when `centerEntityId`).
- Rebuild path a refetch triggers: `useExpandCollapseGraph.ts:169-192` (new `MultiGraph`), `:422-534` (seed effect, position cache keyed by id-set + edge count :478-484), `SigmaGraphCanvas.tsx:420-422` (new Sigma instance), `:548-561` (`animatedReset` on layout-version bump unless `focusActive`), camera controls `:475-497` (`resetView`, `focusNode`, `selectNode`, `isNodeVisible` — no get/set state yet), `useFocusCamera.ts:106-117` (clears focus on a new `graphKey`). `SigmaGraphCanvas` is excluded from diff coverage; keep the logic that decides "restore vs reset" in testable code.
- Selection: `graphSlice.ts:73-105` (`openNodeDetail`, `closeNodeDetail`, `graphMode.selectedNodeId`, `nodeDetailOpen`); read at `graph-mode/GraphModeCanvas.tsx:107`.
- Classic `/network`: `pages/Network/NetworkGraphContainer.tsx:36` → `KnowledgeGraphView`; manual refresh remounts via `key` (`pages/Network.tsx:23,121`) — keep.
- Tests: `src/renderer/src/hooks/domain/__tests__/useGraphSeed.test.ts:7-16` (`window.kg.entity.getByType`), `tests/unit/hooks/useGraphSeed.test.ts:13-17` (mocks `ipc/clients`), `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` (sigma + camera `getState`/`animatedReset` mocks :55-61), single-create pin `tests/unit/renderer/components/AppShell.test.tsx:517-531`; `GraphLayout` renders in `ShellShortcutsAndContext.test.tsx` and `SidebarModeSwitch.test.tsx` with `shellStubs`.

## Tasks & Acceptance

**Execution:**

- [x] `graph-mode/GraphLayout.tsx` -- close-only post-create; drop the `dataService` create and `triggerGraphRefresh`.
- [x] `stores/ui/graphSlice.ts`, `stores/ui/types.ts` (+ the old test) -- delete the trigger.
- [x] `hooks/domain/useGraphSeed.ts` (+ focused seed hook if applicable) -- debounced `kg:change` subscription calling `refetch`.
- [x] `KnowledgeGraphView` / `SigmaGraphCanvas` / `useExpandCollapseGraph` / `useFocusCamera` -- refetch-preserves-camera path (capture before rebuild, restore after, no `animatedReset`, focus not cleared for a refetch) vs reset on first load / view switch; selection kept or closed.
- [x] Tests -- every I/O matrix row; a `GraphLayout` create test asserting one create call and no `dataService` create; a seed-hook test with a fake subscription (debounce, burst, unmount); a canvas test that a refetch restores the captured camera and does not call `animatedReset`.

**Acceptance Criteria:**

- Given the renderer source, when `grep -rn "graphRefreshTrigger\|triggerGraphRefresh" src tests` runs, then nothing matches.
- Given `graph-mode/GraphLayout.tsx`, when it is read, then it neither imports `UnifiedDataService` nor creates an entity.

## Implementation Notes

- Planning (2026-10-14): over the 1,600-token guideline, kept whole (one story: no double create and no stale graph are one fix — removing the re-create without the subscription leaves the graph stale); no open questions. Decisions: subscription lives in the seed hook (both `KnowledgeGraphView` hosts benefit); an extra 500 ms trailing debounce so imports refetch once per burst; camera captured/restored rather than reset on a refetch; node-set changes may re-lay out (no new layout engine). Checkpoint 1 approved autonomously under Olivier's `/goal` run.

- Implementation (2026-10-14, subagent): `hooks/domain/useGraphChangeRefresh.ts` (subscription + 500 ms debounce + a load gate: a refresh due during an in-flight load waits for the latest load), `useGraphSeed` / `useFocusedNetworkSeed` expose `seedOrigin` (`load` | `refresh`; a failed refresh keeps the graph; focused seed gained a stale-response guard), `hooks/domain/useSeedRefreshFrame.ts` (keepCamera only for a same-source refresh; `focusKey` keeps focus while the node survives; closes detail when the node is removed), `components/RelationshipGraph/sigmaCameraCarryOver.ts` (capture/restore + `mayReframe`, outside the coverage-excluded canvas). `GraphLayout` close-only; no PII log of form data. Known: isolation is not re-applied after a refresh; tag-only changes broadcast `tag` (not subscribed); an e2e audit found a seed-then-mount race (a batch buffered within 150 ms before mount reaches the new subscriber → one rebuild ~650 ms after mount).

- Review pass 1 patches (2026-10-14): equivalent-seed refreshes keep the array (no rebuild) in both seed hooks; a refresh rebuild carries surviving nodes' live positions and only places new ones (`useExpandCollapseGraph.carryOver.ts`, `carriedNewIds` path: no layout, cache written); the outgoing isolation/selection is re-applied once the kept graph settles; a removed focused node clears focus through `clearFocus`; `isLoading`/`seedOrigin` reset paths fixed; `tag` subscribed (`SubscribableEntityType`); 5 s max-wait; capture discarded with no replacement; focused-network view test, explicit timeouts, create-path assertions (`kgCreateCalls`). The patch agent stopped after reporting; the orchestrator re-checked every fix in code. Final verification: typecheck, lint, 2,903 tests (184 files), check:components, check:circular exit 0; graph e2e (`graph-interactions`, `graph-mode-aware-layout`, `network-semantic-search`) 22/22 twice and the navigation subset 20/20 on a fresh build. Still open (documented): the inferred-edge overlay is not re-applied after a rebuild; a refresh during the outgoing graph's first layout falls back to the normal layout path.

## Spec Change Log

- 2026-10-14, review pass 1 (orchestrator, within the frozen rules): blind- and edge-hunter showed the capture/restore camera is meaningless when a create changes the node set (Sigma's camera is relative to the bounding box; a position-cache miss re-runs ForceAtlas2 from index-based seeds), and that every unrelated update rebuilds graph and renderer (isolation, drags and dimming lost). Refined, not re-scoped: a refresh whose seed is equivalent (same ids, labels, types, order-insensitive) does not rebuild; a refresh that changes the node set starts surviving nodes from their current positions and only places new ones (no full relayout — still no new layout engine), and re-applies the isolation/selection of a surviving focused node. KEEP: `useGraphChangeRefresh` (subscription, debounce, load gate), `seedOrigin`, `useSeedRefreshFrame`, `sigmaCameraCarryOver`, close-only `GraphLayout`, the trigger deletion, all existing tests. Graph e2e specs (`graph-interactions`, `graph-mode-aware-layout`, `network-semantic-search`) passed 22/22 twice before the patch.

## Review Triage Log

Pass 1 (2026-10-14): blind-hunter (12), edge-case-hunter (10), verification-gap (1 + 1 other); merged by root cause.

| #   | Layer      | Finding                                                                                   | Verdict | Evidence                                                                                                                                                                                                                | Route                                                                |
| --- | ---------- | ----------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| 1   | blind+edge | Kept camera points at a different region after a create                                   | high    | Sigma v3 camera is relative to the bbox; a new id misses the id-set position cache and ForceAtlas2 re-lays out from index seeds (newest-first order), so restored `x/y/ratio` frame other nodes; mocked camera hides it | patch (carry surviving positions; place new nodes; no full relayout) |
| 2   | blind+edge | Every unrelated change rebuilds graph and renderer                                        | medium  | an `updated` contact (enrichment, sync) refetches everything, new `MultiGraph`, new WebGL renderer, community detection; isolation, dimming and inferred overlay cleared                                                | patch (skip rebuild when the seed is equivalent)                     |
| 3   | blind      | Background refresh undoes manual node drags                                               | medium  | drags move live nodes only; the cache is written when a layout settles; a rebuild restores pre-drag positions                                                                                                           | patch (same carry-over as #1)                                        |
| 4   | blind+edge | Selection/focus kept in the store but isolation and dimming lost on the rebuilt graph     | medium  | graph-identity effect clears isolation; `mirrorState` resets with the new graph                                                                                                                                         | patch (re-apply for a surviving focused node)                        |
| 5   | blind+edge | `useFocusedNetworkSeed` `isLoading` can stay true; failed load keeps a stale `seedOrigin` | medium  | stale guard skips `finally`; the `!entityId` branch returns without resetting; a failed `refetch()` after a refresh is treated as a refresh                                                                             | patch                                                                |
| 6   | blind+edge | Tag changes never refresh the Tag graph                                                   | medium  | tag creates broadcast `tag` (`entityHandlers.ts:64`), not subscribed; `tag` not in `EntityType`; `tagHandlers.ts` broadcasts nothing (pre-existing)                                                                     | patch (subscribe `tag`); defer (`tagHandlers` broadcast)             |
| 7   | blind      | No max-wait: a steady sync keeps the graph stale                                          | medium  | each batch restarts the 500 ms timer; a contact every 200–400 ms never lets it fire                                                                                                                                     | patch (max-wait)                                                     |
| 8   | edge       | Camera capture not discarded when the renderer dies with no replacement                   | low     | empty-seed early return leaves the capture; a later refresh applies another graph's camera; direct correction                                                                                                           | patch                                                                |
| 9   | edge       | Refresh removing the focused node drops focus silently, camera stays on an empty spot     | low     | `focusKey` changes while `keepCamera` is true; `focusedEntityRef` keeps the deleted id; use the existing clear-focus path                                                                                               | patch                                                                |
| 10  | vgap       | Focused-network refresh wiring (`centerEntityId`) never exercised                         | medium  | all view tests preset `centerEntityId: null`; swapping `origin` to `modeSeedOrigin` passes every test                                                                                                                   | patch (view test)                                                    |
| 11  | blind      | "One create per submit" assertions prove nothing                                          | medium  | `shellFormCreate` is called by the stub itself; only `dataService.query` is guarded                                                                                                                                     | patch (assert the layout reaches no create path)                     |
| 12  | blind      | Real-timer view tests near the 5 s default timeout                                        | low     | 6.8 s block, 2.4 s focus test locally; happy-dom project sets no `testTimeout`                                                                                                                                          | patch (explicit timeouts or fake timers)                             |
| 13  | vgap       | `expect(animatedReset).not.toHaveBeenCalled()` can never fail                             | low     | `mockSigmaOnce` never runs its callback; `reframeScheduled()` is the real pin                                                                                                                                           | patch (drop or make meaningful)                                      |
| 14  | edge       | Refresh swaps in nodes, then the edge fetch fails (rate limit) → graph without edges      | medium  | `getBatch` 50/min; mitigated by #2 (far fewer refreshes) and the max-wait; keeping the previous graph on a partial refresh is new error-path design                                                                     | defer                                                                |
| 15  | edge       | A tracked load that never settles blocks refreshes forever                                | low     | IPC without timeout; the graph itself would be stuck loading too                                                                                                                                                        | rejected                                                             |
| 16  | blind      | A failed refresh is never retried                                                         | low     | the next change retries; documented                                                                                                                                                                                     | rejected                                                             |
| 17  | blind      | `KnowledgeGraphView` reads/writes Graph-mode selection on the Classic `/network` host     | low     | `switchToClassic` clears `nodeDetailOpen`, so `closeNodeDetail` is a no-op there                                                                                                                                        | rejected                                                             |
| 18  | blind      | `handleContactCreated` duplicated in `GraphLayout` and `ShellOverlays`                    | low     | Story 86.7 deletes `GraphLayout`                                                                                                                                                                                        | rejected (86.7)                                                      |
| 19  | edge       | Capture mid-animation stops the camera halfway                                            | low     | needs a refresh landing during a ~300 ms animation; restoring the mid-frame is acceptable                                                                                                                               | rejected                                                             |

## Verification

**Commands:**

- `npm run typecheck` -- expected: exit 0
- `npm run lint` -- expected: exit 0
- `npx vitest run tests/unit/hooks src/renderer/src/hooks/domain tests/unit/renderer src/renderer/src/graph-mode src/renderer/src/stores tests/unit/components/RelationshipGraph tests/unit/pages` -- expected: all pass
- `npm run check:components` and `npm run check:circular` -- expected: exit 0
