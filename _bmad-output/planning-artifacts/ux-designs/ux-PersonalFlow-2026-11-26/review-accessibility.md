# Accessibility review — PersonalFLOW onboarding and setup (DESIGN.md + EXPERIENCE.md, draft of 2026-11-27)

Scope: WCAG 2.1 AA, desktop Electron, keyboard and screen-reader users, reduced motion, light and dark default palette. Reviewed against the shell floor in `ux-PersonalFlow-2026-10-02/EXPERIENCE.md › Accessibility Floor` and the decisions in `.memlog.md`. All ratios below were recomputed from the hex values in `DESIGN.md` (WCAG 2.x relative luminance; alpha colours flattened on the surface named).

## Overall verdict

Not ready for sign-off at AA. The text colours are sound and every ratio the document states is correct, but the graph pane (now real content) fails non-text contrast for almost every mark in light and for edges and placeholders in dark too, and the choice-row pattern puts recovery actions inside a button where a keyboard cannot reach them. Beyond those two, the spec states intentions well ("announced", "focus moves", "not colour alone") but leaves the mechanics unstated in the places where onboarding changes in place: the form swap, rows that tick themselves off, live announcements, zoom, and the motion of the filling graph.

Counts: 2 critical, 7 high, 10 medium, 7 low.

## Critical

### C1. A choice row is "one button" but also holds actions — WCAG 2.1.1, 4.1.2

- **Where:** EXPERIENCE › Component Patterns › `choice-row` ("The whole row is one button"); State Patterns › Apple Contacts ("an explanation on the row and 'Open System Settings'", "'Try again' on the row").
- **What is wrong:** A button cannot contain another button or link. If built as written, "Open System Settings" and "Try again" are either unreachable by keyboard or announced as part of one long button name. These are the only recovery paths for a refused permission and a failed sync.
- **Fix:** State the structure: each choice is a list item holding (a) the row button and (b) a sibling action area below it for status text and at most one action button. The action is a separate tab stop directly after its row. Say what activating the row itself does in each state (idle: start; in progress: nothing, `aria-disabled`; done: nothing or re-sync, to be decided; failed: retry).

### C2. Graph marks do not reach 3:1, and the unchecked ones fail too — WCAG 1.4.11

- **Where:** DESIGN › `graph-pane`, Open visual items 1, 2 and 4; EXPERIENCE › Accessibility Floor › Graph contrast.
- **Status:** This follows from a product-owner decision (real graph in the pane, 2026-11-27) and is honestly listed as open. It is not a drafting error. It is listed as critical because the pane is the stated climax of the flow and cannot be built to AA until values exist.
- **What the document did not check (my numbers):**
  - Edges, `nav-fg` at 20%: 1.45 to 1.48 in light, 1.68 to 1.78 in dark. Fails in both themes.
  - Placeholder outlines and dashed edges, `nav-fg` at 30%: 1.78 to 1.85 light, 2.37 to 2.40 dark. Fails in both themes.
  - Helper node: 2px `accent-orange` stroke on the hero gradient 1.61 to 2.16 light; its `card` fill against the gradient 1.00 to 1.34. In light the helper node and its dashed orange edge are close to invisible. Open item 1 names the "You" node but not the helper.
  - Mid-gradient (`#E0EDF8`): contact node 3.18, company node 1.98, "You" 1.87.
  - Contact against company fill: 1.60 light, 1.13 dark. Company against "You": 1.06 in both. Hue cannot be the differentiator; size and labels have to be.
- **So:** "In dark all three pass" is true for node fills only. Dark still fails for edges and placeholders.
- **Fix (requirement to state; values are the owner's):** every node, edge, placeholder outline and helper stroke reaches 3:1 against the lightest and darkest point of the surface behind it, in both themes. The cheapest route is a `nav-fg` outline on every node (10.31 to 13.78 in light) and solid edges in an opaque colour of 3:1 or more. Add the helper node and the edges in dark to Open visual item 1. Keep "contact vs company" on size plus the company label, and say so as a rule, not as "today that is size".

## High

### H1. Step 2 privacy statement is "before the choice" visually only — WCAG 1.3.2, 4.1.2

- **Where:** DESIGN › `privacy-line` ("pinned above the navigation row on every step"); EXPERIENCE › Component Patterns › `privacy-line` ("on step 2 it sits on the assistant option"); Interaction Primitives › Keyboard order.
- **What is wrong:** The two files place the line differently. If it is in the pinned footer, a screen-reader or keyboard user reaches and can activate the assistant row before hearing that data goes to the provider. That breaks the decision of 2026-11-27 for exactly those users. If it is inside the row button, the button name becomes a paragraph.
- **Fix:** Choose one placement. In both cases require: the statement precedes the assistant row in DOM order, or the assistant row has `aria-describedby` pointing at it. Do not put it in the button's name.

### H2. Create-a-contact form has no error rules — WCAG 3.3.1, 3.3.2, 3.3.3, 1.3.1

- **Where:** EXPERIENCE › State Patterns › Create a contact; DESIGN › `onboarding-pane` (form paragraph).
- **What is missing:** Only "Save failed: the reason in plain words" exists. Nothing on required fields, visible labels, field-level validation, how an error is tied to its field, where focus goes on a failed save, or the difference between a validation error and a storage failure. The "way back to the choices" is an untagged control with no name, and step 1 has no Back in the footer.
- **Fix:** State: every field has a visible label; required fields are marked in text and with `aria-required`; on submit with errors, each bad field gets `aria-invalid` and an error message linked by `aria-describedby` that says what to change (for example the expected email form); focus moves to the first invalid field; a storage failure is an inline `role="alert"` message above the Save button, with the typed values kept. Name the way back ("Back to choices", a button at the top of the form) and say `Esc` does or does not trigger it.

### H3. Focus is unspecified wherever the pane changes in place — WCAG 2.4.3, 2.4.7

- **Where:** EXPERIENCE › Interaction Primitives (Focus on step change covers step changes only); State Patterns › Create a contact, Local AI guide, Assistant registration; Component Patterns › `upgrade-dialog`.
- **What is missing:** the element that had focus disappears in these cases, and focus would drop to the document body:
  1. Choices replaced by the form (the activated row is gone).
  2. Form replaced by the "Saved" state (Save is gone).
  3. Back from the form to the choices.
  4. A setup row ticks itself off while focus is on its action button (the button is removed by detection, not by the user).
  5. Registration finishes and result rows replace the progress row.
  6. Upgrade dialog closes: it had no opener, so "focus returns to the control that opened it" has no target. Same when one of its links navigates to a guide.
  7. Return from the system permission prompt and from "Open System Settings".
- **Fix:** Add a focus table. Suggested: (1) first form field; (2) the "contact added" line or "Add another"; (3) the "Create a contact" row; (4) the next row's action, or the list heading if none; (5) the first result row; (6) the main heading of the screen underneath, or the guide's title when a link was followed; (7) the row that was activated. Also state that Continue appearing never steals focus.

### H4. Zoom and larger text are not addressed — WCAG 1.4.4 (and 1.4.10 as far as it applies)

- **Where:** DESIGN › Layout & Spacing (fixed 480px pane, "never narrows", pinned footer, 880px dialog, px type sizes); EXPERIENCE › Responsive & Platform ("no single-column fallback and no horizontal scroll").
- **What is wrong:** At 200% zoom a 1024px window is 512 CSS px wide. The left pane takes 480 and the graph gets 32. Vertically, a window of about 700px gives 350 CSS px: brand, step indicator, title and lede at the top and a pinned footer (privacy line wrapped to three or four lines, divider, navigation row) leave little or no room for the scrolling middle, so the choices can become unreachable. The 880px dialog is wider than the viewport. No minimum window height is stated. The two files also disagree: DESIGN pins the footer, EXPERIENCE says "the pane scrolls".
- **Fix:** State a minimum window height. State that at 200% zoom all content and functions remain available: below a stated height the footer unpins and the whole pane scrolls; below a stated width the graph pane may collapse to its text equivalent (this is not the stacked layout the owner rejected; it is the zoom fallback). Dialog widths are `min(880px, 100vw - margin)`. Say whether app zoom is supported; if the app offers any text-size setting, sizes must follow it rather than fixed px. Scrolling content must not hide the focused control under the pinned footer (scroll padding).

### H5. The filling graph is moving content with no stop — WCAG 2.2.2 (Level A), 2.3.3

- **Where:** DESIGN › `graph-pane` › Filling ("a short, calm transition" `[ASSUMPTION]`); EXPERIENCE › Accessibility Floor › Reduced motion; Flow 1 step 3.
- **What is missing:** No duration. A sync of about 500 contacts arriving in batches, with a layout that keeps settling, is motion that starts by itself, can run longer than five seconds, and sits beside the choices. That needs a way to pause, stop or hide it for users who have not set the OS preference. For reduced motion, "switches straight to filled" does not say what happens batch by batch: repeated instant re-layouts are still large movement.
- **Fix:** State a cap for each transition (for example 300 ms per batch, total layout motion under 5 s after the last contact arrives) or give a visible, keyboard-reachable "Pause animation" control. With reduced motion: no tweening, no continuously running layout, redraw at most once per stated interval (for example once per second) or only once at the end; the count in the legend still updates. Redraws never flash more than three times a second (2.3.1).

### H6. Live-region rules will double-announce, and cannot be heard inside dialogs — WCAG 4.1.3

- **Where:** EXPERIENCE › Accessibility Floor › Filling graph, Status changes; Interaction Primitives › Live re-check; shell floor ("the shell's only live region").
- **What is wrong or missing:**
  1. When a sync ends, three rules fire: the status mark changed, the graph result is announced, and Continue appears with the count. Nothing says these are one message.
  2. A single 3-second tick can move all three Ollama rows to Done. "Every change is announced" gives three messages. If Ollama flaps, the user hears it every three seconds.
  3. A manual "Check again" that finds nothing new produces no feedback for a screen-reader user.
  4. While a modal dialog is open, Radix hides everything outside it from assistive technology. Import progress, the wrong-file-type message and the report need a live region inside the dialog; the page's region is silent.
  5. In Settings the guides run inside the shell, whose floor allows exactly one live region. The spec does not say whether the guides use it.
  6. "Coarse intervals" for sync progress has no number.
- **Fix:** One always-mounted polite region for onboarding; one message per user-visible outcome ("512 contacts added from Apple Contacts. Continue is available."). Automatic re-checks announce only a change of the overall guide state, coalesced into one sentence, and not more often than a stated interval (for example 10 s); no announcement for a check that changed nothing. "Check again" always answers, including "No change: Ollama is not running." Dialogs carry their own `role="status"` region. In Settings, route announcements through the shell region or record the exception. Sync progress: at most every 10 s or every 25%, and the rising count in the legend is not live.

### H7. Choice-row names, roles and states are not defined, and the inline states have no visual spec — WCAG 4.1.2, 1.3.1, 1.4.1

- **Where:** EXPERIENCE › Component Patterns › `choice-row` ("A row can show an inline status (in progress, done with a count, failed with a reason)"), Interaction Primitives › Unavailable option; DESIGN › `choice-row` (States lists hover, focus, pressed, unavailable only).
- **What is missing:** DESIGN has no look for in progress, done or failed on a choice row, so there is nothing to check for colour-only status or contrast. On the semantics side: what the accessible name is (title only, or title plus detail), how the status is exposed, and how the unavailable reason is tied to the row. `aria-disabled="true"` alone reads "dimmed" or "unavailable" with no reason.
- **Fix:** In DESIGN, add the three inline states using the existing `status-mark` shapes and chips (icon plus words). In EXPERIENCE, state: name = row title; description (`aria-describedby`) = detail line, status text and, when unavailable, the "Not available" chip text and the reason line; in progress = `aria-busy` on the list item and a progress element with a text value; the rows of a step are a list labelled by the step title. Activating an unavailable row does nothing and makes no sound or message beyond the state already read.

## Medium

### M1. The single confirmation has no component or focus rules — WCAG 4.1.2, 2.4.3, 3.3.4 (spirit)

- **Where:** EXPERIENCE › State Patterns › Assistant registration › Confirm; Open Question 4.
- **Note:** One confirmation for three things is a decision. The wording is an honest open question. What is unstated is the accessibility requirement.
- **Fix:** State that it is an alert dialog (`role="alertdialog"`) with a title, the full consent text as its description (not `sr-only`, not truncated, scrollable by keyboard if long), the Codex notice inside that description when ChatGPT desktop is chosen, initial focus on the non-committing action, `Esc` equal to "go back with nothing changed", and focus returning to the chosen assistant.

### M2. Status marks: three of five states have no text, and the number will be read twice — WCAG 1.1.1, 4.1.2

- **Where:** DESIGN › `status-mark` table (Done, Current, Waiting: chip "none"); EXPERIENCE › `status-mark` ("Always a shape or icon plus a text label").
- **What is wrong:** The two files disagree. Done is a check with no words; Current and Waiting differ only by filled or outlined circle. In an ordered list the step number in the circle is read on top of the list numbering.
- **Fix:** The circle is `aria-hidden`. Each row carries its state as text for assistive technology ("Done", "In progress", "Waiting", "Needs attention", "Failed"), visible or `sr-only`, one name per state in en and fr. Sighted users already get shape differences, which is enough for 1.4.1.

### M3. Focusing the title does not read the step count — WCAG 2.4.2, 2.4.6

- **Where:** EXPERIENCE › Interaction Primitives › Focus on step change.
- **What is wrong:** The count sits above the `h1`, so focusing the `h1` reads only the title. The claim "reads the step count and title first" does not hold as specified. There is no page-title rule.
- **Fix:** Either `aria-describedby` from the `h1` to the count, or an `sr-only` prefix inside the `h1`. Set the window/document title per step ("Step 2 of 3: Ask your contacts — PersonalFLOW"). State the heading level of the guide title when it renders inside Settings.

### M4. Graph text equivalent: where it lives and what colour graph text is — WCAG 1.1.1, 1.4.3

- **Where:** EXPERIENCE › Accessibility Floor › Text equivalent; DESIGN › `graph-pane` (header, legend, Labels), Colors note.
- **What is missing:** (a) Whether the header, legend and helper caption are DOM text or drawn on the canvas; if on the canvas they are hidden with it. (b) The colour of `graph-label` (company labels, helper label) is never given. In muted colour at 11px it would be 4.10 at the top left and 4.47 at 30% along the gradient; under 4.5 until about 40% of the way to the light end. (c) The header "top right" and legend "bottom left" are safe only for some gradient angles: on a corner-to-corner diagonal both sit at the midpoint (`#E0EDF8`, muted 4.75, passes, but the note's "`#EAF2FB` or lighter" is not what they sit on).
- **Fix:** Header, legend, caption and the equivalent are DOM text outside the `aria-hidden` canvas, inside a labelled region that follows the pane in reading order. Graph labels use `nav-fg` (10.31 or better everywhere). State the gradient angle, or drop the positional rule and use `nav-fg` for all text on the gradient.

### M5. Assistant list has no pattern — WCAG 4.1.2, 2.1.1

- **Where:** EXPERIENCE › State Patterns › Assistant registration › Pick an assistant.
- **What is missing:** Role (list of buttons, or radio group plus a confirm button), whether "Not supported" entries are focusable, and how the status label and "what each needs" (FR-L24) are tied to each entry.
- **Fix:** Reuse the choice-row rules from H7: unsupported entries stay focusable with `aria-disabled` and their reason as description, the same as the unavailable Ollama row, so one behaviour serves both.

### M6. Language — WCAG 3.1.1, 3.1.2

- **Where:** EXPERIENCE › Accessibility Floor › Language; Open Question 11.
- **What is missing:** No rule that the document `lang` follows the chosen language. `src/renderer/index.html` has `lang="en"` and I found no renderer code that updates it, so French would be read with English pronunciation. If the dropdown is removed (open question 11), a user whose system language is wrongly detected has no way to change language until Settings, which is behind onboarding.
- **Fix:** State: `lang` on the root follows the active UI language and changes when it changes. Keep a labelled language control reachable on step 1; option names are in their own language with a `lang` attribute ("Français"). Counts use plural-aware keys ("1 contact", "512 contacts", French rules for 0 and 1), including the live messages and the Continue label. French strings run longer: state that rows, chips and buttons wrap and never truncate in the 392px column.

### M7. Import dialog — WCAG 2.1.1, 3.3.1, 3.3.3

- **Where:** EXPERIENCE › State Patterns › File import dialog; DESIGN › `import-dialog`; Open Question 5.
- **What is missing:** a keyboard path equal to drag-and-drop (a real "Choose files" button, named); the wrong-type message tied to the chooser and announced inside the dialog; the scrolling body being keyboard-scrollable when it holds only text (the export steps); the report's list of skipped names as a real list under a heading, which can be long; and what `Esc` does while importing.
- **Fix:** State each of the above. For open question 5, whatever is decided, `Esc` during an import must not silently cancel or silently continue: either it is disabled with a visible reason, or it asks.

### M8. Text links below the 24px target floor — shell floor (2.5.8), WCAG 2.5.5 not claimed

- **Where:** DESIGN › `onboarding-pane` ("Skip for now" text link), `setup-row` (skill link at 13px, line box about 19px), `upgrade-dialog` (text links).
- **Fix:** State a minimum 24px hit height for every standalone text link (padding, not font size). The 32px outline button, 72px rows and 44px tiles are fine.

### M9. Upgrade dialog is shown once and holds instructions — WCAG 2.2.1 (spirit), 3.3.5 not claimed

- **Where:** EXPERIENCE › Component Patterns › `upgrade-dialog`; State Patterns › Upgrade dialog (revocation failed offline: "how to revoke access from the provider's side"); Open Question 9.
- **What is wrong:** `Esc` closes it for good. A user who dismisses by accident, or needs longer to read, loses the revocation steps.
- **Fix:** Keep the same content reachable afterwards (for example a "What changed in this version" entry in Settings). This also answers part of open question 9.

### M10. Failed chip and several small pairs are unspecified — WCAG 1.4.3, 1.4.11

- **Where:** DESIGN › `status-mark` (Failed chip: "cross icon + words", no colours), Colors table ("failed text on `card`").
- **What is missing:** the Failed chip's background. On `card` the failed colour is 5.09 light, 6.34 dark, and on `content-bg-dark` 7.01; any tinted background needs its own check. The success pair is 4.57, a thin margin if anyone sets 12px text in it.
- **Fix:** Give the Failed chip a stated pair and add it to the table.

## Low

- **L1. Waiting circle outline** (`pill-border`, 1.33 light, 1.36 dark on `content-bg`, 1.23 on `card-dark`). The outline is the only thing separating Waiting from "no circle". The muted number (5.48 / 7.23) carries it, so this passes; say so in the "by design" list. — DESIGN › `status-mark`. 1.4.11.
- **L2. Two of the four unavailable-row cues are near-invisible** (dashed `pill-border` 1.33; missing shadow). The chip, the reason line and the missing chevron are enough. Count three cues, not four. — DESIGN › `choice-row` › Unavailable. 1.4.1.
- **L3. Thin margins on the focus ring**: 3.10 on the pressed row background, 3.02 against the icon tile, 2.75 on the darkest gradient stop, 1.70 against the orange button. Fine while the 2px offset keeps the ring on `content-bg` or `card` (3.67); state that the offset applies to every control including the primary button and controls inside dialogs. — DESIGN › `choice-row` › States. 2.4.7, 1.4.11.
- **L4. Assertive announcements.** "Failures that need action use an assertive one" includes a permission the user just refused. That is the user's own action; polite is enough. Keep assertive for failures the user did not cause (sync failed, registration failed). — EXPERIENCE › Accessibility Floor › Status changes. 4.1.3.
- **L5. Uppercase and fixed heights.** "STEP 1 OF 3" should be uppercase by CSS, not in the string. The 24px chip and `line-height: 1` label should use minimum heights so user text-spacing overrides do not clip. — DESIGN › Typography, `status-mark`. 1.4.12.
- **L6. Landmarks and decoration.** Onboarding runs outside the shell: state a `main` landmark for the pane, and that icon tiles, chevrons, step segments and the brand mark are hidden from assistive technology. — EXPERIENCE › Foundation. 1.3.1, 1.1.1.
- **L7. Inherited pairs not checked here.** The app's standard input border (`--border`, the same value as `pill-border`: 1.33) is what the create-a-contact fields use. If the field boundary is the only thing showing where to type, that fails 1.4.11. Non-default palettes are an honest `[ASSUMPTION]`; add the acceptance rule that each palette passes the same table before it ships. — DESIGN › `onboarding-pane`, Colors › Palettes.

## Contrast table (recomputed)

"Doc" says whether DESIGN.md states the pair. All stated values matched my computation.

### Text (target 4.5:1; 3:1 for large text)

| Pair                                                           | Light              | Dark          | Doc | Result                     |
| -------------------------------------------------------------- | ------------------ | ------------- | --- | -------------------------- |
| `nav-fg` on `content-bg` / `card`                              | 13.78              | 15.86 / 14.36 | yes | pass                       |
| `nav-fg-muted` on `content-bg` / `card`                        | 5.48               | 7.23 / 6.55   | yes | pass                       |
| `nav-fg-muted` on `hero-from`                                  | 4.10               | 5.92          | yes | fail light                 |
| `nav-fg-muted` on gradient at 30% / 40% / midpoint (`#E0EDF8`) | 4.47 / 4.61 / 4.75 | 6.66 (mid)    | no  | fail light up to about 40% |
| `nav-fg` on `hero-from`                                        | 10.31              | 12.99         | no  | pass                       |
| `accent-orange-fg` on `accent-orange` (button, "You" label)    | 6.39               | 6.39          | yes | pass                       |
| `success-fg` on `success-bg`                                   | 4.57               | 8.86          | yes | pass, thin in light        |
| `offline-fg` on `offline-bg`                                   | 6.84               | 9.59          | yes | pass                       |
| failed (`badge-bg` / `badge-dot-dark`) on `card`               | 5.09               | 6.34          | yes | pass                       |
| failed on `content-bg`                                         | 5.09               | 7.01          | no  | pass                       |
| `content-bg` on `nav-fg` (current mark)                        | 13.78              | 15.86         | yes | pass                       |
| `nav-fg-muted` on `status-track` (unavailable chip)            | 4.63               | 5.92          | yes | pass, thin in light        |
| `nav-fg` on `icon-tile-bg` (tile icon)                         | 11.33              | 12.99         | no  | pass                       |
| `nav-fg` on `status-track` (pressed row title)                 | 11.64              | 12.99         | no  | pass                       |
| `nav-fg-muted` on `status-track` (pressed row detail)          | 4.63               | 5.92          | no  | pass                       |
| `graph-label` colour                                           | not specified      | not specified | no  | must be stated (M4)        |
| Failed chip text on its background                             | not specified      | not specified | no  | must be stated (M10)       |

### Non-text (target 3:1)

| Pair                                                                       | Light              | Dark         | Doc              | Result                                         |
| -------------------------------------------------------------------------- | ------------------ | ------------ | ---------------- | ---------------------------------------------- |
| `nav-active-bar` on `content-bg` (privacy icon, current segment)           | 3.60               | 8.70         | yes              | pass                                           |
| `nav-fg` done segment on `content-bg`                                      | 13.78              | 15.86        | no               | pass                                           |
| `status-track` upcoming segment on `content-bg`                            | 1.18               | 1.22         | yes (light)      | under 3:1 by design; text carries it           |
| `focus-ring` on `content-bg` / `card`                                      | 3.67               | 5.11 / 4.63  | yes              | pass                                           |
| `focus-ring` on `status-track` / `icon-tile-bg`                            | 3.10 / 3.02        | 4.19 / 4.19  | no               | pass, thin                                     |
| `focus-ring` on `hero-from` / on `accent-orange`                           | 2.75 / 1.70        | 4.19 / 1.70  | no               | not met; avoided only by the offset            |
| `pill-border` on `content-bg` / `card` (row, dashed row, waiting)          | 1.33               | 1.36 / 1.23  | named, no number | under 3:1 by design                            |
| `card` on `content-bg` (row surface)                                       | 1.00               | 1.10         | no               | row edge rests on border and shadow            |
| `nav-fg-muted` hover border on `card`                                      | 5.48               | 6.55         | no               | pass                                           |
| `success-fg` check on `success-bg`                                         | 4.57               | 8.86         | yes              | pass                                           |
| `success-bg` circle on `content-bg`                                        | 1.06               | 1.26         | no               | circle not visible; the check carries it       |
| `offline-bg` chip on `content-bg`                                          | 1.00               | 1.21         | no               | chip edge not visible; icon and words carry it |
| `graph-node` on `hero-from` / mid / `hero-to`                              | 2.75 / 3.18 / 3.67 | 5.92 / 7.23  | yes (ends)       | fail at the dark end in light                  |
| `graph-node-company` on `hero-from` / mid / `hero-to`                      | 1.71 / 1.98 / 2.29 | 6.72 / 8.20  | yes (ends)       | fail light                                     |
| `accent-orange` ("You", helper stroke and edge) on `hero-from` / `hero-to` | 1.61 / 2.16        | 7.13 / 8.70  | yes for "You"    | fail light                                     |
| Helper fill `card` on `hero-from` / `hero-to`                              | 1.34 / 1.00        | 1.11 / 1.10  | no               | fill invisible; the stroke must carry it       |
| Edges, `nav-fg` 20% on `hero-from` / `hero-to`                             | 1.45 / 1.48        | 1.78 / 1.68  | listed unchecked | fail both themes                               |
| Placeholder outline, `nav-fg` 30% on `hero-from` / `hero-to`               | 1.78 / 1.85        | 2.40 / 2.37  | listed unchecked | fail both themes                               |
| Contact vs company fill                                                    | 1.60               | 1.13         | no               | not separable by colour; size needed           |
| Company vs "You" fill                                                      | 1.06               | 1.06         | no               | not separable by colour; label needed          |
| Standard input border (`--border`) on `content-bg`                         | 1.33               | not computed | no               | inherited; see L7                              |

Left unchecked by the document: everything marked "no" above, plus all non-default palettes. Not computed by me: non-default palettes, the dark value of the app's input border, and any colour the mock uses that the spec does not name.

## What the spec gets right

- No automatic advance from step 1 and no timeouts anywhere; Back, Skip and Continue never block on Ollama.
- The stated ratios are correct, and the document says plainly which pairs fail and which were not checked.
- The unavailable row is kept visible, focusable and explained in words, not dimmed; an absent feature (Apple Contacts on Windows) is absent, not disabled.
- Status is always shape plus words for the chips; the amber derived from orange fixes the step and icon contrast in light.
- Focus moves to the step title on a step change; the import dialog returns focus to its row; dialogs stack one deep and each has a description.
- The graph result is announced once as a count, not node by node; "Checking" keeps the last known state, which avoids both flicker and chatter per tick.
- Reduced motion is named for both the graph and step changes.
- Nothing is hover-only, the privacy line is never a tooltip, and the hard-coded English file-chooser text is called out for translation.
