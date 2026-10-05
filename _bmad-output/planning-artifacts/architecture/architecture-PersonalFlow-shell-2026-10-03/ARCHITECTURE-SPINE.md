---
name: PersonalFLOW Shell
type: architecture-spine
purpose: build-substrate
altitude: feature
paradigm: single application shell (layout route) with a mode-switched content slot, store-owned UI state
scope: Renderer application shell — AppShell above the Classic/Graph switch, sidebar state ownership, shell preference persistence, shell-owned cross-cutting behaviour
status: final
created: 2026-10-03
updated: 2026-10-04
binds:
  - EXPERIENCE.md › Foundation › Architecture constraint (one AppShell)
  - EXPERIENCE.md › Foundation › State owner
  - EXPERIENCE.md › Component Patterns › Sidebar state machine
  - EXPERIENCE.md › Component Patterns › Components › view-mode toggle, tooltip, graph-rail
  - EXPERIENCE.md › Component Patterns › Shell status region
  - EXPERIENCE.md › Component Patterns › Test hooks
  - EXPERIENCE.md › State Patterns › Contact detail + LinkedIn column, First run after upgrade
  - EXPERIENCE.md › Interaction Primitives › Keyboard, ⌘B predicate
  - EXPERIENCE.md › Responsive & Platform
  - parent AD-3, AD-4, AD-5, AD-16, AD-20
sources:
  - _bmad-output/planning-artifacts/architecture.md
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-10-02/EXPERIENCE.md
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-10-02/DESIGN.md
  - src/renderer/src/layout/AppRoutes.tsx
  - src/renderer/src/layout/AppLayout.tsx
  - src/renderer/src/graph-mode/GraphLayout.tsx
  - src/renderer/src/graph-mode/hooks/useGraphModeKeyboard.ts
  - src/renderer/src/stores/uiStore.ts
  - src/renderer/src/stores/ui/viewModeSlice.ts
  - src/renderer/src/stores/ui/modalSlice.ts
  - src/renderer/src/stores/ui/sidebarSlice.ts
  - src/renderer/src/hooks/ui/useCommandPalette.ts
  - src/renderer/CLAUDE.md
  - package.json
  - reviews/
companions:
  - shell-explainer.html
---

# Architecture Spine — PersonalFLOW Shell

Feature-altitude spine under the initiative spine `_bmad-output/planning-artifacts/architecture.md`. It fixes only what the shell epics could build incompatibly. Shell decisions are numbered from **AD-101** so they never collide with the parent's `AD-n`.

**Precedence:** where this spine and `EXPERIENCE.md` disagree, `EXPERIENCE.md` wins. Five user decisions override it: one `AppShell` as a layout route (AD-101); shell-less routes (welcome, onboarding, OAuth callback) take precedence over a stored Graph mode, and Graph mode renders inside the routed shell instead of bypassing the router (AD-102); sidebar state in `navRailSlice` with `useSidebar` deleted (AD-104); both shell preferences, including `expandOnHover`, in renderer `localStorage` (AD-106); navigating to a shell route from Graph mode exits Graph mode (AD-116). Review resolutions also supersede four EXPERIENCE details: `data-sidebar-transitioning` sits on the sidebar root, not the `AppShell` root (AD-104); the modal clause of the ⌘B predicate reads `selectModalOpen` instead of querying the DOM (AD-115); `isTextEntryTarget` replaces the graph hook's `isEditableTarget` instead of wrapping it (AD-107); the view-mode toggle and the Graph-mode Settings item leave Graph mode through `navigateClassic` and no route is captured by `switchToGraph` (AD-116). Two later resolutions (2026-10-04) also supersede EXPERIENCE details: graph `Esc` is one handler owned by `KnowledgeGraphView` on every graph host, and `useGraphModeKeyboard` has no `Escape` branch (AD-107); background activity is read from `activitySlice`, fed by `useActivitySync`, not from `useActivityCenter` (AD-118). EXPERIENCE.md was aligned to match on 2026-10-03.

## Design Paradigm

**Single application shell with a mode-switched content slot.** One `AppShell` component is the element of a pathless layout route. It mounts the chrome, the one `<main>` landmark and every cross-cutting behaviour once; a single content slot inside `<main>` renders either the routed Classic page or the lazily loaded Graph canvas. UI state lives in `uiStore` slices; components call intent actions and read selectors, and one controller hook commits derived sidebar state.

| Layer            | Lives in                                         | May depend on                         |
| ---------------- | ------------------------------------------------ | ------------------------------------- |
| App root         | `App.tsx`                                        | `Toaster`, the global confirmation modal, `AppRoutes` |
| Shell            | `src/renderer/src/layout/`                       | shell parts, stores, lazy content entry points |
| Shell parts      | `components/sidebar/`, `components/TopBar/`, `components/activity/` | stores, `ui/`, hooks      |
| Slot content     | `pages/`, `graph-mode/`                          | stores, `ui/`, hooks, `ipc/`; never `layout/` |
| UI state         | `stores/ui/`                                     | nothing in the layers above           |

```mermaid
graph TD
  Router[HashRouter in main.tsx] --> App[App.tsx: Toaster, confirmation modal]
  App --> Routes[AppRoutes]
  Routes --> Shellless[Shell-less routes: welcome, onboarding, oauth callback]
  Routes --> Shell[AppShell: pathless layout route]
  Shell --> Parts[Shell parts: TopBar, sidebar frame, footer, status region]
  Shell --> Globals[Globals: TooltipProvider, add modals, command palette, AI chat panel, drawer, feedback widget, update notification]
  Shell --> Ctl[useNavRailController and the one keydown listener]
  Shell --> Main[main landmark]
  Main --> Slot{Content slot: Suspense and error boundary}
  Slot -->|classic| Outlet[Outlet: routed page]
  Slot -->|graph| Canvas[GraphModeCanvas via React.lazy]
  Parts --> Store[(uiStore slices)]
  Globals --> Store
  Ctl --> Store
  Outlet --> Store
  Canvas --> Store
```

## Inherited Invariants

| Inherited | From parent | Binds here |
| --------- | ----------- | ---------- |
| AD-3 Renderer is unprivileged | `architecture.md` | Shell preferences need no privilege, so they stay in the renderer (AD-106) |
| AD-4 IPC is factory-registered, Zod-validated, allowlisted | `architecture.md` | The shell adds no IPC channel |
| AD-5 camelCase in React | `architecture.md` | Slice fields, storage keys, test ids |
| AD-16 Mutations broadcast graph change | `architecture.md` | Views refresh from `kg:change`; the shell never refreshes them, and the graph canvas subscribes to it (AD-108) |
| AD-20 Architecture boundaries are CI-gated | `architecture.md` | `check:components` gates shell file sizes in CI. `check:circular` is not run in CI today, so it gates nothing here; AD-103's import direction is enforced by an ESLint `no-restricted-imports` entry added with this feature |
| i18n, stable keys, a11y checklist | `src/renderer/CLAUDE.md` | Every shell string and control |

## Invariants & Rules

### AD-101 — One AppShell, mounted as a layout route

- **Binds:** `App.tsx`, `AppRoutes`, `AppLayout`, `GraphLayout`, `TooltipProvider`, every page route
- **Prevents:** two layout trees that each mount their own top bar, sidebar, modals, palette and shortcuts and remount on every mode switch, and graph code in the startup bundle
- **Rule:** `AppShell` is the `element` of one pathless layout route that wraps every shell route. It is the only component that renders the top bar, the sidebar frame and footer, the single `<main id="shell-main">` (tabindex -1) around the content slot, the AI chat panel, the contextual drawer, the feedback widget, the update notification, the global add-contact and add-company modals, the command palette and the shell-hoisted `TooltipProvider` (`delayDuration` 300); shell parts render no provider. The drawer, feedback widget and update notification now exist in both modes. The command-palette trigger moves from the content area into the top bar as the command pill. `Toaster` and the global confirmation modal stay in `App.tsx` above the routes, so shell-less routes keep them. `<main>` has no padding; padding and scrolling belong to slot content. Pages and the graph canvas render no `<main>`. No page or route element renders a layout. `AppLayout` and `GraphLayout` are deleted, not wrapped. Nothing sets route classes on `<body>`; the slot carries `data-slot-mode` (`classic` or `graph`). The graph canvas and the graph rail controls load with `React.lazy`, so sigma and graphology stay out of the startup bundle.

### AD-102 — The view-mode branch lives inside the shell's content slot

- **Binds:** `AppRoutes`, `viewModeSlice`, onboarding gate, `OAuthCallback`
- **Prevents:** Graph mode bypassing the router (and with it the onboarding gate and shell-less routes), or a second branch point appearing elsewhere
- **Rule:** The layout branch on `viewMode` exists only in the shell's content slot, which renders `<Outlet />` in Classic mode and the graph canvas in Graph mode; other readers read `viewMode` but never branch the layout tree. Shell-less routes (`/welcome`, `/onboarding/*`, `/oauth/callback`) render outside `AppShell` in both modes and take precedence over view mode. This is a user decision (2026-10-03): today a stored Graph mode skips the OAuth callback and the onboarding gate, and this rule ends that. The onboarding gate applies to `/` and `/dashboard` only, unchanged: they redirect to `/welcome` while onboarding is incomplete, and other shell routes render regardless. The gate and the app loading state are evaluated in `AppRoutes` before the layout route's element renders, so `AppShell` and its chrome never mount for a redirect. In Graph mode the URL holds the Classic location and the routed page is unmounted; `lastClassicRoute` is removed (AD-116).

### AD-103 — Content never imports the shell; rail content comes from one registry

- **Binds:** `layout/`, `pages/`, `graph-mode/`, `components/sidebar/`, `eslint.config.js`
- **Prevents:** import cycles, content injecting itself into the chrome by portal, context or prop drilling, and two owners of the rail's roving focus
- **Rule:** Dependencies point from the shell to content, never back. `pages/`, `graph-mode/`, `components/` and `stores/` do not import from `layout/`; this is enforced by an ESLint `no-restricted-imports` entry added with this feature. The rail's mode-specific content comes from one registry, `layout/railRegistry.ts`: `Record<ViewMode, component taking no props>`: `classic` → the statically imported navigation groups, `graph` → the `React.lazy` graph view-mode controls. Rail content reads the store, renders the same DOM in every sidebar state, and toggles labels and extras through the root `data-state`. `AppShell` passes it to the sidebar frame as `children`; `components/sidebar/` never imports `layout/`. The frame owns the roving-focus set through `data-rail-item`, which marks only nav items, the Settings item, and the checked radio of a rail `radiogroup` (the marker moves with the selection); the pin and the status row never carry it and keep their own Tab stops. A `role="radiogroup"` is one stop that handles its own arrows: the frame never writes `tabindex` inside it and ignores arrow keydowns that are `defaultPrevented`. Graph rail controls live in `graph-mode/`; `components/sidebar/GraphSidebar.tsx` is deleted. The `graph` entry does not statically import sigma, graphology or `RelationshipGraph`. Content contributes to the chrome only through the registry and store state.

```mermaid
graph LR
  Layout[layout/ AppShell] --> Sidebar[components/sidebar]
  Layout --> TopBar[components/TopBar]
  Layout --> Activity[components/activity]
  Layout --> Pages[pages/]
  Layout -->|React.lazy via railRegistry and slot| Graph[graph-mode/]
  Sidebar --> Stores[stores/ui]
  TopBar --> Stores
  Activity --> Stores
  Pages --> Stores
  Graph --> Stores
  Layout --> Stores
```

### AD-104 — Sidebar state has one owner and one derived state

- **Binds:** Menu button, pin, `⌘B`, hot-zone, Settings toggle, graph rail, first-run hint, `useSidebar`, the `AppLayout` density prop
- **Prevents:** a second source of truth (hook-local state, context, props), components each deriving `rail` / `hover-expanded` / `pinned` their own way, and a selector string that differs from the `data-state` string
- **Rule:** Sidebar state lives in a new `uiStore` slice, `navRailSlice`. Persisted: `sidebarMode` (`rail` or `pinned`, always resolved), `expandOnHover` and `railHintSeen` (AD-117). Facts, recorded by intents: `pointerInside`, `focusInside`, `holdCount`. Committed by the controller only (AD-105): `hoverExpanded`, `focusLatch`, `transitioning`. `viewportNarrow` and `viewportCompact` are initialised synchronously as `window.innerWidth < NAV_PIN_MIN_WIDTH` and `window.innerWidth < NAV_DEFAULT_PINNED_MIN_WIDTH`, and updated only by `viewportResized(width)`, called from the controller's single `resize` listener. `NAV_PIN_MIN_WIDTH` (1024) and `NAV_DEFAULT_PINNED_MIN_WIDTH` (1400) are exported from `navRailSlice.ts`; shell code reads these breakpoints only from them. One exported selector, `selectNavRailState` in `stores/ui/selectors.ts`, returns exactly `'rail' | 'hover-expanded' | 'pinned'`, the same strings as `data-state` on the sidebar root; nothing maps it. Formula: `pinned` if `sidebarMode === 'pinned' && !viewportNarrow && !(enhancementSidebarOpen && viewportCompact)`; else `hover-expanded` if `hoverExpanded || focusLatch`; else `rail`. A narrow viewport never rewrites `sidebarMode`: the stored `pinned` is kept and applies again once the width is at least `NAV_PIN_MIN_WIDTH`. `sidebarMode` changes only through `togglePinned`. `transitioning` is exposed as `data-sidebar-transitioning` on the sidebar root. The pin and the Menu button read only `selectPinPressed` (`selectNavRailState === 'pinned'`) and `selectPinAvailable` (`!viewportNarrow`) for `aria-pressed`, `aria-disabled` and the too-narrow tooltip. No component reads the raw fields to decide layout or holds sidebar state locally. `useSidebar` is deleted with its barrel exports (`hooks/index.ts`, `hooks/app/index.ts`) and `AppLayout.test.tsx`; the `density` and `contextVariant` props, `getSidebarVariant` in `utils/routeMetadata`, and the `sidebar--*` variant and density classes are removed.

### AD-105 — Components call intents; one controller commits, times and guards

- **Binds:** rail, flyout, hot-zone, pin, Menu button, activity popover, contact-detail LinkedIn column
- **Prevents:** several components each running their own 150ms and 300ms timers and racing each other, and an intent committing state behind the controller's guards
- **Rule:** Shell parts call slice intent actions that record facts only, in every state including `pinned`: `pointerEntered`, `pointerLeft`, `focusEntered(fromOutside, focusVisible)`, `focusLeft`, `escapePressed`, `togglePinned`, `holdOpen`, `releaseHold`. Intents never set `hoverExpanded`, `focusLatch` or `transitioning`. A single controller hook, `useNavRailController`, mounted by `AppShell`, is the only caller of the commit actions `commitHoverExpanded`, `commitFocusLatch` and `commitTransitioning`, and owns every sidebar-state timer (150ms enter, 300ms leave) and the single `resize` listener. Guards, re-checked when a timer fires: narrow viewport (`togglePinned` is a no-op that announces `sidebar.pinTooNarrow`, and `selectNavRailState` does not apply `pinned`; the controller commits nothing for this guard); `expandOnHover` off; modal open (`selectModalOpen`, AD-115); activity-popover hold (`holdCount > 0`); contact-detail LinkedIn column priority (the column open on a `/contacts/:id` route while `viewportCompact` is true blocks pointer and hot-zone expansion, never focus expansion; the selector also withholds `pinned` then, decision 2026-10-04); flag from AD-115). Hovering the Menu button never opens the flyout. On unpin the controller commits `hoverExpanded = pointerInside` and `focusLatch = focusInside && document.activeElement?.matches(':focus-visible')` in the same tick, so unpin never snaps the panel shut under the pointer. `AppShell` creates the sidebar root ref and passes it to both the sidebar frame and `useNavRailController`; the controller attaches `transitionstart` and `transitionend` to that element and commits `transitioning` only when `event.target === ref.current && event.propertyName === 'width'`. `components/activity/ActivityPopover` wraps the status-row trigger passed as `children` and is the only caller of `holdOpen` and `releaseHold`, from `onOpenChange` and an unmount cleanup; the hold is a counter. The sidebar frame has one `focusin` handler that computes the `focusEntered` payload; a `relatedTarget` inside `[data-shell-popover]` counts as inside, so popover focus return never arms `focusLatch`. The frame's `focusout` handler likewise treats a `relatedTarget` inside `[data-shell-popover]` as inside and reports no `focusLeft`; `ActivityPopover` calls `focusLeft` when focus leaves its content for a target outside the sidebar. Parts never call `setTimeout` for sidebar state. Status-region and first-run-hint timers are not sidebar-state timers (AD-111, AD-117).

### AD-106 — UI preferences persist through one renderer-local helper

- **Binds:** `navRailSlice`, Settings page toggle, first-run hint (AD-117), new per-device UI preferences
- **Prevents:** new components touching `localStorage` directly, a split between localStorage and main-process settings, a first-paint flash while a preference loads, and a default frozen into storage on first run
- **Rule:** Shell preferences and every new per-device UI preference are read and written only inside `stores/ui/` through one helper in `stores/ui/persistedPref.ts`: `readPref(name, schema, fallback)` and `writePref(name, value)`. `name` is the camelCase part; the helper adds the `personalflow:` prefix. Read is synchronous at slice initialisation and validated by the Zod `schema` exported from the owning slice; on failure the fallback applies. `fallback` may be a function (the width-based `sidebarMode` default: above `NAV_DEFAULT_PINNED_MIN_WIDTH` `pinned`, else `rail`). Values are stored as raw strings, not JSON: enums as the literal (`rail`, `pinned`), booleans as `true` or `false`. A default is never written: the width-based `sidebarMode` default is recomputed each launch until the user toggles the pin. Write-through happens in the slice action; storage errors are swallowed. No IPC channel and no main-process setting. The legacy `personalflow:sidebarCollapsed` key is migrated once in the slice initialiser: the mapped value (`true` → `rail`, `false` → `pinned`) is written to `personalflow:sidebarMode` before the legacy key is removed. The migration ships in the same change that deletes `useSidebar`, the only other reader of the legacy key. The Settings page reads `expandOnHover` with `selectExpandOnHover`, writes it with `setExpandOnHover(boolean)` and holds no local copy. This overrides the UX spine's earlier settings-store wording for `expandOnHover`: it is a renderer-local preference so it reads before first paint. Existing direct `localStorage` writers are grandfathered (Deferred).

### AD-107 — Global shortcuts are registered once, by the shell

- **Binds:** `⌘K`, `⌘⇧A`, `⌘B`, `Esc` handling for the sidebar, `useGraphModeKeyboard`, `KnowledgeGraphView` and its hosts (Graph-mode canvas, `/network` page), `useCommandPalette`, `useAiChatShortcut`
- **Prevents:** duplicate listeners per layout, content and shell both handling the same key, ordering that depends on listener registration order, the graph `Esc` handler swallowing the sidebar `Esc`, and a text-entry guard that disables `⌘K` and `⌘⇧A` while typing
- **Rule:** The shell registers ONE `window` `keydown` listener, bubble phase, in `AppShell`; every global shortcut goes through it and it ignores events with `defaultPrevented`. Only `⌘B` applies the text-entry guard, together with the rest of the EXPERIENCE ⌘B predicate, and it is ignored while `selectModalOpen` is true (AD-115); `⌘K` and `⌘⇧A` fire from any target. Ordering never relies on listener registration order: content key handlers attach to an element inside the slot (or to `window` in the capture phase) and call `preventDefault()` only when they actually consumed the key; shell panels follow the same rule on their own element. All graph `Escape` handling becomes one `window` capture-phase handler owned by `KnowledgeGraphView` in `components/RelationshipGraph/`, so it runs on every host of the graph (the Graph-mode canvas and the Classic `/network` page). It replaces the separate listeners of the `SigmaGraphCanvas` isolation exit and `useFocusCamera`, the `Escape` branch of `useGraphModeKeyboard`, and the local `Escape` handlers of `GraphSearchOverlay` and `NodeDetailOverlay`. Graph mode passes `onEscapeOverlays: () => boolean` as a prop (true when it closed an overlay); `SigmaCameraControls` gains `clearIsolation(): boolean`. Order within one press: while the graph search overlay is open, `Escape` closes only it; otherwise one press clears isolation, the focus camera and the node detail. The handler returns without acting while `selectModalOpen` is true, while a Radix layer is open (`[data-radix-popper-content-wrapper]` present), or when the target is inside `[data-shell-popover]`, `[role="menu"]`, `[data-graph-disclosure]` (the hidden-count chip keeps its own `Escape`) or a `[role="dialog"]:not([data-graph-overlay])`; `GraphSearchOverlay` and `NodeDetailOverlay` carry `data-graph-overlay`. It calls `preventDefault()` once, only when it cleared something; the old unconditional `preventDefault()` is removed. `Esc` precedence: open modal, then open popover or menu (Radix layers handle their own), then slot content, then sidebar collapse (`escapePressed`). No shell part registers its own `Esc` handler. `isTextEntryTarget(target: EventTarget | null): boolean` is one predicate in `hooks/ui/isTextEntryTarget.ts` using the selector list of the EXPERIENCE ⌘B predicate; it imports nothing from `graph-mode/` and replaces the graph hook's `isEditableTarget`, so no second predicate survives. Command-palette open state is `commandPaletteOpen` in `modalSlice` with `setCommandPaletteOpen(boolean)` and `toggleCommandPalette()`; the local state and listener in `useCommandPalette` are deleted, and the top-bar pill and the shortcut call the slice action. No shell shortcut is an Electron menu accelerator.

### AD-108 — The shell owns global create flows and never refreshes views

- **Binds:** global add-contact and add-company modals, graph refresh, graph canvas, `graphRefreshTrigger`
- **Prevents:** mode-specific create paths (today the graph layout re-creates the contact through `dataService` after the form already created it), and a graph left stale once that re-create is gone
- **Rule:** The shell mounts each global modal once. Its post-create callback only closes the modal. Views refresh from `kg:change` (parent AD-16). The shell does not call `dataService` to create, and does not call `triggerGraphRefresh`. The graph canvas subscribes to `kg:change` and refetches its seed as part of this feature; today `graphRefreshTrigger` has no reader, so without that subscription removing the re-create leaves the graph stale. `graphRefreshTrigger` and `triggerGraphRefresh` are deleted.

### AD-109 — Content measures its own container

- **Binds:** graph canvas, virtualised tables, contact-detail LinkedIn column, `layout.css`, any width-dependent content
- **Prevents:** content subscribing to sidebar state to guess its width, the shell broadcasting resize events, and body classes or content margins transitioning under the push
- **Rule:** The push transition changes only the sidebar's width. Content that depends on its width observes its own container with `ResizeObserver`. The graph canvas's observer callback calls `scheduleRefresh()` (sigma's refresh already resizes) and never `resetView`; the camera is preserved, though apparent zoom rescales while the canvas is narrower than it is tall. The shell emits no resize event and exposes no width to content. Content may read `data-sidebar-transitioning` (AD-104) only to suspend expensive work during the push, never to compute width. The shell sets no `document.body` classes; the contact-detail page owns its LinkedIn column in flow, and the body-class effect and the `layout.css` `margin-right` rules are deleted.

### AD-110 — The slot is an error and loading boundary

- **Binds:** content slot, lazy-loaded pages, lazy-loaded graph canvas, per-route error boundaries
- **Prevents:** a content failure or lazy load blanking the chrome, a slot error that survives navigation, and fallbacks that overflow the slot
- **Rule:** `AppShell` wraps the slot in its own `Suspense` and error boundary (`layout/SlotBoundary.tsx`). A slot error or pending load renders inside the slot; the chrome stays mounted and interactive, including the view-mode toggle. The slot boundary resets on pathname change and on view-mode change. Per-route boundaries stay for route naming; their fallbacks fill the slot (`h-full`), never the screen. The graph load-error UI with its Back to Classic action (`navigateClassic`, AD-116) is rendered by `graph-mode/`; the shell boundary renders only the generic slot error. Go-home calls `navigateClassic('/')`, never `window.location.href`; in Graph mode the generic slot error also offers `graph.backToClassic`, which calls `navigateClassic()`. `AppShell` also wraps the rail content in its own `Suspense` (empty fallback at the rail width) and error boundary, so a rail-content load or failure never unmounts the sidebar frame.

### AD-111 — One live region in the chrome; announcements go through the store

- **Binds:** chrome announcements: activity status, offline status, pin, unpin and too-narrow announcements, `OfflineIndicator`, `ActivitySection`
- **Prevents:** several `aria-live` regions in the chrome talking over each other, and announcement timers spread across components
- **Rule:** Scope is the chrome, everything outside the content slot: top bar, sidebar frame, rail content, footer, shell popovers. The sidebar footer renders exactly one always-mounted visually hidden `role="status"` region with `aria-atomic`, in both modes. Announcements go through one store action, `announce(key, params)`, in `stores/ui/statusSlice.ts`; `key` is fully qualified (`namespace.key`) and plural selection uses `params.count`. Slice state is `announcement` (id, key, params) or null. The status-region component owns the 1s coalesce and the 3s clear and is the only place that translates. Pin, unpin and too-narrow are announced inside `togglePinned` and nowhere else; activity and connectivity transitions are detected by one hook, `useShellAnnouncements`, mounted once by `AppShell`. No other chrome element carries `aria-live` or `role="status"`: `OfflineIndicator` and `ActivitySection` lose theirs, and the shell's slot fallback spinner carries none. Slot content, the AI chat panel and dialogs are out of scope.

### AD-112 — The shell derives page context; content does not pass it up

- **Binds:** AI chat panel `currentPage` and selected entity, contextual drawer entity type, sidebar active item
- **Prevents:** each layout computing context its own way, and a stale pathname entity leaking into Graph mode
- **Rule:** One hook, `useShellContext()` in `hooks/ui/useShellContext.ts`, returns `currentPage`, `selectedEntityId` and `activeNavRoute`, derived by the shell from `viewMode`, the pathname through `utils/routeMetadata`, and the graph slice's selected node. `viewMode` wins over the pathname: in Graph mode `currentPage` is `graph` and no pathname-derived entity reaches the AI chat panel or the contextual drawer. Nav items and the Settings item derive `aria-current` only from `activeNavRoute`, never from the pathname. Content never passes page context to the chrome.

### AD-113 — The shell moves focus only after command-palette navigation

- **Binds:** command palette navigation, rail navigation, view-mode toggle, the shell `<main>` landmark
- **Prevents:** each page managing post-navigation focus, and a shell focus move that collapses the rail latch or breaks radiogroup roving
- **Rule:** Rail and view-mode-toggle navigation never move focus; focus stays on the activating control. After navigation triggered from the command palette, focus moves to the slot's main landmark (`#shell-main`): when a palette selection navigates, the palette's `DialogContent` `onCloseAutoFocus` calls `preventDefault()` and focuses `#shell-main`. This is the only post-navigation focus move. The shell renders `<main>` once (AD-101); pages do not render `<main>` and do not move focus on mount.

### AD-114 — Shell colours are CSS custom properties, per palette and mode

- **Binds:** every shell part, `globals.css`, the palette picker, Tailwind `@theme inline` mapping
- **Prevents:** hex literals, `dark:` hex overrides or arbitrary-value colours in shell components that bypass the user-selectable palettes
- **Rule:** Each shell colour token from `DESIGN.md` is one CSS custom property named `--shell-` plus the DESIGN token name (for example `--shell-nav-active-bar`), defined in `globals.css` for every palette in light and dark; the dark value overrides the same name under `.dark` and under each `.dark[data-palette]` block, with no `-dark` suffixed properties. Per-palette values follow DESIGN.md › Colors › Palette derivation (Rule A): surface and text tokens are defined as references to the palette's variables, accent-derived tokens as the recorded hex per palette and mode (such references are definitions in `globals.css`, not reuse by shell code). Existing `--sidebar*` properties are not reused by new shell code. Width tokens follow the same rule (`--shell-rail-width`); no shell component hardcodes a width. Components reference the colours through mapped Tailwind theme utilities declared with `@theme inline` (`--color-shell-` plus the token name), never arbitrary-value syntax or the raw property.

### AD-115 — One modal-open signal, one LinkedIn-column flag

- **Binds:** controller guards (AD-105), `⌘B`, `Esc` handling, shared `Dialog` and `AlertDialog` wrappers in `ui/shadcn/`, shared `Popover` and `DropdownMenu` wrappers, `ui/ConfirmationModal`, global add modals, command palette, contact-detail LinkedIn column
- **Prevents:** the controller and the shortcuts disagreeing about whether a modal is open, DOM queries for `aria-modal`, and the non-modal activity popover being counted
- **Rule:** `selectModalOpen` in `stores/ui/selectors.ts` is the only modal-open check; no code queries the DOM for `aria-modal`. It is true while `modalCount` in `modalSlice` is above zero or `commandPaletteOpen` is true. Every modal primitive (the shared `Dialog` and `AlertDialog` wrappers, `ConfirmationModal`, and through them the global add modals and page dialogs) feeds `modalCount` through one hook, `useModalPresence(open)`, which increments on open and decrements on close or unmount. The hand-rolled full-screen dialogs `UndoConfirmationDialog` and `ConflictResolutionDialog` call `useModalPresence(open)` or move onto the shared `Dialog`. The non-modal graph overlays (`NodeDetailOverlay`, `GraphSearchOverlay`) never feed it. Popovers and menus never feed it. The contact-detail LinkedIn column (decision 2026-10-04; it replaces the LinkedIn tab and the never-mounted `ContactEnhancement` panel) writes its open flag (`enhancementSidebarOpen` in `sidebarSlice`, name kept) to `uiStore` on open, on close and in an unmount cleanup that sets it false; nothing else writes it. The AD-105 guards and the AD-107 `⌘B` predicate read these selectors only. Non-modal layers have their own count, never mixed into `selectModalOpen`: the shared `Popover` and `DropdownMenu` wrappers in `ui/shadcn/` feed `layerCount` in `modalSlice` through `useLayerPresence(open)`, read through `selectLayerOpen`; tooltips never feed it. The LinkedIn column's native profile view (`WebContentsView`, which paints above the DOM) is attached only while the column shows the profile and neither `selectModalOpen` nor `selectLayerOpen` is true; the suggestions review replaces it in the column (decision 2026-10-05, "swap in place"). It detaches without tearing down and re-bounds through its own `ResizeObserver` (AD-109), so the column opening and the rail push need no extra signal.

### AD-116 — One exit from Graph mode

- **Binds:** `viewModeSlice`, view-mode toggle, footer Settings item, command palette, graph rail, graph node detail overlay, graph load-error action, `OAuthCallback`, onboarding completion
- **Prevents:** dead clicks where the URL changes behind a still-rendered canvas, callers pairing `switchToClassic()` with `navigate()` in different orders or skipping the pagination reset, and `lastClassicRoute` disagreeing with the URL
- **Rule:** One store-level action, `navigateClassic(path)`, is the only way to leave Graph mode for a route; omitting `path` stays on the current URL. It sets Classic mode and navigates through the router `navigate` that `AppRoutes` registers with `viewModeSlice` once. It resets the page index only when `viewMode` was `graph`, for the table matching the destination path (`/contacts` prefix → contacts, `/companies` prefix → companies, otherwise both); in Classic mode it never resets pagination. Callers never pair `switchToClassic()` with `navigate()`; `switchToClassic` is not exported to components. `switchToGraph()` takes no argument and does not navigate; `lastClassicRoute` is removed, because the URL holds the Classic location (AD-102). The graph load-error Back to Classic action calls `navigateClassic()` with no path. Navigating to a shell route while in Graph mode exits Graph mode (user decision, 2026-10-03): every navigation to a shell route from a surface reachable in Graph mode (command palette, footer Settings item, graph node detail overlay, graph navigation hooks, `OAuthCallback`, onboarding completion) calls `navigateClassic(path)` in both modes, and a bare router `navigate()` to a shell route is not allowed there. `OAuthCallback` calls `navigateClassic('/settings')`, so a stored Graph mode never lands it on the canvas. An ESLint `no-restricted-imports` entry forbids `useNavigate` in `graph-mode/`, `components/CommandPalette/`, `components/RelationshipGraph/` and `hooks/domain/useGraphNavigation.ts`; the `navigateClassic` implementation in `stores/ui/` is outside all of them.

### AD-117 — The first-run rail hint has one owner

- **Binds:** `components/sidebar/RailHint`, `navRailSlice` (`railHintSeen`, `dismissHint`), `personalflow:railHintSeen`, e2e fixtures
- **Prevents:** several components, or the slice and a component, each owning the hint flag and its timer, and the hint appearing in e2e runs
- **Rule:** One sidebar component, `RailHint`, owns the hint's display: it runs the 8s dismiss timer and anchors to the first `[data-rail-item]`. The flag lives in `navRailSlice` as `railHintSeen`, read and written through the AD-106 helper (`personalflow:railHintSeen`); `dismissHint()` is its only writer, and `RailHint` calls it instead of touching storage. It evaluates the show conditions once, on its first mount after the upgrade; if they fail it calls `dismissHint()` and never shows. `railHintSeen`'s schema maps any present stored value to `true`. It shows only when `railHintSeen` is false, `window.__E2E__` is not true, `selectNavRailState` is `rail`, `expandOnHover` is on and `viewMode` is `classic`, and it dismisses on the first hover-expand, pin, `Esc` or timeout. The e2e fixture sets `window.__E2E__` with an init script before app scripts run; it does not exist in the repo today, and preload never exposes it.

### AD-118 — Background activity has one subscription and one store

- **Binds:** `useActivityCenter`, the activity status row, the activity card, the rail activity dot, `ActivityPopover`, `useShellAnnouncements`, completion toasts
- **Prevents:** each consumer opening its own IPC subscription, duplicate completion toasts, and a dismissal in one view that another view still shows as failed
- **Rule:** Background activity lives in one `uiStore` slice, `activitySlice` (`stores/ui/activitySlice.ts`): the activity list, `dismissedIds` (session-only, never persisted), per-activity stage timestamps and a `loaded` flag set after the first fetch. The activity types (`ActivityItem`, `StageTimestamp`, `NotificationTier`) move there. One hook, `useActivitySync` (`hooks/ui/useActivitySync.ts`), mounted once by `AppShell`, is the only subscriber that feeds the activity list (through `subscribeToActivityProgress`) and the only emitter of activity completion toasts: exactly one toast per `toast`-tier activity that reaches `completed` or `failed`, none for the `silent` and `persistent` tiers, and none for completions while no `AppShell` is mounted. It fetches on every mount and merges by id: an item updated by a progress event after the fetch started is kept, and a terminal status is never replaced by a non-terminal one. Cancel and retry are slice actions that call `activityDirectClient`; retry adds the new activity, puts the retried id in `dismissedIds`, and returns its error so the calling card or popover shows the `activity.retryFailed` toast; dismiss only adds to `dismissedIds`. Consumers read selectors (`selectVisibleActivities`, `selectRunningCount`, `selectFailedCount`, `selectRunningPercent`, `selectStageTimestamps(activityId)`, `selectActivityLoaded`); the counts, percent and announcements exclude `notificationTier === 'silent'` items. `useDuplicateScanProgress` keeps its own read-only progress subscription through `subscribeToActivityProgress`; no other subscriber is added. `useActivityCenter` is replaced by the slice and the sync hook.

## Consistency Conventions

| Concern | Convention |
| ------- | ---------- |
| Naming | Component `AppShell`; slices `navRailSlice` (the existing `sidebarSlice` keeps the right-hand panels) and `statusSlice`; controller hook `useNavRailController`; selectors `selectNavRailState`, `selectPinPressed`, `selectPinAvailable`, `selectModalOpen`, `selectExpandOnHover`; actions `navigateClassic`, `announce`, `dismissHint`; slice `activitySlice` with hook `useActivitySync`; predicate `hooks/ui/isTextEntryTarget.ts`; hooks `useShellContext`, `useShellAnnouncements`, `useModalPresence` |
| Storage keys | `personalflow:sidebarMode`, `personalflow:sidebarExpandOnHover`, `personalflow:railHintSeen`, values as raw strings (AD-106). Existing `viewMode` and `paginationState` keys stay as they are |
| Test hooks | Stable `data-testid` per element, kebab-case; AD-5 does not apply to test ids. State is exposed through `data-state="rail\|hover-expanded\|pinned"` on the sidebar root, never through the id. The nav-link segment is the route's first path segment verbatim (`sidebar-nav-link-recheck-queue`). The root is `sidebar` in both modes. A legacy test id survives one release as a hidden inert child element carrying the old id, the first child of the element that carries the new id; page objects resolve the old id to its parent and read state only from the new root. `graph-sidebar-collapsed` and `graph-sidebar-expanded` are aliases under this rule; other `graph-sidebar-*` ids stay on the graph rail content. The list is owned by `EXPERIENCE.md › Test hooks` |
| Test environment | The first-run hint is suppressed when `window.__E2E__` is true, set by the e2e fixture's init script (AD-117). With no stored preference the default mode is width-based, so tests must not assume an expanded sidebar |
| Popovers | Shell popovers use `@radix-ui/react-popover` behind a wrapper at `src/renderer/src/ui/shadcn/popover.tsx`, where the shadcn wrappers live; they set `data-shell-popover`. The hand-rolled `ui/Popover.tsx` is not used by the shell. `npm ls @radix-ui/react-dismissable-layer` and `@radix-ui/react-focus-scope` show one copy each. The activity popover's `role="dialog"` (non-modal) is asserted in a test |
| Router | Import from `react-router-dom` (v7); `react-router` is not imported directly. `react-router` 8 drops that package; the upgrade is deferred |
| Shortcut labels | One `formatShortcut(key, mods?)` helper and `isMac` in `utils/platform.ts` feed every kbd hint, tooltip and the command pill chip; the platform comes from `window.electron.platform`, never `navigator.platform`. They are the only platform checks in shell code |
| Shell colours | Referenced through mapped Tailwind theme utilities (`@theme inline` entries named `--color-shell-` plus the token), never arbitrary-value syntax (AD-114) |
| Sigma | The graph container's `ResizeObserver` callback calls `scheduleRefresh()`; refresh already resizes (AD-109) |
| Strings | Every shell string is a translation key; plurals use `_one` / `_other` |
| File size | Each shell file stays within the `check:components` limits; `AppShell` composes parts and holds no feature logic |
| Migration staging | `AppLayout` and `GraphLayout` may be replaced in separate changes; until `GraphLayout` is deleted it may keep its early return, and AD-102 holds from that deletion on. The registry may wrap the existing sidebars in no-prop adapters until the new rail lands. `announce` calls are no-ops until the status region mounts. Every step leaves the app working |

## Stack

| Name | Version |
| ---- | ------- |
| electron | ^42 (repo) |
| react / react-dom | ^19.1.0 (repo); 19.3.0 current |
| react-router-dom | ^7.6.3 (repo); 7.18.4 latest 7.x; react-router 8.x drops this package, migration deferred. Layout routes with `<Outlet />` |
| zustand | ^5.0.11 (repo); 5.0.15 current |
| zod | ^4.3.6 (repo) |
| @radix-ui/react-tooltip | ^1.2.8 (repo); backs the hoisted `TooltipProvider` |
| @radix-ui/react-popover | 1.1.23 (new dependency; peer range includes React 19); adding it bumps the sibling Radix packages that share dismissable-layer and focus-scope in the same change |
| tailwindcss | ^4.2.1 (repo) |
| sigma | ^3.0.2 (repo) |

## Structural Seed

```text
src/renderer/src/
  App.tsx                # Toaster, global confirmation modal, above the routes
  layout/
    AppRoutes.tsx        # shell-less routes + one layout route; registers router navigate with viewModeSlice
    AppShell.tsx         # chrome, globals, TooltipProvider, main#shell-main, one keydown listener
    SlotBoundary.tsx     # slot Suspense + error boundary, resets on pathname and view mode
    railRegistry.ts      # classic: static nav groups, graph: React.lazy controls; no props
  stores/ui/
    navRailSlice.ts      # facts, commits, intents, NAV_* breakpoints
    statusSlice.ts       # announce(key, params)
    activitySlice.ts     # activity list, session-only dismissals, selectors (AD-118)
    modalSlice.ts        # exists; adds modalCount, commandPaletteOpen
    viewModeSlice.ts     # exists; adds navigateClassic, removes lastClassicRoute
    sidebarSlice.ts      # exists; enhancementSidebarOpen written by the LinkedIn column
    selectors.ts         # exists; adds selectNavRailState, selectPinPressed, selectPinAvailable, selectModalOpen, selectExpandOnHover
    persistedPref.ts     # readPref / writePref, the one localStorage helper
  hooks/ui/
    useNavRailController.ts   # timers, guards, resize listener, commit actions
    useShellAnnouncements.ts  # activity and connectivity transitions
    useActivitySync.ts        # the one activity IPC subscription and toast emitter
    useModalPresence.ts       # modal primitives feed modalCount
    isTextEntryTarget.ts      # replaces graph isEditableTarget
    useShellContext.ts        # currentPage, selectedEntityId, activeNavRoute
  utils/platform.ts      # formatShortcut, isMac
  ui/shadcn/popover.tsx  # Radix popover wrapper, sets data-shell-popover
  components/activity/
    ActivityPopover.tsx  # only caller of holdOpen / releaseHold
  components/sidebar/    # frame, rail, flyout, pin, footer + status region, RailHint.tsx; GraphSidebar.tsx deleted
  graph-mode/            # lazy canvas, graph rail controls, load-error UI, kg:change subscription (no layout)
tests/e2e/fixtures/      # sets window.__E2E__ via init script
```

```mermaid
stateDiagram-v2
  state "hover-expanded" as hoverExpanded
  [*] --> rail
  rail --> hoverExpanded: controller commit, guards pass
  hoverExpanded --> rail: leave timer or Esc
  rail --> pinned: togglePinned, viewport wide
  hoverExpanded --> pinned: togglePinned, viewport wide
  pinned --> hoverExpanded: togglePinned, pointer or focus inside
  pinned --> rail: togglePinned with nothing inside, or viewport narrow with nothing latched
  pinned --> hoverExpanded: viewport narrow while latched
  rail --> pinned: width at least NAV_PIN_MIN_WIDTH with sidebarMode pinned
```

## Capability → Architecture Map

| Capability / Area | Lives in | Governed by |
| ----------------- | -------- | ----------- |
| One shell across Classic and Graph | `layout/AppShell.tsx`, `layout/AppRoutes.tsx`, `App.tsx` | AD-101, AD-102 |
| Graph-mode rail parity | `layout/railRegistry.ts`, `graph-mode/` | AD-103, AD-116 |
| Sidebar state machine | `stores/ui/navRailSlice.ts`, `hooks/ui/useNavRailController.ts` | AD-104, AD-105, AD-115 |
| Pinned mode and expand-on-hover preference | `stores/ui/persistedPref.ts`, `stores/ui/navRailSlice.ts`, Settings page | AD-106, AD-117 |
| `⌘B`, `⌘K`, `⌘⇧A`, `Esc` | `AppShell`, `hooks/ui/isTextEntryTarget.ts`, `stores/ui/modalSlice.ts` | AD-107, AD-115 |
| Global add contact / company | `AppShell` | AD-108, parent AD-16 |
| Graph refresh | `graph-mode/` | AD-108 |
| Push transition without graph or table jitter | slot content | AD-109 |
| Graph load failure keeps the chrome | `layout/SlotBoundary.tsx`, `graph-mode/` | AD-110, AD-116 |
| Status announcements | `components/sidebar/` footer status region, `stores/ui/statusSlice.ts`, `hooks/ui/useShellAnnouncements.ts` | AD-111 |
| Background activity state, toasts, dismissals | `stores/ui/activitySlice.ts`, `hooks/ui/useActivitySync.ts` | AD-118 |
| Graph `Escape` on every graph host | `components/RelationshipGraph/KnowledgeGraphView.tsx` | AD-107 |
| AI chat panel context, active nav item | `hooks/ui/useShellContext.ts`, `utils/routeMetadata` | AD-112 |
| Focus after command-palette navigation | `AppShell` (`#shell-main`) | AD-113 |
| Palette-aware shell colours | `styles/globals.css` | AD-114 |
| Modal-open signal, layer count, LinkedIn-column guard | `stores/ui/modalSlice.ts`, `stores/ui/selectors.ts`, `hooks/ui/useModalPresence.ts`, `hooks/ui/useLayerPresence.ts` | AD-115 |
| Leaving Graph mode | `stores/ui/viewModeSlice.ts` | AD-116 |
| First-run hint | `components/sidebar/RailHint.tsx` | AD-117 |
| Command pill in the top bar, activity popover | `components/TopBar/`, `components/activity/ActivityPopover.tsx` | AD-105, AD-107, Conventions |

## Deferred

| Item | Why it can wait |
| ---- | --------------- |
| Renaming the existing `viewMode` and `paginationState` storage keys to the `personalflow:` prefix | Existing keys work; a rename needs its own migration and buys nothing for this feature |
| Moving `viewModeSlice` and `paginationSlice` onto the persistence helper | Same behaviour either way; do it when either slice is next touched |
| Migrating existing direct `localStorage` writers (`useTheme`, `themeManager`, i18n, `useSettings`, `useOnboarding`, `useLocalStorage`, `useColumnPersistence`, `SidePanel`, `contactSort`, `useSuggestionsInbox`, `VirtualizedDataTable` helpers) and their key names onto the AD-106 helper | They work today; AD-106 binds only the shell's and new preferences, and a sweep is unbounded and buys nothing for the shell. Migrate each when next touched |
| Unifying the four `useTheme` instances into one store slice | Each instance writes the same keys; the shell colours (AD-114) do not depend on it. The stale top-bar theme control after a Settings change is accepted until a theme slice is built |
| Removing dead `uiStore` drawer code (`drawerSlice` `toggleDrawer` has no caller; live drawer state is local to `useAppState`) | The shell mounts the drawer unchanged; removal is cleanup, not a shell dependency |
| react-router 8 migration | `react-router-dom` 7 meets every need here; 8 drops the package and needs the import move to `react-router` and `react-router/dom`, react >= 19.2.7 and node >= 22.22, as its own change |
| Keeping the Classic page mounted while in Graph mode | Unmounting matches today's behaviour; revisit only if restore cost becomes a complaint |
| Custom title bar on Windows and Linux | Those platforms use the native frame; the shell assumes no drag region there |
| User-resizable sidebar width | Not in the UX decisions; widths are fixed tokens |
| Multi-window preference sync | The app runs one window |
| Deployment, environments, IPC surface, database, network | Unchanged by this feature; the parent spine governs them |
