# Epic 87 Context: The new navigation rail (hover-expand, pin, ⌘B)

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Replace today's sidebar, which Epic 86 left running inside the single `AppShell`, with the new left navigation. It is a 64px rail that is always present. Hovering or keyboard focus expands it to 264px, and the expansion pushes content aside instead of covering it. The pin, the Menu button or ⌘B lock it open. The epic also delivers:

- The full navigation, with Dashboard and Bookmarks restored and a pending badge on Duplicates, plus a quiet active state.
- A ⌘K command pill in an ordered top bar, with a skip link.
- The "Expand sidebar on hover" setting and a one-time first-run hint.
- The same rail in Graph mode, in light and dark mode and in every palette.
- The contact-detail LinkedIn column, which replaces the LinkedIn tab, and keyboard access into and out of its native profile view.

Epic 86 is done. Epic 88 follows and replaces the footer's activity card and offline cue. Until then, pin announcements call `announce`, which renders nothing. Every story leaves the app working.

## Stories

- Story 87.1: The sidebar follows my palette and dark mode
- Story 87.2: Stable sidebar test ids on today's sidebar
- Story 87.3: The new rail and its groups
- Story 87.4: Badge names and keyboard navigation in the rail
- Story 87.5: LinkedIn enrichment opens beside the contact
- Story 87.6: Hover and keyboard expand the rail by pushing content
- Story 87.7: Wide windows open pinned, smaller ones on the rail
- Story 87.8: Pin the sidebar with the pin, the Menu button or ⌘B
- Story 87.9: The command pill and an ordered top bar
- Story 87.10: The same rail in Graph mode
- Story 87.11: The "Expand sidebar on hover" setting and the first-run hint
- Story 87.12: Keyboard into and out of the LinkedIn profile view

## Requirements & Constraints

- **Contrast and colour:** WCAG 2.1 AA in all 8 palette × mode combinations (`default`, `navy`, `ocean`, `slate`, each light and dark):
  - text ≥ 4.5:1
  - active bar, badge dot, focus ring, finished ring and the failed "!" glyph ≥ 3:1
  - no state may rely on colour alone
- **Keyboard:** every hover affordance has a keyboard path. Focus-visible is a 2px `focus-ring` with a 2px offset, and the rail's overflow must never clip it.
- **Badges:** the count is part of the item's accessible name (`navigation.itemWithCount`), and changes are never announced. No badge or skeleton shows before the count resolves. Counts above 99 show `99+`, and 0 hides the badge.
- **Navigation groups:**
  - VIEWS: Dashboard (also current on `/`), Contacts, Companies, Network
  - SMART LISTS: Duplicates, AI Suggestions, Re-check Queue. The group is fixed at three items.
  - LIBRARY: Bookmarks
  - Footer: Settings
  - Merge History, `/import-contacts` and `/network` have no nav item.
- **Nav item types:**
  - Network is a `button` that calls `switchToGraph()` and is never `aria-current`.
  - Settings is a `button` that calls `navigateClassic('/settings')` in both modes.
  - Every other item is a router `<Link>`.
- **i18n:** every new key exists in en and fr (locale-parity test). Plurals use `_one` / `_other`; migrate the dead `_plural` key. Key glyphs never appear in translations.
- **Branding:** remove the orphan `sidebar.aboutPersonalCRM` key.
- **IPC:** the only new channels are `kg:linkedin-tab:focus` (invoke) and `linkedin-tab:key-forwarded` (main → renderer event), both through the AD-4 ritual: allowlist, typed operation, contract snapshot, `validate:ipc`. The renderer stays unprivileged.
- **E2E:** the suite must pass at its 1200px window. With nothing stored, that window resolves to `rail`, so page objects never assume an expanded sidebar. Fixtures that need labels set `personalflow:sidebarMode=pinned`.

## Technical Decisions

**State (AD-104, AD-106)**

- `navRailSlice` already exists from Epic 86, with `sidebarMode`, `togglePinned` and the `NAV_PIN_MIN_WIDTH` (1024) and `NAV_DEFAULT_PINNED_MIN_WIDTH` (1400) constants. This epic adds:
  - Persisted: `expandOnHover` (`personalflow:sidebarExpandOnHover`, default on) and `railHintSeen`.
  - Facts recorded by intents: `pointerInside`, `focusInside`, `holdCount`.
  - Committed by the controller only: `hoverExpanded`, `focusLatch`, `transitioning`.
  - `viewportNarrow` (< 1024) and `viewportCompact` (< 1400): initialised synchronously and updated only by `viewportResized(width)`.
- `selectNavRailState` returns the exact `data-state` string, with nothing mapping it:
  - `pinned` if `sidebarMode === 'pinned' && !viewportNarrow && !(enhancementSidebarOpen && viewportCompact)`;
  - else `hover-expanded` if `hoverExpanded || focusLatch`;
  - else `rail`.

  A resize never rewrites `sidebarMode`.

- The pin and the Menu button read only `selectPinPressed`, `selectPinAvailable` and `selectPinBlockReason` (`'too-narrow'`, then `'linkedin-column'`, else `null`).
- Persistence goes only through `readPref` / `writePref`, with raw strings. 87.7 adds the width-based `sidebarMode` default as a function fallback: `pinned` above 1400px, else `rail`. It is never written, and a stored value always wins.

**Controller (AD-105)**

- Parts call intents only:
  - `pointerEntered`, `pointerLeft`
  - `focusEntered(fromOutside, focusVisible)`, `focusLeft`
  - `escapePressed`
  - `togglePinned`
  - `holdOpen` / `releaseHold` (a counter)
- `useNavRailController` is mounted once by `AppShell`. It owns the timers (150ms enter, 300ms leave), the single `resize` listener, the commits and every guard. Parts never call `setTimeout` for sidebar state.
- Guards are re-checked when a timer fires:
  - **Modal open** (`selectModalOpen`): freezes the state and cancels a pending open.
  - **`expandOnHover` off:** blocks pointer, hot-zone and focus expansion.
  - **Hold** (`holdCount > 0`): blocks the leave collapse.
  - **LinkedIn column open while `viewportCompact`:** blocks pointer and hot-zone expansion but not focus expansion. The selector also withholds `pinned` meanwhile.
- `AppShell` owns the sidebar root ref and shares it with the frame and the controller. `transitioning` commits only for `width` transitions on the root itself. It is exposed as `data-sidebar-transitioning`.
- On unpin, the controller commits `hoverExpanded = pointerInside` and `focusLatch = focusInside && :focus-visible` in the same tick.
- The frame's single `focusin` / `focusout` handler treats a `relatedTarget` inside `[data-shell-popover]` as inside the sidebar.
- Focus latch: keyboard entry from outside with `:focus-visible` expands immediately. A click never sets the latch.

**Shortcuts and Escape (AD-107, AD-115)**

- ⌘B goes through the existing `useShellShortcuts` listener. It acts only if all of these hold:
  - the event is not `defaultPrevented`;
  - `!isTextEntryTarget`;
  - exactly one of Meta / Ctrl is held, with no Alt and no Shift;
  - `key.toLowerCase() === 'b'`;
  - `!selectModalOpen`.

  It then calls `preventDefault()`. Never register an Electron accelerator for it.

- The sidebar's Esc collapse goes through that same listener; there is no sidebar-local Esc handler.
- Graph mode's capture-phase Esc handler (86.10) runs first. If it called `preventDefault()`, the sidebar ignores the event.
- `pinned` never collapses on navigation, pointer leave or Esc.

**Announcements (AD-111)**

- 87.8 adds `stores/ui/statusSlice.ts` with `announce(key, params)`, which stores `{ id, key, params }`. Nothing renders it until 88.1.
- Pin, unpin, too-narrow and blocked-by-column are announced only inside `togglePinned`.
- `shell.closedChatForLinkedIn` and `shell.closedLinkedInForChat` are announced only by the LinkedIn column's exclusion logic.

**Rail structure (AD-103, AD-110, AD-112)**

- `AppShell` passes `RailBoundary` to the frame as its child; `components/` never imports `layout/`. The frame renders it inside `<nav>`, between the brand mark and the spacer. Delete the `shell-rail-frame` wrapper and `RailBoundary`'s hard-coded `w-16` / `w-64`. Only the frame sets a width.
- The `classic` registry entry renders only the three groups. `graph` is `React.lazy` content in `graph-mode/`.
- `data-rail-item` marks only the Classic nav items and Settings, never anything in Graph mode. The frame never writes `tabindex` inside a `radiogroup`, and it ignores arrow keydowns that are already `defaultPrevented`.
- `aria-current` comes only from `activeNavRoute`. `getNavRoute('/')` returns `/dashboard`.
- Delete:
  - the old `Sidebar`, `Collapsed`, `Expanded` and `NavComponents` modules (87.3)
  - `GraphSidebar.tsx` and `components.tsx` (87.10)
  - the `contextVariant` prop
  - the `.sidebar--*` rules
  - the dead `onCollapse` prop
- Until 87.10, the frame renders the `GraphSidebar` adapter on its own at the frame's width.
- Until Epic 88, the footer keeps `ActivitySection` and `OfflineIndicator`, with `useActivityCenter` called once and its data passed to both.

**Colours and geometry (AD-114)**

- Every colour and width token is a `--shell-<token>` property in `globals.css`. Each is defined in `:root`, `.dark` and every `[data-palette]` block. Dark values override the same name; there are no `-dark` properties.
- Rule A sets the values. Surface and text tokens reference the palette's variables. Accent-derived tokens use the recorded hex. Light `nav-active-bar` is `#C56F13`.
- The brand-mark gradient uses `--shell-brand-mark-from` / `-to`.
- Raise `ocean`'s light `--ring` to `#009EA7`.
- Components consume the tokens only through `@theme inline` `--color-shell-*` utilities. A check fails on hex literals, `dark:` hex or arbitrary colours in the shell directories. Its baseline is emptied by 87.3 and 87.10.
- Use Rethink Sans only, authored against the 14px root, with a 10px floor. One density: 36px rows.

**LinkedIn column (AD-109, AD-113, AD-115)**

- The column is an in-flow `<aside>` on `/contacts/:id`: 380px wide, 350px below 1400px.
- The column owner is the only writer of `enhancementSidebarOpen`: true on open, false on close and on unmount. The session memory that reopens it is a separate renderer value.
- The native `WebContentsView` is attached only while the column shows the profile and `!selectModalOpen && !selectLayerOpen`. Tooltips don't count as layers. The suggestions review replaces the view in place: the view is detached, not torn down.
- The view re-bounds through a `ResizeObserver` on both the column node and `<main>`.
- The column publishes `--linkedin-column-inset`. `Toaster`, `FeedbackWidget` and `UpdateNotification` offset by it.
- Below 1400px the column and the AI chat panel are mutually exclusive, and focus follows the one that opened.
- 87.12: Tab stays native inside the view, and no script is injected. Main forwards only Esc, ⌘K and ⌘⇧A, refocusing the app's webContents first. The renderer calls the actions directly and never dispatches a synthetic keydown.

**Project rules**

- Import from `react-router-dom` v7.
- `formatShortcut` / `isMac` in `utils/platform.ts` read `window.electron.platform`. The file does not exist yet; 87.8 creates it.
- Test ids are kebab-case with state in `data-state`. Legacy ids survive one release as hidden inert first children.
- Stay within the `check:components` limits and keep diff coverage ≥ 80%.

## UX & Interaction Patterns

- **One geometry, one DOM:** the rail is the left 64px in every state, and the flyout and pinned panel are the same DOM with labels shown. Icons never move, and focus never moves when the panel opens or closes.
- **Push transition:** only the sidebar's `width` animates, 64 ⇄ 264px over 180ms ease-out. Labels fade and slide in over the same 180ms. Content is `flex:1; min-width:0`.
- **Overlays:** there is no overlay fallback at any width.
- **Elevation:** only `hover-expanded` has a shadow and a 10px right radius.
- **Reduced motion:** transitions are instant, but the 150ms and 300ms delays are unchanged.
- **Hot-zone:** a 6px strip on the left edge with the same 150ms timer. Hovering the Menu button never expands the rail.
- **Below 1024px:**
  - hover-expand still pushes;
  - the pin and Menu button are `aria-disabled` but focusable, with a `sidebar.pinTooNarrow` description and tooltip;
  - ⌘B is a visual no-op that announces;
  - a stored `pinned` is kept.
- **LinkedIn column holding the rail:** the same pattern applies between 1024 and 1400px while the column is open, with `sidebar.pinBlockedByColumn`.
- **Pin and Menu button:**
  - one name per state, `sidebar.pin` / `sidebar.unpin`, plus the ⌘B hint; `accessibility.toggleSidebar` is dropped;
  - pressed state: a filled glyph in `nav-active-bar` on `nav-active-bg`;
  - the pin is 26px and stays in the DOM with `visibility:hidden` on the rail.
- **Tooltips:**
  - a new `inverted` variant in `ui/Tooltip.tsx`;
  - 300ms on hover, immediate on focus, 120ms fade;
  - placement: right of the pin, below the top-bar buttons;
  - rail nav items never get one, and nothing uses `title=`.
- **Tab order:**
  1. skip link
  2. Menu button
  3. command pill
  4. view-mode radiogroup
  5. theme
  6. notifications
  7. AI chat toggle
  8. pin (only while expanded)
  9. nav roving set (one stop; entry on the `aria-current` item, else Dashboard)
  10. content

  Inside the nav, ↑ / ↓ move across groups and Home / End reach Dashboard / Settings. Enter keeps the panel open with focus on the item.

  In Graph mode the radiogroup is one stop, with ↑ / ↓ and Home / End inside the radios, and Settings is the next stop.

- **Top bar:**
  - 52px tall;
  - Menu button 80px from the left on macOS (16px elsewhere);
  - command pill (36px, max 420px) immediately left of the view-mode toggle;
  - on macOS the bar is a drag region and controls are `no-drag`; Windows and Linux keep the native frame with no drag region.
- **First-run hint:**
  - `RailHint` evaluates once on first mount;
  - it shows only when the state is `rail`, `expandOnHover` is on, the mode is Classic, the hint was not seen and `window.__E2E__` is not true;
  - it dismisses on hover-expand, pin, Esc or after 8s, through `dismissHint()`.

## Cross-Story Dependencies

- Builds on Epic 86:
  - `navRailSlice`, `persistedPref`, `selectNavRailState`
  - `selectModalOpen`, `useLayerPresence` / `selectLayerOpen`
  - `isTextEntryTarget`, `useShellShortcuts`
  - `useShellContext` / `activeNavRoute`, `navigateClassic`
  - `RailBoundary` / `railRegistry`
  - the graph Esc handler
  - the `useNavigate` ban on `components/sidebar/`
- 87.1 goes first: tokens and the colour-check baseline. 87.3 and 87.10 empty that baseline.
- 87.2 migrates e2e to the `sidebar` / `sidebar-nav-link-*` ids before 87.3 rebuilds the sidebar.
- 87.3's frame is the base for 87.4, 87.6, 87.8, 87.10 and 87.11.
- 87.5 adds the column and the `enhancementSidebarOpen` writer:
  - 87.6 lands the column-priority rule and the stored-`pinned`-withheld e2e;
  - 87.8 adds the exclusion announcements and the inverted tooltip;
  - 87.12 adds keyboard access to the native view.
- 87.6 adds the controller and the narrow rule, and 87.7 the width default.
- 87.8 adds ⌘B, `statusSlice` and `utils/platform.ts`, which 87.9 and 87.11 reuse.
- 88.1 makes `announce` audible. 88.2 and 88.3 replace the footer's activity card and offline indicator and add `ui/shadcn/popover.tsx`, `data-shell-popover` and the `holdOpen` caller.
