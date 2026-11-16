---
title: 'Story 87.1 — The sidebar follows my palette and dark mode'
type: 'feature'
created: '2026-10-27'
status: 'done'
baseline_commit: 'b24b2163edbf5b0020a612db8a7edd0465906830'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-87-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-10-02/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Shell colours are hard-coded (`#F2994A` brand gradient, `dark:bg-[#17304A]` toggle, orange numerals at 1.82:1 on light), so the sidebar and top bar ignore the `navy` / `ocean` / `slate` palettes, and ocean's light focus ring (`#3EBDC6`, 2.09:1) fails 3:1 app-wide.

**Approach:** Define every shell colour, geometry, radius and type token as one `--shell-<token>` property per palette × mode in `globals.css` (DESIGN › Colors, Palette derivation Rule A, Layout & Spacing, Typography — AD-114), expose colours as `@theme inline` `--color-shell-*` utilities, move today's offenders onto them, raise ocean's light `--ring`, and lock it in with a contrast test over all 8 combinations plus a hard-coded-colour ratchet over the shell directories (Story 87.1, epics-app-shell-nav-rail.md).

## Boundaries & Constraints

**Always:**

- Every colour token in the story AC list (27 tokens) plus `brand-mark-from` / `brand-mark-to` is defined in `:root` (= `default` light), `.dark` (= `default` dark) and each `[data-palette="navy|ocean|slate"]` / `.dark[data-palette=…]` block. `default` has no `[data-palette]` block (the theme code removes the attribute); `:root`/`.dark` _are_ default. Dark overrides the same name; no `-dark` properties.
- Values are copied, never invented: reference form (`var(--sidebar)` etc.) for the tokens DESIGN table (1) marks as references, recorded hex from tables (2) and (5) for accent-derived ones, DESIGN token-table hex for fixed/palette-invariant ones, including the two exceptions (`default` `tooltip-fg` `#FFFFFF`/`#092C4C`, `default` dark `badge-dot` `#F87171`).
- Ocean light `--ring` becomes `#009EA7` (app-wide; ocean dark unchanged).
- Geometry (`shell-inset`, `shell-gap`, `topbar-height`, `traffic-light-clearance`, `rail-width`, `flyout-width`, `pinned-width`, `edge-hotzone`, `rail-item`, `nav-item-height` 36px and the Layout & Spacing satellites), shell radius scale `sm 6 / md 8 / lg 10 / xl 16 / full` and the type tokens (sizes in rem against the 14px root, Rethink Sans, none < 10px) are `--shell-*` properties defined once in `:root`. They do not replace the app's `--radius*`.
- Brand mark and lockup gradient read `brand-mark-from` → `brand-mark-to`; glow = from-stop at 35% alpha (`color-mix`). "FLOW" wordmark uses `accent-orange`. Graph-stats numerals: `nav-fg` in light, `accent-orange` in dark, every palette (DESIGN L482).
- `ViewModeToggle`: track/thumb move to `toggle-track` / `toggle-thumb` utilities; both `dark:bg-[#…]` go.
- Ratchet check scans `components/sidebar/`, `components/TopBar/`, `components/Toolbar/`, `components/activity/`, `layout/` for hex literals, `dark:` hex and arbitrary-value colour classes (`bg-[…]`, `text-[…]`, `border-[…]`, `from-/to-/shadow-[…]` holding a colour, `rgba(`); HTML entities (`&#10003;`) are not hex. Baseline = exactly `components/sidebar/components.tsx` and `components/sidebar/NavComponents.tsx` (counted per file, may only shrink). Any other file with an offender fails, naming file and line.
- Contrast test asserts each pair ≥ target (not equal to the floored DESIGN value); a failure message names palette, mode and token pair.

**Never:**

- No rail, layout, width or row-height change in today's sidebar (87.3 builds the rail; it also deletes `.sidebar--*` CSS and the old modules). Only remove the `sidebar--spacious` class token from `components/sidebar/index.tsx` if `styles/layout.css` is confirmed unimported (it then has no effect).
- Do not touch `--sidebar-accent`, `--action-primary`, the app `--radius`, `data-density` (table density) or non-shell components.
- No shell component reads a palette variable or raw `--shell-*` directly — utilities only.

## I/O & Edge-Case Matrix

| Scenario       | Input / State                             | Expected Output / Behavior                                                  | Error Handling |
| -------------- | ----------------------------------------- | --------------------------------------------------------------------------- | -------------- |
| Palette switch | `data-palette="slate"` + `.dark`          | `--shell-nav-active-bar` resolves `#818CF8`, brand mark `#818CF8 → #6A73DC` | N/A            |
| Default light  | no attribute, no `.dark`                  | `nav-active-bar` `#C56F13`, brand mark `#F2994A → #E07740`                  | N/A            |
| New offender   | `bg-[#123456]` added in `layout/X.tsx`    | ratchet test fails naming `layout/X.tsx:line`                               | N/A            |
| Entity glyph   | `&#10003;` in `StageIndicators.tsx`       | not flagged                                                                 | N/A            |
| Missing token  | a palette block lacks `--shell-badge-dot` | contrast test fails naming palette, mode, token                             | N/A            |

</frozen-after-approval>

## Code Map

- `src/renderer/src/styles/globals.css` -- `:root` L17, `.dark` L196, navy L292/L333, ocean L376/L417 (light `--ring` L396), slate L460/L501; `@theme inline` L575–657 (add `--color-shell-*` here); root 14px L18/L760; comment L288 "navy is the default" is stale — fix it.
- DESIGN.md -- Colors L467–502 (token hex, binding rules), Palette derivation L503–557 (tables 1, 2, 5), Layout & Spacing L575–602, Typography after L557. AD-114: `architecture/architecture-PersonalFlow-shell-2026-10-03/ARCHITECTURE-SPINE.md` L186.
- `src/renderer/src/components/sidebar/components.tsx` -- `BrandMark` L157, `BrandLockup` L173 (gradient, glow), "FLOW" L203; baseline file (keeps `SIDEBAR_SHADOW_*`, `ENTITY_ACCENT_COLORS` until 87.10). Fix the brand bits anyway.
- `src/renderer/src/components/sidebar/GraphSidebar.tsx` -- numerals L157, L168 (`text-action-primary`).
- `src/renderer/src/components/Toolbar/ViewModeToggle.tsx` -- L30, L35.
- `src/renderer/src/components/sidebar/index.tsx` -- L24–26 class string.
- `tests/unit/architecture/` -- ratchet pattern (`entity-cast-count.test.ts`, `source-hygiene.test.ts`; `readFileSync`, node project).
- No contrast util exists; write a small WCAG 2.1 relative-luminance helper in the test (hex only; resolve `var(--x)` references by parsing the same block, falling back to `:root`/`.dark` per CSS cascade).

## Tasks & Acceptance

**Execution:**

- [x] `src/renderer/src/styles/globals.css` -- add `--shell-*` colour tokens to all 8 blocks, geometry/radius/type tokens to `:root`, `--color-shell-*` (and type/radius) mappings in `@theme inline`, ocean `--ring` `#009EA7`, fix stale comment.
- [x] `src/renderer/src/components/sidebar/components.tsx` -- brand mark, lockup, glow and "FLOW" on shell utilities.
- [x] `src/renderer/src/components/sidebar/GraphSidebar.tsx` -- numerals `text-shell-nav-fg dark:text-shell-accent-orange`.
- [x] `src/renderer/src/components/Toolbar/ViewModeToggle.tsx` -- toggle-track / toggle-thumb utilities.
- [x] `src/renderer/src/components/sidebar/index.tsx` -- drop `sidebar--spacious` per Never rule.
- [x] `tests/unit/architecture/shell-palette-contrast.test.ts` -- parse globals.css, resolve each token per palette × mode, assert all pairs from story AC 4; assert every token exists in every block; assert ocean light `--ring` `#009EA7`.
- [x] `tests/unit/architecture/shell-hardcoded-colour-ratchet.test.ts` -- the ratchet, with a fixture-string test proving `&#10003;` is ignored and `dark:bg-[#17304A]` is caught.
- [x] Update affected snapshots/unit tests for the touched components.

**Acceptance Criteria:**

- Given the app in any of the 8 palette × mode combinations, when the sidebar and top bar render, then brand mark, wordmark, numerals and view-mode toggle take that combination's tokens and no shell file outside the baseline holds a hard-coded colour.
- Given the ocean palette in light mode, when any control receives keyboard focus, then its ring is `#009EA7`.
- Given `npm run typecheck`, `npm run lint` and the two new tests, when run, then all pass.

## Implementation Notes

## Spec Change Log

## Review Triage Log

Pass 1 (blind / edge-case / verification-gap):

| #   | Finding                                                                                                                | Verdict | Evidence                                                                                                                                                  | Route                                    |
| --- | ---------------------------------------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| 1   | Graph-stats numerals contrast pair tested on `status-track`, but tiles render on `bg-muted/50` (blind, edge, vg-other) | low     | DESIGN L482 puts the numerals on `status-track`; the tile was never migrated, so the asserted pair is not the rendered one (all 8 pass today, min 6.34:1) | patch: tiles → `bg-shell-status-track`   |
| 2   | Toggle track/thumb no longer palette-specific in light (blind)                                                         | false   | DESIGN Palette derivation (1): `toggle-*` are "DESIGN hex per mode, on every palette"                                                                     | reject                                   |
| 3   | No toggle-thumb/track contrast pair (blind)                                                                            | false   | DESIGN (1): not a load-bearing pair (SC 1.4.11 not relied upon)                                                                                           | reject                                   |
| 4   | No pill-border / sidebar-border / tooltip-edge pairs (blind)                                                           | false   | Not in the story's load-bearing list; DESIGN marks pill boundaries non-load-bearing                                                                       | reject                                   |
| 5   | "Personal" at `text-[0.68rem]` ≈ 9.5px, below the 10px floor; brand type tokens unused (blind)                         | medium  | `components.tsx` BrandLockup; story AC 3 "no shell text renders below 10px"                                                                               | patch: brand-wordmark(-prefix) utilities |
| 6   | BrandMark `rounded-[9px]` off the radius scale (blind)                                                                 | false   | DESIGN `brand-mark.radius: '9px'` (L282)                                                                                                                  | reject                                   |
| 7   | Ratchet baseline is only an upper bound; missing baseline file passes (blind)                                          | low     | `toBeLessThanOrEqual` + `?? []` in the ratchet                                                                                                            | patch: exact count, fail on missing file |
| 8   | Missing SHELL_DIRS entry silently unscanned (blind, edge)                                                              | low     | `collectFiles` returns `[]` when absent                                                                                                                   | patch: assert each dir exists            |
| 9   | CSS parser merges `@layer`/`@media`-nested blocks (blind, edge)                                                        | false   | globals.css `@layer` blocks (L1084, L1107, L1126) contain no `:root`/`.dark`/`[data-palette]` rule                                                        | reject                                   |
| 10  | Numerals use `dark:` utility instead of one mode-aware token (blind)                                                   | false   | Spec Always rule and DESIGN L482 prescribe the per-mode pair; no named harm                                                                               | reject                                   |
| 11  | `tooltip-fg` inconsistent on default (blind)                                                                           | false   | Deliberate DESIGN exception (table 1)                                                                                                                     | reject                                   |
| 12  | `styles/layout.css` dead but kept (blind)                                                                              | false   | Spec Never rule: 87.3 deletes `.sidebar--*`                                                                                                               | reject                                   |
| 13  | Spec `in-review` vs tracker `in-progress` (blind)                                                                      | false   | Tracker is synced at step 5 by the workflow                                                                                                               | reject                                   |
| 14  | "Update affected tests" ticked with no component assertions; numerals/toggle classes can regress silently (blind, vg)  | low     | `GraphSidebar.test.tsx` / `ViewModeToggle.test.tsx` only assert text                                                                                      | patch: class assertions                  |
| 15  | Duplicated invariant tokens across 8 blocks (blind)                                                                    | false   | DESIGN binding: every token defined in every block                                                                                                        | reject                                   |
| 16  | Focus ring on `nav-active-bg`/`nav-hover-bg` < 3:1 on ocean light (edge)                                               | false   | Global `:focus-visible` outline has a 2px offset (globals L688), so the ring sits on `sidebar-bg`, the pair the story tests                               | reject                                   |
| 17  | Named Tailwind colours (`bg-orange-500`) not caught (edge)                                                             | false   | Story AC 2 scopes the check to hex, `dark:` hex and arbitrary-value colours                                                                               | reject                                   |
| 18  | `oklch()`/`lab()`/`color-mix()` not matched (edge)                                                                     | low     | `COLOUR_FN` only matches rgb/hsl                                                                                                                          | patch                                    |
| 19  | `#970`-style PR refs in comments false-positive (edge)                                                                 | low     | Real but no current hit; fix adds context rules                                                                                                           | reject (low, adds complexity)            |
| 20  | Tailwind v4 `bg-(--x)` shorthand bypasses the ratchet (edge)                                                           | low     | `ARBITRARY_CLASS` only matches `[...]`                                                                                                                    | patch                                    |
| 21  | Ocean `--sidebar-ring` still `#3EBDC6` (edge)                                                                          | false   | No `sidebar-ring` consumer in `src/renderer/src`                                                                                                          | reject                                   |
| 22  | AC "any control's ring is #009EA7" overstated (edge claim)                                                             | low     | Fix is a spec edit                                                                                                                                        | reject (spec edit)                       |
| 23  | Wordmark stays orange on ocean/slate (edge claim)                                                                      | false   | DESIGN: wordmark is palette-invariant `accent-orange`                                                                                                     | reject                                   |
| 24  | SHELL_DIRS doesn't cover every shell file (edge claim)                                                                 | false   | Story AC 2 names exactly these directories                                                                                                                | reject                                   |
| 25  | `@theme inline` shadow/radius mappings unverified (vg)                                                                 | low     | Contrast test only checks `--color-shell-*`                                                                                                               | patch                                    |

## Verification

**Commands:**

- `npx vitest run tests/unit/architecture/shell-palette-contrast.test.ts tests/unit/architecture/shell-hardcoded-colour-ratchet.test.ts` -- expected: pass
- `npx vitest run src/renderer/src/components/sidebar src/renderer/src/components/Toolbar tests/unit/renderer` -- expected: pass
- `npm run typecheck && npm run lint` -- expected: clean
