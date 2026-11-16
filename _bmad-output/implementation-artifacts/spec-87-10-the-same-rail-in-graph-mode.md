---
title: 'Story 87.10 — The same rail in Graph mode'
type: 'feature'
created: '2026-10-27'
status: 'done'
baseline_commit: '7b7e1ab7419c8f151194e05fccc387b66c406f80'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-87-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-10-02/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** In Graph mode the frame renders the old `GraphSidebar` alone — its own brand, plain buttons with `title=`, its own Settings — so the rail changes shape between modes, the view modes are not a radiogroup, and `components.tsx` lingers for `BrandMark`/`BrandLockup`.

**Approach:** Render the same frame brand, header (pin) and footer in both modes; make the `graph` registry entry (lazy, in `graph-mode/`) a nav-item-styled `radiogroup` of the two graph view modes plus the network-stats tiles; delete `GraphSidebar.tsx` and `components.tsx` (moving their still-used exports). Story 87.10 of `epics-app-shell-nav-rail.md` L1157-1199 — its ACs are binding; AD-103, AD-110, AD-116.

**Decisions (orchestrator, from code facts):** `buildNavItems`/`getNavSection` move to `components/sidebar/navItems.ts` and `BrandMark`/`BrandLockup` to `components/sidebar/Brand.tsx` before `components.tsx` is deleted (the story's "nothing imports it" premise is stale; `ENTITY_ACCENT_COLORS` is already gone and the colour baseline is already empty — the ratchet must still pass). The radios keep `graph-sidebar-viewmode-<mode>` in every state; `graph-sidebar-collapsed` / `-expanded` and `graph-sidebar-settings` survive as hidden inert aliases for one release (the latter as the first child of the shared footer Settings in Graph mode). New key `graphMode.sidebar.viewModeGroup` — EXPERIENCE wording if listed, else en "Graph view" / fr "Vue du graphe".

## Boundaries & Constraints

**Always:**

- Frame (`components/sidebar/SidebarFrame.tsx`): brand, header with `PinControl`, `<nav>` with `children`, spacer and `RailFooter` render in both modes; width/state identical; a Classic↔Graph switch moves the aside by 0px (same element, same box). The Classic-only legacy `sidebar-collapsed/expanded` span stays Classic-only.
- Graph content (`graph-mode/GraphRail.tsx`, still lazy via `layout/railRegistry.ts`): hidden inert `graph-sidebar-collapsed` / `graph-sidebar-expanded` alias by state; a `role="radiogroup"` `aria-label={graphMode.sidebar.viewModeGroup}` with two `role="radio"` rows (`aria-checked`, roving tabindex inside the group, ↑/↓ and Home/End select within the group and `preventDefault()`, Tab leaves) for `workRelationships` / `tagLinked` (`graphMode.sidebar.*` labels; read/write `selectGraphMode` / `setGraphViewMode`), styled as 40×36 nav rows (icon, label hidden on the rail); checked row uses the `nav-item-active` treatment; no `data-rail-item`, no `aria-current`, no Network item, no classic group, no Duplicates dot.
- Descriptions: `graphMode.sidebar.workRelationshipsDesc` / `tagLinkedDesc` as `sr-only` text referenced by `aria-describedby`; an inverted shell tooltip to the right of the row shows them on focus/hover only while `pinned` or `hover-expanded`; rows stay 36px. No `title=`.
- Network stats (labels visible only): two `status-track` tiles (`graph-sidebar-stat-nodes` / `-stat-links`), numerals `nav-fg` light / `accent-orange` dark, from `graphStats`.
- Footer Settings: `navigateClassic('/settings')` in both modes (button, never a link); `RailNavItem` gains an opt-out so in Graph mode neither it nor anything else in the rail carries `data-rail-item`; `graph-sidebar-settings` hidden inert first child in Graph mode only.
- Tab in Graph mode (decision 2026-10-05): … AI toggle → pin (when expanded) → radiogroup (one stop) → footer Settings (separate stop) → interactive status row (when present) → content; Shift+Tab reverses; Home/End never leave the radios. The frame never writes `tabindex` inside the radiogroup and ignores `defaultPrevented` arrows (already true in `useRailRovingFocus.ts`; keep it).
- Delete `components/sidebar/GraphSidebar.tsx` (+ its test, replaced by a `GraphRail` test) and `components/sidebar/components.tsx`; update every importer, stale "until 87.10" comments, and `RailFooter`'s "Classic footer" doc.
- Locales en/fr + mock: `graphMode.sidebar.viewModeGroup`.

**Never:**

- No change to graph rendering, stats computation, Classic groups, or the `useNavigate` ban (the radios use store actions only).

## I/O & Edge-Case Matrix

| Scenario      | Input / State                                | Expected Output / Behavior                                                 | Error Handling                         |
| ------------- | -------------------------------------------- | -------------------------------------------------------------------------- | -------------------------------------- |
| Mode switch   | Classic → Graph, rail and pinned             | same `<aside>`, same box (0px move), brand + footer present                | N/A                                    |
| Radio keys    | focus Work Relationships, ↓ / ↑ / Home / End | Tag Linked checked+focused / back / first / last; never Dashboard/Settings | arrow already prevented: frame ignores |
| No rail items | Graph mode                                   | zero `[data-rail-item]`, zero `aria-current`                               | N/A                                    |
| Settings      | activate in Classic and in Graph             | `navigateClassic('/settings')` each time                                   | N/A                                    |
| Descriptions  | focus radio on rail / pinned                 | `aria-describedby` text; tooltip only when pinned/hover-expanded           | N/A                                    |
| Tab           | Graph mode from AI toggle, forward and back  | pin (expanded) → radiogroup → Settings → content; reverse                  | N/A                                    |
| Stats         | pinned, light / dark                         | two tiles, numerals nav-fg / accent-orange                                 | rail: hidden                           |

</frozen-after-approval>

## Code Map

- `src/renderer/src/components/sidebar/GraphSidebar.tsx` (L22-88 collapsed buttons with `title=` L55/L71; L91-142 `ViewModeSelector`; L145-178 `NetworkStatsCard`; L184-249) -- replace and delete; tests `components/sidebar/__tests__/GraphSidebar.test.tsx`.
- `src/renderer/src/graph-mode/GraphRail.tsx`, `layout/railRegistry.ts` L26.
- `src/renderer/src/components/sidebar/SidebarFrame.tsx` L30-34 (comment), L121 (`isClassic`), L155-182 (Classic-only brand/footer).
- `src/renderer/src/components/sidebar/RailFooter.tsx`, `RailNavItem.tsx` L131/L145 (`data-rail-item` always on).
- `src/renderer/src/components/sidebar/components.tsx` (exports `buildNavItems` L33, `getNavSection` L94, `BrandMark` L116, `BrandLockup` L133; importers `RailGroups.tsx:25`, `SidebarFrame.tsx:50`, `GraphSidebar.tsx:15`).
- `src/renderer/src/components/sidebar/useRailRovingFocus.ts` -- radiogroup skip and `defaultPrevented` already present.
- `src/renderer/src/stores/ui/graphSlice.ts` L106/L115 (`setGraphViewMode`, `graphStats`).
- `src/renderer/src/i18n/locales/{en,fr}.json` `graphMode.sidebar` (~L3360).
- Tests: `layout/__tests__/SidebarFrame.test.tsx` L83-87/L537-541 and `SidebarFrame.keyboard.test.tsx` L60-72/L145/L211 (stub the graph rail), `tests/unit/architecture/e2e-legacy-sidebar-id-guard.test.ts` L112-113, `tests/unit/architecture/shell-hardcoded-colour-ratchet.test.ts`; e2e `tests/e2e/pages/GraphModePage.ts` L223, `tests/e2e/graph-mode-aware-layout.spec.ts` L214, `tests/e2e/graph-interactions.spec.ts` L577.

## Tasks & Acceptance

**Execution:**

- [x] Move `buildNavItems`/`getNavSection` → `navItems.ts`, `BrandMark`/`BrandLockup` → `Brand.tsx`; delete `components.tsx`.
- [x] `SidebarFrame.tsx`, `RailFooter.tsx`, `RailNavItem.tsx` -- shared brand/header/footer in Graph mode; `data-rail-item` opt-out; aliases.
- [x] `graph-mode/GraphRail.tsx` -- radiogroup, descriptions + tooltip, stats tiles; delete `GraphSidebar.tsx`.
- [x] Locales + mock.
- [x] Unit tests for every matrix row (incl. 0px switch via the same element, no `data-rail-item`, Settings per mode, Graph Tab sequence forward/back); e2e: Graph mode shows the same rail (aside x/width unchanged across a switch), radios switch the view with ↑/↓, Tab sequence in Graph mode.

**Acceptance Criteria:**

- Given the running app, when the user switches Classic ↔ Graph, then the sidebar does not move and shows the same brand, pin and footer.
- Given `npm run typecheck`, `npm run lint`, `npm run check:components`, the colour ratchet and the Story 87.2–87.9 e2e specs, when run, then all pass.

## Implementation Notes

- `buildNavItems`/`getNavSection` live in `components/sidebar/navItems.tsx` (not `.ts`: the file holds JSX icons).
- `viewModeGroup` uses EXPERIENCE's wording: en "Graph view mode", fr "Mode d'affichage du graphe".
- Pre-existing race fixed (found by the new graph-rail e2e): `useGraphNodeModePersistence` hydration (settings read + 1500ms default) overwrote a view mode chosen directly through `setGraphViewMode` (rail radios, contact tag chip) within ~1.5s of entering Graph mode. Hydration now writes only if the store still holds the value it expects.
- `RailNavItem` gains `railItem={false}` (no `data-rail-item`, explicit `tabIndex=0` so a Classic roving `-1` does not survive the switch) and a `leadingAlias` slot.

## Spec Change Log

## Review Triage Log

Pass 1 (blind / edge-case / verification-gap):

| #   | Finding                                                                                                                                         | Verdict | Evidence                                                               | Route                                                                   |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| 1   | `graph-interactions.spec.ts` reads `graph-sidebar-stat-links`, hidden on the rail since 87.7 opened at 1200px on the rail (orchestrator, blind) | high    | stats render only when labels show; CI runs graph e2e on macOS         | patch: pin first, read the value test id                                |
| 2   | Graph-mode pin focus fallback untested; selector matches any radiogroup; returns null while the graph rail loads/errors (vg, blind, edge)       | medium  | `currentRailItem` in `SidebarFrame.tsx`                                | patch: scope to the graph rail, fall back to footer Settings, test      |
| 3   | Graph → Classic re-sync of the single Classic Tab stop untested (blind)                                                                         | low     | e2e covers Classic → Graph only                                        | patch: test                                                             |
| 4   | Stale references to deleted files (graph-visual e2e comment, ratchet header) (blind)                                                            | low     | comments                                                               | patch                                                                   |
| 5   | Dead `graphMode.sidebar.{title,subtitle,collapse,expand}` keys (blind)                                                                          | low     | zero readers in `src/renderer/src`                                     | patch: remove (en, fr, mock)                                            |
| 6   | Spec says `navItems.ts` (blind, edge)                                                                                                           | low     | file holds JSX                                                         | noted in Implementation Notes                                           |
| 7   | Stat numerals not locale-formatted (blind)                                                                                                      | low     | pre-existing behaviour of the old card                                 | reject (pre-existing)                                                   |
| 8   | Stats re-render on `setGraphStats` no longer tested (blind)                                                                                     | low     | case dropped with `GraphSidebar.test.tsx`                              | patch                                                                   |
| 9   | Description tooltip: hover path and rail↔expanded change while focused untested (blind)                                                         | low     | focus-only `it.each(['pinned'])`                                       | patch                                                                   |
| 10  | Radiogroup ignores ←/→ (blind)                                                                                                                  | false   | EXPERIENCE L385-386 fixes ↑/↓ and Home/End for the vertical rail       | reject                                                                  |
| 11  | "0px" e2e checks x/width only and measures before the switch settles (blind)                                                                    | low     | `graph-rail.spec.ts`                                                   | patch: x/y/width/height after settling                                  |
| 12  | Activity card buttons precede Settings in Tab order while an import runs (edge, blind)                                                          | low     | `RailFooter` DOM order; footer replaced in Epic 88                     | defer (Epic 88)                                                         |
| 13  | Two strings for the view-mode heading/name; stats tiles have no group label (blind)                                                             | low     | spec fixes `aria-label = viewModeGroup`; tiles lack context            | patch stats `role="group"` + `aria-labelledby`; reject the heading part |
| 14  | `railItem` / `leadingAlias` lack direct tests (blind)                                                                                           | low     | only indirect                                                          | patch                                                                   |
| 15  | `use-navigate` guard lost its Graph-rail probe (blind)                                                                                          | medium  | probe swapped to `RailFooter.tsx`; `graph-mode/GraphRail.tsx` unprobed | patch: add the probe                                                    |
| 16  | Legacy-id guard still whitelists `graph-sidebar-settings`, now a hidden alias (edge)                                                            | low     | `e2e-legacy-sidebar-id-guard.test.ts` L112-113                         | patch: flag it                                                          |
| 17  | Colour ratchet does not scan `graph-mode/GraphRail.tsx` (edge)                                                                                  | medium  | `SHELL_DIRS`                                                           | patch                                                                   |

## Verification

**Commands:**

- `node scripts/native-cache-manager.cjs ensure node && npx vitest run src/renderer/src tests/unit` -- expected: pass
- `npm run typecheck && npm run lint && npm run check:components` -- expected: clean
- `npm run build:electron && xvfb-run -a npx playwright test --project=electron tests/e2e/navigation tests/e2e/contacts tests/e2e/smoke` -- expected: pass (auto-updater `ERR_TUNNEL_CONNECTION_FAILED` console errors are environmental; re-run with `--last-failed`). Graph canvas specs (`graph-mode-aware-layout`, `graph-interactions`) time out in this container without WebGL on the baseline too; note results, don't treat as regressions unless they newly fail before the canvas step.
