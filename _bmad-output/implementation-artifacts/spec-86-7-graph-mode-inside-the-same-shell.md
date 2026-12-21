---
title: 'Story 86.7 — Graph mode inside the same shell'
type: 'refactor'
created: '2026-10-14'
status: 'done'
baseline_commit: '257b40919f4ee559f76a6024ace02f9a1007ef5c'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-86-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Graph mode still bypasses routing: `AppRoutes` returns `GraphLayout` early, so a mode switch tears down the top bar, sidebar and AI panel (losing the chat draft), a stored Graph mode swallows `/oauth/callback`, `/welcome` and `/onboarding/*`, and graph errors or a failing rail can blank the window.

**Approach:** Delete `GraphLayout`; `AppShell` renders in both modes and only its content slot branches on `viewMode` (`<Outlet/>` or a lazy `GraphModeCanvas`); the rail comes from a lazy `graph` registry entry inside its own boundary; graph load errors and the slot's generic error offer a way back through `navigateClassic`; OAuth and onboarding finish through `navigateClassic` (Story 86.7; AR1, AR2, AR3 graph entry, AR9 canvas resize, AR10, AR16 first callers; FR54; UX-DR124/142/196/197).

## Boundaries & Constraints

**Always:**

- `AppRoutes` no longer returns early for Graph mode (the onboarding-loading check and router registration run first, as today); shell-less routes render outside the shell in both modes, so a stored Graph mode never blocks `/oauth/callback`, `/welcome` or `/onboarding/*`. `graph-mode/GraphLayout.tsx` is deleted.
- Content slot (`layout/ShellContent.tsx`): Classic → `<Outlet/>` in the existing `data-slot-mode="classic"` wrapper; Graph → `data-slot-mode="graph"` wrapper (no padding, fills the slot) rendering a statically imported `graph-mode/` slot component that holds the graph load boundary and `React.lazy(GraphModeCanvas)`. The slot is the only place that branches the layout on `viewMode`. The content-area palette trigger renders in Classic only (Graph mode had none; Story 87.9 moves it to the top bar). `SlotBoundary` also resets on view-mode change.
- The shell stays mounted across a mode switch: top bar, rail frame, AI chat panel (draft kept), overlays. The AI panel's Graph-mode rules move from `GraphLayout` into the shell (`currentPage: 'graph'`; `selectedData` only for an open `Contact` node). The top-bar view-mode handler (`ShellTopBar`) handles both directions: `'graph'` → `switchToGraph(pathname)` (no navigation), `'classic'` → `navigateClassic()`.
- Rail: `railRegistry.graph` is a `React.lazy` no-prop component in `graph-mode/` adapting today's `GraphSidebar` (collapsed from `selectNavRailState`). `AppShell` renders `railRegistry[viewMode]` inside a rail boundary: `Suspense` (empty fallback at the current rail width) + an error boundary whose fallback shows `shell.railLoadError` with a Retry button (`shell.railRetry`) that remounts the rail content and, in Graph mode, Back to Classic (`graph.backToClassic` → `navigateClassic()`); collapsed, only the named icon buttons show. (Until Epic 87 splits frame from content, the fallback replaces the whole sidebar column.)
- Graph load error: if the canvas chunk fails to load or Sigma fails to initialise in Graph mode, `graph-mode/` shows `graph.loadError` with Back to Classic (`navigateClassic()`) while the chrome stays usable; the Classic `/network` page keeps today's Sigma error text.
- `SlotBoundary`'s generic error in Graph mode offers Go home (`navigateClassic('/')`) and Back to Classic (`navigateClassic()`).
- Canvas resize: a `ResizeObserver` on the graph container calls Sigma's refresh scheduling (the same call Sigma's own window-resize handler makes) when the container size changes — never `resetView` — so a sidebar width change neither clips nor recentres the graph.
- `OAuthCallback` navigates with `navigateClassic('/settings')` (every success and error path); onboarding exits into shell routes (`OnboardingComplete`, and the Welcome / Gmail / Manual / LinkedIn onboarding navigations to shell routes) use `navigateClassic(target)`.
- New keys in en and fr (and the test i18n resources): `shell.railLoadError`, `shell.railRetry`, `graph.loadError` ("The graph could not be loaded."), `graph.backToClassic` ("Back to Classic"); icon-only buttons are named by them.

**Never:**

- No change to `navigateClassic`'s ordering (the stale-page-on-path fix is Story 86.9's requirement, see deferred work); no palette / node-detail / footer Settings / graph-hook migration (86.9); no `useNavigate` lint ban (86.9); no Escape changes (86.10); no bundle check (86.8).
- No new graph libraries in the startup chunk: `graph-mode/` slot and registry modules reach `GraphModeCanvas` / `GraphSidebar` only through `React.lazy`.

## I/O & Edge-Case Matrix

| Scenario                  | Input / State                                                     | Expected Output / Behavior                                                                                        | Error Handling                        |
| ------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Switch modes with a draft | AI panel open, draft typed, Classic → Graph → Classic             | top bar, rail frame, AI panel mounted once; draft kept; URL unchanged by `switchToGraph`                          | N/A                                   |
| Stored Graph, OAuth       | `viewMode='graph'` persisted, app opens `#/oauth/callback?code=…` | callback page renders outside the shell, exchange runs, then `navigateClassic('/settings')` → Settings in Classic | errors also go to Settings            |
| Stored Graph, onboarding  | `viewMode='graph'`, `/welcome`                                    | welcome renders; finishing → `navigateClassic(target)`                                                            | N/A                                   |
| Graph slot                | `viewMode='graph'` on `/contacts`                                 | slot `data-slot-mode="graph"` with the canvas; no Classic page mounted; no palette trigger                        | N/A                                   |
| Canvas chunk fails        | lazy import rejects                                               | `graph.loadError` + Back to Classic; chrome usable                                                                | Back → Classic                        |
| Rail throws               | rail content throws                                               | `shell.railLoadError` + Retry (remounts) + Back to Classic in Graph                                               | Retry recovers when the cause is gone |
| Slot error in Graph       | non-graph error in the slot                                       | Go home → `navigateClassic('/')`; Back to Classic → `navigateClassic()`                                           | N/A                                   |
| Sidebar width changes     | pin/unpin in Graph                                                | container observer schedules a Sigma refresh; `resetView` not called                                              | N/A                                   |

</frozen-after-approval>

## Code Map

All paths under `src/renderer/src/` unless noted.

- `graph-mode/GraphLayout.tsx` (201 lines) -- DELETE. Graph-only bits to move: `GraphSidebar` rail (:144-147), `GraphModeCanvas` container `flex flex-1 flex-col min-w-0 rounded-2xl overflow-hidden` (:149-151), AI `selectedData` contact gate (:63-70, :159), the `'classic'` branch of `handleViewModeChange` (:94-103). It has its own `useTheme()` (:51) — the shell already takes `AppRoutes`' theme. It lacked drawer, feedback widget and update notification (the shell mounts them in both modes now).
- `layout/AppShell.tsx:27,29-33,46,64-71` -- `railRegistry.classic` today; theme props; `TooltipProvider`; body row. `layout/ShellContent.tsx:58-68` -- `<main id="shell-main">`, `PaletteTrigger` (:63), Classic slot. `layout/ShellTopBar.tsx:7-8,38-45` -- handles `'graph'` only. `layout/ShellSidePanels.tsx:57-59` -- AI `selectedData` without the contact gate. `layout/railRegistry.ts:7-16`; `layout/ClassicRail.tsx`. `layout/SlotBoundary.tsx:41-66,71-72,101-107,131-133` (fallback Go home via `navigate('/')`, reset on `location.key`).
- `layout/AppRoutes.tsx:12,103,109,111-118,121-123,128-135,159-198` -- lazy `GraphLayout`, `useTheme`, `useClassicRouterRegistration`, the Graph early return (with `PageLoading` Suspense), onboarding loading after it, shell-less routes, layout route.
- `graph-mode/GraphModeCanvas.tsx:29,78-81` -- no props, `data-testid="graph-mode-canvas"`, no error UI; only importer was `GraphLayout`. `components/RelationshipGraph/SigmaErrorBoundary.tsx:14-21` (wraps the canvas at `SigmaGraphCanvas.tsx:681`) renders `graphMode.error.loadFailed` text — give Graph mode its own fallback (e.g. a host-provided fallback prop) and keep `/network`'s text.
- `components/sidebar/GraphSidebar.tsx:184-192,204-207,244` -- `collapsed` / unused `onCollapse`; Settings item still `switchToClassic()` + `navigate('/settings')` (86.9 migrates it).
- Resize: only `components/RelationshipGraph/hooks/useContainerWidthReady.ts:21-25` observes the container (sets `ready`); Sigma 3.0.3 itself only listens to window `resize` → `scheduleRefresh()` (`node_modules/sigma/dist/sigma.cjs.dev.js:1540-1544`); `resetView` callers `KnowledgeGraphView.tsx:299,318`, `useModeFocusHandoff.ts:124`, `useFocusCamera.ts:90`.
- `pages/OAuthCallback.tsx:30,42,60,67,73` -- `setTimeout(() => navigate('/settings'), …)`; `pages/onboarding/OnboardingComplete.tsx:361-368` (`navigate('/dashboard')`); `pages/Welcome.tsx:105`, `pages/onboarding/GmailOnboarding.tsx:408,422`, `ManualOnboarding.tsx:125`, `LinkedInOnboarding.tsx:115`.
- i18n: `i18n/locales/{en,fr}.json` (no `shell` / `graph` namespace yet; `graphMode.error.loadFailed` exists); test resources `tests/setup/i18n-setup.ts` (real i18next, inline resources) — add the four keys.
- Tests: `tests/unit/renderer/components/GraphLayout.create.test.tsx`, `GraphLayout.leaveGraph.test.tsx`, `ShellShortcutsAndContext.test.tsx`, `SidebarModeSwitch.test.tsx` (expects `graph-sidebar` synchronously — a lazy rail needs `findBy`), `helpers/modeSwitchHarness.tsx` (copies the old AppRoutes branch), `helpers/shellStubs.tsx:179-191` (GraphSidebar / GraphModeCanvas stubs), `layout/__tests__/AppRoutes.classicRouter.test.tsx:48-50,119,134` (mocks `GraphLayout`), `tests/unit/architecture/layout-import-guard.test.ts:22` (uses `graph-mode/GraphLayout.tsx` as a probe — switch to another existing `graph-mode/` file), `AppShell.test.tsx:215` (`data-slot-mode="classic"`). e2e graph specs (`graph-interactions`, `graph-mode-aware-layout`, `network-semantic-search`) must stay green.

## Tasks & Acceptance

**Execution:**

- [x] `layout/AppRoutes.tsx` -- drop the Graph early return; delete `graph-mode/GraphLayout.tsx`.
- [x] `layout/ShellContent.tsx`, `layout/SlotBoundary.tsx`, `graph-mode/` slot component -- Graph slot branch, graph load boundary, Classic-only trigger, reset on view mode, Graph-mode slot error actions.
- [x] `layout/AppShell.tsx`, `layout/railRegistry.ts`, rail boundary component, `graph-mode/` rail adapter -- lazy `graph` entry; rail boundary with Retry / Back to Classic.
- [x] `layout/ShellTopBar.tsx`, `layout/ShellSidePanels.tsx` -- both toggle directions; Graph-mode AI context with the contact gate.
- [x] `components/RelationshipGraph/*` -- container `ResizeObserver` → refresh scheduling; Graph-mode Sigma init failure → `graph-mode/` load-error UI.
- [x] `pages/OAuthCallback.tsx`, `pages/onboarding/*`, `pages/Welcome.tsx` -- `navigateClassic` exits.
- [x] i18n en/fr + `tests/setup/i18n-setup.ts` -- the four keys.
- [x] Tests -- every I/O matrix row; moved `GraphLayout` tests now drive `AppShell` (one create in Graph mode, toggle via `navigateClassic()`, one shortcut listener, Graph page context); updated harness/stubs/guard probe; AI draft survives a switch; rail fallback + Retry remount; canvas chunk failure; resize observer never calls `resetView`.

**Acceptance Criteria:**

- Given the renderer source, when `grep -rn "GraphLayout" src/renderer/src` runs, then nothing references the deleted layout (history comments excepted).
- Given the e2e graph specs and the navigation subset, when they run, then they pass.

## Implementation Notes

- Planning (2026-10-14): well over the token guideline, kept whole — every AC is part of one move (Graph mode into the shell); splitting would leave two layouts. No open questions. Decisions: the palette trigger shows in Classic only (today's Graph look; 87.9 moves it); the rail fallback replaces the whole sidebar column until Epic 87 separates frame and content; the stale-page-on-path fix stays a Story 86.9 requirement; the shell now shows the feedback widget and update notification in Graph mode too (one shell). Checkpoint 1 approved autonomously under Olivier's `/goal` run.

- Implementation (2026-10-14, subagent): `graph-mode/GraphModeSlot.tsx` (static; lazy canvas; `GraphCanvasLoadError` → `GraphLoadBoundary` → `GraphLoadError`, other errors rethrown to the slot), `graph-mode/GraphRail.tsx` (lazy rail adapter), `layout/RailBoundary.tsx` + shared `layout/ResetErrorBoundary.tsx`, `railFor(mode)` (avoids a `detect-object-injection` warning), `useSigmaContainerResize` (container `ResizeObserver` → `sigma.scheduleRefresh()`, skips 0/unchanged sizes), `SigmaErrorBoundary` gets an optional `fallback` passed from `GraphModeCanvas`; `SlotBoundary` Go home is `navigateClassic('/')` in both modes. Known: a failed lazy chunk stays failed until reload (React.lazy caches the rejection); feedback widget/update notification now render over the canvas in Graph mode.

- Review pass 1 patches (2026-10-14): the slot wrapper is keyed by view mode with its own `SlotBoundary` (each mode gets a fresh boundary + Suspense, so a switch unmounts the other mode at once — in both directions); the Graph rail is a loader built into `lazy()` per `RailBoundary` mount and per Retry; the canvas lazy is reused while it works and dropped after a failed import (a per-mount lazy would hold React 19's ~300 ms spinner on every Graph entry); persistent `shell-rail-frame`; container resize coalesced to one `refresh({ partialGraph: { nodes: [], edges: [] } })` per frame (no full re-index); `RouteErrorBoundary` Go home → `navigateClassic('/')`; drawer in Classic only; Graph-mode slot error says `graph.loadError`; fr "Retour à la vue Classique"; shared `helpers/shellStore.ts` (`spyOnNavigateClassic`, `resetShellState`). The patch agent died once on a network error and was resumed. Final verification: typecheck, lint, 3,045 tests (218 files), check:components, check:circular, validate-i18n exit 0; e2e subset (graph ×3, navigation ×5, onboarding ×2, AI chat, contact detail) 44/44 on a fresh build.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-10-14): blind-hunter (11), edge-case-hunter (4), verification-gap (3 + 1 other); merged by root cause. e2e (graph ×3, navigation, onboarding, AI chat, contact detail) passed 44/44 before the patch.

| #   | Layer           | Finding                                                                                            | Verdict | Evidence                                                                                                                                                                                                                                                        | Route                                                          |
| --- | --------------- | -------------------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| 1   | blind           | Graph → Classic onto an unloaded lazy page keeps Sigma alive in a hidden (0 px) container          | medium  | both branches share one `SlotBoundary` Suspense; a suspending sync update hides (not unmounts) the outgoing tree; Sigma (created in `useEffect`) keeps rendering → `resize()` throws "Container has no width" from rAF; before, `AppRoutes` swapped whole trees | patch (keyed branches, own Suspense)                           |
| 2   | vgap+blind+edge | Retry cannot recover a failed lazy rail chunk; a failed canvas chunk persists across Graph entries | medium  | `React.lazy` caches a rejected import; Retry re-renders the same lazy; `GraphModeSlot`'s lazy is module-level; tests only use sync throws                                                                                                                       | patch (lazy per Retry / per mount)                             |
| 3   | blind+edge      | `scheduleRefresh()` re-indexes the whole graph every resize frame                                  | medium  | sigma 3.0.3 `refresh({schedule:true})` re-indexes synchronously; AI-panel drag fires every frame; second observer on the same element                                                                                                                           | patch (coalesce per frame; refresh without re-indexing)        |
| 4   | vgap            | `RouteErrorBoundary` Go home on shell-less routes uses `navigate('/')`                             | medium  | newly reachable under a stored Graph mode: Go home lands on the canvas while `SlotBoundary`'s Go home lands on Classic home                                                                                                                                     | patch                                                          |
| 5   | blind           | "Rail stays mounted" claimed; the rail content swaps component type on each switch                 | low     | spec row 1 says rail frame mounted once; no separate frame exists until Epic 87; the mount counters are unread                                                                                                                                                  | patch (persistent rail frame element; assert counts; fix docs) |
| 6   | blind           | Classic drawer now renders beside the graph                                                        | low     | `ShellSidePanels` renders `ContextualDrawer` whenever `drawerOpen`; `switchToGraph` keeps it; `GraphLayout` never rendered it                                                                                                                                   | patch (Classic only)                                           |
| 7   | vgap            | No shell-level test of a throwing rail                                                             | medium  | `RailBoundary.test` mounts it alone; shell tests' rail stubs never throw                                                                                                                                                                                        | patch                                                          |
| 8   | vgap            | Graph slot `relative` (keeps the chunk-failure panel inside the slot) unasserted                   | medium  | `GraphLoadError` is `absolute inset-0 z-30`; without `relative` it covers the chrome (inner container has `translateZ(0)`)                                                                                                                                      | patch (assert)                                                 |
| 9   | blind           | Graph-mode slot error says "page"                                                                  | low     | no page is mounted in Graph mode                                                                                                                                                                                                                                | patch (`graph.loadError`)                                      |
| 10  | blind           | French `graph.backToClassic` drifts from "vue Classique"                                           | low     | `viewMode.switchToClassic` = "Passer en vue Classique"                                                                                                                                                                                                          | patch                                                          |
| 11  | blind           | Stale docs/comments cite `GraphLayout`                                                             | low     | `docs/05-implementation/ai-chat-entry-points.md:9,33`; e2e comment `graph-interactions.spec.ts:150-154`                                                                                                                                                         | patch (comments only)                                          |
| 12  | blind           | Resize hook test asserts camera calls on a fake the hook never touches                             | low     | the assertions cannot fail                                                                                                                                                                                                                                      | patch (drop)                                                   |
| 13  | blind           | `navigateClassic` spy / shell reset boilerplate copied across test files                           | low     | Sonar new-code duplication counts tests                                                                                                                                                                                                                         | patch (shared helpers)                                         |
| 14  | edge+blind      | A failed overlay chunk replaces a working graph with the slot error                                | low     | local chunks rarely fail; the slot error offers Go home / Back to Classic                                                                                                                                                                                       | rejected                                                       |
| 15  | blind           | Rail widths duplicated (`w-16`/`w-64`)                                                             | low     | Epic 87 tokenises rail widths (`--shell-rail-width`)                                                                                                                                                                                                            | rejected (87.1/87.3)                                           |

## Verification

**Commands:**

- `npm run typecheck` -- expected: exit 0
- `npm run lint` -- expected: exit 0
- `npx vitest run tests/unit/renderer tests/unit/pages tests/unit/architecture src/renderer/src/layout src/renderer/src/graph-mode src/renderer/src/stores tests/unit/components/sidebar tests/unit/components/RelationshipGraph src/renderer/src/components/RelationshipGraph tests/unit/hooks` -- expected: all pass
- `npm run check:components` and `npm run check:circular` -- expected: exit 0
