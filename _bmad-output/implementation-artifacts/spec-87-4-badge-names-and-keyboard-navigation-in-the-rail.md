---
title: 'Story 87.4 — Badge names and keyboard navigation in the rail'
type: 'feature'
created: '2026-10-27'
status: 'done'
baseline_commit: '0e0a1cf6c9bd72c93084cffa1cb37c1b6ef646da'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-87-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** After 87.3 every rail item is its own Tab stop, and the Duplicates pending count is visual only (the row's `aria-label` is the bare label), so keyboard users tab through ten items and screen-reader users never hear the count.

**Approach:** Make the Classic nav one tab stop with roving focus (↑/↓ across groups including footer Settings, Home/End, Enter/Space activate in place), and name badged items with `navigation.itemWithCount` while hiding the visual badge (Story 87.4, FR5, NFR-A1/A2; EXPERIENCE L165-166, L384-386, L415).

## Boundaries & Constraints

**Always:**

- `data-rail-item` on every Classic nav row (`RailNavItem`, Links and the Network button) and footer Settings, nothing else — never in Graph mode.
- Roving tabindex, owned by the frame (`SidebarFrame` or a hook it uses, e.g. `components/sidebar/useRailRovingFocus.ts`): among `[data-rail-item]` inside the aside, exactly one has `tabIndex=0` — the item with `aria-current="page"`, else Dashboard — and the rest `-1`. Recompute when `activeNavRoute` changes and when the boundary's content mounts (items arrive after Suspense); a `MutationObserver` on the nav subtree or a ref-callback registration is fine. Tab entry from outside always lands on that item.
- One `keydown` handler on the aside, acting only when the event target is a `[data-rail-item]` and `!event.defaultPrevented`: ↓/↑ move focus to the next/previous item in DOM order across groups and the footer (no wrap at the ends), Home → first (Dashboard), End → last (Settings); each calls `preventDefault()`. Moving focus does not change `tabIndex` (entry stays on the current item). Enter keeps native activation; Space on a `<Link>` calls `click()` and `preventDefault()` (buttons activate natively). Focus stays on the activated item. Never write `tabIndex` inside a `radiogroup`.
- Badged name: when `useDuplicateCount` has resolved and `count > 0`, the Duplicates row's `aria-label` is `t('navigation.itemWithCount', { label, count })` with the real count (120, not `99+`); the pill and the dot are `aria-hidden`; no live region, nothing announced on change. Unbadged rows keep `aria-label={label}`.
- Locales en + fr and the `tests/setup/i18n-setup.ts` mock: add `navigation.itemWithCount_one` / `_other` (EXPERIENCE L165-166: "{{label}}, {{count}} pending" / "{{label}}, {{count}} en attente"); add reserved `navigation.badge.pendingRecheck_one` / `_other` (en "{{count}} pending re-check" / "{{count}} pending re-checks", fr "{{count}} vérification en attente" / "{{count}} vérifications en attente" — EXPERIENCE wording wins if it lists these keys); migrate `navigation.badge.pendingDuplicates` + `pendingDuplicates_plural` to `pendingDuplicates_one` / `_other`. Locale-parity test passes.

**Never:**

- No hover/expand behaviour, no Esc handling (87.6), no tooltips, no `title=`.
- No `tabIndex` or arrow handling on Graph-mode content.

## I/O & Edge-Case Matrix

| Scenario           | Input / State                            | Expected Output / Behavior                                                        | Error Handling |
| ------------------ | ---------------------------------------- | --------------------------------------------------------------------------------- | -------------- |
| Entry on current   | on `/companies`, Tab into nav            | focus on Companies (only `tabIndex=0`)                                            | N/A            |
| Entry fallback     | Not Found route                          | Dashboard has `tabIndex=0`                                                        | N/A            |
| Down across groups | focus Network, ↓                         | Duplicates focused                                                                | N/A            |
| Down to footer     | focus Bookmarks, ↓                       | Settings focused                                                                  | N/A            |
| Ends               | ↓ on Settings / ↑ on Dashboard           | focus unchanged                                                                   | N/A            |
| Home / End         | any item                                 | Dashboard / Settings                                                              | N/A            |
| Space on link      | focus Contacts, Space                    | navigates to `/contacts`, focus stays on Contacts                                 | N/A            |
| Prevented event    | arrow keydown already `defaultPrevented` | ignored                                                                           | N/A            |
| Badge name         | count 3 / 120 / 0 / loading              | "Duplicates, 3 pending" / "Duplicates, 120 pending" / "Duplicates" / "Duplicates" | N/A            |

</frozen-after-approval>

## Code Map

- `src/renderer/src/components/sidebar/SidebarFrame.tsx` -- aside root; add roving hook + keydown.
- `src/renderer/src/components/sidebar/RailNavItem.tsx` -- row element; add `data-rail-item`, badged `aria-label`, accept `badgeCount`.
- `src/renderer/src/components/sidebar/RailBadge.tsx` -- pill/dot; mark `aria-hidden`.
- `src/renderer/src/components/sidebar/RailGroups.tsx` -- passes the duplicate count (`useDuplicateCount`) to the row.
- `src/renderer/src/components/sidebar/RailFooter.tsx` -- Settings button gets `data-rail-item`.
- `src/renderer/src/i18n/locales/{en,fr}.json` -- `navigation.badge` block (~L3000 in en).
- `tests/setup/i18n-setup.ts` L990-991 -- `pendingDuplicates(_plural)` mock.
- `src/renderer/src/layout/__tests__/SidebarFrame.test.tsx` -- frame test harness to extend.

## Tasks & Acceptance

**Execution:**

- [x] `RailNavItem.tsx`, `RailBadge.tsx`, `RailGroups.tsx`, `RailFooter.tsx` -- `data-rail-item`, badged name, `aria-hidden` badge.
- [x] `SidebarFrame.tsx` (+ optional `useRailRovingFocus.ts`) -- roving tabindex and keydown.
- [x] Locales + i18n mock.
- [x] `SidebarFrame.test.tsx` (or a new roving test) -- every matrix row; assert no `data-rail-item` in Graph mode.

**Acceptance Criteria:**

- Given the Classic rail, when the user tabs from the top bar, then exactly one Tab stop lands in the nav and the next Tab leaves it for content.
- Given `npm run typecheck`, `npm run lint` and the Story 87.2/87.3 e2e specs, when run, then all pass.

## Implementation Notes

- fr `navigation.badge.pendingRecheck_*` ships EXPERIENCE's "revérification(s) en attente" (the spec's "EXPERIENCE wording wins" rule).
- Footer Settings gets `data-rail-item` through `RailNavItem` (which `RailFooter` already renders); `RailFooter.tsx` itself is unchanged.
- The keydown handler also ignores keys held with Ctrl/Meta/Alt so it never swallows shell shortcuts.

## Spec Change Log

## Review Triage Log

Pass 1 (blind / edge-case / verification-gap — the last found no gaps):

| #   | Finding                                                                                       | Verdict | Evidence                                                                                                              | Route                         |
| --- | --------------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| 1   | Holding Space on a link re-navigates on every auto-repeat (blind, edge)                       | medium  | `useRailRovingFocus.ts` Space branch ignores `event.repeat`                                                           | patch                         |
| 2   | fr re-check wording differs from spec, unrecorded (blind)                                     | low     | Spec rule says EXPERIENCE wins                                                                                        | noted in Implementation Notes |
| 3   | Code Map says `RailFooter` changes; it doesn't (blind)                                        | false   | Settings uses `RailNavItem`; noted                                                                                    | reject                        |
| 4   | Modifier-key exclusion undocumented; Shift not excluded (blind)                               | low     | Additive guard; noted                                                                                                 | reject                        |
| 5   | Observer runs in Graph mode; route dep recreates it (blind)                                   | low     | Negligible cost; no user harm                                                                                         | reject                        |
| 6   | Suspense-mounted items and Graph→Classic return untested (blind)                              | low     | Test registry mounts Classic synchronously                                                                            | patch: tests                  |
| 7   | No e2e for the keyboard contract (blind)                                                      | low     | Existing `tests/e2e/navigation/keyboard.spec.ts` passes against the new order; happy-dom `user.tab` covers entry/exit | reject                        |
| 8   | Tracker status mismatch (blind)                                                               | false   | Synced at step 5                                                                                                      | reject                        |
| 9   | `useRailItemName` exported (blind)                                                            | low     | Lint clean; cosmetic                                                                                                  | reject                        |
| 10  | No `aria-hidden` test for the dot; no rail-state badged-name test (blind)                     | low     | `NavigationBadge.test.tsx`, keyboard suite                                                                            | patch: tests                  |
| 11  | Name flips to bare label during a `refresh()` (edge)                                          | low     | Fix needs extra state; rare                                                                                           | reject                        |
| 12  | Rerender test remounts the frame, so the live rename path is untested (edge)                  | low     | Different tree shape on rerender                                                                                      | patch: test                   |
| 13  | Shift+Tab from content lands on footer activity controls before the current item (edge claim) | false   | Activity card controls are their own tab stops between the nav and content by design                                  | reject                        |
| 14  | Activating Network drops focus to body (edge claim)                                           | low     | Graph-mode focus arrives with 87.10                                                                                   | reject (later story)          |

## Verification

**Commands:**

- `npx vitest run src/renderer/src/components/sidebar src/renderer/src/layout tests/unit/components/sidebar tests/unit/architecture/locale-parity.test.ts` -- expected: pass
- `npm run typecheck && npm run lint && npm run check:components` -- expected: clean
- `npm run build:electron && xvfb-run -a npx playwright test --project=electron tests/e2e/navigation tests/e2e/accessibility` -- expected: pass (auto-updater console errors are environmental; re-run with `--last-failed`). Afterwards run `node scripts/native-cache-manager.cjs ensure node` before vitest.
