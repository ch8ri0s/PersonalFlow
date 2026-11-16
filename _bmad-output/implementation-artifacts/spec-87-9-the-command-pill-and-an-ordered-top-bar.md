---
title: 'Story 87.9 — The command pill and an ordered top bar'
type: 'feature'
created: '2026-10-27'
status: 'done'
baseline_commit: '33cfe87015e6f098f2fb40bdd6b94ef397623e67'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-87-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-10-02/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The "Search or create" trigger sits inside the Classic content area (absent in Graph mode, after the sidebar in Tab order, using `navigator.platform`), the top bar is an unlabelled `<div>` dragging on every platform, the view toggle has two Tab stops and no arrow keys, the AI toggle hides its state from assistive tech, and there is no skip link.

**Approach:** Move the command pill into a `<header>` top bar laid out as Menu button | centred pill + view toggle | theme, notifications, AI toggle; make the toggle a roving WAI-ARIA radiogroup; give every icon button a shell tooltip and the AI toggle `aria-pressed`; add a "Skip to content" link as the first focusable element; macOS-only drag region; assert the full Tab order in e2e. Story 87.9 of `epics-app-shell-nav-rail.md` L1114-1156 — its ACs are binding (UX-DR84 overridden: the pill shows in Graph mode too).

**Decisions (orchestrator):** the pill text keeps `accessibility.searchOrCreate`, corrected to the UX copy "Search or create…" / "Rechercher ou créer…" (single ellipsis character); the pill's accessible name stays `accessibility.openCommandPalette`. The dark border uses `--shell-sidebar-border` (resolves per theme; DESIGN's `sidebar-border-dark` is that token's dark value).

## Boundaries & Constraints

**Always:**

- `components/TopBar/TopBar.tsx` root is `<header>` (banner), 52px, `bg-shell-topbar-bg`, dark mode 1px `border-b border-shell-sidebar-border`. Menu button (`PinControl variant="menu"`, unchanged behaviour) at 80px from the left on macOS, 16px elsewhere. Centre cluster: pill immediately left of `ViewModeToggle`, 8px gap, truly centred in the bar; the pill shrinks (`min-w-0`, max 420px) before the toggle does. Right cluster: theme, notifications, AI toggle, 4px gaps, 16px right padding. Replace the fixed `pl-28` with layout that clears the Menu button on both platforms.
- macOS only (`isMac()` from `utils/platform.ts`): the bar is `WebkitAppRegion: 'drag'` and every interactive element (incl. the skip link) `no-drag`; Windows/Linux: no drag region at all.
- Command pill (`components/TopBar/CommandPill.tsx`): 36px `<button>`, max 420px, Search icon, `accessibility.searchOrCreate` text, kbd chip `formatShortcut('K')` (`aria-hidden`), `aria-label` `accessibility.openCommandPalette`, `bg-shell-pill-bg border-shell-pill-border` with DESIGN hover/focus-visible states, `data-testid="topbar-command-pill"`; hidden inert first child `<span hidden inert data-testid="content-command-palette-trigger" />` (legacy alias, one release); opens the palette exactly like ⌘K (`setCommandPaletteOpen(true)`). Rendered in Classic and Graph mode. Delete `PaletteTrigger` from `layout/ShellContent.tsx`.
- `components/Toolbar/ViewModeToggle.tsx`: `role="radiogroup"`, `role="radio"` + `aria-checked` segments, roving tabindex (checked segment 0, other −1, one Tab stop), ←/→ (and ↑/↓) move and select, Home/End first/last; checked segment `text-shell-toggle-label-on` weight 600 in `nav-fg`, unchecked `text-shell-toggle-label` 500 in `nav-fg-muted`; thumb slides 200ms, `motion-reduce:transition-none`. Test ids unchanged. Its keydown calls `preventDefault()` so the 87.4 rail roving handler (which ignores prevented events) never interferes.
- Icon buttons (theme, notifications, AI): 32px ghost, `aria-label`, inverted shell tooltip below (theme gains one); AI toggle `aria-pressed={aiAssistantOpen}`, tooltip = its name + `formatShortcut('A', ['shift'])` kbd; focus returns to it when the panel closes (keep the existing `AiChatSidebar` return). No `title=`.
- Skip link (`layout/SkipToContent.tsx` or inside the header): first focusable element in the shell, `shell.skipToContent` ("Skip to content" / "Aller au contenu"), `data-testid="skip-to-content"`, `sr-only` until focused, then inverted tooltip colours, 8px from the top and 80px (`--shell-traffic-light-clearance`) from the left on macOS / 8px elsewhere, `no-drag`; activation focuses `#shell-main` (`tabindex="-1"`, `SHELL_MAIN_ID`). The content column stays the `<main>` landmark in both modes.
- Tab order (both modes, decision 2026-10-05): skip link → Menu button → pill → view toggle (one stop) → theme → notifications → AI toggle → pin (only while expanded) → nav roving set (one stop) → content; Shift+Tab reverses, with the rail asymmetry (forward Tab skips the hidden pin and enters the nav, which expands it; Shift+Tab out of the expanded nav reaches the pin). Every control shows the global 2px ring with 2px offset.
- Locales en/fr + mock: add `shell.skipToContent`; correct `accessibility.searchOrCreate`.

**Never:**

- No change to the palette itself, PinControl behaviour or sidebar state; no Graph-rail changes (87.10).

## I/O & Edge-Case Matrix

| Scenario       | Input / State                             | Expected Output / Behavior                          | Error Handling         |
| -------------- | ----------------------------------------- | --------------------------------------------------- | ---------------------- |
| Pill           | click / Enter in Classic and Graph        | palette opens (same as ⌘K)                          | N/A                    |
| Toggle keys    | focus Classic segment, → / ← / Home / End | Graph selected and focused / Classic / first / last | other keydowns ignored |
| Toggle stop    | Tab through top bar                       | toggle is one stop (checked segment)                | N/A                    |
| AI toggle      | open / close panel                        | `aria-pressed` true / false; focus back on toggle   | N/A                    |
| Skip link      | first Tab; Enter                          | link visible; focus on `#shell-main`                | N/A                    |
| Platform       | darwin / linux                            | drag region + 80px offsets / no drag + 16px/8px     | N/A                    |
| Tab order      | 1440px, rail and pinned, forward and back | exact order above incl. rail asymmetry              | N/A                    |
| Reduced motion | `reduce`                                  | thumb moves instantly                               | N/A                    |

</frozen-after-approval>

## Code Map

- `src/renderer/src/components/TopBar/TopBar.tsx` L47-108 (`ThemeDropdown`), L142-237 (root `<div>`, drag style, Menu button L149-157, `pl-28` wrapper L160, centre L162-172, right L175-237, AI toggle L210-236).
- `src/renderer/src/layout/ShellTopBar.tsx` -- props; reads `aiAssistantOpen`, `toggleAiAssistant`, view mode.
- `src/renderer/src/layout/ShellContent.tsx` L40-82 -- `PaletteTrigger` to delete; `<main>` L77-81.
- `src/renderer/src/components/Toolbar/ViewModeToggle.tsx` -- radiogroup without roving/keys.
- `src/renderer/src/components/sidebar/PinControl.tsx` -- Menu button variant.
- `src/renderer/src/components/AiChatSidebar.tsx` L132-142 -- focus return on unmount.
- `src/renderer/src/layout/AppShell.tsx` L60-92 -- provider, order; place the skip link first.
- `src/renderer/src/utils/platform.ts`, `config/shellIds.ts`, `styles/globals.css` (pill/toggle/topbar tokens, `--shell-traffic-light-clearance`, focus-visible L1154).
- Tests: `tests/unit/renderer/components/AppShell.test.tsx` L223-304, `AppShell.graphMode.test.tsx` L114/L209 (pill now present in Graph), `helpers/shellStubs.tsx` L105-152 (TopBar/toggle stubs); e2e `tests/e2e/pages/GraphModePage.ts` L201-216, `tests/e2e/graph-mode-aware-layout.spec.ts` L87, `tests/e2e/navigation/keyboard.spec.ts` L58-80.

## Tasks & Acceptance

**Execution:**

- [x] `TopBar.tsx` (+ `CommandPill.tsx`), `ShellTopBar.tsx` -- header, layout, pill, tooltips, `aria-pressed`, platform drag.
- [x] `ShellContent.tsx` -- remove the content trigger.
- [x] `ViewModeToggle.tsx` -- roving radiogroup, label weights, reduced motion.
- [x] Skip link + `AppShell` wiring.
- [x] Locales + mock.
- [x] Unit tests for every matrix row; update AppShell / graph-mode tests and stubs.
- [x] e2e: new `tests/e2e/navigation/topbar-tab-order.spec.ts` asserting the order at 1440px on the rail and pinned (forward, backward, rail asymmetry) and a visible focus outline on each stop; pill opens the palette in both modes.

**Acceptance Criteria:**

- Given the running app at 1440px, when the user tabs from the start, then focus follows the specified order and each stop shows the focus ring.
- Given `npm run typecheck`, `npm run lint`, `npm run check:components` and the Story 87.2–87.8 e2e specs, when run, then all pass.

## Implementation Notes

- Layout: the header is a 3-column grid `minmax(max-content,1fr) | minmax(0,auto) | minmax(max-content,1fr)`, so the centre cluster is truly centred and the side clusters never collapse; the Menu button is in flow (`ml-shell-traffic-light-clearance` on macOS / `ml-shell-topbar-edge` elsewhere) instead of absolutely positioned.
- The renderer root is 14px, so Tailwind's `4` / `2` / `1` steps are 14 / 7 / 3.5px. The 16px edge, 8px cluster gap, 4px actions gap and 8px skip-link offset are new `--shell-*` geometry tokens (`--shell-topbar-edge`, `--shell-topbar-cluster-gap`, `--shell-topbar-actions-gap`, `--shell-skip-link-offset`) exposed as `--spacing-shell-*` utilities, plus utilities for the existing `topbar-height`, `pill-height`, `pill-max-width`, `traffic-light-clearance`.
- Right cluster split into `TopBar/TopBarActions.tsx`; drag/no-drag and focus-ring classes shared from `TopBar/topBarStyles.ts`. The icon buttons are plain `<button>`s (shadcn `Button` draws a 3px ring with no offset).
- Every top-bar tooltip only repeats its button's name, so all are `aria-hidden` now, including the AI toggle's (name + ⇧⌘A kbd; `aria-keyshortcuts` carries the shortcut).
- Classes that combine a `text-shell-<typography>` and a `text-shell-<colour>` utility are joined, not `cn`-merged: tailwind-merge drops the typography class as a colour conflict. The same bug already affects `INVERTED_TOOLTIP_CLASS` in `ui/Tooltip.tsx` (`cn(INVERTED_TOOLTIP_CLASS, className)` drops `text-shell-tooltip`); left as is, out of scope.
- Skip link: `<a href="#shell-main">` whose click is `preventDefault()`-ed (hash routing) before focusing `<main>`; `not-focus:sr-only`.
- Unit-test stub `shellStubs.tsx` renders the real `CommandPill` inside the stub top bar.

## Spec Change Log

## Review Triage Log

Pass 1 (blind / edge-case / verification-gap):

| #   | Finding                                                                                                                                                                                           | Verdict | Evidence                                                                   | Route                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 1   | e2e geometry/skip-link assertions hard-code Linux offsets; CI e2e runs on macOS (`optimized-unified-ci-cd.yml` L460-462) (blind, edge, vg)                                                        | high    | `topbar-tab-order.spec.ts` expects 16 / 8 with no platform branch          | patch                                                                           |
| 2   | Drag / no-drag wiring has no real test (happy-dom drops `-webkit-app-region`) (vg)                                                                                                                | medium  | unit tests check helper outputs only                                       | patch: e2e computed style per platform                                          |
| 3   | Toggle: auto-repeat flips modes; Shift not ignored; next mode derived from a not-yet-committed `viewMode` during a deferred leave; focus lands on an unchecked segment (blind, edge ×3)           | medium  | `ViewModeToggle.handleKeyDown`                                             | patch                                                                           |
| 4   | Top-bar rings use `focus-visible:outline-none` + box-shadow instead of the global 2px outline (lost in forced-colors; spec says global ring); e2e ring check accepts any box-shadow (blind, edge) | medium  | `topBarStyles.ts`, `ViewModeToggle.tsx`; `focusedHasRing`                  | patch: keep the global outline, assert outline 2px/2px offset                   |
| 5   | `text-shell-*` typography dropped by `tailwind-merge` when a `text-shell-<colour>` follows (87.8 inverted tooltip loses its size); workaround copied 3× (blind, implementer)                      | medium  | `cn(INVERTED_TOOLTIP_CLASS, …)` in `ui/Tooltip.tsx`                        | patch: register the shell font sizes with `extendTailwindMerge`                 |
| 6   | AI toggle named "Toggle AI assistant" while `aria-pressed` (double "toggle") (blind)                                                                                                              | low     | `TopBarActions.tsx`                                                        | patch: name `accessibility.aiAssistant`                                         |
| 7   | Pill shortcut not exposed (`aria-keyshortcuts`); ARIA shortcut strings hand-written apart from `formatShortcut` (blind)                                                                           | low     | `CommandPill.tsx`, `AiToggleButton`                                        | patch: `ariaShortcut()` in `utils/platform.ts`                                  |
| 8   | Legacy alias span not clickable (blind)                                                                                                                                                           | false   | Spine legacy-id rule: hidden inert child, resolved to its parent (as 87.2) | reject                                                                          |
| 9   | "Enter opens the palette" unit test clicks manually (blind, vg)                                                                                                                                   | low     | tautology                                                                  | patch: `userEvent.keyboard('{Enter}')`                                          |
| 10  | Skip link focus may scroll `<main>` (blind)                                                                                                                                                       | low     | `focus()` on an `overflow-auto` main                                       | patch: `{ preventScroll: true }`                                                |
| 11  | Graph-mode Tab order not followed past the top bar (blind)                                                                                                                                        | low     | Graph rail content is Story 87.10                                          | reject (87.10)                                                                  |
| 12  | Spec Code Map / ticked `ShellTopBar` task stale (blind)                                                                                                                                           | low     | noted                                                                      | reject (spec bookkeeping)                                                       |
| 13  | i18n mock comment now above the wrong block (blind)                                                                                                                                               | low     | `tests/setup/i18n-setup.ts`                                                | patch                                                                           |
| 14  | Pill-shrinks-first never exercised; cluster off-centre / overflow below ~840px (blind, edge)                                                                                                      | low     | e2e only at 1440px; side tracks equalise above ~840px                      | patch: 900px e2e case; reject sub-840px centring (no min window width in scope) |
| 15  | A failing Graph-mode e2e leaves the worker in Graph mode (edge)                                                                                                                                   | low     | no cleanup                                                                 | patch: `afterEach` restores Classic                                             |

## Verification

**Commands:**

- `node scripts/native-cache-manager.cjs ensure node && npx vitest run src/renderer/src tests/unit` -- expected: pass
- `npm run typecheck && npm run lint && npm run check:components` -- expected: clean
- `npm run build:electron && xvfb-run -a npx playwright test --project=electron tests/e2e/navigation tests/e2e/contacts tests/e2e/smoke tests/e2e/graph-mode-aware-layout.spec.ts` -- expected: pass (auto-updater `ERR_TUNNEL_CONNECTION_FAILED` console errors are environmental; re-run with `--last-failed`)
