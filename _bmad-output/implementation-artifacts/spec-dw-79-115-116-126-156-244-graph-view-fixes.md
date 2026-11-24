---
title: 'Graph view recovers from a failed load, reframes on reset and opens the right contact (DW-79, DW-115, DW-116, DW-126, DW-156, DW-244)'
type: 'bugfix'
created: '2026-11-24'
status: 'done'
route: 'dispatch'
baseline_commit: '8025e5b953717999bf1945c1d11d900c4d69a014'
review_loop_iteration: 0
context:
  - '{project-root}/src/renderer/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Graph mode has five defects:

- **DW-79.** A failed seed load leaves an empty canvas, with no message and no way to retry.
- **DW-115 / DW-156.** Reset to seed view lays the graph out again but never reframes the camera. After a pan or an isolated neighbourhood, the user is left looking at empty canvas.
- **DW-116.** Every seed load fires two overlapping camera animations.
- **DW-126.** When a filter hides the focused node, the focus stays: the chip remains and the camera stays parked on a node that is no longer shown.
- **DW-244.** "Open in Classic" on an Email or Phone node, from the overlay, a double-click or the context menu, opens `/contacts/<emailId>` instead of the contact that owns it.

**Approach:**

- Show a translated error state with Retry when the load fails.
- Bump the layout at the end of reset-to-seed, with focus cleared, so the existing reframe runs.
- Skip the duplicate bump right after a seed load.
- Clear focus when the focused node stops being visible.
- Resolve an Email or Phone node to its owning contact before navigating.

## Boundaries & Constraints

**Always:**

- Every new user-facing string goes through `useTranslation()` (`tGraphMode`), with keys in both `en.json` and `fr.json` under `graphMode`.
- The reframe reuses the existing `layoutVersion` → `animatedReset` path in `SigmaGraphCanvas`; no second camera mechanism.
- A failed refresh (not the first load) keeps today's behaviour: the graph stays on screen.
- One visibility rule: the focus check and `countVisibleNodes` use the same per-node predicate.

**Never:**

- No change to the seed IPC, the declutter policy or the layout algorithm.
- No navigation to `/contacts/<id>` with a non-contact id. When an Email or Phone node has no owner in the graph, Open in Classic is not offered and a double-click does nothing.

## I/O & Edge-Case Matrix

| Scenario                   | Input / State                                                                                                   | Expected Output / Behavior                                                               | Error Handling          |
| -------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------- |
| Seed load fails            | `useGraphSeed` `'load'` rejects                                                                                 | Error state: translated title, description and Retry. The raw error text is never shown. | Retry calls `refetch()` |
| Retry succeeds             | Retry, then the load resolves                                                                                   | Graph renders and the error state goes away                                              | N/A                     |
| Refresh fails              | A `'refresh'` rejects with a graph shown                                                                        | Graph stays; no error state                                                              | N/A                     |
| Reset after pan            | User pans or zooms, then Reset to seed view                                                                     | Re-layout, then one camera reframe on the new extent                                     | N/A                     |
| Reset while isolated       | Isolation active, then Reset                                                                                    | Isolation clears, nodes return, the camera reframes                                      | N/A                     |
| Reset while focused        | Focus active, then Reset                                                                                        | Focus clears and the camera reframes                                                     | N/A                     |
| Seed load                  | Any successful seed load                                                                                        | Exactly one layout bump, so one camera animation                                         | N/A                     |
| Mode round trip            | Tag mode A → B → A                                                                                              | Declutter re-apply still runs and bumps                                                  | N/A                     |
| Focused node hidden        | A filter or toggle (past employment, relation filter, declutter) hides the focused node                         | Focus clears: chip removed, camera reframes                                              | N/A                     |
| Focused node still visible | A filter change that keeps it visible                                                                           | Focus kept                                                                               | N/A                     |
| Open Email/Phone           | Overlay button, double-click or context menu on an Email or Phone node with a `has_email` / `has_phone` in-edge | Navigates to `/contacts/<ownerContactId>`                                                | N/A                     |
| Orphan Email/Phone         | No owner edge in the graph                                                                                      | Overlay hides Open in Classic; double-click and menu do nothing                          | N/A                     |

</frozen-after-approval>

## Code Map

Paths relative to `src/renderer/src`.

- `hooks/domain/useGraphSeed.ts:285-332` -- returns `{ seedNodes, …, error, refetch }`. A failed `'load'` sets `error` and clears the seeds; a failed `'refresh'` is swallowed. Reuse it as is.
- `components/RelationshipGraph/KnowledgeGraphView.tsx:145-153,298-309,338-341,390,407,440-462` -- destructure `refetch` too. Pass the error to the empty-state decision. Hook point for the focus-visibility effect: `focusedNodeId`, `filterOptions`, `sigmaMirrorState`.
- `hooks/domain/useGraphDeclutterDisclosure.ts:164`, `hooks/domain/graphDeclutterPolicy.ts:152` -- `nextEmptyDecision` forces `'canvas'` on a seed error. Add an `'error'` decision instead, so the view stops showing the canvas.
- `components/RelationshipGraph/GraphModeEmptyState.tsx` -- wraps `ui/EmptyState` (`title`, `description`, `action`). Render the `'error'` decision with keys `graphMode.emptyState.error.title` / `.description` / `.cta` and an `onRetry` prop wired to `refetch`.
  - en: "Couldn't load the graph" / "Something went wrong while loading your network." / "Retry"
  - fr: "Impossible de charger le graphe" / "Une erreur est survenue lors du chargement de votre réseau." / "Réessayer"
- `hooks/domain/useExpandCollapseGraph.ts:314-319,645-698` -- `syncMirror(selectedNodeId?, seedEdgesLoaded?, bumpLayout = false, layoutSettled?)`. `resetToSeedView` runs the layout synchronously (`runForceLayoutOnVisibleNodes`, `:675`) and ends with `syncMirror(null)`. End it with the layout bump instead.
- `components/RelationshipGraph/SigmaGraphCanvas.tsx:174-178,543-590` -- the reset wrapper (`clearIsolationForReset(); resetToSeedView();`) and the `layoutVersion` effect.
  - The effect is gated on `layoutChanged`, `!focusActiveRef.current`, `cameraCarryOver.mayReframe(...)` and at least one visible node.
  - The reset-to-seed button path (`GraphControls` → `KnowledgeGraphView:441` → `resetToSeedRef`) must clear focus first. Do it the way `handleReset` (`KnowledgeGraphView.tsx:338`) does.
  - Confirm `mayReframe` allows a reset reframe, and update the `:543-545` comment that says reset is excluded.
- `hooks/domain/useExpandCollapseGraph.ts:503-521,565-605` -- `finishSeedPopulation` bumps (`syncMirror(undefined, true, true, true)`). Its `seedEdgesLoaded` flip fires the re-apply effect, which bumps again (`:591`).
  - Add a `justSeededRef`, set in `finishSeedPopulation` and consumed by the effect, so the effect skips its bump right after a seed load.
  - Keep the effect's body and bump for the tag-mode round trip. The mode-switch bump (`:432`) is unchanged.
- `hooks/domain/useExpandCollapseGraph.helpers.ts:261-310`, `components/RelationshipGraph/sigmaReducers.ts:57-100` -- visibility comes from the graphology `hidden` attribute plus render-time filters (tag mode hides Email/Phone, `showOnlyCurrentEmployment` hides orphan contacts, relation filters).
  - Extract a pure `isNodeVisible(graph, nodeId, opts)` from `countVisibleNodes`. `countVisibleNodes` must use it.
  - The new KnowledgeGraphView effect calls `clearFocus()` (`hooks/domain/useFocusCamera.ts:80-93`) when the focused node is not visible.
- `hooks/domain/useGraphNavigation.ts:26-27`, `graph-mode/overlays/NodeDetailOverlay.tsx:377-394` -- Email and Phone map to `/contacts/${id}`.
  - Add a helper (e.g. `resolveOwnerContactId(graph, nodeId)`) that walks `graph.forEachInEdge` for an edge whose `relationType` is `has_email` or `has_phone`, and returns its source. `relationType` is set by `utils/relationshipTransformers.ts:45`.
  - `useGraphNavigation` (used by the double-click at `SigmaGraphCanvas.tsx:357` and the context menu at `:644`) navigates to the owner, or does nothing.
  - `canOpenInClassic` is true for Email/Phone only when an owner resolves, and `handleOpenInClassic` uses it.
  - If the overlay has no graph handle, use its existing `kgRelationClient.query` pattern (`NodeDetailOverlay.tsx:110-135`) to find the owner.
- Tests to extend:
  - `tests/unit/hooks/useGraphDeclutterDisclosure.test.ts`, `graphDeclutterPolicy.test.ts`
  - `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx`
  - `hooks/domain/__tests__/useExpandCollapseGraph.test.ts`, `tests/unit/hooks/useExpandCollapseGraph.seedEdges.test.ts`, `useExpandCollapseGraph.helpers.test.ts`
  - `hooks/domain/__tests__/useGraphNavigation.test.ts`
  - `tests/unit/components/NodeDetailOverlay.test.tsx`
  - A new `GraphModeEmptyState` test

## Tasks & Acceptance

**Execution:**

- [x] `graphDeclutterPolicy.ts`, `useGraphDeclutterDisclosure.ts`, `GraphModeEmptyState.tsx`, `KnowledgeGraphView.tsx`, locales -- error state with Retry (DW-79).
- [x] `useExpandCollapseGraph.ts`, `SigmaGraphCanvas.tsx`, `KnowledgeGraphView.tsx` -- reset clears focus and bumps the layout (DW-115/156).
- [x] `useExpandCollapseGraph.ts` -- one bump per seed load (DW-116).
- [x] `useExpandCollapseGraph.helpers.ts`, `KnowledgeGraphView.tsx` -- shared `isNodeVisible` and focus clearing (DW-126).
- [x] `useGraphNavigation.ts`, `NodeDetailOverlay.tsx`, new owner helper -- open the owning contact (DW-244).
- [x] Unit tests for every matrix row.

**Acceptance Criteria:**

- Given the graph fails to load, when the user presses Retry and the next load succeeds, then the graph renders without restarting the app.
- Given the change, then `npm run typecheck`, `npm run lint`, `npm run check:components`, `npm run check:circular` and the listed tests pass.

## Implementation Notes

- **Carry-over release.** `cameraCarryOver.mayReframe` blocked a reset reframe on a graph kept across a refresh; `sigmaCameraCarryOver.ts` gains `release()`, called on reset-to-seed.
- **`justSeededRef`** is read and cleared on every run of the re-apply effect, so it never swallows the tag-mode round-trip bump.
- **`useClearHiddenFocus`** (new hook) uses the extracted `isNodeVisible`; a click focus also isolates, and isolated nodes stay drawn, so it fires mainly for a focus without isolation (e.g. re-applied after a mode switch).
- **Owner lookup.** `graphOwnerContact.ts` resolves the owner from the graph for double-click and the context menu; the overlay uses `kgRelationClient.query`. The overlay's fetchers moved to `nodeDetailFetchers.ts` (400-line ESLint limit).
- **Size baseline.** `useExpandCollapseGraph` lowered 329 → 319 after extracting `freshMirrorState()`.

## Spec Change Log

## Review Triage Log

Layers: blind-hunter (17), edge-case-hunter (8), verification-gap (2 gaps). Duplicates merged per root cause.

| #   | Finding (layers)                                                                                                                          | Verdict | Route                     | Evidence                                                                                                                                                                |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Reset while focused runs two camera animations (BH, ECH)                                                                                  | medium  | patch                     | `clearFocus` calls `resetView()`, then the reset bump schedules `animatedReset`: the DW-116 symptom on the reset path. `clearFocus` gets a skip-camera option on reset. |
| 2   | Owner lookup has no cancellation; a late result can open the wrong contact (BH, ECH)                                                      | medium  | patch                     | The effect keyed on `[entityId, knownEntityType]` sets `ownerContactId` unguarded. Cancelled flag.                                                                      |
| 3   | `isNodeVisible` misses the reducer's tag-mode Email/Phone rule (BH, ECH)                                                                  | medium  | patch                     | Breaks the Always rule "one visibility rule": a focused seed Email/Phone in tag mode counts as visible while the reducer hides it. Branch added, parity test.           |
| 4   | Retry drops to an empty canvas, then flashes back to the error on a second failure; Retry clickable during retry; no alert role (BH, ECH) | medium  | patch                     | `refetch` clears `error` at load start, so `nextEmptyDecision` returns `'canvas'`. Error held while retrying, button disabled, `role="alert"`.                          |
| 5   | Case-sensitive owner-type check vs lowercase overlay type (BH, ECH)                                                                       | low     | patch                     | `handleOpenInClassic` lowercases; `isOwnedIdentifierType` compares 'Email'/'Phone'. Helpers made case-insensitive.                                                      |
| 6   | Context menu still offers Navigate on an orphan Email/Phone; `entityId                                                                    |         | label` fallback (BH, ECH) | low                                                                                                                                                                     | patch | Click does nothing, only a debug log; the overlay hides its button. Item hidden; id only. |
| 7   | `justSeededRef` can stay set and later swallow the round-trip bump; round-trip test asserts `>=` (BH)                                     | low     | patch                     | Set in `finishSeedPopulation`, consumed only when the effect re-runs. Cleared on the mode-switch path; exact count asserted.                                            |
| 8   | `release()` duplicates `discard()` (BH)                                                                                                   | low     | patch                     | Same body. One delegates.                                                                                                                                               |
| 9   | No canvas test that double-click on an Email reaches its owner (VG gap)                                                                   | medium  | patch                     | Deleting the graph argument to `useGraphNavigation` passes every test. Canvas test added.                                                                               |
| 10  | No test that reset after a kept refresh reframes (VG gap)                                                                                 | medium  | patch                     | Deleting `cameraCarryOver.release()` passes every test. Test added.                                                                                                     |
| 11  | A click focus also isolates, so a filter never clears it (BH)                                                                             | false   | reject                    | An isolated node stays drawn (`isolateState: 'in'` overrides filters), so the focused node is not hidden and the matrix row does not apply.                             |
| 12  | Hidden-focus clearing also double-animates (BH)                                                                                           | low     | reject                    | Only when the hide coincides with a layout bump; the hook's single `clearFocus` is the intended reframe.                                                                |
| 13  | A queued focus can target a node hidden meanwhile (BH)                                                                                    | low     | reject                    | Needs a filter change inside the layout-settle window; adding pending-queue filtering is new surface for an unlikely path.                                              |
| 14  | Overlay (database) and double-click (graph) owner sources can disagree (BH)                                                               | low     | reject                    | The database answer is the more complete one; the graph path never navigates to a non-contact, which is the Never rule.                                                 |
| 15  | DW-79 not covered on the focused-network (ego) path (BH)                                                                                  | medium  | defer                     | Pre-existing, a separate seed hook (`useGraphSeed` is disabled there). DW entry.                                                                                        |
| 16  | `onRetry` drops a rejection (BH)                                                                                                          | false   | reject                    | `refetch` catches internally (`useGraphSeed.ts:305-309`) and never rejects.                                                                                             |
| 17  | Isolating another node clears the focus and fights the isolation framing (ECH)                                                            | low     | reject                    | Isolation by click focuses the new node first; a menu isolate of a different node moving the focus off a hidden node is acceptable.                                     |
| 18  | Several `has_email` owners: the first in-edge wins (ECH)                                                                                  | low     | reject                    | Duplicate owners are a dedup concern; any owning contact is a valid destination.                                                                                        |
| 19  | Spec bookkeeping: empty logs, stale Code Map line numbers, graphology note, no `check:circular` (BH)                                      | false   | reject                    | Logs filled now; the Code Map is planning-time; `check:circular` runs in Verification and passes.                                                                       |

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npm run check:components` -- expected: pass (no new violation; `SigmaGraphCanvas.tsx` is already over the size limit)
- `npm run check:circular` -- expected: pass
- `timeout 600 npx vitest run tests/unit/hooks tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx tests/unit/components/NodeDetailOverlay.test.tsx tests/unit/components/RelationshipGraph src/renderer/src/hooks/domain src/renderer/src/components/RelationshipGraph` -- expected: all pass
