# Adversarial review — PersonalFLOW Shell spine

- **Target:** `../ARCHITECTURE-SPINE.md` (draft, 2026-10-03, AD-101..AD-114)
- **Method:** for each seam, build two units one level down (stories owned by different developers or agents) that each obey every AD to the letter and still do not fit together.
- **Read:** the spine, `EXPERIENCE.md` (the bound behaviour contract), and the live code under `src/renderer/src/{layout,graph-mode,stores,hooks/app,hooks/ui,components/sidebar,components/TopBar,components/activity}`. The parent spine was not re-read; nothing below depends on it.
- **Verdict:** the spine fixes _where_ things live but not the _contracts between_ them. The sidebar state machine, focus, `Esc`, and persistence each have two legitimate, incompatible builds. Three holes are direct contradictions between the spine and the `EXPERIENCE.md` sections it lists under `binds`.
- **Count:** 27 holes — 8 critical, 11 major, 8 minor.

Ordered by damage. "Unit A / Unit B" are stories that could be assigned separately. Proposed wording keeps existing AD ids; new ids continue from AD-115.

---

## Critical — the two units cannot both ship

### H1 — AD-113 contradicts the bound contract on focus after rail navigation

- **Unit A (rail navigation story)** follows `EXPERIENCE.md › Sidebar state machine`: "nav item activated with the keyboard — focus stays on the item and the latch holds… No route-change focus management is required by the shell." Flow 3's climax depends on it.
- **Unit B (AppShell focus story)** follows AD-113: after a keyboard-triggered pathname change from the chrome, move focus to the slot's main landmark. It lists "rail navigation" under Binds.
- **Clash:** B's focus move fires `focusLeft`, which clears `focusLatch`, and the panel collapses 300ms after every keyboard navigation. A's tests (panel stays expanded, focus on the item) fail; B's tests (focus in `<main>`) fail if A wins. Both cite a binding document.
- **Close (amend AD-113):** "Rail navigation never moves focus: focus stays on the activated item (EXPERIENCE › Sidebar state machine). The shell moves focus to the slot landmark only after (a) a command-palette navigation and (b) a mode switch from the view-mode toggle is **not** included — focus stays on the toggle. Remove 'rail navigation' from Binds." If the product owner wants AD-113 as written, EXPERIENCE must be changed first; the spine cannot override the contract it binds.

### H2 — AD-105 does not say who mutates `hoverExpanded`

- **Unit A (navRailSlice story)** implements the eight listed intent actions as reducers: `pointerEntered` sets `hoverExpanded = true`, `pointerLeft` sets it false. The slice is complete and testable on its own.
- **Unit B (useNavRailController story)** owns "every timer and every guard". It subscribes to intents, waits 150ms / 300ms, then needs to commit — but no commit action is listed, so B adds `setHoverExpanded` or calls `useUIStore.setState` directly.
- **Clash:** with A's reducers the state flips immediately and B's timers do nothing (no hover intent, no leave delay). If B instead makes components call the controller, parts no longer "call slice intent actions". A third reading — intents record raw facts (`pointerInside`, `focusInside`) and the controller derives `hoverExpanded` — needs fields the spine does not list.
- **Close (amend AD-105):** "Intent actions record facts only: `pointerInside`, `focusInside`, `holdCount`. They never set `hoverExpanded` or `focusLatch`. The controller is the only caller of two commit actions, `commitHoverExpanded(boolean)` and `commitFocusLatch(boolean)`; it subscribes to the fact fields and applies timers and guards. Facts are recorded in every state, including `pinned`." Add the three fact fields to AD-104.

### H3 — Unpin needs "pointer or focus inside", which nobody is required to track

- **Unit A (controller)** applies the guard list literally: while `pinned`, hover intents are irrelevant, so pointer events are ignored and `hoverExpanded` stays false.
- **Unit B (`togglePinned` in the slice / pin button)** implements `EXPERIENCE`: "pinned → hover-expanded if pointer or focus is inside, else rail. Unpin never snaps the panel shut under the pointer." It reads `hoverExpanded`.
- **Clash:** B reads a flag A never set while pinned; unpin always snaps to `rail` under the pointer. Each unit passes its own tests.
- **Close:** covered by the H2 amendment ("Facts are recorded in every state") plus one sentence in AD-104: "`togglePinned` from `pinned` sets `hoverExpanded = pointerInside` and `focusLatch = focusInside` in the same `set` call."

### H4 — `Esc` ordering in AD-107 is unenforceable, and the graph hook swallows every `Esc`

- **Unit A (shell shortcuts)** registers sidebar `Esc` on `window`, bubble phase, ignoring `defaultPrevented` — exactly AD-107.
- **Unit B (graph canvas story)** keeps `useGraphModeKeyboard` as it is: a `window` bubble listener that calls `preventDefault()` on **every** `Escape`, even when no overlay is open (`graph-mode/hooks/useGraphModeKeyboard.ts:56-58`). It "runs first and calls preventDefault when it consumes a key" by its own reading.
- **Clash, twice.** (1) Two listeners on the same target and phase run in registration order. `AppShell` mounts before the lazy canvas, so the shell handler runs **first**; "content-level handlers run first" is false. (2) Even if order were right, `Esc` never collapses the sidebar in Graph mode because the graph hook always prevents default. A third developer following `EXPERIENCE` ("the sidebar handles the event and calls `stopPropagation()`") puts the handler on the `<aside>` element, which runs before both and breaks the "graph first" rule the other way.
- **Close (amend AD-107):** "Shell `Esc` is one `window` bubble listener registered by `AppShell`. Content `Esc` handlers must be registered on an element inside the slot or on `window` in the **capture** phase, and must call `preventDefault()` only when they actually closed something. `useGraphModeKeyboard` is changed accordingly. No shell part registers its own `Esc` handler; Radix layers handle their own." Add an ordered list: modal dialog → popover → content (graph overlays, AI chat panel) → sidebar collapse.

### H5 — `expandOnHover` has two homes: the contract says settings store, the spine says localStorage

- **Unit A (Settings toggle story)** follows `EXPERIENCE.md › State owner`: "persisted in the settings store (not localStorage) and mirrored into the slice". It writes through the existing settings path (IPC).
- **Unit B (navRailSlice story)** follows AD-106 and Conventions: `personalflow:sidebarExpandOnHover` in localStorage, "no IPC channel and no main-process setting".
- **Clash:** two stores for one preference. A's toggle writes a value B's slice never reads; after restart the toggle shows the settings-store value and the sidebar behaves per localStorage.
- **Close (amend AD-106):** add "This overrides EXPERIENCE › Foundation › State owner and the `sidebar.expandOnHover` row: `expandOnHover` is **not** in the settings store. The Settings page reads it with `selectExpandOnHover` and writes it with `setExpandOnHover(boolean)`; it holds no local copy." Then correct EXPERIENCE, or flip the decision — but name one.

### H6 — The persisted value encoding is not fixed, and e2e fixtures write raw strings

- **Unit A (`persistedPref.ts` story)** builds a generic helper: `JSON.stringify` on write, `JSON.parse` + Zod on read. Stored value is `"\"pinned\""`.
- **Unit B (e2e fixture / migration story)** follows `EXPERIENCE › Test hooks`: "fixtures … set `personalflow:sidebarMode = "pinned"`" and the legacy key holds raw `"true"`. It writes the raw string `pinned`.
- **Clash:** `JSON.parse('pinned')` throws, Zod falls back to the default, and every fixture that needs labels silently gets `rail`. The same split hits `railHintSeen` (`"1"`, `"true"`, or a timestamp) — a hint component checking `=== 'true'` against a helper that wrote `1`.
- **Close (amend AD-106):** "Values are stored as raw strings, not JSON: enums as the literal (`rail`, `pinned`), booleans as `true` / `false`. Helper API: `readPref(name, schema, fallback)` and `writePref(name, value)`, where `name` is the camelCase part and the helper adds `personalflow:`. Each preference's Zod schema is exported from the slice that owns it."

### H7 — Old-id aliases cannot be expressed: one element has one `data-testid`

- **Unit A (sidebar DOM story)** must give the root `data-testid="sidebar"` and "additionally expose the old id matching its current state". An element has one `data-testid`, so A adds a wrapper `<div data-testid="sidebar-expanded">` around the `<aside>`.
- **Unit B (e2e page-object story)** migrates `SidebarPage` assuming root and alias are the same element, and reads `data-state` from `[data-testid="sidebar-expanded"]`.
- **Clash:** B's selector hits the wrapper, which has no `data-state`, no `aria` and a different bounding box. A different developer puts the alias in `data-testid-legacy`, which no existing spec queries. Same problem for every nav link and for `content-command-palette-trigger` → `topbar-command-pill`.
- **Close (amend Conventions › Test hooks):** "Aliases are a zero-size `<span hidden data-testid="<old id>">` rendered as the first child of the element that carries the new id; nothing else. Page objects resolve the old id to its parent. State is read only from the new root." Or drop aliases and migrate the page objects in the same change — but pick one.

### H8 — The effective-state selector's return values are spelled two ways in the spine

- **Unit A (slice story)** follows AD-5 ("camelCase … slice fields") and the state diagram: the selector returns `'rail' | 'hoverExpanded' | 'pinned'`.
- **Unit B (sidebar DOM story)** follows Conventions: `data-state="rail|hover-expanded|pinned"`, and spreads the selector result onto the attribute.
- **Clash:** the DOM carries `data-state="hoverExpanded"`; CSS selectors and e2e assertions written against `hover-expanded` never match. Either unit can "fix" it with a private mapping, and then two mappings exist.
- **Close (amend AD-104):** "The selector is `selectNavRailState(state): 'rail' | 'hover-expanded' | 'pinned'`, exported from `stores/ui/selectors.ts`. The same string is the `data-state` value; no component maps it."

---

## Major — ships, then breaks at integration

### H9 — `viewportNarrow` has two writers and a wrong first frame

- **Unit A (slice)** needs the width at initialisation for the absent-key default (`window.innerWidth > 1400 → pinned`), so it also initialises `viewportNarrow = window.innerWidth < 1024` synchronously.
- **Unit B (AppShell)** follows AD-104: "the shell feeds `viewportNarrow` from a single window-resize listener" — set in a `useEffect`, after first paint; A's field starts `false` in B's mental model.
- **Clash:** if A does not initialise it, a stored `pinned` at 900px paints pinned, then snaps to rail (the flash AD-106 exists to prevent). If both write it, there are two owners and two threshold literals (`< 1024` vs `<= 1023`, `matchMedia` vs `innerWidth`). AD-105 additionally lists "narrow viewport" as a controller guard — a third reader of width.
- **Close (amend AD-104):** "`viewportNarrow` is initialised synchronously in the slice as `window.innerWidth < NAV_PIN_MIN_WIDTH` and updated only by `viewportResized(width)`, called only from the controller's single `resize` listener. `NAV_PIN_MIN_WIDTH = 1024` and `NAV_DEFAULT_PINNED_MIN_WIDTH = 1400` are exported from `navRailSlice.ts`; no other file contains either number."

### H10 — Whether the width-based default is written to storage is undefined

- **Unit A (slice)** resolves the absent key once and writes it ("migrated once"), so `sidebarMode` is always `'rail' | 'pinned'`.
- **Unit B (first-run hint / e2e)** relies on "with no stored preference the default mode is width-based" and on "the default only applies when no preference is stored" — i.e. the key stays absent until the user acts.
- **Clash:** A's install on a laptop stores `rail` forever; moving to a 27-inch display never yields `pinned`. B's builds re-evaluate every launch. Tests asserting `localStorage.getItem(...) === null` after boot pass in one and fail in the other.
- **Close (amend AD-106):** "A default is never written. A key is written only by a user action or by the legacy migration. `sidebarMode` in the slice is always resolved (`'rail' | 'pinned'`); the resolution from an absent key happens once per launch in the initialiser."

### H11 — Three owners of `switchToClassic()` + `navigate()`, and two sources for the Classic route

- **Unit A (TopBar toggle)** follows AD-102: the URL stays on the last Classic route, so switching back is just `setViewMode('classic')` — no `navigate`.
- **Unit B (footer Settings / graph overlay)** keeps today's pattern: `switchToClassic()` then `navigate('/settings')` (`GraphSidebar.tsx:198`, `NodeDetailOverlay.tsx:377`). `switchToClassic()` also returns `lastClassicRoute` and resets pagination.
- **Clash:** `lastClassicRoute` (default `/contacts`, not persisted) and the URL are now two truths. On a cold start in Graph mode the URL is `/` but `lastClassicRoute` is `/contacts`; A lands on Dashboard, a developer who keeps `navigate(switchToClassic())` lands on Contacts. A's path skips the pagination reset B's path performs. The footer lives in `components/sidebar/` and the overlay in `graph-mode/`, so the pair is duplicated across layers with different ordering (navigate before or after the mode flip changes what AD-113 sees).
- **Close (new AD-115 — one exit from Graph mode):** "`lastClassicRoute` is deleted; the URL is the Classic location. `switchToGraph()` takes no argument. One hook, `useLeaveGraph()` in `hooks/ui/`, returns `leaveGraph(to?: string)`: it calls `navigate(to)` when `to` is given, then `switchToClassic()`. The view-mode toggle, the footer Settings item, the graph error action and graph overlays all call it; nothing else calls `switchToClassic`."

### H12 — AD-107's text-entry rule breaks `⌘K` and `⌘⇧A`

- **Unit A (shell shortcuts)** applies AD-107 literally: "each handler ignores events … from a text-entry target".
- **Unit B (command palette / AI chat panel)** relies on today's behaviour: `⌘K` toggles the palette closed while focus is in its input; `⌘⇧A` closes the chat panel while focus is in its textarea (which the panel focuses on open — `AiChatSidebar.tsx:137`). `EXPERIENCE` scopes the predicate to `⌘B` only.
- **Clash:** after A, neither chord closes its own surface, and neither opens from any search field. B's existing tests fail.
- **Close (amend AD-107):** "`isTextEntryTarget` and the open-modal check apply to `⌘B` only. `⌘K` and `⌘⇧A` fire from any target and check only `defaultPrevented`."

### H13 — `isTextEntryTarget` has two specified implementations and signatures

- **Unit A (hooks/ui)** follows `EXPERIENCE`: "implemented once … which wraps the graph hook's existing `isEditableTarget`" — so it exports `isEditableTarget` from `graph-mode/hooks/` and imports it into `hooks/ui/`. Signature `(e: KeyboardEvent) => boolean`.
- **Unit B (graph story)** follows the spine's layer table (slot content depends on hooks, not the reverse) and makes `useGraphModeKeyboard` import the predicate from `hooks/ui/`. Signature `(target: EventTarget | null) => boolean`, selector-based.
- **Clash:** a `hooks/ui → graph-mode → hooks/ui` cycle (`check:circular` fails) or two predicates with different coverage (`isEditableTarget` misses `select`, `[role=textbox]`, `[role=combobox]`, `.ProseMirror`).
- **Close (amend AD-107):** "`isTextEntryTarget(target: EventTarget | null): boolean` lives in `hooks/ui/isTextEntryTarget.ts`, imports nothing from `graph-mode/`, and uses the selector list in EXPERIENCE › ⌘B predicate. The private `isEditableTarget` in `useGraphModeKeyboard` is deleted and replaced by it."

### H14 — "Modal open" has no single source

- **Unit A (controller guard)** reads store flags: `showGlobalAddModal`, `showGlobalAddCompanyModal`, `confirmationModalOpen`.
- **Unit B (⌘B handler)** follows `EXPERIENCE`: `document.querySelector('[role="dialog"][aria-modal="true"]')`.
- **Clash:** the command palette's open state is hook-local (`useCommandPalette` `useState`) and page-level dialogs are in no store, so A's guard misses them: hover-expand fires under an open palette while `⌘B` is correctly blocked. B's query in turn matches the activity popover if its wrapper sets `aria-modal`, blocking `⌘B` while the popover is open. The hand-rolled `ui/ConfirmationModal` may carry neither attribute.
- **Close (new AD-116 — one modal-open signal):** "`hooks/ui/isModalOpen.ts` exports `isModalOpen(): boolean` = a `[role="dialog"][aria-modal="true"]` element exists. It is the only modal check used by the controller and by shortcuts. Every modal dialog in the app sets both attributes; shell popovers set `aria-modal="false"`. The controller re-checks at timer fire time, not only at intent time."

### H15 — Command palette open state: the pill, the shortcut and the palette are three units with no shared owner

- **Unit A (TopBar command pill)** is a shell part: it may depend on stores and hooks. It calls `useCommandPalette()` to get `setOpen`.
- **Unit B (AppShell)** also calls `useCommandPalette()` to register `⌘K` and render the palette.
- **Clash:** the hook holds `useState` and registers its own `window` listener, so there are two open states and two `⌘K` listeners (toggle twice = no-op). The alternative — B passes `onOpenPalette` to TopBar as a prop — contradicts AD-105's intent model and nobody is told to do it.
- **Close (amend AD-107, extend AD-104's pattern):** "Palette open state is `commandPaletteOpen` in `modalSlice` with `setCommandPaletteOpen(boolean)` and `toggleCommandPalette()`. `useCommandPalette`'s local state and listener are deleted. The pill and the shell shortcut call the slice action; `AppShell` renders the palette from the slice."

### H16 — AD-111 has no action signature, no owner for timing, and no owner for transition detection

- **Unit A (status region)** builds `announce(key: string, params?: Record<string, unknown>)` in a new slice, with a fully-qualified key (`'sidebar.pinned'`), and implements the 1s coalesce and 3s clear inside the region component.
- **Unit B (activity status row)** calls `announce({ ns: 'activity', key: 'statusRunning', count })` — the repo's translation hooks are namespace-scoped (`tAccessibility`, `tNavigation`) — and detects running-count transitions inside the row component.
- **Clash:** incompatible payloads; plural `count` handling differs. Worse, the row exists in both rail and flyout renderings and `useActivityCenter` already has several consumers, so a transition detected in a component announces once per mounted consumer. Pin announcements have the same problem: the pin, the Menu button and the `⌘B` handler each call `announce` after `togglePinned` unless told otherwise. The 1s/3s timers are sidebar timers that AD-105 gives to the controller and AD-111 gives to nobody.
- **Close (amend AD-111):** "Action: `announce(message: { key: string; params?: Record<string, string | number> })` in `stores/ui/announcerSlice.ts`; `key` is fully qualified (`namespace.key`), plural selection via `params.count`. State: `announcement: { id: number; key; params } | null`. The region component owns the 1s coalesce and 3s clear and is the only place that translates. Callers: pin/unpin/too-narrow are announced inside `togglePinned` and nowhere else; activity and connectivity transitions are detected by one hook, `useShellAnnouncements`, mounted once by `AppShell`. Components never call `announce` for these events."

### H17 — AD-111 collides with AD-110 and with reused activity components

- **Unit A (slot boundary, AD-110)** uses the existing `LoadingSpinner` as the Suspense fallback; it renders `role="status"` (`LoadingSpinner.tsx:65`).
- **Unit B (activity popover)** reuses `ActivitySection`, which renders `aria-live="polite"` (`ActivitySection.tsx:63`).
- **Clash:** AD-111 says "no other element in the shell subtree carries `aria-live` or `role="status"`". The slot and the popover are inside `AppShell`'s subtree, and pages carry dozens of live regions. Read literally, A and B both violate AD-111; read loosely, the chrome gets second and third live regions — the exact thing AD-111 prevents. `EXPERIENCE` also places the region "inside the sidebar footer" while AD-111 says "the shell renders".
- **Close (amend AD-111):** "Scope is the chrome: top bar, sidebar, shell popovers, and the slot's own fallback and error UI. Slot content is excluded. The slot fallback uses a spinner without `role="status"`. The activity popover must not render `ActivitySection`'s live wrapper. The region is rendered by the sidebar footer component in `components/sidebar/`, in both modes."

### H18 — The rail registry's value shape and the owner of roving focus are undefined

- **Unit A (classic nav groups)** registers a component: `Record<ViewMode, React.ComponentType>`; it owns its own roving tabindex over nav items.
- **Unit B (graph rail controls)** registers `{ rail: ReactNode; flyoutExtras: ReactNode }` (the Network-stats tiles exist only when expanded) and a radiogroup with its own arrow handling.
- **Clash:** shapes differ. Beyond shape: `EXPERIENCE` makes `↑/↓` and `Home/End` cross from the nav groups into the footer **Settings** item, which the frame owns — so the roving set spans registry content and frame. A's self-contained roving set cannot include Settings; a frame-owned roving set fights B's radiogroup ("select within the group only"). Also `components/sidebar/` may not import `layout/railRegistry.ts`, and nothing says how the content reaches the frame.
- **Close (amend AD-103):** "`railRegistry: Record<ViewMode, { Content: React.ComponentType }>`. `Content` takes no props, reads state from the store, and renders the same DOM in every state (labels and extras toggle visibility via the root's `data-state`). `AppShell` passes `<Content />` to the sidebar frame as `children`. The frame owns the roving-focus set through `data-rail-item` on focusable items, including its own Settings item; a `role="radiogroup"` inside content is one stop that handles its own arrows. Graph rail controls live in `graph-mode/`; `components/sidebar/GraphSidebar.tsx` is deleted."

### H19 — The activity popover has no mount owner, and the hold is a boolean with two callers

- **Unit A (status row, `components/sidebar/`)** renders the popover around its trigger and calls `holdOpen` / `releaseHold` on click.
- **Unit B (activity popover, `components/activity/`)** owns the Radix `Popover.Root`, and calls `holdOpen` / `releaseHold` from `onOpenChange` and an unmount cleanup.
- **Clash:** two elements render the popover, or neither does. With both calling, a boolean hold is released by the first `releaseHold` while the popover is still open; if the row unmounts on a mode switch without release, the hold leaks and the panel never collapses. Separately, the popover is portaled outside the `<aside>`: focus returning to the row is a `focusin` from outside with `:focus-visible`, which arms `focusLatch` — `EXPERIENCE` forbids that, and neither unit knows it is theirs to prevent.
- **Close (amend AD-105):** "The popover is rendered by `components/activity/ActivityPopover`, which wraps the status-row trigger passed as `children`. It is the only caller of `holdOpen` / `releaseHold`, from `onOpenChange` and from an unmount cleanup. The hold is a counter. `focusEntered` carries `{ fromOutside: boolean; focusVisible: boolean }` computed by the sidebar frame's single `focusin` handler; a `relatedTarget` inside `[data-shell-popover]` counts as inside."

---

## Minor — duplicated work or drift, cheap to close now

### H20 — The `<main>` landmark and scroll container have no owner

- **Unit A (AppShell)** renders `<main tabIndex={-1}>` around the slot with today's padding and `overflow-auto` (`AppLayout.tsx:233`).
- **Unit B (page / graph story)** renders its own `<main>` because AD-113 says "the slot's main landmark" and the canvas must be full-bleed without padding.
- **Clash:** nested or duplicate `main` landmarks; double padding in Classic, unwanted padding in Graph; AD-113's focus target is ambiguous.
- **Close (amend AD-101):** "`AppShell` renders the only `<main>` (`id="shell-main"`, `tabIndex={-1}`) around the slot, in both modes, with no padding. Padding and scrolling belong to slot content. Pages and the canvas render no `main`."

### H21 — AD-110 leaves two error and loading renderers per route

- **Unit A (AppShell)** wraps the slot in one `Suspense` + error boundary.
- **Unit B (AppRoutes)** keeps the per-route `RouteErrorBoundary` + `Suspense` with `PageLoading` (`min-h-screen`).
- **Clash:** two fallbacks render for the same failure; the inner `min-h-screen` spinner overflows the slot. For the graph, Sigma init failures are asynchronous and never reach a React boundary, so `graph.loadError` + "Back to Classic" is rendered by the canvas in one build and by the shell boundary in the other — or both. Boundary reset on navigation or mode switch is unspecified.
- **Close (amend AD-110):** "Per-route boundaries stay for route naming; their fallbacks fill the slot (`h-full`), never the screen. The shell boundary is the catch-all and is keyed by `viewMode + pathname`. The graph load error UI is rendered by `graph-mode/` (it knows the failure); the shell boundary renders only the generic slot error."

### H22 — Hover-suppression on `/contacts/:id` is not in AD-105's guard list

- **Unit A (controller)** implements the closed guard list: narrow viewport, `expandOnHover` off, modal open, popover hold.
- **Unit B (contact detail)** must deliver `EXPERIENCE › State Patterns`: below 1400px with the enhancement panel open, pointer hover-expand is suppressed. Content may not import the shell, so B adds a page-local workaround (CSS `pointer-events`, or its own width listener).
- **Clash:** a second width listener and a second suppression mechanism outside the controller.
- **Close (amend AD-105):** add the guard "enhancement panel open on a contact-detail route below `NAV_DEFAULT_PINNED_MIN_WIDTH`", computed in the controller from `enhancementSidebarOpen`, the pathname and the width it already tracks. Pointer and hot-zone only; focus-expand is not suppressed.

### H23 — First-run hint: owner of the flag, the timer and the anchor

- **Unit A (hint component, `components/sidebar/`)** reads and writes `personalflow:railHintSeen` and runs the 8s timer itself.
- **Unit B (slice / controller)** adds `railHintSeen` to `navRailSlice` because AD-106 forbids storage access outside `stores/ui/`, and expects the controller to dismiss on first hover-expand.
- **Clash:** A violates AD-106 or duplicates B. The hint anchors to "the rail's first item", which is registry content the frame cannot reference. `window.__E2E__` does not exist in the renderer today; who reads it is open.
- **Close (new AD-117):** "`navRailSlice` holds `hintVisible`; it is initialised true only when `railHintSeen` is absent, `window.__E2E__` is not true, the resolved state is `rail`, `expandOnHover` is on, and `viewMode` is `classic`. `dismissHint()` writes the key. The controller owns the 8s timer and dismisses on first hover-expand, pin or `Esc`. The frame renders the hint anchored to the first `[data-rail-item]`."

### H24 — `transitioning` is in the contract and absent from the spine

- **Unit A (sidebar frame)** sets `data-sidebar-transitioning` on its own root from `transitionstart` / `transitionend`.
- **Unit B (a page pausing enter animations)** follows `EXPERIENCE`: the attribute is on the `AppShell` root and mirrored as `transitioning` in the slice — which AD-104's field list omits. AD-109 adds "the shell exposes no width to content".
- **Clash:** B selects on an ancestor that never carries the attribute, or reads a slice field that does not exist.
- **Close (amend AD-104):** add transient `transitioning`, set by `transitionStarted()` / `transitionEnded()` from the sidebar frame only; `AppShell` mirrors it to `data-sidebar-transitioning` on its root. State in AD-109 that this flag is permitted and widths are not.

### H25 — AD-114 does not name the properties

- **Unit A (sidebar)** adds `--sidebar-bg`, `--nav-active-bar` beside the existing shadcn `--sidebar`, `--sidebar-accent`.
- **Unit B (top bar / pill)** adds `--color-shell-topbar-bg` under Tailwind 4's `--color-*` theme namespace so utilities are generated, and puts dark values in a `-dark` suffixed token instead of a `.dark` override.
- **Clash:** two naming schemes, some tokens defined twice, palette blocks (`[data-palette=…]`, `.dark[data-palette=…]`) covered for one scheme only. Width tokens (64 / 200 / 264) are not colours and are unowned: CSS variable in one unit, JS constant in the other.
- **Close (amend AD-114):** "Property name = `--shell-<DESIGN token name>` (e.g. `--shell-nav-active-bar`), one name per token; the dark value is set by overriding the same name under `.dark` and under each `.dark[data-palette]` block — no `-dark` suffixed properties. Existing `--sidebar*` properties are not reused by new shell code. Spacing tokens follow the same rule (`--shell-rail-width`); no shell component hardcodes a width."

### H26 — Nav-link test-id segment is not derivable

- **Unit A (sidebar)** derives the id from the route: `sidebar-nav-link-recheck-queue`.
- **Unit B (e2e)** derives it from the i18n key or follows the spine's "AD-5 camelCase … test ids": `sidebar-nav-link-recheckQueue`.
- **Clash:** selectors miss. In Graph mode the root id is also open: `sidebar` per the new rule, or `graph-sidebar-collapsed` / `graph-sidebar-expanded`, which are state-prefixed ids that "`graph-sidebar-*` preserved" keeps alive.
- **Close (amend Conventions › Test hooks):** "Test ids are kebab-case; AD-5 does not apply to them. The nav-link segment is the route's first path segment verbatim (`recheck-queue`). The root is `sidebar` in both modes; `graph-sidebar-collapsed` / `-expanded` are aliases under the H7 rule; other `graph-sidebar-*` ids stay on the graph rail content."

### H27 — Shell-wide helpers named in the contract have no home

- **Unit A (pin / Menu button)** and **Unit B (command pill)** each need `formatShortcut` and a platform check; each also wraps its controls in a `TooltipProvider`.
- **Clash:** two `formatShortcut` implementations (the code already detects platform five different ways via `navigator.platform`; the contract requires `window.electron.platform`), and nested providers with different delays. AD-112 has a similar gap: `currentPage` and the selected entity in Graph mode cannot be derived from "`viewMode` and the pathname", so the chat-panel owner will read the graph slice and the shell owner will not.
- **Close (add to Conventions):** "`formatShortcut(key, mods?)` and `isMac` live in `utils/platform.ts`, read `window.electron.platform`, and are the only platform checks in shell code. One `TooltipProvider` (`delayDuration=300`) is rendered by `AppShell`; shell parts render none." **Amend AD-112:** "One selector hook, `useShellContext()` in `layout/`, returns `{ currentPage, selectedEntityId, activeNavRoute }`; in Graph mode `currentPage = 'graph'` and `selectedEntityId` comes from the graph slice's selected node."

---

## Pattern across the holes

1. **Contract vs spine (H1, H5, H13, H17, H24).** The spine binds `EXPERIENCE.md` sections and then decides differently without saying which wins. Add one line to the spine header: where the two disagree, name the winner per item.
2. **Owner named, interface not (H2, H3, H9, H16, H18, H19).** Every "one X" rule needs the action names, payloads and the single caller.
3. **Rules that the platform cannot enforce (H4, H7).** Same-phase listener ordering and two test ids on one element are not implementable as written.
