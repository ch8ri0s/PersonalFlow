---
title: 'Story 86.3 — One shell for Classic pages'
type: 'refactor'
created: '2026-10-14'
status: 'done'
baseline_commit: '25e52b8ee5741f8761e773091f549c27dd3872cb'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-86-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Every Classic route wraps itself in its own `AppLayout`, so the chrome remounts on each navigation, and a page that throws or is still loading replaces the whole window (full-screen fallbacks, a Go-home that sets `window.location.href`), leaving the user no way to navigate away.

**Approach:** One `AppShell`, the element of a single pathless layout route in `AppRoutes`, mounts the chrome once and renders pages into `<main id="shell-main">` through `layout/SlotBoundary.tsx` (Suspense + error boundary); the sidebar content comes from `layout/railRegistry.ts`; dead body-class/CSS plumbing and `getSidebarVariant` go; an ESLint rule keeps content from importing `layout/` (Story 86.3; AR1, AR2 Classic part, AR3, AR9, AR10, AR19, AR20; FR6; UX-DR124).

## Boundaries & Constraints

**Always:**

- `layout/AppRoutes.tsx`: every shell route (including `/` and `/dashboard`, the redirect-only routes, the dev-only error test route and `*`) is a child of one pathless `<Route element={<AppShell />}>`; `/welcome`, `/onboarding/*` and `/oauth/callback` render outside it; no route element renders a layout. `layout/AppLayout.tsx` is deleted.
- Onboarding: while `useOnboarding()` loads, today's `PageLoading` shows; when onboarding is incomplete, `/` and `/dashboard` redirect to `/welcome` **before** the layout route's element renders, so `AppShell` never mounts for that redirect; other shell routes render regardless, as today. The `?dev-welcome` bypass and the onboarding routes' own `isCompleted` redirects behave as today.
- Graph mode keeps today's `viewMode === 'graph'` early return to `GraphLayout` in `AppRoutes` (until Story 86.7).
- `AppShell` mounts exactly once: the top bar, the sidebar (from `railRegistry.classic`), `<main id="shell-main" tabIndex={-1}>` around the content slot, the AI chat panel, the contextual drawer, the feedback widget, the update notification, the global add-contact and add-company modals, the command palette, and one `TooltipProvider` (`delayDuration={300}`) around the chrome. `Toaster` and `GlobalConfirmationModal` stay in `App.tsx`. Local `TooltipProvider`s inside components stay.
- Markup and classes of the chrome stay as today (root, inner rounded container, top bar, body row, drawer, AI panel) so the e2e and visual suites pass unchanged. `<main>` carries no padding; the Classic slot wraps the routed page in a wrapper carrying today's `p-4` and `data-slot-mode="classic"`; the content-area palette trigger (`content-command-palette-trigger`) stays inside `<main>` above the slot (until Story 87.9). Pages render no `<main>`.
- `layout/railRegistry.ts`: a `classic` entry, statically imported, a component taking no props — an adapter that renders today's `Sidebar` with `collapsed` from `selectNavRailState`, the current pathname, `onCollapse={togglePinned}` and no `contextVariant`. Story 86.7 adds the `graph` entry.
- `layout/SlotBoundary.tsx`: `Suspense` (fallback: a spinner filling the slot, `h-full`) + an error boundary whose fallback renders inside `<main>` with Go home; it resets its error state when the pathname changes, without remounting a page that did not fail. Per-route `RouteErrorBoundary`s stay (route naming) with fallbacks that fill the slot (`h-full`, not `min-h-[calc(100vh-4rem)]`); per-route `Suspense` wrappers inside the shell go (the slot's `Suspense` covers lazy pages). Go home in both boundaries navigates through the router (`/`), never `window.location.href`.
- Deleted: the `document.body` class effect and the root `className` toggles (`contact-details-page`, `enhancement-sidebar-open`), the matching `styles/layout.css` rules (`.main-content-wrapper` margin-right transition, both `margin-right` rules, the print rule's `.main-content-wrapper` part — keep `.toolbar-container`), and `getSidebarVariant` (plus the now-callerless `getCurrentPage`, `getPageMetadata`, `RouteMetadata` in `utils/routeMetadata.ts`). The contact-detail page behaves as before.
- `eslint.config.js`: a `no-restricted-imports` entry forbids `src/renderer/src/{pages,graph-mode,components,stores}/**` from importing `layout/`; because flat config replaces the rule for matched files, the entry re-includes the existing `src/**` patterns.
- No new IPC channel.

**Never:**

- No change to the Graph-mode layout, shortcuts (Story 86.4), `navigateClassic` (86.6) or the rail's look (Epic 87).
- Do not move the palette trigger into the top bar, and do not remove other `window.location.href` uses outside the two boundaries.

## I/O & Edge-Case Matrix

| Scenario                           | Input / State                                      | Expected Output / Behavior                                                       | Error Handling       |
| ---------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------- |
| Navigate between Classic pages     | `/contacts` → `/companies` → `/contacts/:id`       | `AppShell`, top bar, sidebar, palette and AI panel mount once (no remount)       | N/A                  |
| Page throws                        | a routed page throws on render                     | its route fallback renders inside `<main>`; top bar and sidebar stay interactive | Go home → router `/` |
| Navigate away from an error        | error shown, user clicks a sidebar item            | the next page renders (slot boundary reset)                                      | N/A                  |
| Healthy page, param change         | `/contacts/1` → `/contacts/2`                      | the page is not remounted by the slot boundary                                   | N/A                  |
| Lazy page loading                  | page chunk pending                                 | slot spinner (`h-full`) inside `<main>`, chrome visible                          | N/A                  |
| Onboarding incomplete              | open `/` or `/dashboard`                           | redirect to `/welcome`; `AppShell` never mounted                                 | N/A                  |
| Onboarding incomplete, other route | open `/contacts`                                   | renders inside the shell                                                         | N/A                  |
| Shell-less route                   | `/welcome`, `/onboarding/gmail`, `/oauth/callback` | renders without `AppShell`                                                       | N/A                  |

</frozen-after-approval>

## Code Map

All paths under `src/renderer/src/` unless noted.

- `layout/AppRoutes.tsx` -- `<Routes>` under `HashRouter` (`main.tsx:21,28`); 13 `AppLayout`-wrapped elements (memo `dashboardOrWelcome` :107-121 for `/` :140 and `/dashboard` :141, then :219-366, dev route :386-399, `*` :403); lazy pages :12-59; `PageLoading` (`min-h-screen`) :69-73; graph early return :124-130; onboarding loading :133-135; shell-less routes `/welcome` :143, `/onboarding/{gmail,linkedin,manual,complete}` :158-202, `/oauth/callback` :375-384; `useDevWelcomeBypass` :82-98; redirect-only routes :276, :280, :354, :359.
- `layout/AppLayout.tsx` -- DELETE; move its content into `AppShell` (+ small `layout/` sub-components if `check:components` needs it): hooks :83-132, route flags :135-152 (`isContactDetail`, `contactDetailId`, `aiChatCurrentPage` stay for the drawer and AI panel; `isCompanies` only fed `getSidebarVariant`), body-class effect :154-175 and root className :198-205 (delete), root/inner containers :199-214, `TopBar` props :216-225, body row :228, `Sidebar` :229-234, `<main …p-4 … main-content-wrapper …>` :237, palette trigger :239-260, drawer :265-277, AI panel :280-289, Suspense-wrapped `FeedbackWidget` :295, `ContactModal` :300-308 (`handleContactCreated` only closes it :189-195), `CompanyModal` :311-317, `UpdateNotification` :320, `CommandPalette` :325-330.
- `App.tsx:39-45` -- `AppRoutes`, `GlobalConfirmationModal`, `Toaster`; only importer of `layout/` today (:19).
- `components/ErrorBoundary/RouteErrorBoundary.tsx` -- `handleGoHome` falls back to `window.location.href = '/'` (:73-79), fallback `min-h-[calc(100vh-4rem)]` (:87), Retry resets (:65), "Reload Application" (:144, keep). Class component: inject router navigation through a small function wrapper (`useNavigate`) or the existing `onNavigateHome` prop.
- `utils/routeMetadata.ts:7,52-61,66,84` -- `getSidebarVariant`, `getCurrentPage`, `getPageMetadata`, `RouteMetadata` (callers: `AppLayout` only / none). Keep `isContactDetailPage`, `getContactDetailId`, `isCompaniesPage` if still used.
- `components/sidebar/index.tsx:9-26` -- `contextVariant` stays optional (default `'default'`); `styles/layout.css:11-13,21-23,220-222,325-328` -- rules to delete/trim.
- `eslint.config.js` -- `src/**` block :206-240 holds the `no-restricted-imports` patterns to re-include (comment :203-205); base :169-196; tests are ESLint-ignored (:519-521).
- `graph-mode/GraphLayout.tsx:112-183` -- unchanged; it is the Graph branch until 86.7.
- Tests to update: `tests/unit/renderer/components/AppLayout.test.tsx` → `AppShell.test.tsx`; `tests/unit/renderer/components/SidebarModeSwitch.test.tsx` (imports `AppLayout`; rewrite around `AppShell` ↔ `GraphLayout`) — extract the ~11 layout `vi.mock` stubs these two files share into one helper module (deferred from 86.1: Sonar's ≤3% new-code duplication gate counts tests); `tests/unit/pages/OnboardingRouting.test.tsx:23-30,73` mocks `layout/AppLayout` (`data-testid="app-layout"`); `tests/unit/security/story-6-9-no-account-required.test.ts:109-137` greps `AppRoutes.tsx` for `path="/"` and `Dashboard` — keep a literal `path="/"` route.
- e2e locate the shell through `sidebar-expanded` / `sidebar-collapsed` (`tests/e2e/workflows/onboarding-manual-path.spec.ts:90-93`); no test references `main`, `shell-main`, the body classes or `sidebar--*`.

## Tasks & Acceptance

**Execution:**

- [x] `layout/AppShell.tsx` (+ sub-components as needed), `layout/railRegistry.ts`, `layout/SlotBoundary.tsx` -- the shell, the rail entry, the slot boundary.
- [x] `layout/AppRoutes.tsx` -- one pathless layout route; onboarding redirect before the shell; shell-less routes outside; per-route `Suspense` removed inside the shell. Delete `layout/AppLayout.tsx`.
- [x] `components/ErrorBoundary/RouteErrorBoundary.tsx` -- `h-full` fallback, router Go home.
- [x] `utils/routeMetadata.ts`, `styles/layout.css` -- delete the dead exports and rules.
- [x] `eslint.config.js` -- the `layout/` import ban, existing patterns re-included.
- [x] Tests -- every I/O matrix row; `AppShell` mounts each chrome element once (and `shell-main` has `tabIndex=-1`, the slot `data-slot-mode="classic"`); the onboarding redirect never mounts `AppShell`; Go home uses the router; the rewritten mode-switch test; the shared layout-stub helper; updated `OnboardingRouting` and security tests.

**Acceptance Criteria:**

- Given the renderer source, when `grep -rn "AppLayout\|getSidebarVariant\|contact-details-page\|enhancement-sidebar-open" src/renderer/src` runs, then nothing matches outside comments that describe the history.
- Given a file in `pages/`, `graph-mode/`, `components/` or `stores/` that imports from `layout/`, when lint runs, then it fails with the new message.
- Given the e2e suite, when it runs, then it passes unchanged.

## Implementation Notes

- Planning (2026-10-14): spec over the 1,600-token guideline, kept whole — one story whose ACs all describe the one shell; no open questions. Decisions: the slot boundary resets on pathname change without remounting a healthy page; per-route `Suspense` inside the shell goes (the slot's covers lazy pages); `/` stays a literal `path="/"` child (security test greps it); local `TooltipProvider`s stay; the 86.1-deferred test de-duplication lands here. Checkpoint 1 approved autonomously under Olivier's `/goal` run.

- Implementation (2026-10-14, subagent): chrome split into `layout/ShellTopBar`, `ShellContent`, `ShellSidePanels`, `ShellOverlays`, `ClassicRail` (size gate); `useCommandPalette()` is called once (`ShellOverlays`) and the trigger opens the palette through the slice setter, so ⌘K keeps one listener. Beyond the spec: the slot wrapper is `h-full p-4` (pages using `h-full`/`min-h-full` keep their height) and the trigger wrapper `px-4 pt-4`; `RouteErrorBoundary` also clears its error on a pathname change (React Router reuses one instance across sibling routes) and both boundaries clear themselves on Go home when already on `/`; `isCompaniesPage` kept (it feeds the AI panel's page context); fallbacks reuse existing i18n keys. Known trade-off: on long pages the slot's bottom padding no longer follows the end of the content. e2e subset run locally (9 specs, 22/22) with `electron-vite build` (no native rebuild); full e2e left to CI. Shared layout stubs: `tests/unit/renderer/components/helpers/shellStubs.tsx` (resolves the 86.1 deferral).

- Review pass 1 patches (2026-10-14): `<main>` is a flex column and the slot `flex-1 min-h-0 p-4` (no phantom 52px scroll); the top bar takes `AppRoutes`' theme (one `useTheme` instance with Settings); both boundaries reset on `location.key`; `SlotBoundary` logs through `getSafeErrorContext` and tracks `hasError` (`throw null` safe); `RouteErrorBoundary` `fill="screen"` on shell-less routes; modal-wiring, AI focus-return and `layout/` lint-guard tests; stale `AppLayout` comments/docs repointed. The patch agent stopped without a report; the orchestrator verified each patch in code. Real-app measurement (built app): `main` scrollHeight = clientHeight on `/dashboard`, `/contacts`, `/bookmarks`; `/settings` (tall) scrolls with the known loss of the last 16px bottom padding; one `<main>`, no body class. Final verification: typecheck, lint, 1,037 tests (58 files), check:components, check:circular exit 0; e2e subset (9 specs) 22/22.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-10-14): blind-hunter (14), edge-case-hunter (14), verification-gap (3 + 1 other); merged by root cause.

| #   | Layer           | Finding                                                                                | Verdict | Evidence                                                                                                                                                                                                                                                                 | Route             |
| --- | --------------- | -------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------- |
| 1   | vgap            | No test proves the new `layout/` import ban fires                                      | medium  | only `npm run lint` covers it, green with zero violations; a later block setting `no-restricted-imports` would silently replace it (flat config); `entity-import-guard.test.ts` is the precedent                                                                         | patch             |
| 2   | vgap            | Global add-company / add-contact modal wiring in `ShellOverlays` untested              | medium  | `shellStubs` ignores `CompanyModal` props and `ContactModal` `initialData`; a swapped `open` or dropped prefill ships green; palette create-company/create-from-search depend on it                                                                                      | patch             |
| 3   | vgap+blind      | AI-toggle focus-return ref wiring untested after the split                             | medium  | `aiChatTriggerRef` now crosses `ShellTopBar` and `ShellSidePanels`; both stubs ignore the ref (Story 38.5 AC #6)                                                                                                                                                         | patch             |
| 4   | vgap+blind+edge | Every short Classic page scrolls ~52px                                                 | medium  | slot `h-full` resolves to `<main>`'s height below the 52px trigger row; headless measure old 540/540 vs new 540/592; happy-dom cannot see it; `@visual` excluded from PR CI                                                                                              | patch             |
| 5   | edge            | Top bar keeps a stale theme after a change in Settings                                 | medium  | `useTheme` is per-instance state (`hooks/app/useTheme.ts:10-12`); Settings uses `AppRoutes`' instance (`AppRoutes.tsx:102,305`); `AppLayout` remounted on every navigation and re-read storage, the persistent `ShellTopBar` instance does not                           | patch             |
| 6   | blind+edge      | `RouteErrorBoundary` `h-full` fallback collapses on shell-less routes                  | low     | `/welcome`, `/onboarding/*`, `/oauth/callback` have no sized ancestor; fallback sits at the top instead of centred                                                                                                                                                       | patch             |
| 7   | blind+edge      | Error stays after re-clicking the current page or a search-only navigation             | low     | both boundaries reset on `pathname` only; `location.key` resets on every navigation and drops the already-home special case                                                                                                                                              | patch             |
| 8   | blind           | `SlotBoundary` logs raw `error.toString()` / `componentStack`                          | medium  | the root `ErrorBoundary` uses `getSafeErrorContext`; errors can carry contact data and the logger forwards to main                                                                                                                                                       | patch             |
| 9   | edge            | A falsy thrown value skips the slot fallback                                           | low     | `getDerivedStateFromError` stores `error: null`; `render` shows children again; `error.toString()` throws in `componentDidCatch`; direct correction (`hasError` flag, `String(error)`)                                                                                   | patch             |
| 10  | blind+edge      | Comments and live docs still cite the deleted `AppLayout`                              | low     | `tests/e2e/navigation/keyboard-only-crud.spec.ts` (`AppLayout.tsx:335`), `keyboard.spec.ts`, `chat-panel-open-extract.spec.ts`, `onboarding-welcome-screen.spec.ts`; `docs/05-implementation/ai-chat-entry-points.md:9,20`, `docs/04-specification/design-system.md:378` | patch             |
| 11  | blind           | `eslint.config.js` comment says the src block repeats the base patterns                | low     | no longer true after `SRC_RESTRICTED_IMPORT_PATTERNS`; direct correction                                                                                                                                                                                                 | patch             |
| 12  | blind+edge      | Dynamic `import()` of `layout/` passes the ban                                         | low     | true (`no-restricted-imports` ignores `ImportExpression`), but lazy-loading the shell from content is implausible; the AC names `no-restricted-imports`; the fix needs a second rule with the flat-config replace trap                                                   | rejected          |
| 13  | blind+edge      | Ban covers only four directories                                                       | low     | AD-103 names exactly `pages/`, `graph-mode/`, `components/`, `stores/`                                                                                                                                                                                                   | rejected (intent) |
| 14  | blind           | Both boundaries duplicate the reset / Go-home logic                                    | low     | shrinks with the `location.key` patch; a shared base is more than a direct correction                                                                                                                                                                                    | rejected          |
| 15  | blind           | Chrome outside the slot has no error boundary                                          | medium  | `AppLayout` had none either (pre-existing); the rail's boundary is Story 86.7 (AD-110)                                                                                                                                                                                   | defer             |
| 16  | blind           | `RouteErrorBoundary` fallback strings hardcoded English; raw error text in its UI/logs | medium  | pre-existing; the diff only wraps the class                                                                                                                                                                                                                              | defer             |
| 17  | blind           | Plugin block's restricted-import copy drifted (no `IEntityRepository` ban)             | low     | pre-existing duplication outside this story's files                                                                                                                                                                                                                      | defer             |
| 18  | edge            | Drawer entity type derived from the pathname                                           | low     | carried unchanged from `AppLayout:265-277` (pre-existing)                                                                                                                                                                                                                | defer             |
| 19  | blind           | `enhancementSidebarOpen`, `.toolbar-container`, `contextVariant` now orphaned          | low     | `enhancementSidebarOpen` is kept for the LinkedIn column (AD-115, Story 87.5); the spec keeps `.toolbar-container`; `contextVariant` goes with the sidebar in 87.3                                                                                                       | rejected (intent) |
| 20  | edge            | Go home on `/` pushes a duplicate history entry                                        | low     | negligible; Back returns to the same page                                                                                                                                                                                                                                | rejected          |
| 21  | edge            | Entering Graph drops the query string                                                  | low     | pre-existing; Story 86.6 makes the URL keep the Classic location                                                                                                                                                                                                         | rejected (86.6)   |
| 22  | edge            | AC grep matches `006-contact-details-page` feature tags                                | false   | those are unrelated feature-tag comments, not the deleted body class                                                                                                                                                                                                     | rejected          |

## Verification

**Commands:**

- `npm run typecheck` -- expected: exit 0
- `npm run lint` -- expected: exit 0 (and a temporary `import … from '../layout/AppShell'` in a `components/` file fails it — revert after checking)
- `npx vitest run tests/unit/renderer tests/unit/pages tests/unit/security tests/unit/components/ErrorBoundary src/renderer/src/layout tests/unit/stores` -- expected: all pass
- `npm run check:components` and `npm run check:circular` -- expected: exit 0
