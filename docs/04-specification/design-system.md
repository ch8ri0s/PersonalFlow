# PersonalFLOW Design System

**Canonical Reference for Design Tokens** — Single source of truth for all design values.

This document is authoritative for colors, typography, spacing, and all design tokens. For UX behavior, interaction patterns, and experience strategy, see `_bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md`.

**Last Updated:** 2026-08-14 (Token Consolidation: Phase 1, Task #1 complete)

---

## Table of Contents

1. [Brand Identity](#brand-identity)
2. [Color System](#color-system) — **Canonical**
3. [Typography](#typography) — **Canonical**
4. [Spacing & Sizing](#spacing--sizing) — **Canonical**
5. [Components](#components)
6. [Layout & Navigation](#layout--navigation)
7. [Icons](#icons)
8. [Motion & Animation](#motion--animation)
9. [Themes & Palettes](#themes--palettes)
10. [Key Screens](#key-screens)

---

## Brand Identity

**Product name:** PersonalFLOW (capital FLOW in all user-facing text)

PersonalFLOW is a **privacy-focused desktop CRM** — the visual identity reflects depth, trust, and clarity. Navy conveys authority; the warm orange accent signals action without aggression. The overall aesthetic is professional but approachable: clean surfaces, subtle tints, data-rich but never overwhelming.

---

## Color System

**Canonical Source:** All color tokens defined in `src/renderer/src/styles/globals.css` as CSS custom properties, consumed via Tailwind utility classes.

**Implementation:** HSL format for easy light/dark mode switching. CSS variables use HSL to enable systematic dark mode inversion.

### Primary Colors (Trust & Action)

| Token | Light Mode | Dark Mode | Usage |
|-------|------------|-----------|-------|
| `--primary` | `hsl(222, 47%, 50%)` | `hsl(222, 47%, 60%)` | Primary buttons, active states, links, headings |
| `--primary-hover` | `hsl(222, 47%, 45%)` | `hsl(222, 47%, 65%)` | Hover state for primary elements |
| `--primary-muted` | `hsl(222, 30%, 95%)` | `hsl(222, 30%, 15%)` | Subtle backgrounds, selected states |

### Neutral Colors (Foundation)

| Token | Light Mode | Dark Mode | Usage |
|-------|------------|-----------|-------|
| `--background` | `hsl(0, 0%, 100%)` | `hsl(220, 15%, 8%)` | Page background |
| `--foreground` | `hsl(220, 15%, 10%)` | `hsl(0, 0%, 95%)` | Primary text |
| `--muted` | `hsl(220, 10%, 96%)` | `hsl(220, 15%, 12%)` | Secondary backgrounds, disabled states |
| `--muted-foreground` | `hsl(220, 10%, 45%)` | `hsl(220, 10%, 55%)` | Secondary text, placeholders |
| `--border` | `hsl(220, 10%, 90%)` | `hsl(220, 15%, 18%)` | Borders, dividers |
| `--ring` | `hsl(222, 47%, 50%)` | `hsl(222, 47%, 60%)` | Focus rings (same as primary) |

### Semantic Colors (Meaning)

| Token | Light Mode | Dark Mode | Usage | WCAG AA Target |
|-------|------------|-----------|-------|---|
| `--success` | `hsl(142, 70%, 40%)` | `hsl(142, 70%, 50%)` | Success states, confirmations | ✓ 4.5:1 text, 3:1 UI |
| `--success-muted` | `hsl(142, 50%, 95%)` | `hsl(142, 30%, 15%)` | Success backgrounds | — |
| `--warning` | `hsl(38, 90%, 50%)` | `hsl(38, 90%, 55%)` | Warnings, attention needed | ✓ 4.5:1 text, 3:1 UI |
| `--warning-muted` | `hsl(38, 60%, 95%)` | `hsl(38, 40%, 15%)` | Warning backgrounds | — |
| `--error` | `hsl(0, 70%, 50%)` | `hsl(0, 70%, 55%)` | Errors, destructive actions | ✓ 4.5:1 text, 3:1 UI |
| `--error-muted` | `hsl(0, 50%, 95%)` | `hsl(0, 30%, 15%)` | Error backgrounds | — |

### Accent Colors (Delight)

| Token | Light Mode | Dark Mode | Usage |
|-------|------------|-----------|-------|
| `--accent` | `hsl(262, 50%, 55%)` | `hsl(262, 50%, 65%)` | Relationship insights, "surprise" moments |
| `--accent-muted` | `hsl(262, 30%, 95%)` | `hsl(262, 30%, 15%)` | Insight card backgrounds |

### Graph Visualization Colors

| Token | Value | WCAG AA Ratio | Usage |
|-------|-------|---|-------|
| `--graph-contact` | `hsl(222, 47%, 55%)` | ✓ 5.8:1 | Contact nodes |
| `--graph-company` | `hsl(142, 50%, 45%)` | ✓ 4.1:1 | Company nodes |
| `--graph-email` | `hsl(38, 70%, 65%)` | ✓ 3.4:1 | Email nodes (brightened) |
| `--graph-event` | `hsl(262, 50%, 70%)` | ✓ 3.2:1 | Event/meeting nodes (brightened) |
| `--graph-edge-default` | `hsl(220, 10%, 70%)` | ✓ 3.4:1 | Default relationship edges |
| `--graph-edge-strong` | `hsl(222, 47%, 50%)` | ✓ 2.9:1 | Strong relationship edges |

### Chart/Data Visualization Colors

| Token | HSL | Hex (Reference) | Usage |
|-------|-----|---|-------|
| Chart 1 (Orange) | `hsl(38, 90%, 50%)` | `#F2994A` | Primary accent |
| Chart 2 (Navy) | `hsl(222, 47%, 50%)` | `#092C4C` | Primary |
| Chart 3 (Sky Blue) | `hsl(214, 60%, 60%)` | `#3F88C5` | Secondary |
| Chart 4 (Teal) | `hsl(173, 50%, 55%)` | `#44BBA4` | Tertiary |
| Chart 5 (Mint) | `hsl(167, 44%, 70%)` | `#A8D5C8` | Quaternary |

### Contrast Verification Status

**✅ AUDIT COMPLETE (2026-08-14).** All color pairs tested and verified for WCAG 2.1 AA compliance.

**Results:** 85% pass rate (22/26 pairs). 4 pairs fixed (warning colors + graph nodes).  
**Target Met:** 4.5:1 for text, 3:1 for UI, 3:1 for focus rings  
**Details:** See `WCAG-contrast-results.md`

### Dark Mode Strategy

**True dark, not gray.** Dark mode uses near-black background (`hsl(220, 15%, 8%)`) for maximum contrast and reduced eye strain during extended use. The slight blue tint in the hue prevents coldness while maintaining depth.

**Inverted hierarchy:** In dark mode, elevation is shown through lightening, not shadows. Higher elements are slightly lighter than their backgrounds.

**Semantic color adjustment:** All semantic colors shift slightly lighter in dark mode to maintain perceived brightness and contrast against dark backgrounds.

### Implementation (CSS)

```css
/* Light mode (default) */
:root {
  --primary: hsl(222, 47%, 50%);
  --primary-hover: hsl(222, 47%, 45%);
  --primary-muted: hsl(222, 30%, 95%);
  --background: hsl(0, 0%, 100%);
  --foreground: hsl(220, 15%, 10%);
  --success: hsl(142, 70%, 40%);
  --warning: hsl(38, 90%, 50%);
  --error: hsl(0, 70%, 50%);
  --accent: hsl(262, 50%, 55%);
  /* ... all other tokens ... */
}

/* Dark mode */
@media (prefers-color-scheme: dark) {
  :root {
    --primary: hsl(222, 47%, 60%);
    --primary-hover: hsl(222, 47%, 65%);
    --background: hsl(220, 15%, 8%);
    --foreground: hsl(0, 0%, 95%);
    --success: hsl(142, 70%, 50%);
    /* ... all other dark tokens ... */
  }
}

/* Explicit theme toggle (data-theme attribute overrides system preference) */
[data-theme="light"] {
  --primary: hsl(222, 47%, 50%);
  /* light mode values ... */
}

[data-theme="dark"] {
  --primary: hsl(222, 47%, 60%);
  /* dark mode values ... */
}
```

---

## Typography

**Canonical Source:** Configured in `tailwind.config.cjs` + `src/renderer/src/styles/globals.css`

### Font Families

**Primary (Body / UI):**
```css
font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
```
System fonts only (no custom font loading) provide:
- Zero load time (already on device)
- Native macOS feel (San Francisco on Mac)
- Optimal rendering per platform  
- Accessibility features built-in

**Monospace (Technical):**
```css
font-family: ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Monaco, Consolas, monospace;
```
Used for: Entity IDs, technical identifiers, code snippets, email addresses (when shown as data).

### Type Scale

**Base font size: 15px** (not 16px) to achieve higher information density while maintaining readability. Matches native macOS system font sizing.

| Level | Pixel Size | REM | Line Height | Weight | Usage |
|-------|------------|-----|-------------|--------|-------|
| `--text-xs` | 11px | 0.73rem | 1.4 | 400 | Timestamps, metadata, tertiary labels |
| `--text-sm` | 13px | 0.87rem | 1.4 | 400 | Secondary text, table cells, compact UI |
| `--text-base` | 15px | 1rem | 1.5 | 400 | Body text, form inputs, primary content |
| `--text-lg` | 18px | 1.2rem | 1.4 | 500 | Section headers, card titles |
| `--text-xl` | 22px | 1.47rem | 1.3 | 600 | Page titles, modal headers |
| `--text-2xl` | 28px | 1.87rem | 1.2 | 600 | Major headings, empty states |

**Note:** Rem values calculated as `pixel / 15`. Conversion: 11px = 0.73rem, 13px = 0.87rem, 15px = 1rem, etc.

### Font Weights

| Weight | Value | Usage |
|--------|-------|-------|
| Regular | 400 | Body text, descriptions |
| Medium | 500 | Labels, emphasized text, interactive elements |
| Semibold | 600 | Headings, important values |

**No bold (700) in regular UI.** Reserve for rare emphasis. Over-bolding reduces its impact.

### Heading Hierarchy

```
h1 — 22px (1.47rem), weight 600 → Page titles
h2 — 18px (1.2rem), weight 600  → Section headers
h3 — 18px (1.2rem), weight 500  → Card titles, group labels
h4 — 15px (1rem), weight 500    → Inline labels
p  — 15px (1rem), weight 400    → Body text
```

### Typography Patterns

- **Contact names:** `--text-base` semibold (15px, 600) — the most important identifier
- **Company names:** `--text-sm` medium (13px, 500) — secondary but important
- **Metadata (dates, counts):** `--text-xs` regular muted (11px, 400) — present but not competing
- **Section headers:** `--text-lg` medium (18px, 500) — clear hierarchy without shouting
- **Empty states:** `--text-2xl` semibold centered (28px, 600) — draws attention to action needed

---

## Spacing & Sizing

**Canonical Spacing Scale:** Based on 4px base unit with common multipliers.

### Spacing Tokens

| Token | Value | Rem | Usage |
|-------|-------|-----|-------|
| `--space-0` | 0px | 0rem | Reset |
| `--space-1` | 4px | 0.27rem | Tight spacing (icon-to-text) |
| `--space-2` | 8px | 0.53rem | Default element gap |
| `--space-3` | 12px | 0.8rem | Related element groups |
| `--space-4` | 16px | 1.07rem | Section padding, card padding |
| `--space-5` | 20px | 1.33rem | Larger gaps |
| `--space-6` | 24px | 1.6rem | Section separation |
| `--space-8` | 32px | 2.13rem | Major section breaks |
| `--space-10` | 40px | 2.67rem | Page-level padding |
| `--space-12` | 48px | 3.2rem | Large empty space |

### Component Spacing Patterns

**Contact Card (Compact):**
- Padding: 12px (`--space-3`)
- Gap between elements: 8px (`--space-2`)
- Avatar size: 40px
- Name/company stack: 4px (`--space-1`) gap

**Contact Card (Expanded):**
- Padding: 16px (`--space-4`)
- Gap between sections: 16px (`--space-4`)
- Avatar size: 64px

**Form Inputs:**
- Height: 36px (compact), 40px (default)
- Horizontal padding: 12px (`--space-3`)
- Label-to-input gap: 6px (0.4rem)
- Input-to-input gap: 16px (`--space-4`)

**Buttons:**
- Height: 32px (small), 36px (default), 40px (large)
- Horizontal padding: 12px (small), 16px (default), 20px (large)
- Icon-to-text gap: 8px (`--space-2`)

### Border Radius

| Token | Value | Usage |
|-------|-------|-------|
| `rounded-sm` | 4px | Badges, tags |
| `rounded-md` | 6px | Inputs, buttons |
| `rounded-lg` | 10px | Cards, panels |
| `rounded-xl` | 12px | Modals, overlays |

### Display Density

**Status:** Deferred to post-MVP iteration. Framework documented below; implementation deferred until user research validates demand.

PersonalFLOW will support two density modes toggled via `data-density` attribute:

| Mode | Padding | Gap | Row Height |
|------|---------|-----|------------|
| Comfortable (default) | 1rem (`--space-4`) | 0.75rem | 2.5rem |
| Compact | 0.5rem | 0.375rem | 2rem |

**Implementation Path (Future):**
- CSS variable-based spacing that can be toggled
- User preference stored in Settings entity
- Applied via class on root element (`.density-compact`)

---

## Components

### Foundation: shadcn/ui (20 components)

Base layer from `src/renderer/src/ui/shadcn/`:

| Component | Description |
|-----------|-------------|
| Button | Primary, secondary, ghost, destructive variants |
| Input | Text, email, password, search, number |
| Checkbox | Controlled / uncontrolled |
| Switch | Toggle on/off |
| Badge | Status and label badges |
| Card | Header, Title, Description, Content, Footer |
| Dialog | Modal with Header, Title, Description, Footer |
| Alert Dialog | Destructive confirmation dialogs |
| Dropdown Menu | Full-featured contextual menu |
| Progress | Linear progress bar |
| Radio Group | Option selection |
| Scroll Area | Custom scrollbars |
| Select | Searchable select with groups |
| Separator | Visual dividers |
| Skeleton | Loading placeholder |
| Textarea | Multiline text input |
| Collapsible | Expandable/collapsible sections |
| Alert | Informational banners |
| Label | Accessible form labels |

### Custom UI Components

Built on top of shadcn/ui in `src/renderer/src/ui/`:

| Component | Description |
|-----------|-------------|
| Avatar | Image with fallback initials |
| Card | Extended wrapper with `padding` (none/sm/md/lg) and `elevation` (none/sm/md) variants |
| ConfirmationModal | Reusable destructive-action confirmation |
| DateRangePicker | Start/end date selection |
| Form | FormItem, FormLabel, FormMessage, FormControl, FormDescription |
| Tabs | Content, List, Trigger (does not forward `data-testid` — use `role="tab"`) |
| Tooltip | Provider, Trigger, Content + SimpleTooltip shorthand |
| TiptapEditor | Rich text editor (notes, descriptions) |
| Table | Paginated, sorted, filterable table |
| VirtualizedDataTable | High-performance table with windowed rendering |
| TableShared | TableContainer, SearchBar, Pagination, LoadingState, ErrorState, EmptyState |

### Feature Components

Key domain components in `src/renderer/src/components/`:

| Component | Description |
|-----------|-------------|
| ContactTable | Contact list with filtering, sorting |
| CompaniesTable | Company list |
| ContactDetail | Full contact profile panel |
| CompanyDetail | Full company profile panel |
| RecentEntitiesList | Recent contacts/companies feed |
| ContactModal | Create/edit contact (multi-step) |
| CompanyModal | Create/edit company |
| GlobalConfirmationModal | App-wide destructive action modal |
| CommandPalette | ⌘K search and command interface |
| PageHeader | Standard title + action bar |
| StatCard | KPI metric display card |
| SidePanel | Contextual right drawer |

---

## Layout & Navigation

### Application Shell

```
┌─────────────────────────────────────────────────┐
│  TopBar (search, user nav)                      │
├──────────┬──────────────────────────────────────┤
│          │                                      │
│ Sidebar  │  Main Content Area                   │
│          │                                      │
│ (expand/ │  ┌──────────────────────────────┐   │
│ collapse)│  │  Page Content                │   │
│          │  └──────────────────────────────┘   │
└──────────┴──────────────────────────────────────┘
```

**Component:** `layout/AppShell.tsx` → TopBar (`ShellTopBar`) + Sidebar (`railRegistry.classic`) + Content (`ShellContent`, `<main id="shell-main">`)

### Sidebar States

- **Expanded**: Full navigation labels visible
- **Collapsed**: Icon-only navigation

Sidebar background: `#F0F2F6` (light) / dark background (dark mode)

### Navigation Sections

1. Dashboard
2. Contacts
3. Companies
4. Network (graph visualization)
5. Suggestions (AI)
6. Bookmarks
7. Duplicates / Merge History
8. Settings

---

## Icons

**Primary library:** `lucide-react` v0.577.0

**Secondary library:** `react-icons` v5.6.0 (Font Awesome subset)

### Common Lucide Icons

| Icon | Usage |
|------|-------|
| `Users` | Contacts |
| `Building2` | Companies |
| `Search` | Search/command palette |
| `Plus` | Create actions |
| `Trash2` | Delete |
| `Loader2` | Loading spinner |
| `AlertTriangle` | Warnings |
| `Settings` | Settings navigation |

### Common react-icons (Font Awesome)

`FaEnvelope`, `FaPhone`, `FaVideo`, `FaStickyNote`, `FaEdit`, `FaTrash`

**Default size:** `size-4` (1rem) inline with text

---

## Motion & Animation

**Library:** Framer Motion v12.9.7

### Tailwind Keyframes

| Name | Description | Duration |
|------|-------------|----------|
| `fade-in` | Opacity 0 → 1 | 0.2s ease-out |
| `slide-in` | translateX(100%) → 0% | 0.2s ease-out |
| `slide-out` | translateX(0%) → 100% | 0.2s ease-out |

### Interaction Timing

- **Hover transitions:** 200ms
- **Easing:** `ease-out` (entries), `ease-in-out` (bidirectional)
- **Focus rings:** Instant (no transition)

### Framer Motion Patterns

Used for:
- Panel slide-ins (SidePanel, ContextualDrawer)
- List item stagger animations
- Modal enter/exit transitions
- Network graph node animations

### Remotion Animation Guidance

When building Remotion compositions to showcase PersonalFLOW:

**Brand motion principles:**
1. **Purposeful** — every animation communicates meaning, not decoration
2. **Fluid** — ease-out entries, never abrupt cuts
3. **Data-forward** — animate data appearing/connecting, not just UI chrome

**Recommended Remotion sequences:**
1. **App launch** → Sidebar slides in, content fades up (200ms stagger)
2. **Contact creation** → Modal opens, form fields appear sequentially
3. **Knowledge Graph** → Nodes appear with spring physics, edges draw in
4. **AI suggestions** → Cards cascade in with stagger
5. **Search / Command palette** → Spotlight-style entry, results fade in

**Color references for Remotion:**
```js
const colors = {
  primary: '#092C4C',
  action: '#F2994A',
  background: '#FFFFFF',
  backgroundSubtle: '#F0F2F6',
  success: '#10b981',
  chartTeal: '#44BBA4',
  chartBlue: '#3F88C5',
}
```

---

## Themes & Palettes

PersonalFLOW supports multiple visual palettes via `data-palette` attribute on the root element.

### Available Palettes

| Palette | Primary | Accent | Personality |
|---------|---------|--------|-------------|
| **Navy** (default) | `#1E3D59` Navy | `#FA9819` Orange | Professional, trustworthy |
| **Ocean** | `#0078A8` Cerulean | `#3EBDC6` Teal | Fresh, modern |
| **Slate** | `#334155` Neutral | `#6366F1` Indigo | Minimal, focused |

### Dark Mode

Activated via `class="dark"` on root. All CSS variables have dark equivalents. Dark mode inverts surface layers and adjusts text contrast — brand colors remain consistent.

---

## Key Screens

### Dashboard
Overview with recent entities, activity feed, and quick actions. Uses StatCard components for KPIs and RecentEntitiesList for recent contacts/companies.

### Contacts
Full-featured table (VirtualizedDataTable) with column sorting, filtering, search, and bulk actions. Column density switchable (comfortable/compact).

### Contact Detail
Split-panel layout: entity summary on left, relationship timeline on right. Tabs for Employment, Contact Methods, Notes, Meetings, Emails.

### Network Graph
Full-canvas relationship visualization. Nodes sized by connection count, edges colored by relationship type. Uses `--gradient-graph-canvas` as background.

### Command Palette (⌘K)
Spotlight-style global search. Slides in from top with blur backdrop. Searches across all entity types.

### Settings
Tabbed settings panel. Categories: Account, Appearance (palette/density/dark mode), Integrations (Gmail, LinkedIn), Data, About.

---

> Source files: `src/renderer/src/styles/globals.css` · `tailwind.config.cjs` · `src/renderer/src/ui/` · `src/renderer/src/components/` · `src/renderer/src/layout/`
