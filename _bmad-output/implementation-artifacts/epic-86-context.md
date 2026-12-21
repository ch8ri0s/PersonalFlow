# Epic 86 Context: One shell across Classic and Graph mode

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Replace `AppLayout` and `GraphLayout` with one `AppShell` placed above the Classic/Graph switch, so the chrome stays mounted and keeps its state when the user switches modes. This epic also delivers:

- OAuth and onboarding work after a stored Graph mode.
- Page links in Graph mode open the page in Classic.
- The graph refreshes after a create, and the entity is created only once.
- Errors never blank the chrome.

Epics 87 and 88 build on this. Every story leaves the app working. Today's sidebar keeps running inside the new shell until Epic 87.

## Stories

- Story 86.1: Sidebar state survives a mode switch
- Story 86.2: One modal-open signal and one text-entry check
- Story 86.3: One shell for Classic pages
- Story 86.4: Shell-owned shortcuts and page context
- Story 86.5: The graph stays current after a create
- Story 86.6: One action to leave Graph mode
- Story 86.7: Graph mode inside the same shell
- Story 86.8: Graph code stays out of the startup bundle
- Story 86.9: One way out of Graph mode
- Story 86.10: Escape in Graph mode respects open dialogs

## Requirements & Constraints

- A mode switch keeps the chrome mounted and the sidebar unmoved. The AI chat draft survives the switch, and the URL keeps the Classic location.
- Shell-less routes (`/welcome`, `/onboarding/*`, `/oauth/callback`) take precedence over a stored Graph mode.
- Errors offer a way out. Graph libraries stay out of the startup bundle.
- Accessibility targets: NFR-A1, NFR-A2 and NFR-A4.
- New keys, in en and fr: `graph.loadError`, `graph.backToClassic`, `shell.railLoadError`, `shell.railRetry`.
- No new IPC. The e2e suite must pass unchanged.

## Technical Decisions

**Shell and routes (AD-101, AD-102)**

- `layout/AppRoutes.tsx` defines the shell-less routes plus one pathless layout route, with element `layout/AppShell.tsx`.
- The onboarding gate (`/` and `/dashboard` redirect to `/welcome`) is evaluated in `AppRoutes`, before the shell mounts.
- `AppRoutes` registers the router `navigate` and a pathname getter with `viewModeSlice`, once.
- `AppShell` mounts each of these once:
  - top bar
  - sidebar frame and footer
  - `<main id="shell-main" tabIndex={-1}>`, unpadded (the Classic slot wrapper carries `p-4`)
  - AI chat panel
  - drawer
  - feedback widget
  - update notification
  - add-contact and add-company modals
  - palette
  - one `TooltipProvider` (`delayDuration` 300)
- `Toaster` and the confirmation modal stay in `App.tsx`.
- Delete `AppLayout` and `GraphLayout`; do not wrap them.
- Pages render no layout and no `<main>`.
- Nothing is set on `<body>`. The slot carries `data-slot-mode`.
- Only the slot branches on `viewMode`: Classic renders `<Outlet />`, Graph renders `React.lazy(GraphModeCanvas)`.
- `AppShell` composes only; it holds no feature logic.

**Import direction (AD-103)**

- An ESLint `no-restricted-imports` entry bans `pages/`, `graph-mode/`, `components/` and `stores/` from importing `layout/`.
- `layout/railRegistry.ts` maps each view mode to a no-prop component, passed to the frame as `children`.
  - `classic`: a static import. It may be a no-prop adapter around today's `Sidebar`.
  - `graph`: `React.lazy`, with no static sigma, graphology or `RelationshipGraph` import.

**Sidebar state (AD-104, AD-106; the Epic 86 subset)**

- New slice `stores/ui/navRailSlice.ts`. `sidebarSlice` keeps the right-hand panels.
  - It persists `sidebarMode` (`rail` | `pinned`); `togglePinned` is the only writer.
  - It exports `NAV_PIN_MIN_WIDTH` (1024) and `NAV_DEFAULT_PINNED_MIN_WIDTH` (1400), which no other file hardcodes.
  - The default is `pinned` and is never written. Story 87.7 adds the width-based default.
- `selectNavRailState` (`stores/ui/selectors.ts`) returns the exact `data-state` strings.
- The Menu button (`sidebar-toggle-btn`) calls `togglePinned`.
- `stores/ui/persistedPref.ts`:
  - `readPref(name, schema, fallback)` reads synchronously and validates with Zod. `fallback` may be a function.
  - `writePref(name, value)` stores raw strings, not JSON.
  - Both add the `personalflow:` prefix and swallow storage errors.
- Migrate the legacy `personalflow:sidebarCollapsed` once:
  - `true` maps to `rail`, `false` to `pinned`.
  - Write the new key first, then remove the old one.
  - An absent or invalid value writes nothing.
- Ship that migration in the same change that deletes `useSidebar`, its `hooks/index.ts` and `hooks/app/index.ts` exports, and the `density` prop.
- `getSidebarVariant` and `contextVariant` are deleted along with `AppLayout`.

**Modal signal and shortcuts (AD-107, AD-115)**

- `modalSlice` adds `commandPaletteOpen`, `setCommandPaletteOpen(boolean)`, `toggleCommandPalette()`, `modalCount` and `layerCount`. `useCommandPalette` loses its local state.
- `selectModalOpen` (`modalCount > 0 || commandPaletteOpen`) is the only modal check. Never query `aria-modal`.
- These call `useModalPresence(open)`:
  - the shadcn `Dialog` and `AlertDialog` wrappers
  - `ui/ConfirmationModal`
  - `UndoConfirmationDialog`
  - `ConflictResolutionDialog`

  Graph overlays, popovers and menus never call it.

- `useLayerPresence(open)` (`hooks/ui/useLayerPresence.ts`) feeds `layerCount`, exposed through `selectLayerOpen`.
  - `ui/Popover.tsx` and `ui/shadcn/dropdown-menu.tsx` call it. Tooltips never do.
  - `selectModalOpen` ignores `layerCount`.
  - Counters drop on unmount and never go below 0.
- `hooks/ui/isTextEntryTarget.ts` matches the target or an ancestor against this selector list:

  ```text
  input, textarea, [contenteditable="true"], [role="textbox"], [role="combobox"], select, .ProseMirror
  ```

  It replaces `isEditableTarget`, which is deleted.

- `useShellShortcuts`:
  - One `window` keydown listener, bubble phase, mounted by `AppShell`.
  - ⌘K and ⌘⇧A (Ctrl elsewhere) fire from any target.
  - It skips events that are already `defaultPrevented`.
  - The listeners in `useAiChatShortcut` and `useCommandPalette` are removed.
  - Only ⌘B (Epic 87) is guarded against text entry and modals.
  - No Electron menu accelerators.
- Content calls `preventDefault()` only when it consumed the key. Never rely on listener order.
- **Graph Escape:** one `window` capture-phase handler owned by `KnowledgeGraphView`, so it runs on the Graph-mode canvas and on Classic `/network`.
  - It replaces the `SigmaGraphCanvas` isolation exit, the `useFocusCamera` handler, the `useGraphModeKeyboard` Escape branch and the overlays' own handlers.
  - New APIs: `onEscapeOverlays: () => boolean` (true only when it closed the search overlay) and `SigmaCameraControls.clearIsolation(): boolean`.
  - It does nothing when any of these holds:
    - `selectModalOpen` is true.
    - A `[data-radix-popper-content-wrapper]` without `[role="tooltip"]` is present.
    - The target is inside `[data-shell-popover]`, `[role="menu"]`, `[data-graph-disclosure]` or `[role="dialog"]:not([data-graph-overlay])`.
  - If the search overlay is open, Escape closes only that. Otherwise one press clears isolation, the focus camera and node detail.
  - It calls `preventDefault()` only when it cleared something.
  - Both overlays carry `data-graph-overlay`. The hidden-count chip carries `data-graph-disclosure`.
  - `EntityContextMenu` gains `role="menu"` and `menuitem` items, focuses on open and restores focus on Escape.
  - Escape precedence: modal, then popover or menu, then slot content, then sidebar collapse.

**Refresh, sizing and boundaries (AD-108, AD-109, AD-110)**

- Post-create only closes the modal.
- The graph canvas subscribes to `kg:change`. It refetches its seed, keeps the camera and any selection that still exists, and unsubscribes on unmount.
- Delete:
  - `graphRefreshTrigger` and `triggerGraphRefresh`
  - the `dataService` re-create in `handleContactCreated`
  - the body-class effect and the `layout.css` `margin-right` rules
- The graph `ResizeObserver` calls `scheduleRefresh()`, never `resetView`.
- `layout/SlotBoundary.tsx`:
  - It provides `Suspense` plus an error boundary.
  - It resets on pathname or `viewMode` change.
  - Its fallbacks are `h-full`.
- Go home calls `navigateClassic('/')`, never `window.location.href`. In Graph mode Back to Classic is offered too.
- The graph load-error UI lives in `graph-mode/`.
- Rail content has its own `Suspense` (empty, rail width) and error boundary inside `<nav>`. Retry remounts the content, and Graph mode adds Back to Classic.

**Context and focus (AD-112, AD-113)**

- `hooks/ui/useShellContext.ts` returns `currentPage`, `selectedEntityId` and `activeNavRoute`.
  - It reads them from `viewMode`, from `utils/routeMetadata` on the pathname, and from the graph slice's selected node.
  - In Graph mode `currentPage` is `graph`, with no pathname entity.
- `aria-current` comes only from `activeNavRoute`, matched by segment.
- Rail and toggle navigation never move focus.
- When the palette navigates, `onCloseAutoFocus` calls `preventDefault()` and focuses `#shell-main`. Escape returns focus to the trigger.

**Leaving Graph mode (AD-116)**

- `navigateClassic(path?)` in `viewModeSlice`:
  - It sets Classic mode and closes the search overlay and node detail.
  - It navigates through the registered router. With no path, it stays on the current URL.
  - It resets the page index only when leaving Graph mode: a `/contacts` path resets contacts, `/companies` resets companies, and any other path resets both.
- `switchToClassic` is not exported to components. `switchToGraph()` takes no argument and does not navigate. `lastClassicRoute` is deleted.
- Callers:
  - the view-mode toggle
  - the palette
  - the footer Settings item
  - the node detail overlay
  - `useGraphShellNavigation` and `useGraphNavigation`
  - Go home and Back to Classic
  - `OAuthCallback`, via `navigateClassic('/settings')`
  - onboarding completion
- ESLint bans `useNavigate` in `graph-mode/`, `components/CommandPalette/`, `components/RelationshipGraph/` and `hooks/domain/useGraphNavigation.ts`. The spine also lists `components/sidebar/`, which Story 86.9 omits; confirm when building that story.

**Bundle check (86.8)**

- `electron.vite.config.js` enables `build.manifest`, and a `generateBundle` hook writes a chunk-to-module map.
- A post-build script fails if the entry chunk's static closure reaches any of:
  - `vendor-graph`
  - `node_modules/sigma`
  - `node_modules/graphology`
  - `components/RelationshipGraph`
- It runs in the `Build` job of `optimized-unified-ci-cd.yml`, after `build:electron`.
- ESLint bans the graph hooks from the `hooks/domain/index.ts` and `hooks/index.ts` barrels.

**Project rules**

- Import from `react-router-dom` v7.
- Use `useTranslation()` keys with en/fr parity and `_one`/`_other` plurals.
- Use camelCase and stable React keys.
- Add a `DialogDescription` to every dialog and an `aria-label` to every icon-only button.
- Test ids are kebab-case, with state in `data-state`.
- Stay within the `check:components` limits.
- Keep diff coverage at or above 80%.
- Run typecheck, lint and the affected tests before you report done.

## Cross-Story Dependencies

- Stories land in order, 86.1 → 86.10.
- ⌘K stays in `useCommandPalette` until 86.4.
- Until 86.7, `GraphLayout` keeps its early return and also mounts the 86.4 listener.
- 86.5 ships the `kg:change` subscription together with the re-create removal.
- `navigateClassic`: 86.6 adds it, 86.7 wires the OAuth, onboarding and error callers, and 86.9 wires the rest, adds the lint rule and a pagination regression test.
- 86.8 passes on 86.7's tree.

Later stories:

| Story | Adds                                                                                 |
| ----- | ------------------------------------------------------------------------------------ |
| 87.5  | LinkedIn column (first `useLayerPresence` consumer, `enhancementSidebarOpen` writer) |
| 87.6  | Controller and narrow rule                                                           |
| 87.7  | Width default                                                                        |
| 87.8  | ⌘B                                                                                   |
| 87.9  | Top-bar pill                                                                         |
| 88.3  | `data-shell-popover`                                                                 |
