---
title: "Story 87.2 — Stable sidebar test ids on today's sidebar"
type: 'refactor'
created: '2026-10-27'
status: 'done'
baseline_commit: '4db94d68cd632ee25443622a216e70bf2e8ba1f1'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-87-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/tests/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** e2e page objects and specs target state-dependent sidebar ids (`sidebar-collapsed`, `sidebar-expanded-content-nav-link-contacts`, `graph-sidebar-expanded`), so the rail rebuild (87.3) and hover states (87.6) would break navigation tests by renaming a prefix.

**Approach:** Give today's Classic and Graph sidebar roots `data-testid="sidebar"` with `data-state` from `selectNavRailState`, give nav links `sidebar-nav-link-<first path segment>` in both states, keep each replaced id one release as a hidden inert first child (spine legacy-id rule, ARCHITECTURE-SPINE L222), move all e2e code to the new ids, and add a guard against reintroducing the old ones (Story 87.2, AR18, UX-DR201/202).

## Boundaries & Constraints

**Always:**

- Root: the outermost sidebar element rendered by `components/sidebar/index.tsx` (both branches) and by `GraphSidebar` (both branches) carries `data-testid="sidebar"` and `data-state`, whose value is exactly the `selectNavRailState` result (`rail` | `pinned` today). Adapters `layout/ClassicRail.tsx` and `graph-mode/GraphRail.tsx` already read the selector; pass the value down — never derive it from `collapsed`.
- Nav links (Collapsed and Expanded, `NavComponents.tsx`): `data-testid="sidebar-nav-link-<segment>"`, segment = first path segment via `getNavRoute` / `item.path` (`contacts`, `companies`, `duplicates`, `suggestions`, `recheck-queue`, `bookmarks`, `settings`), same id in both states.
- Replaced ids — root ids `sidebar-collapsed`, `sidebar-expanded`, `graph-sidebar-collapsed`, `graph-sidebar-expanded` and nav-link ids `sidebar-{collapsed|expanded}-content-nav-link-*` — each render as the first child of the element that now carries the new id: `<span hidden inert data-testid="<legacy>" />` (React 19 `inert` boolean prop). Mark them with a `// legacy test id — remove in Epic 88` comment.
- Other ids stay where they are (`*-content`, `*-nav`, `*-footer`, `*-nav-item-*`, `*-nav-badge-*`, `graph-sidebar-viewmode-*`, `-stat-*`, `-settings`, `sidebar-toggle-btn`).
- e2e: `tests/e2e/pages/SidebarPage.ts`, `BasePage.ts`, `fixtures/electron-app.fixture.ts` (`waitForMainShell`) and the specs (focus-management, routing, gmail-scan-suggestions, suggestions-inbox, component-screenshots, both onboarding-manual specs) target `sidebar` / `sidebar-nav-link-<route>`, read expanded/collapsed only from the root's `data-state`, and contain no `sidebar-collapsed`, `sidebar-expanded` or `graph-sidebar-(collapsed|expanded)` substring. Page-object helpers that resolve a legacy id return its parent element.
- e2e window is 1200px → `rail` by default. Anything needing labels pins first: either click `sidebar-toggle-btn` (then wait for `data-state="pinned"`) or a fixture option that writes `localStorage['personalflow:sidebarMode']='pinned'` before the reload in `resetAppState`.
- Guard: `tests/unit/architecture/e2e-legacy-sidebar-id-guard.test.ts` scans `tests/e2e/**` (model: `test-collection-guard.test.ts` walk) and fails naming file:line on `sidebar-(collapsed|expanded)` or `graph-sidebar-(collapsed|expanded)`; a fixture-string case proves it fires.

**Never:**

- No visual or layout change; no new store state; no change to `selectNavRailState`.
- Don't remove the legacy ids from the components (Epic 88 does) and don't rename the non-replaced ids.

## I/O & Edge-Case Matrix

| Scenario        | Input / State                           | Expected Output / Behavior                                                                                                                     | Error Handling |
| --------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Classic rail    | `sidebarMode=rail`                      | root `sidebar`, `data-state="rail"`, first child `span[hidden][inert]` `sidebar-collapsed`; link `sidebar-nav-link-contacts` with legacy child | N/A            |
| Classic pinned  | `sidebarMode=pinned`                    | `data-state="pinned"`, legacy `sidebar-expanded`; same link ids as rail                                                                        | N/A            |
| Graph mode      | either state                            | root `sidebar` + `data-state`; legacy `graph-sidebar-collapsed`/`-expanded` child                                                              | N/A            |
| Legacy lookup   | page object resolves `sidebar-expanded` | returns the root element (parent)                                                                                                              | N/A            |
| Reintroduced id | e2e file contains `'sidebar-collapsed'` | guard fails with file:line                                                                                                                     | N/A            |

</frozen-after-approval>

## Code Map

- `src/renderer/src/components/sidebar/index.tsx` -- roots L30-57 (`sidebar-collapsed`/`-expanded` outer divs; inner `-content` via `CollapsedSidebar`/`ExpandedSidebar`); a `data-testid` prop replaces the prefix (ClassicRail passes none).
- `src/renderer/src/components/sidebar/Collapsed.tsx` L16/L29, `Expanded.tsx` L18/L46/L50/L102 -- fallback prefixes; these inner roots keep their ids.
- `src/renderer/src/components/sidebar/NavComponents.tsx` L86-98 (collapsed), ~L137/L162 (expanded) -- `tid(prefix, 'nav-link-…')` from `navShared.ts`.
- `src/renderer/src/components/sidebar/GraphSidebar.tsx` L38 / L220 -- graph roots.
- `src/renderer/src/layout/ClassicRail.tsx`, `src/renderer/src/graph-mode/GraphRail.tsx` -- read `selectNavRailState`.
- `src/renderer/src/stores/ui/selectors.ts` L14 -- `selectNavRailState`.
- `tests/e2e/pages/SidebarPage.ts` L12-67, `BasePage.ts` L20, `fixtures/electron-app.fixture.ts` L207 (`waitForMainShell`), `resetAppState` ~L303 -- legacy usages + localStorage reset.
- e2e specs: `accessibility/focus-management.spec.ts` L137, `navigation/routing.spec.ts` L95, `settings/gmail-scan-suggestions.spec.ts` L236, `workflows/suggestions-inbox.spec.ts` L169, `visual/component-screenshots.spec.ts` L33/37/58/62, `workflows/onboarding-manual-create-contact.spec.ts` L113, `workflows/onboarding-manual-path.spec.ts` L91.
- Unit tests to update: `src/renderer/src/layout/__tests__/ClassicRail.test.tsx` L69-77, `src/renderer/src/components/sidebar/__tests__/GraphSidebar.test.tsx`.
- Guard model: `tests/unit/architecture/test-collection-guard.test.ts` (`PLAYWRIGHT_ROOTS` L97).

## Tasks & Acceptance

**Execution:**

- [x] `components/sidebar/index.tsx`, `Collapsed.tsx`, `Expanded.tsx`, `NavComponents.tsx`, `GraphSidebar.tsx`, `ClassicRail.tsx`, `GraphRail.tsx` -- new root id + `data-state`, new nav-link ids, legacy inert children.
- [x] Unit tests for the matrix's first four rows in the sidebar / ClassicRail / GraphSidebar test files; update existing assertions on old ids.
- [x] `tests/e2e/pages/SidebarPage.ts`, `BasePage.ts`, `fixtures/electron-app.fixture.ts` -- new ids, `data-state` reads, legacy-to-parent resolver, optional pinned fixture.
- [x] The seven e2e specs above -- move to new ids; pin where labels are needed.
- [x] `tests/unit/architecture/e2e-legacy-sidebar-id-guard.test.ts` -- guard + fixture case.

**Acceptance Criteria:**

- Given the app in Classic or Graph mode in either state, when it renders, then the DOM and screenshots are unchanged apart from the new attributes and the hidden legacy children.
- Given the affected e2e specs, when run against a built app at the 1200px window, then they pass.

## Implementation Notes

## Spec Change Log

## Review Triage Log

Pass 1 (blind / edge-case / verification-gap):

| #   | Finding                                                                                                                  | Verdict | Evidence                                                                                                                    | Route                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------ | ------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 1   | Guard regex also blocks kept state-prefixed ids (`sidebar-*-content`, `graph-sidebar-collapsed-tagLinked`) (blind, edge) | false   | Intent: e2e must be state-independent; those ids carry the state in their name, and no e2e file targets them (guard passes) | reject                                                    |
| 2   | Visual baselines `…-sidebar-{expanded,collapsed}.png` orphaned by the screenshot rename (blind, edge)                    | medium  | Both PNGs are tracked under `tests/e2e/visual-baselines/visual/`                                                            | patch: `git mv` to `-pinned` / `-rail`                    |
| 3   | Screenshot-unchanged AC unverifiable; suite is `describe.skip` (blind)                                                   | low     | Pre-existing skip; hidden spans are `display:none`                                                                          | reject (pre-existing)                                     |
| 4   | `SidebarPage.legacy()` unused and unusable under the guard (blind, vg)                                                   | low     | Spec Always rule asks for the resolver; no harm                                                                             | reject                                                    |
| 5   | `SidebarState` includes `hover-expanded`; `isExpanded`/`expanded`/`unpin` disagree on it (blind, edge, vg)               | low     | `SidebarPage.ts`; would hang once 87.6 lands                                                                                | patch: drop the value until 87.6; `isExpanded` = `pinned` |
| 6   | `state()` casts a missing `data-state` (null) to a state (edge)                                                          | low     | `getAttribute` may return null                                                                                              | patch: throw                                              |
| 7   | `navLinkTestId` untested; `?? '/'` fallback uncovered (blind, edge)                                                      | low     | No `navShared` test; diff-coverage gate                                                                                     | patch: unit test                                          |
| 8   | Duplicate ids if two items share a first segment (edge)                                                                  | false   | All nav paths are distinct single segments (`components.tsx` ~L75-119)                                                      | reject                                                    |
| 9   | Custom `data-testid` on `Sidebar` drops `sidebar` (blind, edge)                                                          | low     | Only caller `ClassicRail.tsx:21` passes none                                                                                | reject (unreachable)                                      |
| 10  | Old GraphSidebar tests now match the hidden legacy span, not the container (blind)                                       | low     | `getByTestId('graph-sidebar-collapsed')` resolves the span                                                                  | patch: move to `sidebar` + `data-state`                   |
| 11  | `navigation/sidebar.spec.ts` and the smoke test not run (blind)                                                          | low     | Not in the Verification command                                                                                             | verify on my side                                         |
| 12  | Pinned fixture option not added (blind)                                                                                  | false   | Spec offers "either" toggle or fixture                                                                                      | reject                                                    |
| 13  | Spec/tracker status mismatch, empty notes (blind)                                                                        | false   | Synced at step 5                                                                                                            | reject                                                    |
| 14  | `bookmarks` listed but filtered out (blind, edge)                                                                        | false   | Spec text only; test correctly omits it                                                                                     | reject                                                    |
| 15  | GraphSidebar test hardcodes `'rail' \| 'pinned'` (blind)                                                                 | low     | Cosmetic; 87.6 revisits                                                                                                     | reject                                                    |
| 16  | ClassicRail "outermost" assertion weak (blind)                                                                           | low     | Direct correction                                                                                                           | patch: `container.firstElementChild === root`             |
| 17  | Classic `data-state` never tested against a mismatched `collapsed` (vg)                                                  | low     | Only GraphSidebar has the discriminating case                                                                               | patch                                                     |
| 18  | Redundant `waitForTimeout(500)` in skipped suite (blind)                                                                 | low     | Skipped suite                                                                                                               | reject                                                    |

## Verification

**Commands:**

- `npx vitest run src/renderer/src/components/sidebar src/renderer/src/layout src/renderer/src/graph-mode tests/unit/architecture/e2e-legacy-sidebar-id-guard.test.ts` -- expected: pass
- `npm run typecheck && npm run lint` -- expected: clean
- `npm run build:electron && xvfb-run -a npx playwright test --project=electron tests/e2e/navigation tests/e2e/accessibility/focus-management.spec.ts tests/e2e/workflows/onboarding-manual-path.spec.ts tests/e2e/workflows/onboarding-manual-create-contact.spec.ts tests/e2e/workflows/suggestions-inbox.spec.ts tests/e2e/settings/gmail-scan-suggestions.spec.ts` -- expected: pass (if the native module cache needs Electron ABI, run `node scripts/native-cache-manager.cjs ensure electron` first)
