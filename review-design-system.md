# Design System Reviewer — PersonalFlow

## Overall verdict

The PersonalFlow design system is **not production-ready**. Two authoritative documents define overlapping content in conflicting ways, critical color and typography values are incomplete or contradictory, and neither document serves as a single source of truth. Component specifications are fragmented: 20 shadcn primitives are listed without PersonalFlow-specific guidance, while detailed custom component specs exist in only one document. Color contrast has been targeted but not verified. The system requires consolidation, conflict resolution, and implementation validation before shipping.

---

## Color System — HIGH PRIORITY ISSUES

### Findings

- **[critical]** Font stack conflict breaks trust in documentation (location: `design-system.md` line 103 vs `ux-design-specification.md` line 1025). `design-system.md` specifies "Rethink Sans → Inter → system-ui" for body/UI and "Hedvig Letters Serif → Georgia" for headings, but `ux-design-specification.md` specifies "-apple-system, BlinkMacSystemFont..." (system fonts only). _Fix:_ Decide which font stack is canonical. If system fonts, remove font references from `design-system.md` and explain the choice. If custom fonts, update `ux-design-specification.md` with fallback chain and licensing.

- **[critical]** Color tokens lack explicit light/dark mode values in consolidated table (location: `ux-design-specification.md` lines 962–1012). Color Palette section shows single values per token, not paired light/dark values. Dark Mode Strategy (line 1013) describes approach but doesn't provide actual HSL values for dark mode variants. _Fix:_ Create a complete color token table with both modes:
  ```
  | Token | Light HSL | Dark HSL | Contrast Light | Contrast Dark |
  ```

- **[critical]** Contrast validation incomplete (location: both documents). `ux-design-specification.md` states "Testing requirement: All color combinations validated with contrast checker before implementation" (line 1169) — it's not done. `design-system.md` lists semantic colors with no contrast verification. _Fix:_ Run WCAG AA contrast checker on all color pairs (text on background, interactive on background) in both modes. Document results in color system with "WCAG AA ✓" badges.

- **[critical]** Dark mode color values not provided (location: `design-system.md` line 369 and `ux-design-specification.md` line 1013). Both say dark mode inverts or adjusts surfaces but neither provides complete token mapping. _Fix:_ Add explicit dark-mode CSS variable values for every token. Example:
  ```css
  /* Light mode */
  --primary: hsl(222, 47%, 50%);
  /* Dark mode */
  @media (prefers-color-scheme: dark) {
    --primary: hsl(222, 47%, 60%);
  }
  ```

- **[high]** Semantic colors incomplete in `design-system.md` (line 43–49). Table shows single values with no light/dark pairs. `ux-design-specification.md` provides HSL pairs (line 986–993) for success, warning, error but only covers those three. _Fix:_ Ensure all semantic colors in both documents have light/dark HSL values.

- **[high]** Graph visualization colors missing dark mode values (location: `design-system.md` line 52–60 and `ux-design-specification.md` line 1002–1011). Entity tints and chart colors are defined only for light mode. _Fix:_ Add dark-mode-specific graph colors or explain that they auto-invert.

- **[medium]** Entity tints vague (location: `design-system.md` line 62–72). "Blue-tinted," "Green-tinted," etc. are not actual color values. _Fix:_ Replace with exact hex or HSL:
  ```
  Contact: hsl(222, 60%, 90%)  [light] | hsl(222, 40%, 15%)  [dark]
  ```

### Summary

Three critical issues prevent shipping: (1) no validated contrast ratios, (2) incomplete dark-mode mapping, (3) font stack conflict. Until these resolve, the color system cannot be guaranteed WCAG AA compliant or consistent across themes.

---

## Typography System — HIGH PRIORITY ISSUES

### Findings

- **[critical]** Font stack conflict (covered above in Color System). `design-system.md` lists custom fonts; `ux-design-specification.md` specifies system fonts. These cannot both be true. _Fix:_ Resolve and commit to one approach in both documents.

- **[high]** Type scale inconsistency (location: `design-system.md` line 109–123 vs `ux-design-specification.md` line 1049–1061). 
  - `design-system.md`: text-xs to text-4xl (0.75rem to 2.25rem), base 14px
  - `ux-design-specification.md`: text-xs to text-2xl (11px to 28px), base 15px
  - `design-system.md` line 127–130 heading hierarchy uses text-2xl (1.5rem) for h1, but text-4xl (2.25rem) is defined.
  - `ux-design-specification.md` line 1059 states base "15px (not 16px) to achieve higher information density" — contradicts design-system.md's 14px.
  _Fix:_ Unify the type scale and base size. If 15px base is correct (matches macOS system), update both documents. If 14px, update ux-design-specification.md. Reconcile heading sizes.

- **[high]** Line heights incomplete (location: `design-system.md` line 109–123). Type scale table shows line heights per size, but no guidance on when to tighten for density vs. when to loosen for accessibility. _Fix:_ Add a row to the type scale table explaining usage: "Use tight line height (1.25–1.4) for dense UI; use relaxed (1.5+) for body text."

- **[medium]** Font weight usage unclear (location: `design-system.md` line 127–130 heading hierarchy). Shows weights but doesn't explain when to use weight vs. size for emphasis. `ux-design-specification.md` line 1065–1070 clarifies ("No bold (700) in regular UI") but `design-system.md` doesn't. _Fix:_ Move weight guidance from ux-design-specification to design-system and make it canonical.

- **[medium]** Monospace font stack differs slightly (location: `design-system.md` line 107 vs `ux-design-specification.md` line 1041). Minor, but should match. _Fix:_ Align monospace fallback chain.

### Summary

Font stack conflict is critical; type scale, base size, and heading hierarchy are inconsistent. Line heights lack density guidance. Resolve before implementing components.

---

## Spacing & Sizing — CRITICAL OMISSION

### Findings

- **[critical]** Spacing scale missing from `design-system.md` (location: lines 137–162). This document mentions Border Radius and Density modes but provides no spacing token scale (4px base units, multipliers). The entire spacing scale is only in `ux-design-specification.md` (line 1084–1100). _Fix:_ Move spacing scale from ux-design-specification.md to design-system.md as canonical reference, or consolidate both into one system document.

- **[critical]** Border radius inconsistent (location: `design-system.md` line 138–146). Table uses expressions like "`--radius - 4px`" but doesn't define `--radius` base value. Actual value for `rounded-lg` is `0.625rem (10px)` — no formula shown. `ux-design-specification.md` doesn't address border radius. _Fix:_ Define `--radius` base value and show computed results clearly.

- **[high]** Density mode incomplete (location: `design-system.md` line 154–161). Table shows Comfortable vs. Compact modes with padding/gap/row height, but implementation deferred: "Requires systematic spacing token audit across all components...Rationale: User research needed to validate demand" (`ux-design-specification.md` line 636). Density feature is promised but not spec'd. _Fix:_ Either complete the density specification (all component spacing variants) or remove from design-system.md and move to roadmap.

- **[high]** Component spacing patterns scattered (location: `ux-design-specification.md` line 1128–1155 only). Contact card (compact: 12px padding, gap 8px), form inputs (36–40px height, 12px padding), buttons all specified — but only in ux-design-specification.md. design-system.md has no component spacing. _Fix:_ Move or duplicate component spacing patterns to design-system.md.

- **[medium]** Custom spacing tokens undefined (location: `design-system.md` line 150–152). Mentions `spacing-18` (4.5rem) and `spacing-88` (22rem) but no rationale or usage guidance. When should these be used vs. the scale? _Fix:_ Either remove unused tokens or explain their purpose.

### Summary

Spacing is the most fragmented area: scale, component patterns, density modes are split between documents with no integration. This will cause inconsistent spacing across components. Consolidate immediately.

---

## Components — INCOMPLETE SPECIFICATIONS

### Findings

- **[critical]** 20 shadcn/ui components listed without PersonalFlow specs (location: `design-system.md` line 167–191). Button, Input, Dialog, etc. are named and sourced but have no guidance on PersonalFlow's visual or behavioral customizations. `ux-design-specification.md` line 1782–1802 repeats the same list with minimal enhancement. Developers must guess how shadcn defaults should be adapted. _Fix:_ For each shadcn component, document in design-system.md:
  - Visual customizations (color tokens, spacing, borders)
  - PersonalFlow-specific variants (e.g., Button: Primary, Secondary, Destructive, Ghost per ux-design-specification.md line 2319)
  - Behavioral expectations (e.g., Input with entity autocomplete for company field)

- **[high]** Feature components lack behavioral specs (location: `design-system.md` line 213–228). ContactTable, CommandPalette, RecentEntitiesList listed, but no props, states, keyboard behavior, or accessibility noted. `ux-design-specification.md` provides detailed specs for CommandPalette (line 1854–1892), NetworkGraph (line 1896–1943), Timeline (line 1980–2021), etc., but these are in only one place. _Fix:_ Either move feature component specs to design-system.md or create a component library doc that consolidates both documents' specs.

- **[high]** Component animation behavior scattered (location: `design-system.md` line 316–322 vs `ux-design-specification.md` line 553–564). design-system.md lists Framer Motion wrapper components (AnimatedCard, AnimatedListItem, etc.) but doesn't spec them. ux-design-specification.md provides animation examples (Slide right + fade content, 200ms ease-out) but not mapped to components. _Fix:_ Create a unified component animation table:
  ```
  | Component | Enter | Exit | Duration | Easing |
  | ContactCard | Fade in | Fade out | 200ms | ease-out |
  ```

- **[high]** Component variants incomplete (location: `ux-design-specification.md` line 1835–1849). ContactCard shows three variants (compact/expanded/hover) but many other components show none. Button variants described in patterns (line 2319–2326) but not in component specs. _Fix:_ Document all variants for each custom component in a canonical spec table.

- **[medium]** Form components under-specified (location: `ux-design-specification.md` line 2420–2479). Inline editing patterns exist but no spec for InlineEdit component. Form validation timing (on blur / on submit / real-time) documented in patterns but not tied to component behavior. _Fix:_ Create InlineEdit, SearchInput, ConfirmDialog component specs matching the pattern documentation.

- **[medium]** Responsive component behavior missing (location: `ux-design-specification.md` line 2774–2844). Layout adaptations for window size exist (Sidebar collapsing, Graph view reflow) but not as component specs. Sidebar behavior at different widths is described in prose, not in a Sidebar component spec. _Fix:_ Document responsive behavior in component specs: "Sidebar collapses to 64px at lg breakpoint, expands to 240px at xl breakpoint."

### Summary

Component specs are split across documents with significant gaps. Developers lack a canonical reference for shadcn customizations, feature component props/behavior, animation specs, and variants. Consolidation and completion are blocking.

---

## Accessibility Integration — MEDIUM PRIORITY

### Findings

- **[high]** Focus indicator color not specified (location: `ux-design-specification.md` line 2898). States "2px ring with offset" but ring color is `--ring` token. What is the actual color value? Where is it defined? `design-system.md` doesn't mention focus at all. _Fix:_ Define focus ring color explicitly in color system (e.g., `--ring: hsl(222, 47%, 50%)` = primary color), and specify in both docs: "Focus ring: 2px solid `--ring` with 2px offset, minimum 4.5:1 contrast to background."

- **[high]** Contrast verification required but not done (location: both docs). `ux-design-specification.md` line 1169 says "Testing requirement: All color combinations validated with contrast checker before implementation." This hasn't happened. Cannot claim WCAG AA compliance without verification. _Fix:_ Run contrast audit before ship. Document results.

- **[high]** Keyboard navigation incomplete (location: `ux-design-specification.md` line 2925–2936 vs design-system.md). ux-design-specification has comprehensive keyboard table. design-system.md doesn't address keyboard at all. Implementation risk: developers won't know keyboard is required. _Fix:_ Move keyboard navigation table to design-system.md as canonical.

- **[medium]** Screen reader implementation scattered (location: `ux-design-specification.md` line 2940–2978). ARIA landmarks, live regions, custom widgets documented in prose but no component-by-component guidance. "Graph nodes navigable and described" (line 3070) but no spec for GraphNode ARIA. _Fix:_ Create ARIA spec table per component:
  ```
  | Component | Role | aria-label | aria-live | Notes |
  | GraphNode | button | Name, company, count | N/A | Keyboard: Tab cycles, Enter selects |
  ```

- **[medium]** Reduced motion implementation exists but not comprehensive (location: `ux-design-specification.md` line 3000+). CSS pattern shown. Framer Motion integration shown. But no per-component guidance on which animations respect `prefers-reduced-motion` and which don't. _Fix:_ Document reduced-motion compliance per component.

- **[low]** High contrast mode support mentioned but minimal (location: `ux-design-specification.md` line 3014–3023). CSS pattern exists but no guidance on testing or component compliance. _Fix:_ Add high-contrast testing to testing checklist and verify border visibility for all components.

### Summary

Accessibility framework is sound but incomplete. WCAG AA compliance cannot be verified without contrast audit and per-component keyboard/ARIA/motion specs. Move keyboard and screen reader guidance to design-system.md as canonical.

---

## Theme Support — HIGH PRIORITY ISSUES

### Findings

- **[critical]** Dark mode color values incomplete (location: `design-system.md` line 367–369 and `ux-design-specification.md` line 1013–1020). Both say dark mode inverts or adjusts but neither provides the actual inverted values. `ux-design-specification.md` says "true dark (not gray)...near-black backgrounds (`hsl(220, 15%, 8%)`)" but this single value doesn't define the complete dark palette. _Fix:_ Create complete dark-mode color table with HSL values for every token, tested for contrast.

- **[critical]** Light and dark color pairs not co-located (location: both documents). Light-mode colors in `design-system.md` Core Brand Colors table (line 34–41), but dark equivalents missing. Dark mode strategy explained in `ux-design-specification.md` but no table. _Fix:_ Create unified color token table with light/dark columns:
  ```
  | Token | Light | Dark | Contrast Light | Contrast Dark |
  | --primary | hsl(222, 47%, 50%) | hsl(222, 47%, 60%) | 7.8:1 | 7.2:1 |
  ```

- **[high]** System preference detection strategy mentioned but not detailed (location: `ux-design-specification.md` line 604 and line 1008). Says "System preference detection built-in" and mentions `prefers-color-scheme` but doesn't specify implementation (CSS media query, React hook, localStorage override). `design-system.md` mentions "Dark mode activated via `class="dark"` on root" but doesn't explain selector precedence (class vs. media query). _Fix:_ Document implementation strategy:
  - Default: respect system `prefers-color-scheme`
  - Override: if user sets Light/Dark in settings, apply `data-theme="light"` or `data-theme="dark"` to root
  - CSS precedence: `[data-theme]` attribute overrides media query

- **[high]** Palette system defined but incomplete (location: `design-system.md` line 357–366). Three palettes (Navy, Ocean, Slate) documented with primary/accent pairs but no full token mapping for each. What does a Slate palette look like in dark mode? No color values provided. _Fix:_ For each palette, provide full color tokens (primary, secondary, semantic, etc.) in both light and dark modes, or simplify to one canonical palette.

- **[medium]** Accessible color contrast across both modes not verified (location: both documents). Colors chosen but not tested in both light and dark modes for 4.5:1 text contrast. _Fix:_ Audit all color combinations in both modes before shipping.

### Summary

Dark mode is under-specified: no complete color values for dark mode, palette system has no full mapping, system preference implementation vague. Cannot ship without complete dark-mode palette.

---

## Completeness Checklist

| Area | Status | Notes |
|------|--------|-------|
| **Color System** | ❌ Incomplete | Light/dark values partial; contrast not verified; graph colors incomplete |
| **Typography** | ❌ Conflict | Font stack contradicts between docs; type scale base size differs; heading hierarchy unclear |
| **Spacing** | ❌ Missing | Spacing scale only in one doc; component spacing fragmented; density mode incomplete |
| **Components** | ❌ Fragmented | 20 shadcn components unlabeled; feature components split between docs; animation specs scattered; variants incomplete |
| **Accessibility** | 🟡 Partial | Framework exists; contrast audit pending; keyboard/ARIA per-component specs missing; reduced motion incomplete |
| **Theme Support** | ❌ Incomplete | Dark mode values missing; palette system incomplete; system preference strategy vague |
| **Animation** | 🟡 Partial | Strategy documented; wrapper components listed; timing/easing scattered across docs |
| **Responsive** | 🟡 Partial | Breakpoints and window size strategy defined; per-component guidance missing |
| **Icons** | ✓ Complete | Library chosen, sizing conventions documented, usage patterns clear |
| **Motion Principles** | ✓ Complete | Remotion and Framer Motion guidance documented |

---

## Critical Path to Production Readiness

**Blocking issues (must resolve before shipping):**

1. **Consolidate color system** — One table with light/dark HSL values for every token; verified 4.5:1 contrast in both modes
2. **Resolve font stack conflict** — Decide: custom fonts (with fallbacks) or system fonts only
3. **Unify type scale** — Reconcile base size (14px vs. 15px), type scale (text-4xl vs. text-2xl), heading hierarchy
4. **Complete spacing scale** — Move from ux-design-specification.md to design-system.md; specify component spacing; clarify density mode
5. **Dark mode palette** — Provide complete HSL values for dark mode, tested for contrast in both modes
6. **Component specs** — Create canonical component library documenting all 40+ custom/shadcn components with props, variants, keyboard, ARIA, animation
7. **Contrast audit** — Run WCAG AA checker on all color pairs before ship

**High-priority (should resolve before shipping):**

8. Create merged design system document or clearly designate which doc is canonical
9. Document keyboard navigation as canonical guidance (move from ux-design-specification.md to design-system.md)
10. Complete per-component animation specs (motion wrapper components, duration, easing)

**Post-MVP (can defer):**

- Density mode full implementation
- Palette system completion (Ocean, Slate)
- Storybook documentation (mentioned in ux-design-specification.md but not present)

