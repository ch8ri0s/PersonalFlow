# Spine Pair Review — PersonalFLOW

Scope under review: application shell only (left navbar rail + hover flyout + pin, top bar, command pill, graph-mode parity, dark mode), per `.memlog.md` line 20. Judged against that scope and the memlog decisions, not the whole product. Reference examples read: `design-example-{shadcn,mobile,editorial}.md`, `experience-example-{shadcn,mobile}.md`, `references/design-md-spec.md`.

## Overall verdict

The pair is a usable contract and mechanically clean: all 110 unique `{token}` references in DESIGN.md and all real ones in EXPERIENCE.md resolve, every colour token has a hex and a light/dark partner (mode-invariant exceptions are named), all 23 stated contrast ratios recompute correctly, every `sources` file, every cited code identifier and every "existing" i18n key was verified against the tree, and all three mocks are linked inline with named content. Three high-impact gaps would send a story-dev the wrong way: the typography tokens are authored as rem against a stated 14px root but the prose, the Do's/Don'ts and the mock assume 16px-root pixel sizes (section labels become 8.75px, not 10px); graph-mode parity contradicts itself (the Network item is `aria-current` on a graph rail that has no Network item, and the status/offline rows are not mentioned in Graph mode at all); and the graph flow has no failure path. Fix those and the pair is strong.

## 1. Flow coverage — adequate

Checked: memlog needs (lines 6, 15–20, 25–32) and the closure table (EXPERIENCE › IA, 8 needs) against the three Key Flows. All three flows have a named protagonist, numbered steps and a bold climax beat. Flows 1 and 3 have failure paths; Flow 2 does not. Closure table rows resolve to a flow or state except the activity-popover row (see below).

### Findings

- **high** Flow 2 (Marc, graph) has no failure path, and it is the riskiest flow in the set — canvas resize on `transitionend`, `⌘B` precedence with focus on the canvas, mode switch preserving width (EXPERIENCE.md:282–289). _Fix:_ add one — e.g. `⌘B` pressed while focus is in the graph search box (bold wins, nothing pins, Menu button still works), or `transitionend` never firing under reduced motion (canvas resizes on the instant width change instead).
- **medium** The "What is running in the background?" closure row points to "Flow 1 step 6", but no flow ever opens `activity-popover` — step 6 only glances at the rail dot (EXPERIENCE.md:87, 278). The popover is a new component with focus-move/return, a `[ASSUMPTION]`-tagged "View all" behaviour and its own mock, and no journey exercises it. _Fix:_ add a step to Flow 1 (click status row → popover opens, focus on first card → `Esc` → focus returns to the row) or a short Flow 4.
- **medium** Flow 3 step 4 introduces "focus moves to the Settings page heading" on navigation (EXPERIENCE.md:296). Route-change focus management appears nowhere in Interaction Primitives, State Patterns or the Accessibility Floor, yet the state machine depends on it: if focus stayed on the rail item after `Enter`, the focus-triggered open would immediately re-expand the panel. _Fix:_ commit it as a rule under Interaction Primitives › Keyboard ("activating a nav item moves focus to the destination page's `h1`") and reference it from the `hover-expanded → rail` on-activate transition.
- **low** Flow 3 step 5 treats the "Sidebar expanded" announcement as happening, while the i18n table marks `sidebar.expanded` / `sidebar.collapsed` as "(optional)" (EXPERIENCE.md:124–125, 297). _Fix:_ decide — make it required or drop it from the flow.
- **low** The command pill is in scope (memlog lines 20, 26) but only appears as a parenthetical "(Alternate: …)" in Flow 1 step 2 (EXPERIENCE.md:274). Dark mode, first-run hint and Windows/Linux have no flow either; those are defensibly states, the pill is a placement decision worth one real step. _Fix:_ let Nadia use the pill in step 2 and keep the hover path as the alternate, or leave as is and accept.

## 2. Token completeness — adequate

Checked: scripted extraction of the YAML frontmatter (32 colour, 13 typography, 6 rounded, 41 spacing, 19 component entries) and every `{path}` in both bodies. DESIGN.md: 330 references / 110 unique, all resolve (20 are group-level object references such as `{typography.nav-label}` and `{components.sidebar-rail}`, which the spec's flattening resolver tolerates). EXPERIENCE.md: 16 unique, all resolve; the two "unresolved" hits (`{count}`, `{percent}`) are i18n `{{…}}` interpolations, not tokens. Every colour has a hex; every surface/text/badge colour has a `-dark` partner; the mode-invariant set (two oranges, focus ring, badge-fg, overlay-shadow) is declared as such. All 23 stated contrast ratios were recomputed and match (offline light 6.84:1 against the stated "≈6.9"). Frontmatter values for `--sidebar`, `--background`, `--sidebar-border`, `--destructive`, `--ring`, `--font-size`, the font family, `--sidebar-accent` 8%/10% and `SIDEBAR_SHADOW_LIGHT/DARK` were verified verbatim against `globals.css` / `components/sidebar/components.tsx`.

### Findings

- **high** Typography tokens are in rem against a stated 14px root (DESIGN.md:436, confirmed: `html { font-size: var(--font-size) }`, `--font-size: 14px`), but the values are authored for a 16px root and the prose/Do's/mock use the 16px-root pixel sizes. Rendered: `nav-section` 0.625rem = **8.75px** (prose says "10px section labels" at :394 and "Keep section labels at 10px" at :600; mock `.sec` is 10.5px); `badge` 0.625rem = 8.75px; `tooltip`, `status-row`, `toggle-label` 0.75rem = **10.5px** against the Don't "shrink any other shell text below 12px" (:600) and the mock's 12px tooltip; `nav-label` 0.875rem = 12.25px, not the 14px `text-sm` the live sidebar renders. Downstream code mirrors the tokens, so a story-dev ships 8.75px labels and violates the file's own floor. _Fix:_ state the shell typography in px (desktop-only shell, px is defensible) or recompute rem at the 14px root (10px = 0.714rem, 12px = 0.857rem, 14px = 1rem) and make :394, :436 and the :600 Don't row agree with the tokens.
- **medium** Three load-bearing orange combinations have no stated ratio and fail: graph-rail stats numerals `{colors.accent-orange}` on `{colors.status-track}` = **1.82:1** light (text, fails 4.5:1; DESIGN.md:585 commits this as spec "live styling, unchanged"); pressed pin `{colors.accent-orange}` glyph on `{colors.sidebar-bg}` = **1.99:1** (UI component, fails 3:1; DESIGN.md:561, the only non-colour cue is filled-vs-outline glyph, unstated as such); wordmark "FLOW" on the light sidebar = 1.99:1 (logotype, exempt under 1.4.3 but should say so). _Fix:_ add the three rows to the Colors table; use `{colors.nav-fg}` for the stats numerals or explicitly exempt them; state that the pin's pressed state is carried by `aria-pressed` + filled glyph + the "Unpin" name, not by colour.
- **low** Command pill boundary is sub-perceptual by design: `pill-bg` on `topbar-bg` 1.09:1 and `pill-border` 1.23:1 light (1.09 / 1.36 dark) (DESIGN.md:418). The reasoning is stated but the consequence is not — the pill's affordance rests entirely on icon + placeholder + kbd chip. _Fix:_ one sentence: "the boundary is not relied upon for 1.4.11; the control is identified by its content."
- **low** Several `components.*` values reference whole objects as values — `activity-popover.anchor: '{components.activity-status-row}'`, `graph-rail.rail/flyout/pinned/item/item-active: '{components.…}'` (DESIGN.md:293, 370–374). A flattening resolver inlines the entire object into a single key. _Fix:_ express these as prose ("inherits sidebar-rail") or an `inherits`/`note` field.
- **low** Prose-only geometry with no token: status/offline dot 8px (DESIGN.md:549, 557 — while `spacing.badge-dot` is 7px), dot ring 1.5px and offset 6px/7px (:503), tooltip padding 4px 8px (:581), top-bar cluster gaps 8px/4px/16px (:565), brand-mark top margin 12px (:541), Win/Linux Menu offset 16px (EXPERIENCE.md:266). Minor, but these are exactly the numbers a mock-to-code pass drifts on. _Fix:_ tokenise the dot size (one `status-dot: 8px` or reuse `badge-dot`) and the top-bar gaps; leave the rest.

## 3. Component coverage — strong

Checked: 19 component names in DESIGN.md frontmatter `components`, 19 `###` headings in DESIGN.md › Components, 19 rows in EXPERIENCE.md › Component Patterns — identical names, identical spelling, every row carries real rules (states table or anatomy on the visual side; ARIA, triggers and timing on the behavioural side). Items referenced inside components (kbd chip, Network-stats tiles, rail divider, first-run hint tooltip, "existing activity cards", theme dropdown) are either sub-parts of a rowed component or explicitly inherited unchanged.

### Findings

- **medium** The top-bar **Menu button** has no row in either file, although it is the only pin trigger for mouse users on the rail, carries three tooltip variants and drives Flow 3 step 1. DESIGN.md:565 names it only as a zone of `topbar`; EXPERIENCE.md:180 gives it an `aria-label` (`accessibility.toggleSidebar` = "Toggle sidebar") that differs from its visible tooltip ("Pin or unpin sidebar"), and no `aria-pressed` is stated although the pin control has one and the two are the same toggle. _Fix:_ add `topbar-menu-button` to both files: visual = `topbar-icon-button` + the pin's pressed treatment when pinned; behaviour = `aria-pressed` mirrors `pinned`, accessible name = tooltip text, no-op + `pinTooNarrow` below 1024px.

## 4. State coverage — adequate

Checked: walked sidebar (rail / hover-expanded / pinned), rail items and badges, status row, offline row, activity popover, top bar, command pill, view-mode toggle, graph rail, tooltip, first-run hint. Covered: cold load (sidebar + status row), empty activity, running, offline, 99+, narrow window, first run, graph mode, reduced motion, dark, focus-in/pointer-out, AI panel open, Not Found. Mocks confirm narrow, dark, keyboard and graph frames exist.

### Findings

- **high** Graph-mode parity contradicts itself and is silent on the footer. EXPERIENCE.md:78, :199 and Flow 2 step 3 say "Network item active / Network shows `aria-current`" in Graph mode, but EXPERIENCE.md:185 and DESIGN.md:585 define the graph rail as "Work relationships · Tag linked, then footer Settings" — no Network item (the key-screen mock frame 4 confirms: only those three labels). Neither file says whether `activity-status-row`, `offline-row` or the Duplicates dot exist in Graph mode, yet the Inspiration section rejects overlay modes precisely because "losing the 64px rail loses the badges, the status dot and the offline dot" (EXPERIENCE.md:35) — Graph mode loses them silently, including the `role="status"` offline announcement. _Fix:_ decide one of: (a) graph rail = the classic groups plus a VIEW MODE group, Network carries `aria-current`; or (b) graph rail = view-mode group only, no item is `aria-current` (the top-bar toggle's checked segment carries Graph state), and the status row + offline row persist in the footer. Then update IA :78, State Patterns :199, Flow 2 step 3, DESIGN graph-rail.
- **medium** Focus-triggered open is specified with both semantics: level-triggered `:focus-within` (EXPERIENCE.md:151; mock frame 7) and edge-triggered "keyboard focus enters any rail item" (same row). With level semantics the `Esc → rail, focus stays on the item` transition (:155) is undone on the next frame, and whether `↓` after `Esc` reopens the panel is undefined. _Fix:_ define as edge-triggered on focus entering the `<nav>` from outside; after `Esc`, arrow/Home/End moves inside the rail do not reopen until focus leaves and re-enters (or the user presses `→`/`Space` on the Menu button).
- **medium** Hover-expand while a modal `Dialog` is open is unspecified. The rail is still hoverable under a Radix scrim; the push would re-layout the page behind a focus-trapped dialog. _Fix:_ one State row: while an `aria-modal` dialog is open, hover intent is suppressed and `⌘B` is ignored (or state that it is allowed and why).
- **low** Window width crossing 1024px while `hover-expanded` (not pinned) is unspecified; `pinned → rail (forced)` is (EXPERIENCE.md:159). _Fix:_ add "hover-expanded is unaffected by the crossing; the pin control flips to no-op live."
- **low** Windows/Linux are supported but `forced-colors: active` (Windows High Contrast) is not covered: the tinted row and the 2px bar are erased by the UA, leaving bold + `aria-current` only. _Fix:_ one State row: active row gets a 1px `CanvasText` outline under forced colours; focus ring uses `Highlight`.
- **low** Touch-only input (Windows touch laptops, no hover) is unaddressed; the Menu button and `⌘B`/Ctrl+B already cover it. _Fix:_ say so in Responsive & Platform.
- **low** "The row returns to empty after the list has been seen or after 5s `[ASSUMPTION]`" (EXPERIENCE.md:194) — "seen" is undefined (popover opened? row hovered? flyout open?). _Fix:_ define as "after the popover has been opened since the last completion, or 5s".

## 5. Visual reference coverage — strong

Checked: `mockups/` holds three files (`directions-left-navbar.html`, `key-screen-app-shell.html`, `extras-activity-popover-first-run-winlinux.html`), byte-identical to `.working/`; `imports/` is empty (memlog line 33 confirms no user imports); no `wireframes/`. Every file is linked inline at the relevant section with a statement of what it illustrates (directions → Direction 3 at DESIGN.md:394 and EXPERIENCE.md:16; key-screen with its 7 frames at DESIGN.md:464 and EXPERIENCE.md:145; extras at EXPERIENCE.md:178, :198, :266 for popover, first-run and Win/Linux respectively). "Spines win on conflict" is stated once per spine. No orphans.

### Findings

- **low** DESIGN.md never links the extras mock, although its `activity-popover` (:553) and `topbar` (:565, Win/Linux) sections are what it illustrates. _Fix:_ add the link at those two sections.
- **low** Known deltas between the promoted mocks and the decided spines are only named for the directions mock (overlay flyout, Merge History). The key-screen mock also disagrees: frame 3 says "Menu button and `⌘\` unpin" (decision is `⌘B`), frame 5 uses dark tokens `#0B1220` / `#8B95A5` (spine: `#060E18` / `#6BA3D6`), frame 7 says "4px blue focus ring" and `:focus-within` (spine: 2px, edge-triggered), and the resolved `[ASSUMPTION]`/`[NOTE FOR UX]` inline tags are still in the file. _Fix:_ one sentence after the key-screen link listing these deltas, so a consumer who opens the mock first is not misled.

## 6. Bloat & overspecification — adequate

Both files are dense but almost every cell is a decision a consumer needs. DESIGN.md's editorial voice (Brand & Style, Colors stories) is appropriate for its file. EXPERIENCE.md prose stays behavioural except in the flow climaxes, which match the reference examples' register. The Interaction Primitives "Reflow jitter" paragraph is implementation guidance, but it is the mitigation set for the push decision and earns its place.

### Findings

- **low** Brand & Style restates geometry in px ("36px rows, 16px icons, 10px section labels, 2px gaps", DESIGN.md:394) that tokens already carry — and it is this restatement that has drifted from the tokens (see §2). _Fix:_ replace with token references or delete.
- **low** "Every route in `AppRoutes.tsx`" (EXPERIENCE.md:55–78) restates the router. The rows that decide active-item derivation (prefix matches, redirects, Not Found) are useful; the onboarding / oauth / dev rows are noise a story-dev will never read for the shell. _Fix:_ collapse the "No nav — outside the shell" rows into one line.
- **low** The i18n tables carry French copy (EXPERIENCE.md:114–135). This is implementation payload rather than experience, but it is the only place the fr strings exist and a story-dev consumes it directly — keep, but then the Voice & Tone "Do" column must match the key values exactly (see §7).

## 7. Inheritance discipline — adequate

Checked: all four `sources` paths exist. The `<1100` sidebar table the spine cites is real (`ux-design-specification.md:2802–2803`). `globals.css` values match the frontmatter. `switchToGraph(currentRoute)` / `switchToClassic()` exist (`stores/ui/viewModeSlice.ts:41, :54`); `personalflow:sidebarCollapsed` exists (`hooks/app/useSidebar.ts:6`); `isOnline` (`hooks/useNetworkStatus.ts`), `GraphLayout`, `--sidebar-item-height` and `.sidebar--spacious` (`layout.css:35, :65`) exist. All 33 "existing i18n keys kept as-is" resolve in `i18n/locales/en.json`; the keys listed as new are correctly absent. Nav labels match the key values verbatim. Component names are identical across all four places they appear. EXPERIENCE token references all resolve to DESIGN tokens by name.

### Findings

- **medium** Accessible-name and label drift against the key values the spine itself claims to keep as-is: Menu button name `accessibility.toggleSidebar` = "Toggle sidebar" vs its tooltip `sidebar.menuTooltip` = "Pin or unpin sidebar" (EXPERIENCE.md:122, :180); `activity.viewAll` = "View all activity" but the spine's link reads "View all" (:178; DESIGN.md:553); `graphMode.sidebar.workRelationships` = "Work Relationships" / "Tag Linked" (title case) vs the spine's "Work relationships / Tag linked" (:185; DESIGN.md:585). A story-dev either ships two different names for one control or silently edits a key. _Fix:_ use the key values verbatim, or add the renames to the "New keys needed" table.
- **low** DESIGN.md frontmatter carries `status`, `created`, `updated`, `sources` (DESIGN.md:4–10). The design.md spec enumerates `name, description, colors, typography, rounded, spacing, components`; the reference examples carry none of the extras. A tolerant parser ignores them; a strict one does not. _Fix:_ keep `sources` in EXPERIENCE.md only, or accept the risk knowingly.
- **low** `docs/04-specification/design-system.md` is listed as a source but contributes nothing the spine uses (it prescribes system fonts and a 15px base; the spine correctly says `globals.css` wins on both). _Fix:_ drop it from `sources` or note it as superseded for the shell.
- **low** memlog line 16 records the Menu button and the shortcut as "additional triggers" for the hover reveal; the spine makes both pin toggles (EXPERIENCE.md:152). The later `⌘B` decision (memlog line 27) supports the spine, but the earlier memlog line is not amended. _Fix:_ append a memlog line stating Menu/`⌘B` toggle pin, not peek.

## 8. Shape fit — strong

Checked: DESIGN.md body sections are in canonical order and all eight are present (Brand & Style → Colors → Typography → Layout & Spacing → Elevation & Depth → Shapes → Components → Do's and Don'ts). EXPERIENCE.md has all eight required defaults plus both triggered sections (Inspiration & Anti-patterns — reference products and rejects are in the memlog; Responsive & Platform — breakpoints and three OSes). Invented sections: "Sidebar state machine" (the heart of the contract — earns its place), "Closure table" (earns it), "Every route" (borderline, §6), i18n tables (earn it for story-dev), "Open Questions".

### Findings

- **low** "Open Questions — None" is an empty section (EXPERIENCE.md:301–303). The resolution list it contains duplicates memlog line 33. _Fix:_ delete the section, or keep the one-line "all resolved 2026-10-02" as a closing note under Foundation.
- **low** Inspiration & Anti-patterns sits between Foundation and IA (EXPERIENCE.md:28); the reference examples place it after Responsive & Platform. Not order-locked, but consumers scanning for the IA table hit rationale first. _Fix:_ move it after Responsive & Platform.

## Mechanical notes

- Token references: 110/110 unique DESIGN.md references resolve; 16/16 EXPERIENCE.md references resolve. `{{count}}` / `{{percent}}` (EXPERIENCE.md:126–130) are i18n interpolations and will be caught by a naive `{path}` extractor — not defects.
- Group-level references (`{typography.nav-label}`, `{components.sidebar-rail}` etc., 20 distinct) are object references, legal under the spec's flattening model, but note §2 on `anchor` / `graph-rail.*` values.
- Contrast: all 23 stated ratios recompute within 0.06 (offline light 6.84 vs "≈6.9"). Unstated failing pairs: accent-orange on status-track 1.82 (light), accent-orange glyph/wordmark on sidebar 1.99 (light), focus-ring on nav-active-bg 3.08 (passes, barely — worth stating since it is the active-row focus case).
- Typography: all 13 roles are rem; at the verified 14px root they render 8.75 / 9.5 / 9.6 / 10.5 / 12.25 / 13.3px. Prose cites 10 / 12 / 14px. See §2 high.
- Name consistency: `nav-item-active` is used as both a component (frontmatter, headings, EXPERIENCE row) and a state of `nav-item` (DESIGN states table "active → see nav-item-active") — consistent across files, acceptable.
- Frontmatter: DESIGN.md adds `status/created/updated/sources` beyond the design.md spec; EXPERIENCE.md frontmatter matches the reference examples (`name/status/sources/updated`) plus `description/created`.
- Cross-refs: `DESIGN.md › Colors`, `› Components`, `› nav-badge`, `EXPERIENCE.md › Component Patterns`, `› Responsive & Platform` all point at headings that exist. `[ASSUMPTION]` tags: 12 in DESIGN.md, 8 in EXPERIENCE.md, all on genuinely undecided details; none hides a memlog decision. `[NOTE FOR UX]`: 2 (About PersonalCRM rename; 26px pin below 44px comfort).
- Code claims verified: `--sidebar #F0F2F6`, dark `--sidebar: var(--background)` = `#060E18`, `--sidebar-border #E4E9EE / #092C4C`, `--destructive #d4183d / #dc2626`, `--ring #3F88C5`, `--font-size 14px`, `html { font-size: var(--font-size) }`, Rethink Sans body, `SIDEBAR_SHADOW_LIGHT/DARK` strings verbatim, `--sidebar-item-height 2.25rem`, `.sidebar--spacious`, `personalflow:sidebarCollapsed`, `switchToGraph(currentRoute)`, `switchToClassic()`, `isOnline`, `GraphLayout`, `ux-design-specification.md:2802` `<1100px` row, 26 routes in `AppRoutes.tsx` matching the spine's route table.
- Mocks: `mockups/*` byte-identical to `.working/*`; `imports/` empty; no `wireframes/`. Key-screen mock still carries `⌘\`, 4px focus ring, `:focus-within`, `#0B1220`/`#8B95A5` dark values and the two resolved inline tags (§5).
- No Mermaid in either spine.

## Severity totals

- critical: 0
- high: 3 (Flow 2 failure path; typography rem/px conflict; graph-mode parity contradiction)
- medium: 7
- low: 19
