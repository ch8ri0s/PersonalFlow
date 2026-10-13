# Spine Pair Review — PersonalFlow (Update 2026-10-05)

Scope: the whole pair, weighted on the 2026-10-05 amendments (M1 pin-blocked-by-column, M3 Enrich button and LinkedIn column, M4 visual tab order, M5 status-row `aria-label` plurals and failed form, M6 popover auto-close, brand-mark note (5), floored ratios, focus-ring wording). Inputs: `git diff` of both spines, `.memlog.md` entries dated 2026-10-05, `implementation-readiness.md` (re-run 2026-10-05), architecture spine AD-104/105/114/115, live `en.json` locale, `useActivityCenter.ts`. Shape references: `design-example-{shadcn,mobile,editorial}.md`, `experience-example-{shadcn,mobile}.md`, `references/design-md-spec.md`.

## Overall verdict

The amendments are mechanically clean. All 112 unique DESIGN token references and 9 EXPERIENCE references resolve. The 22 component names match in DESIGN › Components and EXPERIENCE › Component Patterns. The new keys have en and fr values with `_one`/`_other` plurals. The recomputed ratios and the note (5) gradient stops check out. The problem is that the amendments were applied locally and not carried through the pair, and four high-severity contradictions are left for downstream:

- M6 auto-close conflicts with the rule that completed cards are kept. It also misses the case that started M6: the row loses its anchor while a completed card is still showing.
- M6 has no focus target in Graph mode.
- The M1 LinkedIn-column override is missing from the effective-state formula and the transition rows.
- The sidebar-pin row still describes the old M4 tab order.

None of these is critical, and each one is a single-paragraph fix. Several medium items cover places that still state only the 1024px rule, and brand-mark tokens that lag behind note (5).

## 1. Flow coverage — adequate

Checked: the closure table (EXPERIENCE.md:89–98, 8 needs) against the Key Flows (EXPERIENCE.md:396–428). Also checked: the sources' journeys (`ux-design-specification.md` Journeys 1–4 are product-level; only Journey 4, Marcus's graph discovery, overlaps the shell, via Flow 2), and the new in-scope surface (LinkedIn column, decision 2026-10-04). All three flows have a named protagonist, numbered steps, a bold climax and a failure path. The new Flow 3 Tab count is arithmetically right: Tab 1 goes to the Menu button, Tabs 2–6 go through the five top-bar controls, and Tab 7 reaches the nav. That only holds if the sidebar is a rail.

### Findings

- **medium** Flow 3's setup contradicts the default-mode rule, and the new "seventh Tab … the pin is skipped while the sidebar is a rail" depends on that setup. Sophie is at a **1440px** window with no stated preference. The migration table and the Responsive table default to `pinned` above 1400px. In `pinned` the pin is a visible tab stop, so Tab 7 lands on the pin, step 2's "expands immediately and pushes content" cannot happen, and step 5's "⌘B pins" is a toggle-off (EXPERIENCE.md:420–426 vs 206, 386). A story-dev writing the M4 tab-order criterion from this flow would assert the wrong stop. _Fix:_ state "she has a stored `rail` preference", or set her window to 1280px.
- **medium** The LinkedIn column has no Key Flow and no closure-table row. Yet it is the most stateful addition to this round: swap-in-place native view, sidebar held on the rail below 1400px, pin blocked, focus return to Enrich, icon-only header below 760px (EXPERIENCE.md:89–98, 304; DESIGN.md:411). No journey exercises open → Check for updates → review replaces view → Apply → view returns → close, or the pin-blocked path. _Fix:_ add a closure row ("Enrich a contact from LinkedIn → Enrich button → LinkedIn column → Flow 4"). Add a short Flow 4 at about 1280px whose failure path is `⌘B` pressed while the column holds the rail, which is announced and leaves the stored preference unchanged.

## 2. Token completeness — adequate

Checked: scripted YAML extraction (49 colours, 14 typography, 6 rounded, 36 spacing, 20 component entries). Every `{path}` resolves (DESIGN 373 references / 112 unique; EXPERIENCE 12 / 9). Every colour has a hex. Every colour except the declared mode-invariant five (`accent-orange`, `accent-orange-deep`, `accent-orange-fg`, `badge-fg`, `overlay-shadow`) has a `-dark` partner. The floored ratios were recomputed: `#D4183D` on `#F0F2F6` = 4.687 → 4.68, white on `#DC2626` = 4.829 → 4.82, `#C56F13` = 3.31 / 3.01. No stale 4.69 or 4.83 remains. The note (5) stops were recomputed in OKLab: ΔL is 0.0805–0.0819 against the stated 0.0809 (hex rounding), hue is held within 0.5°, and navy chroma is reduced for gamut as stated.

### Findings

- **medium** The brand-mark gradient now varies per palette, but no DESIGN token carries it. The frontmatter `brand-mark.gradient-start/end` still resolve to `{colors.accent-orange}` / `{colors.accent-orange-deep}` with no "default palette" comment. Note (5) defines `--shell-brand-mark-from` / `--shell-brand-mark-to`, but AD-114 requires every `--shell-*` property to be "`--shell-` plus the DESIGN token name", and no `brand-mark-from` / `brand-mark-to` token exists (DESIGN.md:273–278, 507). A machine consumer resolving the frontmatter gets an orange mark on every palette. _Fix:_ add `brand-mark-from: '#F2994A'` and `brand-mark-to: '#E07740'` colour tokens (default values, like every other accent-derived token). Point `components.brand-mark` at them, and keep note (5) as the per-palette table.
- **medium** The brand-mark glow is still brand orange on every palette: `0 2px 8px rgba(242,153,74,0.35)`, "same" in dark (DESIGN.md:575). Note (5) moves the mark to teal or indigo on ocean and slate, so those palettes get an orange halo around a teal or indigo square, which contradicts "one accent per palette" (DESIGN.md:423). _Fix:_ derive the glow from `brand-mark-from` at 35% alpha per palette, or state that it stays orange as a deliberate brand exception.
- **medium** The dark graph-stats numerals use `{colors.accent-orange}`, which the derivation table declares palette-invariant (DESIGN.md:406, 442, 690). So ocean and slate dark show orange numerals beside a teal or indigo accent. The amended invariant row now lists only "the FLOW wordmark … the brand mark on `default`" as uses of `accent-orange` and drops the numerals (DESIGN.md:484; the colour story at :443 still lists them). Two places in the file now disagree, and Rule A's "exactly the same three places" claim (DESIGN.md:423) is false for graph mode. _Fix:_ decide. Either derive the numerals from the palette accent (re-check ≥4.5:1 on `status-track-dark` for each palette) or name them in row 484 as a second brand-orange exception.
- **medium** The new components introduce untokenised geometry: column width 380px / 350px, the 760px header threshold, and 180ms. Neither `contact-enrich-button` nor `linkedin-column` has a frontmatter `components:` entry, although the index lists both and all 20 other indexed components have one (DESIGN.md:199–406, 599, 694–698). AD-114 states "Width tokens follow the same rule (`--shell-rail-width`); no shell component hardcodes a width". _Fix:_ add `spacing.linkedin-column-width: 380px`, `linkedin-column-width-compact: 350px` and `contact-header-compact: 760px`, plus frontmatter entries for both components (`background: '{colors.content-bg}'`, `background-dark: '{colors.content-bg-dark}'`, `width`, `width-compact`).

## 3. Component coverage — adequate

Checked: 22 names in the DESIGN index (DESIGN.md:599), 22 DESIGN `###` headings and 22 EXPERIENCE Component Patterns rows. Names and spelling are identical, and every row has real rules. The frontmatter covers 20 of the 22 (see §2). New rows were cross-read against the rest of the pair.

### Findings

- **high** The sidebar-pin behavioural rule still describes the superseded tab order: the pin is "a tab stop reachable with `Tab` from the Menu button" (EXPERIENCE.md:217). The M4 decision makes the order Menu button → command pill → view-mode toggle → theme → notifications → AI chat panel toggle → pin (EXPERIENCE.md:337). `Tab` from the Menu button now reaches the command pill. This is the row a story-dev reads for Story 87.8's pin criterion. _Fix:_ change it to "reachable with `Tab` from the AI chat panel toggle, or `Shift+Tab` from the nav", or just "its tab position: Interaction Primitives › Keyboard".
- **medium** The visual spec for the pin and Menu button disabled states still names only the 1024px trigger: "below 1024px the disabled look is 50% opacity" (DESIGN.md:662, 666). Their pointer rows also still say "the below-1024px rule". The M1 `aria-disabled` state (column open, under 1400px) has no visual treatment, so a story-dev may render it enabled-looking. _Fix:_ change both to "whenever `aria-disabled` (below 1024px, or below 1400px while the LinkedIn column is open)".
- **medium** The tooltip component's usage lists were not extended to the new users. `contact-enrich-button` uses "the shell tooltip" for icon-only header actions, and the column's close button needs one (`linkedinTab.column.close` "aria-label + tooltip"). Still, the tooltip row's _Use_ column, the DESIGN tooltip "Used by" list, the `tooltip-bg` story and the Elevation row all list only pin / Menu button / top-bar / first-run hint / graph descriptions (EXPERIENCE.md:230; DESIGN.md:450, 571, 686 vs 694; EXPERIENCE.md:165, 234). It is also unstated whether the _other_ header actions (Add tag and similar) switch from their current tooltip to the inverted shell variant. _Fix:_ add "contact-header actions when icon-only, LinkedIn column close" to the tooltip owner row in both files, and state the variant for neighbouring header actions.
- **medium** "When the content area is narrower than 760px" is ambiguous. It can mean the whole content column, including the LinkedIn column, or the contact-details pane beside the column, and the two give opposite results (DESIGN.md:694; EXPERIENCE.md:234, 304). At a 1024px window with the column open, the content column is about 942px (labels shown), but the details pane is about 592px (labels overflow). This decides whether readiness M3's 1024px e2e criterion passes. _Fix:_ name the measured element ("the contact-details pane, excluding the LinkedIn column; measured with a container query or `ResizeObserver`, not the viewport").
- **low** Two controls in one view are named "Enrich": the header toggle "Enrich" (`linkedinTab.column.open`) and the column's existing "Enrich with AI" (`linkedinTab.enrich.cta`, live `en.json`). The header button's name does not say what it opens, which is weak when it is icon-only. Also, `linkedinTab.tabLabel` ("LinkedIn") becomes dead when the tab is removed, and `linkedinTab.column.title` duplicates its value (EXPERIENCE.md:163–164). _Fix:_ consider "LinkedIn" / "Enrich from LinkedIn" as the toggle's accessible name, and record the deletion or reuse of `tabLabel`.
- **low** `contact-enrich-button` is specified as `<button aria-pressed aria-controls>` "naming the column", which is a garbled clause (EXPERIENCE.md:234). A button that shows and hides a region normally uses the disclosure pattern (`aria-expanded`), and `aria-pressed` makes screen readers announce "toggle button, pressed" for a panel opener. _Fix:_ use `aria-expanded` + `aria-controls`, or keep `aria-pressed` and say why. Rewrite the clause.
- **low** The Test hooks table defines no ids for the Enrich button, the column or its close button. It also does not list the removed LinkedIn tab trigger for e2e page-object migration (EXPERIENCE.md:271–281; the column body keeps the existing `linkedin-enrich-*` ids in `LinkedInEnrichPanel.tsx`). _Fix:_ add `contact-enrich-btn`, `linkedin-column` and `linkedin-column-close`, and note the tab-trigger removal.

## 4. State coverage — thin

Checked: each surface against the states it needs: sidebar (state machine plus the new LinkedIn row), status row and popover (M5/M6), Shell status region, Accessibility Floor, Responsive table, State Patterns, and the new Enrich button and column. The shell surfaces from the earlier run remain well covered. The weakness is in the amended areas.

### Findings

- **high** M6 contradicts the popover's content rule and does not fully close the case it was raised for. The Focus row says "if the last card is dismissed **or completes** while the popover is open, the popover closes". The Content row says "failed and **completed cards keep their Retry / Dismiss / View** actions inside the popover — they are never lost" (EXPERIENCE.md:244 vs 245). The trigger is also defined on _cards_, while the row's interactivity is defined on _status_. The row becomes non-interactive text when nothing is running or failed (EXPERIENCE.md:224). Per the Running row, it does so immediately once the popover has been opened (EXPERIENCE.md:290). So when the last running task completes, the anchor disappears while a completed card, with its View action, is still in the popover. That is exactly the readiness-M6 bug. _Fix:_ choose one model. (a) Keep the row interactive while the popover holds any card, and close only when the card list is empty. Or (b) completion removes the card, the popover closes, and the Content row's "completed cards … never lost" claim is dropped. Then state the row's interactivity in terms of the same condition.
- **high** The M6 focus target is undefined in Graph mode. The rule says "focus moves to the current nav item (`aria-current`, else Dashboard)" (EXPERIENCE.md:244). In Graph mode no item is `aria-current`, and the graph rail has **no Dashboard item and no classic nav groups** (EXPERIENCE.md:219, 233). The status row and popover are in the same footer there (EXPERIENCE.md:233). A story-dev has nothing to focus. _Fix:_ add "in Graph mode, the checked view-mode radio of the graph rail (`aria-checked`)". It is the graph rail's single roving tab stop.
- **high** The M1 LinkedIn-column override is missing from the canonical derivation and from the transitions. The effective-state formula reads "`pinned` if the preference is pinned and width ≥ 1024" (EXPERIENCE.md:177). It ignores the column, so a stored `pinned` with the column open at 1200px evaluates to `pinned`, against State Patterns (EXPERIENCE.md:304). The new row covers only pin, Menu button and `⌘B` presses (EXPERIENCE.md:189). There are no rows for:
  - `pinned` → column opens below 1400px → `rail` (forced)
  - column closes → stored `pinned` re-applied
  - the window crossing 1400px while the column is open, with pin and Menu button flipping `aria-disabled`, as the 1024px row states at EXPERIENCE.md:195
  - route change away from `/contacts/:id` with the column open

  The `sidebar-pinned` row still says `pinned` "exits only via the pin, the Menu button, `⌘B`, or a window narrower than 1024px" (EXPERIENCE.md:216). _Fix:_ change the formula to "`pinned` if the preference is pinned and width ≥ 1024 and not (LinkedIn column open and width < 1400)". Add the three or four transition rows, and add the column clause to the `sidebar-pinned` exit list.

- **medium** Places that state the pin no-op still name only the 1024px rule:
  - the `⌘B` row in Interaction Primitives › Keyboard: "No-op below 1024px (Sidebar state machine)" (EXPERIENCE.md:342)
  - the Responsive & Platform table, which has no 1400px LinkedIn-column row and no 760px header threshold (EXPERIENCE.md:382–386), although DESIGN delegates "Breakpoints and the no-op rules" to that table (DESIGN.md:559)

  The Accessibility Floor, status region and pin/Menu rows were updated, but these were not. _Fix:_ add "and below 1400px while the LinkedIn column is open" to the `⌘B` row. Add a footnote or row to the Responsive table for the column (1400px sidebar priority and widths, 760px icon-only header).

- **medium** The LinkedIn column lacks states that the shell is responsible for:
  - **focus on open** (only focus return to Enrich is specified)
  - **offline** (State Patterns says "Nothing in the nav is disabled — all surfaces are local-first", but the profile view, search and Check for updates need the network)
  - **lifetime** (does the column stay open when the user moves to another contact, leaves `/contacts/:id`, or relaunches?)

  The lifetime question matters for M1, because the stored `pinned` is withheld for as long as the column is open (EXPERIENCE.md:235, 292, 304; AD-115 only says the flag is cleared on unmount). _Fix:_ add one State Patterns row each for offline and lifetime, plus focus on open (e.g. "to the column heading or close button").

- **low** The failed form of the M5 status-row label drops the running count and percent when both apply: `statusAriaFailed` "{{count}} background tasks failed" wins outright. Meanwhile the status-region rule still says "Percent lives only in the button's visible text and `aria-label`" (EXPERIENCE.md:152, 269; DESIGN.md:650 keeps the running bar visible in the failed state). A screen-reader user loses information that sighted users see. _Fix:_ accept and reword the :269 rule, or add a combined `…Failed` form with "N running".
- **low** `activity.retryFailed` is delivered as a toast, which is a second live region beside the "**only** live region in the shell" statement (EXPERIENCE.md:154, 250). No State Patterns row says what happens to the failed card after a failed Retry. _Fix:_ name the toast as the product-level exception, and add "Retry fails → card stays failed, toast `activity.retryFailed`" to the Failed activity row (EXPERIENCE.md:291).
- **low** After the M6 auto-close, the sidebar's expanded state is unspecified. The popover was holding `hover-expanded` open, and the programmatic focus move into the nav comes from inside `[data-shell-popover]`, which AD-105 counts as "inside". So `focusLatch` is not armed, and the panel collapses after 300ms with focus on a now icon-only item (EXPERIENCE.md:186, 244, 246). That may be intended, but it is not stated. _Fix:_ one sentence: "the latch is not armed; the leave timer restarts as on any popover close".
- **low** Opening the column below 1400px while the sidebar is pinned or hover-expanded runs two width transitions at once (sidebar collapses, column grows). The push-transition mitigations (`data-sidebar-transitioning`, page enter-animation pause) cover only the sidebar (EXPERIENCE.md:322–331, 304). _Fix:_ state whether the two run together and whether the column sets an equivalent transitioning flag.
- **low** The column closes on `Esc` "with focus inside" (EXPERIENCE.md:235). Keyboard focus inside the native `WebContentsView` profile goes to that web contents, not the renderer, so neither `Esc` nor `⌘B` reaches the shell listener. _Fix:_ note that the close button and Enrich toggle are the guaranteed paths, or route `before-input-event` from the view.

## 5. Visual reference coverage — adequate

Checked: `mockups/` (3 files), `imports/` (empty), no `wireframes/`. All three mockups are linked inline with named content: directions at DESIGN.md:425 and EXPERIENCE.md:16, key-screen at DESIGN.md:561 and EXPERIENCE.md:179, extras at DESIGN.md:654 and EXPERIENCE.md:242, 296, 392. No orphans. "Spines win" is stated at EXPERIENCE.md:16 and DESIGN.md:561, with superseded-detail notes at :242/:654.

### Findings

- **low** The two new components have no visual reference. The decision mock `.working/contact-enrich-options.html` (option 1, tracked in git) is neither promoted to `mockups/` nor linked from `contact-enrich-button` / `linkedin-column` (DESIGN.md:692–698; EXPERIENCE.md:234–235, 304). Its open B1 question has since been decided. _Fix:_ promote it to `mockups/` with a one-line link naming option 1 and noting "swap in place supersedes its `[OPEN QUESTION]`".

## 6. Bloat & overspecification — adequate

### Findings

- **medium** The State Patterns cell "Contact detail + LinkedIn column" is now one ~260-word cell (EXPERIENCE.md:304). It carries layout widths, tab removal, sidebar priority, the pin block, motion, the header threshold and the native-view lifecycle. The pin-blocked rule is restated in seven places (EXPERIENCE.md:142, 189, 217, 228, 262, 304, 318, 371). Two places that still say only 1024px (:342, :382–386) show the drift this restatement causes. _Fix:_ split the column into an aspect table like `activity-popover` (Layout · Sidebar priority · Native view · Motion · Narrow header). Make the state-machine row the single owner of the pin block, and reduce the other mentions to "(Sidebar state machine › LinkedIn-column row)".
- **low** "Transition only the sidebar's and the LinkedIn column's width (180ms ease-out) and tooltip opacity" (DESIGN.md:712) and "the only motion is the push transition and a tooltip fade" (DESIGN.md:421) are contradicted by other parts of the spec:
  - the 200ms toggle-thumb slide (DESIGN.md:678)
  - the 200ms nav hover colour (DESIGN.md:621)
  - the label fade and slide (DESIGN.md:610)
  - the newly acknowledged popover fade and zoom (EXPERIENCE.md:300)

  _Fix:_ change the wording to "Animate only these: …" and list all five.

## 7. Inheritance discipline — adequate

Checked: sources resolve (`design-system.md`, `ux-design-specification.md`, `globals.css`, `./DESIGN.md`). The vocabulary blocks are identical (EXPERIENCE.md:20, DESIGN.md:595). Component names are identical across files (22/22). EXPERIENCE token references resolve to DESIGN tokens. The cited code identifiers were verified (`useActivityCenter.ts:417,420` hardcodes "Retry failed"; `linkedinTab.*` namespace exists in `en.json`; `activity.statusAria` unsuffixed has no remaining references). The cross-references to AD-114/AD-115 hold, apart from the brand-mark property naming in §2.

### Findings

- **low** The frontmatter `description` of both spines still describes the shell only (DESIGN.md:3, EXPERIENCE.md:3), while both scope lines now include the LinkedIn column (DESIGN.md:411, EXPERIENCE.md:16). The column is also called "LinkedIn column", "LinkedIn enrichment column" and "contact-detail LinkedIn column" in different places (EXPERIENCE.md:304, 189; DESIGN.md:411). _Fix:_ add the column to both descriptions, and use "LinkedIn column" as the one term (add it to the Vocabulary paragraph).

## 8. Shape fit — strong

DESIGN body order is canonical (Brand & Style · Colors · Typography · Layout & Spacing · Elevation & Depth · Shapes · Components · Do's and Don'ts). EXPERIENCE has every required section (Foundation, IA, Voice and Tone, Component Patterns, State Patterns, Interaction Primitives, Accessibility Floor, Responsive & Platform, Inspiration & Anti-patterns, Key Flows) plus Open Questions. Inspiration sits second rather than after Responsive as in the examples. That predates this update and is harmless. No findings.

## Mechanical notes

- Token extraction (script): DESIGN frontmatter has 49 colours, 14 typography, 6 rounded, 36 spacing and 20 components. 373 `{…}` references, 112 unique, 0 unresolved. EXPERIENCE: 12 references, 9 unique, 0 unresolved (`{{count}}` and `{{percent}}` are i18n interpolations).
- Contrast recomputed (WCAG 2.1, floored): `#D4183D`/`#F0F2F6` 4.68; `#D4183D`/`#F0E6DE` 4.27; `#FFFFFF`/`#D4183D` 5.25; `#FFFFFF`/`#DC2626` 4.82; `#C56F13`/`#F0F2F6` 3.31; `#C56F13`/`#F0E6DE` 3.01. All match the amended text. Search for the stale values 4.69 / 4.83 / `#26282B`: none.
- Note (5) gradient stops: OKLab ΔL default 0.0809 (exact), navy 0.0819 / 0.0811, ocean 0.0805 / 0.0817, slate 0.0809 / 0.0807. Hue is held within 0.5° except the shipped default pair (59.5° → 46.4°, as stated). Navy chroma drops 0.167 → 0.154 and 0.160 → 0.145 (gamut, as stated).
- New keys (7 rows plus 4 plural rows): all have en and fr values and `_one`/`_other` where counted. `activity.retryFailed` is absent from the locales today (it will be added). `linkedinTab.column.*` does not collide with the existing `linkedinTab.{tabLabel,connect,connected,errors,chrome,checkUpdates,enrich}`.
- Tab order (EXPERIENCE.md:337) matches DESIGN topbar zone order (DESIGN.md:670): Menu · pill · toggle · theme · notifications · AI toggle. Flow 3's "seventh Tab" is correct for a rail sidebar only (see §1).
- Pin-blocked (M1) coverage. Present at: new keys :142, state machine :189, sidebar-pin :217, Menu button :228, status region :262, State Patterns :304, hover paragraph :318, Accessibility Floor :371. Missing at: the effective-state formula :177, the `sidebar-pinned` exit list :216, the `⌘B` keyboard row :342, the Responsive table :382–386, and the DESIGN disabled look :662/:666.
- Visual files: `mockups/` 3 (all linked), `imports/` 0, `wireframes/` absent. `.working/` holds 5 tracked files: `palette-shell-options.html` is cited as a path (DESIGN.md:465), and `contact-enrich-options.html` is unlinked.
- Severity totals: critical 0 · high 4 · medium 12 · low 11.
