---
title: 'Settings messages and shell crashes reach the user, translated and contained (DW-221, DW-233, DW-234, DW-236)'
type: 'bugfix'
created: '2026-11-23'
status: 'done'
route: 'dispatch'
baseline_commit: 'bbdd31d69bad301727d186aac7620d3d875969a5'
review_loop_iteration: 0
context:
  - '{project-root}/src/renderer/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The settings messages, shell crash handling and the drawer have four problems:

- **DW-221.** `useSettings.showMessage` only stores `saveMessage`, and no component renders it. So a failed settings load is silent. So is every other `showMessage` caller: the prompt reset in `useSettingsLogic` and about ten AI-provider results in `useAIProvidersPanel` (key saved or deleted, mode, consent, local-model delete).
- **DW-233.** `AppShell` renders `ShellTopBar`, `ShellSidePanels` and `ShellOverlays` without an error boundary. A crash or a failed lazy chunk there reaches the root boundary and replaces the whole window.
- **DW-234.** `RouteErrorBoundary`'s fallback is hardcoded English ("Page Error", "Try Again", "Go Home", "Reload Application", "Error Details"). It shows and logs the raw `error.toString()` in production.
- **DW-236.** The drawer derives its entity type from the pathname.

**Approach:**

- Route `showMessage` through the existing toast.
- Wrap each unguarded shell region in the shell's `ResetErrorBoundary`, with a translated fallback.
- Translate the route fallback and keep raw error text for development only and the safe logger.
- Delete the dead drawer (decision below).

## Boundaries & Constraints

**Always:**

- Every user-facing string goes through `useTranslation()`, with keys in both `en.json` and `fr.json`. Reuse existing keys where they fit (`errors.tryAgain`, `errors.reloadApp`, `notFound.goHome`, `errors.pageNotFound`, `errors.fullErrorDetails`, `errors.componentStack`).
- Caught errors are logged through `getSafeErrorContext`, never as a raw message or stack.
- A crash in one shell region leaves the other regions and the page content working.
- The existing content-slot and rail boundaries (`SlotBoundary`, `RailBoundary`) are unchanged.

**Never:**

- No change to `App.tsx`'s root boundary, `Toaster` or `GlobalConfirmationModal`.
- No new toast system; use `useToast` as the save path already does.

**Decisions:**

- **DW-236.** Nothing in production opens the drawer: `uiStore.toggleDrawer` has no caller, and `useAppState` has no consumer. Delete the dead drawer: `components/Drawer/`, `drawerSlice` with its selector and types, `useAppState`, the drawer branch in `ShellSidePanels`, and their tests. DW-236 closes as moot.

## I/O & Edge-Case Matrix

| Scenario                 | Input / State                                            | Expected Output / Behavior                                                                                                                                                                | Error Handling |
| ------------------------ | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Settings load fails      | `settingsClient.getAll` fails or throws                  | Error toast with `settings.loadFailed`                                                                                                                                                    | logged         |
| Other showMessage        | AI panel or prompt reset calls `showMessage(type, text)` | Toast of the matching variant (success, error, info)                                                                                                                                      | N/A            |
| Top bar crash            | `ShellTopBar` throws or its chunk fails                  | Compact translated fallback with Retry in the top-bar slot. Rail, content and panels keep working.                                                                                        | safe log       |
| Side panel crash         | The AI chat throws                                       | Translated fallback with Retry in the panel slot                                                                                                                                          | safe log       |
| Overlay crash            | A lazy overlay throws or its chunk fails                 | The overlays render nothing; a render crash clears on the next navigation, a chunk that failed to load stays failed until the app reloads (decision 2026-11-24); the window keeps working | safe log       |
| Retry                    | User presses Retry in a region fallback                  | That region remounts; a failed lazy import is attempted again                                                                                                                             | N/A            |
| Route error, production  | A page throws                                            | Translated title, message and buttons; no raw error text                                                                                                                                  | safe log       |
| Route error, development | Same, in development                                     | The same, plus error details and the component stack                                                                                                                                      | safe log       |

</frozen-after-approval>

## Code Map

- `src/renderer/src/hooks/app/useSettings.ts:98-172,176-204,370-376` -- `showMessage` becomes `toast[type](text)`. The `saveMessage` state, its timer and `clearMessage` lose their purpose: remove them, and drop `saveMessage` from `useSettingsLogic.ts:272,323,479`. Keep the `tRef` pattern in `loadSettings`.
- `src/renderer/src/hooks/app/useToast.ts` -- `success`, `error`, `info` and `warning` already exist. The `showMessage` type is `'success' | 'error' | 'info'` (`SettingsTabs.tsx:46`, `AIProvidersPanel.types.ts`).
- `src/renderer/src/layout/AppShell.tsx:78-96` -- wrap `ShellTopBar`, `ShellSidePanels` and `ShellOverlays` in their own `ResetErrorBoundary` (`layout/ResetErrorBoundary.tsx`, already used by `RailBoundary.tsx:120-157`).
- New `src/renderer/src/layout/ShellRegionBoundary.tsx` -- a thin wrapper. It holds an attempt counter: Retry bumps it, a pathname change resets it. `resetKey` is `${pathname}:${attempt}`. Its fallback is a compact translated message (new key `shell.regionFailed`) with an `errors.tryAgain` button. A `fallback="none"` variant renders null, for the overlays. A Retry must retry the lazy imports: `ShellOverlays` and `ShellSidePanels` define their `lazy()` at module level, so remounting is not enough. Follow `RailBoundary`'s pattern, re-creating the lazy component per attempt, or document why remount suffices.
- `src/renderer/src/components/ErrorBoundary/RouteErrorBoundary.tsx:104-215` -- move the fallback into a function component that uses `useTranslation`; the class keeps the state.
  - Title: new key `errors.pageError`. Message: `errors.pageNotFound`. Buttons: `errors.tryAgain`, `notFound.goHome`, `errors.reloadApp`.
  - Error details (`errors.fullErrorDetails`) and the stack (`errors.componentStack`) render only in development.
  - `componentDidCatch` logs through `getSafeErrorContext` (`../../../../utils/security`, as `ResetErrorBoundary` imports it).
  - The English `routeName` stays in the log, not in the copy.
- `src/renderer/src/layout/ShellSidePanels.tsx:52-64`, `stores/ui/drawerSlice.ts`, `stores/ui/types.ts:147-152`, `stores/ui/selectors.ts:107-110`, `stores/index.ts:14`, `stores/uiStore.ts:68`, `hooks/app/useAppState.ts`, `components/Drawer/*` -- delete the drawer branch, the slice, selector and type entries, `useAppState` and `components/Drawer/`. Sweep for other references (grep `Drawer`, `drawerOpen`, `selectedEntityId`, `useAppState`, `toggleDrawer`) before deleting. `selectedEntityId` in `useShellContext` / Network is a different field; keep it.
- `src/renderer/src/i18n/locales/en.json`, `fr.json` -- `shell.regionFailed` (en "This part of the window failed to load." / fr "Cette partie de la fenêtre n'a pas pu se charger."), `errors.pageError` (en "Page error" / fr "Erreur de page").
- Tests:
  - `tests/unit/hooks/useSettings*.test.*` and the `useAIProvidersPanel` tests, if they assert `showMessage`.
  - `tests/unit/renderer/components/AppShell.test.tsx` and helpers (`helpers/shellStubs.tsx`, `helpers/shellStore.ts`).
  - The RouteErrorBoundary tests (find them via `grep -rl RouteErrorBoundary tests`).
  - `tests/unit/stores/uiStore.test.ts` and `tests/unit/components/Drawer/ContextualDrawer.shellPanel.test.tsx`: remove drawer cases and the drawer test file.

## Tasks & Acceptance

**Execution:**

- [x] `useSettings.ts`, `useSettingsLogic.ts` -- `showMessage` to toast; remove the unread `saveMessage` (DW-221).
- [x] `ShellRegionBoundary.tsx`, `AppShell.tsx` -- a boundary per region, retry-safe lazy imports (DW-233).
- [x] `RouteErrorBoundary.tsx` -- translated fallback, development-only details, safe log (DW-234).
- [x] Drawer files -- delete the unreachable drawer (DW-236).
- [x] `en.json`, `fr.json` -- new keys.
- [x] Unit tests for every matrix row.

**Acceptance Criteria:**

- Given the AI chat panel throws on render, when the shell renders, then the top bar, rail and page content stay usable, and the panel slot shows the translated fallback.
- Given the change, then `npm run typecheck`, `npm run lint`, `npm run check:components`, `npm run check:circular` and the listed tests pass.

## Implementation Notes

- **Overlay lazies stay at module level (deviation).** Per-mount `lazy()` in `ShellOverlays` (created in `useState`) hung `AppShell.test.tsx` every run: a component that suspends before its first commit loses its state, so the lazies were re-created and suspended again without end. The overlays have no Retry button (they render nothing and clear on navigation), so the module-level lazies were restored; a chunk that failed to load stays failed until reload. Documented in the `ShellOverlays` and `ShellRegionBoundary` headers.
- **Toast through a ref.** `showMessage` reads `useToast` through a ref (as `tRef`), so its identity stays stable and the mount-only load never re-runs.
- **Top bar and side panels** import their components eagerly, so a Retry remount is a full retry.
- **Test i18n.** `tests/setup/i18n-setup.ts` loads the real `errors` and `notFound` catalogs; `SlotBoundary.test.tsx` now checks the real text instead of the raw key.

## Spec Change Log

- **2026-11-24, review pass 1 (overlay chunk recovery).** Trigger: edge-case and blind hunters found that a failed overlay chunk never recovers on navigation, because `React.lazy` caches the rejection and the overlays keep module-level lazies. Per-mount lazies hung `AppShell.test.tsx` (state is lost when a component suspends before its first commit). Olivier accepted the deviation: the frozen Overlay-crash row now says a failed chunk stays failed until reload; the Side-panel row drops the deleted drawer. KEEP: module-level overlay lazies, the region boundaries, the translated route fallback.

## Review Triage Log

Layers: blind-hunter (15), edge-case-hunter (9), verification-gap (0 gaps + 4 other). Duplicates merged per root cause.

| #   | Finding (layers)                                                                                                  | Verdict     | Route                 | Evidence                                                                                                                                                                                                                       |
| --- | ----------------------------------------------------------------------------------------------------------------- | ----------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Side-panel fallback stays after the AI panel is closed (BH, ECH, VG)                                              | medium      | patch                 | `resetKey` is `${pathname}:${attempt}`; the top-bar toggle sets `aiAssistantOpen=false` without changing it. Boundary moved inside `ShellSidePanels`, around the chat only while open.                                         |
| 2   | Top-bar fallback drops the window chrome: drag region, height, traffic-light clearance (BH)                       | medium      | patch                 | `TopBar` sets `topBarDragStyle()`, `h-shell-topbar-height`, `ml-shell-traffic-light-clearance`; the fallback set none, so a top-bar crash on macOS leaves an undraggable window. Fallback gets the same styles, Retry no-drag. |
| 3   | A failed overlay chunk never recovers on navigation; the matrix row said it does (ECH claim x2, BH)               | medium      | intent_gap → resolved | Module-level `React.lazy` caches the rejection. Olivier accepted the deviation 2026-11-24; frozen row amended (Spec Change Log).                                                                                               |
| 4   | `useSettings` load catch logs the raw message (BH)                                                                | low         | patch                 | `error.message` logged despite the Always rule. Safe context.                                                                                                                                                                  |
| 5   | Stale `ShellRegionBoundary.test` header and a test title it does not exercise (BH, ECH, VG)                       | low         | patch                 | Header cites per-mount lazies in `ShellOverlays`, which were reverted; the "later error still offers Retry" half never throws again.                                                                                           |
| 6   | Route fallback not announced (BH)                                                                                 | low         | patch                 | No `role="alert"`, unlike the region fallback. Added.                                                                                                                                                                          |
| 7   | `errors.pageError` casing breaks its siblings (BH)                                                                | low         | patch                 | Siblings are Title Case. "Page Error".                                                                                                                                                                                         |
| 8   | Conflicting `items-center`/`items-start` on the side-panel fallback (VG)                                          | low         | patch                 | Folded into #1.                                                                                                                                                                                                                |
| 9   | One boundary for five overlays; open flags stay true, so a crashed modal reopens on the next navigation (BH, ECH) | low         | reject                | Overlay render crashes are rare; before the change any such crash replaced the whole window. Per-overlay boundaries or flag resets add surface for an unlikely path.                                                           |
| 10  | No user feedback when the overlays region failed (ECH)                                                            | low         | reject                | Same rarity; a toast path adds a new UX surface.                                                                                                                                                                               |
| 11  | A failed overlay chunk logs on every navigation (BH)                                                              | low         | reject                | Logs only; chunks are local files in the packaged app.                                                                                                                                                                         |
| 12  | Fallback using `useTranslation` can throw again if the crash came from i18n (ECH)                                 | maybe-false | reject                | Would be at most low: the root boundary still catches it; no i18n-originated crash shown.                                                                                                                                      |
| 13  | Spec matrix still lists the drawer; Spec Change Log empty (BH)                                                    | false       | reject                | Resolved by the #3 amendment and its change-log entry.                                                                                                                                                                         |
| 14  | Ledger and sprint-status not updated (BH)                                                                         | false       | reject                | Closed at commit (step 5).                                                                                                                                                                                                     |
| 15  | `docs/superpowers/specs/2026-06-17-uistore-slices-refactor-design.md` still describes `drawerSlice` (BH)          | low         | reject                | Dated historical design doc, not a source of truth.                                                                                                                                                                            |
| 16  | Untested paths: top-bar Retry, Graph mode, repeat overlay failure (BH)                                            | low         | reject                | VG found no gap; the region boundary's Retry is tested once, generically.                                                                                                                                                      |
| 17  | Regions reset on `pathname`, the route boundary on `location.key` (BH)                                            | low         | reject                | Regions clear on a real navigation by design; a re-click of the same page is the route boundary's concern.                                                                                                                     |
| 18  | Absence asserts duplicate what TypeScript rules out (BH)                                                          | low         | reject                | Harmless; they pin the removal for JS-level callers and mocks.                                                                                                                                                                 |
| 19  | `showMessage` type spelled out in three places (BH)                                                               | false       | reject                | All three are the same `'success'                                                                                                                                                                                              | 'error' | 'info'`union that`useToast` covers; a divergence fails typecheck where the function is passed. |
| 20  | Route crash reuses `errors.pageNotFound` (BH)                                                                     | low         | reject                | Its text, "This page could not be loaded", fits a crash; the key name is legacy.                                                                                                                                               |

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npm run check:components` -- expected: pass
- `npm run check:circular` -- expected: pass
- `npx vitest run tests/unit/renderer/components tests/unit/stores tests/unit/hooks tests/unit/components/settings tests/unit/components/ErrorBoundary` -- expected: all pass
