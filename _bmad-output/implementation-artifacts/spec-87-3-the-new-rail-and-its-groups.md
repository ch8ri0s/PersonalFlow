---
title: 'Story 87.3 — The new rail and its groups'
type: 'feature'
created: '2026-10-27'
status: 'done'
baseline_commit: '38d5b2bde6792d9480aec711e34242e37d6eb07a'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-87-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-10-02/DESIGN.md'
  - '{project-root}/_bmad-output/planning-artifacts/architecture/architecture-PersonalFlow-shell-2026-10-03/ARCHITECTURE-SPINE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Today's sidebar is two separate DOMs (`Collapsed` / `Expanded`) at 56/224px, lacks Dashboard and Network, hides Bookmarks, sets its width inside `RailBoundary`, and a rail-content error wipes the whole column including brand and Settings.

**Approach:** Build one sidebar frame in `components/sidebar/` — `<aside data-testid="sidebar">` → brand → `<nav>` holding the rail boundary (passed in by `AppShell`) → spacer → footer — that alone sets the 64/264px width; the `classic` registry entry renders only the three groups (VIEWS, SMART LISTS, LIBRARY); `/` resolves to Dashboard; delete the old modules, `contextVariant`, `onCollapse` and the `.sidebar--*` rules (Story 87.3, epics-app-shell-nav-rail.md L791-861 — its ACs are binding; AD-103/110/112/114/116).

## Boundaries & Constraints

**Always:**

- Frame (`components/sidebar/SidebarFrame.tsx`, split helpers into sibling files to stay under `check:components`): `<aside data-testid="sidebar" data-state={selectNavRailState} aria-label={t('sidebar.region')}>`, width `--shell-rail-width` (rail) / `--shell-pinned-width` (pinned), `sidebar-bg`, 1px right `sidebar-border`, `rounded-shell-xl` bottom corners, no shadow. First child = hidden inert legacy span `sidebar-collapsed` (rail) / `sidebar-expanded` (pinned). Contents top→bottom: brand (34px `BrandMark` on rail; 40px header row with `BrandLockup` when pinned), `<nav aria-label={t('sidebar.navLandmark')}>` containing `children`, spacer, footer. Reads state from the store, never imports `layout/`.
- `AppShell` renders `<SidebarFrame><RailBoundary /></SidebarFrame>`; the `shell-rail-frame` wrapper is gone. `RailBoundary`'s loading/error fallbacks fill the frame (`w-full h-full`), with no width, background or rounding of their own.
- Classic groups (`classic` registry entry via `ClassicRail`): VIEWS = Dashboard `/dashboard`, Contacts, Companies, Network; SMART LISTS = Duplicates, AI Suggestions, Re-check Queue; LIBRARY (`sidebar.sectionLibrary`) = Bookmarks. Each group is a `<ul aria-labelledby>` its section label; on the rail the label is a 1px `aria-hidden` divider plus the label text as `sr-only`. Merge History, `/import-contacts`, `/network` get no item.
- Items: router `<Link>` (no `useNavigate`), except Network = `button` calling `switchToGraph()`, never `aria-current`; footer Settings = `button` calling `navigateClassic('/settings')` (store actions, as `GraphSidebar` does). Geometry 40×36px rows at both widths, icons never move (labels hidden on the rail, shown when pinned). States per DESIGN `nav-item` / `nav-item-active`: icon 70% at rest, `nav-hover-bg` hover, `focus-visible` 2px `focus-ring` 2px offset not clipped by any overflow, active = `nav-active-bg` + 2px `nav-active-bar` + bold label. Icons and DESIGN-specified glyphs for Dashboard/Network from DESIGN (lucide).
- `aria-current="page"` only where the item's route equals `activeNavRoute` (Settings included); `getNavRoute('/')` returns `/dashboard`, `''` stays `null`. Nothing in the rail reads the pathname.
- Duplicates badge from `useDuplicateCount`: render only when `!isLoading && count > 0`; pinned = 20px `badge-bg`/`badge-fg` pill (`99+` above 99); rail = 7px `badge-dot` with a ring in the row's background. No animation, no skeleton.
- Brand mark/lockup: non-interactive `role="img"` named "PersonalFLOW", wordmark spans `aria-hidden`, not focusable, no tooltip.
- Footer (Classic only): `ActivitySection` when pinned, the activity dot on the rail while activities run, `OfflineIndicator`, then Settings; `useActivityCenter` called once in the footer, data passed down.
- Graph mode (until 87.10): the frame renders `children` alone (no frame brand/footer); `GraphRail` shows `GraphSidebar` collapsed on `rail`, expanded otherwise; `GraphSidebar` drops its own `data-testid="sidebar"`, `data-state` and `w-16`/`w-64` (the frame owns them) but keeps its legacy `graph-sidebar-*` inert children and inner content.
- Test ids: nav links `sidebar-nav-link-<segment>` (via `navLinkTestId`) with legacy inert first child `sidebar-{collapsed|expanded}-content-nav-link-<segment>` matching the state; Dashboard's segment is `dashboard`.
- Delete `components/sidebar/index.tsx`, `Collapsed.tsx`, `Expanded.tsx`, `NavComponents.tsx`, `__stories__/Sidebar.stories.tsx` (or rewrite for the frame), dead code in `components.tsx` (`SidebarLogo`, `useDarkModeShadow`, `SIDEBAR_SHADOW_*`, `ENTITY_ACCENT_COLORS`), `contextVariant`, `onCollapse` (`types/ui/layout.ts` `SidebarProps` and all callers), `styles/layout.css` `.sidebar*` rules. Update the colour ratchet baseline (remove `NavComponents.tsx`, set the exact new `components.tsx` count).
- i18n: add `sidebar.sectionLibrary`, `sidebar.navLandmark` ("Navigation"/"Navigation"), `sidebar.region` ("Sidebar"/"Barre latérale") in en and fr and the `tests/setup/i18n-setup.ts` mock; remove `sidebar.aboutPersonalCRM`. New shell code uses only `shell-*` utilities.

**Never:**

- No hover-expand, timers, resize rule, ⌘B, pin button or tooltips (87.6/87.8); no badge accessible name (87.4); no roving tabindex (87.4); no changes to `ActivitySection`/`OfflineIndicator` internals (Epic 88).
- e2e files stay untouched and must still pass (Story 87.2 ids).

## I/O & Edge-Case Matrix

| Scenario            | Input / State                                                                                                                       | Expected Output / Behavior                                           | Error Handling |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | -------------- |
| Index route         | Classic on `/`                                                                                                                      | exactly one `aria-current="page"`: Dashboard                         | N/A            |
| Item routes         | `/dashboard`, `/contacts`, `/contacts/42`, `/companies`, `/duplicates`, `/suggestions`, `/recheck-queue`, `/bookmarks`, `/settings` | exactly one current, the matching item                               | N/A            |
| No item             | Not Found, `/dev/error-boundary-test`, `/network`, `/merge-history`                                                                 | zero `aria-current`                                                  | N/A            |
| Rail content throws | classic entry throws                                                                                                                | fallback inside `<nav>`; brand mark and footer Settings still render | retry per 86.7 |
| Badge loading       | `isLoading: true`                                                                                                                   | no badge, no dot                                                     | N/A            |
| Badge counts        | 0 / 5 / 150, rail and pinned                                                                                                        | hidden / `5` pill or dot / `99+` pill or dot                         | N/A            |
| Mode switch         | Classic → Graph                                                                                                                     | same `<aside>` element; no frame brand/footer in Graph               | N/A            |

</frozen-after-approval>

## Code Map

- `src/renderer/src/layout/AppShell.tsx` L25, L71-75 -- `shell-rail-frame` wrapper around `<RailBoundary />`.
- `src/renderer/src/layout/RailBoundary.tsx` L35-39 (`railWidthClass`, `railColumnClass`), `RailLoading` L42, `RailErrorFallback` L61, selection L134.
- `src/renderer/src/layout/railRegistry.ts` L24-27; `layout/ClassicRail.tsx` L17-29; `graph-mode/GraphRail.tsx` L16-26.
- `src/renderer/src/components/sidebar/components.tsx` -- `buildNavItems` L69-126 (add Dashboard, Network; Bookmarks moves to a `library` section; update `NavSection` in `navShared.ts`), `BrandMark` L158, `BrandLockup` L174; dead code to delete.
- `src/renderer/src/components/sidebar/{index,Collapsed,Expanded,NavComponents}.tsx` -- delete; `Collapsed.tsx` L65-82 activity dot and `Expanded.tsx` L30-37 `useActivityCenter` usage are the behaviour to carry over.
- `src/renderer/src/components/sidebar/navShared.ts` -- `navLinkTestId` L41, `isNavItemActive` L49 (keep).
- `src/renderer/src/components/sidebar/GraphSidebar.tsx` L38-40, L220-232 -- root id/width to strip.
- `src/renderer/src/hooks/domain/useDuplicateCount.ts`; `hooks/ui/useShellContext.ts` L71; `utils/routeMetadata.ts` L43-52 (`getNavRoute`); `stores/ui/viewModeSlice.ts` (`switchToGraph`, `navigateClassic`).
- `src/renderer/src/layout/AppRoutes.tsx` -- `/`+`/dashboard` L192-193, dev L310, `*` Not Found.
- `src/renderer/src/types/ui/layout.ts` L30-38 `SidebarProps`.
- `src/renderer/src/styles/layout.css` L20-58, L304 -- unimported; delete the `.sidebar*` rules (or the file if nothing else in it is used — it is not imported).
- `src/renderer/src/i18n/locales/{en,fr}.json`, `tests/setup/i18n-setup.ts` L993-999, `tests/unit/architecture/locale-parity.test.ts`.
- `eslint.config.js` L78-95, L420-472 -- layout-import and `useNavigate` bans; `tests/unit/architecture/use-navigate-graph-guard.test.ts` L122-133 probes `Expanded.tsx` → point at the new frame/groups files.
- Tests to update: `tests/unit/renderer/components/AppShell.graphMode.test.tsx` (L123-234 `shell-rail-frame` → `sidebar`), `tests/unit/renderer/components/helpers/shellStubs.tsx` L156-189 (sidebar mock — re-target to the groups module, keep a `classic-sidebar` marker so AppShell/SidebarModeSwitch/ShellShortcutsAndContext/navigateClassic tests keep their mount counting), `layout/__tests__/RailBoundary.test.tsx` L114-199, `tests/unit/hooks/ui/useShellContext.test.tsx` L97-202, `layout/__tests__/ClassicRail.test.tsx`, `components/sidebar/__tests__/{GraphSidebar,navShared}.test.ts(x)`, `tests/unit/components/sidebar/{SidebarActivityNavigation,NavActiveState,NavigationBadge}.test.tsx`, `tests/unit/architecture/shell-hardcoded-colour-ratchet.test.ts` L38-40.

## Tasks & Acceptance

**Execution:**

- [x] `utils/routeMetadata.ts` -- `/` → `/dashboard`; update `useShellContext.test.tsx` and `navShared.test.ts`.
- [x] `components/sidebar/components.tsx`, `navShared.ts` -- item list and sections; delete dead code.
- [x] `components/sidebar/SidebarFrame.tsx` (+ `RailGroups.tsx`, `RailNavItem.tsx`, `RailFooter.tsx`, `RailBadge.tsx` as needed) -- frame, groups, items, badge, footer.
- [x] `layout/AppShell.tsx`, `RailBoundary.tsx`, `ClassicRail.tsx`, `graph-mode/GraphRail.tsx`, `GraphSidebar.tsx` -- wiring, width ownership, `onCollapse` removal.
- [x] Delete the old modules, story, `.sidebar*` CSS, `contextVariant`, `SidebarProps.onCollapse`; fix every importer.
- [x] Locales + i18n mock.
- [x] Tests: matrix rows as unit tests (frame/groups test file), plus every test listed in the Code Map updated; ratchet baseline and `use-navigate` probe updated.

**Acceptance Criteria:**

- Given the app at 1200px in Classic mode, when it loads, then the 64px rail shows brand mark, three groups with dividers, footer Settings, and pinning (top-bar Menu button) widens the same `<aside>` to 264px with labels and the lockup.
- Given `npm run typecheck`, `npm run lint`, `npm run check:components` and the Story 87.2 e2e specs, when run, then all pass.

## Implementation Notes

- Orchestrator decision (frozen "e2e untouched" vs story's own `nav-active-bg` active state): `tests/e2e/navigation/sidebar.spec.ts` "should highlight active route" asserted the deleted `bg-[var(--action-primary)]` class, so no implementation could satisfy both. It now asserts `aria-current="page"` — the active-state contract the story mandates. One-line test change, flagged to the user.
- Geometry utilities: `@theme inline` gains `--spacing-shell-*` entries (rail/pinned width, row height, gaps, badge sizes, active-bar inset) so shell code uses `w-shell-rail-width`, `h-shell-nav-item-height`, … instead of literals.
- Labels and section labels toggle through the root's `group/sidebar` + `data-state` (`group-data-[state=rail]/sidebar:*`); the badge form (pill/dot), the brand (mark/lockup) and legacy ids switch on `selectNavRailState` in JS. Section-label slots are 16px in both states (divider on the rail, empty above VIEWS) so rows never move vertically.
- ~~Open conflict~~ resolved by the orchestrator decision above (e2e assertion moved to `aria-current`).

## Spec Change Log

## Review Triage Log

Pass 1 (blind / edge-case / verification-gap):

| #   | Finding                                                                                                                         | Verdict     | Evidence                                                                                   | Route                               |
| --- | ------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------ | ----------------------------------- |
| 1   | 1px `border-r` inside the border-box 64px aside leaves 39px rows; 40px dot/indicator/fallback buttons overflow (blind, edge ×2) | medium      | 64 − 1 − 2×12 = 39                                                                         | patch: border takes no layout width |
| 2   | Rail `OfflineIndicator` restyled via `[&_span]:sr-only`; empty wrapper keeps a gap when online (blind, edge)                    | low         | `RailFooter.tsx` wrapper                                                                   | patch: `compact` prop, no wrapper   |
| 3   | Focus-retention test never asserts `document.activeElement` (blind, vg)                                                         | medium      | `SidebarFrame.test.tsx` click case; deleted `ClassicRail` case did assert it               | patch                               |
| 4   | Graph content inside the "Navigation" landmark (blind)                                                                          | false       | Story AC: "the boundary still sits inside the frame's `<nav>`" in Graph mode until 87.10   | reject                              |
| 5   | Arbitrary non-colour values (`h-[54px]`, `ring-[1.5px]`, …) (blind)                                                             | low         | Story bans arbitrary _colours_; geometry literals are not load-bearing                     | reject                              |
| 6   | Dead `SidebarProps`, unimported `styles/layout.css`, `components.tsx: 0` baseline entry (blind, edge)                           | low         | No consumers                                                                               | patch: delete                       |
| 7   | Segment computed by slicing the test id, twice (blind)                                                                          | low         | `RailGroups` / `RailNavItem`                                                               | patch: `navSegment()`               |
| 8   | `RailFooter` reads `useShellContext` itself (blind)                                                                             | false       | Same AD-112 source as the groups; frozen rule concerns rail state, not the route           | reject                              |
| 9   | Pinned badge `min-w` 18px with 20px height (blind)                                                                              | low         | DESIGN `badge-flyout` 20px                                                                 | patch: min-width = 20px             |
| 10  | `navigation.badge.*` keys orphaned (blind)                                                                                      | false       | Story 87.4 (next) consumes them                                                            | reject                              |
| 11  | No real geometry check (blind)                                                                                                  | low         | happy-dom has no layout; finding 1 shows the gap                                           | patch: e2e `boundingBox`            |
| 12  | Frame test lives in `layout/__tests__` (blind)                                                                                  | low         | Cosmetic                                                                                   | reject                              |
| 13  | Spec notes contradict each other (blind, vg-other)                                                                              | low         | Stale "Open conflict" note                                                                 | fixed in spec by orchestrator       |
| 14  | Badge count no longer announced (edge)                                                                                          | low         | Story: "the accessible name with the count is Story 87.4" — next story, same PR            | reject (87.4)                       |
| 15  | Legacy `sidebar-collapsed/expanded` emitted in Graph mode (edge)                                                                | low         | `SidebarFrame` emits it unconditionally                                                    | patch: Classic only                 |
| 16  | Duplicates badge no longer refetches on pin toggle (edge)                                                                       | maybe-false | Old refetch was an incidental remount; the rail already persisted across routes since 86.7 | reject (would be low)               |
| 17  | Removed legacy `-nav-item-*`/`-nav-badge-*`/`-footer` ids (edge)                                                                | false       | Story's legacy-alias rule covers the root and nav-link ids only                            | reject                              |

## Verification

**Commands:**

- `npx vitest run src/renderer/src/components/sidebar src/renderer/src/layout src/renderer/src/graph-mode tests/unit/renderer tests/unit/components/sidebar tests/unit/hooks/ui tests/unit/architecture` -- expected: pass
- `npm run typecheck && npm run lint && npm run check:components` -- expected: clean
- `npm run build:electron && xvfb-run -a npx playwright test --project=electron tests/e2e/navigation tests/e2e/smoke tests/e2e/accessibility/focus-management.spec.ts` -- expected: pass (console errors from the auto-updater's blocked network are environmental; re-run with `--last-failed`)
