# PersonalFLOW Design System

A reference for designers, developers, and animators building with or demonstrating PersonalFLOW.

---

## Table of Contents

1. [Brand Identity](#brand-identity)
2. [Color System](#color-system)
3. [Typography](#typography)
4. [Spacing & Sizing](#spacing--sizing)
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

Colors are defined as CSS custom properties in `src/renderer/src/styles/globals.css` and consumed via Tailwind utility classes.

### Core Brand Colors

| Token | Light Value | Dark Value | Usage |
|-------|------------|-----------|-------|
| `--primary` | `#092C4C` (Deep Navy) | `#E4E9EE` | Brand, interactive elements, headings |
| `--action-primary` | `#F2994A` (Warm Orange) | `#F2994A` | CTA buttons, primary actions |
| `--secondary` | `#E4E9EE` (Cool Gray) | `#1E2D3D` | Secondary surfaces, muted UI |
| `--accent` | `#D6E8F5` (Sky Tint) | `#1A3A5C` | Accent backgrounds, highlights |

### Semantic / Status Colors

| Role | Value | Usage |
|------|-------|-------|
| Success | `#10b981` | Positive states, saved confirmations |
| Warning | `#fbbf24` | Caution states |
| Destructive | `#ef4444` / `#d4183d` | Errors, delete actions |
| Info | `#2563eb` | Informational, help text |

### Data Visualization (Chart Colors)

```
Chart 1: #F2994A  — Orange
Chart 2: #092C4C  — Navy
Chart 3: #3F88C5  — Sky Blue
Chart 4: #44BBA4  — Teal
Chart 5: #A8D5C8  — Mint
```

### Entity Tints

Subtle background tints used to visually differentiate entity types in the Knowledge Graph:

| Entity | Tint |
|--------|------|
| Contact | Blue-tinted |
| Company | Green-tinted |
| Email | Indigo-tinted |
| Meeting | Amber-tinted |
| Note | Slate-tinted |

### Surface Layers

```css
--surface-default    /* Main background */
--surface-subtle     /* Muted surface, input backgrounds */
--surface-contrast   /* Card backgrounds */
--surface-tint       /* Overlay tints */
```

### Gradients

Used in hero sections, graph canvas, and atmospheric effects:

| Name | Type | Direction |
|------|------|-----------|
| `--gradient-hero` | Complex radial | Center-out |
| `--gradient-graph-canvas` | Radial ellipse | Center |
| `--gradient-atmosphere` | Linear | Diagonal (teal → blue) |
| `--gradient-ocean` | Linear | Diagonal (teal → navy) |
| `--gradient-sky` | Linear | Diagonal (navy → blue) |
| `--gradient-sidebar` | Linear | Top → bottom |

---

## Typography

**Configured in:** `tailwind.config.cjs` + `globals.css`

### Font Families

| Role | Fonts |
|------|-------|
| Body / UI (default) | Rethink Sans → Inter → system-ui |
| Display / Headings | Hedvig Letters Serif → Georgia |

### Type Scale

Base font size: `14px` (configurable via `--font-size`)

| Scale | Size | Line Height | Weight |
|-------|------|-------------|--------|
| `text-xs` | 0.75rem | 1rem | 400 |
| `text-sm` | 0.875rem | 1.25rem | 400 |
| `text-base` | 1rem | 1.5rem | 400 |
| `text-lg` | 1.125rem | 1.75rem | 500 |
| `text-xl` | 1.25rem | 1.75rem | 500 |
| `text-2xl` | 1.5rem | 2rem | 500 |
| `text-3xl` | 1.875rem | 2.25rem | 500 |
| `text-4xl` | 2.25rem | 2.5rem | 600 |

### Heading Hierarchy

```
h1 — 1.5rem, weight 500   → Page titles
h2 — 1.25rem, weight 500  → Section headers
h3 — 1.125rem, weight 500 → Card titles, group labels
h4 — 1rem, weight 500     → Inline labels
p  — 1rem, weight 400     → Body text
```

---

## Spacing & Sizing

### Border Radius

| Token | Value | Usage |
|-------|-------|-------|
| `rounded-sm` | `--radius - 4px` | Badges, tags |
| `rounded-md` | `--radius - 2px` | Inputs, buttons |
| `rounded-lg` | `0.625rem (10px)` | Cards, panels |
| `rounded-xl` | `--radius + 4px` | Modals, overlays |

### Custom Spacing

| Token | Value |
|-------|-------|
| `spacing-18` | 4.5rem |
| `spacing-88` | 22rem |

### Display Density

PersonalFLOW supports two density modes toggled via `data-density` attribute:

| Mode | Padding | Gap | Row Height |
|------|---------|-----|------------|
| Comfortable (default) | 1rem | 0.75rem | 2.5rem |
| Compact | 0.5rem | 0.375rem | 2rem |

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

**Component:** `AppLayout.tsx` → Sidebar + TopBar + Content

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
