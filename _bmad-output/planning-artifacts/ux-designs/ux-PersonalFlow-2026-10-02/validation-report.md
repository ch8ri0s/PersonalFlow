# Validation Report — PersonalFLOW Shell (Update 2026-10-05)

- **DESIGN.md:** `_bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-10-02/DESIGN.md`
- **EXPERIENCE.md:** `_bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-10-02/EXPERIENCE.md`
- **Run at:** 2026-10-05T18:41:18+02:00

## Overall verdict

**Rubric, at review time.** The amendments for M1, M3–M6, the brand mark, the floored ratios and the LinkedIn column were mechanically clean:

- all 112 unique DESIGN token references and 9 EXPERIENCE references resolved;
- the 22 component names matched across the pair;
- the new keys had en/fr values with `_one`/`_other` plurals.

The amendments had been applied locally and not carried through the pair. That left four high-severity contradictions:

- M6 auto-close against the rule that completed cards are kept;
- no M6 focus target in Graph mode;
- the M1 LinkedIn-column hold missing from the effective-state formula and transitions;
- the sidebar-pin row still describing the old tab order.

None was critical. State coverage was rated thin.

**Accessibility review.** This lens found one critical gap that the rubric missed. The column's native WebContentsView profile could not be reached by keyboard, could trap focus once clicked, and sat outside the column's landmark for VoiceOver (WCAG 2.1.1 / 2.1.2, Level A). It also raised three highs:

- M6 auto-close on completion;
- the missing Graph-mode fallback;
- "swap in place" removing the focused button without any announcement.

**Resolution pass** (current spines plus the 2026-10-05 memlog decisions). Of the 45 findings, 25 are resolved, 19 partial and 1 open. The substance of the critical and of every high is now in the spines:

- a focusable profile stop, with key forwarding back to the app;
- completion that never closes the popover;
- a focus target per mode;
- the hold added to the formula, with held-rail transitions;
- the corrected pin tab position.

Most of what remains is drift: an amendment reached one place but not every place that restates it. Affected places:

- the motion lists;
- the tooltip user lists;
- the brand-orange exception list;
- the Tab-row nav entry in Graph mode.

A short tail of edges is also still unspecified:

- focus when the native view detaches while it holds focus;
- the column hold outside `/contacts/:id`;
- a zero-count status label;
- whether `aria-pressed` reflects the stored or the effective state;
- the column's `Esc` guard.

### Resolution status — severity × status

| Severity  | Resolved | Partial | Open  | Total  |
| --------- | -------- | ------- | ----- | ------ |
| Critical  | 0        | 1       | 0     | 1      |
| High      | 4        | 3       | 0     | 7      |
| Medium    | 9        | 9       | 0     | 18     |
| Low       | 12       | 6       | 1     | 19     |
| **Total** | **25**   | **19**  | **1** | **45** |

How to read the status:

- Category verdicts are the rubric's verdicts at review time. They are not re-graded.
- Status is judged against the current spines. "Resolved" means the spine text itself settles the point; a decision recorded only in the memlog counts as partial.
- `[R#]` marks rubric findings and `[A#]` accessibility findings.
- Locations in the finding headings are as cited by the reviewer. Line references after "Now:" point to the current spines.

## Category verdicts

- Flow coverage — adequate (now 2 resolved · 0 partial)
- Token completeness — adequate (now 2 resolved · 2 partial)
- Component coverage — adequate (now 5 resolved · 2 partial)
- State coverage — thin (now 7 resolved · 3 partial)
- Visual reference coverage — adequate (now 1 resolved)
- Bloat & overspecification — adequate (now 0 resolved · 2 partial)
- Inheritance discipline — adequate (now 0 resolved · 1 partial)
- Shape fit — strong (no findings)

## Findings by severity

### Critical (1) — 0 resolved · 1 partial · 0 open

**[Accessibility] [A1]: Native profile view is unreachable by keyboard, can trap focus, and sits outside the column landmark** (EXPERIENCE.md:304, :235, :337) — **PARTIAL**

- Tab never enters the sibling `webContents`.
- Once focus is inside the view, every shell key is dead.
- VoiceOver reads the profile after the whole app.

Fix (as proposed by the reviewer):

1. A focusable placeholder.
2. `before-input-event` forwarding of `Esc`, `⌘B`, `⌘K`, `⌘⇧A` and the Tab edges.
3. `Esc` closes the column and returns focus to Enrich.
4. When the view hides while it holds focus, focus moves to the placeholder.
5. A Banned line.

Now: the Level A keyboard gaps are settled.

- A "LinkedIn profile" stop moves focus into the view.
- The main process forwards `Esc`, `⌘B`, `⌘K`, `⌘⇧A` and `Tab` / `Shift+Tab` at the view's edges.
- `Esc` closes the column, and closing returns focus to Enrich.
- References: EXPERIENCE.md:293–294, :401; key :168; test id :307.

Still missing:

- Where focus goes when the view detaches while it holds focus. :294 lists only the detach triggers.
- The Banned line (:388).
- The screen-reader reading-order point (SC 1.3.2).

### High (7) — 4 resolved · 3 partial · 0 open

**[State coverage] [R14]: M6 contradicts the popover content rule and misses the case it was raised for** (EXPERIENCE.md:244 vs 245, 224, 290) — **PARTIAL**

Completion closed the popover, yet completed cards are "never lost". The row also lost its anchor while a completed card was showing.

Fix: choose one model, and state the row's interactivity in terms of the same condition.

Now: the contradiction is settled.

- Completion never removes a card or closes the popover.
- Auto-close happens only when the user dismisses the last card.
- The row stays a button while the popover is open.
- References: :254–256, :234.

Residual: the row's interactivity is still tied to task status, not to cards.

- It is interactive only while something is running or failed (:234).
- It goes empty "once the popover has been opened since that completion" (:318).
- So after the popover closes, a completed card's View action cannot be reached. That conflicts with "never lost" (:256).

**[State coverage] [R16]: M1 LinkedIn-column hold is missing from the formula and the transitions** (EXPERIENCE.md:177, 189, 195, 216) — **PARTIAL**

A stored `pinned` with the column open at 1200px evaluated to `pinned`. These transitions had no rows:

- the column opening;
- the column closing;
- the window crossing 1400px;
- a route change away from the contact page.

Fix: add the clause to the formula, add the transition rows, and extend the exit list.

Now:

- The formula includes the hold (:185).
- Rows cover "pinned → column opens < 1400 → rail (held)" and "rail (held) → column closes / window reaches 1400 → pinned" (:206–207).
- The exit list is updated (:226).

Still missing:

- A row for crossing 1400px downward with the column open, where pin and Menu button flip `aria-disabled` (the analogue of :203).
- Leaving `/contacts/:id`. The column now "stays open across contacts for the session" (:289), and the formula's hold (:185) is not scoped to `/contacts/:id`.

**[Accessibility] [A3]: Auto-close focus fallback does not exist in Graph mode** (EXPERIENCE.md:244 vs 219, 233, 297) — **PARTIAL**

Focus falls to `<body>`.

Fix: give a target per mode in the Focus row, and add the same per-mode entry rule to the `Tab` row.

Now: the Focus row gives a target per mode (:255).

Still missing: the `Tab` row still says nav entry is "the `aria-current` item, else Dashboard", with no Graph-mode entry (:365).

**[Component coverage] [R7]: sidebar-pin row still describes the superseded tab order** (EXPERIENCE.md:217 vs 337) — **RESOLVED**

Fix: "after the AI chat panel toggle, or `Shift+Tab` from the nav".

Now: :227 reads "the tab stop after the AI chat panel toggle … or `Shift+Tab` from the nav", which matches the Tab row (:365).

**[State coverage] [R15]: M6 focus target undefined in Graph mode** (EXPERIENCE.md:244 vs 219, 233) — **RESOLVED**

Fix: use the checked view-mode radio in Graph mode.

Now: :255 reads "the checked view-mode radio (Graph)".

**[Accessibility] [A2]: Auto-closing the popover on completion contradicts the spine and moves focus without user action** (EXPERIENCE.md:243–245, 290, 255) — **RESOLVED**

Fix: auto-close only on the user's dismiss, add a "last card dismissed" announcement, and focus the emptied row.

Now:

- Completion never closes the popover (:255).
- The `activity.statusEmpty` row on the last dismiss is added (:270).
- By decision, the focus target is the nav item rather than the emptied row.

**[Accessibility] [A4]: "Swap in place" moves context with no focus or announcement rule** (EXPERIENCE.md:304) — **RESOLVED**

Fix: a polite region owned by the column, plus focus rules for when the review appears and after Apply / Dismiss.

Now:

- The column's polite region announces `linkedinTab.review.found_*`.
- Focus stays on Check for updates, and returns there after Apply or Dismiss (:295; keys :170–171).
- By decision, there are no "Updates applied" / "Suggestions dismissed" announcements.

### Medium (18) — 9 resolved · 9 partial · 0 open

**[Token completeness] [R5]: Dark graph-stats numerals use palette-invariant `accent-orange`, and the file disagrees with itself** (DESIGN.md:406, 442, 484, 690) — **PARTIAL**

Fix: derive the numerals from the palette accent, or name them as a second brand-orange exception.

Now: decided. The numerals stay `accent-orange` on every palette (memlog), and the `accent-orange` story lists them (:466).

Still missing: the exception is not named in these places:

- the invariant sentence (:484);
- the table (1) row (:507);
- Rule A's "the same three places … the FLOW wordmark stays brand orange" (:446).

**[Token completeness] [R6]: New components have untokenised geometry and no frontmatter entries** (DESIGN.md:199–406, 599, 694–698) — **PARTIAL**

Fix: add spacing tokens, plus frontmatter entries including `background-dark`.

Now:

- Spacing tokens `linkedin-column-width`, `-compact` and `header-icon-only-threshold` are added (:202–205).
- Both components have entries (:421–429).

Still missing: `linkedin-column` has no `background-dark`.

**[Component coverage] [R9]: Tooltip usage lists were not extended to the new users** (EXPERIENCE.md:230, 165, 234; DESIGN.md:450, 571, 686, 694) — **PARTIAL**

Fix: list the icon-only header actions and the column close in the tooltip owner rows of both files, and state the variant.

Now: these places are updated, and the variant is settled at :244.

- EXPERIENCE :240 and :344.
- DESIGN :709 and :473.

Still stale:

- the DESIGN Elevation row (:594);
- the Typography tooltip row (:550);
- the frontmatter comment (:61).

**[State coverage] [R17]: The `⌘B` row and the Responsive table state only the 1024px rule** (EXPERIENCE.md:342, 382–386; DESIGN.md:559) — **PARTIAL**

Fix: extend the `⌘B` row, and add a Responsive row covering the 1400px priority, the widths and the 760px header.

Now:

- The `⌘B` row covers the column hold (:370).
- Responsive has a bullet for the 1024–1400px hold (:425).

Still missing: the 380/350px widths and the 760px threshold are not in Responsive, although DESIGN :582 delegates breakpoints there.

**[Bloat] [R25]: ~260-word State Patterns cell; the pin-block rule restated in seven places** (EXPERIENCE.md:304 and 7 restatements) — **PARTIAL**

Fix: an aspect table, with the state-machine row as the single owner.

Now: the aspect table EXPERIENCE › LinkedIn column (:283–296) exists, and State Patterns is a pointer (:332).

Still restated in prose instead of pointing to :197:

- LinkedIn column › Sidebar priority (:292);
- the hover paragraph (:346);
- Responsive (:425).

**[Accessibility] [A5]: Pin and Menu button lose their identity, because the name becomes the instruction** (EXPERIENCE.md:142, 189, 217, 228, 230, 371) — **PARTIAL**

Fix: keep the name, give the reason as `aria-describedby`, and define `aria-pressed` = effective state, `false` while blocked.

Now: the name stays "Pin sidebar" / "Unpin sidebar", and the reason is the description plus the tooltip for both rules (:138, :143, :196–197, :399).

Still unsettled:

- `topbar-menu-button` says `aria-pressed` "mirroring `pinned`" (:238), without saying stored or effective.
- The tooltip rule (:240) does not say how a name-plus-reason tooltip avoids being read twice alongside `aria-describedby`.

**[Accessibility] [A7]: Bypass blocks depend on landmarks the spine never names** (EXPERIENCE.md:29, 337, 366, 423) — **PARTIAL**

Fix: name the landmarks, label or replace the sidebar `<aside>`, add a skip link, and recount Flow 3.

Now:

- A skip link with the `<header>` banner and `<main>` landmarks (:246, :400, :365; DESIGN :725).
- Flow 3 is recounted (:454).

Still missing: the sidebar `<aside>` is unnamed.

**[Accessibility] [A8]: Status-row `aria-label` undefined at zero count; the mixed case drops running** (EXPERIENCE.md:150–153, 224, 290) — **PARTIAL**

Fix: add `activity.statusAriaDone`, guard the percent, and add a mixed form.

Now: the mixed form `activity.statusAriaMixed` is added (:155).

Still missing:

- The zero-count window has no defined label. The row stays a button for up to 5s (:318).
- The empty-set percent is not guarded (:234).

**[Accessibility] [A9]: Enrich button semantics and focus-on-open underspecified** (EXPERIENCE.md:234, 235) — **PARTIAL**

Fix: use `aria-expanded`, set `aria-controls` only while the column is mounted, and move focus to the heading on open.

Now:

- `aria-expanded` disclosure (:244).
- Focus moves to the heading (:293).
- Name "Enrich from LinkedIn" (:167).

Still missing: `aria-controls="linkedin-column"` is static, and the spine does not say whether the column stays mounted while closed, so the reference can dangle.

**[Flow coverage] [R1]: Flow 3 setup contradicts the default-mode rule** (EXPERIENCE.md:420–426 vs 206, 386) — **RESOLVED**

Fix: state a stored `rail` preference, or use a 1280px window.

Now: "1440px window, rail preference stored" (:451), and the Tab count is recounted to the eighth Tab, including the skip link (:454).

**[Flow coverage] [R2]: LinkedIn column has no Key Flow and no closure row** (EXPERIENCE.md:89–98, 304) — **RESOLVED**

Fix: add a closure row and a Flow 4.

Now:

- A closure row (:93).
- Flow 4 — Léa at 1280px, pinned, full open → review → Apply → close loop, with pin unavailable at step 2 (:461–471).
- The failure path is offline rather than `⌘B`; the user accepted it as drafted.

**[Token completeness] [R3]: Per-palette brand-mark gradient has no DESIGN token** (DESIGN.md:273–278, 507) — **RESOLVED**

Fix: add `brand-mark-from` / `-to` and point the component at them.

Now: tokens at :37–39, the component references them at :283–284, and note (5) at :530.

**[Token completeness] [R4]: Brand-mark glow stays orange on every palette** (DESIGN.md:575, 423) — **RESOLVED**

Fix: derive the glow from the from-stop at 35% alpha.

Now: :286–287, :598 and :530.

**[Component coverage] [R8]: Disabled look for pin / Menu button names only the 1024px trigger** (DESIGN.md:662, 666) — **RESOLVED**

Fix: "whenever `aria-disabled` (below 1024px, or …LinkedIn column…)".

Now: DESIGN :685 and :689; EXPERIENCE :227 and :238.

**[Component coverage] [R10]: "Content area narrower than 760px" is ambiguous** (DESIGN.md:694; EXPERIENCE.md:234, 304) — **RESOLVED**

Fix: name the measured element.

Now: "the contact-details pane (the page width minus the column)" (EXPERIENCE :244, :291; DESIGN :717).

**[State coverage] [R18]: The LinkedIn column lacks focus-on-open, offline and lifetime states** (EXPERIENCE.md:235, 292, 304) — **RESOLVED**

Fix: add those states.

Now: focus at :293, offline at :296, and session lifetime at :289.

**[Accessibility] [A6]: The formula omits the column hold, and both hold changes are silent** (EXPERIENCE.md:177, 259–260, 304) — **RESOLVED**

Fix: add the formula clause, and either add announcements or declare the changes intentionally silent.

Now: the formula is at :185, and the silence is stated by decision at :206–207 and :292.

**[Accessibility] [A10]: Tooltips render beneath the native view by rule** (EXPERIENCE.md:230, 235, 304; DESIGN.md:698) — **RESOLVED**

Fix: open column tooltips away from the view.

Now: "tooltips of column controls open away from it" (:294), and the close tooltip opens to the left (DESIGN :709, :721).

### Low (19) — 12 resolved · 6 partial · 1 open

**[Accessibility] [A13]: Column `Esc` races Radix layers and text inputs** (EXPERIENCE.md:235) — **OPEN**

Fix: close on `Esc` only when the event is not `defaultPrevented` and the target is not a text-entry field; never close with unsaved review selections without confirming.

Now: unchanged. The rule is still "`Esc` with focus in the column" (:289), with no guard.

**[Component coverage] [R11]: Two controls named "Enrich"; `linkedinTab.tabLabel` becomes dead** (EXPERIENCE.md:163–164) — **PARTIAL**

Fix: give the toggle an accessible name such as "Enrich from LinkedIn", and record what happens to `tabLabel`.

Now: the name and tooltip are "Enrich from LinkedIn" (:167, :244).

Still missing: no spine records whether `linkedinTab.tabLabel` is deleted or reused.

**[Bloat] [R26]: "Transition only…" and "the only motion…" are contradicted by other motions** (DESIGN.md:712, 421) — **PARTIAL**

Fix: "Animate only these: …", listing all five motions.

Now: Brand & Style adds the popover fade (:444).

Still missing:

- The Do row (:739) is unchanged.
- Neither list names the thumb slide (:701), the hover colour (:644) or the label fade/slide (:633).

**[Inheritance] [R27]: Frontmatter descriptions are shell-only; the column has three names** (DESIGN.md:3, 411; EXPERIENCE.md:3, 189, 304) — **PARTIAL**

Fix: update the descriptions, and add "LinkedIn column" to the Vocabulary paragraph.

Now: both descriptions are updated, and "LinkedIn enrichment column" is gone.

Still missing: "LinkedIn column" is not defined in the Vocabulary paragraphs (EXPERIENCE :20, DESIGN :618).

**[Accessibility] [A12]: Flow 3 precondition unstated; Settings sits visually below the status row** (EXPERIENCE.md:337, 420–425) — **PARTIAL**

Fix: state the precondition, and note the Settings exception in the Tab row.

Now: the precondition is stated (:451).

Still missing: the Tab row (:365) has no note about Settings being drawn below the status row.

**[Accessibility] [A14]: Popover reduced motion incomplete; DESIGN contradicts EXPERIENCE** (EXPERIENCE.md:300; DESIGN.md:712) — **PARTIAL**

Fix: "opens and closes without fade/zoom", plus a matching DESIGN Do row.

Now: EXPERIENCE reads "opens and closes without the shadcn fade and zoom" (:328).

Still missing: the DESIGN Do row (:739) still excludes the popover fade.

**[Accessibility] [A17]: "Unified on the floored method" is incomplete** (DESIGN.md:437–450, 445) — **PARTIAL**

Fix: floor the remaining cells, or state the convention.

Now: the convention is stated. The § Colors table rounds half-up, table (2) floors, and tests assert ≥ target (:511).

Still mixed:

- 4.82:1 (:500) vs 4.83:1 (:467) for white on the dark badge.
- 14.22:1 (skip-link, :725) vs 14.23:1 (:473, :501) for the same pair.

**[Component coverage] [R12]: `contact-enrich-button` uses `aria-pressed` in a garbled clause** (EXPERIENCE.md:234) — **RESOLVED**

Fix: `aria-expanded` + `aria-controls`.

Now: "Disclosure button: `<button aria-expanded aria-controls="linkedin-column">`" (:244).

**[Component coverage] [R13]: No test ids for Enrich, the column or its close button** (EXPERIENCE.md:271–281) — **RESOLVED**

Fix: add the ids, and note the removal of the tab trigger.

Now:

- `contact-enrich-btn`, `linkedin-column`, `linkedin-column-close`, `linkedin-profile-stop` and `skip-to-content`.
- `contact-tab-linkedin` is noted as removed.
- Reference: :307.

**[State coverage] [R19]: The failed status label drops the running count and percent** (EXPERIENCE.md:152, 269) — **RESOLVED**

Fix: a combined label.

Now: `activity.statusAriaMixed` (:155, :234).

**[State coverage] [R20]: The `retryFailed` toast is a second live region; the card after a failed Retry is unspecified** (EXPERIENCE.md:154, 250, 291) — **RESOLVED**

Fix: name the exception, and add a Retry-fails row.

Now: the Failed activity row (:319).

**[State coverage] [R21]: Sidebar state after the M6 auto-close is unspecified** (EXPERIENCE.md:186, 244, 246) — **RESOLVED**

Fix: one sentence on the latch and the leave timer.

Now: the Hold-open row (:257).

**[State coverage] [R22]: Two width transitions run at once when the column opens below 1400px** (EXPERIENCE.md:322–331, 304) — **RESOLVED**

Fix: state whether the two run together, and which flag applies.

Now: "runs both width changes together; `data-sidebar-transitioning` covers the overlap `[ASSUMPTION]`" (:290).

**[State coverage] [R23]: `Esc` and `⌘B` inside the native view never reach the shell** (EXPERIENCE.md:235) — **RESOLVED**

Fix: name the guaranteed paths, or route `before-input-event`.

Now: the main-process forwarding (:294).

**[Visual reference] [R24]: Decision mock not promoted or linked** (DESIGN.md:692–698; EXPERIENCE.md:234–235, 304) — **RESOLVED**

Fix: promote the mock to `mockups/` with a link.

Now: `mockups/contact-enrich-options.html`, linked from EXPERIENCE :285 and DESIGN :721.

**[Accessibility] [A11]: "Once per press" and the 3s clear contradict each other** (EXPERIENCE.md:261–262, 267–268) — **RESOLVED**

Fix: clear the region and set the text on the next frame.

Now: :280.

**[Accessibility] [A15]: Icon-only header actions must keep their text names** (EXPERIENCE.md:234; DESIGN.md:694) — **RESOLVED**

Fix: the same i18n key as the visible label.

Now: "keeps its name" (:244, :291).

**[Accessibility] [A16]: Brand-mark exemption cites the wrong SC and the wrong weakest palettes** (DESIGN.md:507, 642; EXPERIENCE.md:221) — **RESOLVED**

Fix: cite SC 1.4.11, with a lowest ratio of 2.19:1 (navy light).

Now: note (5) (DESIGN :530).

**[Accessibility] [A18]: `activity.retryFailed` "Retry failed" reads as a command** (EXPERIENCE.md:154) — **RESOLVED**

Fix: reword the error.

Now: "Couldn't retry. Try again later." / "Impossible de relancer. Réessayez plus tard." (:156).

## Mechanical notes

- **Overlaps between reviewers** are counted once per reviewer: R14≈A2, R15≈A3, R16≈A6, R12≈A9, R1≈A12, R26≈A14, R23⊂A1.
- **Seen during the resolution pass, not reviewer findings:**
  - `skip-link` has no `-dark` frontmatter keys, although tooltip colours invert in dark mode (DESIGN.md:416–420).
  - `linkedin-column` has no `background-dark` (:424–429).
- **Mock moved:** `.working/contact-enrich-options.html` → `mockups/contact-enrich-options.html` (staged git rename). `mockups/` now holds 4 files, all linked.

## Reviewer files

- `review-rubric-2026-10-05.md` — 0C · 4H · 12M · 11L
- `review-accessibility-2026-10-05.md` — 1C · 3H · 6M · 8L
- Original run (2026-10-02), not part of this synthesis: `review-rubric.md`, `review-accessibility.md`, `review-editorial.md`, `review-feasibility.md`.
