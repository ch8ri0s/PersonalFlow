---
lens: accessibility
target: DESIGN.md + EXPERIENCE.md — 2026-10-05 changes only (M1, M3–M6, brand mark, floored ratios, LinkedIn column)
standard: WCAG 2.1 AA floor, WAI-ARIA APG; macOS VoiceOver primary, keyboard-only, reduced motion, low vision
reviewed: 2026-10-05
method: read today's diff against both spines and the 2026-10-02 review (resolved points not repeated); recomputed every ratio in DESIGN § Colors and note (5) from the hex (sRGB relative luminance, floored); checked the native-view claims against `src/electron/services/linkedinTabBrowserService.ts` (WebContentsView via `contentView.addChildView`) and grepped `src/` for `before-input-event` / `webContents.focus()` (no hits); checked the effective-state formula against architecture AD-104/105.
---

# Accessibility Review — Update 2026-10-05

## Verdict

**The shell edits are sound; the LinkedIn column is not yet an AA contract.** M1 (pin blocked by the column) copies the below-1024px pattern correctly: `aria-disabled` but still focusable, the < 1024px rule wins, and the `⌘B` no-op is announced. M4 (Tab order follows what you see) and M5 (pluralised, non-live `aria-label` where the failed form wins, matching the visible text) are correct in substance. What remains on those three is refinement: the button's name should stay its identity, with the reason given as a description; the spine should name a `<main>` landmark, and probably add a skip link, now that 8–9 Tab stops come before content; and the status-row label needs a defined value for a zero count.

The blocking problems are in the column and in M6:

- The column's native profile view (WebContentsView) is a separate web page painted above the DOM. Keyboard focus cannot get into it, and if focus gets there by pointer it cannot get back out. Nothing in the spines covers this, and nothing in `src/` handles it. This is a Level A gap (SC 2.1.1 / 2.1.2).
- "Swap in place" (decision 2026-10-05) removes the focused button and never announces the suggestions.
- The popover auto-close (M6) has a fallback target that does not exist in Graph mode. Its "completes" trigger also contradicts the spine's own rule that "completed cards keep their actions — they are never lost".

Counts: **1 critical, 3 high, 6 medium, 8 low.**

## Findings

### Critical

- **[critical]** The LinkedIn column's native profile view cannot be reached by keyboard, can trap focus, and is outside the column's landmark for screen readers. The spine defines the column as `<aside aria-labelledby>`, says it closes on `Esc` "with focus inside", returns focus to "Enrich", and says the Tab order ends at "→ content". None of this covers the WebContentsView, which "paints above the page".
  - **Keyboard reachability.** A WebContentsView is a sibling `webContents`. Tab in the host renderer never moves focus into it; the host's tab sequence wraps back to the Menu button. A keyboard-only user cannot reach the profile at all (SC 2.1.1, Level A).
  - **Keyboard trap.** Once focus is inside the view (one pointer click is enough), every keydown goes to that `webContents`. The shell's single `window` keydown listener (architecture AD-107-class rule; EXPERIENCE ⌘B predicate) and the column's `Esc` handler never see the key. So `Esc`, `⌘B`, `⌘K`, `⌘⇧A` and `Shift+Tab` back to the host are all dead, and Tab cycles inside the LinkedIn page. Nothing in the spec gets focus out (SC 2.1.2, Level A, non-interference).
  - **Screen-reader order.** For VoiceOver the view's accessibility tree is a separate web area ordered by native view hierarchy, not by DOM. The "LinkedIn" complementary landmark therefore contains only the heading and close button, and the profile is read after the whole app (SC 1.3.2, 2.4.3).
  - **Code check.** `src/` has no `before-input-event` and no `webContents.focus()`, so this is a spec gap backed by a confirmed implementation risk, not a hypothetical one.

  WCAG 2.1.1, 2.1.2, 1.3.2, 2.4.3 — (EXPERIENCE.md:304, :235, :337).

  _Fix:_ add a "Native profile view — focus and keyboard" rule to EXPERIENCE § State Patterns › Contact detail + LinkedIn column, and repeat it in § Components › linkedin-column and § Accessibility Floor:
  1. The view's slot in the `<aside>` is a focusable placeholder (`tabindex="0"`, `role="group"`, named e.g. `linkedinTab.column.profileRegion` "LinkedIn profile", new key). Focusing it calls main-process `view.webContents.focus()`.
  2. The main process attaches `before-input-event` to the view's `webContents` and forwards `Esc`, `⌘B`, `⌘K` and `⌘⇧A` to the host. For `Shift+Tab` on the view's first focusable element, and Tab past its last, it calls `mainWindow.webContents.focus()` and focuses the placeholder or the next host control.
  3. `Esc` inside the view closes the column like `Esc` elsewhere in it, and focus returns to "Enrich".
  4. When the view is hidden (modal, palette, popover, menu, review swap) while it holds focus, focus moves to the placeholder first.
  5. Add one Banned line: "a native view that receives focus without a keyboard exit".

### High

- **[high]** Auto-closing the popover when a card _completes_ contradicts the spine and moves focus without a user action:
  - **Contradiction.** The Content row says "failed and completed cards keep their Retry / Dismiss / View actions inside the popover — they are never lost". The new Focus rule says the popover closes when the last card "is dismissed or completes".
  - **The completed card becomes unreachable.** Running activity says the row goes empty "once the popover has been opened since that completion", and the popover _is_ open. So the row stops being a button immediately and the completed card's View action has nowhere to live.
  - **What a screen-reader user hears.** They are reading the import card; it completes, the dialog vanishes, and they hear "Contacts, link, current page" with no reason.
  - **WCAG reading.** Under AA, SC 3.2.1/3.2.2 are not breached: Dismiss is an activation, not a setting change, and the completion case is SC 3.2.5, which is AAA. It still breaks the APG dialog pattern (close only on user intent) and SC 2.4.3 meaningful focus order.
  - **Dismiss path has no announcement.** When the last _failed_ card is dismissed nothing fires: the status-region table announces `statusEmpty` only when the _running_ count reaches 0.

  WCAG 2.4.3, 4.1.3; APG Dialog — (EXPERIENCE.md:243-245, :290, :255).

  _Fix (EXPERIENCE § Components › activity-popover Focus/Content rows, § State Patterns › Running activity, § Shell status region):_
  - Auto-close only when the last card is **dismissed** by the user. A card that completes while the popover is open stays as a completed card, so the row stays a button until the popover closes.
  - Add a status-region row: "last card dismissed → `activity.statusEmpty`".
  - Preferred focus target: keep the emptied row in the DOM for that moment as a focusable non-button (`tabindex="-1"`, text "No background activity"), focus it, and drop it from the tab order on blur. Its own text explains the close and keeps the user in place spatially. The nav item becomes the fallback.

- **[high]** The auto-close focus fallback ("current nav item (`aria-current`, else Dashboard)") does not exist in Graph mode. The status row and popover live in the shared footer in both modes. In Graph mode no item is ever `aria-current`, and the graph rail has no Dashboard item (two radios plus Settings). So focus is set to a missing element and falls to `<body>`; the next Tab restarts at the Menu button, 8+ stops away. WCAG 2.4.3 — (EXPERIENCE.md:244 vs :219, :233, :297).

  _Fix:_ in the activity-popover Focus row, state the target per mode. Classic: the `aria-current` item, else Dashboard. Graph: the checked view-mode radio. Not Found and dev routes: Dashboard. Add the same per-mode entry rule to the `Tab` row (:337), which repeats "else Dashboard".

- **[high]** "Swap in place" (decision 2026-10-05) moves the user's context with no focus or announcement rule:
  - **Results not announced.** When "Check for updates" returns, the review _replaces_ the profile view, but no live region announces "N suggested updates" (SC 4.1.3 is AA). The Shell status region is shell-only by definition, and the column is page content.
  - **Focus lost to the body.** "Apply selected updates" and "Dismiss" bring the native view back, which removes the review together with the button that holds focus.
  - **Keyboard trap again.** If the implementation focuses the returning native view, the critical finding's trap applies.

  WCAG 4.1.3, 2.4.3 — (EXPERIENCE.md:304).

  _Fix (EXPERIENCE § State Patterns › Contact detail + LinkedIn column):_
  - The column owns one always-mounted polite `role="status"` region (or reuses the page's existing toast/live mechanism; name it). It announces "N suggested updates" when the review replaces the view, "Updates applied" after Apply, and "Suggestions dismissed" after Dismiss. New i18n keys.
  - Focus after Check for updates resolves: the review heading (`tabindex="-1"`).
  - Focus after Apply or Dismiss: the "Check for updates" button, never the native view.

### Medium

- **[medium]** The pin and Menu button lose their identity: the name _becomes_ the instruction "Close the LinkedIn column to pin".
  - **Name vs description.** By the APG and accname practice, the name identifies the control and the reason belongs in the description. VoiceOver on the Menu button (Tab stop 1 on every contact page with the column open) says "Close the LinkedIn column to pin, dimmed, toggle button". The user hears an instruction, not what the button is.
  - **Voice control.** "Click Pin sidebar" stops matching.
  - **Inconsistent names.** The same control carries three different names depending on width and route (`sidebar.pin` / `sidebar.pinTooNarrow` / `sidebar.pinBlockedByColumn`), which weakens SC 3.2.4 consistent identification.
  - **Tooltip conflict.** The tooltip rule ("when the content equals the name the content span is `aria-hidden`") no longer holds once name and tooltip diverge.
  - **`aria-pressed` ambiguity.** EXPERIENCE says `aria-pressed` "mirroring `pinned`", which is ambiguous between the stored preference and the effective state. Architecture AD-104 resolves it to the effective state (`selectPinPressed`), but the UX spine does not say so. A stored-`pinned` reading would produce "pressed" next to "Close … to pin".
  - **Interaction with < 1024px:** correct, and the < 1024px rule winning is the right precedence.

  SC 4.1.2, 3.2.4, 2.5.3 (voice-control spirit); APG Button (toggle) — (EXPERIENCE.md:142, :189, :217, :228, :230, :371).

  _Fix:_ in § Sidebar state machine (rail < 1024px and the LinkedIn-column row), § Components sidebar-pin and topbar-menu-button, and § Accessibility Floor:
  - Keep the name `sidebar.pin` / `sidebar.unpin` always.
  - While blocked, set `aria-describedby` to an `sr-only` span holding `sidebar.pinBlockedByColumn` (or `sidebar.pinTooNarrow`). The tooltip shows name + reason + kbd hint, and only the duplicated name part is `aria-hidden`. VoiceOver then says "Pin sidebar, dimmed, toggle button, not pressed. Close the LinkedIn column to pin."
  - Write "`aria-pressed` = effective state (`selectPinPressed`), `false` while blocked".

- **[medium]** The effective-state formula omits the column hold, and both state changes the hold causes happen silently.
  - **Formula drift.** EXPERIENCE :177 reads "`pinned` if the preference is pinned and width ≥ 1024", with no LinkedIn-column clause. The architecture formula has the clause, but the architecture spine's precedence line says "where this spine and EXPERIENCE.md disagree, EXPERIENCE.md wins", so an implementer could apply `pinned` while the button says it is blocked.
  - **Silent changes.** A pinned user who presses Enrich below 1400px sees the sidebar drop to the rail and the Menu button flip to not-pressed. Closing the column re-expands it to 264px and pushes content. The status-region rows fire only when the pin control, Menu button or `⌘B` is used, so a screen-reader user gets no word of either change.

  SC 4.1.2 (state accuracy), 4.1.3 — (EXPERIENCE.md:177, :259-260, :304).

  _Fix:_
  - § Sidebar state machine: add "and not (LinkedIn column open on `/contacts/:id` and width < 1400)" to the formula.
  - § Shell status region: add rows "stored pin suspended by the LinkedIn column → `sidebar.pinBlockedByColumn`" and "suspended pin re-applied on column close → `sidebar.pinned`". Or state explicitly that both changes are intentionally silent, and why.

- **[medium]** Bypass blocks now depend on landmarks the spine never names. The new visual order puts **8–9 Tab stops before content** on every route: Menu, pill, toggle, theme, notifications, AI, [pin], nav, [status row]. The old order had about 3. SC 2.4.1 can be met by landmarks (ARIA11), but the spine names only `<nav aria-label="Main navigation">` and two `<aside>`s. It specifies no `<main>` for the content slot and no `<header>`/banner for the top bar. The live `AppLayout` has a `<main>`, but `AppShell` replaces it and the spine never carries it over. Landmarks also do nothing for a sighted keyboard-only user (Flow 3's own persona), who now pays seven Tabs to reach the nav. WCAG 2.4.1 (A), 2.4.3 — (EXPERIENCE.md:29, :337, :366, :423).

  _Fix (EXPERIENCE § Accessibility Floor, § Foundation › Shell layers, § Keyboard `Tab` row):_
  - Name the landmarks: top bar `<header>` (banner), content slot `<main>` in both modes, sidebar `<aside>` labelled or replaced by a plain container so the landmark list does not show an unnamed complementary region.
  - Add a "Skip to content" link as the first Tab stop, visually hidden until focused. A second link, "Skip to navigation", is optional.
  - Recount Flow 3 with the skip link.

- **[medium]** The status-row `aria-label` is undefined for a zero count, and it drops the running state when a failure coexists.
  - **Zero count.** After the last task completes, the row stays a button "until the popover has been opened since that completion, or after 5s". In that window running = 0 and failed = 0, so neither key applies cleanly. The spine also defines percent as "mean of their `progressPercent`", the mean of an empty set, giving "0 background tasks running, NaN percent complete".
  - **Mixed failed + running.** The failed form wins and drops "2 running, 40 percent". That matches the row text, so it is _not_ an AA failure, provided the progress bar is hidden too. The spine does not say whether the bar stays. If the bar still shows progress, sighted users get information that screen-reader users do not (SC 1.3.1).
  - **Plurals:** fine. French CLDR maps 0 to `_one`, and the English `_other` covers 0.

  SC 4.1.2, 1.3.1 — (EXPERIENCE.md:150-153, :224, :290).

  _Fix (EXPERIENCE § New keys, § Components › activity-status-row, § State Patterns › Running/Failed activity):_
  - Add `activity.statusAriaDone` ("Background tasks finished") for the zero-count window, and guard the percent calculation.
  - Either state "failed state hides the progress bar", or add `activity.statusAriaFailedRunning` ("{{failed}} failed, {{running}} running, {{percent}} percent complete") used whenever both counts are greater than 0.

- **[medium]** The Enrich button's semantics and focus-on-open are underspecified.
  - **Wrong pattern.** `aria-pressed` makes Enrich a toggle button ("Enrich, toggle button, selected"). Showing and hiding a region is the APG **Disclosure** pattern (`aria-expanded`).
  - **`aria-controls` is weak.** VoiceOver ignores it, and if the column unmounts when closed the IDREF dangles.
  - **Name mismatch.** "Enrich" never matches the region's name "LinkedIn", so nothing connects the two.
  - **Focus on open is not stated.** Because the column follows the whole contact-details DOM, a keyboard user who presses Enrich must Tab through every remaining header action, tab and tab panel to reach it. The AI chat panel sets a precedent for focus moving into a side panel.

  APG Disclosure; SC 2.4.3, 4.1.2 — (EXPERIENCE.md:234, :235).

  _Fix (EXPERIENCE § Components › contact-enrich-button / linkedin-column):_
  - `<button aria-expanded aria-controls>`, with `aria-controls` set only while the column is mounted, or keep the column mounted and `hidden`.
  - On open, focus moves to the column heading (`tabindex="-1"`). On close, focus returns to Enrich (already specified).
  - Optionally give the button a description: "Opens the LinkedIn column".

- **[medium]** Tooltips render beneath the native view by rule. The spine says "Tooltips do not hide it". The column's close button sits at the top-right of the header, and shell tooltips open below it, onto the body where the native view paints. So the close button's tooltip, and the tooltips of any column-header icon-only actions, are painted _under_ the WebContentsView and are invisible. The same applies to the focus-on-0ms tooltips of contact-header icon-only actions when Radix collision handling pushes them across the column edge. `aria-label` covers assistive technology, but sighted keyboard and low-vision users lose the only visible label of an icon-only button. SC 1.4.13 (content on focus must be perceivable to be "persistent"), 2.4.6 — (EXPERIENCE.md:230, :235, :304; DESIGN.md:698).

  _Fix:_ in EXPERIENCE § State Patterns › Contact detail + LinkedIn column and § Components › tooltip, state that tooltips anchored inside or next to the column open `side="left"` (or inside the header row's bounds) with a collision boundary that excludes the native-view rectangle. Alternatively, say that a tooltip overlapping the view hides it like a popover does.

### Low

- **[low]** "Once per press" and the 3s clear contradict each other. If the user presses `⌘B` again 1–3s after the first press, the region still holds the identical text, so no DOM change happens and the press is silent. This applies to `pinBlockedByColumn` and also to `pinTooNarrow`. SC 4.1.3 — (EXPERIENCE.md:261-262, :267-268). _Fix (§ Shell status region › Rules):_ "a no-op press outside the 1s coalesce window clears the region and sets the text on the next frame".
- **[low]** Flow 3's arithmetic depends on an unstated precondition, and the "follows the visual order" claim is slightly off.
  - **Precondition.** At 1440px with no stored key, the default is `pinned` (:206, :386). The pin is then a tab stop, so the nav arrives on the 8th Tab, not the 7th.
  - **Visual order.** Settings (in the nav roving set) sits visually _below_ the status row, yet the Tab order runs nav (Settings included) → status row. From Settings, Tab moves focus _up_.

  SC 2.4.3 — (EXPERIENCE.md:337, :420-425). _Fix:_ Flow 3 step 1 adds "her stored preference is `rail`". The `Tab` row notes that the status row follows the nav set even though Settings is drawn below it, or moves Settings out of the roving set to follow the status row.

- **[low]** _Implementation risk._ The column's `Esc` rule ("with focus inside") will race Radix layers inside the column (selects and menus in the URL search or review UI) and text inputs. Radix dismisses its layer in a document capture-phase handler and calls `preventDefault()`. A column handler that ignores `defaultPrevented` would close the column in the same press, along with any pending suggestion selections. SC 3.2.2 spirit — (EXPERIENCE.md:235). _Fix (§ Components › linkedin-column):_ "closes on `Esc` unless `defaultPrevented` or the target is a text-entry target (`isTextEntryTarget`); never while the suggestions review has unsaved selections without confirming".
- **[low]** The reduced-motion coverage of the popover is incomplete, and DESIGN contradicts EXPERIENCE. EXPERIENCE removes the shadcn fade and zoom on _open_ only, while shadcn also animates out. DESIGN's Do row allows transitions on "only the sidebar's and the LinkedIn column's width … and tooltip opacity", so the popover's fade and zoom are not allowed at all. SC 2.3.3 (AAA; the project goes beyond AA here) — (EXPERIENCE.md:300; DESIGN.md:712). _Fix:_ EXPERIENCE says "opens and closes without fade/zoom". DESIGN's Do row lists the popover fade/zoom (or bans it).
- **[low]** Icon-only header actions below 760px must keep the name they had as text. Otherwise "click Add tag" (Voice Control) and the identity of each control change with window width. SC 2.5.3, 3.2.4 — (EXPERIENCE.md:234; DESIGN.md:694). _Fix:_ "each icon-only action's `aria-label` is the same i18n key as its visible label at ≥ 760px".
- **[low]** The brand-mark exemption cites the wrong rule, and the "reads lighter" remark points at the wrong palettes.
  - **Wrong rule.** The SC 1.4.3 logotype exception covers _text_ in a logo. The mark is a "white symbol glyph" (non-text), so the relevant SC is 1.4.11. The mark still passes there because it is not "required to understand the content": its name is carried by `role="img"` "PersonalFLOW" and repeated by the brand lockup. "Exempt as a logotype" is the wrong reason for a mark the spine treats as meaningful (`role="img"`, named).
  - **Wrong palettes.** Recomputed white-on-from-stop ratios: navy light **2.19**, default 2.22, ocean dark 2.25, navy dark 2.60, slate dark 2.98, ocean light 4.64, slate light 4.71. The weakest are navy light and default, not "ocean and slate dark".

  SC 1.4.3 / 1.4.11 — (DESIGN.md:507, :642; EXPERIENCE.md:221). _Fix (DESIGN § Colors › Palette derivation note (5)):_ "the white glyph is a non-text brand mark not required to understand content (named by `role="img"`), so SC 1.4.11 does not bind; lowest white-on-stop 2.19:1 (navy light)".

- **[low]** "Unified on the floored method" (memlog 2026-10-05) is incomplete. These DESIGN § Colors values are still half-up rounded; the floored value is shown in brackets:
  - `nav-fg-muted` 5.05 [5.04] / 7.23 [7.22]
  - `nav-fg` on `nav-hover-bg` 12.03 [12.02]
  - on `nav-active-bg` 11.57 [11.56] / 11.42 [11.41]
  - graph numerals dark 7.13 [7.12]
  - offline dark 11.61 [11.60] and light ≈6.9 [6.83]
  - tooltip 14.23 [14.22]
  - wordmark 1.99 [1.98]
  - dark `badge-dot` on `sidebar-bg-dark` **7.01 [7.00]**, in the very row edited today

  No value crosses a threshold. Table (2) and note (3) recompute exactly; the four "3.00" entries are 3.001–3.009. Contrast claims, consistency only — (DESIGN.md:437-450, :445). _Fix:_ apply the floor to those cells, or say the § Colors table is rounded and only table (2) is floored.

- **[low]** `activity.retryFailed` "Retry failed" reads as a command ("retry the failed ones"), especially when a screen reader speaks it without the toast's visual framing. The French "La nouvelle tentative a échoué" says something different. SC 3.3.1 spirit (clear error text) — (EXPERIENCE.md:154). _Fix (§ New keys):_ EN "Couldn't retry the task", FR "Impossible de relancer la tâche".

## What the 2026-10-05 changes get right

- The blocked pin stays `aria-disabled` (focusable, discoverable), never `disabled`. The stored preference is untouched. Precedence over the < 1024px rule is explicit, and the reason shown at < 1024px is the accurate one.
- The `⌘B` no-op is announced through the one existing live region, coalesced.
- Tab order matches visual order across the top bar → sidebar boundary (SC 2.4.3, 1.3.2). Flow 3 was updated to match; the count of 7 is correct given a rail precondition.
- The status-row name stays out of live regions. Count changes go through the status region. The plural keys use the i18next `_one`/`_other` suffixes and have French variants. The failed form winning matches the visible row text.
- Closing the column returns focus to the invoking control. The close button is named. The column is a named complementary landmark. Under reduced motion the column width change is instant, and the popover animation is now in the reduced-motion list.
