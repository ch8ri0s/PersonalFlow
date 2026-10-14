---
title: 'Story 86.6 — One action to leave Graph mode'
type: 'refactor'
created: '2026-10-14'
status: 'done'
baseline_commit: '17e9b3ee1ba54612d8e97aad7c43a93417186077'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-86-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Leaving Graph mode is a pair of calls (`switchToClassic()` then `navigate(route)`) that each caller orders on its own; `switchToClassic` always resets the page index of the remembered route's table, and nothing gives store code access to the router.

**Approach:** One store action, `navigateClassic(path?)`, in `viewModeSlice`: it leaves Graph mode, closes the graph overlays, navigates through a router `navigate` that `AppRoutes` registers once together with a pathname getter, and resets pagination only when it actually leaves Graph mode; the Graph-mode view-mode toggle uses it (Story 86.6; AR16 — the action and its pagination rule; AD-116). Other callers move in Stories 86.7 and 86.9.

## Boundaries & Constraints

**Always:**

- `viewModeSlice` gains a router registration (`registerClassicRouter({ navigate, getPathname })`, or an equivalent single entry point) and `navigateClassic(path?: string)`. The registration is held outside persisted state; `AppRoutes` calls it once from an effect that runs in both view modes (before the Graph-mode early return), keeping the getter current with the router location.
- `navigateClassic(path?)`: records whether `viewMode` was `graph`; sets Classic mode exactly as `switchToClassic` does today (persisted `viewMode`, `graphMode.searchOverlayOpen` and `nodeDetailOpen` false); the destination is `path` or, without it, the current pathname from the getter; when it was `graph`, sets `pageIndex` to 0 — keeping sort and page size, via `setPaginationFor` — for `contacts` if the destination starts with `/contacts`, `companies` if it starts with `/companies`, else both; in Classic mode it never touches pagination; it calls the registered `navigate(path)` only when `path` is given (no path → no navigation, the URL stays).
- If no router is registered, it still switches mode and logs a warning instead of throwing.
- The Graph-mode view-mode toggle (`graph-mode/GraphLayout.tsx` `handleViewModeChange`) calls `navigateClassic()` instead of `switchToClassic()` + `navigate(route)`; it lands on the same route (the URL still holds the Classic location) and the same page index (reset to 0 for that table, as today).

**Never:**

- Do not remove `switchToClassic`, `lastClassicRoute`, `selectLastClassicRoute` or change `switchToGraph` (Story 86.9); do not migrate the palette, node detail, footer Settings, graph navigation hooks, `OAuthCallback` or onboarding (86.7 / 86.9); no ESLint `useNavigate` ban yet (86.9).
- No router imports in `stores/` other than types.

## I/O & Edge-Case Matrix

| Scenario           | Input / State                                                         | Expected Output / Behavior                                                                                | Error Handling |
| ------------------ | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | -------------- |
| No path from Graph | `viewMode='graph'`, getter → `/contacts`, contacts page 5             | Classic; overlays closed; no `navigate` call; contacts `pageIndex` 0, sort/size kept; companies untouched | N/A            |
| Path from Graph    | `navigateClassic('/companies/7')` in Graph                            | Classic; `navigate('/companies/7')`; companies `pageIndex` 0; contacts untouched                          | N/A            |
| Other destination  | `navigateClassic('/settings')` in Graph                               | both tables' `pageIndex` 0                                                                                | N/A            |
| Classic call       | `viewMode='classic'`, contacts page 5, `navigateClassic('/settings')` | `navigate('/settings')`; pagination untouched                                                             | N/A            |
| Unregistered       | no router registered, `navigateClassic('/x')`                         | mode switched; warning logged; no throw                                                                   | logged         |
| Registration       | `AppRoutes` mounted (either mode), location changes                   | one registration; getter returns the current pathname                                                     | N/A            |
| Toggle             | Graph → Classic via the top-bar toggle                                | `navigateClassic()` called; same route; that table's page index 0                                         | N/A            |

</frozen-after-approval>

## Code Map

All paths under `src/renderer/src/` unless noted.

- `stores/ui/viewModeSlice.ts:15-23` (`getInitialViewMode`, localStorage `'viewMode'`), `:30` (`lastClassicRoute` default `/contacts`), `:32-39` (`setViewMode`), `:41-52` (`switchToGraph(route)`), `:54-90` (`switchToClassic`: persists, closes `searchOverlayOpen` / `nodeDetailOpen`, resets `pageIndex` via `setPaginationFor` by `lastClassicRoute` prefix, returns the route) — reuse its mode/overlay/pagination code for `navigateClassic` rather than duplicating it.
- `stores/ui/types.ts:19,61,80-85,193-197` -- `ViewMode`, `PaginationTable`, `ViewModeSlice`, pagination signatures. `stores/ui/paginationSlice.ts:64-90` -- `setPaginationFor` (keep sort/size); `resetPaginationFor` (:92-122) also clears sort — do not use it.
- `layout/AppRoutes.tsx:6,102-114` -- imports `useLocation`; hooks at :102-105 run before the Graph early return (:108-114); add `useNavigate` + the registration effect there (under `HashRouter`, `main.tsx:21,28`).
- `graph-mode/GraphLayout.tsx:47-48,95-102,138` -- `handleViewModeChange` (`switchToClassic()` + `navigate(route)`), wired to `TopBar`.
- Tests: `stores/__tests__/uiStore.viewMode.test.ts:17-46` (reset pattern; it does not reset `paginationState` — reset it in new tests), `:133-173` (`switchToClassic`), `:383-399` (persistence); unit tests mocking `switchToClassic`: `components/sidebar/__tests__/GraphSidebar.test.tsx`, `components/Toolbar/__tests__/ViewModeToggle.test.tsx` (unchanged). `GraphLayout` renders in `tests/unit/renderer/components/{ShellShortcutsAndContext,SidebarModeSwitch,GraphLayout.create}.test.tsx` with `helpers/shellStubs.tsx` (TopBar stub exposes the view-mode buttons).

## Tasks & Acceptance

**Execution:**

- [x] `stores/ui/viewModeSlice.ts`, `stores/ui/types.ts` -- router registration + `navigateClassic`.
- [x] `layout/AppRoutes.tsx` -- register `navigate` and the pathname getter once, in both modes.
- [x] `graph-mode/GraphLayout.tsx` -- toggle calls `navigateClassic()`.
- [x] Tests -- every I/O matrix row (slice unit tests with a fake router); an `AppRoutes` registration test; a toggle test asserting `navigateClassic()` and the resulting route/page index.

**Acceptance Criteria:**

- Given `graph-mode/GraphLayout.tsx`, when it is read, then its view-mode handler no longer calls `switchToClassic` or `navigate`.

## Implementation Notes

- Planning (2026-10-14): ~1,700 tokens (just over the guideline), kept whole; no open questions. Decisions: the router registration lives outside persisted state; an unregistered call switches mode and warns instead of throwing; `navigateClassic` without a path does not navigate (the URL already holds the Classic location in Graph mode); the toggle keeps today's landing route and page-index reset. Checkpoint 1 approved autonomously under Olivier's `/goal` run.

- Implementation (2026-10-14, subagent): router held in a closure inside the slice creator (never persisted); `registerClassicRouter` returns an unregister that ignores a superseded registration; `enterClassic` / `resetPageIndexFor` shared with `switchToClassic`; `persistViewMode` shared by `setViewMode` / `switchToGraph` (bodies changed, behaviour and signatures not); `layout/useClassicRouterRegistration.ts` registers once per mount and reads the latest `navigate`/pathname through refs; `AppRoutes` calls it before the Graph early return. Behaviour change accepted (orchestrator): after starting in a saved Graph mode the toggle lands on the startup URL (e.g. `/`) instead of `lastClassicRoute`'s `/contacts` default — the URL holds the Classic location (AD-102/AD-116), and 86.9 removes `lastClassicRoute`.

- Review pass 1 patches (2026-10-14): registration and ref refresh in `useLayoutEffect` (a descendant's mount `useEffect` can call `navigateClassic`; test added); `enterClassic` only when leaving Graph (Classic calls keep the `graphMode` object and write no `viewMode`); unregistered calls reset both tables and warn by case; slice doc and `@deprecated` on `switchToClassic`; shared `tests/unit/renderer/components/helpers/modeSwitchHarness.tsx`; spy-based "no navigation" and a current-`navigate` test. The patch agent stopped without a report; the orchestrator verified every patch in code. Final verification: typecheck, lint, 1,167 tests (68 files), check:components, check:circular exit 0; e2e (routing, sidebar, keyboard, onboarding ×2, graph ×2) 36/36 on a fresh build.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-10-14): blind-hunter (9), edge-case-hunter (9), verification-gap (0 + 1 other); merged by root cause.

| #   | Layer           | Finding                                                                                               | Verdict | Evidence                                                                                                                                                                                                                             | Route                                      |
| --- | --------------- | ----------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------ |
| 1   | blind+edge      | Registration in `useEffect` runs after descendants' mount effects                                     | medium  | React runs child effects before the parent's; a mount-time `navigateClassic` (Story 86.7's `OAuthCallback`) would hit "no router" and strand the callback; the hook comment promises otherwise                                       | patch (`useLayoutEffect`, fix the comment) |
| 2   | blind+edge      | Every Classic-mode `navigateClassic` re-runs the full mode switch                                     | medium  | `enterClassic` writes localStorage and replaces `graphMode`, re-rendering whole-`graphMode` subscribers (e.g. `/network`); 86.7/86.9 callers use it in both modes                                                                    | patch (skip when already Classic)          |
| 3   | edge+blind      | No router + path: resets the path's table while the URL stays; the warning text is misleading         | low     | unregistered only in tests/early mount; direct corrections                                                                                                                                                                           | patch                                      |
| 4   | edge            | Slice doc / `lastClassicRoute` still described as the return route                                    | low     | nothing reads it for navigation any more; 86.9 removes it                                                                                                                                                                            | patch (doc)                                |
| 5   | blind           | `ModeSwitchHarness` copied in three test files                                                        | low     | each copy had to be edited for this story; likely Sonar duplication                                                                                                                                                                  | patch (shared helper)                      |
| 6   | blind           | `switchToClassic` not marked deprecated                                                               | low     | no lint ban until 86.9                                                                                                                                                                                                               | patch (`@deprecated`)                      |
| 7   | blind           | `navigateRef` update untested; "no navigation" pinned through React Router's internal `'default'` key | low     | test-only                                                                                                                                                                                                                            | patch (spy on the registered `navigate`)   |
| 8   | blind+edge      | `navigateClassic(path)` from Graph renders the stale URL's page for one commit                        | medium  | reproduced: Graph at `/companies`, `navigateClassic('/contacts')` mounts Companies then Contacts — the store update is synchronous, HashRouter's location update is a transition; no caller passes a path from Graph until 86.7/86.9 | defer (requirement for 86.7/86.9)          |
| 9   | vgap+blind+edge | Toggle lands on a palette destination, `/` after a cold Graph start, or a stale `/oauth/callback`     | medium  | the palette still navigates in Graph mode until 86.9; shell-less routes beat a stored Graph mode from 86.7; cold start → `/` accepted (AD-102/AD-116); the interim never ships alone (same PR)                                       | rejected (interim, closed by 86.7/86.9)    |
| 10  | edge            | `navigateClassic` to the current path pushes a duplicate entry                                        | low     | ordinary router behaviour                                                                                                                                                                                                            | rejected                                   |
| 11  | edge+blind      | Relative or case-variant paths reset the wrong table                                                  | low     | the contract is an absolute Classic path; no caller passes others                                                                                                                                                                    | rejected                                   |
| 12  | edge            | A failing assertion can leave a newer fake router registered                                          | low     | test hygiene only                                                                                                                                                                                                                    | rejected                                   |

## Verification

**Commands:**

- `npm run typecheck` -- expected: exit 0
- `npm run lint` -- expected: exit 0
- `npx vitest run src/renderer/src/stores tests/unit/stores tests/unit/renderer tests/unit/pages src/renderer/src/layout src/renderer/src/graph-mode` -- expected: all pass
- `npm run check:components` and `npm run check:circular` -- expected: exit 0
