---
title: 'Story 86.9 — One way out of Graph mode'
type: 'refactor'
created: '2026-10-14'
status: 'done'
baseline_commit: '0d5b8876fdaa1d5a221bd1b620ff5aa591afc075'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-86-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** In Graph mode, the command palette, the node detail overlay, the graph rail's Settings item and the graph navigation hooks still pair `switchToClassic()` with a router `navigate()` (or navigate alone), so a palette result can change the URL behind a still-rendered canvas, `switchToGraph(route)` / `lastClassicRoute` keep a second copy of the Classic location, and a path-passing exit from Graph mode briefly renders the page at the old URL.

**Approach:** Every surface reachable in Graph mode navigates to shell routes through `navigateClassic(path)`; `switchToClassic` and `lastClassicRoute` go, `switchToGraph()` takes no argument; an ESLint ban keeps `useNavigate` out of those surfaces; and `navigateClassic(path)` from Graph mode lands the URL before the mode change so the old page never mounts (Story 86.9; AR16 remaining callers, removals, lint; FR6, FR74; AD-116).

## Boundaries & Constraints

**Always:**

- `navigateClassic(path)` is the only way these surfaces reach a shell route, in both modes: the command palette (entity and navigation results), the graph node detail overlay's open-in-Classic action, `GraphSidebar`'s Settings item, `useGraphShellNavigation`, `useGraphNavigation.navigateToEntity`, and the Classic sidebar's activity-card navigation (`Expanded.tsx` → `ActivitySection` `onNavigate`). A palette result chosen in Graph mode opens that page in Classic mode. The palette keeps marking navigating closes for its focus rule (Story 86.4).
- `switchToClassic` is removed from the slice and its type (no component can call it); `switchToGraph()` takes no argument and does not navigate; `lastClassicRoute` and `selectLastClassicRoute` (selectors, `uiStore.ts` and `stores/index.ts` re-exports) are removed. Callers of `switchToGraph(arg)` drop the argument; the dead `onNetworkClick` wiring in `sidebar/Collapsed.tsx` / `Expanded.tsx` (unused `_actions`) is removed.
- `useGraphNavigation` keeps only what has callers (`navigateToEntity`); its uncalled `navigateToRelated`, `navigateToFilteredGraph` and `goBack` are deleted.
- No stale page: `navigateClassic(path)` called in Graph mode never renders the page at the previous URL — the router location reaches `path` before the slot switches to Classic (e.g. navigate first, then switch mode once the registered router reports the new location). In Classic mode it navigates as today.
- ESLint `no-restricted-imports` forbids `useNavigate` from `react-router-dom` in `graph-mode/`, `components/CommandPalette/`, `components/RelationshipGraph/`, `components/sidebar/` and `hooks/domain/useGraphNavigation.ts`; because flat config replaces the rule per file, each block spreads `SRC_RESTRICTED_IMPORT_PATTERNS` and keeps the Story 86.3 `layout/` ban where it applied; an ESLint-API guard test proves the ban fires in each place and that the other bans still apply.
- Pagination regression: on page 5 of Contacts in Classic mode, opening Settings through a `navigateClassic` caller and coming back keeps page 5.

**Never:**

- No change to `navigateClassic`'s pagination rule or registration; no Escape changes (86.10); no new routes (a Tag node's open-in-Classic keeps today's target).
- Do not remove `window.location.href` uses outside these surfaces.

## I/O & Edge-Case Matrix

| Scenario            | Input / State                                                        | Expected Output / Behavior                                                     | Error Handling |
| ------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------ | -------------- |
| Palette in Graph    | Graph mode, pick contact `c1`                                        | Classic mode on `/contacts/c1`; contacts page index reset; focus `#shell-main` | N/A            |
| Palette in Classic  | Classic, contacts page 5, pick "Settings"                            | `/settings`; pagination untouched                                              | N/A            |
| Node detail open    | Graph, open company node `o1` in Classic                             | Classic on `/companies/o1`                                                     | N/A            |
| Graph rail Settings | Graph, Settings item                                                 | Classic on `/settings`                                                         | N/A            |
| Graph double-click  | `useGraphNavigation.navigateToEntity('c1')`                          | Classic on the entity route                                                    | N/A            |
| No stale page       | Graph at URL `/companies`, `navigateClassic('/contacts')`            | only the Contacts page mounts (Companies never)                                | N/A            |
| Page 5 kept         | Classic, contacts page 5 → Settings → back to `/contacts`            | page 5                                                                         | N/A            |
| Lint                | `import { useNavigate } from 'react-router-dom'` in any banned place | lint error with the AD-116 message                                             | N/A            |

</frozen-after-approval>

## Code Map

All paths under `src/renderer/src/` unless noted.

- `components/CommandPalette/useCommandPaletteLogic.ts:11,163-172,348,369,372-379` -- `routerNavigate = useNavigate()` wrapped as `navigate(to)` with `markNavigated()` (`usePaletteCloseFocus.ts:51-53,61-66`); entity → `/companies|/contacts/:id`, `recent`/`activity` → `/dashboard`, route map (settings, dashboard, contacts, companies); create commands open modals only.
- `graph-mode/overlays/NodeDetailOverlay.tsx:21,326-328,377-385` -- `switchToClassic(); navigate(route)` (company → `/companies/id`, else `/contacts/id`).
- `components/sidebar/GraphSidebar.tsx:11,194-208,217,243` -- `handleSettingsClick` (`switchToClassic(); navigate('/settings')`), testid `graph-sidebar-settings`.
- `components/RelationshipGraph/useGraphShellNavigation.ts:12-26` (users `GraphModeEmptyState.tsx:34-35,52,72`, `GraphHiddenCountChip.tsx:44,53,174`); `hooks/domain/useGraphNavigation.ts:15,40-41,60-66,77,101,110` (only `navigateToEntity` is called: `SigmaGraphCanvas.tsx:112,357,658`).
- `components/sidebar/Expanded.tsx:3,40,46,103` (`useNavigate` → `ActivitySection onNavigate` → `ActivityCard.tsx:176`; `switchToGraph(currentPath || '/contacts')` dead), `Collapsed.tsx:30`, `components.tsx:73,90-98` (`_actions` unused, Network item commented out); Classic nav items are `<Link>`s (`NavComponents.tsx:113,197`).
- Slice: `stores/ui/viewModeSlice.ts:11-13,93,100-114` (header, `lastClassicRoute`, `switchToGraph`, deprecated `switchToClassic`), `stores/ui/types.ts:97-101`, `stores/ui/selectors.ts:67-68`, `stores/uiStore.ts:64`, `stores/index.ts:18`; `layout/useClassicRouterRegistration.ts` (layout-effect registration; the place that sees the committed location). Other `switchToGraph(arg)` callers: `layout/ShellTopBar.tsx:44`, `components/ContactDetail/CompanyTab.tsx:56`, `components/ContactTable/VirtualizedContactTable.tsx:391`.
- ESLint: `eslint.config.js` (`SRC_RESTRICTED_IMPORT_PATTERNS`; the 86.3 `layout/` ban block for `{pages,graph-mode,components,stores}`; the 86.8 barrel-ban blocks) — guard-test precedents `tests/unit/architecture/layout-import-guard.test.ts`, `graph-hooks-barrel-guard.test.ts`.
- Tests touching removed APIs: `graph-mode/hooks/__tests__/useGraphModeKeyboard.test.ts:62`, `tests/unit/renderer/components/{SidebarModeSwitch,ShellShortcutsAndContext,AppShell.leaveGraph}.test.tsx`, `components/sidebar/__tests__/GraphSidebar.test.tsx:53,236,311`, `tests/unit/components/ContactDetail/CompanyTab.test.tsx:17-82`, `stores/__tests__/uiStore.viewMode.test.ts:23,57-58,102-166,389-396,421-424`, `tests/unit/stores/uiStore.pagination.test.ts:80-128`, `tests/integration/pagination-context-switching.test.tsx:54-80`, `tests/unit/hooks/ui/useShellContext.test.tsx:240,250`, `tests/unit/components/NodeDetailOverlay.test.tsx:133,157`, `hooks/domain/__tests__/useGraphNavigation.test.ts:28`, `layout/__tests__/AppRoutes.classicRouter.test.tsx:201`; `useNavigate` mocks in `tests/unit/components/CommandPalette/CommandPalette.test.tsx:65`, `components/CommandPalette/__tests__/useCommandPaletteLogic.test.ts:40`, `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx:12`. Templates: `AppShell.leaveGraph.test.tsx` (page index 5, `renderModeSwitchHarness`, `resetShellState`, `spyOnNavigateClassic`).

## Tasks & Acceptance

**Execution:**

- [x] `components/CommandPalette/useCommandPaletteLogic.ts`, `graph-mode/overlays/NodeDetailOverlay.tsx`, `components/sidebar/GraphSidebar.tsx`, `components/RelationshipGraph/useGraphShellNavigation.ts`, `hooks/domain/useGraphNavigation.ts`, `components/sidebar/Expanded.tsx` -- `navigateClassic`; drop `useNavigate`; delete dead navigators.
- [x] `stores/ui/*`, `stores/uiStore.ts`, `stores/index.ts` -- remove `switchToClassic`, `lastClassicRoute`, `selectLastClassicRoute`; `switchToGraph()` without argument; callers updated; dead `onNetworkClick` wiring removed.
- [x] `stores/ui/viewModeSlice.ts` + `layout/useClassicRouterRegistration.ts` -- no-stale-page ordering for Graph → Classic with a path.
- [x] `eslint.config.js` -- `useNavigate` ban in the five places, other bans kept.
- [x] Tests -- every I/O matrix row; updated suites above; the ESLint guard test; the page-5 regression test.

**Acceptance Criteria:**

- Given the renderer source, when `grep -rnE "switchToClassic\(|lastClassicRoute|selectLastClassicRoute" src/renderer/src` runs, then nothing matches outside history comments (the store API, not the unrelated `viewMode.switchToClassic` i18n key).
- Given the e2e graph and navigation specs, when they run, then they pass.

## Implementation Notes

- Planning (2026-10-14): over the token guideline, kept whole (one rule: every Graph-reachable exit through `navigateClassic`, plus its lint guard); no open questions. Decisions: `switchToClassic` is removed (not only unexported); `useGraphNavigation`'s uncalled navigators are deleted; the Classic sidebar's activity-card navigation joins (the `components/sidebar/` ban, per AR16/AD-116); the no-stale-page requirement deferred from 86.6 is part of this story. Checkpoint 1 approved autonomously under Olivier's `/goal` run.
- Implementation (2026-10-14): no-stale-page ordering — `ClassicRouter.navigate(path, onCommitted?)`; `useClassicRouterRegistration` runs `onCommitted` in the layout phase of the first commit whose location `key` differs from the one navigated away from (every navigation mints a new key, even to the same path), and `navigateClassic(path)` from Graph mode leaves Graph mode (mode, overlays, page-index reset) only there. A newer leave supersedes a pending one; `switchToGraph()` / `setViewMode()` cancel it. The ban also covers `useNavigate` from `react-router` (v7 re-exports it). `useGraphNavigation`'s uncalled module exports `getEntityRoute` / `isNavigableEntity` went with its uncalled navigators.
- Review pass 1 patch (2026-10-14): the leave is deferred only while `AppShell` is mounted (`registerShellMount`, reported in a layout effect, held in the slice closure like the router); from a shell-less route (OAuth callback, onboarding) it leaves first, then navigates. A deferred leave falls back after `LEAVE_COMMIT_TIMEOUT_MS` (500 ms) with a warning; `ClassicRouter.navigate`'s doc now says `onCommitted` runs at most once and may never run. The Graph-only surfaces (`graph-mode/`, `CommandPalette/`, `RelationshipGraph/`, `useGraphNavigation.ts`) also ban `Link`, `NavLink`, `Navigate`, `useLinkClickHandler` and the `useEntityNavigation` / `useContactNavigation` hooks (module path and barrel); `components/sidebar/` keeps only the `useNavigate` ban. The i18n key rename is reverted. Dead code removed: the `currentPath` prop chain, `UserDropdownMenu` / `UserMenuItems` / `UserMenuHeader`, the commented Network item, `NavItem.onClick` and its button branches.

- Final verification (2026-10-14, orchestrator): typecheck, lint, 5,961 tests (385 files), check:components, check:circular exit 0; `check:startup-bundle` OK; e2e subset (graph ×3, navigation ×5, onboarding ×2, AI chat, contact detail) 44/44 on a fresh build. The patch agent stopped after reporting; every item was re-checked in code (i18n rename fully reverted; no `switchToClassic(` / `lastClassicRoute` / `selectLastClassicRoute` left outside one history comment).

## Spec Change Log

- 2026-10-14, review pass 1 (orchestrator): (a) the Never "no change to `navigateClassic`'s … registration" conflicted with the Always no-stale-page rule, which needs the registration to report the committed location; clarified: the registration contract (one registration, both modes) is unchanged, `ClassicRouter.navigate` gains an `onCommitted` callback, and the pagination rule (which table resets) is unchanged while the reset now runs at commit. (b) The AC grep was over-broad (it matched the unrelated `viewMode.switchToClassic` i18n key, which the implementation renamed only to satisfy it); narrowed to the store API and the rename reverted. KEEP: the deferred leave, `useClassicRouterRegistration`'s commit hook, every migrated caller, the lint guard, the page-5 and no-stale-page tests.

## Review Triage Log

Pass 1 (2026-10-14): blind-hunter (12), edge-case-hunter (8), verification-gap (1 + 1 other); merged by root cause. e2e 44/44, 5,884 unit tests and `check:startup-bundle` passed before the patch.

| #   | Layer      | Finding                                                                                                                                                            | Verdict | Evidence                                                                                                                                                                                                                     | Route                                                                           |
| --- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 1   | blind      | The deferred leave also runs from shell-less routes (OAuth, onboarding) under a stored Graph mode                                                                  | medium  | the first commit at the shell route mounts `AppShell` with the Graph slot and rail before the leave, loading graph chunks (Story 86.8) and possibly mounting the canvas for one commit; the old switch-first order never did | patch (defer only while the shell is mounted)                                   |
| 2   | blind+edge | `onCommitted` has no fallback; an overwritten/lost commit leaves the URL moved while still in Graph mode                                                           | medium  | second navigate before commit, registration remount, or a no-op navigate; the doc says "runs once"                                                                                                                           | patch (timeout fallback + warning; fix doc)                                     |
| 3   | blind+edge | The lint ban covers only `useNavigate`; `Link`/`NavLink`/`Navigate`/`useLinkClickHandler` and `useEntityNavigation`/`useContactNavigation` recreate the dead click | medium  | the guard test even asserts `Link` allowed in `NodeDetailOverlay`                                                                                                                                                            | patch (Graph-only surfaces; `components/sidebar/` keeps `Link` for Classic nav) |
| 4   | blind      | i18n keys renamed only to satisfy the AC grep                                                                                                                      | low     | `showGraphView` keys vs "Switch to…" strings; churn and a screen-reader regression risk (vgap) for no behaviour                                                                                                              | patch (revert; AC narrowed — Spec Change Log)                                   |
| 5   | blind+edge | Dead `currentPath` prop chain (`SidebarProps`, `sidebar/index.tsx`, stories, `ClassicRail`)                                                                        | low     | its only consumer was the removed `onNetworkClick`                                                                                                                                                                           | patch (delete)                                                                  |
| 6   | blind+vgap | `UserMenuItems` uses `window.location.href` inside `components/sidebar/`; `UserDropdownMenu` rendered nowhere                                                      | low     | dead code inside a banned surface                                                                                                                                                                                            | patch (delete)                                                                  |
| 7   | blind      | "No Network item" test proves nothing; commented-out Network block and unused `NavItem.onClick` branches remain                                                    | low     | the item was already commented out before this diff                                                                                                                                                                          | patch (delete test and leftovers)                                               |
| 8   | blind      | Weak store tests (`switchToGraph.length === 0`; `unregister()` at the end of the body)                                                                             | low     | a failed assertion leaks a registered router                                                                                                                                                                                 | patch                                                                           |
| 9   | blind      | Stale comments (`usePaletteCloseFocus.ts:8`, `useGraphNavigation` doc)                                                                                             | low     | Graph mode has `#shell-main` since 86.7; one handler returned, "true" means requested                                                                                                                                        | patch                                                                           |
| 10  | blind      | Test naming/fixture nits (`mockNavigate`, `/contacts` getter in a `/network` test)                                                                                 | low     | readability                                                                                                                                                                                                                  | patch                                                                           |
| 11  | blind      | Frozen "no registration change" broken without a record                                                                                                            | low     | spec self-contradiction                                                                                                                                                                                                      | logged (Spec Change Log)                                                        |
| 12  | blind      | `src/renderer/CLAUDE.md` silent on `navigateClassic` / the ban                                                                                                     | low     | agent-context file                                                                                                                                                                                                           | defer                                                                           |
| 13  | edge       | Open in Classic on Email/Phone nodes routes to `/contacts/<emailId>`                                                                                               | low     | pre-existing (`canOpenInClassic`, `useGraphNavigation:26-27`)                                                                                                                                                                | defer                                                                           |
| 14  | vgap       | Renamed aria-label keys untied to the real locale                                                                                                                  | low     | moot once the rename is reverted                                                                                                                                                                                             | rejected (moot)                                                                 |
| 15  | blind      | `setViewMode('classic')` bypasses AD-116                                                                                                                           | low     | no `src/` caller; used by store tests and the opt-in visual e2e                                                                                                                                                              | rejected                                                                        |
| 16  | edge       | Toggle / pathless leave during a pending path leave                                                                                                                | low     | the pending window is one commit; not reachable by a person                                                                                                                                                                  | rejected                                                                        |
| 17  | edge       | Ban scope excludes `layout/`, TopBar, AI panel, modals                                                                                                             | low     | the story names five places                                                                                                                                                                                                  | rejected (intent)                                                               |

## Verification

**Commands:**

- `npm run typecheck` -- expected: exit 0
- `npm run lint` -- expected: exit 0
- `npx vitest run src/renderer/src/stores tests/unit/stores tests/integration/pagination-context-switching.test.tsx tests/unit/renderer tests/unit/components src/renderer/src/components src/renderer/src/graph-mode src/renderer/src/layout src/renderer/src/hooks tests/unit/hooks tests/unit/architecture` -- expected: all pass
- `npm run check:components` and `npm run check:circular` -- expected: exit 0
