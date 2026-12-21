---
title: 'Epic 61 retro item 1 — Reset returns the whole graph: full-extent reset clears click-to-isolate'
type: 'bugfix'
created: '2026-08-24'
status: 'done'
baseline_commit: 'bd7e479fc' # origin/dev tip at implementation start (2026-08-24); anchors in Code Map verified here
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** After a node click isolates its 1-hop neighborhood, the zoom **Reset** button animates the camera to full extent while the rest of the graph stays hidden and the isolate hint stays up — `handleReset` clears focus and camera only; isolation is cleared solely by pane-click and Escape. Post-merge review H1; retro action item 1; verified still broken on dev 2026-08-24.

**Approach:** Make "return to full visible extent" _imply_ "no isolation": clear isolation inside `SigmaGraphCanvas` wherever a full-extent reset executes — the `resetView` handed out through `cameraRef` and the `resetToSeedView` handed out through `resetToSeedRef` — instead of teaching each parent caller to do it. Guard on `isolateActiveRef` so the common no-isolation path stays free of graph writes. Add the missing e2e (isolate → Reset → full graph visible, hint gone).

## Boundaries & Constraints

**Always:**

- One state transition per user gesture: reset clears isolation + hint + camera together, exactly like pane-click (`SigmaGraphCanvas.tsx:470-477`) and Escape (`:508-518`) already do.
- Clear isolation _before_ the camera math runs, so `resetView`/`resetToSeedView` frame the full node set, not the isolated remnant.
- Respect the effect-closure discipline: the renderer effect that builds the `cameraRef` object must not capture a possibly-stale `expandCollapse` — route through the always-current-ref idiom (`handleNodeClickRef` at `:402/:488/:786`) or a callback whose exposure effect carries proper deps (the `resetToSeedRef` effect at `:280-285` already does).
- The guard is `isolateActiveRef.current` — when false, the added path must do nothing beyond the existing behavior.

**Ask First:**

- Nothing anticipated. If the fix turns out to require changing `focusOps.resetView` itself (inside `sigmaFocusControls.ts`), stop and ask — that module is camera-only by design (61-6a-iii resolution) and widening its responsibility is an architectural call.

**Never:**

- Do not clear focus/selection state beyond what `handleReset` already does — this fix is about isolation only.
- Do not touch the Escape or pane-click handlers (working), the graph-identity effect (`:287-295`, working), or `useExpandCollapseGraph` internals — `clearIsolation` (`useExpandCollapseGraph.ts:641`) is the correct primitive and is not to be reimplemented.
- No new props on `KnowledgeGraphView` and no store round-trip — the existing refs are the seam.

## I/O & Edge-Case Matrix

| Scenario                      | Input / State                                              | Expected Output / Behavior                                                       | Error Handling |
| ----------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------- |
| Reset under isolation         | Node clicked (isolate active, hint visible), Reset clicked | All nodes visible again, hint gone, camera at full extent — one press            | —              |
| Reset without isolation       | No isolation active, Reset clicked                         | Exactly today's behavior (focus cleared or camera reset); no extra graph writes  | —              |
| Reset-to-seed under isolation | Isolation active, reset-to-seed control invoked            | Isolation cleared before re-layout, so layout/cache run on the full visible set  | —              |
| Escape after Reset            | Isolation was cleared by Reset, Escape pressed             | Escape falls through to the normal focus/overlay handlers (capture guard is off) | —              |

</frozen-after-approval>

## Code Map

Line anchors verified on `origin/dev` (branch `fix/epic-61-reset-clears-isolate`) 2026-08-24.

- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` — **the whole fix lives here.**
  - `:402` `handleNodeClickRef` + `:488` per-render assignments — the always-current-ref idiom to copy for a `clearIsolateOverlayRef` (or equivalent) if the renderer effect needs it.
  - `:411-429` `handleNodeClick` — where isolation is armed (`expandCollapse.isolateSelection`, `isolateActiveRef.current = true`, `setIsolateActive(true)`).
  - `:470-477` `handlePaneClick` — the model transition to mirror: `clearIsolation()` + `clearAllDimming()` + flag drop + `scheduleResetView`.
  - `:508-518` capture-phase Escape handler — guard is `isolateActiveRef.current`; after this fix Reset also drops that flag, so Escape correctly stops swallowing keystrokes (matrix row 4).
  - `:280-285` `resetToSeedRef` exposure effect — wrap `expandCollapse.resetToSeedView` here with the isolation-clear; this effect's dep array already carries `expandCollapse.resetToSeedView`, so closure staleness is not a risk at this site.
  - `:778-790` `cameraRef.current` object built inside the renderer effect — wrap `resetView` (currently `focusOps.resetView` passthrough at `:783`) with the guarded isolation-clear; use the ref idiom for the `expandCollapse.clearIsolation` reach so the effect does not capture a stale hook instance.
- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` — **read-only evidence, do not edit**: `handleReset` (`:294-301`) routes `clearFocus() || cameraRef.current?.resetView()`; `resetGraphView` (`:278`) and the mode-handoff reset also call `cameraRef.current?.resetView()` — all inherit the fix through the wrapped `resetView`. `onResetToSeed` (`:381`) calls `resetToSeedRef.current?.()`.
- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts:641` — `clearIsolation` (attrs + `syncMirror`), the primitive to call; read-only.
- `tests/e2e/graph-interactions.spec.ts` — add the isolate→Reset e2e beside the existing isolate specs (`:535`, `:586`); `tests/e2e/pages/GraphModePage.ts` already provides `isolateStateOf` and `isolateHint` helpers, and the Reset control is reachable via the zoom controls the existing specs use.
- `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` — has camera-controls + isolate coverage; add/extend a unit assertion that the `cameraRef.resetView` handed out clears `isolateState` when active (mind the tautological-mock trap this suite was flagged for: assert graph attrs / mirror state, not that a mock was called).

## Tasks & Acceptance

**Execution:**

- [x] `SigmaGraphCanvas.tsx` — wrap the `cameraRef` `resetView` with a guarded isolation-clear (flag + state + `clearIsolation()`), using the always-current-ref idiom — every full-extent reset caller (Reset button, focus-clear paths, mode handoff) inherits the fix at one seam.
- [x] `SigmaGraphCanvas.tsx` — wrap `resetToSeedView` at the `resetToSeedRef` exposure effect the same way — reset-to-seed re-layout must run on the full set, closing H1's compounding path.
- [x] `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` (or the canvas's colocated suite) — unit-cover matrix rows 1–2 via real graph-attr assertions — this is the layer that proves the guard (no writes when inactive).
- [x] `tests/e2e/graph-interactions.spec.ts` — add "click-to-isolate: Reset restores the full view and clears the hint" — the e2e whose absence let H1 survive three stabilization PRs.

**Acceptance Criteria:**

- Given an isolated neighborhood, when the user clicks the zoom Reset control, then every node's `isolateState` is cleared, the isolate hint unmounts, and the camera animates to full extent — in one press (e2e-asserted via `isolateStateOf`/`isolateHint`).
- Given no active isolation, when Reset is clicked, then no graph attribute writes occur beyond today's behavior (unit-asserted).
- Given `npm run typecheck` && `npm run lint`, both exit 0 at zero warnings with no new suppressions.
- Given the full graph unit sweep (hooks + `KnowledgeGraphView.sigma`) and `npx playwright test --project=electron tests/e2e/graph-interactions.spec.ts tests/e2e/graph-mode-aware-layout.spec.ts`, all pass (e2e requires a fresh `npm run build:electron` first; restore node ABI after: `node scripts/native-cache-manager.cjs ensure node`).

## Design Notes

**Why the seam is `SigmaGraphCanvas`'s handed-out callables, not `handleReset`.** Isolation state (attrs, `isolateActiveRef`, hint) lives entirely inside `SigmaGraphCanvas`; `KnowledgeGraphView` has no isolate handle by design. Teaching `handleReset` about isolation would need a new ref seam _and_ would miss the other `resetView` callers (`resetGraphView:278`, the mode-handoff reset). Wrapping at `:783` establishes the invariant "full extent ⇒ no isolation" once. The semantic is already what pane-click/Escape implement; Reset was the one gesture left out.

**Closure-staleness note (the trap in this file).** The renderer effect that builds `cameraRef.current` runs on renderer identity, not on `expandCollapse` identity — capturing `expandCollapse.clearIsolation` directly risks a stale hook instance after re-seed. The file's own answer is the `handleNodeClickRef` idiom (`:786` routes `selectNode` through it); do the same for the isolation-clear.

## Verification

**Commands:**

- `npm run typecheck` — exit 0 (excludes tests; the vitest runs gate test edits).
- `npm run lint` — exit 0 at `--max-warnings=0`.
- `npx vitest run tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx src/renderer/src/hooks/domain/__tests__ tests/unit/hooks` — all green.
- `npm run build:electron && npx playwright test --project=electron tests/e2e/graph-interactions.spec.ts tests/e2e/graph-mode-aware-layout.spec.ts` — all pass (21 tests once the new spec lands); then `node scripts/native-cache-manager.cjs ensure node`.

**Manual checks (if no CLI):**

- In the running app: click a node (graph isolates, hint appears) → click the zoom Reset button → the full graph is visible, the hint is gone, one press. Repeat with Escape and pane-click to confirm no regression in the two working paths.

## Suggested Review Order

**The seam (entry point)**

- `clearIsolationForReset` — the guarded clear both wrapped callables share; ref-idiom keeps closures fresh
  [`SigmaGraphCanvas.tsx:247`](../../src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx#L247)

- The wrapped `resetView` in the `cameraRef` object — every full-extent caller inherits the fix here
  [`SigmaGraphCanvas.tsx:776`](../../src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx#L776)

- The wrapped `resetToSeedView` exposure (+ new unmount cleanup)
  [`SigmaGraphCanvas.tsx:259`](../../src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx#L259)

**The size-budget extraction (behavior-preserving move)**

- Two pure reducer helpers moved verbatim out of the canvas
  [`sigmaNodeReducerHelpers.ts:1`](../../src/renderer/src/components/RelationshipGraph/sigmaNodeReducerHelpers.ts#L1)

**Proofs**

- Matrix rows 1–4: real graph-attr + hint + deferred-camera assertions; widened zero-writes spy surface
  [`KnowledgeGraphView.sigma.test.tsx:1423`](../../../tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx#L1423)

- The e2e whose absence let H1 survive: isolate → Reset → full view, hint gone, settled-ratio poll
  [`graph-interactions.spec.ts:613`](../../../tests/e2e/graph-interactions.spec.ts#L613)

- New `closeNodeDetailOverlay()` page-object helper (X-based; Escape-based dismiss deliberately kept separate)
  [`GraphModePage.ts:245`](../../../tests/e2e/pages/GraphModePage.ts#L245)

- Extracted helpers' own suite
  [`sigmaNodeReducerHelpers.test.ts:1`](../../../tests/unit/components/RelationshipGraph/sigmaNodeReducerHelpers.test.ts#L1)
