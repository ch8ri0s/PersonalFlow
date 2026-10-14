---
title: 'Story 86.10 — Escape in Graph mode respects open dialogs'
type: 'bugfix'
created: '2026-10-14'
status: 'done'
baseline_commit: '6f1df786a791426b041b69e4e981f1081c1d8521'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-86-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Five separate Escape handlers act on the graph (the canvas's capture-phase isolation exit, `useFocusCamera`'s window listener, `useGraphModeKeyboard`'s Escape branch, and the search and node-detail overlays' own handlers), none of them yields to what is in front of the graph, so Escape pressed with the palette, a menu or a dialog open also clears the graph selection; the node context menu takes no focus, so its own Escape loses to the graph.

**Approach:** One `window` capture-phase Escape handler owned by `KnowledgeGraphView` (so it runs on the Graph-mode canvas and the Classic `/network` page) that first yields to modals, non-tooltip Radix layers, menus, the hidden-count disclosure and non-graph dialogs, then closes the graph search overlay alone or clears isolation, the focus camera and node detail in one press, calling `preventDefault()` only when it cleared something (Story 86.10; AR7 graph Escape on every graph host; NFR-A1; AD-107).

## Boundaries & Constraints

**Always:**

- One handler, registered by `KnowledgeGraphView` (logic in a small hook beside it, e.g. `components/RelationshipGraph/useGraphEscape.ts`) as a `window` `keydown` listener in the capture phase, acting on `Escape` only and ignoring events already `defaultPrevented`.
- It returns without acting when: `selectModalOpen` is true; the document contains a `[data-radix-popper-content-wrapper]` that does not contain a `[role="tooltip"]`; or the event target is inside `[data-shell-popover]`, `[role="menu"]`, `[data-graph-disclosure]` or `[role="dialog"]:not([data-graph-overlay])`. (No element carries `data-shell-popover` until Story 88.3.)
- Otherwise, in one press: if `onEscapeOverlays?.()` returns true (it closed the graph search overlay), stop there; else clear isolation (`SigmaCameraControls.clearIsolation(): boolean`, new), the focus camera (`useFocusCamera`'s `clearFocus()`), and node detail (`closeNodeDetail` when open). Call `preventDefault()` exactly once, only when something was closed or cleared.
- It replaces: the `SigmaGraphCanvas` isolation-exit listener, `useFocusCamera`'s Escape listener (keep `clearFocus`), the Escape branch of `graph-mode/hooks/useGraphModeKeyboard.ts` (Backspace and its other behaviour unchanged, `preventDefault()` only when a key is consumed), and the local Escape handlers of `GraphSearchOverlay` and `NodeDetailOverlay`. Graph mode (`GraphModeCanvas`) passes `onEscapeOverlays: () => boolean` (true only when it closed the search overlay; node detail closes as part of the clear); the Classic `/network` host passes none.
- Markers: `GraphSearchOverlay` and `NodeDetailOverlay` roots carry `data-graph-overlay`; the hidden-count chip carries `data-graph-disclosure` on its container while the disclosure is open (its own Escape closes the disclosure and keeps the focused node).
- `EntityContextMenu` gets `role="menu"`, `role="menuitem"` items and focus on open (like `EdgeContextMenu`); Escape on either menu closes only the menu, restores focus to the element focused before it opened, and keeps the selection.
- An open shell tooltip (e.g. the first-run hint) does not stop the graph handler.

**Never:**

- No change to which keys `useGraphModeKeyboard` binds besides Escape; no new shortcuts; no `stopPropagation` / `stopImmediatePropagation` from the graph handler.
- No element gets `data-shell-popover` in this story.

## I/O & Edge-Case Matrix

| Scenario             | Input / State                                             | Expected Output / Behavior                                                                         | Error Handling |
| -------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | -------------- |
| Palette open         | node selected, palette open, Escape                       | graph untouched; palette closes                                                                    | N/A            |
| Radix menu / popover | a `DropdownMenu` open, Escape                             | graph untouched; layer closes                                                                      | N/A            |
| Tooltip only         | first-run tooltip open, node isolated, Escape             | isolation clears                                                                                   | N/A            |
| Non-graph dialog     | focus in a `[role="dialog"]` without `data-graph-overlay` | graph untouched                                                                                    | N/A            |
| Search overlay       | search overlay open (focus in its input)                  | only the search closes; isolation/focus kept; `preventDefault` called                              | N/A            |
| One-press clear      | isolated + focused + node detail open                     | all three clear in one press; `preventDefault` once                                                | N/A            |
| Nothing to clear     | nothing open, nothing selected                            | no `preventDefault`                                                                                | N/A            |
| Disclosure           | hidden-count disclosure open, focus inside                | only the disclosure closes; focused node kept                                                      | N/A            |
| Context menu         | `EntityContextMenu` open (focused), Escape                | only the menu closes; focus back to the prior element; selection kept (same for `EdgeContextMenu`) | N/A            |
| Classic `/network`   | node isolated and focused, Escape                         | isolation and focus camera clear in one press                                                      | N/A            |

</frozen-after-approval>

## Code Map

All paths under `src/renderer/src/` unless noted.

- `components/RelationshipGraph/SigmaGraphCanvas.tsx:91,102,159-165,315,400,420-431,491-513,503-506,633,645-665` -- isolation listener (window capture; clears `isolateActiveRef`, `setIsolateActive(false)`, `expandCollapse.clearIsolation()`, `scheduleResetView`); existing guarded `clearIsolationForReset(): boolean`; camera-controls object; isolate hint; `EntityContextMenu` render. File is at 497/500 code lines (`scripts/check-component-sizes.cjs`) — removing the listener frees room; keep new logic out of it.
- `components/RelationshipGraph/SigmaGraphCanvas.types.ts:21-39` -- `SigmaCameraControls` (add `clearIsolation(): boolean`).
- `hooks/domain/useFocusCamera.ts:33-34,52,81-94,131-140` -- `searchOverlayOpen` option, `clearFocus(): boolean`, Escape listener (bubble) to remove.
- `graph-mode/hooks/useGraphModeKeyboard.ts:25-32,44,47-49,60` -- Escape branch (always `preventDefault`, closes search, else detail, else `closeAllGraphOverlays`); Backspace branch; only caller `graph-mode/GraphModeCanvas.tsx:44`.
- `graph-mode/overlays/GraphSearchOverlay.tsx:84-92,100-105,118` (input `onKeyDown` Escape, `role="dialog"`); `graph-mode/overlays/NodeDetailOverlay.tsx:386-390,405-412` (dialog `onKeyDown` Escape).
- `components/RelationshipGraph/GraphHiddenCountChip.tsx:78-102,135-139` (container listener; open → stop/prevent, close, refocus trigger).
- `components/RelationshipGraph/EdgeContextMenu.tsx:35-59,103` (document listeners; focus on open; `role="menu"`, `menuitem`; no focus restore) and `EntityContextMenu.tsx:37-55,108-118` (no role, no focus, `onClick` stopPropagation).
- `components/RelationshipGraph/KnowledgeGraphView.tsx:59-80,97,115,118-119,203-210,318-325` -- props, `cameraRef`, `closeNodeDetail`, `searchOverlayOpen`, `useFocusCamera` call, reset button. Hosts: `graph-mode/GraphModeCanvas.tsx:91-99`, `pages/Network/NetworkGraphContainer.tsx:36-40`.
- Store: `stores/ui/graphSlice.ts:22-23,63-70,91-104,106-117`; `selectModalOpen` from `stores/uiStore`.
- Radix: a tooltip's popper wrapper contains `role="tooltip"` (`@radix-ui/react-tooltip` 1.2.8); Radix's own Escape is a `document` capture listener, so a `window` capture handler runs first — hence the yield rules.
- Tests: `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx:820,1425,1712`, `tests/unit/hooks/useFocusCamera.test.ts:133-249`, `graph-mode/hooks/__tests__/useGraphModeKeyboard.test.ts:86-136,244`, `components/RelationshipGraph/__tests__/GraphHiddenCountChip.test.tsx:52-116`; e2e `tests/e2e/graph-interactions.spec.ts:308,331,360,499,586-608` (`pages/GraphModePage.ts:465-473`), `graph-visual-e2e.electron.spec.ts:705`.

## Tasks & Acceptance

**Execution:**

- [x] `components/RelationshipGraph/useGraphEscape.ts` (new) + `KnowledgeGraphView.tsx` -- the one handler and its `onEscapeOverlays` prop.
- [x] `SigmaGraphCanvas.tsx` / `.types.ts`, `hooks/domain/useFocusCamera.ts`, `graph-mode/hooks/useGraphModeKeyboard.ts`, `graph-mode/overlays/{GraphSearchOverlay,NodeDetailOverlay}.tsx`, `graph-mode/GraphModeCanvas.tsx` -- remove the old Escape handlers; `clearIsolation()`; markers; `onEscapeOverlays`.
- [x] `GraphHiddenCountChip.tsx`, `EntityContextMenu.tsx`, `EdgeContextMenu.tsx` -- disclosure marker; menu roles, focus on open, focus restore on close.
- [x] Tests -- every I/O matrix row (one test per yield case, incl. the Radix-wrapper-with/without-tooltip cases), both hosts, existing suites updated to the single handler.

**Acceptance Criteria:**

- Given the renderer source, when `grep -rn "'Escape'" src/renderer/src/components/RelationshipGraph src/renderer/src/graph-mode src/renderer/src/hooks/domain/useFocusCamera.ts` runs, then graph Escape handling exists only in the new hook (menus' and the disclosure's own Escape excepted).
- Given the e2e graph specs, when they run, then they pass.

## Implementation Notes

- Planning (2026-10-14): over the token guideline, kept whole (one handler replacing five); no open questions. Decisions: the handler logic lives in a hook beside `KnowledgeGraphView` (`SigmaGraphCanvas` is at 497/500 lines); `data-graph-disclosure` is present only while the disclosure is open, so a focused trigger does not block the graph's Escape; `EdgeContextMenu` also restores focus on close (the AC tests both menus). Checkpoint 1 approved autonomously under Olivier's `/goal` run.

- Implementation (2026-10-14, subagent; first dispatch died on a network error before editing): `useGraphEscape.ts` (capture-phase handler, reads `selectModalOpen` at keypress), shared `useContextMenuDismiss.ts` (focus on open, outside-click via `contains`, Escape closes only the menu with `preventDefault` and restores focus) for both menus; `SigmaCameraControls.clearIsolation()` (reuses the guarded clear; `resetView` built on it; canvas down to 490/500 lines); `useFocusCamera` lost its listener and `searchOverlayOpen` option; the search overlay carries `data-graph-overlay` on its root and inner dialog (the inner `role="dialog"` would otherwise match the non-graph-dialog yield). Known: the hand-rolled `ui/Popover` is now yielded to through `selectLayerOpen` (review pass 1, amendment b), not only from Story 88.3's `data-shell-popover`; Escape in a text field outside dialogs and shell panels still clears the graph (no text-entry guard, as before); `closeAllGraphOverlays` had no production caller and was removed in review pass 1.

- Review pass 1 patches (2026-10-14, subagent; triage rows 1–10): `useGraphEscape` also yields to `[data-shell-panel]` (set on the `AiChatSidebar` aside and both `ContextualDrawer` roots) and to `selectLayerOpen`, ignores `repeat` and `isComposing`, keeps its helpers module-private and updates its options ref in a layout effect; the one-press clear now runs `clearFocus` before `clearIsolation`, because the focus reset already clears isolation and defers its frame past the reducer re-run — the old order also fired an immediate `resetView` that framed the still-isolated remnant before the deferred full-extent frame (pinned by a one-animation test). `useContextMenuDismiss` ignores an already-`defaultPrevented` Escape, closes on a focus-out whose `relatedTarget` is outside the menu, refocuses a re-targeted open menu (a `target` key from position plus entity / evidence, so `SigmaGraphCanvas` stays at 490/500), closes once per open, and captures the focus to restore once in a ref (StrictMode's effect replay used to re-capture the menu itself). Tests: real `ui` `DropdownMenu` and `Tooltip` beside the hook (Radix consumes the key itself, so the menu case asserts the graph had not prevented it before Radix's listener ran), the real `AiChatSidebar` and `ContextualDrawer` beside the hook, the detached-element restore spy, one e2e case (palette over an isolated node: first Escape closes the palette, second clears). Mutation probes (each restored) on the `isConnected` guard, the `defaultPrevented` check, focus-out, the re-target refocus, the close-once guard, the StrictMode capture, the clear order and both Radix rules each failed a test. `closeAllGraphOverlays` and its tests removed; stale comments fixed in `sigmaFocusControls.ts` and `graph-interactions.spec.ts`.

## Spec Change Log

- 2026-10-14, review pass 1 (orchestrator; autonomous amendment under Olivier's `/goal` run, flagged in the PR): the Always yield list was incomplete and caused a regression. (a) The AI chat panel's `stopPropagation()` used to keep the bubble-phase focus-camera and detail listeners from seeing an Escape typed in the chat; the capture-phase handler runs first, so one Escape there closed the chat _and_ cleared focus, isolation and node detail (the chat's target). Amended: the handler also yields when the target is inside a shell side panel (`[data-shell-panel]`, set on the AI chat aside and the contextual drawer; not `data-shell-popover`, which stays 88.3's). (b) It also yields while `selectLayerOpen` is true (AD-107's store signal for non-tooltip layers, fed by `useLayerPresence`), which covers the hand-rolled `ui/Popover` now instead of at 88.3; the DOM popper-wrapper check stays. (c) It ignores `event.repeat` and `event.isComposing` (a held Escape after the search overlay closed cleared everything; an IME-cancelling Escape cleared the graph). KEEP: the one window-capture handler, the order (overlays alone, else the one-press clear), `preventDefault` only when something cleared, the markers, both menus' focus and restore, the Classic host passing no `onEscapeOverlays`.

## Review Triage Log

Pass 1 (2026-10-14): blind-hunter (13), edge-case-hunter (11), verification-gap (1 + 4 other); merged by root cause. e2e 44/44, unit suites, typecheck, lint, `check:components`, `check:circular` and `check:startup-bundle` passed before the patch.

| #   | Layer           | Finding                                                                                                                        | Verdict | Evidence                                                                                                                                                                                         | Route                                                  |
| --- | --------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| 1   | blind+edge+vgap | Escape typed in the AI chat panel now also clears focus, isolation and node detail                                             | medium  | `AiChatSidebar.tsx:147-159` `stopPropagation()` shielded the old bubble listeners; the capture handler runs first and `FRONT_LAYER` does not match the aside; the chat target is the detail node | patch + amendment (a)                                  |
| 2   | blind+edge+vgap | Escape with an open context menu whose focus left it (Tab, re-targeted open menu) closes the menu and clears the graph         | medium  | the yield is target-based; `useContextMenuDismiss` never closes on focus-out, focuses only on mount, and its `document` Escape ignores `defaultPrevented` (palette over the menu closes both)    | patch                                                  |
| 3   | blind+edge      | The yield ignores `selectLayerOpen`; the hand-rolled `ui/Popover` is not yielded to                                            | low     | `selectors.ts:33`; `ui/Popover.tsx` calls `useLayerPresence`; AD-107 says not to infer layer state from DOM                                                                                      | patch + amendment (b)                                  |
| 4   | edge            | Held Escape (auto-repeat) and IME-composition Escape act on the graph                                                          | low     | after the first press closes the search, repeats run the full clear; `useShellShortcuts` already ignores repeats                                                                                 | patch + amendment (c)                                  |
| 5   | blind+vgap      | Radix yield/tooltip rules tested only on hand-written markup                                                                   | low     | no test mounts the real `ui` `DropdownMenu` or `Tooltip` beside the handler; a Radix upgrade could move the wrapper or the hidden `role="tooltip"` silently                                      | patch (real-primitive tests)                           |
| 6   | blind           | No e2e for the story's bug (palette open over a selection)                                                                     | low     | `graph-interactions.spec.ts` gained no Escape case                                                                                                                                               | patch (one e2e)                                        |
| 7   | blind           | "does not restore focus to an element that left the document" cannot fail                                                      | low     | `focus()` on a detached element is a no-op in happy-dom, so the assertion holds without the guard                                                                                                | patch                                                  |
| 8   | blind           | One-press clear animates the camera twice                                                                                      | low     | `clearIsolation()` → `scheduleResetView`, then `clearFocus()` → `resetView`; same double as before the diff                                                                                      | patch (single reset if `clearFocus` already covers it) |
| 9   | blind           | Options read through a ref updated in a passive effect; unused `escapeBelongsToFrontLayer` export and `doc` parameter          | low     | a keypress between commit and the passive effect reads old callbacks                                                                                                                             | patch (layout effect; trim API)                        |
| 10  | blind           | Dead `closeAllGraphOverlays`; stale comments (`sigmaFocusControls.ts:186`, `graph-interactions.spec.ts:601`)                   | low     | grep: no production caller after this diff                                                                                                                                                       | patch                                                  |
| 11  | blind+edge+vgap | The clearing press leaves a Radix tooltip open                                                                                 | low     | Radix dismisses only when `!defaultPrevented`; the frozen rule calls `preventDefault` when the graph cleared; the tooltip closes on the next press                                               | defer                                                  |
| 12  | blind           | `role="menu"` without the menu keyboard model (arrows, Home/End, first-item focus, separators; evidence `<p>` inside the menu) | low     | `EdgeContextMenu` already declared `role="menu"` before; the story asks for roles and focus only                                                                                                 | defer                                                  |
| 13  | blind+edge      | Focus drops to `<body>` on non-Escape closes (menu item, search/detail closed by Escape) and when the prior element is gone    | low     | pre-existing; the story's restore rule covers Escape on menus                                                                                                                                    | defer                                                  |
| 14  | blind           | Escape in a text field outside graph overlays (Network `SearchInput`) clears the graph                                         | low     | known in Implementation Notes (as before); untracked                                                                                                                                             | defer                                                  |
| 15  | blind           | `src/renderer/CLAUDE.md` silent on the window-capture rule (`stopPropagation` no longer protects; mark or register layers)     | low     | agent-context file                                                                                                                                                                               | defer                                                  |
| 16  | vgap            | The search-overlay Escape path is unreachable in production                                                                    | low     | `openGraphSearch` has no trigger — already tracked (deferred-work, 61.4 entries)                                                                                                                 | rejected (tracked)                                     |
| 17  | blind           | `GraphSearchOverlay.escape.test` copies `onEscapeOverlays` instead of mounting `GraphModeCanvas`                               | false   | `graph-mode/__tests__/GraphModeCanvas.test.tsx:73-90` mounts it and asserts the search-alone close                                                                                               | rejected                                               |

After the pass-1 patch (2026-10-14, fresh build): e2e 45/45 (the 12-spec subset plus the new palette-over-selection case), 361 unit files / 5,598 tests, typecheck, lint, `check:components`, `check:circular` and `check:startup-bundle` exit 0; the AC grep finds `'Escape'` only in `useGraphEscape`, `useContextMenuDismiss` and `GraphHiddenCountChip`.

## Verification

**Commands:**

- `npm run typecheck` -- expected: exit 0
- `npm run lint` -- expected: exit 0
- `npx vitest run tests/unit/renderer tests/unit/hooks tests/unit/stores tests/unit/components src/renderer/src/components src/renderer/src/graph-mode src/renderer/src/stores src/renderer/src/pages src/renderer/src/layout tests/unit/architecture tests/unit/config` -- expected: all pass
- `npm run check:components` and `npm run check:circular` -- expected: exit 0
