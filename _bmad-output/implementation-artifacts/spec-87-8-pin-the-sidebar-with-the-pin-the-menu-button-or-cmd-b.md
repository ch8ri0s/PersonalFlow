---
title: 'Story 87.8 — Pin the sidebar with the pin, the Menu button or ⌘B'
type: 'feature'
created: '2026-10-27'
status: 'done'
baseline_commit: 'ada008563bac38c8fd90c46c38efa2d0f4515f17'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-87-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-10-02/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Pinning works only through an unlabelled top-bar Menu button ("Toggle sidebar") that never shows its state or why it cannot pin, there is no in-sidebar pin, no ⌘B, no announcement path, no shell tooltip style and no platform-aware shortcut label.

**Approach:** Add `statusSlice.announce` (silent until 88.1), pin selectors, a guarded announcing `togglePinned`, a 26px pin in the flyout header and an `aria-pressed` 32px Menu button that read only those selectors, a ⌘B branch in the shell listener, an `inverted` tooltip variant, `utils/platform.ts`, and the LinkedIn/chat exclusion announcements. Story 87.8 of `epics-app-shell-nav-rail.md` L1058-1113 — its ACs are binding; AD-104, AD-107, AD-111.

**Decisions (orchestrator, from code facts):** (1) Esc with a shell tooltip open closes the tooltip first, everywhere: `useGraphEscape`'s front-layer check also defers while a Radix tooltip (`[data-radix-popper-content-wrapper] [role="tooltip"]`) is open, and the sidebar Esc already ignores the `defaultPrevented` event Radix leaves — so Esc then needs a second press to collapse the sidebar or act on the graph (resolves readiness-report AD-107 item for 87.8/87.11). (2) The pin lives in the Classic flyout header only; Graph mode gets the frame header in 87.10. (3) `TopBar`'s nested `TooltipProvider` is removed so `AppShell`'s 300ms delay applies. (4) The AI toggle's tooltip text and `GraphSidebar`'s two `title=` are left to 87.9 / 87.10 (GraphSidebar is deleted there). (5) No coalescing in `statusSlice` (AD-111 gives it to 88.1's region). (6) Existing `navigator.platform` uses outside the shell are untouched.

## Boundaries & Constraints

**Always:**

- `stores/ui/statusSlice.ts`: `announcement: { id, key, params } | null`, `announce(key, params?)` with a fully qualified key and a fresh `id` each call; composed into `UIStore`; nothing renders it.
- Selectors: `selectPinBlockReason` = `'too-narrow'` if `viewportNarrow`, else `'linkedin-column'` if `selectLinkedInHoldsRail`, else `null`; `selectPinAvailable` = reason is `null`; `selectPinPressed` = `sidebarMode === 'pinned'` (the stored intent, so a withheld `pinned` still reads pressed).
- `togglePinned`: when blocked, leave `sidebarMode` unchanged and `announce('sidebar.pinTooNarrow' | 'sidebar.pinBlockedByColumn')`; otherwise toggle, `writePref`, `announce('sidebar.pinned' | 'sidebar.unpinned')`. The controller's unpin rule (87.6) and pin-clears-transient rule stay; pinning from `hover-expanded` removes shadow and right radius with no width change.
- Pin (flyout header, Classic) and Menu button (`sidebar-toggle-btn`): `<button aria-pressed={selectPinPressed}>` named `sidebar.pin` / `sidebar.unpin` (by pressed state); tooltip = name + kbd `formatShortcut('B')`; when blocked: `aria-disabled="true"`, 50% opacity, focusable, `aria-describedby` → `sidebar.pinTooNarrow` / `sidebar.pinBlockedByColumn`, tooltip shows that reason, activation does not call `togglePinned`. Pressed: filled glyph in `nav-active-bar` on a `nav-active-bg` square; unpressed: outline glyph. Pin 26px, always in the DOM, `visibility:hidden` on `rail`, placed outside the brand mark/lockup swap so it never remounts. Menu button 32px top-bar icon button, `WebkitAppRegion: 'no-drag'`, left 80px on macOS / 16px elsewhere as today. `accessibility.toggleSidebar` is no longer used by the shell.
- ⌘B in `hooks/ui/useShellShortcuts.ts` (own branch, not `matchShellShortcut`): acts only if `!event.defaultPrevented`, `!isTextEntryTarget(event.target)`, exactly one of `metaKey`/`ctrlKey`, no `altKey`/`shiftKey`, `!event.repeat`, `event.key.toLowerCase() === 'b'`, `!selectModalOpen`; then `preventDefault()` and `togglePinned()` (which announces when blocked). No Electron accelerator. Update the listener's doc comment.
- `ui/Tooltip.tsx`: an `inverted` variant of `TooltipContent` — `bg-shell-tooltip-bg text-shell-tooltip-fg rounded-shell-sm`, no shadow, 120ms fade, kbd at 70% opacity, `side`/`sideOffset` per caller (pin: right, 10px; top-bar buttons: below); no fade under `prefers-reduced-motion: reduce` (delay unchanged); when the tooltip text equals the trigger's accessible name the content is `aria-hidden`. Opens after 300ms hover, immediately on focus; closes on blur, leave, Esc. No rail nav item gets a tooltip; no new `title=`.
- `utils/platform.ts`: `isMac()` from `window.electron.platform === 'darwin'` (never `navigator.platform`); `formatShortcut(key, mods?)` → "⌘B" on macOS, "Ctrl+B" elsewhere. No translation contains a key glyph.
- Announcements in `components/ContactDetail/linkedin/useLinkedInColumn.ts`: `announce('shell.closedChatForLinkedIn')` where opening the column closes the chat (`toggle`, ~L167-169); `announce('shell.closedLinkedInForChat')` once in the exclusion effect (~L178-186) before `closeColumn` (covers chat-opened and narrowing); never in `closeColumn` itself, never for the session-memory veto, nothing at ≥1400px.
- Locales en/fr (EXPERIENCE L136-173): `sidebar.pin`, `sidebar.unpin`, `sidebar.pinTooNarrow`, `sidebar.pinBlockedByColumn`, `sidebar.pinned`, `sidebar.unpinned`, `shell.closedChatForLinkedIn`, `shell.closedLinkedInForChat`; parity passes; i18n mock updated.

**Never:**

- No status region rendering (88.1); no command pill, top-bar reorder or skip link (87.9); no Graph-mode pin (87.10); no settings switch (87.11).

## I/O & Edge-Case Matrix

| Scenario     | Input / State                                                                                        | Expected Output / Behavior                                                                                             | Error Handling                                      |
| ------------ | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Pin          | 1200px, rail, click pin/Menu/⌘B                                                                      | `pinned`, pref written, `announce('sidebar.pinned')`                                                                   | N/A                                                 |
| Unpin        | pinned, pointer inside / outside                                                                     | `hover-expanded` / `rail`, `announce('sidebar.unpinned')`                                                              | N/A                                                 |
| Too narrow   | 1023px                                                                                               | controls `aria-disabled`, reason description/tooltip, click no-op; ⌘B announces `sidebar.pinTooNarrow`, mode unchanged | N/A                                                 |
| Column block | 1024 / 1399px column open; 1400px column open; column closed                                         | blocked (`linkedin-column`) / available / available; 1023px → `too-narrow` wins                                        | N/A                                                 |
| ⌘B filters   | text field, rich-text editor, Alt/Shift held, both meta+ctrl, repeat, modal open, `defaultPrevented` | ignored (editor still bolds)                                                                                           | N/A                                                 |
| Tooltip      | hover 299 / 300ms; focus; Esc; reduced motion                                                        | closed / open; open at once; closes; no fade                                                                           | N/A                                                 |
| Esc order    | tooltip open on focused pin, hover-expanded                                                          | 1st Esc closes tooltip only; 2nd collapses                                                                             | Graph mode: 1st Esc closes tooltip, graph untouched |
| Platform     | `platform` darwin / win32                                                                            | "⌘B" / "Ctrl+B"                                                                                                        | N/A                                                 |
| Exclusion    | <1400px both directions + narrowing                                                                  | one announce per close, right key                                                                                      | ≥1400px: none                                       |

</frozen-after-approval>

## Code Map

- `src/renderer/src/components/sidebar/SidebarFrame.tsx` L74-89 (`SidebarBrand`, Classic only L139) -- add the pin outside the mark/lockup ternary.
- `src/renderer/src/components/TopBar/TopBar.tsx` L136 (nested `TooltipProvider` to remove), L137-152 (Menu button: `h-7 w-7`, `accessibility.toggleSidebar`), L182-221 (other icon buttons); `layout/ShellTopBar.tsx` L33/L55.
- `src/renderer/src/ui/Tooltip.tsx` -- add the `inverted` variant; `layout/AppShell.tsx` L60 provider (300ms).
- `src/renderer/src/stores/ui/navRailSlice.ts` L144-149 (`togglePinned`), `stores/ui/selectors.ts` L14-24, `stores/ui/types.ts` L293-300, `stores/uiStore.ts` L38-86 (slice composition / re-exports).
- `src/renderer/src/hooks/ui/useShellShortcuts.ts` L20-22 (doc), L39-91; `hooks/ui/isTextEntryTarget.ts` L22.
- `src/renderer/src/components/RelationshipGraph/useGraphEscape.ts` L53-97 (`isNonTooltipRadixLayerOpen`, `escapeBelongsToFrontLayer`).
- `src/renderer/src/components/ContactDetail/linkedin/useLinkedInColumn.ts` L77-79, L146-154, L167-169, L178-186.
- `src/main/preload.ts` L144-146, `src/renderer/src/types/window.d.ts` L304-312 (`electron.platform`).
- `src/renderer/src/styles/globals.css` -- `--shell-tooltip-bg/fg`, `--shell-topbar-icon` (32px, add spacing utility), `--shell-tooltip-offset`, nav-active tokens.
- `src/renderer/src/i18n/locales/{en,fr}.json`, `tests/setup/i18n-setup.ts`.

## Tasks & Acceptance

**Execution:**

- [x] `statusSlice`, pin selectors, guarded announcing `togglePinned`.
- [x] `utils/platform.ts`.
- [x] `ui/Tooltip.tsx` inverted variant; remove TopBar's nested provider.
- [x] Pin in the flyout header; Menu button rework in `TopBar` / `ShellTopBar`.
- [x] ⌘B branch; graph Esc defers to an open tooltip.
- [x] LinkedIn exclusion announcements.
- [x] Locales + mock.
- [x] Unit tests for every matrix row (slice, selectors at 1023/1024/1399/1400 with column open/closed, controls, ⌘B filters, tooltip timing + reduced motion, platform, announcements); e2e: ⌘B (Ctrl+B on Linux) pins and unpins; Menu button `aria-pressed` follows.

**Acceptance Criteria:**

- Given the running app at 1200px, when the user presses Ctrl+B (Linux), then the sidebar pins and the Menu button and pin read pressed; pressing it again unpins.
- Given `npm run typecheck`, `npm run lint`, `npm run check:components` and the Story 87.2–87.7 e2e specs, when run, then all pass.

## Implementation Notes

- The tooltip fades in (120ms, motion allowed) but closes instantly: a fading-out tooltip stays mounted and swallows the next Esc, which broke the existing "Escape collapses the rail" e2e.
- The Menu button glyph is lucide `PanelLeft` (filled at 35% when pressed so its divider stays visible); DESIGN fixes only the pressed treatment, not the glyph.
- The hidden pin also carries `tabIndex={-1}` on the rail; `aria-keyshortcuts` names the shortcut.

## Spec Change Log

## Review Triage Log

Pass 1 (blind / edge-case / verification-gap):

| #   | Finding                                                                                                                                                                               | Verdict | Evidence                                                                                                     | Route                                                                   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| 1   | Pin keeps focus when the sidebar collapses to the rail (now `visibility:hidden`) (edge)                                                                                               | medium  | `PinControl hidden={isRail}` with focus inside                                                               | patch: move focus to the current nav item                               |
| 2   | ⌘B ignores non-Latin layouts (`event.key` localised) (edge)                                                                                                                           | false   | Story AC fixes `event.key.toLowerCase() === 'b'`; a `code` fallback would fire on the wrong letter on Dvorak | reject                                                                  |
| 3   | ⌘B lacks an `isComposing` guard (blind, edge)                                                                                                                                         | low     | sibling Esc branch has one                                                                                   | patch                                                                   |
| 4   | `contenteditable=""` / `plaintext-only` not treated as text entry, so ⌘B steals bold (edge)                                                                                           | medium  | `isTextEntryTarget` selector                                                                                 | patch: `isContentEditable`                                              |
| 5   | ⌘B acts under an open non-modal layer (blind, edge)                                                                                                                                   | low     | Story predicate lists modal only                                                                             | reject                                                                  |
| 6   | Bell trigger's `aria-describedby` still points at its `aria-hidden` tooltip (edge)                                                                                                    | low     | Radix sets it on the trigger                                                                                 | patch (as PinControl)                                                   |
| 7   | Any hover-open tooltip makes graph Esc need two presses (edge)                                                                                                                        | low     | Decision (1): the front-most layer closes first                                                              | reject                                                                  |
| 8   | `announce` ids restart after a reset to null (blind, edge)                                                                                                                            | low     | id from current announcement                                                                                 | patch: monotonic counter                                                |
| 9   | Controlled-open tooltip test case dropped (edge)                                                                                                                                      | low     | No controlled tooltip in shell code                                                                          | reject                                                                  |
| 10  | Tooltip offsets hardcoded (10 / 6 / 4) beside an unused token (blind, edge)                                                                                                           | low     | `TOOLTIP_PLACEMENT`, TopBar                                                                                  | patch: use the 10px token for the pin and one value for top-bar buttons |
| 11  | Block-reason map duplicated; ternaries over maps (blind)                                                                                                                              | low     | `PinControl` vs `navRailSlice`                                                                               | patch                                                                   |
| 12  | `accessibility.toggleSidebar` left in locales (blind)                                                                                                                                 | false   | Story: no longer used _by the shell_; deleting keys is not asked                                             | reject                                                                  |
| 13  | Menu button now flush against top-bar content; 112px padding off macOS (blind)                                                                                                        | low     | Top-bar layout is Story 87.9                                                                                 | reject (87.9)                                                           |
| 14  | Pin can overlap a long lockup (blind)                                                                                                                                                 | low     | absolute `right-4`, no reserved padding                                                                      | patch: reserve the pin's width                                          |
| 15  | Glyph swap unrecorded (blind)                                                                                                                                                         | low     | noted in Implementation Notes                                                                                | reject                                                                  |
| 16  | Empty spec sections (blind)                                                                                                                                                           | false   | filled at review/finalise                                                                                    | reject                                                                  |
| 17  | Untested: unpin with pointer inside → `hover-expanded`; pin from hover removes elevation; tooltip closes on leave; TopBar bell/AI tooltips (variant, side, `aria-hidden`) (blind, vg) | low     | tests absent; shell suites stub TopBar                                                                       | patch: tests                                                            |
| 18  | TopBar now needs an ancestor `TooltipProvider`, undocumented (blind)                                                                                                                  | low     | provider removed                                                                                             | patch: doc comment                                                      |
| 19  | Doc comments overlong / ungrammatical (blind)                                                                                                                                         | low     | `useShellShortcuts`, `ShellTopBar`, test header                                                              | patch                                                                   |
| 20  | LinkedIn announcement test bundles four claims (blind)                                                                                                                                | low     | Cosmetic                                                                                                     | reject                                                                  |

## Verification

**Commands:**

- `node scripts/native-cache-manager.cjs ensure node && npx vitest run src/renderer/src tests/unit` -- expected: pass
- `npm run typecheck && npm run lint && npm run check:components` -- expected: clean
- `npm run build:electron && xvfb-run -a npx playwright test --project=electron tests/e2e/navigation tests/e2e/contacts tests/e2e/smoke` -- expected: pass (auto-updater `ERR_TUNNEL_CONNECTION_FAILED` console errors are environmental; re-run with `--last-failed`)
