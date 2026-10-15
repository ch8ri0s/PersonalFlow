---
stepsCompleted:
  [
    step-01-validate-prerequisites,
    step-02-design-epics,
    step-03-create-stories,
    step-04-final-validation,
  ]
program: app-shell-nav-rail
epicNumbering: 'from 86 (renumbered 2026-10-05 from 69–71: 69–79 are taken on origin/dev bfcd163d0 and 80–85 by the uncommitted Assistant Front-End reconciliation in worktree silky-flint, sprint-change-proposal-2026-10-05)'
inputDocuments:
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-10-02/DESIGN.md
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-10-02/EXPERIENCE.md
  - _bmad-output/planning-artifacts/architecture/architecture-PersonalFlow-shell-2026-10-03/ARCHITECTURE-SPINE.md
  - _bmad-output/planning-artifacts/architecture/architecture-PersonalFlow-shell-2026-10-03/shell-explainer.html
  - _bmad-output/planning-artifacts/architecture.md
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md
---

# PersonalFLOW - Epic Breakdown: App Shell and Navigation Rail

## Overview

This document provides the complete epic and story breakdown for the PersonalFLOW application shell program: one `AppShell` mounted above the Classic/Graph switch, and the new left navigation rail (64px rail, hover-expand that pushes content, pin, ⌘B). It decomposes the requirements from the PRD, the UX design contract (DESIGN.md + EXPERIENCE.md) and the shell architecture spine into implementable stories.

Scope note: the features behind each navigation entry (duplicates review, search, graph view, bookmarks, settings panels, import progress) already exist. This program delivers the shell, its navigation surfaces and their states; it does not re-implement those features.

## Requirements Inventory

### Functional Requirements

Only the PRD (`prds/prd-PersonalFlow-2026-01-28/prd.md`) requirements this program serves are listed. The shell is the entry point for each; the stories cover the shell surfaces, not the underlying features.

FR5: Users can view AI-detected duplicate contacts and decide whether to merge, dismiss, or defer each suggestion — served by the Duplicates nav item and its pending-count badge
FR6: Users can search for contacts by name, email, company, or any stored observation using text search — served by the top-bar command pill (⌘K)
FR40: Users can use all core features (CRUD, search, graph traversal) without any network connectivity — served by the offline row and the offline/back-online announcements
FR43: Users can configure application preferences (language, display settings) — served by the pin preference and the Settings toggle "Expand sidebar on hover"
FR54: Users can view a network visualization showing how contacts and companies are connected — served by the Network nav item (switches to Graph mode) and Graph-mode shell parity
FR58: Users can save or bookmark discovered relationship paths for future reference — served by the Bookmarks nav item (built but filtered out of the nav today)
FR72: Users can monitor the progress of data import operations including entity count and completion status — served by the activity status row and activity popover
FR74: Users can create a new entity directly from a search context when no existing match is found — served by the top-bar command pill (⌘K)

Out of scope: FR57 (recently and frequently visited entities) is not addressed by the shell UX contract and is not covered by this program.

### NonFunctional Requirements

NFR-A1: Full keyboard navigation — all features accessible without mouse input; tab order logical and consistent across all views
NFR-A2: Screen reader compatibility — semantic HTML structure, ARIA labels on interactive elements, status announcements for async operations
NFR-A3: Color contrast — text meets WCAG 2.1 AA contrast ratios (4.5:1 for normal text, 3:1 for large text)
NFR-A4: Focus indicators — visible focus state on all interactive elements for keyboard users
NFR-A5: No information conveyed by color alone — icons, labels, or patterns supplement color indicators

### Additional Requirements

From the shell architecture spine (`architecture-PersonalFlow-shell-2026-10-03`, final). Decision ids are cited so stories can reference them. No starter template applies (brownfield).

- AR1 (AD-101): One `AppShell` as the element of a pathless react-router layout route renders the top bar, sidebar frame and footer, `<main id="shell-main">`, AI chat panel, contextual drawer, feedback widget, update notification, global add modals, command palette and the hoisted `TooltipProvider`; `AppLayout` and `GraphLayout` are deleted; `Toaster` and the global confirmation modal stay in `App.tsx`; no route classes on `<body>`; the slot carries `data-slot-mode`; graph canvas and graph rail controls load with `React.lazy`.
- AR2 (AD-102): The `viewMode` layout branch exists only in the content slot (`<Outlet />` in Classic, graph canvas in Graph); welcome, onboarding and OAuth callback render outside the shell and take precedence over a stored Graph mode; the onboarding gate stays on `/` and `/dashboard` and is evaluated in `AppRoutes` before the shell mounts.
- AR3 (AD-103): Content never imports `layout/` (ESLint `no-restricted-imports` added with the feature); rail content comes from `layout/railRegistry.ts` (`classic` static, `graph` lazy, no props); `data-rail-item` marks only nav items and, in Classic, Settings; in Graph mode nothing carries it (the view-mode radiogroup and Settings are separate Tab stops, D4); `components/sidebar/GraphSidebar.tsx` is deleted.
- AR4 (AD-104): Sidebar state lives in a new `navRailSlice` (persisted `sidebarMode`, `expandOnHover`, `railHintSeen`; facts `pointerInside`, `focusInside`, `holdCount`; controller-committed `hoverExpanded`, `focusLatch`, `transitioning`; `viewportNarrow`, `viewportCompact`); one selector `selectNavRailState` returns the exact `data-state` strings; `selectPinPressed` / `selectPinAvailable` / `selectPinBlockReason` feed the pin and Menu button; `useSidebar`, the `density` and `contextVariant` props and `getSidebarVariant` are deleted.
- AR5 (AD-105): Intents record facts only; one controller hook `useNavRailController` owns the 150ms / 300ms timers, the resize listener, the commit actions and every guard (narrow viewport, expand-on-hover off, modal open, popover hold, contact-detail LinkedIn column priority); the sidebar root ref is shared by `AppShell` with the frame and the controller.
- AR6 (AD-106): One persistence helper `stores/ui/persistedPref.ts` (`readPref(name, schema, fallback)`, `writePref(name, value)`, raw string values, `personalflow:` prefix, defaults never written); the legacy `personalflow:sidebarCollapsed` key is migrated (written to `sidebarMode` first, then removed) in the change that deletes `useSidebar`.
- AR7 (AD-107): One shell `keydown` listener for ⌘K, ⌘⇧A, ⌘B; only ⌘B has the text-entry guard (`hooks/ui/isTextEntryTarget.ts`, replacing `isEditableTarget`) and yields to `selectModalOpen`; all graph `Escape` handling merges into one capture-phase handler owned by `KnowledgeGraphView`, so it runs on the Graph-mode canvas and the Classic `/network` page alike, and yields to modals, Radix layers, shell popovers, menus, the hidden-count disclosure and non-graph dialogs; command-palette open state moves to `modalSlice`; no Electron menu accelerator for shell shortcuts.
- AR8 (AD-108): The shell owns the global add modals; post-create only closes; the graph canvas subscribes to `kg:change` and refetches; `graphRefreshTrigger` / `triggerGraphRefresh` are deleted.
- AR9 (AD-109): Content measures its own container; the graph canvas `ResizeObserver` calls `scheduleRefresh()` and never `resetView`; the body-class effect and `layout.css` `margin-right` rules are deleted; content may read `data-sidebar-transitioning` only to pause work.
- AR10 (AD-110): `layout/SlotBoundary.tsx` wraps the slot (Suspense + error boundary, reset on pathname and view-mode change); rail content has its own Suspense/error boundary; Go-home uses `navigateClassic('/')`; Graph mode's load-error UI lives in `graph-mode/`.
- AR11 (AD-111): One always-mounted visually hidden `role="status"` region in the sidebar footer; announcements via `announce(key, params)` in `stores/ui/statusSlice.ts`; 1s coalesce and 3s clear owned by the region; `useShellAnnouncements` detects activity and connectivity transitions; `OfflineIndicator` and `ActivitySection` lose their own live regions.
- AR12 (AD-112): `hooks/ui/useShellContext.ts` derives `currentPage`, `selectedEntityId`, `activeNavRoute`; Graph mode wins over the pathname; nav `aria-current` comes only from `activeNavRoute`.
- AR13 (AD-113): Rail and view-mode-toggle navigation never move focus; only palette navigation focuses `#shell-main` (via `onCloseAutoFocus`); pages render no `<main>`. The other shell focus moves are named: the skip link, the last-card dismissal, the forwarded `escape` and a detach of the focused native view (to the "LinkedIn profile" stop), the D6 exclusion (focus follows the opener) and narrowing with both open (to "Enrich" only if focus was inside the column).
- AR14 (AD-114): Every shell colour and width token is a `--shell-*` CSS custom property per palette and mode in `globals.css`, consumed through `@theme inline` utilities; no hex, `dark:` hex or arbitrary values in shell components.
- AR15 (AD-115): `selectModalOpen` (from `modalCount` + `commandPaletteOpen`) is the only modal check; `useModalPresence(open)` in every modal primitive including `UndoConfirmationDialog` and `ConflictResolutionDialog`; non-modal popovers and menus report through `useLayerPresence(open)` / `selectLayerOpen`, which `selectModalOpen` ignores; the contact-detail LinkedIn column writes `enhancementSidebarOpen` on open, close and unmount.
- AR16 (AD-116): `navigateClassic(path)` is the only exit from Graph mode; `lastClassicRoute` is removed; pagination resets only when leaving Graph mode; palette, footer Settings, node detail, graph navigation hooks, `OAuthCallback` and onboarding completion call it; ESLint bans `useNavigate` in `graph-mode/`, `components/CommandPalette/`, `components/RelationshipGraph/`, `components/sidebar/`, `hooks/domain/useGraphNavigation.ts`.
- AR17 (AD-117): `RailHint` owns the first-run hint display; the flag lives in `navRailSlice` with `dismissHint()` as sole writer; shown once, evaluated on first mount; suppressed when `window.__E2E__` (set by an e2e init script).
- AR18 (Conventions): Popovers use `@radix-ui/react-popover` 1.1.23 via `ui/shadcn/popover.tsx` (sibling Radix packages bumped so one dismissable-layer / focus-scope copy is installed); router imports from `react-router-dom` v7; shortcut labels from `formatShortcut` / `isMac` in `utils/platform.ts` using `window.electron.platform`; test ids are stable kebab-case with state in `data-state`, legacy ids kept one release as hidden inert children.
- AR19 (Migration staging): `AppLayout` and `GraphLayout` may be replaced in separate changes; no-prop adapters may wrap the old sidebars until the new rail lands; `announce` is a no-op until the status region mounts; every step leaves the app working.
- AR20 (Inherited, parent AD-3/4/5/16/20): the shell adds no IPC channel except two for the LinkedIn view (AD-115): the renderer → main invoke channel `kg:linkedin-tab:focus` and the main → renderer key-forwarding event `linkedin-tab:key-forwarded`, each through the AD-4 ritual (`ipcChannelAllowlist.ts`, typed operation, contract snapshot, `npm run validate:ipc`); renderer stays unprivileged; camelCase in React; views refresh from `kg:change`; `check:components` size limits apply to every shell file.
- AR21 (AD-118): Background activity has one store: `activitySlice` (activity list, session-only dismissals, stage timestamps, `loaded`) fed by `useActivitySync`, mounted once by `AppShell`, the only subscriber feeding the list and the only emitter of activity toasts (one per `toast`-tier completion or failure); fetch merges by id on every mount; cancel and retry call `activityDirectClient`, dismiss is local; silent-tier items are excluded from counts; `useDuplicateScanProgress` keeps its own read-only subscription; `useActivityCenter` is replaced.

### UX Design Requirements

Extracted from DESIGN.md and EXPERIENCE.md (241 items; UX-DR213–UX-DR235 added 2026-10-05 from the readiness re-run decisions and the UX update's review follow-ups; UX-DR236–UX-DR241 added 2026-10-05 from the readiness gate decisions D1–D3 and D5–D7). Where a UX-DR and an architecture requirement (AR) describe the same mechanism, the AR wins on implementation detail (e.g. UX-DR113's graph resize is implemented as AR9's `scheduleRefresh()`).

#### Design tokens & palette binding

UX-DR1: Bind the shell surface tokens per mode: `sidebar-bg` and `topbar-bg` `#F0F2F6` light / `#060E18` dark; `content-bg` `#FBFBFF` light / `#060E18` dark; `sidebar-border` `#E4E9EE` light / `#092C4C` dark. In dark mode the shell/content boundary is carried by `sidebar-border-dark` and the inset container radius, not tone. [source: DESIGN § Colors]
UX-DR2: Bind the navigation text tokens: `nav-fg` `#092C4C` light / `#E4E9EE` dark (label and icon colour; 12.69:1 / 15.86:1 on `sidebar-bg`) and `nav-fg-muted` `#2F6B9D` light / `#6BA3D6` dark (section labels, status-row secondary text, rest colour of the pin and top-bar icons; 5.05:1 / 7.23:1 on the sidebar). [source: DESIGN § Colors]
UX-DR3: Bind `nav-hover-bg` `#F0EBE8` light / `#1E1C1D` dark: 8% (light) / 10% (dark) of the palette accent (`--action-primary`; orange in `default`) over the sidebar, pre-flattened — in `default` equal to the live `--sidebar-accent`, but derived from `--action-primary` on every palette (`nav-fg` on it 12.03:1). [source: DESIGN § Colors; § Colors › Palette derivation]
UX-DR4: Bind `nav-active-bg` `#F0E6DE` light / `#352A22` dark: 14% (light) / 20% (dark) of the palette accent (orange in `default`) over the sidebar (`nav-fg` on it 11.57:1 light, 11.42:1 dark), stronger than the hover tint so a hovered active row still reads as active; strength recorded by the Rule A decision (2026-10-04). [source: DESIGN § Colors]
UX-DR5: Bind `nav-active-bar` `#C56F13` light (derived amber, decision 2026-10-04: brand orange lightness-adjusted in OKLCH to ≥ 3:1 on `sidebar-bg` and `nav-active-bg`) / `#F2994A` dark (deliberately not shared across modes); raw brand orange `#F2994A` is not used for the active bar or the pressed state in light mode. [source: DESIGN § Colors; § Colors › Palette derivation]
UX-DR6: Bind `accent-orange` `#F2994A` and `accent-orange-deep` `#E07740` (palette-invariant hexes) for the `default` brand-mark 135° gradient and the "FLOW" wordmark on every palette; in `default` dark `accent-orange` is also the active bar / pressed pin and the graph-stats numerals; `accent-orange-fg` `#092C4C` is the only text colour ever placed on orange (the brand glyph is white on the gradient). [source: DESIGN § Colors]
UX-DR7: Bind count-badge tokens `badge-bg` `#D4183D` light / `#DC2626` dark (the live `--destructive`) with `badge-fg` `#FFFFFF` (5.25:1 light, 4.82:1 dark); the mock's `#E5484D` (3.91:1) must not be used. [source: DESIGN § Colors]
UX-DR8: Bind the rail badge-dot token `badge-dot` `#D4183D` light / `#F87171` dark (decision 2026-10-02), used for the rail badge dot and the status row's "failed" dot: 4.68:1 on `sidebar-bg` and 4.27:1 on `nav-active-bg` light; 7.00:1 on `sidebar-bg-dark` and 5.04:1 on `nav-active-bg-dark`. [source: DESIGN § Colors]
UX-DR9: Bind the background-activity tokens `status-progress` `#2563EB` light / `#60A5FA` dark (dot and progress fill; 4.61:1 light, 7.62:1 dark) and `status-track` `#E4E9EE` light / `#122338` dark (tonal progress track); status is blue so it never competes with the orange accent. [source: DESIGN § Colors]
UX-DR10: Bind the offline tokens `offline-fg` / `offline-bg` `#92400E` / `#FFFBEB` light (warning-800, about 6.9:1; the live warning-600 on warning-50 at 3.07:1 is not used) and `#FBBF24` / `#301D15` dark (11.61:1 on the sidebar). [source: DESIGN § Colors]
UX-DR11: Bind `focus-ring` `#3F88C5` in both modes (shadcn `ring`; 3.38:1 light / 5.11:1 dark on the sidebar), always drawn as a 2px ring with 2px offset so it never merges with the active tint. [source: DESIGN § Colors]
UX-DR12: Bind the inverted shell-tooltip tokens `tooltip-bg` / `tooltip-fg` `#092C4C` / `#FFFFFF` light (14.23:1) and `#E4E9EE` / `#092C4C` dark (11.64:1) as a variant, not a global change to the live surface-coloured `TooltipContent`. [ASSUMPTION] [source: DESIGN § Colors]
UX-DR13: Bind the segmented-control tokens `toggle-track` / `toggle-thumb` `#E4E9EE` / `#FBFBFF` light and `#17304A` / `#1E3D59` dark. [source: DESIGN § Colors]
UX-DR14: Bind the command-pill tokens `pill-bg` / `pill-border` `#FBFBFF` / `#D7DCE4` light and `#0C1928` / `#092C4C` dark; the light fill is `content-bg` (not `muted/50`, which would vanish on the same-tone top bar). [ASSUMPTION] [source: DESIGN § Colors]
UX-DR15: Use pure black `overlay-shadow` `#000000` at low alpha as the shadow colour for every shell shadow, never navy. [source: DESIGN § Elevation & Depth]
UX-DR16: Bind every shell colour token to a CSS custom property in `globals.css` with per-palette values in `:root`, `.dark` and every `[data-palette]` block, so the four `PalettePicker` palettes (`default` / `navy` / `ocean` / `slate` × light / dark) keep working; per-palette values follow DESIGN § Colors › Palette derivation (Rule A, decision 2026-10-04: surface and text tokens reference the palette's variables, accent-derived tokens are the recorded hex; the active-row tint is 14% / 20% of the palette's `--action-primary` over the sidebar); arbitrary-hex Tailwind classes are forbidden (the live `ViewModeToggle` `dark:bg-[#17304A]` is the anti-pattern to remove). Property naming follows the architecture spine. [source: DESIGN § Colors › Implementation binding; § Colors › Palette derivation]
UX-DR17: Contrast for all four palettes in both modes is recorded in DESIGN § Colors › Palette derivation (Rule A, decision 2026-10-04) and must hold at implementation for the same token pairs and ratio targets as the `default` palette. [source: DESIGN § Colors; § Colors › Palette derivation]
UX-DR18: Produce dark mode from separate `-dark` tokens for every surface, text and badge colour; never derive a dark value by lowering the opacity of a light value or reuse the light active tint in dark; only `accent-orange` and `accent-orange-deep` are shared across modes, plus the `default` palette's `focus-ring` `#3F88C5`; the other palettes use their own `--ring` per mode. [source: DESIGN § Colors]
UX-DR19: Keep one shell accent per palette — the palette's action colour (`--action-primary`; orange in `default` and `navy`, decision 2026-10-04) — used in exactly three places: the brand-mark gradient (accent → derived deeper stop, decision 2026-10-05; the "FLOW" wordmark stays brand orange), the 2px active-row bar plus its tinted row, and the pressed state of the pin / Menu button; never as a fill behind navigation text (the solid orange active pill is retired), never for hover, status, progress, offline or any top-bar state. [source: DESIGN § Brand & Style; § Colors › Palette derivation]
UX-DR20: Use Rethink Sans as the only shell font family; Hedvig Letters Serif (display family) must not appear anywhere in the shell. [source: DESIGN § Typography]
UX-DR21: Author shell type sizes in px against the 14px app root (`--font-size: 14px`, 1rem = 14px; 10px = 0.714rem, 11px = 0.786rem, 12px = 0.857rem, 15px = 1.071rem); no shell token may render below the 10px floor, and no rem re-authoring without recomputing against 14. [source: DESIGN § Typography]
UX-DR22: Apply navigation type tokens: `nav-label` 14px/500/1.25, `nav-label-active` 14px/700/1.25 (weight is part of the active state), `nav-section` 10px/600/1.2/0.08em uppercase — the only all-caps role in the shell. [source: DESIGN § Typography]
UX-DR23: Apply satellite type tokens: `tooltip` 12px/500/1.3, `tooltip-kbd` 11px/500/1, `badge` (rail) 10px/600/1, `badge-flyout` 12px/600/1 (tabular digits), `status-row` 12px/500/1.3 ("41%"), `status-row-strong` 12px/600/1.3 ("2 running"). [source: DESIGN § Typography]
UX-DR24: Apply brand and top-bar type tokens: `brand-wordmark` 15px/800/1/0.1em, `brand-wordmark-prefix` 11px/400/1, `toggle-label` 12px/500/1, `toggle-label-on` 12px/600/1, `pill-text` 14px/400/1.25. [source: DESIGN § Typography]
UX-DR25: Apply the radius scale: `sm` 6px (tooltip, active-bar end-caps, pin, Menu button pressed square, brand-lockup small mark, kbd chips), `md` 8px (top-bar icon buttons, segmented thumb, command pill, offline row), `lg` 10px = `--radius` (nav rows, rail items, segmented track, flyout right edge), `xl` 16px (inset shell container, sidebar bottom corners `rounded-b-2xl`), `full` (count badge, rail dot, status dot, progress bar); nothing in the shell is a sharp rectangle except the top bar. [source: DESIGN § Shapes]
UX-DR26: Define the shell geometry tokens: `shell-inset` 6px, `shell-gap` 6px, `topbar-height` 52px, `traffic-light-clearance` 80px, `rail-width` 64px, `flyout-width` 200px, `pinned-width` 264px (rail + flyout), `edge-hotzone` 6px. [source: DESIGN § Layout & Spacing]
UX-DR27: Define the rail rhythm tokens: `rail-padding-x` 12px, `rail-item` 40px (row width on the rail), `nav-item-height` 36px, `nav-item-gap` 2px, `nav-item-padding-x` 10px, `nav-icon-gap` 10px, `section-gap` 12px, `icon-size` 16px (single icon size in every state), on the 4px product spacing scale (4 · 8 · 12 · 16 · 20 · 24 · 32px). [source: DESIGN § Layout & Spacing]
UX-DR28: Define the satellite geometry tokens: `tooltip-offset` 10px, `badge-min-width` 18px, `badge-height` 16px, `badge-flyout-height` 20px, `badge-dot` 7px, `status-bar-height` 4px, `status-row-height` 28px, `offline-row-height` 28px, `topbar-icon` 32px, `pill-height` 36px, `pill-max-width` 420px, `active-bar-width` 2px, `active-bar-inset-y` 7px. [source: DESIGN § Layout & Spacing]
UX-DR29: Retire the live `spacious` density variant (44px): the shell has one density with 36px rows (`h-9`, matching live `--sidebar-item-height`) (decision 2026-10-02). [source: DESIGN § Layout & Spacing]
UX-DR30: Render the window as an inset rounded container (6px `shell-inset` on all four sides, `rounded.xl` 16px corners) sitting on the sidebar tone, so sidebar, top bar and chrome read as one material and the content area is the brighter card inside it. [source: DESIGN § Brand & Style]
UX-DR31: Lay out columns left to right as sidebar · content · optional contextual drawer · optional AI chat panel, separated by the 6px `shell-gap`, with the 52px top bar spanning all columns. [source: DESIGN § Layout & Spacing]
UX-DR32: Keep the shell flat (tone in light, hairline + inset radius in dark); elevation is used only to signal a temporary panel (the hover-expanded flyout), and the rail, pinned sidebar and top bar carry no shadow. [source: DESIGN § Elevation & Depth]
UX-DR33: Restrict shell motion to the sidebar width transition (180ms ease-out), the label fade/slide that accompanies it, the contact-detail LinkedIn column width transition (180ms ease-out), the activity popover's open/close, the 120ms tooltip fade and the segmented-thumb slide; never animate content-column layout or icon positions; every one of these is instant or removed under reduced motion (UX-DR143, UX-DR222). [source: DESIGN § Do's and Don'ts]

#### Shell components

UX-DR34: sidebar-rail (visual): 64px wide (`rail-width`), `sidebar-bg` fill, 1px `sidebar-border` right edge, 12px horizontal padding, `rounded.xl` bottom corners; anatomy top to bottom: 34px brand mark, VIEWS items, divider, SMART LISTS items, divider, LIBRARY items, flexible spacer, status row (dot only), offline row (dot only), Settings. [source: DESIGN § Components › sidebar-rail]
UX-DR35: sidebar-rail item geometry: each rail row is 40px (`rail-item`) wide × 36px (`nav-item-height`) tall with a 16px icon centred, using `nav-item` colours; the pointer hit area is the full 64px rail width (the 12px padding belongs to the target). [source: DESIGN § Layout & Spacing]
UX-DR36: sidebar-rail section collapse: on the rail each section label collapses visually to a 1px `sidebar-border` divider with 4px vertical margin, `aria-hidden`; the label text is not rendered at 0px font but stays in the DOM as `sr-only`. [source: DESIGN § Components › sidebar-rail]
UX-DR37: sidebar-rail dot-collapse rule: an item with a count badge shows a 7px `badge-dot` dot 6px from the row's right edge and 7px from its top, with a 1.5px ring in the row's own background (`sidebar-bg` at rest, `nav-active-bg` when active); the number is never shown on the rail, the dot has no label of its own, and it disappears the moment the flyout opens (the full badge takes over). [source: DESIGN § Components › sidebar-rail; EXPERIENCE § Components › sidebar-rail]
UX-DR38: sidebar-rail (behaviour): render `<nav aria-label>` (`sidebar.navLandmark`, "Main navigation") inside the sidebar `<aside>` in both Classic and Graph mode; the rail is 64px and never resizes; each item carries an `aria-label` (label, or `navigation.itemWithCount` when badged) and no per-item tooltip. [source: EXPERIENCE § Components › sidebar-rail]
UX-DR39: One geometry, one DOM: the rail never changes width; in `hover-expanded` and `pinned` the same rail is the left 64px of the 264px expanded panel, every row keeps the 40 × 36px geometry, icons never shift, scale or re-centre, and the flyout / pinned panel are the same DOM with labels toggled visible, so focus never moves when the panel opens or closes. [source: DESIGN § Components; EXPERIENCE § Components › sidebar-flyout]
UX-DR40: sidebar-flyout (visual): the right 200px of the expanded panel, `sidebar-bg` fill, shadow `1px 0 3px rgba(0,0,0,0.04), 4px 0 16px rgba(0,0,0,0.04)` light / `1px 0 4px rgba(0,0,0,0.3), 6px 0 20px rgba(0,0,0,0.25)` dark (the live `SIDEBAR_SHADOW_LIGHT/DARK`) and `rounded.lg` 10px top-right and bottom-right corners, only while `hover-expanded`; elevation toggles instantly at the end of the open transition and at the start of the close. [source: DESIGN § Elevation & Depth; EXPERIENCE § Interaction Primitives › Push transition]
UX-DR41: sidebar-flyout contents: a 40px header row with the brand lockup and the pin control, section labels, row labels, count badges with numbers, status-row text and progress bar, offline label and Settings label; labels fade and slide in (opacity 0→1, translateX −8px→0) over the same 180ms as the push transition. [source: DESIGN § Components › sidebar-flyout]
UX-DR42: sidebar-pinned (visual): in-flow at 264px (`pinned-width`), `sidebar-bg` fill, 1px `sidebar-border` right edge, no shadow, right radius 0 so it joins the top bar; identical contents to the flyout with the pin in its pressed state; pinning only removes elevation and never moves anything. [source: DESIGN § Components › sidebar-pinned]
UX-DR43: sidebar-pinned (behaviour): the pinned panel never auto-collapses on navigation, pointer leave or `Esc`; it exits only via the pin, the Menu button, `⌘B`, a window narrower than 1024px, or the contact-detail LinkedIn column holding the rail below 1400px (UX-DR231; the stored preference is kept and re-applied when the column closes); content stays pushed while the AI chat panel or drawer is open. [source: EXPERIENCE § Components › sidebar-pinned]
UX-DR44: nav-item (visual states): rest = transparent background, `nav-fg` label in `nav-label`, icon glyph at 70% opacity (opacity on the glyph only, never the label); hover = `nav-hover-bg`, icon 100%, 200ms colour transition; focus-visible = 2px `focus-ring` ring with 2px offset inside the row radius. [source: DESIGN § Components › nav-item]
UX-DR45: nav-item disabled state: transparent background, `nav-fg-muted` at 50% opacity — not used today, reserved for feature-flagged items. [ASSUMPTION] [source: DESIGN § Components › nav-item]
UX-DR46: nav-item geometry: height 36px, radius `rounded.lg` 10px, padding-x 10px, 16px icon, 10px icon→label gap, label truncates with ellipsis, badge pinned right, 2px vertical gap between rows, 12px above each section label. [source: DESIGN § Components › nav-item]
UX-DR47: nav-item (behaviour): render as a router `Link`, or a `button` for Network (switches to Graph); set `aria-current="page"` on the active item using a segment-aware match (`path === p || path.startsWith(p + '/')`; Dashboard matches `/` exactly; Network is never current); always carry `aria-label`; no tooltip. [source: EXPERIENCE § Components › nav-item]
UX-DR48: nav-item-active (visual): row background `nav-active-bg`; a 2px (`active-bar-width`) × (36px − 2 × 7px `active-bar-inset-y`) bar in `nav-active-bar`, flush to the row's left edge with `rounded.sm` end-caps; label switches to `nav-label-active` (700); icon at 100% opacity; hovering an active row does not change its background; on the rail the row carries tint + bar + full-opacity icon (no bold), so the bar alone must clear 3:1. [source: DESIGN § Components › nav-item-active]
UX-DR49: nav-item-active (behaviour): exactly one item (or none) is active, derived from the current path via the segment-aware match and never set by a click; clicking the active item re-navigates to the surface root (e.g. `/contacts/:id` → `/contacts`); on Not Found / dev routes and in Graph mode no item is `aria-current`, and in Graph mode the checked Graph segment of `view-mode-toggle` is the location indicator. [source: EXPERIENCE § Components › nav-item-active]
UX-DR50: nav-badge (visual): pill in `badge-bg` / `badge-fg`, `rounded.full`; rail spec min-width 18px, height 16px, `badge` type (replaced on the rail by the dot); flyout/pinned spec height 20px, `badge-flyout` type, right-aligned in the row; counts above 99 render `99+`; a count of 0 hides the badge entirely (no empty pill). [source: DESIGN § Components › nav-badge]
UX-DR51: nav-badge (behaviour): shown on Duplicates (and Re-check Queue once a count source is wired); the count is part of the parent item's accessible name via `navigation.itemWithCount` ("Duplicates, 3 pending"), with the real count even when `99+` is displayed; updates in real time via the existing count hook with no animation on change. [source: EXPERIENCE § Components › nav-badge; State Patterns › 99+ badge]
UX-DR52: nav-section-label (visual): `nav-section` type (10px/600/0.08em uppercase) in `nav-fg-muted`, 12px padding-top, left-aligned to the label column; on the rail it collapses to the 1px divider. [source: DESIGN § Components › nav-section-label]
UX-DR53: nav-section-label (behaviour): non-interactive; the label element stays in the DOM in every state (`sr-only` on the rail) and the group `<ul>` always references it via `aria-labelledby`, so a screen reader hears "Views, list, 4 items" in any visual state; only the decorative rail divider is `aria-hidden`. [source: EXPERIENCE § Components › nav-section-label]
UX-DR54: brand-mark (visual): 34px square, 9px radius, 135° gradient from the per-palette `brand-mark-from` to `brand-mark-to` stop (`accent-orange` → `accent-orange-deep` in `default`; UX-DR221), 22px white symbol glyph, glow shadow `0 2px 8px` in the from-stop at 35% alpha (`rgba(242,153,74,0.35)` in `default`; UX-DR230) in both modes; top of the rail, centred, 12px top margin. [source: DESIGN § Components › brand-mark; § Elevation & Depth]
UX-DR55: brand-mark (behaviour): non-interactive `role="img"` named "PersonalFLOW", not in the tab order, no tooltip; lives in the shared sidebar frame so a Classic ⇄ Graph switch does not re-mount it. [source: EXPERIENCE § Components › brand-mark]
UX-DR56: brand-lockup (visual): in the flyout header, a 22px mark (`rounded.sm`, same gradient, 14px glyph) + two-line wordmark "Personal" (`brand-wordmark-prefix`, `nav-fg` at 50% opacity) over "FLOW" (`brand-wordmark`, `accent-orange`); the pin sits at the far right of the same 40px header row; the 22px mark is hidden on the rail. [source: DESIGN § Components › brand-lockup]
UX-DR57: brand-lockup (behaviour): wordmark spans are `aria-hidden` (including the orange "FLOW", a decorative logotype exempt under SC 1.4.3 at 1.99:1) inside a `role="img"` wrapper named "PersonalFLOW"; the header row's only control is the pin; the lockup is not a link to Dashboard. [ASSUMPTION] [source: EXPERIENCE § Components › brand-lockup; DESIGN § Colors]
UX-DR58: activity-status-row (visual, running): replaces the sidebar activity card; one 28px row: 8px `status-progress` dot · "N running" (`status-row-strong`, `nav-fg`) · "NN%" right-aligned (`status-row`, `nav-fg-muted`); beneath it a 4px bar, track `status-track`, fill `status-progress`, `rounded.full`; hover `nav-hover-bg`; on the rail only the dot remains, centred. [source: DESIGN § Components › activity-status-row]
UX-DR59: activity-status-row (visual, failed and empty): failed → the dot turns `badge-dot` and the strong text reads "1 failed", with the bar showing running progress only if something is still running, else no bar; empty → no dot, "No background activity" in `nav-fg-muted`, no bar, hidden entirely on the rail. [source: DESIGN § Components › activity-status-row]
UX-DR60: activity-status-row (behaviour): a plain `<button aria-haspopup="dialog" aria-expanded>` (read on focus; the button is not a live region) that opens `activity-popover`, with `aria-label` = `activity.statusAria_one/_other` while items run and none failed, `activity.statusAriaFailed_one/_other` only when items failed and none run, `activity.statusAriaMixed` when both apply, and `activity.statusAriaFinished_one/_other` when only finished cards remain; "running" = items with `status` `running` or `pending` (UX-DR237), percent = mean of their `progressPercent` with each pending item adding 0; any item with `status === 'failed'` takes priority in the row text and keeps the row interactive; empty state is non-interactive text; placed in the footer above the offline row and Settings. [source: EXPERIENCE § Components › activity-status-row]
UX-DR61: activity-popover (visual): `content-bg` fill, 1px `sidebar-border`, `rounded.lg`, 320px wide, shadcn `shadow-md`; up to five activity cards (existing card styling unchanged) and a footer "View all activity" text link (`activity.viewAll`; `nav-fg-muted`, hover `nav-fg`); dark uses `content-bg-dark` / `sidebar-border-dark`; no dedicated route behind it (decision 2026-10-02). [source: DESIGN § Components › activity-popover]
UX-DR62: activity-popover implementation: built on `@radix-ui/react-popover` (`role="dialog"`, `aria-label` = `activity.title`) as a new `ui/shadcn/popover.tsx`; the hand-rolled `ui/Popover.tsx` (no role, no focus-in/return, no `side="right"`) must not be reused. [source: EXPERIENCE § Components › activity-popover]
UX-DR63: activity-popover placement: `side="right"`, `align="end"` with its bottom edge aligned to the status row's bottom — to the right of the status row when `pinned` or `hover-expanded`, to the right of the rail in `rail`; never upward (the extras mock's upward placement is superseded). [source: EXPERIENCE § Components › activity-popover; DESIGN § Components › activity-popover]
UX-DR64: activity-popover open/close and focus: opens on click / `Enter` / `Space` on the status row; closes on `Esc`, outside click or the row again; on open, focus goes to the first focusable control in the first card (Retry / Dismiss / View / Cancel), else to the dialog element (`tabindex="-1"`); on close, focus returns to the row — except the auto-close when the user dismisses the last card, where the row no longer exists as a button and focus moves to the mode's focus target (UX-DR218). [source: EXPERIENCE § Components › activity-popover]
UX-DR65: activity-popover content: up to five cards, newest first; failed and completed cards keep their Retry / Dismiss / View actions inside the popover and are never lost. [source: EXPERIENCE § Components › activity-popover]
UX-DR66: activity-popover "View all activity" expands the same popover to the full scrollable list (no route). [ASSUMPTION] [source: EXPERIENCE § Components › activity-popover]
UX-DR67: activity-popover hold-open: while open, the popover holds `hover-expanded` open like the focus latch does; closing it restarts the 300ms leave timer. [source: EXPERIENCE § Components › activity-popover]
UX-DR68: offline-row (visual): 28px row, `rounded.md`, `offline-bg` fill, `offline-fg` text + 14px WifiOff icon; on the rail an 8px `offline-fg` dot with no fill; absent entirely when online (no placeholder space). [source: DESIGN § Components › offline-row]
UX-DR69: offline-row (behaviour): purely visual (`aria-hidden`); mounts when `isOnline === false` above Settings and unmounts when back online; the rail amber dot is not focusable and has no tooltip; the announcement comes only from the always-mounted shell status region. [source: EXPERIENCE § Components › offline-row]
UX-DR70: sidebar-pin (visual): 26px square icon button, `rounded.sm`; rest `nav-fg-muted`; hover `nav-hover-bg` + `nav-fg`; pressed (pinned) = filled pin glyph in `nav-active-bar` on a `nav-active-bg` square (3.01:1 light, 6.26:1 dark); focus-visible 2px `focus-ring`; below 1024px a 50% opacity disabled look; hidden with `visibility: hidden` on the rail (never removed). [source: DESIGN § Components › sidebar-pin; § Colors]
UX-DR71: sidebar-pin (behaviour): `<button aria-pressed>` in the flyout header; accessible name = tooltip = `sidebar.pin` "Pin sidebar" / `sidebar.unpin` "Unpin sidebar" + kbd hint from `formatShortcut('B')`; click toggles `pinned`; once the sidebar is expanded it is a tab stop reachable with `Tab` from the Menu button or `Shift+Tab` from the nav; tooltip opens to the right at 10px offset. [source: EXPERIENCE § Components › sidebar-pin; DESIGN § Components › tooltip]
UX-DR72: topbar (visual): 52px tall, `topbar-bg`, full width above all columns; zones: `topbar-menu-button` at left; centred cluster = `command-pill` (both modes, decision 2026-10-03) immediately left of `view-mode-toggle` with an 8px gap; right cluster of `topbar-icon-button`s with 4px gaps and 16px right padding; 1px `sidebar-border-dark` border-bottom in dark mode. [source: DESIGN § Components › topbar]
UX-DR73: topbar light border: no border-bottom in light mode (tone separates it). [ASSUMPTION] [source: DESIGN § Components › topbar]
UX-DR74: topbar right-cluster order: theme · notifications · AI chat panel toggle (`⌘⇧A`). [source: EXPERIENCE § Components › topbar]
UX-DR75: topbar-icon-button (visual): 32px square, `rounded.md`, 16px icon; rest `nav-fg-muted`; hover `nav-hover-bg` + `nav-fg`; pressed/open state (AI chat panel open) uses the product's blue accent pair unchanged from the live app (not the palette accent `--action-primary`); focus-visible 2px `focus-ring`. [source: DESIGN § Components › topbar-icon-button]
UX-DR76: topbar-icon-button (behaviour): ghost icon buttons (theme menu, notifications, AI chat panel toggle), each with `aria-label` and a Radix tooltip below (300ms); the AI chat panel toggle exposes `aria-pressed` while the panel is open and receives focus back when the panel closes; `WebkitAppRegion: no-drag`. [source: EXPERIENCE § Components › topbar-icon-button]
UX-DR77: topbar-menu-button (visual): the pin's twin, a `topbar-icon-button` (32px, `rounded.md`, 16px PanelLeft icon, rest `nav-fg-muted`, hover `nav-hover-bg` + `nav-fg`); while the sidebar is pinned it takes the same pressed treatment as the pin (`nav-active-bar` glyph on `nav-active-bg`); below 1024px a 50% opacity disabled look. [source: DESIGN § Components › topbar-menu-button]
UX-DR78: topbar-menu-button (behaviour): `<button aria-pressed>` mirroring `pinned`; accessible name = tooltip = `sidebar.pin` / `sidebar.unpin` (toggling with state) + kbd hint `formatShortcut('B')`; tooltip below; click toggles the pin exactly like the pin control and `⌘B`; hovering it never hover-expands; `WebkitAppRegion: no-drag`; `accessibility.toggleSidebar` ("Toggle sidebar") is dropped from the shell so one state has one name on both controls. [source: EXPERIENCE § Components › topbar-menu-button; § Voice and Tone]
UX-DR79: view-mode-toggle (visual): track `toggle-track`, `rounded.lg`, 2px padding; sliding thumb `toggle-thumb`, `rounded.md`, shadow `0 1px 2px rgba(9,44,76,0.12)` light / `0 1px 2px rgba(0,0,0,0.4)` dark; two segments "Classic" / "Graph" with 14px icons; on-segment `toggle-label-on` (600) in `nav-fg`, off-segment `toggle-label` (500) in `nav-fg-muted` (hover → `nav-fg`); the thumb slides 200ms ease-out; the 1.18:1 thumb is not relied upon (weight + colour + `aria-checked` carry the state). [source: DESIGN § Components › view-mode-toggle; § Elevation & Depth]
UX-DR80: view-mode-toggle (behaviour): a WAI-ARIA `radiogroup` with `aria-checked` segments and roving tabindex; `←` / `→` switch; switching to Graph calls `switchToGraph()` and the URL keeps the Classic location; switching to Classic calls `navigateClassic()` and stays on that URL; the sidebar mode is shared across the switch. [source: EXPERIENCE § Components › view-mode-toggle]
UX-DR81: command-pill (visual): in the top bar immediately left of `view-mode-toggle`; 36px tall, max-width 420px (it shrinks before the toggle does), `rounded.md`, 1px `pill-border`, `pill-bg` fill; 14px Search icon · "Search or create…" (`pill-text`, `nav-fg-muted`) · kbd chip "⌘K" / "Ctrl+K" (`tooltip-kbd` type, 1px `pill-border`, `topbar-bg` fill); hover → text `nav-fg`, fill `toggle-track`; focus-visible 2px `focus-ring`; no shadow at rest. [source: DESIGN § Components › command-pill; § Layout & Spacing]
UX-DR82: command-pill hover shadow `0 1px 2px rgba(9,44,76,0.06)` in light mode only (none in dark). [ASSUMPTION] [source: DESIGN § Elevation & Depth]
UX-DR83: command-pill (behaviour): a button (`WebkitAppRegion: no-drag`) that opens the command palette exactly like `⌘K`; the content-column trigger is removed (decision 2026-10-02); shows the platform-correct kbd chip. [source: EXPERIENCE § Components › command-pill]
UX-DR84: command-pill is rendered in Classic and Graph mode (decision 2026-10-03; supersedes the Classic-only [ASSUMPTION]). [source: EXPERIENCE § Components › command-pill; DESIGN § Components › command-pill]
UX-DR85: tooltip (visual): shell variant `variant="inverted"` on `ui/Tooltip.tsx`: `tooltip-bg` fill, `tooltip-fg` text, `rounded.sm`, padding 4px 8px, `tooltip` type, optional trailing kbd in `tooltip-kbd` at 70% opacity; no shadow; fades 120ms with no scale animation; dark inverts to `tooltip-bg-dark` / `tooltip-fg-dark`. Placement: pin → right (10px offset); Menu button and top-bar icon buttons → below; first-run hint → right of the rail's first item; graph view-mode descriptions → right of the row. [source: DESIGN § Components › tooltip]
UX-DR86: tooltip (behaviour): Radix Tooltip inside one `TooltipProvider` hoisted to the shell (`delayDuration=300`); opens on hover after 300ms and on focus after 0ms; closes on blur, pointer leave or `Esc`; never opens on click; content = accessible name (+ kbd hint when a shortcut exists), and when content equals the name the content span is `aria-hidden`. [source: EXPERIENCE § Components › tooltip]
UX-DR87: tooltip no-rail-tooltip rule: no tooltip ever names a rail nav item — the live per-item rail tooltips are removed (the 150ms hover and focus-expand reveal the real label first), rail nav items carry `aria-label` only; the graph view-mode tooltip is a description shown only while the panel is expanded; `title=` is never used. [source: EXPERIENCE § Components › tooltip; DESIGN § Do's and Don'ts]
UX-DR88: graph-rail (visual parity): Graph mode reuses `sidebar-rail`, `sidebar-flyout`, `sidebar-pin`, `nav-item`, `nav-item-active`, `brand-mark`, `brand-lockup` and the same footer (activity status row, offline row, Settings) with identical tokens; it has no Network item and no classic nav groups; its rail items are the two graph view modes, "Work Relationships" / "Tag Linked" (title case, `graphMode.sidebar.*` values), styled as nav-items whose checked state uses the `nav-item-active` treatment (replacing the live `action-primary/20` square); no Duplicates badge/dot; status and offline dots remain. [source: DESIGN § Components › graph-rail]
UX-DR89: graph-rail Network-stats tiles: shown in the flyout only, as two `status-track` tiles with numerals in `nav-fg` in light (11.64:1; the live orange numerals at 1.82:1 are replaced) and `accent-orange` in dark (7.13:1). [source: DESIGN § Components › graph-rail; § Colors]
UX-DR90: graph-rail view-mode descriptions (`graphMode.sidebar.workRelationshipsDesc` / `tagLinkedDesc`) are not visible rows (rows stay 36px): they are `sr-only` text referenced by each radio's `aria-describedby`, plus a shell tooltip to the right of the row only while the panel is `pinned` or `hover-expanded` (decision 2026-10-02) — the one tooltip on a nav row, describing rather than naming. [source: EXPERIENCE § Components › graph-rail; DESIGN § Components › graph-rail]
UX-DR91: graph-rail (behaviour): the same shell, state machine and storage key — the rail's content slot inside the one shell, not a second sidebar; content is a `radiogroup` (`aria-label` = `graphMode.sidebar.viewModeGroup`) of the two items with `aria-checked`, `↑`/`↓` selecting within the group only (selection follows focus) and `Tab` leaving the group; no `aria-current` anywhere; footer Settings calls `navigateClassic('/settings')`; existing `title=` attributes are removed. [source: EXPERIENCE § Components › graph-rail]
UX-DR92: edge-hotzone: an invisible 6px (`edge-hotzone`) strip on the window's left edge that triggers hover-expand with the same 150ms timer as the rail; it is an extension of the rail, not a separate control. [source: DESIGN § Layout & Spacing; EXPERIENCE § Sidebar state machine]

#### Sidebar state machine & interaction timing

UX-DR93: Resolve the effective sidebar state as: `pinned` if the preference is `pinned`, window width ≥ 1024px and the contact-detail LinkedIn column is not holding the rail (open below 1400px, UX-DR231); else `hover-expanded` if `hoverExpanded || focusLatch`; else `rail`; expose it on the sidebar root as `data-state="rail|hover-expanded|pinned"`. [source: EXPERIENCE § Sidebar state machine; § Test hooks]
UX-DR94: Hold sidebar mode in a new `uiStore` slice `navRailSlice` (not the existing `sidebarSlice`, which owns the right-hand panels): persisted `sidebarMode: 'rail' | 'pinned'` plus transient `hoverExpanded`, `focusLatch` and `transitioning`; the Menu button, pin, `⌘B`, hot-zone, activity-popover hold and graph canvas all read this one source; the legacy `useSidebar` hook is deleted. [source: EXPERIENCE § Foundation › State owner]
UX-DR95: The rail is in-flow in all three states; `hover-expanded` and `pinned` both push content to 264px; only `hover-expanded` carries elevation. [source: EXPERIENCE § Sidebar state machine]
UX-DR96: rail → hover-expanded on pointer rest of 150ms inside the rail (hover intent), only while `expandOnHover` is on; no velocity heuristic; a pointer merely crossing the rail on its way to the traffic lights does not open the flyout. [source: EXPERIENCE § Sidebar state machine; § Interaction Primitives › Hover intent]
UX-DR97: rail → hover-expanded immediately (no delay) when keyboard focus enters the sidebar from outside — edge-triggered `focusin` whose `relatedTarget` is outside the `<aside>` and whose target matches `:focus-visible` — setting `focusLatch`; a pointer click that focuses an item does not set the latch, focus returning from the activity popover does not count as entering, focus moves within the sidebar never re-trigger, and the latch clears only on `focusout` to an outside target or on `Esc`. [source: EXPERIENCE § Sidebar state machine]
UX-DR98: With `expandOnHover` off, pointer rest, the hot-zone and keyboard focus entry are no-ops (sidebar stays `rail`); labels are reachable only via pin / Menu button / `⌘B`, which still work. [source: EXPERIENCE § Sidebar state machine]
UX-DR99: rail → pinned via the Menu button or `⌘B` / `Ctrl+B` (decision 2026-10-02): these toggle the pin, not `hover-expanded`; the change is announced by the shell status region. [source: EXPERIENCE § Sidebar state machine]
UX-DR100: Below 1024px the pin is unavailable (owner of the rule): pin and Menu button are `aria-disabled` but still focusable, activation is a no-op, their name stays "Pin sidebar" / "Unpin sidebar" with `sidebar.pinTooNarrow` as description (`aria-describedby`) and tooltip (decision 2026-10-05), `⌘B` is a visual no-op announced once by the status region, and the stored `pinned` preference is kept but not applied. [source: EXPERIENCE § Sidebar state machine › rail (< 1024px)]
UX-DR101: hover-expanded → rail 300ms after the pointer leaves rail + flyout, only if `focusLatch` is clear and the activity popover is closed; the timer resets on re-entry. [source: EXPERIENCE § Sidebar state machine; § Interaction Primitives]
UX-DR102: `Esc` with focus inside the sidebar and no popover/modal open collapses `hover-expanded` → rail immediately and clears `focusLatch`, with focus kept on the same item (now icon-only, keeping its `aria-label`, no tooltip); subsequent focus moves within the sidebar (`↑`/`↓`/`Home`/`End`/`Tab` to the status row) do not re-expand; the latch re-arms only when focus leaves and re-enters. [source: EXPERIENCE § Sidebar state machine]
UX-DR103: Activating a nav item with the keyboard (`Enter` / `Space`) keeps the panel `hover-expanded`: the destination mounts, focus stays on the item and the latch holds until focus leaves or `Esc`; the shell does no route-change focus management. [source: EXPERIENCE § Sidebar state machine]
UX-DR104: Activating a nav item with the pointer leaves the panel `hover-expanded`: the destination mounts under the open panel and it collapses on pointer-leave after the usual 300ms; there is no "collapse on activation" rule. [source: EXPERIENCE § Sidebar state machine]
UX-DR105: hover-expanded → pinned via pin, Menu button or `⌘B`: shadow and right radius are removed in place with no width change (already 264px); announced. [source: EXPERIENCE § Sidebar state machine]
UX-DR106: Unpin (pin, Menu button or `⌘B` from `pinned`) goes to `hover-expanded` if the pointer or focus is inside the sidebar, else `rail` — unpin never snaps the panel shut under the pointer; announced. [source: EXPERIENCE § Sidebar state machine]
UX-DR107: pinned → rail (forced) when the window drops below 1024px; the stored preference stays `pinned` and is re-applied when width is ≥ 1024px; a `hover-expanded` panel is unaffected by crossing 1024px either way while the pin / Menu button flip between enabled and `aria-disabled` immediately. [source: EXPERIENCE § Sidebar state machine]
UX-DR108: While a modal is open (`selectModalOpen`: Radix `Dialog`, ⌘K palette), hover intent, the hot-zone, focus-expand and `⌘B` are suppressed, the current state is frozen, a pending hover-open timer is cancelled, and `Esc` belongs to the dialog. [source: EXPERIENCE § Sidebar state machine; § Interaction Primitives]
UX-DR109: Persist `sidebarMode` in `localStorage["personalflow:sidebarMode"]` ∈ {`"rail"`, `"pinned"`} as one global local value — never synced, never per route, never per display size (decision 2026-10-02); `hoverExpanded` and `focusLatch` are never persisted; the mode is read synchronously before first paint (no rail→pinned flash). [source: EXPERIENCE § Foundation › Persistence; § Sidebar state machine › Persistence; § State Patterns › Cold load]
UX-DR110: Migrate the legacy `personalflow:sidebarCollapsed` key once, in the slice initializer synchronously before first paint, then delete it: `"true"` (including values written by the old < 768px resize handler) → `rail`; `"false"` → `pinned`; absent → width-based default (`window.innerWidth` on mount > 1400 → `pinned`, else `rail`); the old < 768px writer is removed (replaced by the < 1024px forced-rail rule). [source: EXPERIENCE § Sidebar state machine › Persistence]
UX-DR111: Push transition: the sidebar's in-flow width animates 64px ⇄ 264px over 180ms ease-out and the content column reflows by 200px; labels fade/slide over the same 180ms; the sidebar is the only element whose width transitions; content width is `window − inset×2 − 264 − gap` when expanded. [source: EXPERIENCE § Interaction Primitives › Push transition; DESIGN § Layout & Spacing]
UX-DR112: Push reflow mitigations 1–3: animate `width` on the sidebar element only, never `margin`/`padding` on content; keep the content column fluid (`min-width: 0`, `flex: 1`) so it reflows without mid-transition scrollbars; set `data-sidebar-transitioning` on `transitionstart`, clear it on `transitionend`, mirrored as `transitioning` in the slice, so pages may pause their own enter animations. [source: EXPERIENCE § Interaction Primitives › Push transition]
UX-DR113: Push reflow mitigation 4 (graph canvas owner): the Sigma container observes its own size with a `ResizeObserver` and resizes/refreshes with the camera's graph-space centre preserved — never `resetView` — so the canvas is neither clipped mid-transition nor recentred by 100px on every hover-expand; it does not depend on a sibling's `transitionend`; it is never created while its container is 0px wide (`useContainerWidthReady` keeps gating first paint). [source: EXPERIENCE § Interaction Primitives › Push transition; § State Patterns › Graph canvas during push]
UX-DR114: No overlay fallback for hover-expand at any width, including below 1024px (decision 2026-10-02); if push jitter is unacceptable on 13-inch displays, the lever is a shorter or instant width change, never an overlay. [source: EXPERIENCE § Interaction Primitives › Push transition]
UX-DR115: Fixed sidebar widths: no drag-resize of the sidebar, no route-dependent sidebar width, and no right-click menus in the shell this round. [source: EXPERIENCE § Interaction Primitives › Mouse; Banned]

#### Information architecture & navigation

UX-DR116: VIEWS group (`sidebar.sectionViews`) contains, in order: Dashboard → `/dashboard` (also active on `/`; new nav item), Contacts → `/contacts` (active for `/contacts/:id`), Companies → `/companies` (active for `/companies/:id`), Network. [source: EXPERIENCE § Information Architecture › Surfaces and nav groups]
UX-DR117: The Network nav item switches view mode to Graph (`switchToGraph`) — the same action as the top-bar toggle — and never targets the `/network` page route; it is never `aria-current` (decision 2026-10-02). [source: EXPERIENCE § Information Architecture]
UX-DR118: SMART LISTS group (`sidebar.sectionSmartLists`) contains Duplicates → `/duplicates` (count badge = pending duplicate groups, dot on rail), AI Suggestions → `/suggestions`, Re-check Queue → `/recheck-queue` (no badge until a pending-count source exists, decision 2026-10-02; when wired, same dot/number rules as Duplicates). [source: EXPERIENCE § Information Architecture]
UX-DR119: AI Suggestions shows no badge this round (count source not wired). [ASSUMPTION] [source: EXPERIENCE § Information Architecture]
UX-DR120: New LIBRARY group labelled `sidebar.sectionLibrary` containing Bookmarks → `/bookmarks` (active for `/bookmarks/:id`). [source: EXPERIENCE § Information Architecture]
UX-DR121: Footer items: the activity status row (a status button opening `activity-popover`, not a nav item, no route), the offline row (when offline) and Settings → `/settings`; in Graph mode Settings calls `navigateClassic('/settings')`. [source: EXPERIENCE § Information Architecture]
UX-DR122: Merge History is not a nav item: it is reached via the Duplicates page tab (`/duplicates?tab=history`); `/merge-history` and `/batch-review/:batchId` redirect to Duplicates. [source: EXPERIENCE § Information Architecture › Every route]
UX-DR123: Settings gains an "Expand sidebar on hover" toggle (`sidebar.expandOnHover`, default on, decision 2026-10-02), persisted in renderer `localStorage["personalflow:sidebarExpandOnHover"]` through the `uiStore` slice, not the settings store. [source: EXPERIENCE § Information Architecture; § Foundation › State owner]
UX-DR124: Shell-less routes: `/welcome`, `/onboarding/gmail`, `/onboarding/linkedin`, `/onboarding/manual`, `/onboarding/complete` and `/oauth/callback` render outside the shell with no nav, and take precedence over a stored Graph mode. [source: EXPERIENCE § Information Architecture › Every route; § Foundation]
UX-DR125: No-nav routes inside the shell: `/contacts/:id` (Contacts stays `aria-current`), `/companies/:id` and `/bookmarks/:id` (their list item active), `/organizations` → redirect `/companies`, `/reports` → redirect `/network` (the `/network` page is reachable only via that redirect), `/dev/error-boundary-test` (development only, no item active), `*` Not Found (no item active). [source: EXPERIENCE § Information Architecture › Every route]
UX-DR126: `/import-contacts` has no nav item; it is reached from Contacts page actions / onboarding. [ASSUMPTION] [source: EXPERIENCE § Information Architecture › Every route]
UX-DR127: Graph mode (any shell route while `viewMode === 'graph'`) renders graph content under the same shell: the rail's content slot shows the graph view-mode group, no nav item is `aria-current`, and the footer is unchanged. [source: EXPERIENCE § Information Architecture › Every route]
UX-DR128: Support each closure-table journey: duplicates → Duplicates badge/dot; network → Network → Graph mode; settings without a mouse → keyboard; background work → status row → activity popover; offline → offline row / rail dot; find or create → top-bar command pill / `⌘K`; persistent labels → pin / `⌘B`; past merges → Duplicates › History tab. [source: EXPERIENCE § Information Architecture › Closure table]

#### State patterns

UX-DR129: Cold load (sidebar): badge counts arrive async — no badge until the count resolves, and never a skeleton on the rail. [source: EXPERIENCE § State Patterns › Cold load]
UX-DR130: Cold load (status row): hidden until `selectActivityLoaded` is true (AD-118), then empty text or running row — no flash of "No background activity" before data. [source: EXPERIENCE § State Patterns › Cold load]
UX-DR131: Empty activity: the status row shows "No background activity" (`activity.statusEmpty`), non-interactive, hidden on the rail. [source: EXPERIENCE § State Patterns › Empty activity]
UX-DR132: Running activity: the status row shows "N running · NN%" + bar and the rail shows the blue dot; click opens `activity-popover`. [source: EXPERIENCE § State Patterns › Running activity]
UX-DR133: After the last running task completes, the status row shows "N finished" (`activity.statusFinished_one/_other`) and stays a button until every card is dismissed; finished-only shows the hollow ring on the rail (UX-DR238, superseding the earlier no-rail-dot [ASSUMPTION]) (decision 2026-10-05, replaces the 5s / opened-once empty rule). [source: EXPERIENCE § State Patterns › Running activity, Finished activity]
UX-DR134: Failed activity: "1 failed" takes priority over "N running", with a `badge-dot` dot on the row and on the rail; the row stays interactive and the popover keeps the failed card's Retry / Dismiss / View until the user acts. [source: EXPERIENCE § State Patterns › Failed activity]
UX-DR135: Offline: the offline row appears above Settings (visual, `aria-hidden`), the rail shows the amber dot, and nothing in the nav is disabled (all surfaces are local-first); when the flyout is open the row reads "Offline" inside it, and it disappears on reconnection. [source: EXPERIENCE § State Patterns › Offline; § Key Flows › Flow 1 failure path]
UX-DR136: Responsive default when no preference is stored: < 1024px → `rail` forced; 1024–1400px → `rail` (hover-expand available, labels from the 200px flyout); Graph and Classic mode share the same widths and defaults; minimum supported window width is 1024px. [source: EXPERIENCE § Responsive & Platform]
UX-DR137: Default `pinned` for windows wider than 1400px when no preference is stored. [ASSUMPTION] [source: EXPERIENCE § Responsive & Platform]
UX-DR138: Narrow window (< 1024px): sidebar forced to `rail`; hover-expand still works and still pushes (no overlay fallback, decision 2026-10-02); pin, Menu button and `⌘B` follow the below-1024px rule. [source: EXPERIENCE § State Patterns › Narrow window]
UX-DR139: Expand on hover off: with Settings › "Expand sidebar on hover" off, pointer hover, the hot-zone and keyboard focus entry never expand the rail; the sidebar is only `rail` or `pinned` (toggled by pin / Menu button / `⌘B`); the first-run hint is suppressed; a Tab-through never reflows the page and a magnifier user never loses the viewport (non-hover path for magnifier and tremor users). [source: EXPERIENCE § State Patterns › Expand on hover off; § Accessibility Floor]
UX-DR140: First run after upgrade: a one-time hint in the shell tooltip variant, anchored to the right of the rail's first item, reading `sidebar.firstRunHint` ("Hover the rail for labels · Pin with ⌘B"); shown once per install on the first launch of the new shell, only when the resolved mode is `rail` and `expandOnHover` is on; dismissed by the first hover-expand, pin, `Esc`, or after 8s; never shown again (`localStorage["personalflow:railHintSeen"]`); suppressed when that key is set or `window.__E2E__` is true. [source: EXPERIENCE § State Patterns › First run after upgrade]
UX-DR141: Graph mode: the rail's content slot shows the graph view-mode group while the frame, brand mark, footer, width and mode are untouched — a Classic ⇄ Graph switch moves the sidebar by 0px because the shell is mounted once above the switch; no nav item is `aria-current`; dots per graph-rail. [source: EXPERIENCE § State Patterns › Graph mode; § Foundation › Architecture constraint; § Key Flows › Flow 2]
UX-DR142: Graph fails to load (Sigma init error or empty graph): the shell and rail stay mounted, the content slot shows an inline error (`graph.loadError`) with a "Back to Classic" action (`graph.backToClassic`) that restores the route, and the top-bar toggle still works. [source: EXPERIENCE § State Patterns › Graph fails to load; § Key Flows › Flow 2 failure path]
UX-DR143: Reduced motion (`prefers-reduced-motion: reduce`): the sidebar width change is instant (a single resize for the graph canvas), labels appear without slide, the segmented thumb jumps, and the tooltip fade is removed; hover-intent (150ms) and leave (300ms) delays are unchanged; no information is conveyed by motion alone. [source: EXPERIENCE § State Patterns › Reduced motion; § Interaction Primitives › Push transition; § Accessibility Floor]
UX-DR144: Dark mode: every shell component swaps to its `-dark` tokens and the flyout uses the dark shadow; the theme follows the top-bar theme control (light / dark / system). [source: EXPERIENCE § State Patterns › Dark mode]
UX-DR145: Focus inside, pointer out: the sidebar stays `hover-expanded` while `focusLatch` is set and collapses after the 300ms timer once focus leaves the sidebar, unless `Esc` already collapsed it. [source: EXPERIENCE § State Patterns › Focus inside, pointer out]
UX-DR146: AI chat panel open: the AI chat panel takes width first and the sidebar push still applies; the content column may hit `min-width: 0` (pages own their own min widths). [source: EXPERIENCE § State Patterns › AI chat panel open]
UX-DR147: Contact detail + LinkedIn column (`/contacts/:id`, decision 2026-10-04): an "Enrich" button in the contact header opens the former LinkedIn tab's content as an in-flow right column, 380px wide (350px below 1400px), with suggested updates shown in the column and kept while it is open; the LinkedIn tab is removed; at ≥ 1400px column and sidebar push both apply; below 1400px the open column takes priority: the sidebar stays `rail` (no pointer or hot-zone hover-expand, a stored `pinned` not applied until the column closes) while keyboard focus-expand still works; pin, Menu button and `⌘B` are unavailable meanwhile (UX-DR213); the column width animates 180ms ease-out (instant under reduced motion); below 760px of content the header actions go icon-only; the native profile view is shown only while nothing can draw over it ("swap in place", decision 2026-10-05). [source: EXPERIENCE § State Patterns › Contact detail + LinkedIn column]
UX-DR148: Not Found / dev routes: no item is `aria-current`; everything else in the shell behaves normally. [source: EXPERIENCE § State Patterns › Not Found / dev routes]

#### Keyboard & focus

UX-DR149: Tab order follows the visual order (decision 2026-10-05): "Skip to content" link → Menu button → command pill → view-mode toggle (one stop) → theme → notifications → AI chat panel toggle → pin (only when expanded; `visibility: hidden` on the rail so the order never mutates) → the nav roving set (one stop; entry = the `aria-current` item, else Dashboard) → status row button (when interactive) → content. In Graph mode the view-mode `radiogroup` takes the nav set's place as one stop (`↑` / `↓`, `Home` / `End` inside the radios), footer Settings is the next, separate stop before the status row, and `Home` / `End` → Dashboard / Settings applies only in Classic (decision 2026-10-05). [source: EXPERIENCE § Interaction Primitives › Keyboard]
UX-DR150: Rail roving focus: `↑` / `↓` move between items across groups, Settings included, with roving tabindex and one tab stop for the whole nav; `Home` / `End` jump to the first / last item (Dashboard / Settings); inside the graph rail `radiogroup`, `↑` / `↓` select within the group only. [source: EXPERIENCE § Interaction Primitives › Keyboard]
UX-DR151: `Enter` / `Space` on a nav item activates it (navigate, or switch to Graph for Network); focus stays on the item and the panel stays expanded. [source: EXPERIENCE § Interaction Primitives › Keyboard]
UX-DR152: `Esc` inside the sidebar collapses `hover-expanded`; when the graph is shown (Graph mode or the Classic `/network` page) its single `Esc` handler, owned by `KnowledgeGraphView` (AD-107), runs first in the capture phase — if it called `preventDefault()` the sidebar ignores the event, otherwise the sidebar handles it. [source: EXPERIENCE § Interaction Primitives › Keyboard]
UX-DR153: `⌘B` (macOS) / `Ctrl+B` (elsewhere) toggles `pinned` globally except in text editing, announced by the status region, and is a no-op below 1024px; the backslash chord is rejected (Swiss/French keyboards, decision 2026-10-02); `⌘K` / `Ctrl+K` (command palette) and `⌘⇧A` / `Ctrl+Shift+A` (AI chat panel) stay as existing global shortcuts and `⌘Z` does not conflict. [source: EXPERIENCE § Interaction Primitives › Keyboard]
UX-DR154: ⌘B predicate: a `keydown` listener on `window` in the bubble phase intercepts (and only then calls `preventDefault()`) iff `!event.defaultPrevented` (Tiptap/ProseMirror bold wins), the target is not a text-entry target (`closest('input, textarea, [contenteditable="true"], [role="textbox"], [role="combobox"], select, .ProseMirror')`, implemented once as `isTextEntryTarget()` in `hooks/ui/`, replacing the graph hook's `isEditableTarget`), `(metaKey XOR ctrlKey) && !altKey && !shiftKey`, `event.key.toLowerCase() === 'b'` (CapsLock-safe), and no modal is open (`selectModalOpen`). [source: EXPERIENCE § Interaction Primitives › ⌘B predicate]
UX-DR155: `⌘B` / `CmdOrCtrl+B` is never registered as an Electron `Menu` accelerator (it would fire in the main process and defeat text-field precedence); no `setApplicationMenu` call is added, so Electron's default menu (which binds no ⌘B) stays in place. [source: EXPERIENCE § Interaction Primitives › ⌘B predicate]
UX-DR156: `←` / `→` on the view-mode toggle switch Classic / Graph. [source: EXPERIENCE § Interaction Primitives › Keyboard]
UX-DR157: Focus-visible on every shell control is a 2px `focus-ring` ring with 2px offset; the hover tint never substitutes for focus, and the rail's `overflow` must not clip the ring. [source: EXPERIENCE § Interaction Primitives › Focus-visible; DESIGN § Do's and Don'ts]
UX-DR158: The keyboard path is first-class: no hover-only affordance may exist without a keyboard path (banned), and the full Flow 3 sequence — `Tab` to Menu button (tooltip "Pin sidebar ⌘B"), `Tab` into the nav on the `aria-current` item (immediate expand), `End` to Settings, `Enter` (Settings mounts, focus stays, panel stays open), `Tab` into the page (collapse 300ms later with Settings active) — works without a pointer. [source: EXPERIENCE § Interaction Primitives › Banned; § Key Flows › Flow 3]

#### Accessibility & announcements

UX-DR159: WCAG 2.1 AA is the floor: 4.5:1 for text, 3:1 for UI components and state indicators, verified against the flattened per-mode hex pairs in DESIGN › Colors. [source: EXPERIENCE § Accessibility Floor; DESIGN § Colors]
UX-DR160: The active item carries `aria-current="page"` (none in Graph mode); badge counts are announced only as part of the item name, never via a live region, and count changes are not announced. [source: EXPERIENCE § Accessibility Floor]
UX-DR161: Shell status region: exactly one always-mounted, visually hidden (`sr-only`) `<div role="status" aria-live="polite" aria-atomic="true">` inside the sidebar footer in both Classic and Graph mode, in the DOM before any announcement can happen (never mounted with content already present); it is the only live region in the shell — the status row button, the offline row and the tooltips are not live. [source: EXPERIENCE § Shell status region]
UX-DR162: Status region activity announcements: when the running count (`running` + `pending` items, D2) changes → `activity.statusRunning_one/_other` ("2 running"), once per count change (a percent change alone never fires); when the running count (`running` + `pending`) reaches 0 → exactly one announcement matching the row's new text: `activity.statusFailed_one/_other` if any card is failed, else `activity.statusFinished_one/_other` ("2 finished"), never "0 running"; when the user dismisses the last card → `activity.statusEmpty`; when an item transitions to `failed` → `activity.statusFailed_one/_other` ("1 failed"), once per new failure, even while others still run. [source: EXPERIENCE § Shell status region]
UX-DR163: Status region connectivity announcements: `isOnline` → `false` announces `offline.rowAria` ("Offline — changes are saved on this device") once; `isOnline` → `true` announces `offline.backOnline` ("Back online") once. [source: EXPERIENCE § Shell status region]
UX-DR164: Status region pin announcements: pin (pin control, Menu button or `⌘B`) → `sidebar.pinned` ("Sidebar pinned") once per pin (decision 2026-10-02); unpin → `sidebar.unpinned` ("Sidebar unpinned") once per unpin; `⌘B` below 1024px → `sidebar.pinTooNarrow` ("Window too narrow to pin") and `⌘B` while the LinkedIn column holds the rail → `sidebar.pinBlockedByColumn` ("Close the LinkedIn column to pin"), each once per press, coalesced within 1s; hover/focus expansion is never announced. [source: EXPERIENCE § Shell status region]
UX-DR165: Status region timing: changes within 1s coalesce into the latest text; the text is cleared to `""` 3s after each announcement so an identical later message still announces; percent ticks, hover/focus transitions and badge counts are never announced — percent lives only in the status button's visible text and `aria-label`. [source: EXPERIENCE § Shell status region]
UX-DR166: The pressed (pinned) state of the pin and Menu button is perceivable without colour: filled vs outline glyph + `aria-pressed` + the "Unpin sidebar" name, on top of the `nav-active-bar` glyph on `nav-active-bg` (3.01:1 light, 6.26:1 dark). [source: DESIGN § Colors; EXPERIENCE § Accessibility Floor]
UX-DR167: Active indicator contrast: the `nav-active-bar` alone is ≥ 3:1 in both modes — 3.31:1 on `sidebar-bg` and 3.01:1 on `nav-active-bg` light (`#C56F13`), 8.70:1 / 6.26:1 dark — and is still accompanied by the tint, the bold label (flyout/pinned) and `aria-current`. [source: DESIGN § Colors; EXPERIENCE § Accessibility Floor]
UX-DR168: Rail badge dot contrast: the dot uses `badge-dot` with a ring in the row's own background so it stays ≥ 3:1 on an active row in both modes (dark `badge-bg` `#DC2626` would be 2.89:1 on the active row and is not used for the dot). [source: EXPERIENCE § Accessibility Floor; DESIGN § Colors]
UX-DR169: Non-colour state cues: the view-mode toggle's checked segment is carried by `aria-checked`, 600 vs 500 weight and `nav-fg` vs `nav-fg-muted` (the 1.18:1 thumb is not relied on for SC 1.4.11); the command pill is identified by its Search icon, placeholder text and kbd chip (its 1.09:1 fill / 1.23:1 border boundary is not relied on). [source: DESIGN § Colors]
UX-DR170: Minimum hit targets: rail rows 36 × 64px (full rail width as pointer target; exceeds the 24 × 24 SC 2.5.8 minimum), 36px flyout rows, 32px top-bar buttons, 28px status row, 26px pin; the 44px AAA size is not pursued. [NOTE FOR UX] the pin is below the 44px desktop-comfort size; acceptable at AA, flag if AAA is ever pursued. [source: EXPERIENCE § Accessibility Floor]

#### Voice, tone & i18n

UX-DR171: Microcopy: labels are nouns; tooltips are the label plus the shortcut when one exists; status text counts and reports and never cheers — e.g. "Duplicates · 3 pending" (not "You have 3 duplicates waiting for you!"), "2 running · 41%" (not "Working hard on 2 tasks…"), "No background activity" (not "All caught up 🎉"), "Offline — changes are saved on this device" (not "Network error"), "Window too narrow to pin" (not "Pinning disabled"), "Hover the rail for labels · Pin with ⌘B" (not "Tip: did you know…?"), section labels VIEWS · SMART LISTS · LIBRARY (not "My stuff", "Tools", "Other"). [source: EXPERIENCE § Voice and Tone]
UX-DR172: Pin and Menu button share one name per state, "Pin sidebar" / "Unpin sidebar" — never "Lock navigation panel open" or "Toggle sidebar". [source: EXPERIENCE § Voice and Tone]
UX-DR173: Existing key values are used verbatim, never re-cased or shortened: `activity.viewAll` "View all activity", `graphMode.sidebar.workRelationships` "Work Relationships", `graphMode.sidebar.tagLinked` "Tag Linked" (title case), `activity.title` "Activity" (also the popover's dialog name). [source: EXPERIENCE § Voice and Tone]
UX-DR174: Keep existing keys as-is: `navigation.dashboard|contacts|companies|network|duplicates|suggestions|recheckQueue|bookmarks|settings`, `navigation.badge.pending`, `navigation.badge.pendingDuplicates`; `sidebar.sectionViews`, `sidebar.sectionSmartLists`; `accessibility.openCommandPalette`, `accessibility.searchOrCreate`, `accessibility.toggleTheme`, `accessibility.notifications`, `accessibility.toggleAiAssistant`; `viewMode.*`; `offline.indicator`; `activity.title`, `activity.activeCount`, `activity.viewAll`; `graphMode.sidebar.workRelationships|tagLinked|workRelationshipsDesc|tagLinkedDesc|networkStats|nodes|links|viewMode`. [source: EXPERIENCE § Voice and Tone › Existing i18n keys kept as-is]
UX-DR175: Drop `accessibility.toggleSidebar` ("Toggle sidebar") from the shell; the Menu button uses `sidebar.pin` / `sidebar.unpin`. [source: EXPERIENCE § Voice and Tone › Existing i18n keys]
UX-DR176: Keyboard glyphs are never translated: every kbd hint and the `{{shortcut}}` interpolation come from one `formatShortcut('B')` helper (⌘B on macOS, Ctrl+B elsewhere), shared with the command pill's kbd chip. [source: EXPERIENCE § Voice and Tone]
UX-DR177: New key `sidebar.sectionLibrary` — en "Library" / fr "Bibliothèque" — LIBRARY section label. [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR178: New key `sidebar.pin` — en "Pin sidebar" / fr "Épingler la barre latérale" — pin and Menu button tooltip + accessible name (unpressed). [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR179: New key `sidebar.unpin` — en "Unpin sidebar" / fr "Détacher la barre latérale" — pin and Menu button tooltip + accessible name (pressed). [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR180: New key `sidebar.pinTooNarrow` — en "Window too narrow to pin" / fr "Fenêtre trop étroite pour épingler" — pin / Menu button description + tooltip when width < 1024px (the name stays "Pin sidebar"); status-region announcement on a `⌘B` no-op. [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR181: New key `sidebar.firstRunHint` — en "Hover the rail for labels · Pin with {{shortcut}}" / fr "Survolez la barre pour les libellés · Épinglez avec {{shortcut}}" — one-time rail hint; `{{shortcut}}` = `formatShortcut('B')`. [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR182: New key `sidebar.navLandmark` — en "Main navigation" / fr "Navigation principale" — `<nav aria-label>` on the classic and graph rails. [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR183: New key `sidebar.pinned` — en "Sidebar pinned" / fr "Barre latérale épinglée" — status-region announcement on pin. [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR184: New key `sidebar.unpinned` — en "Sidebar unpinned" / fr "Barre latérale détachée" — status-region announcement on unpin. [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR185: New key `sidebar.expandOnHover` — en "Expand sidebar on hover" / fr "Déployer la barre latérale au survol" — Settings toggle label (default on). [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR186: New keys `activity.statusRunning_one` and `activity.statusRunning_other` — en "{{count}} running" / fr "{{count}} en cours" — status row strong text + status-region announcement. [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR187: New keys `activity.statusFailed_one` and `activity.statusFailed_other` — en "{{count}} failed" / fr "{{count}} en échec" — status row strong text (priority over running) + status-region announcement. [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR188: New key `activity.statusPercent` — en "{{percent}}%" / fr "{{percent}} %" — status row right text (visible only, never announced). [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR189: New key `activity.statusEmpty` — en "No background activity" / fr "Aucune activité en arrière-plan" — status row empty state + status-region announcement when the user dismisses the last card (UX-DR218); the running → 0 transition announces `activity.statusFinished_one/_other`, or `activity.statusFailed_one/_other` when a card is failed, instead (UX-DR162, UX-DR233). [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR190: New keys `activity.statusAria_one` / `_other` — en "{{count}} background task(s) running, {{percent}} percent complete" / fr "{{count}} tâche(s) en arrière-plan en cours, {{percent}} pour cent terminé" — status row button `aria-label` while nothing failed (read on focus, not live). [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR191: New key `offline.rowAria` — en "Offline — changes are saved on this device" / fr "Hors ligne — les modifications sont enregistrées sur cet appareil" — status-region announcement on going offline. [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR192: New key `offline.backOnline` — en "Back online" / fr "De nouveau en ligne" — status-region announcement on recovery. [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR193: New key `navigation.itemWithCount` — en "{{label}}, {{count}} pending" / fr "{{label}}, {{count}} en attente" — badged item accessible name (never concatenated fragments), with `_one` / `_other` variants defined. [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR194: New reserved keys (not wired this round) `navigation.badge.pendingRecheck_one` — en "{{count}} pending re-check" / fr "{{count}} revérification en attente" — and `navigation.badge.pendingRecheck_other` — en "{{count}} pending re-checks" / fr "{{count}} revérifications en attente" — Re-check badge. [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR195: New key `graphMode.sidebar.viewModeGroup` — en "Graph view mode" / fr "Mode d'affichage du graphe" — `radiogroup` `aria-label` on the graph rail. [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR196: New key `graph.loadError` — en "The graph could not be loaded." / fr "Le graphe n'a pas pu être chargé." — inline error in the graph content slot. [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR197: New key `graph.backToClassic` — en "Back to Classic" / fr "Revenir au mode classique" — inline graph-error action. [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR198: Plural rule: all new plural keys use i18next v26 `_one` / `_other` suffixes (no `compatibilityJSON: 'v3'`); `_plural` is a dead format in this app, and the dead `navigation.badge.pendingDuplicates_plural` is migrated to `_one` / `_other` in the same change. [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR199: Every new en key must exist in fr (enforced by `tests/unit/architecture/locale-parity.test.ts`). [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR200: `sidebar.aboutPersonalCRM` ("About PersonalCRM") violates branding and is out of scope here; rename it to "About PersonalFLOW" when next touched. [NOTE FOR UX] [source: EXPERIENCE § Voice and Tone › Notes for other consumers]

#### Test hooks

UX-DR201: Keep unchanged test ids: `sidebar-toggle-btn` (Menu button), `view-mode-toggle`, `view-mode-classic`, `view-mode-graph`, `topbar-*`. [source: EXPERIENCE § Test hooks]
UX-DR202: New stable, state-independent test ids on the same element in every state: `sidebar` (root, with `data-state="rail|hover-expanded|pinned"`), `sidebar-nav-link-<route>` (e.g. `sidebar-nav-link-contacts`, `sidebar-nav-link-network`), `sidebar-pin`, `sidebar-activity-status`, `activity-popover`. [source: EXPERIENCE § Test hooks]
UX-DR203: Alias for one release: `sidebar-collapsed`, `sidebar-expanded` (the old id matching the root's current state) and `sidebar-{collapsed|expanded}-content-nav-link-*` (the old state-prefixed id per nav link); e2e page objects `SidebarPage` and `BasePage` migrate to the new ids within the release, then the aliases are removed. [source: EXPERIENCE § Test hooks]
UX-DR204: Rename `content-command-palette-trigger` → `topbar-command-pill`, keeping the old id as an alias for one release. [source: EXPERIENCE § Test hooks]
UX-DR205: Preserve `graph-sidebar-*` test ids (`graph-sidebar-viewmode-*`, `graph-sidebar-stat-*`, …) on the graph rail's content slot. [source: EXPERIENCE § Test hooks; § Components › graph-rail]
UX-DR206: The first-run hint never appears in e2e sessions: it is suppressed when `localStorage["personalflow:railHintSeen"]` is set or `window.__E2E__` is `true` (set by the e2e fixture). [source: EXPERIENCE § Test hooks]
UX-DR207: With no stored key at the 1200px e2e window the resolved mode is `rail`; e2e page objects must not assume an expanded sidebar, and fixtures that need labels set `personalflow:sidebarMode = "pinned"` explicitly. [source: EXPERIENCE § Test hooks]

#### Platform

UX-DR208: Detect the platform via `window.electron.platform`, never `navigator.platform`. [source: EXPERIENCE § Components › topbar; § Responsive & Platform]
UX-DR209: macOS: traffic lights stay top-left; the Menu button sits at 80px (`traffic-light-clearance`) from the left; the whole 52px top bar is a drag region (`WebkitAppRegion: drag`) with interactive zones (Menu button, command pill, view-mode toggle, icon buttons) opting out with `no-drag`; shortcuts render with ⌘. [source: EXPERIENCE § Responsive & Platform; § Components › topbar; DESIGN § Components › topbar]
UX-DR210: Windows / Linux: the app keeps the native frame (no `titleBarStyle`, no `titleBarOverlay` in `windowManager.ts`), so the OS title bar, window controls and Electron's default menu bar sit above the 52px top bar; the top bar has no drag region and no window controls (the extras mock's frame C does not describe the shipped frame); shortcuts render as Ctrl+B / Ctrl+K / Ctrl+Shift+A; the inset rounded container stays. [source: EXPERIENCE § Responsive & Platform]
UX-DR211: Windows / Linux Menu button position: 16px from the left. [ASSUMPTION] [source: EXPERIENCE § Responsive & Platform; DESIGN § Components › topbar-menu-button]
UX-DR212: Touch-only input (Windows touch laptops): nothing is hover-only — the Menu button, the pin and Ctrl+B cover sidebar expansion. [source: EXPERIENCE § Responsive & Platform]
UX-DR213: While the contact-detail LinkedIn column holds the sidebar on the rail (< 1400px, ≥ 1024px), pin is unavailable: pin and Menu button are `aria-disabled` but still focusable, activation is a no-op, their name stays "Pin sidebar" / "Unpin sidebar" with `sidebar.pinBlockedByColumn` as description and tooltip, `⌘B` is a visual no-op announced once, and the stored preference is untouched; below 1024px the too-narrow rule wins (decision 2026-10-05). [source: EXPERIENCE § Sidebar state machine › LinkedIn-column row]
UX-DR214: New key `sidebar.pinBlockedByColumn` — en "Close the LinkedIn column to pin" / fr "Fermez la colonne LinkedIn pour épingler" — pin / Menu button description + tooltip while the column holds the rail; status-region announcement on a `⌘B` no-op. [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR215: New keys `activity.statusAriaFailed_one` / `_other` — en "{{count}} background task(s) failed" / fr "{{count}} tâche(s) en arrière-plan en échec" — status row button `aria-label` when items failed and none run; with running items it is the first half of `activity.statusAriaMixed` (decision 2026-10-05). [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR216: New key `activity.retryFailed` — en "Couldn't retry. Try again later." / fr "Impossible de relancer. Réessayez plus tard." — toast when a Retry from the popover fails (replaces the hardcoded string in `useActivityCenter`). [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR217: New keys `linkedinTab.column.open` (visible label "Enrich" / "Enrichir"), `linkedinTab.column.openLabel` (name and tooltip "Enrich from LinkedIn" / "Enrichir depuis LinkedIn"), `linkedinTab.column.title` ("LinkedIn") and `linkedinTab.column.close` ("Close LinkedIn column" / "Fermer la colonne LinkedIn") for the contact header button, the column heading and its icon-only close button. [source: EXPERIENCE § Voice and Tone › New keys needed; § Components › contact-enrich-button, linkedin-column]
UX-DR218: The activity popover auto-closes only when the user dismisses its last card: focus moves to the mode's focus target (the `aria-current` nav item, else Dashboard, in Classic; the checked view-mode radio in Graph) and the status region says `activity.statusEmpty`; completion never removes a card, and the status row stays a button while the popover is open (decision 2026-10-05). [source: EXPERIENCE § Components › activity-popover › Focus; § Shell status region]
UX-DR219: contact-enrich-button (visual): shadcn `Button` `variant="outline"` `size="sm"` like the other contact header actions, LinkedIn icon + "Enrich"; `aria-expanded` disclosure with the shadcn accent background while the column is open; accessible name and tooltip "Enrich from LinkedIn"; icon-only at the same height, keeping its name, with the shell tooltip, when the contact-details pane (the content column minus the LinkedIn column) is narrower than 760px. [source: DESIGN § Components › contact-enrich-button]
UX-DR220: linkedin-column (visual): in-flow right column, 380px (350px below 1400px), `content-bg`, 1px shadcn `border` on its left edge, no shadow or radius; header row with the "LinkedIn" title in the contact card title style and a ghost icon close button; width animates 180ms ease-out, instant under reduced motion. [ASSUMPTION] header row height and padding match the contact card header. [source: DESIGN § Components › linkedin-column]
UX-DR221: Brand mark gradient per palette: the accent → a derived deeper stop (OKLCH lightness −0.0809, hue and chroma kept) on every non-`default` palette, recorded per palette × mode (navy `#FA9819`→`#D98100` / `#E88A0F`→`#C77403`, ocean `#288086`→`#03686E` / `#3EBDC6`→`#11A3AC`, slate `#5E61F1`→`#4A46D5` / `#818CF8`→`#6A73DC`); `default` keeps `#F2994A`→`#E07740`; defined as `--shell-brand-mark-from` / `--shell-brand-mark-to` (decision 2026-10-05). [source: DESIGN § Colors › Palette derivation, note (5)]
UX-DR222: Reduced motion also covers the LinkedIn column (its width change is instant) and the activity popover (opens and closes without the shadcn fade and zoom). [source: EXPERIENCE § State Patterns › Reduced motion]
UX-DR223: A "Skip to content" link (`shell.skipToContent`) is the window's first Tab stop, `sr-only` until focused, then shown at the top left in the inverted tooltip colours; activating it moves focus to `<main>`; the top bar is the banner landmark and the content column the main landmark (decision 2026-10-05). [source: EXPERIENCE § Components › skip-link; DESIGN § Components › skip-link]
UX-DR224: The LinkedIn column's native profile view is keyboard-reachable through a focusable "LinkedIn profile" stop (`linkedinTab.column.profileStop`); focus leaves the view with `Esc` (to the stop; a second `Esc` closes the column) and `⌘K` / `⌘⇧A` keep working inside it — no keyboard trap (decision 2026-10-05); the forwarding mechanism is UX-DR236 (`Tab` / `Shift+Tab` stay native inside the view and `⌘B` is not forwarded, superseding the earlier edge-forwarding wording). [source: EXPERIENCE § Component Patterns › LinkedIn column › Native profile view]
UX-DR225: When "Check for updates" returns suggestions, a polite live region inside the column announces `linkedinTab.review.found_one/_other`; focus stays on "Check for updates" and the review is the next Tab stop; Apply or Dismiss returns focus to "Check for updates" (decision 2026-10-05). [source: EXPERIENCE § Component Patterns › LinkedIn column › Suggestions review]
UX-DR226: Opening the LinkedIn column moves focus to its heading (`tabindex="-1"`); closing returns focus to "Enrich"; the column stays open across contacts for the session and is not persisted across restarts (decision 2026-10-05). [source: EXPERIENCE § Component Patterns › LinkedIn column › Focus, Open / close]
UX-DR227: Offline, the LinkedIn column still opens and its profile area shows `linkedinTab.column.offline`; "Enrich" stays enabled; "Check for updates" works again once the connection returns (decision 2026-10-05). [source: EXPERIENCE § Component Patterns › LinkedIn column › Offline]
UX-DR228: New key `activity.statusAriaMixed` — "{{failed}}, {{running}}" composed from `activity.statusAriaFailed_*` and `activity.statusAria_*` — status row button `aria-label` when items failed and others run (decision 2026-10-05). [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR229: New keys `shell.skipToContent` ("Skip to content" / "Aller au contenu"), `linkedinTab.column.profileStop` ("LinkedIn profile" / "Profil LinkedIn"), `linkedinTab.column.offline` ("LinkedIn needs a connection. Saved data is unchanged.") and `linkedinTab.review.found_one/_other` ("{{count}} suggested update(s) from LinkedIn"). [source: EXPERIENCE § Voice and Tone › New keys needed]
UX-DR230: The brand-mark glow is `0 2px 8px` in the mark's from-stop at 35% alpha on every palette (`default`: `rgba(242,153,74,0.35)`); dark graph-stats numerals stay `accent-orange` on every palette (decision 2026-10-05). [source: DESIGN § Elevation & Depth; § Colors › Palette derivation, note (5)]
UX-DR231: The effective sidebar state counts the LinkedIn column: `pinned` only if the preference is pinned, width ≥ 1024 and the column is not holding the rail; opening the column below 1400px moves a pinned sidebar to the rail (hover-expanded if the focus latch is set), and closing it or reaching 1400px re-applies `pinned`; neither is announced (decision 2026-10-05). [source: EXPERIENCE § Sidebar state machine]
UX-DR232: New test ids `contact-enrich-btn`, `linkedin-column`, `linkedin-column-close`, `linkedin-profile-stop` and `skip-to-content`; the column body keeps the `linkedin-enrich-*` ids; the LinkedIn tab trigger `contact-tab-linkedin` is removed and the `ContactDetailPage` page object opens the column with `contact-enrich-btn`. [source: EXPERIENCE § Test hooks]
UX-DR233: Finished state: when only finished cards remain the status row reads `activity.statusFinished_one/_other` ("2 finished") with `aria-label` `activity.statusAriaFinished_one/_other`, stays a button, and View / Dismiss on finished cards stay reachable until each is dismissed (decision 2026-10-05). [source: EXPERIENCE § State Patterns › Finished activity; § Voice and Tone › New keys needed]
UX-DR234: The sidebar `<aside>` is named `sidebar.region` ("Sidebar" / "Barre latérale") so it is told apart from the LinkedIn column's `<aside>`. [source: EXPERIENCE § Components › sidebar-rail]
UX-DR235: LinkedIn column refinements: `Esc` closes it unless a popover, menu, dialog or text field in it handles `Esc` first; Enrich carries `aria-controls` only while the column is mounted; if the native view detaches while it holds focus, focus moves to the "LinkedIn profile" stop; the session memory of the open column is separate from `enhancementSidebarOpen`, which is true only while the column is mounted, so it holds the rail nowhere else. [source: EXPERIENCE § Component Patterns › LinkedIn column]
UX-DR236: Keyboard and the native LinkedIn view: `Tab` / `Shift+Tab` stay native inside the view (no script is injected into it); activating the "LinkedIn profile" stop (`linkedin-profile-stop`) calls a new renderer → main invoke channel `kg:linkedin-tab:focus` (`webContents.focus()`); the view's `before-input-event` handler forwards only `Esc`, `⌘K` and `⌘⇧A` (with `preventDefault`) over one new main → renderer event `linkedin-tab:key-forwarded` with payload `{ key: 'escape' | 'cmd-k' | 'cmd-shift-a' }`, and `⌘B` is not forwarded; the renderer calls the actions directly (no synthetic keydown): `escape` focuses the stop (a second `Esc` closes the column), `cmd-k` opens the palette, `cmd-shift-a` runs the AI-chat toggle (decision 2026-10-05, D1). [source: EXPERIENCE § Component Patterns › LinkedIn column › Native profile view]
UX-DR237: Activity status mapping: "running" = items with `status` `running` or `pending` (a pending item adds 0 to the mean percent); "finished" = undismissed `completed` or `cancelled` cards, counted by a new `selectFinishedCount`; `failed` is unchanged (decision 2026-10-05, D2). [source: EXPERIENCE § State Patterns › Running activity, Finished activity]
UX-DR238: Activity marks differ by shape, not colour alone (NFR-A5), on the rail and in the status row: running = filled 8px `status-progress` dot; failed = 8px `badge-dot` dot with a "!" glyph (white in light, `sidebar-bg-dark` in dark, ≥ 3:1 in both); finished = hollow 8px neutral ring; the finished mark stays visible and focusable on the rail (decision 2026-10-05, D3). [source: DESIGN § Components › activity-status-row; EXPERIENCE § State Patterns › Finished activity]
UX-DR239: Skip-link placement: when focused, the "Skip to content" link sits 8px from the top and `{spacing.traffic-light-clearance}` (80px) from the left on macOS, 8px from the left elsewhere, with `-webkit-app-region: no-drag` (decision 2026-10-05, D5). [source: EXPERIENCE § Components › skip-link; DESIGN § Components › skip-link]
UX-DR240: Below 1400px the AI chat panel and the contact-detail LinkedIn column are mutually exclusive: opening one closes the other, focus follows the one that opened, and the shell status region announces `shell.closedChatForLinkedIn` or `shell.closedLinkedInForChat`; at ≥ 1400px both may be open; narrowing below 1400px with both open closes the column (focus to "Enrich" only if it was inside); a column closed by the exclusion ends its session memory (decision 2026-10-05, D6). [source: EXPERIENCE § State Patterns › Contact detail + LinkedIn column; § Shell status region]
UX-DR241: While the LinkedIn column is open (`enhancementSidebarOpen`), the top-right `Toaster` container's right offset is the distance from the window's right edge to the column's left edge + 16px, so toasts never cover the column, also with the AI chat panel open (decision 2026-10-05, D7). [source: EXPERIENCE § State Patterns › Contact detail + LinkedIn column]

### FR Coverage Map

FR5: Epic 87 - Duplicates nav item with pending-count badge (dot on the rail)
FR6: Epic 86 - command palette reachable and navigating correctly from both modes; Epic 87 - command pill in the top bar
FR40: Epic 88 - offline row and offline / back-online announcements
FR43: Epic 87 - pin preference and the "Expand sidebar on hover" Settings toggle
FR54: Epic 86 - Graph mode inside the one shell; Epic 87 - Network nav item and Graph-mode rail parity
FR58: Epic 87 - Bookmarks nav item restored to the rail
FR72: Epic 88 - activity status row and activity popover
FR74: Epic 86 - create-from-search through the palette in both modes; Epic 87 - command pill in the top bar

NFR-A1 (keyboard): Epics 86, 87, 88 · NFR-A2 (screen reader, announcements): Epics 86, 87, 88 · NFR-A3 (contrast): Epic 87 · NFR-A4 (focus): Epics 86, 87 · NFR-A5 (not colour alone): Epics 87, 88

AR1-AR3, AR6-AR10, AR12, AR13, AR15, AR16, AR19, AR20: Epic 86 · AR4, AR5, AR14, AR17, AR18 (test ids, platform, router), AR20 (the two LinkedIn-view IPC additions, Story 87.12): Epic 87 · AR11, AR18 (Radix popover), AR21: Epic 88 (AR11 pin announcements via the Epic 87 slice action)

UX-DRs: the Shell components, Design tokens, Sidebar state machine, Information architecture, Keyboard, Voice and Test hooks groups map to Epic 87, except the activity-status-row, activity-popover and offline-row items and the activity / offline strings, which map to Epic 88; the AppShell, Graph-mode, focus-after-palette and test-environment items map to Epic 86. Story-level traceability is given on each story.

## Epic List

### Epic 86: One shell across Classic and Graph mode

Users switch between Classic and Graph mode without the top bar or sidebar reloading or losing state; Gmail sign-in and onboarding work even when Graph mode was last used; opening a page from Graph mode shows it in Classic instead of a dead click; the graph refreshes after creates; a page error never blanks the whole app.
**FRs covered:** FR6, FR54, FR74 · NFR-A1, NFR-A2, NFR-A4 · AR1-AR4, AR6-AR10, AR12, AR13, AR15, AR16, AR19, AR20
**Notes:** the risky refactor; 10 stories (86.1–86.10) follow the explainer's merge order, each leaving the app working; the current sidebar runs inside the new shell until Epic 87.

### Epic 87: The new navigation rail (hover-expand, pin, ⌘B)

Users get a 64px rail that is always present, expands on hover or keyboard focus by pushing content, and locks open with the pin or ⌘B; the complete navigation (Dashboard, Network, Bookmarks restored, Duplicates with its badge) with a quiet active state; the ⌘K command pill in the top bar; the "Expand sidebar on hover" setting and a one-time first-run hint; the same rail in Graph mode, in light, dark and every palette.
**FRs covered:** FR5, FR6, FR43, FR54, FR58, FR74 · NFR-A1-NFR-A5 · AR3-AR7, AR9, AR11, AR12, AR14-AR18, AR20 (LinkedIn-view IPC additions)
**Notes:** builds on Epic 86; carries most of the 241 UX-DRs; 12 stories (87.1–87.12); the visual feedback boundary before Epic 88.

### Epic 88: Knowing what runs in the background

Users see a compact activity row ("2 running · 41%", with "1 failed" taking priority) that opens a popover to cancel, retry or dismiss tasks, an Offline row, and screen-reader announcements for activity, connectivity and pin changes.
**FRs covered:** FR40, FR72 · NFR-A1, NFR-A2, NFR-A5 · AR5, AR11, AR15, AR18 (Radix popover), AR21
**Notes:** 3 stories (88.1–88.3); builds on the Epic 87 sidebar footer; isolates the `@radix-ui/react-popover` addition and the sibling Radix version bump; replaces the current activity card. All activity state comes from one store, `activitySlice` (AR21).

**Dependencies:** 86 → 87 → 88. Each epic stands alone once its predecessor ships and never needs a later one.

## Epic 86: One shell across Classic and Graph mode

Users switch between Classic and Graph mode without the top bar or sidebar reloading or losing state; Gmail sign-in and onboarding work even when Graph mode was last used; opening a page from Graph mode shows it in Classic instead of a dead click; the graph refreshes after creates; a page error never blanks the whole app. Stories follow the merge order in `shell-explainer.html`: each one leaves the app working, and the current sidebar runs inside the new shell until Epic 87 replaces it.

### Story 86.1: Sidebar state survives a mode switch

As a PersonalFLOW user,
I want the sidebar to keep the same collapsed or expanded state in Classic and Graph mode,
So that the layout does not change under me when I switch modes.

_Covers: AR4 (persisted state and selector), AR6, AR19; UX-DR94 (state owner, pin part), UX-DR109, UX-DR110._

**Acceptance Criteria:**

**Given** the new helper `stores/ui/persistedPref.ts`
**When** a slice calls `readPref(name, schema, fallback)`
**Then** it reads `localStorage["personalflow:" + name]` synchronously, validates the raw string with the Zod `schema`, and returns `fallback` (calling it when it is a function) when the value is missing or invalid
**And** `writePref(name, value)` stores raw strings (enum literal, `true` / `false`), never JSON, and both functions swallow storage errors.

**Given** a new `uiStore` slice `navRailSlice` with persisted `sidebarMode` (`rail` | `pinned`)
**When** no preference is stored
**Then** `sidebarMode` resolves to `pinned`, today's expanded default, and nothing is written to storage; the width-based default arrives in Story 87.7 (decision 2026-10-03), so no user meets an icon-only rail before it has labels on hover
**And** `NAV_PIN_MIN_WIDTH` (1024) and `NAV_DEFAULT_PINNED_MIN_WIDTH` (1400) are exported from `navRailSlice.ts` and no other shell file hardcodes either number.

**Given** a legacy `personalflow:sidebarCollapsed` value of `true` or `false`
**When** the slice initialises
**Then** it writes `personalflow:sidebarMode` as `rail` or `pinned` respectively, and only then removes the legacy key
**And** an absent or invalid legacy value writes nothing, and the migration runs once.

**Given** the selector `selectNavRailState` in `stores/ui/selectors.ts`
**When** `sidebarMode` is `pinned`
**Then** it returns `pinned`; otherwise it returns `rail`
**And** `togglePinned` flips `sidebarMode` and writes it through `writePref`; the narrow-window rule (below 1024px) arrives with the controller's resize listener in Story 87.6.

**Given** the existing Classic sidebar and Graph sidebar
**When** the user collapses the sidebar with the top-bar Menu button (`sidebar-toggle-btn`) in Classic mode and switches to Graph mode and back
**Then** both sidebars show the same state, read from `selectNavRailState` (`pinned` = expanded, `rail` = collapsed), and the Menu button calls `togglePinned`
**And** `useSidebar`, its exports from `hooks/index.ts` and `hooks/app/index.ts`, and the `density` prop are deleted in this story, together with the legacy-key migration, so the old reader and the migration never coexist.

**Given** the unit and e2e suites
**When** they run
**Then** unit tests cover the helper (missing, invalid, function fallback, storage error), the default, the migration (`true`, `false`, absent, invalid) and the selector
**And** the e2e suite passes unchanged, since the default stays expanded at the 1200px test window.

### Story 86.2: One modal-open signal and one text-entry check

As a keyboard user,
I want the command palette and the shell shortcuts to agree on whether a dialog is open or I am typing,
So that a shortcut never acts behind a dialog or steals a keystroke from a text field.

_Covers: AR7 (palette state, text-entry predicate), AR15 (modal and layer presence); NFR-A1._

**Acceptance Criteria:**

**Given** `modalSlice`
**When** this story lands
**Then** it holds `commandPaletteOpen`, `setCommandPaletteOpen(boolean)` and `toggleCommandPalette()`, and the local open state inside `useCommandPalette` is removed; its ⌘K keydown listener stays and calls `toggleCommandPalette()` until Story 86.4 moves it into the shell
**And** the content-area palette trigger, the Graph-mode palette and ⌘K all open the same palette through the slice, in both layouts.

**Given** a hook `useModalPresence(open)` and a `modalCount` field in `modalSlice`
**When** a modal opens, closes, or unmounts while open
**Then** `modalCount` increments on open and decrements on close or unmount, and never goes below zero
**And** the shared `Dialog` and `AlertDialog` wrappers in `ui/shadcn/`, `ui/ConfirmationModal`, `UndoConfirmationDialog` and `ConflictResolutionDialog` call it, while `NodeDetailOverlay`, `GraphSearchOverlay`, popovers and menus do not.

**Given** the selector `selectModalOpen`
**When** `modalCount` is above zero or `commandPaletteOpen` is true
**Then** it returns true, and false otherwise
**And** no renderer code queries the DOM for `aria-modal` to decide whether a modal is open.

**Given** a hook `useLayerPresence(open)` and a `layerCount` field in `modalSlice`
**When** a non-modal layer (popover or menu) opens, closes, or unmounts while open
**Then** `layerCount` increments on open and decrements on close or unmount, and never goes below zero, and the selector `selectLayerOpen` returns `layerCount > 0`
**And** `selectModalOpen` ignores `layerCount` (AD-115); the hand-rolled `ui/Popover.tsx` and `ui/shadcn/dropdown-menu.tsx` call `useLayerPresence`, tooltips never do, and the first consumer is the LinkedIn column (Story 87.5).

**Given** `hooks/ui/isTextEntryTarget.ts`
**When** called with an event target
**Then** it returns true when the target or an ancestor matches `input, textarea, [contenteditable="true"], [role="textbox"], [role="combobox"], select, .ProseMirror`
**And** `useGraphModeKeyboard` uses it, the graph hook's `isEditableTarget` is deleted, and Graph-mode shortcuts are still ignored while typing.

**Given** the unit suite
**When** it runs
**Then** it covers two nested modals (count 2, then back to 0), unmount while open, the palette alone setting `selectModalOpen`, and each selector of the text-entry predicate
**And** for layers it covers a popover and a menu open together (count 2, then back to 0), unmount while open, a close with the count already at 0 staying at 0, an open layer leaving `selectModalOpen` false, and an open tooltip leaving `selectLayerOpen` false.

### Story 86.3: One shell for Classic pages

As a PersonalFLOW user,
I want the window chrome to stay in place while a page fails or loads,
So that I can always navigate away from a broken or slow page.

_Covers: AR1, AR2 (Classic part), AR3, AR9 (body classes), AR10, AR19, AR20; FR6 (palette mounted once); UX-DR124._

**Acceptance Criteria:**

**Given** `layout/AppRoutes.tsx`
**When** this story lands
**Then** every shell route is a child of one pathless layout route whose element is `layout/AppShell.tsx`, and `/welcome`, `/onboarding/*` and `/oauth/callback` render outside it
**And** no route element renders a layout, and `layout/AppLayout.tsx` is deleted.

**Given** `AppShell`
**When** it renders
**Then** it mounts exactly once the top bar, the sidebar frame, `<main id="shell-main" tabIndex={-1}>` around the content slot, the AI chat panel, the contextual drawer, the feedback widget, the update notification, the global add-contact and add-company modals, the command palette and one `TooltipProvider` (`delayDuration` 300)
**And** `Toaster` and the global confirmation modal stay in `App.tsx` above the routes; `<main>` has no padding: the Classic slot wraps `<Outlet />` in a wrapper carrying today's `p-4`, pages render no `<main>`, and the content-area palette trigger stays above the slot until Story 87.9 moves it into the top bar.

**Given** the sidebar frame
**When** it renders in Classic mode
**Then** its content comes from `layout/railRegistry.ts` (`classic` entry, statically imported, taking no props), which may wrap the existing `Sidebar` in a no-prop adapter until Epic 87
**And** the slot carries `data-slot-mode="classic"`.

**Given** onboarding is incomplete
**When** the user opens `/` or `/dashboard`
**Then** `AppRoutes` redirects to `/welcome` before the layout route's element renders, so `AppShell` never mounts for the redirect
**And** other shell routes render regardless, as today.

**Given** `layout/SlotBoundary.tsx` wraps the slot in `Suspense` and an error boundary
**When** a page throws or is still loading
**Then** the error or loading state renders inside `<main>` while the top bar and sidebar stay interactive
**And** the boundary resets on pathname change, per-route boundary fallbacks fill the slot (`h-full`), and Go-home navigates through the router, never `window.location.href`.

**Given** the shell's `document.body` class effect (`contact-details-page`, `enhancement-sidebar-open`) and the matching `layout.css` `margin-right` rules
**When** this story lands
**Then** they are deleted: `enhancement-sidebar-open` is never set today because nothing writes `enhancementSidebarOpen`, so the rules are dead
**And** the contact-detail page behaves exactly as before; the LinkedIn column is Story 87.5
**And** `getSidebarVariant` in `utils/routeMetadata.ts` is deleted with `AppLayout`, its only caller, and the sidebar adapter passes no `contextVariant`.

**Given** `eslint.config.js`
**When** lint runs
**Then** a `no-restricted-imports` entry forbids `pages/`, `graph-mode/`, `components/` and `stores/` from importing `layout/`
**And** the shell adds no IPC channel (the two LinkedIn-view channels arrive with Story 87.12, AR20); lint, typecheck and `check:components` pass; Graph mode still renders the existing `GraphLayout` through `AppRoutes` until Story 86.7 (AR19).

### Story 86.4: Shell-owned shortcuts and page context

As a keyboard user,
I want ⌘K and ⌘⇧A handled once, and the AI chat to know which page I am on,
So that shortcuts never fire twice and the assistant works on the right contact.

_Covers: AR7 (single listener), AR12, AR13; FR6, FR74; NFR-A1, NFR-A4._

**Acceptance Criteria:**

**Given** a hook `useShellShortcuts` registering one `window` `keydown` listener in the bubble phase
**When** the user presses ⌘K / Ctrl+K or ⌘⇧A / Ctrl+Shift+A
**Then** it toggles the command palette or the AI chat panel, including while focus is in a text field
**And** it ignores events with `defaultPrevented`, and the listeners in `useAiChatShortcut` and `useCommandPalette` are removed, so exactly one listener exists at any time (it is mounted by `AppShell`, and by `GraphLayout` until Story 86.7 deletes it).

**Given** `hooks/ui/useShellContext.ts`
**When** a shell part needs page context
**Then** it returns `currentPage`, `selectedEntityId` and `activeNavRoute`, derived from `viewMode`, the pathname through `utils/routeMetadata` and the graph slice's selected node
**And** in Graph mode `currentPage` is `graph` and no pathname-derived entity reaches the AI chat panel or the contextual drawer.

**Given** the sidebar navigation items
**When** a route is active
**Then** `aria-current="page"` comes only from `activeNavRoute` (segment-aware: `/contacts/42` activates Contacts), never from a second pathname check.

**Given** the command palette is open
**When** the user selects a result that navigates
**Then** the palette's `DialogContent` `onCloseAutoFocus` calls `preventDefault()` and focus moves to `#shell-main`
**And** closing the palette with Escape without navigating returns focus to its trigger, and sidebar navigation never moves focus.

### Story 86.5: The graph stays current after a create

As a user working in Graph mode,
I want a contact I add from the top bar to appear in the graph and be created only once,
So that the graph is never stale or duplicated.

_Covers: AR8._

**Acceptance Criteria:**

**Given** the graph canvas
**When** a `kg:change` event arrives
**Then** the canvas refetches its seed and keeps the camera, and keeps the selection when the selected node still exists
**And** the subscription is removed on unmount.

**Given** the global add-contact and add-company modals
**When** a create succeeds in either mode
**Then** the post-create callback only closes the modal, and the entity is created exactly once (one create call, asserted in a test)
**And** `GraphLayout`'s `handleContactCreated` no longer calls `dataService` to create.

**Given** `graphSlice`
**When** this story lands
**Then** `graphRefreshTrigger` and `triggerGraphRefresh` are deleted and nothing references them.

### Story 86.6: One action to leave Graph mode

As a user in Graph mode,
I want every way out of Graph mode to land on the page I asked for with my table position intact,
So that no exit changes the URL behind the canvas or resets my place by accident.

_Covers: AR16 (the `navigateClassic` action and its pagination rule)._

**Acceptance Criteria:**

**Given** `viewModeSlice`
**When** this story lands
**Then** `navigateClassic(path?)` sets Classic mode, closes the graph search overlay and node detail (as `switchToClassic` does today), and navigates through the router `navigate` that `AppRoutes` registers once together with a getter for the current pathname; without `path` it stays on the current URL, read through that getter
**And** it resets the page index only when `viewMode` was `graph`, for the table matching the destination (`/contacts` → contacts, `/companies` → companies, otherwise both); in Classic mode it never resets pagination.

**Given** the view-mode toggle in Graph mode
**When** the user switches back to Classic
**Then** it calls `navigateClassic()` instead of pairing `switchToClassic()` with `navigate()`, and lands on the same route and page index as today.

**Given** the unit suite
**When** it runs
**Then** it covers router registration, a call without `path`, a call with `path`, the pagination rule for `/contacts`, `/companies` and another route, and a call made in Classic mode that leaves pagination untouched.

### Story 86.7: Graph mode inside the same shell

As a user who works in Graph mode,
I want the graph to open inside the same window chrome, and Gmail sign-in and onboarding to work even if I last used Graph mode,
So that switching modes keeps my panels and nothing gets stuck behind the canvas.

_Covers: AR1, AR2, AR3 (graph entry), AR9 (canvas resize), AR10 (graph errors, rail boundary), AR16 (first callers of `navigateClassic`); FR54; UX-DR124, UX-DR142, UX-DR196, UX-DR197._

**Acceptance Criteria:**

**Given** the content slot
**When** `viewMode` is `graph`
**Then** the slot renders `GraphModeCanvas` through `React.lazy` with `data-slot-mode="graph"`, and `<Outlet />` in Classic mode
**And** `AppRoutes` no longer returns early for Graph mode, `graph-mode/GraphLayout.tsx` is deleted, and the slot is the only place that branches the layout on `viewMode`.

**Given** the AI chat panel is open with a draft message
**When** the user switches between Classic and Graph mode
**Then** the top bar, sidebar frame and AI chat panel stay mounted and the draft is kept
**And** `switchToGraph` does not navigate, so the URL keeps the Classic location.

**Given** Graph mode was the last mode used
**When** the app opens `#/oauth/callback`, `/welcome` or `/onboarding/*`
**Then** that route renders outside the shell and the OAuth exchange or onboarding step completes
**And** `OAuthCallback` then calls `navigateClassic('/settings')` and onboarding completion calls `navigateClassic(target)`, so finishing Gmail sign-in lands on Settings in Classic mode, never on the canvas.

**Given** the graph rail
**When** Graph mode renders
**Then** the sidebar frame takes its content from the `graph` registry entry, loaded with `React.lazy`, and `AppShell` wraps rail content in its own `Suspense` (empty fallback at the rail width) and error boundary, whose fallback inside `<nav>` is `shell.railLoadError` with a Retry button (`shell.railRetry`) that remounts the rail content and, in Graph mode, Back to Classic (`navigateClassic()`); on the rail only the named action icons show; the frame, brand mark and footer stay; both keys exist in en and fr; a test throws from the rail content and asserts the fallback and the Retry remount

**Given** the graph container observes its own size with `ResizeObserver`
**When** the sidebar width changes
**Then** the observer callback calls `scheduleRefresh()` and never `resetView`, so the graph is neither clipped nor recentred.

**Given** the graph chunk or Sigma initialisation fails
**When** Graph mode renders
**Then** `graph-mode/` shows the load-error state (`graph.loadError`) with a Back to Classic action (`graph.backToClassic`) that calls `navigateClassic()`, while the chrome stays usable
**And** `SlotBoundary` also resets on view-mode change, and `graph.loadError` ("The graph could not be loaded.") and `graph.backToClassic` ("Back to Classic") exist in en and fr.

**Given** a non-graph error in the content slot while in Graph mode
**When** the shell's generic slot error renders
**Then** it offers Go home (`navigateClassic('/')`) and Back to Classic (`graph.backToClassic`, `navigateClassic()`), and the chrome stays usable (AD-110).

### Story 86.8: Graph code stays out of the startup bundle

As a PersonalFLOW user,
I want the app to start without loading the graph engine,
So that Classic mode opens fast and the graph loads only when I use it.

_Covers: AR1 (graph canvas and rail controls lazy-loaded)._

**Acceptance Criteria:**

**Given** the renderer build in `electron.vite.config.js`
**When** this story lands
**Then** `build.manifest` is enabled and a small Rollup `generateBundle` hook writes a chunk → module-id map next to the manifest
**And** a post-build `package.json` script fails when the entry chunk's static import closure contains the `vendor-graph` manual chunk or any module id under `node_modules/sigma`, `node_modules/graphology` or `components/RelationshipGraph`, and passes on the tree left by Story 86.7.

**Given** CI
**When** the pipeline runs
**Then** the script runs in the `Build` job of `optimized-unified-ci-cd.yml`, right after its `npm run build:electron` step (the Quality job that runs `check:components` installs with `--ignore-scripts` and never builds, so it is not that job).

**Given** Classic pages and shell parts
**When** lint runs
**Then** an ESLint `no-restricted-imports` entry forbids importing the graph hooks through either barrel — `hooks/domain/index.ts` (`useGraphSeed`, `useGraphNavigation`) and `hooks/index.ts` (which also re-exports `useGraphNavigation`) — because one barrel import pulls the graph into the startup bundle despite `React.lazy`
**And** existing barrel imports of those hooks are switched to their module path.

**Given** the check's chunk-walking logic
**When** its unit test runs on a sample manifest and module map with a static `sigma` import reachable from the entry
**Then** the check reports a failure naming the chunk and the module, so a passing check is known to be able to fail.

### Story 86.9: One way out of Graph mode

As a user in Graph mode,
I want every link to a page (palette result, node detail, Settings) to open that page,
So that no click lands me back on the canvas with nothing happening.

_Covers: AR16 (remaining callers, removals, lint); FR6, FR74._

**Acceptance Criteria:**

**Given** `navigateClassic` from Story 86.6
**When** this story lands
**Then** `switchToClassic` is no longer exported to components and no caller pairs it with `navigate()`
**And** `switchToGraph()` takes no argument, and `lastClassicRoute` and its selector are removed.

**Given** the user is on page 5 of Contacts
**When** they open Settings in Classic mode and come back
**Then** page 5 is kept once the Classic-mode callers below use `navigateClassic` (regression test for the Story 86.6 pagination rule).

**Given** a surface reachable in Graph mode
**When** it navigates to a shell route
**Then** it calls `navigateClassic(path)`: the view-mode toggle, the command palette, the footer Settings item, the graph node detail overlay, `useGraphShellNavigation`, `useGraphNavigation` and `SlotBoundary`'s Go-home (`navigateClassic('/')`)
**And** a palette result chosen in Graph mode opens that page in Classic mode instead of changing the URL behind the canvas.

**Given** `eslint.config.js`
**When** lint runs
**Then** a `no-restricted-imports` entry forbids `useNavigate` in `graph-mode/`, `components/CommandPalette/`, `components/RelationshipGraph/` and `hooks/domain/useGraphNavigation.ts`, and lint passes.

### Story 86.10: Escape in Graph mode respects open dialogs

As a keyboard user in Graph mode,
I want Escape to close what is in front of me first,
So that pressing Escape with the palette open closes the palette, not my graph selection.

_Covers: AR7 (graph Escape on every graph host); NFR-A1._

**Acceptance Criteria:**

**Given** one `window` keydown handler in the capture phase, owned by `KnowledgeGraphView` in `components/RelationshipGraph/`
**When** this story lands
**Then** it replaces the Escape listeners of the `SigmaGraphCanvas` isolation exit and `useFocusCamera`, the `Escape` branch of `useGraphModeKeyboard` and the local `Escape` handlers of `GraphSearchOverlay` and `NodeDetailOverlay`; Graph mode passes `onEscapeOverlays: () => boolean` (true only when it closed the graph search overlay; node detail closes as part of the clear) and `SigmaCameraControls` gains `clearIsolation(): boolean`
**And** because `KnowledgeGraphView` owns it, the same handler runs on the Graph-mode canvas and on the Classic `/network` page.

**Given** a node is selected and the command palette, a menu, a shell popover or a non-graph dialog is open
**When** the user presses Escape
**Then** the graph handler returns without acting (`selectModalOpen` is true, a Radix layer other than a tooltip is open — the document contains a `[data-radix-popper-content-wrapper]` that does not contain a `[role="tooltip"]`, with a test for each case — or the target is inside `[data-shell-popover]`, `[role="menu"]`, `[data-graph-disclosure]` or a `[role="dialog"]:not([data-graph-overlay])`; `GraphSearchOverlay` and `NodeDetailOverlay` carry `data-graph-overlay`, the hidden-count chip container carries `data-graph-disclosure`, and `EntityContextMenu` gains `role="menu"`, `role="menuitem"` items and focus on open, as `EdgeContextMenu` already has), and the open layer closes; until Story 88.3 no element carries `data-shell-popover`, so that check is inert
**And** the graph selection is unchanged.

**Given** nothing is open in front of the graph
**When** the user presses Escape
**Then** while the graph search overlay is open, Escape closes only it; otherwise isolation, the focus camera and the node detail clear in one press; the handler calls `preventDefault()` once, only when it cleared something
**And** with the hidden-count disclosure open and focus inside it, Escape closes only the disclosure and keeps the focused node
**And** when there was nothing to clear it does not call `preventDefault()`, and the other Graph-mode shortcuts behave as before, calling `preventDefault()` only when they consume a key.

**Given** a node's context menu (`EntityContextMenu`) is open
**When** the user presses Escape
**Then** only the menu closes, focus returns to the element focused before the menu opened and the selection is kept, and a test covers it alongside `EdgeContextMenu`
**And** an open shell tooltip (for example the first-run hint) does not stop the graph handler.

**Given** the Classic `/network` page with a node isolated and focused
**When** the user presses Escape
**Then** isolation and the focus camera clear in one press, exactly as before this story, and a test covers this host as well as the Graph-mode canvas.

## Epic 87: The new navigation rail (hover-expand, pin, ⌘B)

Users get a 64px rail that is always present, expands on hover or keyboard focus by pushing content, and locks open with the pin or ⌘B; the complete navigation (Dashboard, Network, Bookmarks restored, Duplicates with its badge) with a quiet active state; the ⌘K command pill in the top bar; the "Expand sidebar on hover" setting and a one-time first-run hint; the same rail in Graph mode, in light, dark and every palette. Builds on Epic 86. Pin announcements call `announce`, which stays a no-op until Epic 88 mounts the status region (AR19).

### Story 87.1: The sidebar follows my palette and dark mode

As a user who picked a palette or dark mode,
I want the new sidebar and top bar to use colours that match my palette and stay readable,
So that the shell looks like part of the app in every theme.

_Covers: AR14, AR18 (no arbitrary hex); NFR-A3, NFR-A5; UX-DR1–UX-DR33 (UX-DR12, UX-DR14 keep their [ASSUMPTION] defaults; UX-DR4 is decided by Rule A; UX-DR16, UX-DR17 (Rule A) per DESIGN › Colors › Palette derivation), UX-DR144, UX-DR159, UX-DR221, UX-DR230._

**Acceptance Criteria:**

**Given** `styles/globals.css`
**When** this story lands
**Then** every shell colour token from DESIGN › Colors (`sidebar-bg`, `topbar-bg`, `content-bg`, `sidebar-border`, `nav-fg`, `nav-fg-muted`, `nav-hover-bg`, `nav-active-bg`, `nav-active-bar`, `accent-orange`, `accent-orange-deep`, `accent-orange-fg`, `badge-bg`, `badge-fg`, `badge-dot`, `status-progress`, `status-track`, `offline-fg`, `offline-bg`, `focus-ring`, `tooltip-bg`, `tooltip-fg`, `toggle-track`, `toggle-thumb`, `pill-bg`, `pill-border`, `overlay-shadow`) exists as one `--shell-<token>` custom property
**And** each property is defined in `:root`, `.dark` and every `[data-palette]` block for the `default`, `navy`, `ocean` and `slate` palettes, with the dark value overriding the same name (no `-dark` suffixed properties); the per-palette values come from DESIGN › Colors › Palette derivation (Rule A) — surface and text tokens defined as references to the palette's variables (for example `--shell-sidebar-bg: var(--sidebar)`), accent-derived tokens as the recorded hex per palette and mode — with no invented values, and the `default` values equal the hex in DESIGN › Colors (light `nav-active-bar` is the amber `#C56F13`)
**And** the `ocean` palette's light `--ring` in `globals.css` is raised to `#009EA7` (decision 2026-10-04), so the focus ring reaches 3:1 on the ocean sidebar and background app-wide (3.02:1 on `#F0F8FB`, 3.22:1 on `#FEFEFE`).

**Given** the shell geometry tokens (`shell-inset` 6px, `shell-gap` 6px, `topbar-height` 52px, `traffic-light-clearance` 80px, `rail-width` 64px, `flyout-width` 200px, `pinned-width` 264px, `edge-hotzone` 6px, `rail-item` 40px, `nav-item-height` 36px and the satellite sizes in DESIGN › Layout & Spacing)
**When** this story lands
**Then** each is a `--shell-<token>` property, and Tailwind exposes colours as `@theme inline` utilities named `--color-shell-<token>`
**And** shell components use only these utilities: a lint or unit check fails on hex literals, `dark:` hex overrides or arbitrary-value colours in `components/sidebar/`, `components/TopBar/`, `components/Toolbar/`, `components/activity/` and `layout/`, against a baseline listing today's offenders (`components/sidebar/components.tsx`, `NavComponents.tsx`), from which Story 87.3 removes `NavComponents.tsx` and Story 87.10 removes `components.tsx` once `GraphSidebar` stops importing its `BrandMark` / `BrandLockup`; any new offender fails, and the existing `dark:bg-[#17304A]` and `dark:bg-[#1E3D59]` in `ViewModeToggle` are removed.

**Given** the typography tokens (`nav-label` 14px/500, `nav-label-active` 14px/700, `nav-section` 10px/600 uppercase 0.08em, `tooltip` 12px/500, `tooltip-kbd` 11px, `badge` 10px/600, `badge-flyout` 12px/600 tabular, `status-row` 12px/500, `status-row-strong` 12px/600, `brand-wordmark` 15px/800, `brand-wordmark-prefix` 11px, `toggle-label` 12px/500, `toggle-label-on` 12px/600, `pill-text` 14px/400)
**When** they are defined
**Then** they are authored against the 14px app root, use Rethink Sans only, and no shell text renders below 10px
**And** the radius scale (`sm` 6px, `md` 8px, `lg` 10px, `xl` 16px, `full`) and the single 36px row density are the only shell values; the `spacious` density variant is gone.

**Given** a contrast test over all four palettes (`default`, `navy`, `ocean`, `slate`) in light and dark
**When** it runs
**Then** every load-bearing pair passes in all eight palette × mode combinations (text ≥ 4.5:1; `nav-active-bar` ≥ 3:1 on `sidebar-bg` and on `nav-active-bg`; `badge-dot` ≥ 3:1 on both; focus ring ≥ 3:1 on `sidebar-bg`; the finished ring `nav-fg-muted` ≥ 3:1 on `sidebar-bg` and `nav-hover-bg`; the failed dot's "!" glyph ≥ 3:1 on `badge-dot`), asserting each pair is at least its target (the floored ratios in the DESIGN › Colors › Palette derivation table document the margin; they are not exact expectations)
**And** a failing pair names the palette, mode and token.

**Given** the brand-mark tokens
**When** this story lands
**Then** `--shell-brand-mark-from` / `--shell-brand-mark-to` are defined per palette and mode in `globals.css` with the DESIGN › Colors › Palette derivation note (5) values (`default` keeps `#F2994A` → `#E07740`), the brand mark and the lockup's mark read them, the brand-mark glow uses the from-stop at 35% alpha, and the "FLOW" wordmark and the dark graph-stats numerals keep `accent-orange` on every palette.

### Story 87.2: Stable sidebar test ids on today's sidebar

As a maintainer of the e2e suites,
I want page objects and specs to target state-independent sidebar ids before the sidebar is rebuilt,
So that the new rail and the hover work that follow cannot break navigation tests by changing an id prefix.

_Covers: AR18 (test ids); UX-DR201, UX-DR202 (`sidebar`, `sidebar-nav-link-<route>`)._

**Acceptance Criteria:**

**Given** today's Classic and Graph sidebars (`Collapsed`, `Expanded`, `GraphSidebar`)
**When** this story lands
**Then** their root carries `data-testid="sidebar"` with `data-state` from `selectNavRailState`, and each nav link carries `sidebar-nav-link-<first path segment>` in both states; each existing id moves to a hidden inert first child of the element that now carries the new id (the spine's legacy-id rule), and page objects resolve old ids to that parent
**And** nothing changes visually.

**Given** `SidebarPage`, `BasePage`, `electron-app.fixture.ts` (`waitForMainShell`) and every e2e file that references a legacy sidebar id (18 references in 10 files at planning time)
**When** this story lands
**Then** they target `sidebar` and `sidebar-nav-link-<route>`, read state only from `data-state` on the root, and no longer reference `sidebar-collapsed`, `sidebar-expanded` or `sidebar-{collapsed|expanded}-content-nav-link-*`
**And** a page object that needs labels pins through `sidebar-toggle-btn` or a fixture that sets `personalflow:sidebarMode` to `pinned`; a guard test fails if a file under `tests/e2e` reintroduces a legacy sidebar id; the full e2e suite passes.

### Story 87.3: The new rail and its groups

As a PersonalFLOW user,
I want a compact rail with every place I need, a clear active item and a pending-duplicates cue,
So that I reach Dashboard, Network, Bookmarks and my smart lists in one click.

_Covers: FR5 (visual badge), FR54 (Network item), FR58; AR3, AR10 (rail boundary inside the frame), AR12 (Dashboard on `/`), AR14 (rail widths), AR18 (aliases); NFR-A3, NFR-A5; UX-DR34–UX-DR39, UX-DR42, UX-DR44–UX-DR50, UX-DR52–UX-DR57, UX-DR115–UX-DR122, UX-DR125, UX-DR126, UX-DR128, UX-DR129, UX-DR148, UX-DR157, UX-DR167, UX-DR168, UX-DR170, UX-DR171, UX-DR173, UX-DR174, UX-DR177, UX-DR182, UX-DR199, UX-DR200, UX-DR203, UX-DR234._

_Amended 2026-10-14 (sprint-planning gate, `reviews/implementation-readiness-report-2026-10-14.md` M1, M2): the frame owns the rail boundary and its width; `/` resolves to the Dashboard item; the dead `onCollapse` prop goes; two stale reasons corrected._

**Acceptance Criteria:**

**Given** the sidebar frame in `components/sidebar/`
**When** `selectNavRailState` is `rail`
**Then** it renders an `<aside data-testid="sidebar" data-state="rail" aria-label>` named `sidebar.region` ("Sidebar", en and fr) 64px wide (`--shell-rail-width`; `sidebar-bg`, 1px right border, `rounded.xl` bottom corners) containing `<nav aria-label>` (`sidebar.navLandmark`) with, top to bottom: the 34px brand mark, VIEWS, a divider, SMART LISTS, a divider, LIBRARY, a spacer and the footer with Settings
**And** when `selectNavRailState` is `pinned` the same DOM renders 264px (`--shell-pinned-width`) in flow with labels, the 40px header row with the brand lockup, and no shadow; rows keep the 40 × 36px rail geometry and icons never move between states.

**Given** the rail boundary from Story 86.7 (`layout/RailBoundary.tsx`) and `AppShell`'s `shell-rail-frame` wrapper around it
**When** the new frame lands
**Then** `AppShell` passes `RailBoundary` to the frame as its child (the frame cannot import it: `components/` must not import `layout/`, AD-103), the `shell-rail-frame` wrapper is deleted, and the frame renders the boundary inside `<nav>` between the brand mark and the spacer; the `classic` registry entry renders the three groups only, so a rail-content error or pending load replaces the groups while the frame, brand mark and footer stay (the Story 86.7 criterion that waited for this split; AD-110, EXPERIENCE › Rail content fails to load)
**And** only the frame sets a width: the boundary's loading placeholder and error fallback fill the frame, and the hard-coded `w-16` / `w-64` in `RailBoundary.tsx` (56px / 224px at the 14px root, not 64px / 264px) are removed (AD-114)
**And** a test throws from the rail content and asserts the fallback renders inside `<nav>` with the brand mark and footer Settings still present; the Story 86.7 frame assertions in `AppShell.graphMode.test.tsx` (one frame element across a mode switch, fallback inside the frame) target `sidebar` instead of `shell-rail-frame`, and the `w-16` assertion in `RailBoundary.test.tsx` is replaced by one on the frame's width.

**Given** the navigation groups
**When** the rail renders in Classic mode
**Then** VIEWS lists Dashboard (`/dashboard`, also active on `/`), Contacts, Companies and Network; SMART LISTS lists Duplicates, AI Suggestions and Re-check Queue; LIBRARY (`sidebar.sectionLibrary`) lists Bookmarks; the footer has Settings
**And** the other items are router `<Link>`s (no `useNavigate` in `components/sidebar/`, which the Story 86.9 ESLint entry already bans), with one exception: footer Settings is a `button` that calls `navigateClassic('/settings')` in both modes (AD-116); Network is a `button` that calls `switchToGraph()` and is never `aria-current`; Merge History, `/import-contacts` and `/network` have no nav item.

**Given** a nav item
**When** it is at rest, hovered, focused or active
**Then** it uses the `nav-item` states (icon glyph at 70% at rest, `nav-hover-bg` on hover, 2px `focus-ring` with 2px offset that the rail's overflow never clips) and, when active, `nav-active-bg` with a 2px `nav-active-bar` and bold label (bar and tint only on the rail)
**And** `aria-current="page"` comes from `activeNavRoute` (Story 86.4); exactly one or no item is current, and none on Not Found or dev routes; clicking the active item navigates to its surface root.

**Given** the index route `/`, which renders Dashboard (`AppRoutes.tsx`)
**When** the rail renders on `/`
**Then** Dashboard is current through `activeNavRoute` like every other item: `getNavRoute('/')` in `utils/routeMetadata.ts` returns `/dashboard` instead of `null` (`''` stays `null`), so `activeNavRoute` and `isNavItemActive` agree, and nothing in the rail tests the pathname (AD-112)
**And** a test renders the rail on `/`, `/dashboard`, each item's route, `/contacts/42`, Not Found and a dev route and asserts exactly one element with `aria-current="page"` on each (none on the last two), and the `/` cases in `useShellContext.test.tsx` (`getNavRoute`, `getShellContext`) expect `/dashboard`.

**Given** pending duplicate groups exist
**When** the count resolves
**Then** Duplicates shows a 20px `badge-bg` pill with the count (`99+` above 99, hidden at 0) when labels are visible, and a 7px `badge-dot` dot with a ring in the row's own background on the rail
**And** counts update without animation, and no badge or skeleton appears before the count resolves; the accessible name with the count is Story 87.4.

**Given** section labels
**When** the rail is collapsed
**Then** each label becomes a 1px `aria-hidden` divider while the label text stays in the DOM as `sr-only`, and each group `<ul>` keeps `aria-labelledby` to it.

**Given** the brand mark and lockup
**When** they render
**Then** each is a non-interactive `role="img"` named "PersonalFLOW" with `aria-hidden` wordmark spans, outside the tab order and without tooltip.

**Given** the footer
**When** the new frame renders
**Then** it keeps the existing `ActivitySection` card (when labels are visible) and `OfflineIndicator` above Settings, and on the rail a dot while activities run (as `Collapsed` shows today), with `useActivityCenter` called once in the footer and its data passed to both so no completion toast is emitted twice, so import progress, its Cancel / Retry / Dismiss actions and the offline cue stay available until Stories 88.2 and 88.3 replace them.

**Given** Graph mode before Story 87.10
**When** the frame renders the `graph` registry entry (the `GraphSidebar` adapter)
**Then** the frame renders that entry alone, without its own brand mark, header or footer, and the adapter shows `GraphSidebar` collapsed when `selectNavRailState` is `rail` and expanded otherwise, so the frame width (64px or 264px) applies in both modes and a hover-expand never shows an empty band
**And** the boundary still sits inside the frame's `<nav>`, so a Graph-rail error or pending load fills the frame at its width; the frame's brand mark and footer join Graph mode in Story 87.10.

**Given** test ids
**When** the rail renders in any state
**Then** the root keeps the `data-testid="sidebar"` and `sidebar-nav-link-<first path segment>` ids from Story 87.2 in every state, and the legacy ids (`sidebar-collapsed` / `sidebar-expanded` matching the state, `sidebar-{collapsed|expanded}-content-nav-link-*`) survive one release as hidden inert first children for consumers outside `tests/e2e`
**And** the old `Sidebar`, `Collapsed`, `Expanded` and `NavComponents` modules, the `contextVariant` prop and the `.sidebar--*` variant and density rules in `layout.css` are deleted, and the e2e suite migrated in Story 87.2 passes unchanged
**And** the dead `onCollapse` prop, which no sidebar ever calls, is removed everywhere: `SidebarProps` (`types/ui/layout.ts`), `ClassicRail`, `GraphRail` and `GraphSidebar` (Epic-86 follow-up, `deferred-work.md`, source_spec `spec-86-1-…`).

**Given** the locale files
**When** this story lands
**Then** `sidebar.sectionLibrary`, `sidebar.navLandmark` and `sidebar.region` exist in en and fr and the locale-parity test passes
**And** `sidebar.aboutPersonalCRM`, which no code reads any more (an orphan key, not a `NavComponents` dependency), is removed from both locales, so the off-brand "About PersonalCRM" string is gone.

### Story 87.4: Badge names and keyboard navigation in the rail

As a keyboard and screen-reader user,
I want to move through the rail with the arrow keys and hear pending counts as part of each item's name,
So that the navigation is one tab stop and its cues are not visual only.

_Covers: FR5; NFR-A1, NFR-A2; UX-DR51, UX-DR149–UX-DR151, UX-DR160, UX-DR193, UX-DR194, UX-DR198._

**Acceptance Criteria:**

**Given** pending duplicate groups exist
**When** the Duplicates item renders
**Then** its accessible name is `navigation.itemWithCount` ("Duplicates, 3 pending", the real count even when `99+` shows), the visual badge and dot are `aria-hidden`, and count changes are never announced.

**Given** keyboard focus in the nav
**When** the user presses `↑`, `↓`, `Home`, `End`, `Enter` or `Space`
**Then** focus moves across all items including Settings with one tab stop (roving tabindex; entry on the `aria-current` item, else Dashboard), `Home` / `End` reach Dashboard / Settings, and `Enter` / `Space` activate the item while focus stays on it
**And** only nav items and Settings carry `data-rail-item`.

**Given** the locale files
**When** this story lands
**Then** `navigation.itemWithCount_one` / `_other` exist in en and fr, `navigation.badge.pendingRecheck_one` / `_other` are added as reserved keys, `navigation.badge.pendingDuplicates_plural` is migrated to `_one` / `_other`, and the locale-parity test passes.

**Given** the unit suite
**When** it runs
**Then** it covers `↑` / `↓` across groups including Settings, `Home` / `End`, entry on the `aria-current` item and on Dashboard when none is current, and the badged name at 3 and at 120 pending.

### Story 87.5: LinkedIn enrichment opens beside the contact

As a user enriching a contact from LinkedIn,
I want the LinkedIn view to open in a column beside the contact's details instead of in a tab and a modal,
So that I compare current and suggested values side by side and keep the suggestions while I work.

_Covers: AR9 (contact-detail column), AR15 (column flag, first `selectLayerOpen` consumer); NFR-A1, NFR-A2; UX-DR147 (decisions 2026-10-04 and 2026-10-05), UX-DR217, UX-DR219, UX-DR220, UX-DR222 (column part), UX-DR225, UX-DR226, UX-DR227, UX-DR229 (column keys; the profile-stop key is Story 87.12), UX-DR232 (column ids; `linkedin-profile-stop` is Story 87.12), UX-DR235 (`Esc`, `aria-controls`, session memory), UX-DR240 (column side; the announcements are Story 87.8), UX-DR241._

**Acceptance Criteria:**

**Given** the contact detail page `/contacts/:id`
**When** it renders
**Then** the header shows an "Enrich" button with the LinkedIn icon (`aria-expanded`; `aria-controls` pointing at the column only while the column is mounted; named and tooltipped "Enrich from LinkedIn" via `linkedinTab.column.openLabel`; `data-testid="contact-enrich-btn"`), and the tab bar shows Information, Company and Notes
**And** the LinkedIn tab is removed with its `contact-tab-linkedin` trigger id, `linkedinTab.tabLabel` is deleted from en and fr, and while the column is open "Enrich" shows the pressed shadcn `bg-accent` state.

**Given** the user activates "Enrich"
**When** the column opens
**Then** a right-hand column, in the page's flow, 380px wide (350px below 1400px), rendered as an `<aside aria-labelledby>` landmark named by its "LinkedIn" heading (`data-testid="linkedin-column"`), with an icon-only close button (`data-testid="linkedin-column-close"`) and separated by a 1px border, shows the former LinkedIn tab's content in all its states (connect LinkedIn; search and save the profile URL; profile view with "Check for updates"; "Enrich with AI"), and the contact details reflow to the remaining width without overlap; focus moves to the column heading (`tabindex="-1"`)
**And** only the column's width changes when it opens or closes, over 180ms ease-out like the push transition (instant under reduced motion); no content margin is animated.

**Given** the user runs "Check for updates"
**When** suggestions arrive
**Then** the review replaces the native profile view inside the column (the view is detached, not torn down), one checkbox per field with "Currently saved" against the LinkedIn value and "Apply selected updates" / "Dismiss", instead of a modal that discards them on close
**And** the suggestions stay available while the column remains open, including when the user switches between the Information, Company and Notes tabs
**And** "Apply selected updates" or "Dismiss" ends the review and re-attaches the profile view at the column's current bounds.

**Given** the column showing the profile view
**When** a modal or the command palette opens (`selectModalOpen`), or a `ui/Popover.tsx` popover or `ui/shadcn/dropdown-menu.tsx` menu opens (`selectLayerOpen`, Story 86.2)
**Then** the native view detaches for as long as either is true and re-attaches when both are false; a tooltip does not detach it
**And** this story only consumes `selectLayerOpen`; the layer primitive is Story 86.2's
**And** unit tests cover detach and re-attach for a modal, the palette, a popover, a menu and an open review, and that a tooltip leaves the view attached.

**Given** the column showing the profile view
**When** the column opens or closes, the window resizes, the sidebar push changes the content width, or the AI chat panel opens or closes
**Then** the view re-bounds through the controller's `ResizeObserver` path (AD-109), which observes both the controller's own node and the shell content column (`<main>`), and no shell code sends it bounds
**And** a test opens the AI chat panel while the column is open at 1400px or wider (both stay open, UX-DR240) and asserts that the view re-bounds to the column's new rectangle.

**Given** the column
**When** the user closes it with the close button, "Enrich" or `Esc` with focus inside it
**Then** it closes and focus returns to "Enrich".

**Given** the contact header
**When** the contact-details pane (the content column minus the LinkedIn column) is narrower than 760px (for example a 1024px window with the column open)
**Then** every header action, "Enrich" included, renders icon-only at the same height, keeping its accessible name, with the shell tooltip (`ui/Tooltip.tsx`; the inverted variant once Story 87.8 lands), and nothing wraps or scrolls horizontally
**And** at 760px and wider the labels show again.

**Given** the locale files
**When** this story lands
**Then** `linkedinTab.column.open` "Enrich", `linkedinTab.column.openLabel` "Enrich from LinkedIn", `linkedinTab.column.title` "LinkedIn", `linkedinTab.column.close` "Close LinkedIn column", `linkedinTab.column.offline` and `linkedinTab.review.found_one` / `_other` exist in en and fr with the EXPERIENCE strings, the icon-only close button is named by `linkedinTab.column.close`, and the locale-parity test passes.

**Given** "Check for updates" returns suggestions
**When** the review replaces the profile view
**Then** a polite live region inside the column announces `linkedinTab.review.found_one` / `_other`, focus stays on "Check for updates" and the review is the next Tab stop
**And** "Apply selected updates" or "Dismiss" returns focus to "Check for updates".

**Given** the app is offline
**When** the user opens the column
**Then** it opens, the profile area shows `linkedinTab.column.offline`, "Enrich" stays enabled, and "Check for updates" works again once the connection returns.

**Given** the column is open
**When** the user navigates to another contact
**Then** the column stays open for the session, and a restart starts with it closed
**And** a column reopened from the session memory does not move focus; only the user's activation of "Enrich" moves focus to the column heading.

**Given** the column
**When** `Esc` is pressed inside it, or the column unmounts
**Then** `Esc` closes the column unless a popover, menu, dialog or text field in it handled `Esc` first (`defaultPrevented`), and Enrich drops `aria-controls` when the column unmounts (keyboard access to the native view is Story 87.12)
**And** the session memory that reopens the column on the next contact is a renderer session value, separate from `enhancementSidebarOpen`.

**Given** the column's owner
**When** the column opens, closes, or the page unmounts while it is open
**Then** it writes `enhancementSidebarOpen` in `sidebarSlice` to `true`, `false` and `false` respectively, and nothing else writes it.

**Given** a window narrower than 1400px
**When** the user opens the column while the AI chat panel is open, or opens the AI chat panel (its toggle or `⌘⇧A`) while the column is open
**Then** the other one closes and focus follows the one that opened (the column heading, or the AI chat panel)
**And** at 1400px and wider both may be open together; when the window narrows below 1400px with both open, the column closes, focus moves to "Enrich" only if it was inside the column, and a column closed by the exclusion in any direction ends its session memory; if session memory would reopen the column below 1400px while the AI chat panel is open, the column stays closed and its memory ends; a unit test covers both directions below 1400px, both open at 1400px, and the narrowing case; the `shell.closedChatForLinkedIn` / `shell.closedLinkedInForChat` announcements are added by Story 87.8, which lands `announce`.

**Given** the column is open (`enhancementSidebarOpen` is true)
**When** a toast shows
**Then** the column controller publishes `--linkedin-column-inset` (the distance from the window's right edge to the column's left edge; `0px` when closed) on the document root from its `ResizeObserver` path, and every fixed right-edge overlay offsets by it: the `Toaster` container (`calc(var(--linkedin-column-inset, 0px) + 16px)`), `FeedbackWidget` (`fixed bottom-6 right-6`) and `UpdateNotification` (`fixed top-4 right-4`) (`config/toastConfig.ts`, `FeedbackWidget.tsx`, `UpdateNotification.tsx`), so none covers the column (also at 1440px with the AI chat panel open); a test asserts the variable while open and `0px` after close, and and the default offset returns when the column closes
**And** a unit test asserts the offset at 380px and 350px column widths and with the column closed.

**Given** the sidebar on the rail at 1024px wide (stored preference `rail`; the narrow-window default lands in Story 87.6), and pinned at 1440px wide
**When** an e2e test opens the column
**Then** the bounding boxes of the column and the contact details do not intersect, and the shell's `scrollWidth` is at most its `clientWidth` (a stored `pinned` withheld below 1400px is asserted in Story 87.6, which lands the column-priority rule)
**And** `LinkedInTab.test.tsx`, `LinkedInTabCheckUpdatesPanel.test.tsx` and `ContactDetail.test.tsx` move to the column, the `ContactDetailPage` page object gains the column, and the never-mounted `components/ContactEnhancement/` folder is deleted after confirming nothing imports it, with its entries in `eslint.config.js`, `eslint-suppressions.json` and `.component-size-baseline.json`.

### Story 87.6: Hover and keyboard expand the rail by pushing content

As a PersonalFLOW user,
I want the rail to show its labels when I rest the pointer on it or tab into it, and to push the page aside rather than cover it,
So that I can read the navigation without losing sight of my work.

_Covers: AR4 (transient state, narrow rule, derived states), AR5; NFR-A1; UX-DR33, UX-DR40, UX-DR41, UX-DR92–UX-DR98, UX-DR101–UX-DR104, UX-DR107 (hover part), UX-DR108, UX-DR111–UX-DR114, UX-DR138, UX-DR143, UX-DR145, UX-DR146, UX-DR147 (sidebar priority rule), UX-DR152, UX-DR158, UX-DR212, UX-DR231._

**Acceptance Criteria:**

**Given** `navRailSlice`
**When** this story lands
**Then** it gains the facts `pointerInside`, `focusInside` and `holdCount`, the controller-committed `hoverExpanded`, `focusLatch` and `transitioning`, `viewportNarrow` and `viewportCompact` (initialised synchronously as `window.innerWidth < NAV_PIN_MIN_WIDTH` and `< NAV_DEFAULT_PINNED_MIN_WIDTH`, updated only by `viewportResized(width)` from the controller's resize listener), and a persisted `expandOnHover` (default on, `personalflow:sidebarExpandOnHover`)
**And** `selectNavRailState` returns `pinned` if `sidebarMode` is `pinned`, `viewportNarrow` is false and the LinkedIn column is not open while `viewportCompact` is true, else `hover-expanded` if `hoverExpanded || focusLatch`, else `rail`, and the root's `data-state` shows that value; below 1024px a stored `pinned` is kept and applies again when the window widens, and no resize rewrites `sidebarMode`.

**Given** shell parts and the hook `useNavRailController` mounted once by `AppShell`
**When** the pointer, focus or keyboard interacts with the sidebar
**Then** parts call only the intents `pointerEntered`, `pointerLeft`, `focusEntered(fromOutside, focusVisible)`, `focusLeft`, `escapePressed`, `holdOpen` and `releaseHold` (the hold is a counter), and only the controller calls `commitHoverExpanded`, `commitFocusLatch` and `commitTransitioning`
**And** the controller owns the 150ms enter and 300ms leave timers and the single `resize` listener; no part calls `setTimeout` for sidebar state.

**Given** the sidebar is `rail` and `expandOnHover` is on
**When** the pointer rests 150ms on the rail or on the 6px left-edge hot-zone
**Then** the sidebar becomes `hover-expanded`: its in-flow width animates 64px → 264px over 180ms ease-out, the content column reflows, labels fade and slide in over the same 180ms, and the flyout gets its shadow and 10px right radius
**And** a pointer crossing the rail without resting does not expand it, and hovering the Menu button never expands it.

**Given** the sidebar is `hover-expanded` by pointer
**When** the pointer leaves the rail and flyout for 300ms
**Then** it returns to `rail`, unless `focusLatch` is set or the activity popover holds it open; re-entering resets the timer
**And** activating an item with the pointer leaves it open until that leave timer fires.

**Given** keyboard focus enters the sidebar from outside with `:focus-visible`
**When** the focus event arrives
**Then** the sidebar expands immediately and sets `focusLatch`; a pointer click that focuses an item does not
**And** `Esc` with focus inside (and no popover or modal open), routed through the shell's single keydown listener with no sidebar-local `Esc` handler (AD-107), collapses to `rail`, clears the latch and keeps focus on the same item; focus moves within the sidebar never re-expand until focus leaves and re-enters; keyboard activation keeps the panel open with focus on the item.

**Given** a guard applies (window below 1024px only for `pinned`; `expandOnHover` off; `selectModalOpen` true; the contact-detail LinkedIn column open on `/contacts/:id` while `viewportCompact` is true)
**When** a hover, hot-zone or focus trigger occurs
**Then** the guarded triggers do nothing: modal open freezes the state and cancels a pending open timer; `expandOnHover` off blocks pointer, hot-zone and focus expansion; the LinkedIn-column guard blocks pointer and hot-zone but not focus expansion, and the selector withholds a stored `pinned` while it holds (it applies again when the column closes)
**And** below 1024px hover-expand still works and still pushes; there is no overlay at any width.

**Given** a stored `pinned` and a 1024px-wide window
**When** an e2e test opens the LinkedIn column on `/contacts/:id` (Story 87.5)
**Then** the sidebar stays on the rail, the bounding boxes of the column and the contact details do not intersect, and the shell's `scrollWidth` is at most its `clientWidth`
**And** closing the column re-applies `pinned`.

**Given** the push transition
**When** it runs
**Then** only the sidebar's `width` transitions, the content column is `flex: 1; min-width: 0`, and `data-sidebar-transitioning` is set on the sidebar root between its own width `transitionstart` and `transitionend` (filtered to the root element) and mirrored in the slice
**And** with `prefers-reduced-motion: reduce` the width change and labels are instant while the 150ms and 300ms delays are unchanged.

**Given** Graph mode
**When** `Esc` is pressed with focus inside the sidebar
**Then** the graph capture handler (Story 86.10) runs first; if it called `preventDefault()` the sidebar ignores the event, otherwise the sidebar collapses.

**Given** the unit suite with fake timers
**When** it runs
**Then** it covers enter at 149 / 150ms, leave at 299 / 300ms, `holdCount > 0` blocking the leave collapse, the selector at 1023 / 1024px, focus latch on keyboard entry and not on click, `Esc` collapse with focus kept, each guard, and the reduced-motion path.

### Story 87.7: Wide windows open pinned, smaller ones on the rail

As a PersonalFLOW user who never chose a sidebar mode,
I want the sidebar to open expanded on a large screen and as a rail on a laptop,
So that the default fits my window now that the rail shows its labels on hover.

_Covers: AR4 (width-based default), AR6 (function fallback); UX-DR136, UX-DR137 (keeps its [ASSUMPTION] 1400px threshold), UX-DR207._

**Acceptance Criteria:**

**Given** no sidebar preference is stored
**When** the app starts
**Then** `sidebarMode` resolves from the window width (`pinned` above `NAV_DEFAULT_PINNED_MIN_WIDTH` 1400px, `rail` at or below it) through a function fallback of `readPref`, recomputed each launch and never written until the user toggles the pin
**And** a stored preference always wins over the width.

**Given** the e2e suite at its 1200px window
**When** it runs after this story
**Then** no page object assumes an expanded sidebar, fixtures that need labels set `personalflow:sidebarMode` to `pinned`, and the suite passes.

**Given** the unit suite
**When** it runs
**Then** it covers 1400 / 1401px with nothing stored, a stored `rail` above 1400px and a stored `pinned` below it, and asserts that nothing is written on launch.

### Story 87.8: Pin the sidebar with the pin, the Menu button or ⌘B

As a PersonalFLOW user,
I want to keep the labels visible with one click or ⌘B, and to see whether the sidebar is pinned,
So that the navigation stays open while I work, on any keyboard layout.

_Covers: FR43; AR4 (pin selectors), AR7 (⌘B), AR11 (`statusSlice` and `announce`), AR18 (`formatShortcut`); NFR-A1, NFR-A2, NFR-A5; UX-DR43, UX-DR70, UX-DR71, UX-DR77, UX-DR78, UX-DR85–UX-DR87, UX-DR99, UX-DR100, UX-DR105–UX-DR107, UX-DR109, UX-DR149, UX-DR153–UX-DR155, UX-DR164 (calls only), UX-DR166, UX-DR172, UX-DR175, UX-DR176, UX-DR178–UX-DR180, UX-DR183, UX-DR184, UX-DR208, UX-DR213, UX-DR214, UX-DR143 (tooltip fade), UX-DR240 (announcement calls)._

**Acceptance Criteria:**

**Given** a new slice `stores/ui/statusSlice.ts`
**When** this story lands
**Then** it exposes `announce(key, params)` with a fully qualified translation key and stores `announcement` as `{ id, key, params }` or null
**And** nothing renders it yet, so pin announcements stay silent until Story 88.1 mounts the status region.

**Given** the pin control in the flyout header and the top-bar Menu button (`sidebar-toggle-btn`)
**When** they render
**Then** both are `<button aria-pressed>` reading only `selectPinPressed`, `selectPinAvailable` and `selectPinBlockReason`; their accessible name and tooltip are `sidebar.pin` "Pin sidebar" or `sidebar.unpin` "Unpin sidebar" plus the kbd hint from `formatShortcut('B')`, and `accessibility.toggleSidebar` is no longer used by the shell
**And** the pressed state shows a filled glyph in `nav-active-bar` on a `nav-active-bg` square (outline glyph when unpressed); the pin is 26px and stays in the DOM with `visibility: hidden` on the rail, and the Menu button is a 32px top-bar icon button with `WebkitAppRegion: no-drag`.

**Given** pin is available (`selectPinAvailable`: the window is at least 1024px wide and the LinkedIn column is not holding the rail)
**When** the user activates the pin, the Menu button or presses ⌘B (Ctrl+B on Windows and Linux)
**Then** `togglePinned` toggles `sidebarMode`, writes it through `writePref`, and calls `announce('sidebar.pinned')` or `announce('sidebar.unpinned')`
**And** pinning from `hover-expanded` removes the shadow and right radius with no width change; unpinning goes to `hover-expanded` when the pointer is inside or the focused element matches `:focus-visible` inside the sidebar, else to `rail`; `pinned` never collapses on navigation, pointer leave or `Esc`.

**Given** the window is narrower than 1024px
**When** the user activates the pin, the Menu button or presses ⌘B
**Then** nothing changes visually: both controls are `aria-disabled`, at 50% opacity, still focusable, still named "Pin sidebar" / "Unpin sidebar" with `sidebar.pinTooNarrow` "Window too narrow to pin" as their description (`aria-describedby`) and tooltip, and activating them does not call `togglePinned`; ⌘B calls `togglePinned`, which leaves `sidebarMode` unchanged and announces `sidebar.pinTooNarrow`
**And** a stored `pinned` is kept and applies again once the window is at least 1024px wide.

**Given** the window is at least 1024px and narrower than 1400px and the LinkedIn column is open (`selectPinBlockReason` is `'linkedin-column'`)
**When** the user activates the pin, the Menu button or presses ⌘B
**Then** nothing changes visually: both controls are `aria-disabled`, at 50% opacity, still focusable, still named "Pin sidebar" / "Unpin sidebar" with `sidebar.pinBlockedByColumn` "Close the LinkedIn column to pin" as their description and tooltip, and activating them does not call `togglePinned`; ⌘B calls `togglePinned`, which leaves `sidebarMode` unchanged and announces `sidebar.pinBlockedByColumn`
**And** below 1024px `selectPinBlockReason` is `'too-narrow'` and the too-narrow name wins; closing the column makes both controls available again and re-applies a stored `pinned`; a unit test covers 1023 / 1024 / 1399 / 1400px with the column open and closed.

**Given** the ⌘B predicate in the shell's single keydown listener
**When** a `keydown` arrives
**Then** it toggles the pin and calls `preventDefault()` only if the event is not `defaultPrevented`, `isTextEntryTarget` is false, exactly one of `metaKey` / `ctrlKey` is held with no `altKey` or `shiftKey`, `event.key.toLowerCase()` is `b`, and `selectModalOpen` is false
**And** ⌘B inside a rich-text editor still bolds text, and no Electron menu accelerator is registered for ⌘B.

**Given** the shell tooltip
**When** the pin, Menu button or a top-bar icon button is hovered or focused
**Then** a Radix tooltip in a new `inverted` variant added to `ui/Tooltip.tsx` (`tooltip-bg` / `tooltip-fg`, `rounded.sm`, 120ms fade, no shadow, kbd at 70%) opens after 300ms on hover or immediately on focus, to the right of the pin (10px) and below the top-bar buttons, and closes on blur, leave or `Esc`
**And** under `prefers-reduced-motion: reduce` the tooltip fade is removed (the tooltip appears and disappears instantly) while the 300ms hover delay is unchanged, with a test
**And** when the tooltip text equals the accessible name its content is `aria-hidden`; no rail nav item ever gets a tooltip, and no shell element uses `title=`.

**Given** `utils/platform.ts`
**When** a shortcut label is rendered
**Then** `formatShortcut(key, mods?)` and `isMac` produce "⌘B" on macOS and "Ctrl+B" elsewhere from `window.electron.platform`, never `navigator.platform`, and no translation contains a key glyph
**And** `sidebar.pin`, `sidebar.unpin`, `sidebar.pinTooNarrow`, `sidebar.pinBlockedByColumn`, `sidebar.pinned` and `sidebar.unpinned` exist in en and fr.

**Given** the mutual exclusion of the AI chat panel and the LinkedIn column below 1400px (Story 87.5)
**When** opening the column closes the AI chat panel, opening the AI chat panel closes the column, or the window narrows below 1400px with both open (the column closes)
**Then** the closing path calls `announce('shell.closedChatForLinkedIn')` or `announce('shell.closedLinkedInForChat')` respectively, once per close, and nothing is announced at 1400px and wider, where both stay open
**And** both keys exist in en and fr with the EXPERIENCE strings, the locale-parity test passes, and a unit test asserts each call; they become audible with Story 88.1.

### Story 87.9: The command pill and an ordered top bar

As a PersonalFLOW user,
I want a visible "Search or create" pill in the top bar next to the view switch,
So that I can find or add a contact without remembering ⌘K.

_Covers: FR6, FR74; AR18 (platform, test-id alias); NFR-A1, NFR-A4, NFR-A5; UX-DR72–UX-DR76, UX-DR79–UX-DR84 (UX-DR84 overridden: the pill is present in Graph mode too, decision 2026-10-03), UX-DR156, UX-DR169, UX-DR204, UX-DR209–UX-DR211, UX-DR149 (top-bar order), UX-DR223, UX-DR229 (skip key), UX-DR239._

**Acceptance Criteria:**

**Given** the top bar
**When** it renders
**Then** it is 52px tall in `topbar-bg` with the Menu button at the left (80px from the left on macOS, 16px elsewhere), a centred cluster of the command pill immediately left of the view-mode toggle with an 8px gap, and a right cluster of theme, notifications and AI chat panel toggle (`⌘⇧A`) with 4px gaps and 16px right padding
**And** on macOS the bar is a drag region with every interactive element `WebkitAppRegion: no-drag`; on Windows and Linux it has no drag region and no window controls (native frame); in dark mode it has a 1px `sidebar-border` bottom border.

**Given** the command pill
**When** the top bar renders, in Classic or Graph mode
**Then** a 36px button (max 420px, shrinking before the toggle does) shows a Search icon, "Search or create…" and a kbd chip from `formatShortcut('K')`, opens the command palette exactly like ⌘K, and uses the `pill-bg` / `pill-border` tokens with the hover and focus-visible states from DESIGN
**And** it carries `data-testid="topbar-command-pill"` with `content-command-palette-trigger` kept as a hidden alias for one release, and e2e specs move to the new id; the content-area trigger is removed; the pill is rendered in Graph mode too (decision 2026-10-03), where it opens the same palette.

**Given** the view-mode toggle
**When** it renders
**Then** it is a WAI-ARIA `radiogroup` with `aria-checked` segments, roving tabindex and `←` / `→` switching, whose on segment uses `toggle-label-on` (600) in `nav-fg` and off segment `toggle-label` (500) in `nav-fg-muted`, on `toggle-track` / `toggle-thumb` tokens with a 200ms thumb slide (instant under reduced motion)
**And** test ids `view-mode-toggle`, `view-mode-classic` and `view-mode-graph` are unchanged.

**Given** the top-bar icon buttons
**When** they render
**Then** each is a 32px ghost button with an `aria-label` and a shell tooltip below it; the AI chat panel toggle exposes `aria-pressed` while the panel is open and receives focus back when the panel closes.

**Given** the top bar and the sidebar
**When** the user presses `Tab` from the start of the window
**Then** focus visits, in order, the "Skip to content" link (visible on focus), the Menu button, the command pill, the view-mode toggle (one stop), theme, notifications, the AI chat panel toggle, the pin (only while the sidebar is expanded), the nav roving set (one stop) and then the content, matching the visual order (decision 2026-10-05); `Shift+Tab` reverses it, with one asymmetry on the rail: a forward `Tab` skips the pin, which is `visibility: hidden` on the rail, and enters the nav, whose keyboard focus entry expands the sidebar, so `Shift+Tab` out of the expanded nav reaches the now-visible pin
**And** an e2e test asserts that order at 1440px with the sidebar on the rail and pinned, including the rail asymmetry, and each of these controls shows the 2px `focus-ring` with a 2px offset when focused (NFR-A4).

**Given** the shell
**When** it renders
**Then** a "Skip to content" link (`shell.skipToContent`, `data-testid="skip-to-content"`) is the first focusable element, `sr-only` until focused and then shown in the inverted tooltip colours 8px from the top and `{spacing.traffic-light-clearance}` (80px) from the left on macOS (clear of the traffic lights), 8px from the left elsewhere, with `-webkit-app-region: no-drag` so it stays clickable inside the top bar's drag region; activating it moves focus to `<main>` (`tabindex="-1"`)
**And** the top bar is the `<header>` banner landmark and the content column the `<main>` landmark, in both modes.

**Given** the locale files
**When** this story lands
**Then** `shell.skipToContent` ("Skip to content" / "Aller au contenu") exists in en and fr and the locale-parity test passes.

### Story 87.10: The same rail in Graph mode

As a user who switches to Graph mode,
I want the same rail, in the same place, with the graph view modes in it,
So that changing modes never rearranges my navigation.

_Covers: FR54; AR3 (graph registry entry), AR12, AR14 (baseline cleared), AR16 (Settings); NFR-A1, NFR-A2, NFR-A3; UX-DR88–UX-DR91, UX-DR127, UX-DR141, UX-DR149 (Graph-mode order), UX-DR150 (graph radiogroup keys), UX-DR195, UX-DR205._

**Acceptance Criteria:**

**Given** Graph mode
**When** the rail renders
**Then** the same sidebar frame, brand mark, header, footer, width and state are used, and its content comes from the `graph` registry entry (loaded with `React.lazy`) in `graph-mode/`
**And** switching between Classic and Graph mode moves the sidebar by 0px.

**Given** the graph rail content
**When** it renders
**Then** it is a `radiogroup` (`aria-label` = `graphMode.sidebar.viewModeGroup`) of "Work Relationships" and "Tag Linked" (existing `graphMode.sidebar.*` values) styled as nav items, with the checked item using the `nav-item-active` treatment, `↑` / `↓` and `Home` / `End` selecting within the group and `Tab` leaving it; in Graph mode nothing in the rail carries `data-rail-item` (neither the radios nor Settings), and a test asserts it
**And** there is no Network item, no classic group, no Duplicates dot, and no element is `aria-current`; the sidebar frame never writes `tabindex` inside the `radiogroup` and ignores arrow keydowns already `defaultPrevented` (AD-103), with a test.

**Given** the view-mode descriptions
**When** a radio is focused or hovered
**Then** `graphMode.sidebar.workRelationshipsDesc` / `tagLinkedDesc` are `sr-only` text referenced by `aria-describedby`, and a shell tooltip to the right of the row shows them only while the sidebar is `pinned` or `hover-expanded`; rows stay 36px.

**Given** the shared footer's Settings item
**When** it is activated in Classic or Graph mode
**Then** it calls `navigateClassic('/settings')` in both modes (AD-116), never a router link — the one footer exception to Story 87.3's `<Link>` items — with a test per mode; the `useNavigate` restriction on `components/sidebar/` from Story 86.9 stays in force.

**Given** Graph mode and keyboard focus on the AI chat panel toggle or the pin
**When** the user presses `Tab` through the sidebar
**Then** the view-mode `radiogroup` is one Tab stop, footer Settings is the next, separate Tab stop, and the status row button (when interactive) follows it; `Home` / `End` stay inside the radios and never jump to Dashboard / Settings, which happens only in Classic (decision 2026-10-05)
**And** a test asserts that Graph-mode Tab sequence and `Shift+Tab` in reverse.

**Given** the flyout in Graph mode
**When** labels are visible
**Then** the network statistics show as two `status-track` tiles with numerals in `nav-fg` in light and `accent-orange` in dark
**And** existing `graph-sidebar-*` test ids stay on the graph rail content, `graph-sidebar-collapsed` / `graph-sidebar-expanded` survive as hidden aliases for one release, `title=` attributes are removed, and `components/sidebar/GraphSidebar.tsx` is deleted.

**Given** `GraphSidebar` is deleted and no longer imports `BrandMark` / `BrandLockup`
**When** this story lands
**Then** `components/sidebar/components.tsx` is deleted after confirming nothing imports it (its `ENTITY_ACCENT_COLORS` has no other importer)
**And** it is removed from the shell colour-check baseline created in Story 87.1, which is then empty, and the colour check passes.

### Story 87.11: The "Expand sidebar on hover" setting and the first-run hint

As a PersonalFLOW user,
I want to turn off hover expansion and to be told once how the new rail works,
So that a magnifier or a shaky hand never opens the panel by accident, and I discover the rail without reading docs.

_Covers: FR43; AR6, AR17; NFR-A1; UX-DR98, UX-DR123, UX-DR139, UX-DR140, UX-DR181, UX-DR185, UX-DR206._

**Acceptance Criteria:**

**Given** the Settings page
**When** it renders
**Then** it shows an "Expand sidebar on hover" switch (`sidebar.expandOnHover`, en and fr) that reads `selectExpandOnHover`, writes through `setExpandOnHover(boolean)` and holds no local copy
**And** with the switch off, pointer rest, the hot-zone and keyboard focus entry never expand the rail, while the pin, the Menu button and ⌘B still toggle `pinned`.

**Given** the first launch of the new shell after the upgrade
**When** `RailHint` first mounts
**Then** it evaluates once whether `railHintSeen` is false, `window.__E2E__` is not true, `selectNavRailState` is `rail`, `expandOnHover` is on and `viewMode` is `classic`; if any check fails it calls `dismissHint()` and never shows
**And** otherwise it shows the shell tooltip anchored to the right of the first `[data-rail-item]` reading `sidebar.firstRunHint` with `formatShortcut('B')`.

**Given** the hint is visible
**When** the user hover-expands the rail, pins it, presses `Esc` or 8s pass
**Then** `RailHint` calls `dismissHint()`, the only writer of `railHintSeen` (`personalflow:railHintSeen` through the AD-106 helper), and the hint never shows again
**And** `railHintSeen`'s schema maps any present stored value to `true`.

**Given** the e2e fixture
**When** an e2e session starts
**Then** an init script sets `window.__E2E__ = true` before app scripts run, so the hint never appears in e2e runs, and fixtures that need labels set `personalflow:sidebarMode` to `pinned` explicitly.

### Story 87.12: Keyboard into and out of the LinkedIn profile view

As a keyboard user enriching a contact from LinkedIn,
I want to move into the native LinkedIn profile view and back out with the keyboard, and keep ⌘K and ⌘⇧A working while I am in it,
So that the profile view never traps my focus or swallows the app's shortcuts.

_Covers: AR20 (the two LinkedIn-view IPC additions); NFR-A1; UX-DR224, UX-DR229 (`linkedinTab.column.profileStop`), UX-DR232 (`linkedin-profile-stop`), UX-DR235 (focus on detach), UX-DR236._

Builds on Story 87.5 (the column and its native profile view).

**Acceptance Criteria:**

**Given** the column showing the profile view (Story 87.5)
**When** it renders
**Then** a focusable "LinkedIn profile" stop (`linkedinTab.column.profileStop`, `data-testid="linkedin-profile-stop"`) sits in the column's Tab order where the profile view is
**And** activating it (`Enter`, `Space` or click) calls a new renderer → main invoke channel `kg:linkedin-tab:focus`, whose handler calls `webContents.focus()` on the view, so keyboard focus moves into the native view; no script is injected into the view (`src/electron/services/linkedinTabBrowserService.ts` forbids it), and `Tab` / `Shift+Tab` stay native inside it.

**Given** keyboard focus inside the native view
**When** the view's `before-input-event` handler in the main process receives a key
**Then** it forwards only `Esc`, `⌘K` and `⌘⇧A` (Ctrl+K and Ctrl+Shift+A on Windows and Linux), calling `preventDefault()` on each, over one new main → renderer event `linkedin-tab:key-forwarded` with payload `{ key: 'escape' | 'cmd-k' | 'cmd-shift-a' }`
**And** every other input, `Tab`, `Shift+Tab` and `⌘B` included, reaches the view untouched; `⌘B` is not forwarded
**And** before sending each event the main process calls `webContents.focus()` on the app window's own webContents, so keystrokes stop reaching the view; it does the same when it detaches the view while the view holds focus.

**Given** a `linkedin-tab:key-forwarded` event in the renderer
**When** it arrives
**Then** the LinkedIn column, its one subscriber while mounted (unsubscribed on unmount), calls the action directly, never by dispatching a synthetic `keydown`: `escape` moves focus to the "LinkedIn profile" stop, where a second `Esc` closes the column through Story 87.5's `Esc` rule; `cmd-k` opens the command palette; `cmd-shift-a` runs the AI chat toggle of the shell's ⌘⇧A shortcut (`toggleAiAssistant`, in `useShellShortcuts` since Story 86.4); an overlay these open takes focus itself and returns it to the stop when it closes.

**Given** the native view holds keyboard focus
**When** it detaches (a modal, the palette, a popover, a menu or the suggestions review)
**Then** focus moves to the "LinkedIn profile" stop, never to `<body>`.

**Given** the two new channels
**When** this story lands
**Then** `kg:linkedin-tab:focus` and `linkedin-tab:key-forwarded` each follow the AD-4 ritual, like the precedent `linkedin-tab:sign-in-detected`: listed in `ipcChannelAllowlist.ts`, exposed through a typed operation, recorded in the contract snapshot, and `npm run validate:ipc` passes
**And** the renderer stays unprivileged and the shell adds no other IPC channel (AR20).

**Given** the locale files
**When** this story lands
**Then** `linkedinTab.column.profileStop` ("LinkedIn profile" / "Profil LinkedIn") exists in en and fr and the locale-parity test passes.

**Given** the test suites
**When** they run
**Then** a main-process unit test of the `before-input-event` filter asserts that exactly the three chords are forwarded, each with `preventDefault()` and preceded by focusing the app window's webContents, that a detach of the focused view refocuses it too, and that `Tab`, `Shift+Tab`, `⌘B` and every other key pass through
**And** a renderer integration test with a stubbed view and stubbed IPC covers: activating the stop invokes `kg:linkedin-tab:focus`; each forwarded key runs its action; `escape` then a second `Esc` closes the column with focus returning to "Enrich"; a detach while the view holds focus moves focus to the stop. It is not an e2e test: the connected profile state needs a live LinkedIn cookie that the e2e fixture lacks.

## Epic 88: Knowing what runs in the background

Users see a compact activity row ("2 running · 41%", with "1 failed" taking priority) that opens a popover to cancel, retry or dismiss tasks, an Offline row, and screen-reader announcements for activity, connectivity and pin changes. Builds on the Epic 87 sidebar footer; isolates the `@radix-ui/react-popover` addition and the sibling Radix version bump; replaces the current activity card. All activity state comes from one store, `activitySlice` (AR21).

### Story 88.1: One announcement region for screen readers

As a screen-reader user,
I want short spoken updates when I pin the sidebar or lose the connection,
So that I know what changed without hunting for it, and without a stream of chatter.

_Covers: FR40 (connectivity announcements); AR11; NFR-A2; UX-DR161, UX-DR163–UX-DR165, UX-DR191, UX-DR192, UX-DR240 (announcements audible)._

**Acceptance Criteria:**

**Given** `statusSlice` and `announce` from Story 87.8
**When** this story lands
**Then** the announcements they record are rendered by the region below, with plural forms selected through `params.count`
**And** the pin, unpin, too-narrow and blocked-by-column (`sidebar.pinBlockedByColumn`) announcements made by `togglePinned`, and the `shell.closedChatForLinkedIn` / `shell.closedLinkedInForChat` announcements from Story 87.8, become audible.

**Given** the sidebar footer
**When** the shell mounts, in Classic or Graph mode
**Then** it contains exactly one always-mounted, visually hidden `<div role="status" aria-live="polite" aria-atomic="true">`, present and empty before any announcement can happen
**And** this region is the only place that translates an announcement; no other chrome element carries `aria-live` or `role="status"` (`OfflineIndicator` and `ActivitySection` lose their own), while slot content, the AI chat panel and dialogs are out of scope.

**Given** several announcements within 1s
**When** the region renders them
**Then** they coalesce into the latest text, and the text clears to empty 3s after each announcement so an identical later message is announced again.

**Given** a hook `useShellAnnouncements` mounted once by `AppShell`
**When** `isOnline` turns false, then true
**Then** it calls `announce('offline.rowAria')` ("Offline — changes are saved on this device") once and `announce('offline.backOnline')` ("Back online") once
**And** both keys exist in en and fr, and hover or focus expansion and badge counts are never announced.

**Given** a test with fake timers and a screen-reader-style assertion on the region's text
**When** it runs
**Then** it covers pin, unpin, too-narrow and blocked-by-column announcements (the last two coalesced within 1s), `shell.closedChatForLinkedIn` and `shell.closedLinkedInForChat`, offline and back online, the 1s coalescing and the 3s clear.

### Story 88.2: The compact activity row and the Offline row

As a PersonalFLOW user,
I want a one-line summary of background work and a clear sign when I am offline,
So that I can tell at a glance whether an import is still running, has failed, or whether I am working offline.

_Covers: FR40, FR72; AR11 (activity transitions), AR21; NFR-A2, NFR-A5; UX-DR58–UX-DR60, UX-DR68, UX-DR69, UX-DR121, UX-DR128, UX-DR130–UX-DR132, UX-DR133 (as decided 2026-10-05), UX-DR134, UX-DR135, UX-DR162, UX-DR186–UX-DR190, UX-DR202 (`sidebar-activity-status`), UX-DR215, UX-DR216, UX-DR228, UX-DR233, UX-DR237, UX-DR238._

**Acceptance Criteria:**

**Given** a new slice `stores/ui/activitySlice.ts` and a hook `useActivitySync` mounted once by `AppShell`
**When** this story lands
**Then** `useActivitySync` is the only subscriber feeding the activity list (through `subscribeToActivityProgress`) and the only emitter of activity toasts: one per `toast`-tier activity reaching `completed` or `failed`, none for `silent` and `persistent`; it fetches on every mount and merges by id, never replacing a terminal status with a non-terminal one
**And** the slice holds the activity list, session-only `dismissedIds`, stage timestamps and a `loaded` flag, and exposes cancel and retry (via `activityDirectClient`; retry dismisses the retried id and returns its error so the caller shows `activity.retryFailed`), dismiss, and the selectors `selectVisibleActivities`, `selectRunningCount`, `selectFailedCount`, `selectFinishedCount`, `selectRunningPercent`, `selectStageTimestamps(activityId)` and `selectActivityLoaded`, with silent-tier items excluded from counts, percent and announcements
**And** "running" means `status` `running` or `pending`: `selectRunningCount` counts both and `selectRunningPercent` is the mean of their `progressPercent` with each pending item adding 0; `selectFinishedCount` counts undismissed `completed` or `cancelled` cards; `failed` is unchanged (decision 2026-10-05)
**And** the activity types move to `stores/ui/activitySlice.ts` before `useActivityCenter` is deleted; the status row, the activity card, the rail dot and `useShellAnnouncements` read the selectors; `useDuplicateScanProgress` keeps its own read-only subscription
**And** tests assert one toast per `toast`-tier completion, none for a silent scan, that dismissing a failed item in the card clears "1 failed" from the row, that a retry clears the original failure, that a pending-only list reads 1 running at 0%, and that a cancelled card counts as finished, never as running or failed.

**Given** background items in `activitySlice`
**When** at least one item is running (`running` or `pending`)
**Then** the footer shows a 28px status row (`data-testid="sidebar-activity-status"`) above the offline row and Settings: a filled 8px `status-progress` dot, `activity.statusRunning` ("2 running") in `status-row-strong`, `activity.statusPercent` (mean of the running items' `progressPercent`) right-aligned in `status-row`, and a 4px `status-progress` bar on a `status-track` track
**And** in every state of this story the row is non-interactive text, not `role="status"` (AD-111 allows one status region), until Story 88.3 makes it a button
**And** on the rail only the filled blue dot remains, centred; the current activity card stays below the row when labels are visible, so Cancel, Retry and Dismiss remain reachable until Story 88.3.

**Given** an item transitions to `failed`
**When** the row renders
**Then** the mark becomes an 8px `badge-dot` dot with a "!" glyph (white in light, `sidebar-bg-dark` in dark) and the strong text reads `activity.statusFailed` ("1 failed"), taking priority over the running count; the bar shows only while something still runs; the rail shows the same mark
**And** the failed state persists until the failure is retried or dismissed from the activity card.

**Given** no item is running or failed
**When** the row renders
**Then** when finished cards remain (`selectFinishedCount` above 0) it shows "N finished" (`activity.statusFinished_one` / `_other`, `aria-label` `activity.statusAriaFinished_one` / `_other`) with a hollow 8px neutral ring, also shown on the rail, until every card is dismissed (Story 88.3 makes the row a button)
**And** with no card left it shows `activity.statusEmpty` ("No background activity") in `nav-fg-muted` and is hidden on the rail; on cold load the row stays hidden until `selectActivityLoaded` is true, so "No background activity" never flashes before data.

**Given** the status row
**When** it renders
**Then** it carries `activity.statusAria_one` / `_other` ("2 background tasks running, 41 percent complete") as visually hidden text, `activity.statusAriaFailed_one` / `_other` ("1 background task failed") when items failed and none run, or `activity.statusAriaMixed` ("1 background task failed, 2 background tasks running, 41 percent complete") when both apply, or `activity.statusAriaFinished_one` / `_other` when only finished cards remain, and is not a live region
**And** a unit test covers 1 and 2 running, 1 failed alone, 1 failed with 2 running (mixed form), finished only, and that no form ever renders `NaN` or a percent while nothing runs.

**Given** the running, failed and finished states
**When** the row and the rail render
**Then** each state has its own mark shape (filled dot, dot with a "!" glyph, hollow ring), so state is never carried by colour alone (NFR-A5)
**And** a test asserts that the failed and finished marks differ from the running mark by shape (glyph present; outline versus fill), not only by colour.

**Given** `useShellAnnouncements`
**When** the running count changes, the last running item completes, or an item becomes `failed`
**Then** it calls `announce('activity.statusRunning', { count })` once per change to a count above 0, one announcement when the running count reaches 0 (the form is fixed by the next clause), `announce('activity.statusEmpty')` when the last card is dismissed, and `announce('activity.statusFailed', { count })` once per new failure
**And** a running → 0 transition makes exactly one announcement, matching the row's new text — `activity.statusFailed` when any undismissed card is failed, else `activity.statusFinished` — and never announces "0 running"; a percent change alone never announces; tests cover both forms of the running → 0 transition.

**Given** the app goes offline
**When** `isOnline` is false
**Then** a 28px Offline row (`offline-bg`, `offline-fg` text, 14px WifiOff icon, `rounded.md`) mounts above Settings, `aria-hidden`, and the rail shows an 8px `offline-fg` dot that is not focusable and has no tooltip
**And** nothing in the navigation is disabled, the row and dot disappear on reconnection, and the old `OfflineIndicator` is removed from the footer.

**Given** the locale files
**When** this story lands
**Then** `activity.statusRunning_one` / `_other`, `activity.statusFailed_one` / `_other`, `activity.statusPercent`, `activity.statusEmpty`, `activity.statusAria_one` / `_other`, `activity.statusAriaFailed_one` / `_other`, `activity.statusAriaMixed`, `activity.statusFinished_one` / `_other`, `activity.statusAriaFinished_one` / `_other`, `activity.retryFailed`, `offline.rowAria` and `offline.backOnline` exist in en and fr with the strings from EXPERIENCE › Voice and Tone, and the locale-parity test passes.

### Story 88.3: The activity popover

As a PersonalFLOW user,
I want to open the activity row and act on each task,
So that I can cancel a long import, retry a failed one or open what a finished task produced, without leaving the page.

_Covers: FR72; AR5 (popover hold), AR11, AR15 (popover layer presence), AR18 (Radix popover), AR21 (popover reads the slice); NFR-A1, NFR-A2, NFR-A5; UX-DR60 (button and popover trigger), UX-DR61–UX-DR67 (UX-DR66 keeps its [ASSUMPTION] in-place expansion), UX-DR133, UX-DR134 (interactive failed row), UX-DR202 (`activity-popover`), UX-DR218, UX-DR222 (popover part), UX-DR238 (focusable finished mark on the rail)._

**Acceptance Criteria:**

**Given** the dependencies
**When** this story lands
**Then** `@radix-ui/react-popover` 1.1.23 is added and the sibling Radix packages are bumped in the same change so `npm ls @radix-ui/react-dismissable-layer` and `npm ls @radix-ui/react-focus-scope` each show one copy
**And** a wrapper `ui/shadcn/popover.tsx` sets `data-shell-popover` and calls `useLayerPresence(open)` from Story 86.2 (so an open popover detaches the LinkedIn view like any other layer), with a test, and the hand-rolled `ui/Popover.tsx` is not used by the shell.

**Given** the status row from Story 88.2
**When** this story lands
**Then** in the running, failed and finished states it becomes a `<button aria-haspopup="dialog" aria-expanded>` named by the Story 88.2 label — `activity.statusAria_one` / `_other` while items run and none failed, `activity.statusAriaFailed_one` / `_other` when items failed and none run, `activity.statusAriaMixed` when both apply, `activity.statusAriaFinished_one` / `_other` when only finished cards remain — while the empty state stays non-interactive text, and the old activity card is removed from the sidebar
**And** a failed row stays interactive until the failure is retried or dismissed in the popover, and the row stays a button while any undismissed card remains (decision 2026-10-05); on the rail the finished ring stays visible and the row stays focusable while finished cards remain.

**Given** the status row is interactive
**When** the user clicks it or presses `Enter` or `Space`
**Then** `components/activity/ActivityPopover.tsx` opens a 320px `role="dialog"` (non-modal) popover named `activity.title` (`data-testid="activity-popover"`, `content-bg`, 1px `sidebar-border`, `rounded.lg`, `shadow-md`) with `side="right"` and `align="end"`, to the right of the status row when the sidebar is expanded and to the right of the rail otherwise, never upward
**And** it lists up to five activity cards from `selectVisibleActivities`, newest first, with each card's Cancel, Retry, Dismiss or View action calling the `activitySlice` actions, and a "View all activity" (`activity.viewAll`) link that expands the same popover to the full scrollable list without changing route.

**Given** the popover opens
**When** focus moves
**Then** focus goes to the first focusable control in the first card, or to the dialog element (`tabindex="-1"`) when there is none, and returns to the status row when the popover closes on `Esc`, outside click or a second activation of the row
**And** a test asserts the dialog role and the focus entry and return.

**Given** the popover is open
**When** the user dismisses its last card
**Then** the popover closes, focus moves to the `aria-current` nav item, else Dashboard (Classic), or to the checked view-mode radio (Graph), and the status region says `activity.statusEmpty` (decision 2026-10-05)
**And** completing the last running item never closes it — completed cards keep their actions and the row stays a button while it is open; tests cover the dismiss path in both modes and the completion path.

**Given** the status row is interactive
**When** the user tabs through the sidebar
**Then** the row is the stop after the nav roving set and before the content (EXPERIENCE › Keyboard) and shows the 2px `focus-ring` with a 2px offset when focused
**And** under `prefers-reduced-motion: reduce` the popover opens and closes without the shadcn fade and zoom.

**Given** the sidebar is `hover-expanded`
**When** the popover is open
**Then** `ActivityPopover` is the only caller of `holdOpen` (on open) and `releaseHold` (on close and in an unmount cleanup), so `holdCount` keeps the panel open; closing restarts the 300ms leave timer
**And** the sidebar frame treats focus moving into or out of `[data-shell-popover]` as inside the sidebar (no `focusLeft`, no new focus latch), and `ActivityPopover` calls `focusLeft` when focus leaves its content for a target outside the sidebar.

**Given** failed and completed items
**When** they appear in the popover
**Then** their cards keep Retry, Dismiss and View until the user acts, so a failed import is never lost from the shell.
