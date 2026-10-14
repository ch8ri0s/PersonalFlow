---
review: rubric
target: ../ARCHITECTURE-SPINE.md
reviewer: independent rubric walker (personalflow-architect)
date: 2026-10-03
inputs:
  - _bmad-output/planning-artifacts/architecture.md (parent, binding)
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-10-02/EXPERIENCE.md
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-10-02/DESIGN.md
  - brownfield renderer code (paths cited per finding)
---

# Rubric review: PersonalFLOW Shell architecture spine

## Verdict

The spine picks the right divergence points: one shell, a store-owned rail state, one persistence helper and one live region. Its stack table checks out against npm. It is **not build-ready**:

- AD-113 contradicts the UX spine it claims to bind.
- AD-106 overrides a UX decision without saying so.
- AD-107's keyboard precedence is unfaithful to the UX and is not guaranteed by how the DOM orders events.
- No AD owns navigation while the app is in Graph mode. Five call sites in the code each solve that problem themselves today.

## Rubric scorecard

| Criterion                                                | Result                                                                                                                                                                                                                                          |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fixes the real divergence points and misses none         | Partial: navigation in Graph mode, theme state, body-class side effects, `transitioning` and the graph's kg:change refresh are unowned                                                                                                          |
| Every AD Rule is enforceable and prevents its divergence | Partial: AD-103 (claimed gate not wired), AD-107 (ordering not structural) and AD-111 (scope unenforceable) fail                                                                                                                                |
| Nothing under Deferred lets two units diverge            | Mostly: Deferred is clean, but the localStorage writers and theme state that are not listed are a gap                                                                                                                                           |
| Named tech is verified-current                           | Pass: react-router-dom 7.18.4, react 19.3.0, zustand 5.0.15 and @radix-ui/react-popover 1.1.23 (React 19 peer) all confirmed on npm                                                                                                             |
| Ratifies brownfield code or states the change            | Partial: it states the AppLayout/GraphLayout deletion and the AD-102 precedence change. It is silent on the drawer, feedback widget and update notification moving into Graph mode, the dead drawer and enhancement state, and the body classes |
| Covers the UX spine's architecture-relevant needs        | Partial: `transitioning`, the enhancement-panel guard and TooltipProvider hoisting are missing. AD-113 and AD-106 contradict the UX                                                                                                             |
| No new AD weakens or contradicts a parent AD             | Pass on substance. AD-103 mis-cites parent AD-20 as gating `check:circular`                                                                                                                                                                     |
| Every owned dimension is decided, deferred or open       | Fail: no Open Questions section, and the theme state and Graph-mode navigation are neither decided nor deferred                                                                                                                                 |

## Specific checks requested

- **Pathless layout route with `<Outlet />` under HashRouter:** compatible. React Router 7 supports declarative `<Route element={<AppShell/>}>…</Route>` the same way under `HashRouter` (`main.tsx:21,28`). Today every route wraps its own `<AppLayout>` (`AppRoutes.tsx:110-116, 219-226 …`), so the migration is a mechanical hoist. There are three caveats, covered in the findings below:
  - the `/` and `/dashboard` `<Navigate to="/welcome">` element would render under the chrome;
  - the per-route `RouteErrorBoundary` + `Suspense` with a `min-h-screen` fallback (`AppRoutes.tsx:69-73`) would then sit inside the slot;
  - in Graph mode, redirect routes (`/organizations`, `/reports`, `/merge-history`, `/batch-review/:id`) never fire because the Outlet is not rendered. That is harmless, but worth stating.
- **AD-102 precedence of shell-less routes:** this breaks nothing that works today. It fixes a real bug: the main window is reloaded to `#/oauth/callback` (`src/electron/oauthCallbackServer.ts:359-362`), and with a persisted `viewMode=graph`, `AppRoutes.tsx:124-130` renders `GraphLayout`, so `OAuthCallback` never mounts and Gmail OAuth silently never completes. Graph mode likewise skips the onboarding gate and loading state (`AppRoutes.tsx:123-135`) and the `?dev-welcome` bypass. The new gap is what happens _after_ a shell-less route navigates back in: `OAuthCallback.tsx:30,60` calls `navigate('/settings')` and lands on the graph canvas (finding H2).
- **useSidebar callers:** only `AppLayout.tsx:81` and `GraphLayout.tsx:48`, plus the barrel re-exports `hooks/index.ts:21` and `hooks/app/index.ts:7`, and `tests/unit/renderer/components/AppLayout.test.tsx`. `useSidebarResize` (ContactEnhancement) is unrelated.
- **Globals per layout:** both layouts mount TopBar, AiChatSidebar, ContactModal, CompanyModal and CommandPalette. Only AppLayout mounts ContextualDrawer, FeedbackWidget and UpdateNotification, plus the content-column palette trigger. `GlobalConfirmationModal` and `Toaster` live in `App.tsx:41-42`, outside all routes.
- **Body classes:** `AppLayout.tsx:150-170` (effect) plus `:193-200` (duplicate root className). The CSS consumer is `styles/layout.css:21,220`.
- **localStorage writers outside the slices:** listed in M5.
- **switchToClassic + navigate:** has no owner (H2).
- **Lazy graph:** M9.

## Findings

### Critical

- **[critical]** AD-113 contradicts the binding UX on keyboard navigation (spine AD-113 → `EXPERIENCE.md:183`, `:404/413` Flow 3 step 4, `:222` view-mode-toggle).
  - The UX says that when a nav item is activated with the keyboard, "focus stays on the item and the latch holds … **No route-change focus management is required by the shell**". Flow 3's climax depends on focus staying on Settings.
  - AD-113 moves focus to the slot's main landmark after any keyboard-triggered navigation or mode switch from the chrome. That clears `focusLatch` and collapses the panel the UX keeps open.
  - It also pulls focus out of the view-mode `radiogroup` on every ←/→, which breaks the WAI-ARIA roving pattern the UX mandates.
  - _Fix:_ Rewrite AD-113 as "The shell does not move focus on navigation. Focus stays on the activating control (nav item, radio segment, palette closes back to its trigger per Radix). Pages do not move focus on mount." Alternatively, carve out nav items and the view-mode toggle and keep landmark focus only for command-palette navigation. Either way, list it in `binds:` and remove the `[ASSUMPTION]`.

### High

- **[high]** AD-106 overrides the UX on `expandOnHover` persistence without saying so (spine AD-106, Conventions › Storage keys → `EXPERIENCE.md:30, 142, 283`).
  - The UX says three times that `expandOnHover` is "persisted in the settings store (not localStorage) and mirrored into the slice".
  - The spine invents `personalflow:sidebarExpandOnHover` in localStorage and forbids any main-process setting.
  - The choice is defensible: a synchronous read means no first-paint flash, and parent AD-3 is not implicated. But the shell epics will receive two contradictory sources, and the Settings-page story will follow whichever it reads.
  - _Fix:_ Add to AD-106: "Overrides EXPERIENCE.md › Foundation › State owner: `expandOnHover` is a renderer-local preference, not a settings-store value, so it can be read synchronously before first paint." Route a `[NOTE FOR UX]` back to amend lines 30/142/283.

- **[high]** Nobody owns navigation while in Graph mode. Two sources of truth decide the Classic location.
  - **Code:** spine AD-102 → `stores/ui/viewModeSlice.ts:30,54-91`, `GraphLayout.tsx:81-82`, `components/sidebar/GraphSidebar.tsx:198-199`, `graph-mode/overlays/NodeDetailOverlay.tsx:378-384`, `components/RelationshipGraph/useGraphShellNavigation.ts:21-22`, `hooks/domain/useGraphNavigation.ts:64-65`, `components/CommandPalette/useCommandPaletteLogic.ts:338,359,369`, `pages/OAuthCallback.tsx:30,60`.
  - **Two sources of truth:** AD-102 says "In Graph mode the URL stays on the last Classic route". `switchToClassic()` also returns `lastClassicRoute`, which is a separate, unpersisted field defaulting to `/contacts`. A cold start in Graph mode therefore has URL `/` and `lastClassicRoute` `/contacts`.
  - **Five hand-rolled call sites:** each does `switchToClassic(); navigate(route)` itself.
  - **Dead clicks:** the command palette (a shell global under AD-101) calls bare `navigate()`. In Graph mode that changes the URL behind a still-rendered canvas, which is exactly the dead click documented at `useGraphShellNavigation.ts:5-8`. `OAuthCallback` and onboarding completion now navigate into a shell route and also land on the canvas.
  - _Fix:_ Add an AD: "The URL is the only Classic location. `lastClassicRoute` is deleted; `switchToClassic()` only flips the mode and returns nothing; the Outlet renders the current URL." Then pick one mechanism and name it:
    - (a) `AppShell` flips `viewMode` to `classic` on any pathname change while in Graph mode; or
    - (b) `useNavigateToClassic(route)` (promoted from `useGraphShellNavigation`) is the only navigation API callable from Graph-mode surfaces and the command palette.

    Also state that `switchToGraph` captures `pathname + search`.

- **[high]** AD-107 applies the text-entry exemption to every global shortcut, which contradicts the UX and current behaviour (spine AD-107 → `EXPERIENCE.md:330-332`, `hooks/ui/useCommandPalette.ts:95-101`, `hooks/ui/useAiChatShortcut.ts:21-29`).
  - The UX scopes "except text editing" to `⌘B` only. `⌘K` and `⌘⇧A` are "Global (existing)", and they work from inputs today.
  - "Each handler ignores … events from a text-entry target" means ⌘K no longer opens the palette from the contacts search box.
  - AD-107 also does not reference the rest of the ⌘B predicate: meta XOR ctrl, no alt or shift, no open `aria-modal`.
  - _Fix:_ "The `isTextEntryTarget` and `defaultPrevented` guards apply to `⌘B` (the full EXPERIENCE ⌘B predicate, by reference). `⌘K` and `⌘⇧A` keep their current any-target behaviour. `Esc` follows the sidebar `Esc` rule."

- **[high]** AD-107's "content-level handlers run first" is not guaranteed by the DOM, and the graph's Escape handler swallows the sidebar's Esc (spine AD-107 → `graph-mode/hooks/useGraphModeKeyboard.ts:49-70`, `EXPERIENCE.md:182, 329`).
  - Both shell and content listeners are on `window` in the bubble phase, so they run in registration order. `useGraphModeKeyboard` re-registers whenever `graphMode.searchOverlayOpen` or `nodeDetailOpen` changes (the `handleEscape` dependency), which moves it _after_ the shell's listener.
  - It also calls `preventDefault()` on **every** Escape, even with nothing open (`closeAllGraphOverlays`). Under the "ignore `defaultPrevented`" rule, the sidebar's Esc collapse is dead in Graph mode.
  - _Fix:_ "Content keyboard handlers register on `document` (or their container); shell handlers register on `window`. The bubble order document → window makes content-first structural. A content handler calls `preventDefault()` only when it consumed the key." Name `useGraphModeKeyboard` as the first conformance target: preventDefault only when an overlay was closed.

### Medium

- **[medium]** AD-101's globals list changes Graph-mode behaviour without saying so, names a dead component, and is ambiguous about App-level globals (spine AD-101 → `AppLayout.tsx:261-273, 290-318`, `GraphLayout.tsx:151-177`, `App.tsx:41-42`, `stores/ui/drawerSlice.ts:8-29`, `hooks/app/useAppState.ts:35`).
  - FeedbackWidget, UpdateNotification and the ContextualDrawer exist only in AppLayout. Listing them as AppShell globals silently adds them to Graph mode.
  - The uiStore drawer is never opened. `toggleDrawer` has no caller outside the slice; the live `toggleDrawer` is local state in `useAppState`. Its `entityType` is derived from `location.pathname.includes('/contacts')`, which is wrong in Graph mode, where the URL is the last Classic route.
  - "Global modals" could be read as moving `GlobalConfirmationModal` and `Toaster` out of `App.tsx`, which would remove them from onboarding and OAuth routes.
  - The list omits the hoisted `TooltipProvider` (`EXPERIENCE.md:221`), the status region and the `data-sidebar-transitioning` root attribute.
  - _Fix:_ Enumerate exactly what AppShell mounts. State "feedback widget and update notification now also show in Graph mode (intended)". Either delete the dead drawer path or define its Graph-mode entity type. Add "`Toaster` and `GlobalConfirmationModal` stay in `App.tsx` so shell-less routes keep them."

- **[medium]** The body-class side effect and the enhancement-panel layout have no owner (spine AD-101/AD-109 → `AppLayout.tsx:150-170, 193-200`, `styles/layout.css:21, 220`, `hooks/app/useAppState.ts:62`, `EXPERIENCE.md:292`).
  - AppLayout writes `contact-details-page` and `enhancement-sidebar-open` onto `document.body` and duplicates them on its root div. The CSS consumer transitions `margin-right` on `.main-content-wrapper`, which UX mitigation 1 bans.
  - `uiStore.enhancementSidebarOpen` is never written anywhere. The only setter is `useAppState`'s local copy, so `enhancement-sidebar-open` is dead today.
  - Under AD-102 the URL stays on `/contacts/:id` in Graph mode, so a naive port keeps `contact-details-page` on `<body>` over the canvas.
  - _Fix:_ Add to AD-109: "The shell sets no `document.body` classes. The contact-detail page owns its enhancement column in-flow. The `layout.css` margin rules and the body-class effect are deleted." Name the single source of truth for "enhancement panel open", since the AD-105 guard needs it.

- **[medium]** AD-105's guard list is incomplete (spine AD-105 → `EXPERIENCE.md:292, 301, 306`).
  - It is missing the UX guard "hover-expand suppressed on `/contacts/:id` below 1400px while the enhancement panel is open", which currently has no live state to read (see above).
  - It is missing "hovering the Menu button never opens".
  - It does not say how "modal open" is detected. The palette's open state is local `useState` in `useCommandPalette`, and page dialogs are Radix DOM. Two implementers will choose differently between a DOM query and the store.
  - _Fix:_ Extend the guard list with both UX guards. Fix the modal signal: "a `[role=dialog][aria-modal=true]` DOM query at intent time", or "a `modalOpenCount` in the store incremented by the shared Dialog wrapper".

- **[medium]** `transitioning` and `data-sidebar-transitioning` are dropped, and AD-109 conflicts with UX mitigation 3 (spine AD-104, AD-109 → `EXPERIENCE.md:30, 317`).
  - The UX names `transitioning` as a slice field mirrored from a root attribute, which pages may read to pause animations.
  - AD-104's transient list (`hoverExpanded`, `focusLatch`, `viewportNarrow`) omits it. AD-109 says content never subscribes to sidebar state.
  - _Fix:_ Decide. Either keep `transitioning` (slice plus root attribute, read-only for content, the one permitted exception to AD-109), or drop it and amend the UX.

- **[medium]** AD-106's scope collides with about a dozen existing direct localStorage writers that Deferred does not name (spine AD-106 "Prevents: components touching localStorage directly" → `hooks/app/useTheme.ts:16-70`, `utils/themeManager.ts:61-134`, `i18n/index.ts:91,120,146`, `hooks/app/useSettings.ts:355`, `hooks/app/useOnboarding.ts:28-77`, `hooks/ui/useLocalStorage.ts:34-58`, `hooks/ui/useColumnPersistence.ts:28-88`, `components/SidePanel/SidePanel.tsx:32,51`, `utils/contactSort.ts:39,59`, `components/suggestions/useSuggestionsInbox.ts:29,39`, `ui/VirtualizedDataTable/helpers.ts:37,61`).
  - As written ("per-device UI preferences … only inside `stores/ui/`", "future UI preferences"), every one of these is a violation, and the helper story will be pulled into an unbounded sweep.
  - Key naming also already diverges: `personalflow-language` and `theme` versus `personalflow:<camelCase>`.
  - _Fix:_ Scope AD-106 to "shell preferences and any new UI preference". Add a Deferred row listing the existing writers as grandfathered until touched, with the key-prefix rename deferred alongside `viewMode`/`paginationState`.

- **[medium]** Theme and palette state ownership is undecided although the theme control is a shell part (spine scope, AD-114 → `App.tsx:25`, `AppRoutes.tsx:101`, `AppLayout.tsx:80`, `GraphLayout.tsx:47`, `hooks/app/useTheme.ts:9-12`).
  - `useTheme` is local `useState`, instantiated independently in App, AppRoutes (feeds Settings) and each layout (feeds TopBar). Each instance writes `localStorage.theme` and `data-palette` on mount.
  - After the merge, AppShell's TopBar copy and AppRoutes' Settings copy still diverge: a change in Settings leaves the top-bar control stale.
  - AD-114 binds "the palette picker" but not palette state.
  - _Fix:_ Either decide ("theme mode and palette move into a `uiStore` slice on the AD-106 helper; `useTheme` becomes a selector") or add an explicit Deferred row with the stale-state consequence acknowledged.

- **[medium]** AD-111's scope ("no other element in the shell subtree") cannot be enforced (spine AD-111 → `components/LoadingSpinner.tsx:65`, `components/RelationshipGraph/SigmaGraphCanvas.tsx:602-603`, `components/OfflineIndicator.tsx:26-27`, `components/activity/ActivitySection.tsx:63`).
  - The shell subtree includes the slot, the AI panel and the modals. 38 renderer files carry `role="status"` or `aria-live`, including the LoadingSpinner every page uses and the Sigma canvas.
  - The two real offenders in the chrome are not named: `OfflineIndicator` (mounted in `sidebar/Expanded.tsx:111`) and `ActivitySection`'s live list.
  - _Fix:_ "No element in the chrome (top bar, sidebar frame, rail content, footer) other than the status region carries `aria-live`/`role="status"`. The slot, the AI chat panel and dialogs are out of scope. `OfflineIndicator` and `ActivitySection` lose their live attributes." Name the slice and action that hold the announcement, and which side owns the 1s coalesce and 3s clear timers (see L4).

- **[medium]** AD-103's dependency rule is not CI-gated, despite the claim (spine Inherited table row AD-20, AD-103 → `package.json:85`, `.github/workflows/optimized-unified-ci-cd.yml:182`, parent `architecture.md` AD-20).
  - `check:circular` runs in no workflow; only `check:components` is wired.
  - Even if it were wired, madge reports cycles, not direction. A page importing `layout/` with no back-edge passes.
  - Parent AD-20 lists IPC contract, composition root, source hygiene, repo coverage and diff coverage. It does not list madge.
  - _Fix:_ Add an ESLint `no-restricted-imports` zone (or a dependency-cruiser rule) forbidding `**/layout/**` from `pages/`, `graph-mode/`, `components/` and `stores/`, and `components/**`/`pages/**` from `stores/ui/`. Wire it into lint. Correct the inherited-table wording, so it no longer says that AD-20 gates `check:circular`.

- **[medium]** Lazy loading of Graph mode is not protected (spine AD-101, AD-103 layer table, AD-110 → `AppRoutes.tsx:11-12`, `graph-mode/GraphModeCanvas.tsx:19`).
  - Today `GraphLayout` is `React.lazy`, which keeps `KnowledgeGraphView` → `SigmaGraphCanvas` → sigma/graphology out of the initial chunk.
  - AD-101 deletes it, and the layer table lets the shell depend on "content entry points". AD-110 mentions a "lazy-loaded graph canvas" only in Binds; no Rule requires it.
  - A static `import { GraphModeCanvas }` in `AppShell` would silently move the whole graph stack into first paint.
  - _Fix:_ Add to AD-110: "The slot imports Graph content only via `React.lazy`. The `railRegistry` graph entry must not import sigma, graphology or `RelationshipGraph`." Optionally add a bundle-chunk assertion.

- **[medium]** The onboarding gate's scope and position are ambiguous under a layout route (spine AD-102 → `AppRoutes.tsx:107-121, 132-135`).
  - Today only `/` and `/dashboard` redirect to `/welcome`. Other shell routes render for not-onboarded users, while the loading spinner blocks all routes.
  - "The onboarding gate resolves before the shell renders either slot" can be read as gating every shell route, or only `/`. If `<Navigate to="/welcome">` stays a child element, AppShell's chrome, controller, badge-count and activity hooks mount and fire IPC before the redirect.
  - _Fix:_ State the scope: "`/` and `/dashboard` only, unchanged". State the position: "evaluated in `AppRoutes` before the layout route renders, or in `AppShell` before the chrome renders; the chrome never mounts for a redirect".

- **[medium]** AD-108's premise "views refresh from `kg:change`" is false for the graph (spine AD-108 → `hooks/domain/useGraphSeed.ts:272-277`, `stores/ui/graphSlice.ts:35, 138-142`).
  - The graph seed fetches on mount and on mode change only, with no kg:change subscription.
  - `graphRefreshTrigger` has no reader anywhere, so `triggerGraphRefresh` is already dead.
  - Under one shell, a contact created from the top bar while in Graph mode never appears until a remount.
  - _Fix:_ Add to AD-108: "Graph content subscribes to `kg:change` (parent AD-16) and refetches its seed; `graphRefreshTrigger`/`triggerGraphRefresh` are deleted." Assign it to a graph story.

- **[medium]** AD-110 does not fix how the slot boundary resets or what the Graph-mode fallback is (spine AD-110 → `components/ErrorBoundary/ErrorBoundary.tsx:34,102-108`, `RouteErrorBoundary.tsx:73-78`, `AppRoutes.tsx:69-73`, `EXPERIENCE.md:286`).
  - A single slot boundary without `resetKeys` keeps a crashed page's error across navigation. The existing `ErrorBoundary` supports `resetKeys`; `RouteErrorBoundary` does not.
  - `RouteErrorBoundary.handleGoHome` sets `window.location.href = '/'`, which leaves the HashRouter app.
  - The per-route fallback `PageLoading` is `min-h-screen`, which overflows a slot.
  - The UX "Back to Classic" inline action has no named owner.
  - _Fix:_ "The slot boundary is keyed on `viewMode` + `pathname`. Per-route boundaries collapse into it (or stay, with a slot-sized fallback). The Graph-mode fallback renders `graph.loadError` + `graph.backToClassic`, calling `switchToClassic()`."

### Low

- **[low]** AD-102's `[ASSUMPTION]` is a verified fact with a concrete justification (spine AD-102 → `AppRoutes.tsx:123-130`, `src/electron/oauthCallbackServer.ts:359-362`). _Fix:_ Drop the tag. Cite the OAuth-reload bug: persisted Graph mode prevents `OAuthCallback` from mounting, and the onboarding and `?dev-welcome` gates are bypassed. That makes this change a fix, not a preference.

- **[low]** The removal surface for `useSidebar` and the retirement of density are not stated (spine AD-104 → `hooks/index.ts:21`, `hooks/app/index.ts:7`, `tests/unit/renderer/components/AppLayout.test.tsx`, `components/sidebar/index.tsx:15,23-26`, `EXPERIENCE.md:420` "`spacious` retired"). _Fix:_ Name the barrel exports and the test in AD-104, and add "the `density` prop and the `sidebar--compact|spacious` classes are removed".

- **[low]** `window.__E2E__` does not exist anywhere in `src/renderer` or `tests/e2e` today, and the spine does not name who sets it (Conventions › Test environment). _Fix:_ "The Playwright Electron fixture sets `window.__E2E__ = true` via `addInitScript` before the renderer boots. It is never exposed by preload (parent AD-3)."

- **[low]** Timer ownership outside the rail is unassigned (spine AD-105, AD-111 → `EXPERIENCE.md:255-256, 278, 284`). AD-105 says "a single controller owns every timer", but the status region's 1s coalesce and 3s clear, the status row's 5s empty delay and the first-run hint's 8s dismiss are not sidebar-state timers. _Fix:_ Scope AD-105 to sidebar-state timers and assign the announcement timers to the status-region component, or to the announcement action.

- **[low]** AD-112 does not say that `viewMode` wins over `pathname` (spine AD-112 → `AppLayout.tsx:130-147`, `utils/routeMetadata.ts:34`). In Graph mode the pathname is still, for example, `/contacts/123`, so `getContactDetailId` would leak a stale `selectedData` into the AI chat panel. _Fix:_ "In Graph mode `currentPage = 'graph'` and no pathname-derived entity is passed."

- **[low]** The Stack table omits a dependency the shell relies on (spine Stack → `package.json:293`). `@radix-ui/react-tooltip` `^1.2.8` backs the hoisted `TooltipProvider` that the UX requires. React Router 7 recommends `react-router` over the `react-router-dom` re-export. The listed versions are all verified current. _Fix:_ Add the tooltip row. Optionally note `react-router-dom` → `react-router` as Deferred.

## Counts

| Severity  | Count  |
| --------- | ------ |
| critical  | 1      |
| high      | 4      |
| medium    | 12     |
| low       | 6      |
| **total** | **23** |
