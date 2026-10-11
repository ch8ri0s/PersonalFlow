---
title: 'Story 61.3 — Focus-driven camera'
type: 'feature'
created: '2026-07-27'
baseline_revision: 'c5873add371eb9dce57a8c1ca2dfb166332d03a8'
status: 'done' # shipped 90fbaa4b7; owed adversarial review ran 2026-08-01 (db1cc9876); merged to dev via PR #720 (2026-08-07)
review_loop_iteration: 1
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-61-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/61-1-company-graph-fully-loaded-and-frozen.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/tests/CLAUDE.md'
warnings:
  - 'out-of-epic-order' # Story 61.2 (tag mode + toggle) is still `backlog`; 61.3 lands on 61.1's frozen Company-mode layout only.
  - 'oversized' # ~4.1k tokens vs the 1600 target — the file:line anchor density is deliberate (two 800+ line files in scope).
---

<intent-contract>

## Intent

**Problem:** Story 61.1 froze the graph layout, but navigation is still click-then-pan-then-zoom by hand: clicking a node dims non-neighbors and opens a details panel, yet the camera never moves, and the only camera actions are manual zoom buttons plus an `animatedReset` that snaps to Sigma's default state rather than the graph's visible extent.

**Approach:** Make selection drive the camera. Extend the existing `SigmaCameraControls` seam with `focusNode(nodeId)` / `resetView()`, backed by a pure framing calculator over Sigma's post-reducer display data; add a focus chip, an Escape / empty-canvas exit that clears focus and panel as one state, a queue for clicks that land mid-layout, and explicit cancellation so manual gestures always win.

## Boundaries & Constraints

**Always:**

- Frame over **visible** nodes only, determined by `sigma.getNodeDisplayData(id)?.hidden !== true` — the post-reducer cache collapses all three hide layers (graphology `hidden`, `nodeReducer` filter/past-employment/tag hides, seed exemptions) into one flag, and its `x`/`y` are already in framed-graph space (camera space). Never bbox raw graphology `x`/`y`: hidden nodes keep stale far-flung coordinates outside tag mode.
- All framing math lives in a **new pure module** with no Sigma import, unit-tested to ≥80% diff coverage. `SigmaGraphCanvas.tsx` is coverage-excluded (`vitest.config.ts:74-79`), so logic placed there is untestable — keep its additions to thin wiring.
- Reuse the existing dimming path (`expandCollapse.selectNode` / `clearAllDimming`, `useExpandCollapseGraph.ts:490-522`, `shouldDim` branch at `SigmaGraphCanvas.tsx:504-509`). Do not introduce a second dim mechanism.
- New user-facing strings use `graphMode.*` keys (NOT `network.*`) and land in `en.json`, `fr.json`, **and** `tests/setup/i18n-setup.ts:973+`.
- Cancel an in-flight camera animation with `camera.animate(camera.getState(), { duration: 0 })`. `camera.setState()` does **not** cancel — verified at `sigma.cjs.dev.js:148-230` — so manual gestures would otherwise be overwritten on the animation's next frame.
- Any `.sort()` added takes an explicit comparator (SonarCloud S2871); avoid nested ternaries (S3358) and keep new functions under cognitive complexity 15 (S3776) — all three bit this branch in `5fc1d10b4`.

**Block If:**

- `SigmaGraphCanvas.tsx` cannot absorb the wiring within its ESLint budget (`max-lines: 700` effective, ~66 lines headroom; one `sonarjs/cognitive-complexity` suppression already banked at `eslint-suppressions.json:362`) without restructuring code this story does not own.
- Focus-exit cannot be slotted into graph mode's Escape precedence (`useGraphModeKeyboard.ts:34-48`) without regressing the existing assertion that Escape closes the tag detail card (`tests/e2e/graph-interactions.spec.ts:222`).

**Never:**

- No edge dimming. `edgeReducer` (`SigmaGraphCanvas.tsx:527-591`) has no dim path and its `res.hidden = edgeData.hidden ?? false` restore at `:561-564` clobbers earlier writes — out of scope.
- No search-result focus, no member-list focus hop, no mode-switch re-focus — Story 61.4.
- No mode toggle, tag mode, or per-mode position caching — Story 61.2.
- No removal of the degrees selector, relation-type checkboxes, or filter inputs — Story 61.6.
- No expand-on-click changes; do not alter what `expandCollapse.handleNodeClick` fetches.

## I/O & Edge-Case Matrix

Applies to the pure framing calculator. `view` = current viewport corners in framed-graph space; ratio is Sigma's (smaller = more zoomed in).

| Scenario                 | Input / State                                                    | Expected Output / Behavior                                                              | Error Handling                        |
| ------------------------ | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------- |
| Node + visible neighbors | 1 node + 3 visible neighbors spread over a sub-region            | `{x,y}` = bbox centre; `ratio` = current × (largest axis fill) ÷ (1 − 2 × 0.15 padding) | none                                  |
| Zero visible neighbors   | node with no visible neighbor (zero-extent bbox)                 | centres on the node; ratio clamped to `MIN_FOCUS_RATIO` (readable max zoom-in)          | never divides by a zero extent        |
| Giant hub                | neighborhood bbox ≥ full visible extent                          | ratio clamped to the reset ratio — never zooms out past full visible extent             | none                                  |
| Near-no-op               | target centre and ratio within tolerance of current camera state | returns `null` — caller skips the animation entirely                                    | none                                  |
| Empty visible set        | every candidate node hidden, or graph empty                      | returns `null` — caller performs no camera move                                         | no throw; caller must tolerate `null` |
| Degenerate viewport      | viewport extent 0 (unmeasured container)                         | returns `null`                                                                          | no division by zero                   |

</intent-contract>

## Code Map

- `src/renderer/src/components/RelationshipGraph/focusCamera.ts` -- **NEW.** Pure framing calculator: `computeFrameTarget(points, view, currentRatio, opts)` → `{x,y,ratio} | null`, plus `isNearNoOp`. No Sigma/graphology import.
- `src/renderer/src/hooks/domain/useFocusCamera.ts` -- **NEW.** Owns `focusedNodeId`, the pending-focus queue drained on layout-settle, Escape handling, and clear-focus. Leaf module (must not import `SigmaGraphCanvas` — `.sentrux` cycle cap is 21, `max_cycles` gates hard).
- `src/renderer/src/components/RelationshipGraph/GraphFocusChip.tsx` -- **NEW.** Focus chip: focused node name + "Esc to exit".
- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` -- `SigmaCameraControls` at `:34-39` gains `focusNode`/`resetView`; implemented at `:669-675` where `renderer` is in scope. New `onPaneClick` prop (`handlePaneClick` at `:392-398` currently clears dimming only — it never closes the details panel). Mouse-captor listeners for gesture cancellation. Suppress the `layoutVersion` auto-`animatedReset` at `:718-744` while focus is active/pending — it fires `animatedReset({duration:300})` on every bump and will fight the focus animation.
- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` -- add `layoutSettled` to `GraphMirrorState` (`:121-125`). `layoutVersion` alone is **not** a settle signal: it is bumped by the mode-switch (`:333`), min-connections re-apply (`:466`/`:476`), and `useTagLayoutResize` paths too.
- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` -- mounts `useFocusCamera`; already owns `selectedNodeId` (`:50`), `cameraRef` (`:56`), `sigmaGraphRef` (`:58`), `sigmaMirrorState` (`:51`). `handleReset` (`:199-204`) switches to `resetView()`. Renders the chip. New `onPaneClick` prop passed through.
- `src/renderer/src/graph-mode/GraphModeCanvas.tsx` -- passes `onPaneClick` → `closeNodeDetail()` (mirrors the existing `onNodeClick` → `openNodeDetail` pattern at `:36-42`).
- `src/renderer/src/graph-mode/hooks/useGraphModeKeyboard.ts` -- Escape precedence chain (`:34-48`); only mounted in graph mode, so the Network page has no Escape handler at all today.
- `src/renderer/src/i18n/locales/en.json` -- `graphMode` block at `:3077-3217`; add a `focus` subkey. `fr.json` parity is enforced by `tests/unit/architecture/locale-parity.test.ts`.
- `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` -- `mockCamera` at `:51-55` stubs only `animatedZoom/animatedUnzoom/animatedReset`; `MockSigma` at `:50-75` lacks `getNodeDisplayData`/`getMouseCaptor`. Unextended, every test in this file throws on mount.
- `tests/unit/hooks/useExpandCollapseGraph.chunkedLayout.test.ts` -- the rAF-stub template to copy (synchronous `requestAnimationFrame` replacement + restore; no fake timers).

## Tasks & Acceptance

**Execution:**

- [x] `src/renderer/src/components/RelationshipGraph/focusCamera.ts` -- create the pure framing calculator per the I/O matrix, with `FOCUS_PADDING = 0.15`, `FOCUS_DURATION_MS = 300`, `MIN_FOCUS_RATIO`, and near-no-op tolerance as named exported constants -- keeps all testable math out of the coverage-excluded canvas file.
- [x] `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` -- add `layoutSettled: boolean` to `GraphMirrorState`; set `false` when the seed-edge effect begins (and on new `graph` identity), `true` in `finishSeedPopulation` (`:392-410`) -- gives the focus queue a signal that means "the seed layout froze", which `layoutVersion` does not.
- [x] `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` -- extend `SigmaCameraControls` with `focusNode(nodeId)`/`resetView()`; implement both at `:669-675` by reading `getNodeDisplayData`, converting viewport corners via `viewportToFramedGraph`, calling `computeFrameTarget`, then `camera.animate(target, {duration: FOCUS_DURATION_MS, easing: 'quadraticInOut'})`. Add the `onPaneClick` prop, bind `getMouseCaptor().on('wheel'|'mousemovebody')` to cancel in-flight animations, and gate the `:718-744` auto-reset on no active/pending focus -- this is the only seam where `renderer` is in scope.
- [x] `src/renderer/src/hooks/domain/useFocusCamera.ts` -- create the hook: focus state, queue-until-`layoutSettled` (drop the queue on graph-identity change or unmount — `cancel()` never fires `onComplete`, so an undrained queue would hang forever), clear-focus, and an Escape listener that no-ops when no focus is active or when the graph-mode search overlay is open.
- [x] `src/renderer/src/components/RelationshipGraph/GraphFocusChip.tsx` -- create the chip using the established shadcn/ui + `tGraphMode` conventions; interpolate the focused node's label.
- [x] `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` -- mount `useFocusCamera`, drive `focusNode` from the existing `enrichedNodeClick` (`:213-230`), render the chip, wire `onPaneClick` to clear focus + `setSelectedNodeId(null)`, and repoint `handleReset` (`:199-204`) at `resetView()` -- so the reset button, Escape, and empty-click all land on one "full visible extent" definition.
- [x] `src/renderer/src/graph-mode/GraphModeCanvas.tsx` -- pass `onPaneClick` → `closeNodeDetail()` so the panel closes with focus in the full-screen shell too.
- [x] `src/renderer/src/i18n/locales/en.json`, `.../fr.json`, `tests/setup/i18n-setup.ts` -- add `graphMode.focus.*` (chip label + Esc hint) to all three -- omitting the test bundle renders raw keys under happy-dom; omitting `fr.json` fails locale parity.
- [x] `tests/unit/components/RelationshipGraph/focusCamera.test.ts` -- **NEW.** Unit-test every I/O matrix row, including both clamps and both `null` paths.
- [x] `tests/unit/hooks/useFocusCamera.test.ts` -- **NEW.** Cover: click while settling queues then drains on settle; queue discarded on teardown; Escape clears focus; Escape no-ops with no focus.
- [x] `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` -- extend `mockCamera` with `animate`/`getState`/`isAnimated` and `MockSigma` with `getNodeDisplayData`/`getMouseCaptor`; add focus-chip render + camera-called assertions. Add any new lucide icon to the `vi.mock('lucide-react')` list at `:78-88`.
- [x] `tests/e2e/graph-interactions.spec.ts` -- add a focus flow: click a node → camera ratio changed and chip visible; Escape → ratio restored, chip gone. Reuse the `waitForStableLayout` polling pattern (currently module-private at `graph-mode-aware-layout.spec.ts:130-157` — promote it to `tests/e2e/pages/GraphModePage.ts` rather than copying).

**Acceptance Criteria:**

- Given a settled graph, when a node is clicked, then the camera animates ~300ms to frame that node plus its visible direct neighbors with ~15% padding, non-neighborhood nodes dim via the existing `shouldDim` path, and the details panel opens — in **both** the Network page and graph-mode shells.
- Given an active focus, when a different node is clicked, then the camera animates directly to the new neighborhood with no intermediate zoom-out.
- Given an active focus, when Escape is pressed or empty canvas is clicked, then focus, dimming, the chip, and the details panel clear as one state and the camera animates to the full visible extent.
- Given an active focus, then a chip shows the focused node's name and the Esc hint; it disappears when focus clears.
- Given the layout is still settling, when a node is clicked, then the focus is queued and executed once `layoutSettled` becomes true — and is discarded, not left pending, if the graph is torn down first.
- Given an in-flight camera animation, when the user scrolls, drags the stage, or presses a zoom button, then the animation cancels immediately and the manual gesture wins.
- Given a node is hovered without clicking, then only the existing hover dim appears and the camera does not move.
- Given a `layoutVersion` bump arrives while a focus is active or pending, then the pre-existing auto-`animatedReset` does not fire.

## Spec Change Log

- 2026-07-28: `bmad-loop` dev session hit the 90-minute `session_timeout_min` before it could self-commit, leaving the completed implementation uncommitted with `rollback_on_failure` off. Manually verified and committed rather than discarded — see Review Triage Log.

## Review Triage Log

- 2026-07-28 (manual verification, not the automated review pass): `npm run typecheck` clean, `npm run lint` clean, `npx vitest run tests/unit/components/RelationshipGraph/focusCamera.test.ts tests/unit/hooks/useFocusCamera.test.ts tests/unit/components/RelationshipGraph/sigmaFocusControls.test.ts tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` — 73/73 green; broader sweep (`tests/unit/hooks tests/unit/components/RelationshipGraph tests/unit/renderer tests/unit/stores tests/unit/architecture/locale-parity.test.ts`) — 2052/2052 green, no regressions. `check:circular` — same 5 pre-existing cycles, none new. `diff-coverage.cjs` reports no changed files (compares committed history only, not the working tree — not meaningful pre-commit). Read every changed/new file against the 8 ACs above; all wired correctly in both the Network page and graph-mode shells. e2e specs updated but not executed (needs `npm run build:electron`) — flagging for a `npm run test:e2e` pass before the eventual PR, per the 61.1 precedent. The automated review pass (`bmad-dev-auto` on the done spec) never ran because the dev session timed out before marking done — recommend running it (or an equivalent fresh-context review) before merge, since this skipped the loop's normal adversarial review stage.

## Design Notes

**Why `getNodeDisplayData` is the visibility source.** `nodeDataCache[node]` is the `nodeReducer`'s output after `normalizationFunction.applyTo(data)` (`sigma.cjs.dev.js:1944-1950`, `:2513`). So one lookup yields both the true on-screen `hidden` and coordinates already in camera space — no fourth visibility predicate to keep in sync with `countVisibleNodes`, and no coordinate conversion.

**Ratio derivation (avoids reimplementing Sigma's matrix):**

```ts
const view = {
  tl: sigma.viewportToFramedGraph({ x: 0, y: 0 }),
  br: sigma.viewportToFramedGraph({ x: width, y: height }),
};
// fill = largest axis the bbox occupies relative to the current view
ratio =
  (currentRatio * Math.max(bboxW / viewW, bboxH / viewH)) / (1 - 2 * PADDING);
ratio = clamp(ratio, MIN_FOCUS_RATIO, resetRatio); // never past readable-in, never past full-extent-out
```

`resetRatio` comes from running the same calculator over **all** visible nodes — the one definition shared by `resetView()`, Escape, empty-click, and the reset button.

**"~15% opacity" is satisfied by the existing dim, deliberately.** The epic's AC phrases dimming as an opacity; the shipped `shouldDim` branch instead flattens colour to `#cccccc` and blanks the label (`SigmaGraphCanvas.tsx:504-509`), matching hover dim. The epic's own Additional Requirements mandate reusing "the hover-dimming reducer (re-driven by selection)", so this story matches the established treatment rather than introducing a second, parallel dim with real alpha. Not a miss — a resolved decision.

**Cancellation.** `camera.animate` cancels a prior run through its own `if (this.nextFrame) cancelAnimationFrame(...)` branch, so a zero-duration animate to the current state is a clean stop; `animatedZoom`/`animatedUnzoom` re-enter `animate` and therefore cancel for free — only wheel and stage-drag need explicit listeners.

## Verification

**Commands:**

- `npm run typecheck` -- expected: clean on both main and renderer projects
- `npm run lint` -- expected: 0 errors/warnings; `SigmaGraphCanvas.tsx` gains no new suppression
- `npx vitest run tests/unit/components/RelationshipGraph/focusCamera.test.ts tests/unit/hooks/useFocusCamera.test.ts` -- expected: all green
- `npx vitest run tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx tests/unit/hooks tests/unit/components/RelationshipGraph` -- expected: green, no regression from the extended Sigma mock
- `npm run check:circular` -- expected: no new cycle (baseline 5; `.sentrux` cap 21)
- `node scripts/diff-coverage.cjs --base origin/dev --min 80` -- expected: ≥80% on changed lines
- `npx vitest run tests/unit/architecture/locale-parity.test.ts` -- expected: green (en/fr parity)

**Manual checks (if no CLI):**

- e2e is not runnable in this environment (needs `npm run build:electron` + Electron launch). Record which specs were updated and flag them for a local `npm run test:e2e` before merge, per the 61.1 precedent.
