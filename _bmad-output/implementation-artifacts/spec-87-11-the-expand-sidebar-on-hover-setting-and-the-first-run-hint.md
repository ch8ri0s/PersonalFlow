---
title: 'Story 87.11 — The "Expand sidebar on hover" setting and the first-run hint'
type: 'feature'
created: '2026-10-27'
status: 'done'
baseline_commit: '340790a2c35ed04165e1487e9692c6a994c6595f'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-87-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `expandOnHover` exists in the slice (87.6) but nothing in the UI changes it, so users with a magnifier or tremor cannot stop accidental expansion; and nothing tells upgrading users that the rail now expands on hover and pins with ⌘B.

**Approach:** Add an "Expand sidebar on hover" switch to Settings bound directly to the slice, and a one-time `RailHint` tooltip beside the first rail item, gated and dismissed through a persisted `railHintSeen` whose only writer is `dismissHint()`; e2e sessions set `window.__E2E__` so the hint never appears. Story 87.11 of `epics-app-shell-nav-rail.md` L1200-1228 — its ACs are binding; AD-106, AD-117.

**Decisions (orchestrator):** the Settings row's required description is a new key `sidebar.expandOnHoverDescription` — en "Show labels when the pointer rests on the rail", fr "Afficher les libellés quand le pointeur reste sur la barre". The accessibility-review extras for the hint ("Got it" button, `role=status`) were not adopted by the spine or the story and stay out.

## Boundaries & Constraints

**Always:**

- Switch in `components/settings/panels/GeneralSettingsPanel.tsx` (application-settings card), `SettingsRow` + shadcn `Switch`, label `sidebar.expandOnHover` (EXPERIENCE wording), description `sidebar.expandOnHoverDescription`, `checked={useUIStore(selectExpandOnHover)}`, `onCheckedChange={setExpandOnHover}`, no local copy, test ids via the panel's `testId('expand-on-hover-row' | 'expand-on-hover-switch')`. With it off, pointer rest, hot-zone and keyboard entry never expand (87.6 guards); pin, Menu button and ⌘B still toggle.
- Slice: `railHintSeen` (persisted `personalflow:railHintSeen`, schema maps any present stored value to `true`, fallback `false`, read synchronously) and `dismissHint()` — the only writer (writes `true` once, sets state).
- `components/sidebar/RailHint.tsx`, mounted once inside `SidebarFrame` (sibling of `RailHotZone`): on first mount evaluates once — `!railHintSeen`, `window.__E2E__ !== true`, `selectNavRailState === 'rail'`, `expandOnHover`, `viewMode === 'classic'`; if any fails, call `dismissHint()` and render nothing ever. Otherwise, once the first `[data-rail-item]` in the aside exists (the rail content is lazy — wait for it, e.g. `MutationObserver` or the roving hook's sync), show an inverted shell tooltip (`ui/Tooltip.tsx` styling, `INVERTED_TOOLTIP_CLASS`/`TooltipKbd`) anchored 10px to the right of it, text `sidebar.firstRunHint` with `{{shortcut}}` = `formatShortcut('B')` (EXPERIENCE wording; no key glyph in the translation). Anchoring may use a positioned portal over the measured rect or a Radix popper with a virtual ref — not a new focusable trigger.
- Dismiss → `dismissHint()` and never show again when: the state leaves `rail` (hover-expand or pin), Esc is pressed (a `window` keydown in `RailHint`, ignoring `defaultPrevented` events and while a modal/layer is open), or 8s elapse. Clean up timers/listeners on unmount; reduced motion: no fade.
- e2e: `tests/e2e/fixtures/electron-app.fixture.ts` adds an init script setting `window.__E2E__ = true` before app scripts run (context init script; the fixtures' reloads apply it); no preload/main flag. Fixtures that need labels keep setting `personalflow:sidebarMode=pinned` explicitly.
- Locales en/fr + mock: `sidebar.expandOnHover`, `sidebar.expandOnHoverDescription`, `sidebar.firstRunHint`; parity passes.

**Never:**

- No new IPC, no preload exposure of the e2e flag, no hint in Graph mode, no hint content beyond the one line + kbd.

## I/O & Edge-Case Matrix

| Scenario   | Input / State                                          | Expected Output / Behavior                                                      | Error Handling                 |
| ---------- | ------------------------------------------------------ | ------------------------------------------------------------------------------- | ------------------------------ |
| Switch     | toggle off / on in Settings                            | `expandOnHover` false / true, persisted; rail no longer / again expands on rest | N/A                            |
| Hint shows | first launch, rail, expandOnHover on, Classic, not e2e | tooltip right of Dashboard with "…Ctrl+B" / "…⌘B"                               | waits for lazy rail items      |
| Gate fails | seen / `__E2E__` / pinned / expandOnHover off / Graph  | never shows; `railHintSeen` written                                             | N/A                            |
| Dismiss    | hover-expand, pin, Esc, 8s                             | hides, `railHintSeen=true`, never again                                         | Esc already prevented: ignored |
| Schema     | stored `"true"`, `"1"`, `""`, absent                   | true, true, true, false                                                         | storage throws: false          |

</frozen-after-approval>

## Code Map

- `src/renderer/src/components/settings/panels/GeneralSettingsPanel.tsx` L57 (`testId`), L129-221 (application card), L235-246 (switch pattern); `components/settings/components/SettingsRow.tsx:7` (`description` required); tests `tests/unit/components/settings/panels/GeneralSettingsPanel.test.tsx`, e2e `tests/e2e/settings/settings-general.spec.ts`.
- `src/renderer/src/stores/ui/navRailSlice.ts` (`EXPAND_ON_HOVER_PREF`, `setExpandOnHover` ~L179), `stores/ui/types.ts` L175/L208, `stores/ui/selectors.ts` L24/L65/L118, `stores/ui/persistedPref.ts`.
- `src/renderer/src/components/sidebar/SidebarFrame.tsx` L124-200 (`rootRef`, `RailHotZone` sibling), `RailNavItem.tsx` L130 (`data-rail-item`), `navItems.tsx` L38 (Dashboard first).
- `src/renderer/src/ui/Tooltip.tsx` (`INVERTED_TOOLTIP_CLASS` L39, `TooltipKbd` L111, `SHELL_TOOLTIP_OFFSET`), `components/sidebar/PinControl.tsx` L156-199 (kbd pattern), `utils/platform.ts` L35.
- `tests/e2e/fixtures/electron-app.fixture.ts` ~L119-135 (env), ~L250-300 (localStorage resets), ~L325 (`launchElectronApp`); `fresh-electron-app.fixture.ts:49`.
- `src/renderer/src/i18n/locales/{en,fr}.json` `sidebar` (~L183), `tests/setup/i18n-setup.ts`.

## Tasks & Acceptance

**Execution:**

- [x] Slice: `railHintSeen`, `dismissHint`, selector; tests (schema rows).
- [x] `RailHint.tsx` + mount in `SidebarFrame`; tests for every matrix row with fake timers (8s at 7999/8000ms).
- [x] Settings switch + tests.
- [x] e2e fixture init script; an e2e asserting `window.__E2E__ === true` and no hint visible; Settings switch e2e (off → resting the pointer on the rail leaves it `rail`).
- [x] Locales + mock.

**Acceptance Criteria:**

- Given a fresh profile in the running app at 1200px (not e2e), when it starts, then the hint shows once beside Dashboard and never again after it is dismissed.
- Given `npm run typecheck`, `npm run lint`, `npm run check:components` and the Story 87.2–87.10 e2e specs, when run, then all pass.

## Implementation Notes

- `railHintSeenSchema = z.string().transform(() => true)`; `dismissHint()` is a no-op once seen (writes `true` once). `selectRailHintSeen` added.
- `RailHint` takes the frame's `rootRef`; the gate is a `useState` initializer (`isRailHintEligible`), so it runs once. A `MutationObserver` on the root waits for the first `[data-rail-item]`; the hint is a `role="tooltip"` portal at `fixed` `left = rect.right + SHELL_TOOLTIP_OFFSET`, vertically centred, `data-state="instant-open"` so the inverted class's `motion-safe` fade applies. The kbd is spliced in by translating with a private-use sentinel for `{{shortcut}}`. The 8s timer and Esc listener run only while visible; a switch to Graph mode also dismisses (no hint in Graph mode).
- The Settings row is a small `ExpandOnHoverRow` inside `GeneralSettingsPanel.tsx` (application card, after pagination).
- `window.__E2E__?: boolean` declared in `types/window.d.ts`; set by `app.context().addInitScript` in `launchElectronApp` (both fixtures).
- `resetShellState` (unit helper) seeds `railHintSeen: true` so shell tests never see the hint.

## Spec Change Log

## Review Triage Log

Pass 1 (blind / edge-case / verification-gap — the last found no gaps):

| #   | Finding                                                                                                                                                                                                    | Verdict | Evidence                                                     | Route                                                                                                                                                                     |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `__E2E__` init script registered after `electron.launch` resolves, so the first load can run without it; `graph-visual-e2e.electron.spec.ts` launches Electron directly and never sets it (blind, edge ×2) | medium  | fixture L337-343; spec L386-394                              | patch: reload once after registering; add the script to that spec                                                                                                         |
| 2   | One Esc that closes a modal also dismisses the hint (modal count drops before the bubble listener) (edge)                                                                                                  | medium  | `RailHint` window listener                                   | patch: capture-phase snapshot                                                                                                                                             |
| 3   | Hint stays when `expandOnHover` is turned off while visible (edge)                                                                                                                                         | low     | gate checked once                                            | patch: dismiss                                                                                                                                                            |
| 4   | Anchor not re-measured after layout shifts / nav scroll; null `rootRef` at effect time never retries (blind, edge)                                                                                         | low     | observer disconnects after first item                        | patch                                                                                                                                                                     |
| 5   | 8s timer runs while the window is hidden/unfocused, so the hint can expire unseen (edge)                                                                                                                   | low     | `setTimeout` on show                                         | patch: start when visible and focused                                                                                                                                     |
| 6   | Translation without `{{shortcut}}` misplaces or duplicates the kbd; invisible U+E000 sentinel (blind, edge)                                                                                                | low     | `RailHint.tsx` L47, L110-121                                 | patch                                                                                                                                                                     |
| 7   | Description omits that keyboard-focus expansion also stops (blind)                                                                                                                                         | low     | copy decided by orchestrator                                 | patch: en "Expand the rail when the pointer rests on it or keyboard focus enters it", fr "Déployer la barre quand le pointeur s'y arrête ou que le focus clavier y entre" |
| 8   | Switch not linked to its description (blind)                                                                                                                                                               | low     | `SettingsRow` has no ids                                     | patch for the new row (`aria-describedby`)                                                                                                                                |
| 9   | Hint unreachable for screen readers (blind)                                                                                                                                                                | low     | no `aria-describedby` from the anchor                        | patch: describe the first rail item while shown                                                                                                                           |
| 10  | Hint can overflow the right edge (blind)                                                                                                                                                                   | low     | fixed `whitespace-nowrap`                                    | patch: clamp / allow wrap within the viewport                                                                                                                             |
| 11  | Hint stays visible over an opened modal (blind)                                                                                                                                                            | low     | rare; dismisses on its timer                                 | reject                                                                                                                                                                    |
| 12  | Most desktop users never see the hint (starting pinned dismisses it) (blind)                                                                                                                               | false   | Story AC: any failed check → `dismissHint()` and never shows | reject                                                                                                                                                                    |
| 13  | AC 1 (hint shows once in a real launch) has no automated check (blind)                                                                                                                                     | medium  | every e2e suppresses it                                      | patch: e2e variant without the init script on a fresh profile                                                                                                             |
| 14  | Settings e2e uses a fixed sleep and a stale bounding box (blind)                                                                                                                                           | low     | `waitForTimeout(600)`                                        | patch: re-measure after state changes                                                                                                                                     |
| 15  | Gate reads raw state instead of the selectors (blind)                                                                                                                                                      | low     | `isRailHintEligible`                                         | patch                                                                                                                                                                     |
| 16  | French hint wording (blind)                                                                                                                                                                                | false   | uses EXPERIENCE's string                                     | reject                                                                                                                                                                    |
| 17  | Cleanup test relies on global timer count; extra `'false'` schema row (blind)                                                                                                                              | low     | cosmetic                                                     | reject                                                                                                                                                                    |

## Verification

**Commands:**

- `node scripts/native-cache-manager.cjs ensure node && npx vitest run src/renderer/src tests/unit` -- expected: pass
- `npm run typecheck && npm run lint && npm run check:components` -- expected: clean
- `npm run build:electron && xvfb-run -a npx playwright test --project=electron tests/e2e/navigation tests/e2e/settings tests/e2e/smoke` -- expected: pass (auto-updater `ERR_TUNNEL_CONNECTION_FAILED` console errors are environmental; re-run with `--last-failed`)
