---
title: 'Story 86.1 — Sidebar state survives a mode switch'
type: 'refactor'
created: '2026-10-13'
status: 'done'
baseline_commit: '6c6f025bf4d2a4606c290286264ab5821e1da26e'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-86-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Sidebar collapsed/expanded state lives in a per-layout hook (`useSidebar`), so Classic and Graph mode each hold their own copy and the layout can change under the user on a mode switch; persistence is an ad-hoc unprefixed-or-prefixed `localStorage` read with no validation.

**Approach:** Add one shared persisted-preference helper and a `navRailSlice` in `uiStore` that owns `sidebarMode` (`rail` | `pinned`), migrate the legacy key once, make both sidebars and the top-bar Menu button read/write the slice, and delete `useSidebar` and the `density` prop in the same change (Story 86.1 of `epics-app-shell-nav-rail.md`, AR4/AR6/AR19, UX-DR94/109/110).

## Boundaries & Constraints

**Always:**

- `stores/ui/persistedPref.ts`: `readPref(name, schema, fallback)` reads `localStorage["personalflow:" + name]` synchronously, validates the raw string with the Zod schema, returns `fallback` (calling it when it is a function) when missing or invalid; `writePref(name, value)` stores raw strings (enum literal, `true`/`false`), never JSON. Both swallow storage errors (including `localStorage` access throwing). A `removePref(name)` with the same prefix and error swallowing is allowed for the migration.
- `navRailSlice`: `sidebarMode` initialised synchronously at slice creation; default `pinned` and **nothing written** when no preference is stored; `togglePinned` is the only writer and persists through `writePref`. Export `NAV_PIN_MIN_WIDTH = 1024` and `NAV_DEFAULT_PINNED_MIN_WIDTH = 1400` from `navRailSlice.ts`; no other shell file hardcodes either number.
- Migration in the slice initialiser, before reading `sidebarMode`: legacy `personalflow:sidebarCollapsed` `true` → write `sidebarMode=rail`, `false` → `pinned`, **then** remove the legacy key; absent or invalid legacy value writes nothing and removes nothing. Running init twice performs at most one migration.
- `selectNavRailState` in `stores/ui/selectors.ts` returns `pinned` when `sidebarMode === 'pinned'`, otherwise `rail`; re-export it (and the slice's types) through `stores/uiStore.ts` like the other selectors.
- Follow the existing slice style (`set({...}, false, 'actionName')`, `UISliceCreator<T>`, slice type added to `UIStore` in `stores/ui/types.ts`).

**Never:**

- No width-based default (Story 87.7), no narrow-window rule or resize listener (Story 87.6), no `⌘B` (87.8), no hover state. Removing `useSidebar`'s `< 768px` force-collapse is intended.
- No visual change: after the `density` prop is removed, the Classic sidebar always renders today's `spacious` look (what users get at the default 1200px window); do not delete `.sidebar--*` CSS (Story 87.3) or change row heights (87.1).
- Do not touch `sidebarSlice`'s right-hand panel state.

## I/O & Edge-Case Matrix

| Scenario         | Input / State                                 | Expected Output / Behavior                                   | Error Handling |
| ---------------- | --------------------------------------------- | ------------------------------------------------------------ | -------------- |
| Fresh install    | no keys                                       | `sidebarMode = pinned`, storage untouched                    | N/A            |
| Stored pref      | `personalflow:sidebarMode = rail`             | `rail`                                                       | N/A            |
| Invalid pref     | `sidebarMode = "bogus"`                       | fallback `pinned`, nothing written                           | N/A            |
| Legacy collapsed | `sidebarCollapsed = "true"`                   | writes `sidebarMode=rail`, then removes legacy; state `rail` | N/A            |
| Legacy expanded  | `sidebarCollapsed = "false"`                  | writes `pinned`, removes legacy                              | N/A            |
| Legacy invalid   | `sidebarCollapsed = "yes"`                    | nothing written or removed; `pinned`                         | N/A            |
| Storage throws   | `localStorage.getItem/setItem` throws         | read → fallback; write → no-op; app works                    | swallowed      |
| Mode switch      | collapse in Classic, switch to Graph and back | both sidebars collapsed; Menu button still flips             | N/A            |

</frozen-after-approval>

## Code Map

- `src/renderer/src/stores/uiStore.ts:34-74` -- store = `create(devtools(...slices))`, no persist middleware; add `createNavRailSlice` and re-export the selector/types (:34-59).
- `src/renderer/src/stores/ui/types.ts:101-114,166-183` -- `SidebarSlice` pattern, `UIStore` intersection, `UISliceCreator<T>`; add `NavRailSlice`.
- `src/renderer/src/stores/ui/sidebarSlice.ts:9-56` -- slice style to mirror. `paginationSlice.ts:35-57` -- existing Zod `safeParse` over localStorage (pattern only; do not migrate it).
- `src/renderer/src/stores/ui/selectors.ts:9-48` -- plain `(state: UIStore) => …` selectors.
- `src/renderer/src/hooks/app/useSidebar.ts` -- DELETE (key `personalflow:sidebarCollapsed` at :6/:10/:32, `<768px` collapse and density at :22-58). Remove re-exports at `hooks/index.ts:21` and `hooks/app/index.ts:7` and the `SidebarDensity` type.
- `src/renderer/src/layout/AppLayout.tsx:45,81,214,225-229` -- replace hook with `useUIStore(selectNavRailState)` / `togglePinned`; pass `onToggleSidebar={togglePinned}`, `collapsed={state === 'rail'}`, `onCollapse={togglePinned}`; drop `density`.
- `src/renderer/src/graph-mode/GraphLayout.tsx:16,48,120,131-132` -- same wiring for `GraphSidebar`.
- `src/renderer/src/components/sidebar/index.tsx:15,23,26` -- remove `density` prop; className keeps `sidebar--spacious`. `components/sidebar/__stories__/Sidebar.stories.tsx:15` -- drop `density` arg.
- `src/renderer/src/components/TopBar.tsx:107,147-149` -- `onToggleSidebar` prop on `sidebar-toggle-btn`; keep prop-based wiring.
- `tests/unit/renderer/components/AppLayout.test.tsx:39-45` -- mocks `useSidebar`; switch to the real store (reset in `beforeEach`).
- Tests style: `tests/unit/stores/uiStore.test.ts:31-60` (`useUIStore.setState` reset), `src/renderer/src/stores/__tests__/uiStore.viewMode.test.ts:19-21` (`localStorage.clear()` + fresh store). Slice init runs at store creation, so migration tests need a fresh store per case (`vi.resetModules()` + dynamic import, or export the initialiser for direct testing).
- e2e: fixture clears localStorage (`tests/e2e/fixtures/electron-app.fixture.ts:254-260`); `navigation/sidebar.spec.ts`, `smoke/navigation.smoke.ts:41,50`, `visual/component-screenshots.spec.ts:27-68` rely on default-expanded + toggle; must stay green unchanged.

## Tasks & Acceptance

**Execution:**

- [x] `src/renderer/src/stores/ui/persistedPref.ts` -- add `readPref` / `writePref` / `removePref` -- one validated, prefixed, error-safe preference path.
- [x] `src/renderer/src/stores/ui/navRailSlice.ts` (+ `types.ts`, `uiStore.ts`) -- slice, constants, migration, `togglePinned`.
- [x] `src/renderer/src/stores/ui/selectors.ts` -- `selectNavRailState`.
- [x] `AppLayout.tsx`, `GraphLayout.tsx`, `components/sidebar/index.tsx`, `Sidebar.stories.tsx` -- rewire to the slice, drop `density`.
- [x] Delete `hooks/app/useSidebar.ts` and its exports; update `AppLayout.test.tsx`.
- [x] Unit tests -- helper (missing, invalid, function fallback, storage error on read and write), default (no write), migration (`true`, `false`, absent, invalid, runs once), selector, `togglePinned` persistence, and a layout-level test that a toggle is seen by both sidebars across a `viewMode` switch.

**Acceptance Criteria:**

- Given the Menu button in Classic mode, when the user collapses the sidebar and switches to Graph mode and back, then both sidebars show the collapsed state read from `selectNavRailState`.
- Given the repo, when `grep -rn "useSidebar\|sidebarDensity\|density=" src/renderer` runs, then nothing references the deleted hook or prop.
- Given the e2e suite at the 1200px window, when it runs, then it passes with no spec changes.

## Implementation Notes

- Review pass 1 patches (2026-10-13): migration keeps a valid stored `sidebarMode` when both keys exist (removes only the legacy key); a failed migration write still uses the mapped legacy value for the current launch; forward-reference doc comments for the 87.x rules; mode-switch test renamed and a fresh-store-from-stored-`rail` case added. Final verification: typecheck, lint, 330 tests, check:components all exit 0.

- Implementation (2026-10-13, subagent): as specified. Beyond the spec: `writePref` returns whether the value was stored, and the migration removes the legacy key only after a successful write (a failed write keeps the user's preference for the next launch). Intended behaviour changes: no force-collapse below 768px; below 1024px the Classic sidebar renders `spacious` (was `compact`). The mode-switch test stubs `TopBar` (the real `ui` barrel pulls heavy editors) and imports `AppLayout`/`GraphLayout`, so 86.3/86.7 must rewrite it. e2e not run locally (shared `node_modules` symlink; native rebuild would disturb other worktrees) — CI covers it. AC grep still matches two unrelated names (`useSidebarResize`, `[data-density]`); nothing references the deleted hook or prop.

- Planning (2026-10-13): spec ≈2,200 tokens, over the 1,600 guideline; kept whole — one story with fixed ACs, and a split would let the old `useSidebar` reader and the migration coexist, which the story forbids. No open questions. Checkpoint 1 approved autonomously under Olivier's `/goal` run (build all Epic 86 stories).

## Spec Change Log

## Review Triage Log

Pass 1 (2026-10-13): blind-hunter (10), edge-case-hunter (2), verification-gap (0).

| #   | Layer | Finding                                                                                                                 | Verdict | Evidence                                                                                                                                                                                                               | Route                   |
| --- | ----- | ----------------------------------------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| 1   | edge  | Legacy key + valid `sidebarMode` both present → legacy overwrites the newer choice every launch                         | medium  | `migrateLegacySidebarCollapsed` writes whenever the legacy value is valid; a baseline build sharing userData (other worktrees, a downgrade) rewrites `sidebarCollapsed` on each toggle, so "migration runs once" fails | patch                   |
| 2   | blind | Same as #1 ("runs once" not guaranteed; no both-keys test)                                                              | medium  | same root cause as #1                                                                                                                                                                                                  | patch (grouped with #1) |
| 3   | blind | Failed migration write ignores the legacy value for the current launch                                                  | low     | `writePref` false → legacy kept, but `getInitialSidebarMode` falls back to `pinned`; the test asserts only ops; direct correction (use mapped value as fallback)                                                       | patch                   |
| 4   | blind | Doc comments on `NAV_PIN_MIN_WIDTH` / `NAV_DEFAULT_PINNED_MIN_WIDTH` / `NavRailState` describe unbuilt rules as current | low     | `togglePinned` pins at any width; default is `pinned` at every width; no `data-state` until 87.2; direct rewording                                                                                                     | patch                   |
| 5   | blind | Layout test "renders a stored rail preference…" never touches storage                                                   | low     | it calls `setState`; store-creation read of a stored `rail` untested; rename + one fresh-store case                                                                                                                    | patch                   |
| 6   | blind | Legacy `true` written by the old <768px auto-collapse becomes a permanent `rail` preference                             | low     | real, but intended: UX-DR110 maps `"true"` "including values written by the old < 768px resize handler" → `rail`                                                                                                       | rejected (intent)       |
| 7   | blind | No narrow-window collapse until Story 87.6                                                                              | low     | real, but the frozen Never states removing the <768px force-collapse is intended                                                                                                                                       | rejected (intent)       |
| 8   | edge  | `.sidebar--compact` CSS now has no producer                                                                             | low     | true (only `sidebar--spacious` is emitted); frozen Never keeps `.sidebar--*` CSS for Story 87.3, which deletes it                                                                                                      | rejected (intent; 87.3) |
| 9   | blind | `onCollapse={togglePinned}` passed to a prop no sidebar calls                                                           | low     | `Expanded.tsx:25` / `GraphSidebar.tsx:185` destructure `_onCollapse`; it was already a no-op before this story                                                                                                         | defer (pre-existing)    |
| 10  | blind | `SidebarModeSwitch.test.tsx` copies ~11 `vi.mock` blocks from `AppLayout.test.tsx`                                      | medium  | Sonar's ≤3% new-code duplication gate counts test files (`tests/unit/**` not in `sonar.cpd.exclusions`); the test imports `AppLayout`, which Story 86.3 deletes, so 86.3 must rewrite it                               | defer (to 86.3)         |
| 11  | blind | Pref API has no type link between name, schema and written value; `SidebarMode` hand-declared beside the schema         | low     | drift possible but harmless today; fix is a new API (`definePref`) beyond the spec's fixed signatures                                                                                                                  | rejected                |
| 12  | blind | No automated guard for "no hardcoded 1024/1400" or "persistedPref is the only shell localStorage path"                  | low     | true today by grep; an architecture test or lint rule is new surface beyond a direct correction                                                                                                                        | rejected                |

## Verification

**Commands:**

- `npm run typecheck` -- expected: exit 0
- `npm run lint` -- expected: exit 0
- `npx vitest run tests/unit/stores src/renderer/src/stores tests/unit/renderer/components/AppLayout.test.tsx src/renderer/src/components/sidebar` -- expected: all pass
- `npm run check:components` -- expected: no new violation

**Manual checks (if no CLI):**

- e2e `tests/e2e/navigation/sidebar.spec.ts` and `smoke/navigation.smoke.ts` pass if an e2e run is possible locally; otherwise rely on CI.
