# Editorial Review — PersonalFLOW Shell spines (bmad-review, lenses = structure, prose)

- **Content:** `DESIGN.md` (6,378 words, 1,097 frontmatter) · `EXPERIENCE.md` (8,971 words, 50 frontmatter)
- **Style guide:** Microsoft Writing Style Guide · **Readers:** DESIGN.md = humans; EXPERIENCE.md = precision-first (LLM story-dev + humans)
- **Structure model:** Reference/Database for both; Key Flows judged as a linear exception. Locked DESIGN.md section order and required EXPERIENCE.md sections treated as fixed.
- **Run at:** 2026-10-02T23:10+02:00 · **Disposition:** safe rows applied by the facilitator in the polish pass (see `.memlog.md`); QUESTION rows and heading-case row left as-is.

## Purpose/audience read

DESIGN.md exists to tell the implementer and reviewer exactly how the PersonalFLOW shell looks (tokens, states, geometry); EXPERIENCE.md exists to give story-dev (LLM and human) an unambiguous behavioural contract for the same shell. The dominant structural defect in both files is the same: single rules stated 4–8 times across sections and across files, which breaks MECE and means a consumer that extracts one site may miss an amendment at another. Ownership rule applied: visual → DESIGN.md; behavioural → EXPERIENCE.md.

## Intentional stylistic choices preserved

DESIGN's editorial register ("tool, not dashboard", "No solid orange fill, ever."); British spelling throughout (the `## Colors` heading mirrors the frontmatter key); the "(decision 2026-10-02)" provenance pattern and `[ASSUMPTION]` / `[NOTE FOR …]` tags; EXPERIENCE's table-first layout; "click" where it names the pointer branch specifically; key glyphs (⌘B) paired with Ctrl forms; spaced em dashes, straight quotes, "·" separators; "Menu button", "popover", and the status row (button) vs status region (live region) distinction.

---

## DESIGN.md

### Structure (Pass = structure)

| Pass | Original Text | Revised Text | Changes |
| --- | --- | --- | --- |
| structure | H1 blockquote (scope + inheritance only) | **ADD scaffolding** — 3-line "How to read this file" (frontmatter = machine-read token truth; `{group.token}` paths resolve to frontmatter keys; behaviour/a11y/states live in EXPERIENCE.md) + a components index at the top of §Components | Missing scaffolding for random access. +~90 words |
| structure | §Colors intro paragraph (~190 words of CSS-var lists) | **MOVE + CONDENSE** — main Colors table first; then an "Implementation binding" 2-column table `CSS var → shell token`; keep the `dark:bg-[#17304A]` anti-pattern and the palette re-verify rule as bullets | Longest section opens with implementation detail. ~0 net words |
| structure | `nav-active-bar` ratios stated six times (Brand & Style, Colors ×2, nav-item-active, sidebar-pin, topbar-menu-button) | **CONDENSE** — Colors rows own the ratios; others say "contrast: §Colors › nav-active-bar" | Same four ratios six times. −~90 words |
| structure | "Brand orange would be 1.99:1 and failed" ×5 | **CONDENSE** — once, in the `nav-active-bar` Colors row | Rejected-alternative justification repeated. −~45 words |
| structure | `badge-dot` rationale/ratios in badge-bg row, badge-dot row, nav-badge, activity-status-row, Do's | **CONDENSE** — `badge-dot` row owns it (keeps the 2.89:1 why); others point | −~60 words |
| structure | "No per-item rail tooltip" ×4 (Typography, sidebar-rail, tooltip, Do's) | **CONDENSE + cross-file** — behavioural rule owned by EXPERIENCE › tooltip; DESIGN keeps one line in §tooltip + the Do/Don't row | −~60 words |
| structure | "One geometry, one DOM — icons never shift" ×7 | **MOVE (front-load)** — once as a shell-wide invariant in the §Components intro; delete restatements in sidebar-rail, sidebar-pinned, Layout `rail-width`; Brand & Style and Do/Don't keep theirs | Critical invariant buried and repeated. −~50 words |
| structure | `{spacing.rail-item}` Layout row carrying the SC 2.5.8 / AAA argument | **CONDENSE + cross-file** — keep geometry; hit-target argument lives in EXPERIENCE › Accessibility Floor | Review residue in a geometry table. −~35 words |
| structure | Layout "Push behaviour" paragraph + "<1024px…" line | **CONDENSE** — one visual sentence; breakpoints → EXPERIENCE › Responsive & Platform | Behavioural content owned elsewhere. −~60 words |
| structure | sidebar-pin and topbar-menu-button: verbatim pressed/disabled duplicate | **MERGE** — pressed treatment owned by Colors row; both components point; names/aria/tooltip/<1024 stay in EXPERIENCE | −~55 words |
| structure | activity-popover entry (Radix constraint, card-actions rule, "never upward" ×2) | **CONDENSE + cross-file** — visual spec only; behaviour/implementation → EXPERIENCE › activity-popover | −~60 words |
| structure | activity-status-row: failed-priority/interactivity semantics | **CONDENSE** — visual failed treatment only; semantics → EXPERIENCE | −~40 words |
| structure | graph-rail entry (270 words incl. AppShell, aria-current, ResizeObserver, describedby) | **CONDENSE** — visual parity list + two differences + stats-tile colours; behaviour → EXPERIENCE | −~110 words |
| structure | Flyout radius rule ×5 (Elevation, sidebar-flyout, sidebar-pinned, Shapes, Do's) | **CONDENSE** — §Elevation owns; sidebar-pinned keeps "no shadow, right radius 0" | −~25 words |
| structure | nav-item-active ratios + "No solid orange fill, ever" | **CONDENSE** — anatomy + state only; ratios → §Colors; fill rule already in Brand & Style and Do's | −~40 words |
| structure | §Brand & Style, §Do's and Don'ts | **PRESERVE** — human mental model and recap; trim one ratio parenthetical | −~10 words |
| structure | Scattered "delta from live" notes (activity card, content-column trigger, `action-primary/20` square, `spacious`, `dark:bg-[#17304A]`) | **QUESTION** — collect into one "Retired from the live shell" list under Do's and Don'ts? | Not applied; author decision |

7 further minor fixes (duplicate "spines win" statement vs EXPERIENCE; Typography 14px paragraph vs Do/Don't — PRESERVE; nav-badge "mode-specific, not opacity" vs Colors; Elevation row on the Radix surface; sidebar-rail dot-collapse vs nav-badge; view-mode-toggle vs graph-rail on the Graph segment; command-pill restating the drag-region rule).

### Prose (Pass = prose)

| Pass | Original Text | Revised Text | Changes |
| --- | --- | --- | --- |
| prose | "labels are a peek" / "label panel" / "wider panel" / "expanded panel in its persistent form" / "pinned/hover-expanded" | Define once in §Components intro: **flyout** = the 200px label panel; **expanded panel** = rail + flyout at `{spacing.pinned-width}` (states `hover-expanded`, `pinned`); then use only those names | Five names for two things |
| prose | "sidebar width push" / "peek that slides out" / "hover push" / "hover-expand" | State name `hover-expanded`; verb "hover-expand"; "the push transition" for the motion | Four terms for one behaviour (converge with EXPERIENCE) |
| prose | "Rethink Sans … in five roles" | "…in seven roles" (matches the table) | Count contradicts table |
| prose | "the 2px active bar is rounded to 2px" | "…has `{rounded.sm}` end-caps" (frontmatter `bar-radius: {rounded.sm}`) | Contradicts frontmatter and Shapes table |
| prose | "`{spacing.2}` is the default gap between icon and text and `{spacing.3}` the gap between sections" | "`{spacing.nav-icon-gap}` (10px) … `{spacing.section-gap}` (12px)" | 8/12 vs the shell's own 10/12 tokens |
| prose | tooltip "Used by …(below) the first-run hint…" | Semicolon-separated list | Missing separator merges two items |
| prose | "dot at top-right (offset 6px/7px) … so it reads on the icon" | "6px from the right edge, 7px from the top … so the dot stays legible over the icon" | Axis order and antecedent unclear |
| prose | "dark mode uses brand orange. It is never a fill behind text" | "…Orange is never a fill behind text in navigation" | Wrong antecedent |
| prose | Colors "dark may keep `accent-orange`" vs graph-rail definitive | "dark keeps `accent-orange` (7.13:1)" | Hedge in the owner row |
| prose | "`[ASSUMPTION]` the memlog fixes "orange-tinted row"" | "…the memlog specifies only "orange-tinted row"" | "fixes" ambiguous |
| prose | "would be 1.99:1 and failed" (surviving copy) | "Brand orange `#F2994A` fails at 1.99:1 on the light sidebar, so it is not used for the bar or the pressed state." | Mixed tense |
| prose | "(Flow 1 step 4)" | "(see EXPERIENCE.md › Key Flows › Flow 1, step 4)" | Cross-file reference unmarked |
| prose | bare "Menu" / "Menu-button pressed square" | "Menu button" everywhere | Reads as a menu |
| prose | "the rail's collapsed section dividers" | "the dividers that replace section labels on the rail" | Wrong modifier |
| prose | "the 44px AAA target is not targeted" (both files) | "the 44px AAA size is not pursued" | Word repetition |
| prose | "exempt under SC 1.4.3" / "not relied upon for 1.4.11" / "WCAG 2.2 SC 2.5.8" | One form: "SC 1.4.3", "SC 1.4.11", "SC 2.5.8 (WCAG 2.2)" | Citation form |
| prose | "Thumb slides 200ms ease-out; disabled under reduced motion." | "…under reduced motion it jumps (no slide)." | Wrong attachment |
| prose | "(`[ASSUMPTION]` kept: …)" | "(`[ASSUMPTION]`, carried over from the previous placement: …)" | "kept" has no referent |
| prose | comma splices (sidebar-rail, sidebar-pinned, Brand & Style) | semicolons | — |
| prose | "**Hex values are the DEFAULT palette.** … default / navy / ocean / slate" | "**Hex values are for the `default` palette only.** … `default` / `navy` / `ocean` / `slate`" | Identifier casing |
| prose | "7 frames: … (live)" / "up to 5 activity cards" | "seven frames … (animated)" / "five" | "live" overloaded; numerals under 10 |
| prose | Headings "Brand & Style" vs "Do's and Don'ts" (Title Case, mixed connector) | Consider: sentence case + "and" — unless fixed by the template | **Not applied** — the Google Labs spec names these sections |

9 further minor fixes (Do/Don't "pressed pin" omits the Menu button; "(see rail)" → "(see sidebar-rail)"; "unchanged from live" → "from the live app"; "Every one has" → "Each has"; "pin and top-bar icon rest colour" reorder; "fade+slide" → "fade and slide"; restrictive "which"; "Classic mode" capitalisation in both files; backtick convention for token paths).

---

## EXPERIENCE.md

### Structure (Pass = structure)

| Pass | Original Text | Revised Text | Changes |
| --- | --- | --- | --- |
| structure | H1 blockquote (scope + mock precedence only) | **ADD scaffolding** — "How to read": token paths resolve to DESIGN.md; tag legend (`[ASSUMPTION]` = overridable default, `[NOTE FOR …]` = routed open item, "(decision 2026-10-02)" = confirmed); section ownership (state machine = sidebar behaviour; Shell status region = announcements) | LLM consumers need tag semantics. +~50 words |
| structure | Foundation "Shell layers" cell (AppShell constraint) restated at brand-mark, view-mode-toggle, graph-rail (second tag), State Patterns › Graph mode, Flow 2 | **MOVE (front-load)** — bold "Architecture constraint — one `AppShell`" block after the Foundation table with the single `[NOTE FOR ARCHITECTURE]` tag; rows point | The constraint that blocks delivery is buried and repeated. −~70 words |
| structure | Keyboard table `⌘B` cell (~170 words) + state-machine restatement + Banned list | **MOVE** — "⌘B predicate" bullet block under the Keyboard table (6 bullets incl. the accelerator ban); cell and row point | A 5-condition conjunction in a table cell. −~30 words |
| structure | State-machine intro: effective-state formula mid-paragraph; 7-frame mock enumeration | **MOVE + CUT** — formula as the first line; delete the frame list (DESIGN › Layout owns it) | −~25 words |
| structure | Persistence paragraph (~150 words prose incl. migration) + Foundation rows | **CONDENSE to table + MERGE** — one sentence + 3-row migration table + "run once before first paint; delete legacy key"; Foundation row points | −~60 words |
| structure | "Hover intent and leave timing" (~130 words) | **CONDENSE** — 4-row timing table; conditions → state machine | −~90 words |
| structure | "<1024 pin no-op" ×9 | **CONDENSE** — owners: state-machine row, Responsive row, status-region row; others point | −~60 words |
| structure | "No per-item rail tooltip" ×6 | **CONDENSE** — Components › tooltip owns; nav rows keep "`aria-label` always" | −~50 words |
| structure | "No `aria-current` in Graph mode" ×7 | **CONDENSE** — nav-item-active owns; IA Network row keeps the decision | −~60 words |
| structure | activity-popover cell (~230 words) | **CONDENSE (split)** — 6-row sub-table: Implementation · Placement · Open/close · Focus · Content · Hold-open | −~50 words |
| structure | Announcements stated four ways (status-region table, Accessibility, State Patterns, "Used by") | **CONDENSE** — status-region table is the sole owner; "Used by" column PRESERVE | −~70 words |
| structure | Accessibility Floor contrast ratios restated from DESIGN | **CONDENSE + cross-file** — one pointer line; keep hit-target bullet as owner | −~110 words |
| structure | "Existing i18n keys kept as-is" run-on list; `_plural` migration ×2; `aboutPersonalCRM` note | **CONDENSE** — table by namespace; migration once; note moved to a tail "Notes for other consumers" | −~40 words |
| structure | Review-fix residue (Responsive "Reconciles the ux-spec…", "mock frame C…", "(a stored 'true' written by…)") | **CONDENSE** — state the rule; one provenance clause per table | −~60 words |
| structure | "Reflow jitter" paragraph (~230 words) + ResizeObserver restated ×3 | **CONDENSE to table** — 5-row Mitigation/Rule table; drop the memory-rule citation | −~50 words |
| structure | Key Flows (931 words) | **PRESERVE** — trim spec restatements inside narrative parentheticals | −~30 words |

6 further minor fixes (sidebar-rail restates the Test hooks root id; Foundation "UI system" vs "State owner" both describe `uiStore`; duplicate "spines win" line; Inspiration provenance notes ×4 — PRESERVE the rejection list; Open Questions resolved index — PRESERVE; command-pill restates the drag-region rule).

### Prose (Pass = prose)

| Pass | Original Text | Revised Text | Changes |
| --- | --- | --- | --- |
| prose | "auto-shows on hover" / "the peek" / "Hover expansion" / "pinned/expanded" | `hover-expanded` (state), "hover-expand" (action), "`pinned` or `hover-expanded`" | Four apparent states for one |
| prose | "persisted in settings" ×3 | "persisted in the settings store (not localStorage)"; "Settings" capitalised only for the page | Store vs screen collision |
| prose | "the Shell status region (below)" / "the shell status region" / "the status region" | "the status region" in prose; "Shell status region" only as the section cross-reference | Three casings |
| prose | "if it handled the event (`defaultPrevented`), the sidebar ignores it" | "if that handler called `preventDefault()`, the sidebar ignores the event; otherwise the sidebar handles the event and calls `stopPropagation()`." | Two "it"s |
| prose | "Derived, never clicked: … Clicking the active item re-navigates" | "Derived from the current path (segment-aware match), never set by a click. …" | Self-contradiction |
| prose | "only the pin, Menu button, `⌘B` or a window narrower than 1024px leave this state. Content stays pushed while the AI chat panel or drawer open." | "this state exits only via the pin, the Menu button, `⌘B`, or a window narrower than 1024px. Content stays pushed while the AI chat panel or drawer is open." | Agreement; missing verb |
| prose | activity-popover focus sentence with nested dashes | "On open: … if there is none, to the dialog element. On close: focus returns to the row." | Verb four clauses from its subject |
| prose | status-region "Rules:" sentence carrying four rules | Four bullets | Testability |
| prose | AppShell "this must change, otherwise …" | "this must change; otherwise …" | Comma splice in the load-bearing constraint |
| prose | "popover hold" used before definition | "the activity-popover hold (Components › activity-popover)" | Forward reference |
| prose | adverb "live" ("flip … live", "Updates live") | "immediately" / "in real time" | "live" has three meanings in the file |
| prose | "for AT" | "for assistive technology" | Abbreviation |
| prose | "iff:" / "Implemented once as `isTextEntryTarget()` … (reuse the graph hook's `isEditableTarget`)" | "if and only if:" / "`isTextEntryTarget()` in `hooks/ui/`, which wraps the graph hook's existing `isEditableTarget`" | Shorthand; unclear new-vs-existing |
| prose | Electron accelerator ban as a run-on parenthetical | Three sentences | Run-on; "is live" overload |
| prose | "Shown once per install after the first launch on the new shell" | "Shown once per install, on the first launch of the new shell, and only when…" | "after the first launch" ambiguity |
| prose | "(450px, 350px at ≤1400px) … at ≥1400px both apply. Below 1400px…" ; "enhancement sidebar" vs "enhancement panel" | "(450px; 350px below 1400px). At ≥1400px both apply; below 1400px the enhancement panel takes priority"; "enhancement panel" | 1400 belongs to two rules; two names |
| prose | Voice example "on this Mac" vs key value "on this device" | Align the Voice example to "on this device" | Same string, two wordings |
| prose | "Radix-style `radiogroup`" / "restores the remembered route" | "`radiogroup` per the WAI-ARIA pattern" / "restores the route captured by `switchToGraph(currentPath)`" | Ambiguous provenance |
| prose | "a tab stop reachable with `Tab` from the Menu button once expanded" / "no own label" / "and nav links the old state-prefixed id" | "once the sidebar is expanded" / "no label of its own" / "each nav link additionally exposes the old state-prefixed id" | Dangling modifier; idiom; elided verb |
| prose | "Hidden until the activity centre reports" | "Hidden until the activity hook (`useActivityCenter`) reports" | Unmapped term |
| prose | "No background activity" announced after 5s vs when count reaches 0 | "…announces once, when the running count reaches 0 (independent of the row's 5s delay)" | Two clocks |
| prose | "`[ASSUMPTION — "View all" target]`" | "`[ASSUMPTION]` "View all" expands the popover in place (no route)." | One tag shape |

11 further minor fixes ("as needed" → "defined as"; "should be renamed" → "rename when next touched"; "when no stored preference" → "when no preference is stored"; tooltip "(removed — …)" → "(the live per-item tooltips are removed — …)"; "stated like" → "stated preference"; "does not open it" / "holds it open" antecedents; "never re-trigger this row" → "this transition"; Accessibility intro wording; memory-rule citation in Reflow jitter → plain rule; "AI chat panel" / "right panel" / "AI assistant panel" / "AI panel" → one name in both files; `TopBar` vs "top bar"; "Classic mode" capitalisation).

---

## Summary

- **DESIGN.md:** 17 structure recommendations (13 applied, 2 PRESERVE, 1 QUESTION left open, 1 scaffolding added) + 21 prose rows and 9 minor. Estimated reduction ≈ −650 words net (−10% of 6,378; frontmatter untouched).
- **EXPERIENCE.md:** 16 structure recommendations (13 applied, 2 PRESERVE, 1 scaffolding added) + 22 prose rows and 11 minor. Estimated reduction ≈ −900 words net (−10% of 8,971).
- **Comprehension trade-offs:** none — Brand & Style, Do's and Don'ts, Key Flows and the Inspiration rejection list are preserved as reinforcement; every cut is a repeat whose owner survives. The two MOVEs (AppShell constraint, ⌘B predicate) lengthen their sections slightly but front-load the two rules most likely to be mis-extracted.
- **Overlap between lenses is signal:** the prose "flyout / expanded panel / peek" terminology rows land on the same passages the structure lens collapses, so the vocabulary definition is attached to the new §Components intro.
