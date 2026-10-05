---
title: Implementation readiness — Epics 86–88 (App Shell & Navigation Rail)
program: app-shell-nav-rail
plan: _bmad-output/planning-artifacts/epics-app-shell-nav-rail.md
checked: 2026-10-05
gate_initial: FAIL
gate_rerun_2026-10-05: FAIL
gate_current: "CONCERNS: both blockers of the 2026-10-05 re-run resolved the same day; 6 majors and the minors are open"
renumbered: "2026-10-05, from Epics 69–71 to 86–88 (69–79 are taken on dev, 80–85 by the Assistant Front-End reconciliation in worktree silky-flint); story numbers below use the new numbering throughout"
---

# Implementation readiness — Epics 86–88

**Question:** could a developer implement these epics without inventing decisions nothing records?

## Re-run 2026-10-05

**Verdict: FAIL** (three independent read-only reviewers: the 14 fixes and the code they name; architecture against stories; UX against stories and PRD; plus a cross-program check against `origin/dev` `bfcd163d0`). All 14 findings of 2026-10-04 are confirmed resolved, and every code reference checked exists and behaves as the stories assume. Two new blockers and six majors were found. Both blockers were resolved the same day (below); the majors and minors are open, so the current state is **CONCERNS** pending a short re-check after they are fixed.

### Blockers (resolved 2026-10-05)

| # | Finding | Resolution |
| --- | --- | --- |
| B1 | Story 87.5 puts the LinkedIn profile, an Electron `WebContentsView` that paints above the DOM (`LinkedInTab.tsx:365` detaches it for the check-updates modal today), in a 350–380px column with inline suggestions, but nothing recorded how the two share the column or when the view hides under ⌘K, modals, popovers and menus. The decision mock left it as `[OPEN QUESTION]` (`.working/contact-enrich-options.html:640`). | Decision 2026-10-05, "swap in place": the review replaces the profile view in the column; Apply or Dismiss re-attaches it. The view is attached only while neither `selectModalOpen` nor a new `selectLayerOpen` (`layerCount`, fed by the shared `Popover` and `DropdownMenu` wrappers through `useLayerPresence`) is true; tooltips never detach it; re-bounding stays on the controller's `ResizeObserver` (AD-109). Applied to EXPERIENCE › State Patterns, AD-115 and Story 87.5 (two new criteria). Not yet re-reviewed. |
| B2 | Epic numbers collided with dev: 69–73 AI Agent CLI, 74–76 Evidence Ledger, 77–79 Assistant Proposals (which depends on the CLI's Stories 71.1–71.4). Rebasing merged both programs without a conflict and left duplicate `epic-69`…`epic-71` keys in `sprint-status.yaml`. | Branch rebased on `origin/dev`; program renumbered 69→86, 70→87, 71→88 in the stories, DESIGN, this file, `epics/index.md` and `sprint-status.yaml`. A first renumbering to 80–82 collided again with the uncommitted Assistant Front-End reconciliation in worktree `silky-flint` (Epics 80–85, approved 2026-10-05 in `sprint-change-proposal-2026-10-05.md`), so the program moved to 86–88; no remote branch or local worktree, committed or not, uses 86+. Dated history (`.memlog.md`, `.working/`, review reports) keeps the old numbers. |

### Majors (open)

| # | Where | Finding | Fix with |
| --- | --- | --- | --- |
| M1 | EXPERIENCE:180/292, AD-104 (`selectPinPressed`, `selectPinAvailable`), Story 87.8 | Below 1400px with the LinkedIn column open, a stored `pinned` is withheld, but the pin still shows unpressed and pressing it silently erases the stored preference and announces "unpinned". Pin, Menu button and ⌘B have no defined behaviour in this state. (Found independently by two reviewers.) | `bmad-ux` decision, then AD-104 and Story 87.8 |
| M2 | `RelationshipGraph/EntityContextMenu.tsx:39-55`, AD-107, Story 86.10 | `EntityContextMenu` has no `role="menu"`, never takes focus and closes on a bubble-phase `document` listener, so the capture-phase graph `Esc` handler does not yield to it: one `Esc` closes the menu and clears the selection, against 86.10's own criterion. | Story 86.10: give it `role="menu"` and focus on open, as `EdgeContextMenu` does; add a test |
| M3 | DESIGN:411, EXPERIENCE New keys, Story 87.5 | The Enrich button and column have no visual spec (header, border, close icon), no i18n keys, no `aria-label` for the icon-only close button, and no narrow-window header rule; at 1024px with a pinned sidebar about 392px remains, so the 1024px e2e criterion cannot pass without an invented header strategy. | `bmad-ux` (DESIGN component + keys + narrow rule), then Story 87.5 |
| M4 | EXPERIENCE:325 and Flow 3 (:410), Stories 87.4/87.6/87.8 | Tab order (Menu → pin → nav → status row → content) leaves out the command pill, view toggle, theme, notifications and AI toggle; no criterion asserts the order (NFR-A1). | `bmad-ux`, then a tab-order criterion in Story 87.8 |
| M5 | EXPERIENCE:149, Stories 88.2/88.3 | `activity.statusAria` has only a running/percent form and no plural variants; with "1 failed" it would announce "0 background tasks running, NaN percent" (NFR-A2/A5). | `bmad-ux` (failed-state key + `_one`/`_other`), then 88.2 and 88.3 |
| M6 | EXPERIENCE:215/233/278, Story 88.3 | When the last card is dismissed or completes while the popover is open, the row becomes plain text, removing the popover's anchor and its focus-return target. | `bmad-ux` (close + focus target), then Story 88.3 |

### Minors (open)

- **Story 86.10 Escape details:** no story puts `data-graph-disclosure` on the hidden-count chip container (and the criterion should say "with focus in the disclosure"); the `onEscapeOverlays` boolean cannot tell "closed search, stop" from "closed node detail, keep clearing"; open shell tooltips (Radix layers) swallow the first `Esc` on Classic `/network`.
- **Keys:** `activity.retryFailed` exists in no locale (`useActivityCenter.ts:417,420` hardcodes "Retry failed") and Story 88.2's locale criterion omits it. Story 87.5 also needs the `eslint.config.js:461`, `eslint-suppressions.json:223–258` and `.component-size-baseline.json:23` clean-up when `ContactEnhancement` is deleted.
- **Colour check (Story 87.1):** the baseline misses `ViewModeToggle.tsx:35` `dark:bg-[#1E3D59]`; 87.1 says 87.3 empties it, but 87.3 keeps `components/sidebar/components.tsx` (hex at :61–66, :170–214) until 87.10. DESIGN rounds some ratios two ways (badge-dot 4.69/4.68, dark badge-fg 4.83/4.82, navy-dark hover `#26282B`/`#27282B`); assert "≥ target", not table values.
- **Stale UX inventory lines:** UX-DR4 ([ASSUMPTION] now decided), UX-DR6 (dark active bar is not `accent-orange` on every palette), UX-DR18 (`focus-ring` is per-mode under Rule A), UX-DR19 (brand mark stays orange), UX-DR75 (pressed AI toggle stays blue, not `--action-primary`), UX-DR130 (`selectActivityLoaded`), UX-DR152 (`KnowledgeGraphView`, `preventDefault` only).
- **Spine behind stories:** AD-116 omits `components/sidebar/` (87.10) and the pathname getter and overlay closing (86.6); AD-105 has a garbled fragment ("decision 2026-10-04); flag from AD-115)"); AR4 omits `viewportCompact`; AR21 is listed between AR19 and AR20 and missing from the Epic 88 header. AD-110's Graph-mode "Back to Classic" on the generic slot error and AD-103's radiogroup rule have no criterion (Stories 86.7, 87.10).
- **Story wording:** 87.2 asks for two `data-testid` values on one element (use the hidden inert child or a wrapper); 86.8's barrel lint names `useExpandCollapseGraph*`, which the barrel does not export (it exports `useGraphSeed`, `useGraphNavigation`); 87.8 should say "add" the inverted `ui/Tooltip.tsx` variant; 87.3 should say how Classic nav items navigate given 87.10's `useNavigate` ban; 87.6 should route the sidebar's `Esc` through the one shell listener; 87.5's column width animation has no duration or easing, and the shadcn popover open animation is missing from the reduced-motion list; no focus-ring criterion for the pin, Menu button, top-bar icon buttons or status-row button (NFR-A4).

### Verified OK

UX-DR1–212 and AR1–21 each appear in a `_Covers` line (script-checked; about 30 UX-DRs sample-checked against the source text); each in-scope FR is satisfied by real criteria; no forward dependencies; no conflict with project AD-1..20; story-to-story references are correct after both renumberings; widths, timings, the 1400px rules, ⌘B and the palette values agree across DESIGN, EXPERIENCE and the stories. Tracking: all 24 story rows present; no duplicate keys after the rebase; `sprint_plan.py validate` reports one pre-existing problem (`epic-68: superseded`, deliberate; dev fixed the other four listed below).

## Gate run 2026-10-04

**Gate run 2026-10-04 (independent reviewer, read-only, checked against the code at HEAD `34ef6b45b`): FAIL.** One blocker made one story unbuildable; the rest was buildable with gaps. After the fixes below every finding is resolved (2026-10-04); the gate has **not been re-run** since, so its verdict is pending.

What passed:

- **Traceability.** UX-DR1–212, AR1–20, the in-scope FRs (FR5, FR6, FR40, FR43, FR54, FR58, FR72, FR74) and NFR-A1–A5 each appear in at least one story's `_Covers` line. FR57 is declared out of scope.
- **Forward dependencies.** None: every "until Story X" is an interim note, not a need for a later story's output.
- **Recorded user decisions** are followed: command pill in both modes; width-based default only from its own story; shell-less routes beat a stored Graph mode; `navigateClassic` as the only Graph exit; shell preferences in renderer localStorage.
- **Tracking file.** The Epics 86–88 keys validate; `sprint_plan.py validate` reports 5 pre-existing problems elsewhere in `sprint-status.yaml` (`last_updated` format, `epic-59: review`, two `in-review` stories in Epic 65, `epic-68: superseded`).

### Findings and resolution

| # | Severity | Finding | Resolution | Status |
| --- | --- | --- | --- | --- |
| 1 | blocker | Story 87.4 reworked an enhancement panel that is not mounted anywhere (`ContactEnhancement` has no importer; nothing writes `enhancementSidebarOpen`). | User decision 2026-10-04 (option 1, after the mock `ux-designs/ux-PersonalFlow-2026-10-02/.working/contact-enrich-options.html`): LinkedIn enrichment moves from the contact tab into an in-flow right column opened by an "Enrich" button, 380px (350px below 1400px); below 1400px the open column takes priority and the sidebar stays on the rail. Applied to EXPERIENCE.md, the architecture spine (AD-104, AD-105, AD-115) and Story 87.5; the dead `ContactEnhancement` folder is deleted there. | **resolved** |
| 2 | major | One owner for the activity subscription is not recorded (Stories 88.1–88.3). `useActivityCenter` keeps state per instance, so several callers would fire duplicate completion toasts and keep dismissals local. | Record a single owner (for example one `useActivityCenter` call in `AppShell`, or a store slice) feeding the row, card, popover and `useShellAnnouncements`, with an AC for one toast per completion and a shared dismiss. | **resolved** — AD-118 (one `activitySlice` fed by `useActivitySync`, the only toast emitter); Stories 87.3, 88.2, 88.3 updated |
| 3 | major | Colour values for the `navy`, `ocean` and `slate` palettes are not recorded (Story 87.1). DESIGN gives `default` hex only, and its binding table reuses `--sidebar*`, which AD-114 forbids. | Record a per-token rule for non-default palettes (alias an existing palette variable, mode-invariant, or `color-mix`) and reconcile the DESIGN binding table with AD-114. | **resolved** — Rule A (decision 2026-10-04: accent follows each palette's `--action-primary`) and the per-token rule + computed 4 × 2 table in DESIGN › Colors › Palette derivation, binding reconciled with AD-114 (`--shell-*` defined per palette, references only in `globals.css`); ocean light `--ring` fixed in the palette (`#009EA7`); Story 87.1 updated |
| 4 | major | Merging the graph `Escape` handlers into `graph-mode/` (Story 86.10) drops `Escape` on the Classic `/network` page, which mounts the same `KnowledgeGraphView` outside Graph mode. | Amend AD-107 and Story 86.10: the Classic `/network` host keeps an equivalent handler outside `graph-mode/`, with a test. | **resolved** — AD-107 amended (one handler owned by `KnowledgeGraphView`, runs on both hosts, yields to modals, Radix layers, popovers, menus, the hidden-count disclosure and non-graph dialogs); Story 86.10 updated |
| 5 | major | Story 87.2 was too large (new rail, deletion of ~920 lines, e2e migration, aliases, locales). | Split: 87.2 puts the stable test ids on today's sidebar and migrates the e2e suite with no visual change; 87.3 builds the new rail. | **resolved** |
| 6 | minor | Graph-mode rail between the hover story and the graph-rail story was undefined (risk of an empty band). | The `GraphSidebar` adapter shows collapsed on `rail` and expanded otherwise; the frame width applies in both modes (Story 87.3). | **resolved** |
| 7 | minor | The shared footer's Settings item in Graph mode had no `navigateClassic` AC. | AC and test added to Story 87.10; `components/sidebar/` joins the `useNavigate` restriction. | **resolved** |
| 8 | minor | The rail lost its activity cue until Story 88.2. | Story 87.3 keeps a rail dot while activities run. | **resolved** |
| 9 | minor | Width default off by one against the spines (`≥ 1400` vs `> 1400`). | Story 87.7 uses `> 1400` and tests 1400 / 1401. | **resolved** |
| 10 | minor | Bundle-check mechanism unspecified; the CI job named never builds. | Story 86.8 enables `build.manifest`, writes a chunk → module map, checks the entry's static closure for `vendor-graph` and module ids, and runs in a job that builds. | **resolved** |
| 11 | minor | `navigateClassic()` needed the current path and the overlay closing that `switchToClassic` does today. | Story 86.6: `AppRoutes` registers `navigate` plus a pathname getter; the action closes the search overlay and node detail. | **resolved** |
| 12 | minor | Colour-check scope missed `components/Toolbar/`; baseline listed a clean file. | Story 87.1 scope and baseline corrected. | **resolved** |
| 13 | minor | Inventory lines UX-DR72 and UX-DR84 still said the pill is Classic-only. | Both lines updated. | **resolved** |
| 14 | minor | No story deleted `getSidebarVariant` or the `.sidebar--*` rules. | Story 86.3 deletes `getSidebarVariant`; Story 87.3 deletes the `.sidebar--*` rules. | **resolved** |

## Plan now

3 epics, 24 stories, 125 Given/When/Then criteria (Epic 86: 10 stories / 46, Epic 87: 11 / 60, Epic 88: 3 / 19), counted 2026-10-05 after the B1 criteria were added. `sprint-status.yaml` and `epics/index.md` use the 86–88 numbering.

## Next

Fix M1 and M3–M6 in one `bmad-ux` pass (all live in EXPERIENCE/DESIGN, then their stories), M2 and the minors as direct story and spine edits, then re-check the fixes and the B1 resolution before Epic 86 starts. Epic 86 is touched only by M2 and the minors on Stories 86.6, 86.7, 86.8 and 86.10, so it can start once those are fixed, while the `bmad-ux` pass for Epics 87–88 runs.

History of the 2026-10-04 run: Findings 2 and 4 were closed on 2026-10-04 by a `bmad-architecture` update (AD-107 amended, AD-118 added; its reviewer gate raised 15 more points, all applied to the spine, EXPERIENCE.md and the stories). Finding 3 was closed the same day by a `bmad-ux` update (Rule A, DESIGN › Colors › Palette derivation, AD-114 and Story 87.1 aligned). All findings are closed; re-run this gate before treating the plan as ready. Its verdict is pending.
