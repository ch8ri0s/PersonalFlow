# Validation Report — PersonalFLOW

- **DESIGN.md:** `_bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-10-02/DESIGN.md`
- **EXPERIENCE.md:** `_bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-10-02/EXPERIENCE.md`
- **Run at:** 2026-10-02T22:40+02:00

## Overall verdict

The pair is a usable contract and mechanically clean: all 110 unique `{token}` references in DESIGN.md and all real ones in EXPERIENCE.md resolve, every colour token has a hex and a light/dark partner (mode-invariant exceptions are named), all 23 stated contrast ratios recompute correctly, every `sources` file, every cited code identifier and every "existing" i18n key was verified against the tree, and all three mocks are linked inline with named content. Three high-impact gaps would send a story-dev the wrong way: the typography tokens are authored as rem against a stated 14px root but the prose, the Do's/Don'ts and the mock assume 16px-root pixel sizes (section labels become 8.75px, not 10px); graph-mode parity contradicts itself (the Network item is `aria-current` on a graph rail that has no Network item, and the status/offline rows are not mentioned in Graph mode at all); and the graph flow has no failure path. Fix those and the pair is strong.

The accessibility and feasibility lenses shift that picture from "fix three gaps" to "not yet implementable as written". Accessibility finds one critical: in light mode — the default theme, at the default 1024–1400px rail width — the rail's active state has no indicator that clears 3:1 (tint 1.10:1, bar 1.99:1, icon-opacity only), so the stated climax of Flow 1, "know where I am from the rail alone", fails SC 1.4.11 outright; it also raises the pressed pin (1.99:1), the graph-stats numerals (1.82:1), the self-contradicting status-row live region and the untestable ⌘B precedence rule to high. Feasibility finds a second critical: Classic and Graph are separate layout trees chosen above the router, each with its own sidebar state, so the "not a pixel moved" graph-mode parity needs a shared `AppShell` mounted above the view-mode switch that the spines never ask for. The activity popover assumes a Radix Popover the repo does not ship (`ui/Popover.tsx` is a hand-rolled portal with no dialog role, no focus management and no `side="right"`), hard-coded hex tokens would freeze the shell to the default palette, and the spine names no test-ids while 14 e2e/unit files pin today's state-prefixed `sidebar-collapsed|expanded-*` scheme. After de-duplication across the three reviewers: 2 critical, 15 high, 21 medium, 36 low. The criticals and highs must be resolved in the spines before story-splitting; the mediums can become recorded constraints.

## Category verdicts

- Flow coverage — **adequate**. Three flows with protagonist, numbered steps and climax; Flows 1 and 3 have failure paths, Flow 2 (the riskiest) does not; the activity-popover closure row resolves to no flow.
- Token completeness — **adequate**. 110/110 and 16/16 references resolve, every colour has hex + dark partner, all 23 stated ratios recompute; but typography is rem against a 14px root authored for 16px, and three failing orange pairs are unstated.
- Component coverage — **strong**. 19 names identical across frontmatter, DESIGN headings and EXPERIENCE rows, every row carries real rules; only the top-bar Menu button lacks a row.
- State coverage — **adequate**. Rail/hover/pinned, badges, status, offline, popover, narrow, first-run, graph, reduced motion, dark all walked; graph-mode parity contradicts itself and the footer rows are silent in Graph mode.
- Visual reference coverage — **strong**. Three mocks, byte-identical to `.working/`, each linked inline with named content; no orphans; mock-vs-spine deltas only named for the directions mock.
- Bloat & overspecification — **adequate**. Dense but decision-bearing; the px geometry restatement in Brand & Style is the one drift source, and the route table over-enumerates.
- Inheritance discipline — **adequate**. All sources, code identifiers, CSS values and 33 kept i18n keys verified; label drift against kept-as-is key values (Menu button, "View all", title case).
- Shape fit — **strong**. Canonical DESIGN order, all eight EXPERIENCE defaults plus both triggered sections; invented sections earn their place except the empty Open Questions.

## Findings by severity

### Critical (2)

**[Accessibility]** — In light mode the rail has no active-state indicator that meets SC 1.4.11 (3:1) (§ DESIGN.md Colors `nav-active-bar` + `nav-item-active`; EXPERIENCE.md Accessibility Floor)
The 2px orange bar is 1.99:1 on `sidebar-bg` and 1.81:1 on `nav-active-bg`; the tint is 1.10:1 (`#F0E6DE` vs `#F0F2F6`); bold is "irrelevant" on the rail by the spine's own words; `aria-current` is invisible. The only remaining cue is icon opacity 70%→100%. The rail is the default state at 1024–1400px, light is the default theme, and "know where I am from the rail alone" is the stated climax of Flow 1.
Fix: give light mode its own bar token `nav-active-bar: '#C2410C'` (4.62:1 on the sidebar, 4.21:1 on the active row) and keep `#F2994A` for dark only (8.70:1); or keep orange and add a non-colour cue that survives the rail (1px `nav-fg` outline on the active item). Recompute and state the ratio for the indicator, not only the text.

**[Feasibility]** — Graph parity cannot be built inside today's layout split — a shared AppShell above the view-mode branch is required (§ EXPERIENCE graph-rail, brand-mark, Flow 2 step 6; DESIGN graph-rail → `layout/AppRoutes.tsx:124-130`, `layout/AppLayout.tsx:81,193-287`, `graph-mode/GraphLayout.tsx:48,106-149`)
The spines say the brand mark is shared "so a mode switch does not re-mount it", the sidebar "did not move a pixel", and Classic/Graph "share the top bar and the sidebar shell". In code `AppRoutes` returns `<Suspense><GraphLayout/></Suspense>` above `<Routes>`, swapping the whole tree, TopBar and sidebar included; the first switch flashes a full-page loader because GraphLayout is lazy; each layout calls its own `useSidebar()` (local `useState`).
Fix: add to EXPERIENCE › Foundation › Shell layers: "One `AppShell` component (top bar + sidebar shell + right panels) is mounted above the view-mode branch. Classic routes and `GraphModeCanvas` render as its content child. GraphLayout and AppLayout stop rendering their own TopBar/sidebar." If out of scope, soften Flow 2 step 6 and the brand-mark row to "same width and state after the switch (re-mounted)".

### High (15)

**[Rubric · Flow coverage]** — Flow 2 (Marc, graph) has no failure path, and it is the riskiest flow in the set (§ EXPERIENCE.md:282–289)
Canvas resize on `transitionend`, `⌘B` precedence with focus on the canvas, mode switch preserving width — none has a failure beat.
Fix: add one — e.g. `⌘B` pressed while focus is in the graph search box (bold wins, nothing pins, Menu button still works), or `transitionend` never firing under reduced motion (canvas resizes on the instant width change instead).

**[Rubric · Token completeness, Accessibility]** — Typography tokens are rem against a stated 14px root but authored for 16px; four roles render below the spine's own 10px floor (§ DESIGN.md:394, :436, :600; frontmatter `typography.*`)
Confirmed `html { font-size: var(--font-size) }`, `--font-size: 14px`. Rendered: `nav-section` 0.625rem = 8.75px (uppercase, 0.08em tracking; prose says "10px section labels"), `badge` 8.75px, `tooltip-kbd` 9.6px, `brand-wordmark-prefix` 9.5px; `tooltip`/`status-row`/`toggle-label` 0.75rem = 10.5px against the Don't "never below 12px"; `nav-label` 12.25px, not the 14px the live sidebar renders. "No shell text is below 10px rendered" is false by its own tokens; downstream code mirrors the tokens.
Fix: state the shell typography in px (desktop-only shell) or recompute rem at the 14px root (10px = 0.714rem, 11px = 0.786rem, 12px = 0.857rem, 14px = 1rem); raise `badge` to 11px since it carries a count; make :394, :436 and the :600 Don't row agree with the tokens.

**[Rubric · State coverage, Accessibility, Feasibility]** — Graph-mode parity contradicts itself: Network is `aria-current` on a graph rail that has no Network item, and the footer rows are silent in Graph mode (§ EXPERIENCE.md:35, :78, :185, :199, Flow 2 step 3, Accessibility Floor bullet 1/3; DESIGN.md:585 → `components/sidebar/GraphSidebar.tsx:23-82,183-246`)
:78, :199 and Flow 2 step 3 say "Network item active / shows `aria-current`", but :185 and DESIGN.md:585 define the graph rail as "Work relationships · Tag linked, then footer Settings" (mock frame 4 confirms). Neither file says whether `activity-status-row`, `offline-row` or the Duplicates dot exist in Graph mode, although Inspiration rejects overlay modes precisely because losing the rail loses them — Graph mode loses them silently, including the `role="status"` offline announcement. The `Main navigation` landmark in Graph mode then offers a screen-reader user no path to Contacts/Companies/Duplicates. Today's expanded cards show `workRelationshipsDesc`/`tagLinkedDesc`; the spine drops them silently.
Fix: decide one of: (a) graph rail = the classic groups plus a VIEW MODE group outside the nav list, Network carries `aria-current`; or (b) graph rail = view-mode group only, no item is `aria-current`, the landmark is renamed (`Graph controls`), and the status row + offline row persist in the footer. Then update IA :78, State Patterns :199, Flow 2 step 3, DESIGN graph-rail, and say where the descriptions go.

**[Accessibility, Rubric · Token completeness]** — Pressed pin state is invisible to low-vision users — accent-orange glyph at 1.99:1 on the light sidebar (§ DESIGN.md:561; Colors `accent-orange` "pressed pin"; `sidebar-pin`)
`foreground-pressed: {colors.accent-orange}`. The filled-vs-outline glyph is a shape cue, but at 1.99:1 the filled glyph itself is not perceivable, so pinned/unpinned is effectively colour-only (SC 1.4.11, 1.4.1). No ratio is stated.
Fix: pressed = filled glyph in `nav-fg` on a `nav-active-bg` tinted 26px square (12.69:1 / 11.57:1), orange reserved for dark; keep `aria-pressed`; add the row to the Colors table and state that the pressed state is carried by `aria-pressed` + filled glyph + the "Unpin" name.

**[Accessibility, Rubric · Token completeness]** — Graph-rail stats tiles put accent-orange numerals on status-track: 1.82:1 in light (§ DESIGN.md:585; frontmatter `components.graph-rail.stats-numeral`)
Text fails 4.5:1 and even the 3:1 large-text floor. DESIGN.md labels it "live styling, unchanged" but still commits to it as spec. No ratio is stated.
Fix: numerals in `nav-fg` (on `#E4E9EE`: 11.6:1); orange only for a 2px tile accent; dark may keep orange (7.13:1). Add the row to the Colors table.

**[Accessibility]** — Status-row live region is self-contradictory — announces every percent tick or nothing (§ EXPERIENCE.md Components `activity-status-row`; Accessibility Floor bullet 5)
`activity-status-row` is one `<button aria-live="polite" aria-label=…>` whose visible content includes the percent. Screen readers announce live regions from DOM text changes, not `aria-label` changes — so it either announces every tick (visible "41%" mutates) or nothing (if only the label updates). Either violates the spine's "count transitions, never percent ticks".
Fix: a separate, always-mounted `sr-only` `<div role="status" aria-atomic="true">` whose text is only `activity.statusRunning` / `activity.statusEmpty`; percent lives in the button's visible text with the button not live; button name = `activity.statusAria`.

**[Accessibility, Feasibility]** — ⌘B precedence rule is correct in intent but not precise enough to implement or test; Escape ownership and the "no Electron accelerators" claim are also wrong (§ EXPERIENCE.md Sidebar state machine row 4; Keyboard ⌘B/Esc rows → `graph-mode/hooks/useGraphModeKeyboard.ts:14-21,50-64`, `hooks/ui/useCommandPalette.ts:94-103`, `src/electron/windowManager.ts:146-156`)
(1) "inside an `<input>`" is over-broad (checkbox/radio/range) and omits `<select>`, `role="textbox"`/`combobox` (cmdk palette), `[contenteditable]`, `readOnly`; (2) unspecified whether the check is on `event.target` or `document.activeElement`, nor that the listener must be bubble-phase on `window` and bail on `event.defaultPrevented` — Tiptap (Mod-B bold in `NoteEditor`/`AddNoteDialog`) handles keydown on its root, so a capture listener would steal bold; (3) modifier exclusivity unstated (⌘⇧B, ⌥⌘B, macOS Ctrl+B all qualify); (4) `event.key` vs `event.code` not chosen; (5) ⌘B while a modal Dialog or ⌘K palette is open is unspecified; (6) in Graph mode `useGraphModeKeyboard` takes `Escape` on `window` with `preventDefault`, so `Esc` in the rail does both; (7) "no Electron menu accelerators" is inaccurate — no `setApplicationMenu` call exists, so the default menu is live (no ⌘B clash, but Win/Linux shows that menu bar), and nothing forbids a future accelerator.
Fix: write it as a predicate — intercept iff `(isMac ? metaKey : ctrlKey) && !shiftKey && !altKey && code==='KeyB' && !defaultPrevented && !isTextEntryTarget(target)`, `isTextEntryTarget` defined once in `hooks/ui/` (reuse the graph hook's `isEditableTarget`) = `isContentEditable || closest('[role=textbox],[role=combobox]') || textual INPUT || TEXTAREA || SELECT`; listener on `window`, bubble phase; ignored while any `[role=dialog][aria-modal=true]` is open; `preventDefault()` only when intercepted; sidebar `Esc` handler `stopPropagation` when focus is inside the nav; "no Electron menu accelerator for B" stated as a Banned item.

**[Accessibility]** — Below 1024px the pin, Menu button and ⌘B are silent no-ops (§ EXPERIENCE.md Sidebar state machine row 5; State Patterns "Narrow window"; Components `sidebar-pin`)
A keyboard or VoiceOver user presses ⌘B and gets nothing — no announcement, no visible change; the explanatory tooltip exists only for pointer hover or focus on controls they may not have reached. The first-run hint still says "Pin with ⌘B" at that width.
Fix: on every no-op trigger push `sidebar.pinTooNarrow` into the polite status region; keep the pin `aria-disabled` (focusable); at <1024 swap the first-run hint to a width-free variant or suppress it.

**[Accessibility, Feasibility, Rubric · Flow coverage, Rubric · State coverage]** — Keyboard state machine contradicts itself on activation and Esc: focus-within re-expands, and the route-change focus it relies on is nowhere specified (§ EXPERIENCE.md:151, :155, :296; Sidebar state machine rows 3, 6–7; Flow 3 step 4 → no `useRouteFocus`/heading-focus anywhere in `src/renderer/src`)
Row "hover-expanded → nav item activated → rail" vs "hover-expanded → rail only if no element inside has focus" and "Focus inside holds it open". After `Enter`, focus stays on the item unless the page moves it — Flow 3 step 4 assumes "focus moves to the Settings page heading", but no page does that today and route-change focus management appears in no primitive. Focus-triggered open is also specified with both level (`:focus-within`, mock frame 7) and edge ("focus enters any rail item") semantics; with level semantics the `Esc → rail, focus stays` transition is undone on the next ↑/↓ and whether `↓` after `Esc` reopens is undefined. So either the panel cannot collapse for keyboard users, or focus is yanked somewhere unspecified.
Fix: define focus-open as edge-triggered on focus entering the `<nav>` from outside; add a `suppressedUntilLeave` latch set by `Esc` and by nav activation, cleared by pointer leave or focus leaving the rail — arrow/Home/End moves inside the rail do not reopen while latched; state that activation collapses regardless of focus and focus remains on the item (now rail, tooltip shown); add "pages move focus to their `<h1>` (`tabIndex=-1`) on route change" as a separate page-level requirement with an owner under Interaction Primitives › Keyboard, or remove that clause from Flow 3.

**[Feasibility, Accessibility]** — Rail tooltips can never appear on hover or focus, yet the Accessibility Floor makes them mandatory (§ EXPERIENCE.md Sidebar state machine row 3; Components `tooltip`; Accessibility Floor bullet 2; DESIGN.md `sidebar-rail`; Interaction Primitives → `components/sidebar/NavComponents.tsx:60-124`, no tooltip/aria-label today)
Pointer hover opens the flyout at 150ms, before the 300ms tooltip delay, and tooltips are suppressed while the flyout is open. Focus expands immediately, which also suppresses them. "Every rail item shows a tooltip on hover" is dead text.
Fix: rewrite the tooltip rule as "rail tooltips are only reachable while the `suppressedUntilLeave` latch is set (after `Esc`/activation) or below 1024px (the `pinTooNarrow` carrier)", or open them at ≤120ms; alternatively drop the hover/focus tooltip requirement for rail items since the visible label is the name.

**[Feasibility]** — The spine names no test-ids, and the "same DOM" design breaks today's state-prefixed scheme (§ EXPERIENCE Component Patterns; State Patterns › First run → `tests/e2e/pages/SidebarPage.ts:11-71`, `BasePage.ts:20`, `fixtures/electron-app.fixture.ts:207,303`, `visual/component-screenshots.spec.ts:33-62`, `graph-mode-aware-layout.spec.ts:214`, `GraphSidebar.test.tsx`)
Today the ids are `sidebar-{collapsed|expanded}`, `sidebar-{collapsed|expanded}-content-nav-link-<route>`, `graph-sidebar-{collapsed|expanded}`, `graph-sidebar-viewmode-*`, `graph-sidebar-stat-*`; SidebarPage/BasePage pick the prefix with `isVisible()` then click, and under hover-expand the prefix can flip between the check and the click. The default with no stored key changes from expanded to `rail` at the 1200px e2e window, and the fixture clears localStorage on every run, so the first-run hint (8s, over the content's top-left) appears in every e2e session.
Fix: add a "Test hooks" row to EXPERIENCE › Components: root `data-testid="sidebar"` + `data-state="rail|hover-expanded|pinned"`; state-independent `sidebar-nav-link-<route>`, `sidebar-pin`, `sidebar-activity-status`, `topbar-command-pill`; keep `sidebar-toggle-btn`, `view-mode-toggle`, `view-mode-classic|graph`; alias `sidebar-collapsed`/`sidebar-expanded` for one release; "the first-run hint is suppressed when `personalflow:railHintSeen` is set; the e2e fixture seeds it".

**[Feasibility]** — "Radix Popover" is not available — `ui/Popover.tsx` is a hand-rolled portal (§ EXPERIENCE `activity-popover`; DESIGN `activity-popover` "opens to the right of the panel" → `ui/Popover.tsx:54-104,119-157`, `package.json:280-293`)
`@radix-ui/react-popover` is not in `package.json`. The existing component has no `role="dialog"`, moves no focus in and returns none, places content only below or above (no `side="right"`), uses a `div role="button"` trigger, and its trigger only opens (cannot toggle closed).
Fix: record the constraint "add `@radix-ui/react-popover` (MIT) as a new shadcn `ui/shadcn/popover.tsx`; do not reuse `ui/Popover`"; or respecify the popover as a Radix `Dialog` with `modal={false}`.

**[Feasibility]** — In Graph mode, every hover peek resizes and reframes the Sigma canvas, and the spine only covers jitter (§ EXPERIENCE Interaction Primitives › Push transition (4); Flow 2 step 4 → `components/RelationshipGraph/SigmaGraphCanvas.tsx:436-532`, `hooks/useContainerWidthReady.ts`, `drawCommunityHalos.ts:218-224`)
Push changes the canvas container width on every rail hover. Sigma v3 refreshes only on `window` resize, so between transition start and the requested `transitionend` refresh the canvas is stale or clipped; a resize at constant camera state then shifts the graph's centre by 100px per peek. The spine never says how a sibling canvas learns about `transitionend` or which element carries `data-sidebar-transitioning`.
Fix: specify the mechanism — a shell store flag `sidebarTransitioning` (or `data-sidebar-transitioning` on the shell root) set on `transitionstart`, cleared on `transitionend`; the canvas calls `renderer.resize(); renderer.refresh()` once on clear and preserves the camera's graph-space centre (no `resetView`). State whether a graph-mode hover peek is acceptable at all or whether Graph mode should overlay — a decision reversal the user must make.

**[Feasibility]** — Hard-coded hex tokens bypass the palette system (§ DESIGN Colors intro "flattened to hex per mode", Do's "separate -dark tokens" → `styles/globals.css:54-61,228-235,292-502`, `components/settings/components/PalettePicker.tsx`, `components/Toolbar/ViewModeToggle.tsx:30,35`)
Settings ships a `PalettePicker` (default/navy/ocean/slate × light/dark) overriding `--sidebar`, `--sidebar-accent` (a `color-mix` of each palette's orange) and `--action-primary`. Hexes pre-flattened for the default palette (`nav-hover-bg #F0EBE8`, `nav-active-bg #F0E6DE`, `toggle-*`, `pill-*`, `tooltip-*`) would freeze the shell to one palette; `ViewModeToggle` already does this (`dark:bg-[#17304A]`).
Fix: add to DESIGN › Colors: "Hex values are the default-palette resolution used to verify contrast. Implementation defines CSS vars (`--nav-hover-bg: var(--sidebar-accent)`, `--nav-active-bg: color-mix(in oklab, var(--action-primary) 14%, var(--sidebar))`, …) in `:root`, `.dark` and every `[data-palette]` block. No arbitrary hex Tailwind classes." Contrast must then be checked for the other three palettes.

**[Feasibility]** — The activity status row loses failed and completed work — a failed import has no entry point (§ EXPERIENCE `activity-status-row`; State Patterns › Empty/Running activity → `components/activity/ActivitySection.tsx:39-77`, `hooks/activity/useActivityCenter.ts:24-42`)
Today `ActivitySection` renders whenever `activities.length > 0`, failed and completed included, with Retry/Dismiss/View. Under the spine "Empty" means no running work and becomes non-interactive text hidden on the rail.
Fix: add a "failed" state (red/amber dot + "1 failed", interactive, opens the popover). Define "running" as `status==='running'` (pending items at 0% drag the mean down) and the percent as the mean of `progressPercent` over running items.

### Medium (21)

**[Rubric · Flow coverage]** — The "What is running in the background?" closure row points to Flow 1 step 6, but no flow ever opens the activity popover (§ EXPERIENCE.md:87, :278)
Step 6 only glances at the rail dot. The popover is a new component with focus-move/return, an `[ASSUMPTION]`-tagged "View all" behaviour and its own mock, and no journey exercises it.
Fix: add a step to Flow 1 (click status row → popover opens, focus on first card → `Esc` → focus returns to the row) or a short Flow 4.

**[Rubric · Component coverage, Rubric · Inheritance discipline, Accessibility]** — The top-bar Menu button has no component row, and two controls carry three names for one state (§ DESIGN.md:565; EXPERIENCE.md:122, :180; Components `topbar`; Existing i18n keys)
It is the only pin trigger for mouse users on the rail, carries three tooltip variants and drives Flow 3 step 1, yet DESIGN.md names it only as a zone of `topbar`. Its `aria-label` is `accessibility.toggleSidebar` = "Toggle sidebar" while the tooltip `sidebar.menuTooltip` = "Pin or unpin sidebar" and the pin's own name flips Pin/Unpin; no `aria-pressed` is stated although it is the same toggle as the pin.
Fix: add `topbar-menu-button` to both files — visual = `topbar-icon-button` + the pin's pressed treatment when pinned; behaviour = `aria-pressed` mirrors `pinned`, accessible name = `sidebar.pin`/`sidebar.unpin` (or `sidebar.menuTooltip`), no-op + `pinTooNarrow` below 1024px; drop `toggleSidebar` from the shell.

**[Rubric · State coverage, Feasibility]** — Hover-expand and ⌘B while a modal Dialog or the ⌘K palette is open are unspecified (§ EXPERIENCE.md Sidebar state machine)
The rail is still hoverable under a Radix scrim; the push would re-layout the page behind a focus-trapped dialog.
Fix: one State row: while an `aria-modal` dialog is open, hover intent is suppressed and `⌘B` is ignored (or state that it is allowed and why).

**[Rubric · Inheritance discipline]** — Label drift against the key values the spine itself claims to keep as-is: "View all" and title-case graph labels (§ EXPERIENCE.md:178, :185; DESIGN.md:553, :585)
`activity.viewAll` = "View all activity" but the spine's link reads "View all"; `graphMode.sidebar.workRelationships` = "Work Relationships" / "Tag Linked" vs the spine's "Work relationships / Tag linked". A story-dev either ships two names or silently edits a key.
Fix: use the key values verbatim, or add the renames to the "New keys needed" table.

**[Accessibility, Feasibility]** — Graph-rail `radiogroup` inside the Main navigation landmark conflicts with the nav's roving-tabindex arrow model (§ EXPERIENCE.md Components `graph-rail`, `nav-item`; Keyboard ↑/↓)
In a radiogroup Up/Down select (selection follows focus); the spine says Up/Down "move between items across groups" to Settings, which is not a radio. An arrow press would both change the view mode and leave the group.
Fix: arrows inside the radiogroup select within the group only, Tab moves to Settings, and the radiogroup sits outside the nav list as its own tab stop; or model the two view modes as `aria-pressed` toggle buttons inside the normal roving sequence with Space/Enter to select.

**[Accessibility]** — Section group names disappear on the rail (§ DESIGN.md `nav-section-label`; EXPERIENCE.md Components `nav-section-label`)
The label is "replaced" by a divider on the rail and `<ul aria-labelledby>` is specified only "in flyout/pinned", so a screen-reader user hears "list, 4 items" or "list, Views, 4 items" depending on a visual state they cannot perceive, and the name changes under them when the panel opens.
Fix: keep the label element in the DOM at all times (`sr-only` on the rail), always reference it with `aria-labelledby`, `aria-hidden` only the decorative divider.

**[Accessibility]** — Focus-triggered expansion pushes content on every Tab pass, with no preference to turn auto-expand off (§ EXPERIENCE.md Sidebar state machine row 3; Interaction Primitives)
"Immediate — no delay for keyboard users" means tabbing Menu → rail → content reflows the page twice per traversal; magnifier users lose their viewport each time. The notis.ai inspiration is "fixed or auto-show", implying auto-show is optional.
Fix: add a global preference `sidebar.expandOnHover` (default on; off = pin/Menu/⌘B only, tooltips carry labels) and a 150ms focus dwell so a Tab-through does not open the panel.

**[Accessibility]** — Edge hot-zone opens a 200px push on any pointer rest, and there is no pointer-free dismissal (§ EXPERIENCE.md Sidebar state machine row 2; Keyboard `Esc`)
Tremor, magnifier panning and window-drag all park the cursor at the 6px edge strip. `Esc` collapses only "while focus is inside", so a pointer user cannot dismiss without moving the pointer (SC 1.4.13; the "does not obscure" exception is weak when a table loses 200px).
Fix: `Esc` collapses `hover-expanded` wherever focus is (unless a dialog/popover owns it); gate the hot-zone behind the same `expandOnHover` preference.

**[Accessibility]** — Rail badge dot on an active row in dark mode is 2.89:1, and its ring vanishes at 1.39:1 (§ DESIGN.md `sidebar-rail` dot-collapse rule; Colors `badge-bg` row)
`badge-bg-dark` `#DC2626` on `nav-active-bg-dark` `#352A22` = 2.89:1; the 1.5px ring (`sidebar-bg-dark` on the active tint) = 1.39:1. This exact state is Flow 1 step 4 ("Duplicates active … the dot remains").
Fix: ring colour = the row's actual background (`nav-active-bg` when active); choose a dark-mode dot that clears 3:1 on both `#060E18` and `#352A22` (e.g. `#F87171`-class red — recompute and state both).

**[Accessibility]** — View-mode toggle's selected segment is colour-plus-a-1.18:1-thumb (§ DESIGN.md `view-mode-toggle`; Colors `toggle-track/thumb`)
Both labels are `toggle-label` 500; on/off differ only by `nav-fg` vs `nav-fg-muted` and a thumb at 1.18:1 on the track (SC 1.4.1, 1.4.11). The mock uses 600 weight for the on-segment; the spine does not.
Fix: on-segment 600 weight (adopt the mock), thumb gets a 1px `pill-border` outline or a hairline `nav-fg`/20% stroke, `aria-checked` on segments.

**[Accessibility, Rubric · Flow coverage]** — "Sidebar expanded / collapsed" announcements are optional in the key table, assumed in Flow 3, and would chatter and mislabel as specified (§ EXPERIENCE.md:124–125, :297; New keys `sidebar.expanded/collapsed`; Flow 3 step 5)
If wired to the state machine, a VoiceOver user hovering the rail hears expanded/collapsed on every pass; Flow 3 step 5 announces "Sidebar expanded" on ⌘B when the panel was already hover-expanded; the i18n table marks the keys "(optional)" while the flow treats them as happening.
Fix: announce only pin/unpin with keys `sidebar.pinned` / `sidebar.unpinned`, make them required, never announce hover/focus transitions; update Flow 3 step 5.

**[Accessibility]** — Offline row `role="status"` is mounted when going offline, so it is frequently not announced; the rail dot's label is unreachable by keyboard (§ EXPERIENCE.md Components `offline-row`; Accessibility Floor bullet 6)
A live region inserted with its content already present is frequently skipped by VoiceOver/NVDA (the region must exist before the change). The rail-mode dot's label is a tooltip on a non-focusable element.
Fix: one always-mounted `sr-only` status region whose text flips between "" and `offline.rowAria`; the visual row/dot is `aria-hidden` and purely visual.

**[Accessibility, Feasibility]** — Tab order and roving entry are undefined: pin reachability, status-row placement, aria-current entry (§ EXPERIENCE.md Components `sidebar-pin` "Hidden on the rail"; Keyboard rows Tab/↑↓/Home/End; Flow 3 steps 1–3 → `components/sidebar/Expanded.tsx:54-122`)
The pin sits in the header before Dashboard yet is hidden on the rail, so keyboard users reach it only by Shift+Tab from the first item after focus has already expanded the panel; if "hidden" is `display:none` the tab order mutates mid-traversal. The status-row button sits between Bookmarks and Settings in the DOM. It is unclear whether Tab from Menu lands on the pin or Dashboard, and whether Tab into the nav goes to the first item (spine) or the `aria-current` item (APG convention).
Fix: list the tab stops in order: Menu → nav (roving; entry = `aria-current` item or else the first) → status row → offline (non-focusable) → pin (last, only when expanded; hide with `visibility:hidden`, not removal). Settings belongs to the roving set; ⌘B remains the primary keyboard path.

**[Accessibility]** — First-run hint: pointer-only copy, auto-dismisses, and anchor/storage key disagree with the mock (§ EXPERIENCE.md State Patterns "First run after upgrade"; `mockups/extras-…` Frame B)
"Hover the rail for labels" is pointer-only; it auto-dismisses after 8s whether or not a screen-reader user has reached it; anchored to "the rail's first item" in the spine but to Contacts (`aria-describedby`) in the mock; the spine omits the mock's "Got it" button and `role="status"`; storage key `personalflow:railHintSeen` vs mock `firstRunRailTipSeen`.
Fix: copy "Hover or focus the rail for labels · Pin with ⌘B"; keep the `Got it` button; do not auto-dismiss while the tip or its anchor has focus; announce once via the status region; align anchor and storage key.

**[Accessibility]** — Flyout labels truncate with ellipsis and have no visual full-name affordance (§ DESIGN.md `nav-item` geometry; EXPERIENCE.md Components `nav-item`)
"Tooltip only on the rail", so a truncated label ("Revérification en attente"-class names in a 200px flyout) has no visual full-name affordance; `aria-label` covers AT users only.
Fix: allow the tooltip in flyout/pinned when `scrollWidth > clientWidth`, or set a per-locale minimum flyout width.

**[Feasibility]** — The spine never says where the sidebar state lives (§ EXPERIENCE Sidebar state machine › Persistence → `hooks/app/useSidebar.ts:18-67`, `stores/ui/sidebarSlice.ts:1-56`, `stores/uiStore.ts:57`)
`useSidebar` is local per layout. `uiStore` already owns `sidebarSlice`/`selectSidebars`, but that slice holds the right-hand panels. The Menu button, ⌘B, the hot-zone, the popover hold and the graph canvas all need one shared source.
Fix: record "state lives in a new `uiStore` slice `navRailSlice` (`navMode`, `navPreference`, `navTransitioning`). Do not extend `sidebarSlice`."

**[Feasibility]** — The migration rule is ambiguous against today's data (§ EXPERIENCE Persistence; First run; Responsive → `hooks/app/useSidebar.ts:8-16,44-58`)
(a) A missing key means expanded today, so "absent → width default" silently moves most existing users at 1024–1400px to `rail`. (b) The resize handler writes `"true"` whenever the window drops below 768px, so a stored `"true"` is not proof of intent. (c) The hint skip rule is silent on an absent key at >1400. (d) "Window width" should say `window.innerWidth`, read on mount.
Fix: state "absent → `pinned` if `innerWidth > 1400`, else `rail`" or "absent → `pinned` (preserve today's default)"; add "the hint shows whenever the resolved mode is `rail`"; delete the <768 auto-collapse writer in the same change.

**[Feasibility]** — The push conflicts with the existing content margin rules (§ EXPERIENCE Push transition (1)(2); State Patterns › AI chat panel open → `styles/layout.css:11-23,203-221`, `layout/AppLayout.tsx:150-200`)
`.main-content-wrapper` transitions `margin-right` (0.3s), which the spine forbids. On `/contacts/:id` with the enhancement panel open it reserves 450px while the panel is 350px at ≤1400px (a pre-existing 100px gap). At 1280px pinned the contact detail column is ≈516px; at a 1024px hover peek ≈392px.
Fix: record "Replace the enhancement-panel `margin-right` with an in-flow flex column like the AI panel, or at least align 450/350 and drop its transition"; give contact detail a stated min content width.

**[Feasibility]** — Geometry contradicts the "same DOM, icons never move" rule (§ DESIGN `spacing.rail-item` / `rail-icon-size` / `nav-item-height`, `brand-lockup`, Do's row 4 → `components/sidebar/NavComponents.tsx:68,134`, `components.tsx:168-220`, mock `key-screen-app-shell.html:71-80`)
Rail items are 40px squares with 18px icons; flyout rows are 36px with 16px icons; a 34px brand mark on the rail plus a 22px lockup mark in the flyout header. If the DOM is shared, icons must change size and vertical rhythm on open, which the Do's ban. The key-screen mock uses 36px rows everywhere and a single 34px mark.
Fix: one row geometry for both states (36px tall, 40px-wide hit area on the rail, 16px icon); the flyout header keeps the 34px rail mark and adds only the wordmark.

**[Feasibility]** — The Windows/Linux top-bar spec does not match the window (§ EXPERIENCE Responsive & Platform › Windows/Linux; mock `extras-…-winlinux.html` → `src/electron/windowManager.ts:146-156`, `layout/AppLayout.tsx:247`)
On Win/Linux the window uses the native frame (no `titleBarStyle`, no `titleBarOverlay`), so native controls and the default menu bar sit above the 52px top bar, not inside it as the mock draws. A drag region inside the client area is redundant there.
Fix: restate the current reality ("native frame; Menu button at 16px; no drag region needed") or add an explicit main-process requirement (`titleBarStyle:'hidden'` + `titleBarOverlay`, `Menu.setApplicationMenu(null)` on Win/Linux). Detect the platform via `window.electron.platform`, not `navigator.platform`.

**[Feasibility]** — The i18n plural keys use a dead format (§ EXPERIENCE Voice › New keys / Existing keys → `i18n/locales/en.json` navigation.badge, `package.json` i18next ^26.3.1)
i18next v26 without `compatibilityJSON:'v3'` resolves plurals as `_one`/`_other` (39 keys already do). The proposed `activity.statusRunning_plural` and `navigation.badge.pendingRecheck_plural` will never be selected; the "kept as-is" `navigation.badge.pendingDuplicates_plural` is already dead in en and fr.
Fix: rename to `_one`/`_other` and migrate `pendingDuplicates` in the same change; `tests/unit/architecture/locale-parity.test.ts` requires the fr entries too.

### Low (36)

**[Rubric · Flow coverage]** — The command pill is in scope but only appears as a parenthetical alternate in Flow 1 step 2 (§ EXPERIENCE.md:274; memlog lines 20, 26)
Dark mode, first-run hint and Windows/Linux have no flow either; those are defensibly states, the pill is a placement decision worth one real step.
Fix: let Nadia use the pill in step 2 and keep the hover path as the alternate, or leave as is and accept.

**[Rubric · Token completeness]** — Command pill boundary is sub-perceptual by design; the consequence is not stated (§ DESIGN.md:418)
`pill-bg` on `topbar-bg` 1.09:1 and `pill-border` 1.23:1 light (1.09 / 1.36 dark); the affordance rests entirely on icon + placeholder + kbd chip.
Fix: one sentence: "the boundary is not relied upon for 1.4.11; the control is identified by its content."

**[Rubric · Token completeness]** — Several `components.*` values reference whole objects as values (§ DESIGN.md:293, :370–374)
`activity-popover.anchor: '{components.activity-status-row}'`, `graph-rail.rail/flyout/pinned/item/item-active: '{components.…}'`; a flattening resolver inlines the entire object into a single key.
Fix: express these as prose ("inherits sidebar-rail") or an `inherits`/`note` field.

**[Rubric · Token completeness]** — Prose-only geometry with no token (§ DESIGN.md:503, :541, :549, :557, :565, :581; EXPERIENCE.md:266)
Status/offline dot 8px (while `spacing.badge-dot` is 7px), dot ring 1.5px and offset 6px/7px, tooltip padding 4px 8px, top-bar cluster gaps 8px/4px/16px, brand-mark top margin 12px, Win/Linux Menu offset 16px.
Fix: tokenise the dot size (one `status-dot: 8px` or reuse `badge-dot`) and the top-bar gaps; leave the rest.

**[Rubric · State coverage]** — Window width crossing 1024px while `hover-expanded` (not pinned) is unspecified (§ EXPERIENCE.md:159)
`pinned → rail (forced)` is specified; the hover-expanded case is not.
Fix: add "hover-expanded is unaffected by the crossing; the pin control flips to no-op live."

**[Rubric · State coverage]** — Windows High Contrast (`forced-colors: active`) is not covered (§ EXPERIENCE.md State Patterns)
The tinted row and the 2px bar are erased by the UA, leaving bold + `aria-current` only.
Fix: one State row: active row gets a 1px `CanvasText` outline under forced colours; focus ring uses `Highlight`.

**[Rubric · State coverage]** — Touch-only input (Windows touch laptops, no hover) is unaddressed (§ EXPERIENCE.md Responsive & Platform)
The Menu button and `⌘B`/Ctrl+B already cover it.
Fix: say so in Responsive & Platform.

**[Rubric · State coverage]** — "The row returns to empty after the list has been seen or after 5s" — "seen" is undefined (§ EXPERIENCE.md:194)
Popover opened? Row hovered? Flyout open?
Fix: define as "after the popover has been opened since the last completion, or 5s".

**[Rubric · Visual reference coverage]** — DESIGN.md never links the extras mock, although its `activity-popover` and `topbar` (Win/Linux) sections are what it illustrates (§ DESIGN.md:553, :565)
EXPERIENCE.md links it at :178, :198, :266; DESIGN.md does not.
Fix: add the link at those two sections.

**[Rubric · Visual reference coverage, Accessibility]** — Mock/spine divergences on values the spines commit to are only named for the directions mock (§ DESIGN.md:464; `mockups/key-screen-app-shell.html`, `extras-…html`, `directions-left-navbar.html`)
Key-screen frame 3 says "Menu button and `⌘\` unpin" (decision is `⌘B`), frame 5 uses `#0B1220` / `#8B95A5` (spine `#060E18` / `#6BA3D6`), frame 7 says "4px blue focus ring" and `:focus-within` (spine 2px, edge-triggered), resolved inline tags remain. Across all three mocks: badge `#E5484D` (3.91:1) vs `#D4183D`; muted `#6B7280`/`#8B95A5` vs `#2F6B9D`/`#6BA3D6`; status dot and progress fill orange vs `status-progress` blue (violates "never orange for status"); offline dot grey `#9CA3AF` vs amber; light top bar `border-bottom` the spine forbids; pill fill sidebar-tone vs `content-bg`; popover opens upward vs "to the right"; popover named "Background activity" vs `activity.openList`; aside `aria-label="Primary"`/"Graph controls" vs `Main navigation`; Settings tooltip shows `⌘,` which the shortcut audit never lists.
Fix: one sentence after the key-screen link listing the deltas, plus one pass to re-token the mocks or a visible "values superseded by DESIGN.md" banner per frame.

**[Rubric · Bloat & overspecification]** — Brand & Style restates geometry in px that tokens already carry — and it is this restatement that has drifted (§ DESIGN.md:394)
"36px rows, 16px icons, 10px section labels, 2px gaps".
Fix: replace with token references or delete.

**[Rubric · Bloat & overspecification]** — "Every route in `AppRoutes.tsx`" restates the router (§ EXPERIENCE.md:55–78)
The rows that decide active-item derivation are useful; the onboarding / oauth / dev rows are noise a story-dev will never read for the shell.
Fix: collapse the "No nav — outside the shell" rows into one line.

**[Rubric · Bloat & overspecification]** — The i18n tables carry French copy — implementation payload, but the only place the fr strings exist (§ EXPERIENCE.md:114–135)
A story-dev consumes it directly; the Voice & Tone "Do" column must then match the key values exactly.
Fix: keep; align Voice & Tone with the key values.

**[Rubric · Inheritance discipline]** — DESIGN.md frontmatter carries `status`, `created`, `updated`, `sources` beyond the design.md spec (§ DESIGN.md:4–10)
The spec enumerates `name, description, colors, typography, rounded, spacing, components`; a tolerant parser ignores the extras, a strict one does not.
Fix: keep `sources` in EXPERIENCE.md only, or accept the risk knowingly.

**[Rubric · Inheritance discipline]** — `docs/04-specification/design-system.md` is listed as a source but contributes nothing the spine uses (§ DESIGN.md frontmatter `sources`)
It prescribes system fonts and a 15px base; the spine correctly says `globals.css` wins on both.
Fix: drop it from `sources` or note it as superseded for the shell.

**[Rubric · Inheritance discipline]** — memlog line 16 records Menu/shortcut as "additional triggers" for the hover reveal; the spine makes both pin toggles (§ `.memlog.md:16`, `:27`; EXPERIENCE.md:152)
The later `⌘B` decision (memlog line 27) supports the spine, but the earlier line is not amended.
Fix: append a memlog line stating Menu/`⌘B` toggle pin, not peek.

**[Rubric · Shape fit]** — "Open Questions — None" is an empty section (§ EXPERIENCE.md:301–303)
The resolution list it contains duplicates memlog line 33.
Fix: delete the section, or keep the one-line "all resolved 2026-10-02" as a closing note under Foundation.

**[Rubric · Shape fit]** — Inspiration & Anti-patterns sits between Foundation and IA (§ EXPERIENCE.md:28)
The reference examples place it after Responsive & Platform; consumers scanning for the IA table hit rationale first.
Fix: move it after Responsive & Platform.

**[Accessibility]** — Tooltip content equals the accessible name, so VoiceOver reads it twice (§ EXPERIENCE.md Components `tooltip` "Content = accessible name")
Radix sets `aria-describedby` on the trigger while open: "Duplicates, 3 pending, link, Duplicates · 3 pending".
Fix: `aria-hidden` the tooltip content when it duplicates the name, or render the kbd-only part as the description.

**[Accessibility]** — Activity popover is named with an action, and "focus moves to the first card" targets a non-focusable element (§ EXPERIENCE.md Components `activity-popover`)
`activity.openList` ("Open activity list") is an action, not a dialog name.
Fix: name = `activity.title` ("Activity", as the mock does); focus the first focusable control (Cancel/Retry/View) else the dialog element with `tabindex=-1`.

**[Accessibility, Rubric · Token completeness]** — Brand lockup: wordmark "FLOW" at 1.99:1 and prefix "Personal" at 9.5px / 2.97:1 rely on an unstated logotype exemption (§ DESIGN.md `brand-lockup`; Colors table)
Both are exempt under 1.4.3 (and `aria-hidden`), but the exemption is not stated and the prefix breaches the spine's own 10px floor.
Fix: add the wordmark row to the Colors table with the exemption stated; prefix 10px minimum; keep decorative.

**[Accessibility]** — Progress track is 1.09:1 (light) / 1.22:1 (dark) on the sidebar — the bar's 100% extent is invisible (§ DESIGN.md Colors `status-track`)
Fill vs track 4.23:1 is fine.
Fix: 1px inset hairline in `pill-border`, or accept and rely on the percent text (state that).

**[Accessibility]** — Physical-direction tokens throughout bake LTR into the contract (§ DESIGN.md Layout, Elevation, `nav-item-active`)
`radius-right`, `border-right`, bar "flush to the row's left edge", tooltip "to the right", `translateX −8px`, "pushes content right". Only en/fr ship today, so no RTL failure.
Fix: specify logical properties (`inline-start/end`) once.

**[Accessibility]** — Hit targets: pin 26px satisfies WCAG 2.2 SC 2.5.8 (24px), but the note cites the 44px AAA figure and the mock sizes differ (§ EXPERIENCE.md Accessibility Floor last bullet; mockups)
The mock draws the pin at 28px vs spine 26px, and the status row at 34px vs spine 28px.
Fix: cite 2.5.8 and align the mock.

**[Accessibility]** — `nav-hover-bg` is 1.06:1 (light) — hover feedback is effectively invisible to low-vision pointer users (§ DESIGN.md Colors `nav-hover-bg`)
Not an AA failure (hover is not a required state) but worth knowing before user tests.
Fix: none required; consider 12% tint.

**[Accessibility]** — `nav-fg-muted` on tinted rows passes with under 0.2 of headroom (§ DESIGN.md Colors)
4.60:1 on `nav-active-bg` (light), 4.78:1 on `nav-hover-bg`.
Fix: note it; never place muted text on tinted rows.

**[Feasibility, Accessibility]** — Shortcut glyphs are baked into translation values (§ EXPERIENCE New keys)
`sidebar.pinShortcutHint` = "⌘B" and `sidebar.firstRunHint` "…Pin with ⌘B", both "platform-swapped"; the glyph is platform, not language.
Fix: use `{{shortcut}}` interpolation fed by one `formatShortcut('B')` helper (also reused by the pill's kbd chip, `layout/AppLayout.tsx:247-253`), and drop `pinShortcutHint` as a key.

**[Feasibility]** — The accessible name "Duplicates, 3 pending" would be built by concatenating translated fragments; "this device" vs "this Mac" (§ EXPERIENCE `nav-badge`, Voice)
`offline.rowAria` says "this device" while the Voice table says "on this Mac".
Fix: add `navigation.itemWithCount` = "{{label}}, {{count}} pending" (`_one`/`_other`); pick one wording.

**[Feasibility]** — Active-item derivation by "prefix match" is a trap (§ `components/sidebar/NavComponents.tsx:67,133`, `components.tsx:90-98`)
Dashboard is active for `/`, and `'/'.startsWith`-style matching would light up every route; giving Network `path:'/network'` would highlight it on the `/network` page, which the spine says is not a nav target; test-ids are derived from `item.path`.
Fix: "segment-aware match (`path === p || path.startsWith(p + '/')`); Dashboard matches `/` exactly; Network matches only `viewMode==='graph'` and gets id `network`."

**[Feasibility]** — The tooltip variant needs code changes the spine does not mention (§ `ui/Tooltip.tsx:13-27`, `NavComponents.tsx:23-50,149-170`)
`TooltipContent` uses `zoom-in-95` plus slide animations on a surface background, which the spine bans on the rail; Radix Tooltip has no `disabled`, so suppression means controlling `open`; `NavBadge` creates its own `TooltipProvider` per badge.
Fix: name a `variant="inverted"` prop on `ui/Tooltip.tsx` (no zoom/slide, 120ms fade), hoist one provider (`delayDuration=300`) to the shell, remove the per-badge providers and badge tooltips.

**[Feasibility]** — `ViewModeToggle` has no roving tabindex or ←/→ handling; AI button lacks `aria-pressed`; Menu and theme buttons lack tooltips (§ `components/Toolbar/ViewModeToggle.tsx:44-77`, `TopBar.tsx:143-152,174-221`)
`role="radio"` buttons with none of the semantics the spine assumes exist.
Fix: list them as work, not "existing".

**[Feasibility]** — Command pill: trigger test-id is unpinned; palette open state is local per layout (§ `hooks/ui/useCommandPalette.ts:57`)
`content-command-palette-trigger` is pinned by no test (safe to rename).
Fix: TopBar needs an `onOpenCommandPalette` prop, or the state moves to the shell store along with the AI panel's.

**[Feasibility]** — Size gate: `NavComponents.tsx` is already 386 lines, about 160 of them the dead `UserDropdownMenu` family (§ `components/sidebar/NavComponents.tsx`)
Adding roving keys, tooltips, badges and the active bar there would breach the 500-line file limit.
Fix: plan files `sidebar/Shell.tsx`, `NavRail.tsx`, `NavItem.tsx`, `SidebarFooter.tsx`, `ActivityPopover.tsx`, `hooks/ui/useNavRailState.ts`, `useNavShortcut.ts`; delete the dead user-menu components.

**[Feasibility]** — Overflow: the rail must clip labels during the width transition, yet "overflow must not clip the ring" (§ EXPERIENCE Interaction Primitives; DESIGN Layout)
The rail needs `overflow-x: clip` during the 64→200/264 transition.
Fix: state that clipping is fine because rows sit inside the 12px rail padding, which holds the 4px ring; dots and rings must stay inside that padding.

**[Feasibility]** — `styles/tailwind.css` is never imported but still declares a conflicting `--color-sidebar: #F4F6F8` (§ `styles/tailwind.css`; DESIGN › sources)
Fix: note in DESIGN › sources that `globals.css` `@theme inline` is the only live mapping, so nobody "fixes" the wrong file.

**[Feasibility]** — The mock expands on Menu hover and the spine does not; "rests 150ms" lacks a movement tolerance; the hot-zone sits on the outer margin (§ mock `key-screen-app-shell.html` `.top:has(.menu:hover)+.body .sb`; EXPERIENCE Sidebar state machine row 2)
The left-edge hot-zone is actually the outer `m-1.5` margin outside the rounded container.
Fix: say "pointer stays inside the rail/hot-zone for 150ms (no velocity heuristic); Menu hover does nothing", and place the hot-zone on the AppShell root's left 6px.

## Reviewer files

- `review-rubric.md` · `review-accessibility.md` · `review-feasibility.md`

## Resolution plan (pre-filled by facilitator)

Critical and High findings, to be ticked after the fix pass:

- [x] **[Critical · Accessibility]** Light-mode rail active indicator fails SC 1.4.11 — give light mode its own `nav-active-bar` (`#C2410C`) or a non-colour cue; state the indicator ratio
- [x] **[Critical · Feasibility]** Graph parity needs a shared `AppShell` above the view-mode branch — add the Shell-layers sentence or soften Flow 2 step 6 / brand-mark to "re-mounted"
- [x] **[High · Rubric]** Flow 2 (Marc, graph) has no failure path — add one
- [x] **[High · Rubric, Accessibility]** Typography rem tokens vs 14px root — four roles below the 10px floor; restate in px or recompute rem; raise `badge` to 11px; align :394/:436/:600
- [x] **[High · Rubric, Accessibility, Feasibility]** Graph-mode parity contradiction — Network `aria-current` on a rail with no Network item; footer rows silent; pick (a) or (b) and update IA, State Patterns, Flow 2, DESIGN graph-rail, descriptions
- [x] **[High · Accessibility, Rubric]** Pressed pin at 1.99:1 — `nav-fg` filled glyph on `nav-active-bg` square in light; add Colors row
- [x] **[High · Accessibility, Rubric]** Graph-rail stats numerals at 1.82:1 — `nav-fg` numerals, orange as 2px accent; add Colors row
- [x] **[High · Accessibility]** Status-row live region self-contradictory — separate always-mounted `sr-only` `role="status"`, button not live
- [x] **[High · Accessibility, Feasibility]** ⌘B precedence not testable; Esc ownership and accelerator claim wrong — write the predicate, `isTextEntryTarget()` once, modal rule, `event.code`, `stopPropagation`, Banned accelerator
- [x] **[High · Accessibility]** Below 1024px pin/Menu/⌘B are silent no-ops — push `sidebar.pinTooNarrow` to the status region; width-free hint
- [x] **[High · Accessibility, Feasibility, Rubric]** Keyboard state machine contradicts itself on activation/Esc; route-change focus unspecified — edge-triggered focus-open, `suppressedUntilLeave` latch, activation collapses regardless of focus, page-level `<h1>` focus rule with an owner
- [x] **[High · Feasibility, Accessibility]** Rail tooltips can never appear yet are mandatory — rewrite the tooltip rule around the latch / <1024, or drop the requirement
- [x] **[High · Feasibility]** No test-ids; state-prefixed scheme breaks — add "Test hooks" row (`sidebar` + `data-state`, state-independent ids, one-release aliases, fixture seeds `railHintSeen`)
- [x] **[High · Feasibility]** Radix Popover not available — record "add `@radix-ui/react-popover` as `ui/shadcn/popover.tsx`" or respecify as non-modal `Dialog`
- [x] **[High · Feasibility]** Graph-mode hover peek resizes/reframes the Sigma canvas — specify `sidebarTransitioning` flag, single `resize()+refresh()`, camera centre preserved; decide whether graph-mode peek is acceptable
- [x] **[High · Feasibility]** Hard-coded hex tokens bypass the palette system — CSS vars per `:root`/`.dark`/`[data-palette]`; contrast checked for all four palettes
- [x] **[High · Feasibility]** Activity status row loses failed/completed work — add a "failed" state; define "running" and the percent mean


_All 17 critical/high findings were resolved in the spines on 2026-10-02 (fix pass logged in `.memlog.md` as a `change` entry). Four follow-up decisions (status-region announcements for ⌘B, "Expand sidebar on hover" setting, dark badge dot #F87171, graph descriptions sr-only) were taken by the user the same day. The `[NOTE FOR ARCHITECTURE]` on a shared AppShell above the Classic/Graph switch is handed off to `bmad-architecture`, not resolvable in a UX spine._
