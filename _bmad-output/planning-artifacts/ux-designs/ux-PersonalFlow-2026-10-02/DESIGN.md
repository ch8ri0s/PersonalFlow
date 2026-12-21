---
name: PersonalFLOW Shell
description: Application-shell layer of PersonalFLOW (privacy-first desktop CRM) — left navbar rail + hover flyout, top bar, command-palette pill, graph-mode sidebar parity, dark mode, and the contact-detail LinkedIn column. shadcn/Radix + Tailwind 4; this file specifies only the shell delta over the product design system.
status: final
created: 2026-10-02
updated: 2026-10-05
sources:
  - docs/04-specification/design-system.md
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md
  - src/renderer/src/styles/globals.css
colors:
  # Surfaces — values are the live globals.css truth (light / .dark)
  sidebar-bg: '#F0F2F6'
  sidebar-bg-dark: '#060E18'
  content-bg: '#FBFBFF'
  content-bg-dark: '#060E18'
  topbar-bg: '#F0F2F6'
  topbar-bg-dark: '#060E18'
  sidebar-border: '#E4E9EE'
  sidebar-border-dark: '#092C4C'
  # Navigation text
  nav-fg: '#092C4C'
  nav-fg-dark: '#E4E9EE'
  nav-fg-muted: '#2F6B9D'
  nav-fg-muted-dark: '#6BA3D6'
  # Navigation row states — accent tint (default palette: orange) composited onto the sidebar surface, pre-flattened to hex; other palettes: §Colors › Palette derivation
  nav-hover-bg: '#F0EBE8'
  nav-hover-bg-dark: '#1E1C1D'
  nav-active-bg: '#F0E6DE'
  nav-active-bg-dark: '#352A22'
  # Active-row bar (also the pressed pin / Menu button glyph) — light is the derived amber (brand orange lightness-adjusted in OKLCH, decision 2026-10-04) so the bar alone clears the 3:1 UI floor (3.31:1 on sidebar-bg, 3.01:1 on nav-active-bg); dark keeps brand orange (8.70:1 / 6.26:1)
  nav-active-bar: '#C56F13'
  nav-active-bar-dark: '#F2994A'
  # The default palette's accent (= its --action-primary); each palette's accent: §Colors › Palette derivation
  accent-orange: '#F2994A'
  accent-orange-deep: '#E07740'
  # Brand mark gradient: default-palette values; other palettes in §Colors › Palette derivation, note (5)
  brand-mark-from: '#F2994A'
  brand-mark-to: '#E07740'
  accent-orange-fg: '#092C4C'
  # Count badge (Duplicates, Re-check Queue)
  badge-bg: '#D4183D'
  badge-bg-dark: '#DC2626'
  badge-fg: '#FFFFFF'
  # Rail badge dot — light = badge-bg; dark uses a lighter red so the dot clears 3:1 on the active tint as well as the sidebar (decision 2026-10-02)
  badge-dot: '#D4183D'
  badge-dot-dark: '#F87171'
  # Background-activity status row
  status-progress: '#2563EB'
  status-progress-dark: '#60A5FA'
  status-track: '#E4E9EE'
  status-track-dark: '#122338'
  # Offline row
  offline-fg: '#92400E'
  offline-bg: '#FFFBEB'
  offline-fg-dark: '#FBBF24'
  offline-bg-dark: '#301D15'
  # Focus ring (shadcn `ring`)
  focus-ring: '#3F88C5'
  focus-ring-dark: '#3F88C5'
  # Shell tooltip (inverted, macOS-like) — pin, Menu button, top-bar buttons, first-run hint, Enrich, icon-only contact header actions, LinkedIn column close; rail nav items have no tooltip
  tooltip-bg: '#092C4C'
  tooltip-fg: '#FFFFFF'
  tooltip-bg-dark: '#E4E9EE'
  tooltip-fg-dark: '#092C4C'
  # Top-bar segmented control (Classic / Graph)
  toggle-track: '#E4E9EE'
  toggle-track-dark: '#17304A'
  toggle-thumb: '#FBFBFF'
  toggle-thumb-dark: '#1E3D59'
  # Command-palette pill — sits in the top bar, so the light fill is the brighter content tone (muted/50 would vanish on the same-tone bar)
  pill-bg: '#FBFBFF'
  pill-bg-dark: '#0C1928'
  pill-border: '#D7DCE4'
  pill-border-dark: '#092C4C'
  # Shadow base colour for the flyout (alpha applied in components.*.shadow)
  overlay-shadow: '#000000'
typography:
  # Body / UI family is the live globals.css truth (Rethink Sans). Display family (Hedvig Letters Serif) is NOT used in the shell.
  # Sizes are authored in px: the app root is 14px (`html { font-size: var(--font-size) }`, `--font-size: 14px`), so 1rem = 14px, NOT 16px.
  # Floor: no token renders below 10px. rem equivalents at the 14px root — 10px = 0.714rem, 11px = 0.786rem, 12px = 0.857rem, 14px = 1rem, 15px = 1.071rem.
  nav-label:
    fontFamily: 'Rethink Sans'
    fontSize: 14px
    fontWeight: '500'
    lineHeight: '1.25'
  nav-label-active:
    fontFamily: 'Rethink Sans'
    fontSize: 14px
    fontWeight: '700'
    lineHeight: '1.25'
  nav-section:
    fontFamily: 'Rethink Sans'
    fontSize: 10px
    fontWeight: '600'
    lineHeight: '1.2'
    letterSpacing: 0.08em
  tooltip:
    fontFamily: 'Rethink Sans'
    fontSize: 12px
    fontWeight: '500'
    lineHeight: '1.3'
  tooltip-kbd:
    fontFamily: 'Rethink Sans'
    fontSize: 11px
    fontWeight: '500'
    lineHeight: '1'
  badge:
    fontFamily: 'Rethink Sans'
    fontSize: 10px
    fontWeight: '600'
    lineHeight: '1'
  badge-flyout:
    fontFamily: 'Rethink Sans'
    fontSize: 12px
    fontWeight: '600'
    lineHeight: '1'
  status-row:
    fontFamily: 'Rethink Sans'
    fontSize: 12px
    fontWeight: '500'
    lineHeight: '1.3'
  status-row-strong:
    fontFamily: 'Rethink Sans'
    fontSize: 12px
    fontWeight: '600'
    lineHeight: '1.3'
  brand-wordmark:
    fontFamily: 'Rethink Sans'
    fontSize: 15px
    fontWeight: '800'
    lineHeight: '1'
    letterSpacing: 0.1em
  brand-wordmark-prefix:
    fontFamily: 'Rethink Sans'
    fontSize: 11px
    fontWeight: '400'
    lineHeight: '1'
  toggle-label:
    fontFamily: 'Rethink Sans'
    fontSize: 12px
    fontWeight: '500'
    lineHeight: '1'
  toggle-label-on:
    fontFamily: 'Rethink Sans'
    fontSize: 12px
    fontWeight: '600'
    lineHeight: '1'
  pill-text:
    fontFamily: 'Rethink Sans'
    fontSize: 14px
    fontWeight: '400'
    lineHeight: '1.25'
rounded:
  sm: 6px
  md: 8px
  lg: 10px
  xl: 16px
  full: 9999px
  DEFAULT: 10px
spacing:
  '1': 4px
  '2': 8px
  '3': 12px
  '4': 16px
  '5': 20px
  '6': 24px
  '8': 32px
  # Shell geometry
  shell-inset: 6px
  shell-gap: 6px
  topbar-height: 52px
  traffic-light-clearance: 80px
  rail-width: 64px
  flyout-width: 200px
  pinned-width: 264px
  edge-hotzone: 6px
  # Rail / nav rhythm
  rail-padding-x: 12px
  rail-item: 40px # row WIDTH on the rail (64 − 2×12); height is nav-item-height — one row geometry for rail and flyout
  nav-item-height: 36px
  nav-item-gap: 2px
  nav-item-padding-x: 10px
  nav-icon-gap: 10px
  section-gap: 12px
  icon-size: 16px # single icon size in every state (same DOM, icons never resize)
  # Satellites
  tooltip-offset: 10px
  badge-min-width: 18px
  badge-height: 16px
  badge-flyout-height: 20px
  badge-dot: 7px
  status-bar-height: 4px
  status-row-height: 28px
  offline-row-height: 28px
  # Top bar / content
  topbar-icon: 32px
  pill-height: 36px
  pill-max-width: 420px
  active-bar-width: 2px
  active-bar-inset-y: 7px
  # Contact detail — LinkedIn column (decisions 2026-10-04, 2026-10-05)
  linkedin-column-width: 380px
  linkedin-column-width-compact: 350px
  header-icon-only-threshold: 760px
components:
  sidebar-rail:
    width: '{spacing.rail-width}'
    background: '{colors.sidebar-bg}'
    background-dark: '{colors.sidebar-bg-dark}'
    border-right: '{colors.sidebar-border}'
    border-right-dark: '{colors.sidebar-border-dark}'
    padding-x: '{spacing.rail-padding-x}'
    radius-bottom: '{rounded.xl}'
    item-width: '{spacing.rail-item}'
    item-height: '{spacing.nav-item-height}'
    icon-size: '{spacing.icon-size}'
  sidebar-flyout:
    width: '{spacing.flyout-width}'
    pushed-width: '{spacing.pinned-width}'
    background: '{colors.sidebar-bg}'
    background-dark: '{colors.sidebar-bg-dark}'
    radius-right: '{rounded.lg}'
    shadow: '1px 0 3px rgba(0,0,0,0.04), 4px 0 16px rgba(0,0,0,0.04)'
    shadow-dark: '1px 0 4px rgba(0,0,0,0.3), 6px 0 20px rgba(0,0,0,0.25)'
    shadow-color: '{colors.overlay-shadow}'
  sidebar-pinned:
    width: '{spacing.pinned-width}'
    background: '{colors.sidebar-bg}'
    background-dark: '{colors.sidebar-bg-dark}'
    border-right: '{colors.sidebar-border}'
    border-right-dark: '{colors.sidebar-border-dark}'
    shadow: 'none'
    radius-right: '0'
  nav-item:
    height: '{spacing.nav-item-height}'
    padding-x: '{spacing.nav-item-padding-x}'
    gap: '{spacing.nav-icon-gap}'
    radius: '{rounded.lg}'
    foreground: '{colors.nav-fg}'
    foreground-dark: '{colors.nav-fg-dark}'
    icon-opacity-rest: '0.7'
    hover-background: '{colors.nav-hover-bg}'
    hover-background-dark: '{colors.nav-hover-bg-dark}'
    label: '{typography.nav-label}'
    focus-ring: '{colors.focus-ring}'
    focus-ring-dark: '{colors.focus-ring-dark}'
  nav-item-active:
    background: '{colors.nav-active-bg}'
    background-dark: '{colors.nav-active-bg-dark}'
    bar-color: '{colors.nav-active-bar}'
    bar-color-dark: '{colors.nav-active-bar-dark}'
    bar-width: '{spacing.active-bar-width}'
    bar-inset-y: '{spacing.active-bar-inset-y}'
    bar-radius: '{rounded.sm}'
    label: '{typography.nav-label-active}'
    icon-opacity: '1'
  nav-badge:
    background: '{colors.badge-bg}'
    background-dark: '{colors.badge-bg-dark}'
    foreground: '{colors.badge-fg}'
    radius: '{rounded.full}'
    min-width: '{spacing.badge-min-width}'
    height: '{spacing.badge-height}'
    height-flyout: '{spacing.badge-flyout-height}'
    text: '{typography.badge}'
    text-flyout: '{typography.badge-flyout}'
    dot-size: '{spacing.badge-dot}'
    dot-color: '{colors.badge-dot}'
    dot-color-dark: '{colors.badge-dot-dark}'
    dot-ring: '{colors.sidebar-bg}'
    dot-ring-dark: '{colors.sidebar-bg-dark}'
  nav-section-label:
    text: '{typography.nav-section}'
    foreground: '{colors.nav-fg-muted}'
    foreground-dark: '{colors.nav-fg-muted-dark}'
    padding-top: '{spacing.section-gap}'
    rail-divider: '{colors.sidebar-border}'
    rail-divider-dark: '{colors.sidebar-border-dark}'
  brand-mark:
    size: '34px'
    radius: '9px'
    gradient-start: '{colors.brand-mark-from}'
    gradient-end: '{colors.brand-mark-to}'
    glyph: '#FFFFFF'
    # glow = brand-mark-from at 35% alpha on every palette (default: rgba(242,153,74,0.35))
    glow: '0 2px 8px rgba(242,153,74,0.35)'
  brand-lockup:
    mark-size: '22px'
    mark-radius: '{rounded.sm}'
    wordmark: '{typography.brand-wordmark}'
    wordmark-color: '{colors.accent-orange}'
    prefix: '{typography.brand-wordmark-prefix}'
    prefix-color: '{colors.nav-fg}'
    prefix-color-dark: '{colors.nav-fg-dark}'
    prefix-opacity: '0.5'
  activity-status-row:
    height: '{spacing.status-row-height}'
    text: '{typography.status-row}'
    text-strong: '{typography.status-row-strong}'
    foreground: '{colors.nav-fg-muted}'
    foreground-dark: '{colors.nav-fg-muted-dark}'
    strong-foreground: '{colors.nav-fg}'
    strong-foreground-dark: '{colors.nav-fg-dark}'
    dot: '{colors.status-progress}'
    dot-dark: '{colors.status-progress-dark}'
    # Marks differ by shape (NFR-A5, decision 2026-10-05 evening): running = filled dot, failed = dot + "!" glyph, finished = hollow ring
    dot-size: '8px'
    dot-failed: '{colors.badge-dot}'
    dot-failed-dark: '{colors.badge-dot-dark}'
    dot-failed-glyph: '{colors.badge-fg}'
    dot-failed-glyph-dark: '{colors.sidebar-bg-dark}'
    ring-finished: '{colors.nav-fg-muted}'
    ring-finished-dark: '{colors.nav-fg-muted-dark}'
    ring-finished-stroke: '1.5px'
    bar-height: '{spacing.status-bar-height}'
    bar-fill: '{colors.status-progress}'
    bar-fill-dark: '{colors.status-progress-dark}'
    bar-track: '{colors.status-track}'
    bar-track-dark: '{colors.status-track-dark}'
    hover-background: '{colors.nav-hover-bg}'
    hover-background-dark: '{colors.nav-hover-bg-dark}'
  activity-popover:
    anchor: '{components.activity-status-row}'
    background: '{colors.content-bg}'
    background-dark: '{colors.content-bg-dark}'
    border: '{colors.sidebar-border}'
    border-dark: '{colors.sidebar-border-dark}'
    radius: '{rounded.lg}'
    width: '320px'
    max-cards: '5'
    link-foreground: '{colors.nav-fg-muted}'
    link-foreground-dark: '{colors.nav-fg-muted-dark}'
  offline-row:
    height: '{spacing.offline-row-height}'
    text: '{typography.status-row}'
    foreground: '{colors.offline-fg}'
    foreground-dark: '{colors.offline-fg-dark}'
    background: '{colors.offline-bg}'
    background-dark: '{colors.offline-bg-dark}'
    radius: '{rounded.md}'
  sidebar-pin:
    size: '26px'
    radius: '{rounded.sm}'
    foreground: '{colors.nav-fg-muted}'
    foreground-dark: '{colors.nav-fg-muted-dark}'
    foreground-pressed: '{colors.nav-active-bar}'
    foreground-pressed-dark: '{colors.nav-active-bar-dark}'
    background-pressed: '{colors.nav-active-bg}'
    background-pressed-dark: '{colors.nav-active-bg-dark}'
    hover-background: '{colors.nav-hover-bg}'
    hover-background-dark: '{colors.nav-hover-bg-dark}'
  topbar-menu-button:
    base: 'topbar-icon-button'
    size: '{spacing.topbar-icon}'
    radius: '{rounded.md}'
    icon-size: '{spacing.icon-size}'
    foreground: '{colors.nav-fg-muted}'
    foreground-dark: '{colors.nav-fg-muted-dark}'
    foreground-pressed: '{colors.nav-active-bar}'
    foreground-pressed-dark: '{colors.nav-active-bar-dark}'
    background-pressed: '{colors.nav-active-bg}'
    background-pressed-dark: '{colors.nav-active-bg-dark}'
    disabled-opacity: '0.5'
  topbar:
    height: '{spacing.topbar-height}'
    background: '{colors.topbar-bg}'
    background-dark: '{colors.topbar-bg-dark}'
    menu-offset-left: '{spacing.traffic-light-clearance}'
  topbar-icon-button:
    size: '{spacing.topbar-icon}'
    radius: '{rounded.md}'
    icon-size: '{spacing.icon-size}'
    foreground: '{colors.nav-fg-muted}'
    foreground-dark: '{colors.nav-fg-muted-dark}'
    hover-foreground: '{colors.nav-fg}'
    hover-foreground-dark: '{colors.nav-fg-dark}'
    hover-background: '{colors.nav-hover-bg}'
    hover-background-dark: '{colors.nav-hover-bg-dark}'
  view-mode-toggle:
    track: '{colors.toggle-track}'
    track-dark: '{colors.toggle-track-dark}'
    track-radius: '{rounded.lg}'
    thumb: '{colors.toggle-thumb}'
    thumb-dark: '{colors.toggle-thumb-dark}'
    thumb-radius: '{rounded.md}'
    label: '{typography.toggle-label}'
    foreground-on: '{colors.nav-fg}'
    foreground-on-dark: '{colors.nav-fg-dark}'
    foreground-off: '{colors.nav-fg-muted}'
    foreground-off-dark: '{colors.nav-fg-muted-dark}'
  command-pill:
    placement: 'topbar, left of view-mode-toggle'
    app-region: 'no-drag'
    height: '{spacing.pill-height}'
    max-width: '{spacing.pill-max-width}'
    radius: '{rounded.md}'
    background: '{colors.pill-bg}'
    background-dark: '{colors.pill-bg-dark}'
    border: '{colors.pill-border}'
    border-dark: '{colors.pill-border-dark}'
    text: '{typography.pill-text}'
    foreground: '{colors.nav-fg-muted}'
    foreground-dark: '{colors.nav-fg-muted-dark}'
    kbd-text: '{typography.tooltip-kbd}'
  tooltip:
    background: '{colors.tooltip-bg}'
    background-dark: '{colors.tooltip-bg-dark}'
    foreground: '{colors.tooltip-fg}'
    foreground-dark: '{colors.tooltip-fg-dark}'
    text: '{typography.tooltip}'
    kbd: '{typography.tooltip-kbd}'
    radius: '{rounded.sm}'
    offset: '{spacing.tooltip-offset}'
  graph-rail:
    rail: '{components.sidebar-rail}'
    flyout: '{components.sidebar-flyout}'
    pinned: '{components.sidebar-pinned}'
    item: '{components.nav-item}'
    item-active: '{components.nav-item-active}'
    stats-tile-background: '{colors.status-track}'
    stats-tile-background-dark: '{colors.status-track-dark}'
    stats-numeral: '{colors.nav-fg}'
    stats-numeral-dark: '{colors.accent-orange}'
  skip-link:
    background: '{colors.tooltip-bg}'
    background-dark: '{colors.tooltip-bg-dark}'
    text: '{colors.tooltip-fg}'
    text-dark: '{colors.tooltip-fg-dark}'
    radius: '{rounded.sm}'
    typography: '{typography.tooltip}'
    # placement (decision 2026-10-05 evening): clears the macOS traffic lights; 8px on Windows/Linux
    offset-top: '8px'
    offset-left-macos: '{spacing.traffic-light-clearance}'
    offset-left: '8px'
    app-region: 'no-drag'
  contact-enrich-button:
    # inherited: shadcn Button variant="outline" size="sm", like the other contact header actions
    icon-only-below: '{spacing.header-icon-only-threshold}'
  linkedin-column:
    width: '{spacing.linkedin-column-width}'
    width-compact: '{spacing.linkedin-column-width-compact}'
    background: '{colors.content-bg}'
    background-dark: '{colors.content-bg-dark}'
    shadow: 'none'
    # border-left: 1px shadcn border (inherited); width transition 180ms ease-out like the push transition
---

# PersonalFLOW Shell — Design Spine

> Scope: this round covers the application shell only — left navbar (rail + flyout + pin), top bar, command-palette pill placement, graph-mode sidebar parity, dark-mode pass, plus the contact-detail LinkedIn column and its Enrich button (decisions 2026-10-04 and 2026-10-05). The rest of contact detail, AI chat panel content and page surfaces are out of scope. Behaviour lives in `EXPERIENCE.md`; this file is how the shell looks.
>
> How to read this file: the frontmatter is the machine-read token truth; every curly-brace token path in the prose (e.g. `{colors.sidebar-bg}`) resolves to a frontmatter key; behaviour, accessibility semantics and state transitions live in `EXPERIENCE.md`, which also fixes the shell vocabulary (rail, flyout, expanded panel; states `rail` / `hover-expanded` / `pinned`) restated at the top of §Components.
>
> Inheritance: brand, full colour system, type ramp and spacing scale come from `docs/04-specification/design-system.md`; when that doc and `src/renderer/src/styles/globals.css` disagree, globals.css is the token truth (e.g. body font is Rethink Sans, sidebar is `#F0F2F6`, dark sidebar equals dark background). Anything not decided in `.memlog.md` is tagged `[ASSUMPTION]`.

## Brand & Style

PersonalFLOW is a privacy-first desktop CRM; navy carries trust and depth; one warm orange says "act here". The shell must get out of the way of that: it is the frame around contacts, companies and the graph, not a surface with its own personality.

The shell's posture is **calm and macOS-native-feeling**. The window is an inset rounded container (`{spacing.shell-inset}` inset, `{rounded.xl}` corners) sitting on the sidebar tone, so the sidebar, top bar and window chrome read as one continuous piece of material and the content area is the brighter card inside it. The traffic lights stay where macOS puts them; the top bar is a drag region. Nothing in the shell animates for show — the only motion is the push transition (the sidebar's and the LinkedIn column's width), a tooltip fade, the activity popover's open and close (shadcn fade and zoom), the view-mode thumb slide and the flyout labels' fade during the push.

**One accent per palette.** The shell accent is the palette's action colour, `--action-primary` — orange in `default` and `navy`, teal in `ocean`, indigo in `slate` (Rule A, decision 2026-10-04; derivation: §Colors › Palette derivation). In the shell it appears in exactly the same three places on every palette: the 2px active-row bar plus its tinted row, the pressed state of the pin control / Menu button, and the brand mark gradient (accent → a derived deeper stop, decision 2026-10-05: §Colors › Palette derivation, note (5)). The "FLOW" wordmark stays brand orange on every palette. Where the raw accent would fall below the 3:1 indicator floor, the bar and the pressed pin use `{colors.nav-active-bar}` — the accent lightness-adjusted until it clears 3:1 (in `default` light the amber `#C56F13`; contrast: §Colors › `nav-active-bar`); `default` dark uses brand orange unchanged. The accent is never a fill behind text in navigation (the previous solid orange active pill is retired by decision), never a hover colour on the top bar, and never used for status, progress or offline (status is blue, errors/badges are red, offline is amber). One exception: the dark graph-stats numerals stay `accent-orange` on every palette (decision 2026-10-05).

Density is "tool, not dashboard": `{spacing.nav-item-height}` rows (rail and flyout alike — one geometry, one DOM), `{spacing.icon-size}` icons, `{typography.nav-section}` section labels, `{spacing.nav-item-gap}` gaps. The rail is always 64px and never moves; the flyout slides out beside the icons the user was already looking at (Linear / Arc lineage, Direction 3 in [directions-left-navbar.html](./mockups/directions-left-navbar.html)).

## Colors

All shell colours are flattened to hex per mode so that contrast can be verified without `color-mix`. Ratios below are computed against the listed pairs; targets are WCAG 2.1 AA — 4.5:1 for text, 3:1 for UI components and state indicators. **Hex values are for the `default` palette only**; the other palettes follow §Colors › Palette derivation (Rule A), and the binding to CSS custom properties is in §Colors › Implementation binding.

| Token                                         | Light                  | Dark                   | Story                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------------------------------------- | ---------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sidebar-bg` / `topbar-bg`                    | `#F0F2F6`              | `#060E18`              | The shell material. In dark mode it is identical to `content-bg`, so the shell/content boundary is carried by `sidebar-border-dark` and the inset container radius rather than tone.                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `content-bg` / `content-bg-dark`              | `#FBFBFF`              | `#060E18`              | The brighter card the pages live on. Not a shell token to restyle; listed so the pill and flyout can be composited against it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `sidebar-border`                              | `#E4E9EE`              | `#092C4C`              | Hairline between rail and content, and the dividers that replace section labels on the rail. 1.09:1 against the light sidebar — deliberately sub-perceptual in light, structural in dark.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `nav-fg`                                      | `#092C4C`              | `#E4E9EE`              | Label and icon colour. 12.69:1 on `sidebar-bg` light, 15.86:1 dark. Icons sit at 70% opacity at rest and 100% when active (opacity on the icon glyph only, never on the label).                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `nav-fg-muted`                                | `#2F6B9D`              | `#6BA3D6`              | Section labels, status-row secondary text, the rest colour of the pin and top-bar icons, and the finished-activity ring. 5.05:1 light / 7.23:1 dark on the sidebar — passes text AA, so 10px section labels stay readable. As the ring (non-text, target ≥ 3:1, floored like §Colors › Palette derivation (2)): **5.04:1 on `sidebar-bg`, 4.78:1 on `nav-hover-bg`** light; **7.22:1 / 6.32:1** dark (decision 2026-10-05, evening).                                                                                                                                                                                            |
| `nav-hover-bg`                                | `#F0EBE8`              | `#1E1C1D`              | 8% (light) / 10% (dark) of the palette accent (`--action-primary`; orange in `default`) over the sidebar, pre-flattened — in `default` this equals the live `--sidebar-accent`, but the shell derives it from `--action-primary` on every palette (§Colors › Palette derivation). `nav-fg` on it: 12.03:1.                                                                                                                                                                                                                                                                                                                      |
| `nav-active-bg`                               | `#F0E6DE`              | `#352A22`              | 14% (light) / 20% (dark) of the palette accent (orange in `default`) over the sidebar. `nav-fg` on it: 11.57:1 light, 11.42:1 dark. The 14/20% strength (recorded by the Rule A decision, 2026-10-04) follows the chosen mock's `--tint2` rather than the 8% hover tint, so a hovered active row still reads as active.                                                                                                                                                                                                                                                                                                         |
| `nav-active-bar`                              | `#C56F13`              | `#F2994A`              | The 2px bar on the active row — the one indicator that must clear 3:1 on its own, because on the rail there is no bold label. Light uses the derived amber (decision 2026-10-04): brand orange lightness-adjusted in OKLCH by the smallest step that clears 3:1 on both backgrounds — **3.31:1 on `sidebar-bg`, 3.01:1 on `nav-active-bg`** (the same rule every palette follows, §Colors › Palette derivation). Dark keeps brand orange: 8.70:1 on the dark sidebar, 6.26:1 on `nav-active-bg-dark`. The tinted row, bold label (flyout/pinned) and `aria-current` still accompany it.                                         |
| `nav-active-bar` as pressed pin / Menu button | `#C56F13` on `#F0E6DE` | `#F2994A` on `#352A22` | Pressed (pinned) treatment of the pin control and the Menu button: filled glyph in `nav-active-bar` on a `nav-active-bg` square — 3.01:1 light, 6.26:1 dark — so the pressed state is perceivable without colour (filled vs outline glyph + `aria-pressed` + the "Unpin" name).                                                                                                                                                                                                                                                                                                                                                 |
| `nav-fg` on `status-track` (graph stats)      | `#092C4C` on `#E4E9EE` | `#F2994A` on `#122338` | Graph-rail Network-stats numerals: light uses `nav-fg` (11.64:1) — the live orange numerals are 1.82:1 on the light tile and are replaced; dark keeps `accent-orange` (7.13:1).                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `accent-orange` / `accent-orange-deep`        | `#F2994A` / `#E07740`  | same                   | Brand mark gradient (135°), the dark-mode active bar / pressed pin (via `nav-active-bar-dark`) and the dark graph-stats numerals. `{colors.accent-orange-fg}` (`#092C4C`) is the only text ever placed on orange (brand glyph is white on the gradient). The wordmark "FLOW" in `accent-orange` is **1.99:1 on the light sidebar**: it is a logotype, purely decorative — rendered `aria-hidden` inside the `role="img"` lockup whose accessible name "PersonalFLOW" is carried by the parent — and exempt under SC 1.4.3.                                                                                                      |
| `badge-bg`                                    | `#D4183D`              | `#DC2626`              | Count badges — the live `--destructive` per mode (the mock's `#E5484D` gives only 3.91:1 with white text and is not used). White text: 5.25:1 light, 4.82:1 dark. The rail dot has its own token (`badge-dot`, next row).                                                                                                                                                                                                                                                                                                                                                                                                       |
| `badge-dot`                                   | `#D4183D`              | `#F87171`              | Rail badge dot and the status row's "failed" dot. Light = `badge-bg` (4.68:1 on `sidebar-bg`, 4.27:1 on `nav-active-bg`). Dark uses a lighter red (decision 2026-10-02): **7.00:1 on `sidebar-bg-dark`, 5.04:1 on `nav-active-bg-dark`** — the dark `badge-bg` `#DC2626` would be 2.89:1 on the active row (see EXPERIENCE.md › Key Flows › Flow 1, step 4). Ring = the row's own background. The failed status dot's "!" is white (`badge-fg`) in light, 5.25:1 on the dot, and `sidebar-bg-dark` `#060E18` in dark, 7.00:1 on `#F87171` (white would be 2.76:1, under the 3:1 shape-cue floor; decision 2026-10-05, evening). |
| `status-progress`                             | `#2563EB`              | `#60A5FA`              | Background-activity dot and progress fill. Blue so it never competes with the orange accent. 4.61:1 light; dark uses info-400 for 7.62:1 (info-600 would be 3.75:1 — passes UI, fails as text if the percentage ever inherits it).                                                                                                                                                                                                                                                                                                                                                                                              |
| `status-track`                                | `#E4E9EE`              | `#122338`              | Progress-bar track; tonal only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `offline-fg` / `offline-bg`                   | `#92400E` / `#FFFBEB`  | `#FBBF24` / `#301D15`  | Amber means "degraded, not broken". Light text is warning-800 (≈6.9:1) because the live warning-600 on warning-50 is 3.07:1 and fails text AA. Dark: 11.61:1 on the sidebar.                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `focus-ring`                                  | `#3F88C5`              | `#3F88C5`              | shadcn `ring`. 3.38:1 light / 5.11:1 dark on the sidebar — passes the 3:1 UI floor; always drawn as a 2px ring with 2px offset so it never merges with the active tint.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `tooltip-bg` / `tooltip-fg`                   | `#092C4C` / `#FFFFFF`  | `#E4E9EE` / `#092C4C`  | Inverted tooltip for shell controls (pin, Menu button, top-bar icon buttons, first-run hint, icon-only contact header actions, the LinkedIn column's close button), 14.23:1 light / 11.64:1 dark. `[ASSUMPTION]` this departs from the live `TooltipContent` (surface-coloured, no shadow), which would be invisible on a same-tone sidebar/top bar; it is a variant, not a global change.                                                                                                                                                                                                                                      |
| `toggle-track` / `toggle-thumb`               | `#E4E9EE` / `#FBFBFF`  | `#17304A` / `#1E3D59`  | Classic / Graph segmented control; the live values, listed so the top bar is fully specified here. The thumb is 1.18:1 on the track and is not relied upon for SC 1.4.11: the checked segment is carried by `aria-checked`, `{typography.toggle-label-on}` (600 vs 500) and `nav-fg` vs `nav-fg-muted`.                                                                                                                                                                                                                                                                                                                         |
| `pill-bg` / `pill-border`                     | `#FBFBFF` / `#D7DCE4`  | `#0C1928` / `#092C4C`  | Command-palette pill. It sits in the top bar (decision 2026-10-02), so the light fill is `content-bg` — a brighter input on the shell tone, like the toggle thumb — rather than `muted/50`, which is one step from `topbar-bg` and would vanish. Dark keeps one step above `topbar-bg-dark`. The boundary (1.09:1 fill, 1.23:1 border light) is not relied upon for SC 1.4.11; the control is identified by its Search icon, placeholder text and kbd chip. `[ASSUMPTION]` fill choice follows from the placement decision, not a stated colour choice.                                                                         |

**Implementation binding** (architecture AD-114). Every shell colour token is one **new** CSS custom property, `--shell-` plus the token name (for example `--shell-nav-active-bar`), defined in `globals.css` for every palette and mode — `:root`, `.dark` and every `[data-palette]` / `.dark[data-palette]` block — so the four user-selectable palettes (`PalettePicker`: `default` / `navy` / `ocean` / `slate` × light / dark) keep working. The dark value overrides the same name; there are no `-dark` suffixed properties.

- **Two definition forms, both inside `globals.css`.** Surface and text tokens are _defined_ as a reference to the palette's own variable — for example `--shell-sidebar-bg: var(--sidebar)`, `--shell-focus-ring: var(--ring)`. That is a definition in `globals.css`, not reuse in components. Accent-derived and fixed tokens are defined as the recorded hex per palette and mode. The per-token rule is in §Colors › Palette derivation.
- **Components reference only `--shell-*`**, through Tailwind utilities mapped with `@theme inline` (`--color-shell-` plus the token name). No shell component reads a palette variable (`--sidebar*`, `--destructive`, `--ring`, `--action-primary`, …) or a raw `--shell-*` property directly, and nothing is written as a hex literal, a `dark:` hex override or an arbitrary-value class (the live `ViewModeToggle` `dark:bg-[#17304A]` is the anti-pattern).
- The top-bar icon-button open state (AI chat panel open) keeps the product's blue accent pair, unchanged from the live app; it is not a shell token.
- Contrast for all four palettes in both modes is fixed by the tables in §Colors › Palette derivation; the Story 87.1 contrast test asserts them.

Dark mode uses **separate tokens** for every surface and text colour above. Nothing in dark mode is produced by lowering the opacity of a light value — the only shared values are the two `accent-orange*` hexes (the "FLOW" wordmark, and the brand mark on `default`) and the `default` palette's focus ring `#3F88C5`; on the other palettes the focus ring is the palette's own `--ring`, which differs by mode (§Colors › Palette derivation). `nav-active-bar` is deliberately _not_ shared: `#C56F13` light / `#F2994A` dark.

### Palette derivation (Rule A, decision 2026-10-04)

One rule produces every shell colour on every palette: **the shell accent is the palette's `--action-primary`** (orange in `default` and `navy`, teal in `ocean`, indigo in `slate`); surfaces and text come from the palette's own variables. Rule B (brand orange on every palette) was rejected: it clashes with the teal and indigo buttons. Comparison mock: `.working/palette-shell-options.html`.

**(1) Per-token rule.** "Accent" = the palette's `--action-primary` in that mode. Tints are `color-mix(in oklab, accent p%, transparent)` over `sidebar-bg`, flattened as an sRGB alpha-over and recorded as hex. "Adjusted" = OKLCH lightness only, in 0.001 steps (darker in light mode, lighter in dark mode; chroma reduced only to stay inside sRGB), the smallest step whose rounded hex reaches ≥ 3:1 on **both** `sidebar-bg` and `nav-active-bg`; a colour that already passes is used unchanged.

| Token                                                                       | `--shell-<token>` defined as                         | Notes                                                                                                                                                                                                                                 |
| --------------------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sidebar-bg`, `topbar-bg`                                                   | `var(--sidebar)`                                     |                                                                                                                                                                                                                                       |
| `content-bg`                                                                | `var(--background)`                                  |                                                                                                                                                                                                                                       |
| `sidebar-border`                                                            | `var(--sidebar-border)`                              |                                                                                                                                                                                                                                       |
| `nav-fg`                                                                    | `var(--sidebar-foreground)`                          |                                                                                                                                                                                                                                       |
| `nav-fg-muted`                                                              | `var(--muted-foreground)`                            |                                                                                                                                                                                                                                       |
| `focus-ring`                                                                | `var(--ring)`                                        | Ocean light `--ring` is raised in the palette itself — note (3).                                                                                                                                                                      |
| `badge-bg`                                                                  | `var(--destructive)`                                 | `badge-fg` is `#FFFFFF` on every palette (5.25:1 light / 4.82:1 dark).                                                                                                                                                                |
| `tooltip-bg` / `tooltip-fg`                                                 | `var(--foreground)` / `var(--background)` (inverted) | `default` keeps its recorded `tooltip-fg` (`#FFFFFF` light / `#092C4C` dark, 14.23:1 / 11.64:1); the reference form would give `#FBFBFF` / `#060E18`. Lowest ratio of the reference form on the other palettes: 4.89:1 (ocean light). |
| `nav-hover-bg`                                                              | recorded hex                                         | accent at 8% (light) / 10% (dark) over `sidebar-bg`.                                                                                                                                                                                  |
| `nav-active-bg`                                                             | recorded hex                                         | accent at 14% (light) / 20% (dark) over `sidebar-bg`.                                                                                                                                                                                 |
| `nav-active-bar` (also the pressed pin / Menu button glyph)                 | recorded hex                                         | accent, adjusted.                                                                                                                                                                                                                     |
| `badge-dot`                                                                 | recorded hex                                         | `--destructive`, adjusted. **Exception:** `default` dark keeps `#F87171` (decision 2026-10-02; the rule would give `#E02B29`).                                                                                                        |
| `status-progress`, `status-track`, `offline-fg`, `offline-bg`               | DESIGN hex per mode, on every palette                | They pass everywhere: lowest `status-progress` on `sidebar-bg` 4.28:1 (navy light), `offline-fg` on `offline-bg` 6.83:1, offline rail dot on `sidebar-bg` 5.87:1 (navy light).                                                        |
| `accent-orange`, `accent-orange-deep`, `accent-orange-fg`, `overlay-shadow` | DESIGN hex, palette-invariant                        | The "FLOW" wordmark stays brand orange on every palette; the brand mark uses `accent-orange` → `accent-orange-deep` on `default` only; the dark graph-stats numerals stay `accent-orange` on every palette (decision 2026-10-05).     |
| brand-mark gradient stops                                                   | recorded hex per palette × mode                      | Accent → derived deeper stop on every non-`default` palette — note (5) (decision 2026-10-05).                                                                                                                                         |
| `toggle-track`, `toggle-thumb`, `pill-bg`, `pill-border`                    | DESIGN hex per mode, on every palette                | Not covered by the Rule A decision `[ASSUMPTION]`; none is a load-bearing contrast pair (thumb and pill boundaries are not relied upon for SC 1.4.11).                                                                                |

**(2) Computed accent-derived values.** WCAG 2.1 ratios, floored to 2 decimals (the §Colors token table above rounds half-up for descriptive pairs, but every pair it shares with this section — `nav-active-bar`, `badge-dot`, white on `badge-bg` — and the finished-activity ring carry the same floored value in both places, decision 2026-10-05, evening; tests assert each pair is at least its target, never an exact value). The pressed pin / Menu button glyph equals `nav-active-bar` on `nav-active-bg`. "Lowest" is the lowest of the four indicator pairs (`nav-active-bar` and `badge-dot`, each on `sidebar-bg` and on `nav-active-bg`).

| Palette · mode  | Accent    | `nav-hover-bg` | `nav-active-bg` | `nav-active-bar` (= pressed pin) — on sidebar / on active | `badge-dot` — on sidebar / on active          | Lowest               |
| --------------- | --------- | -------------- | --------------- | --------------------------------------------------------- | --------------------------------------------- | -------------------- |
| default · light | `#F2994A` | `#F0EBE8`      | `#F0E6DE`       | `#C56F13` (adjusted) — 3.31 / 3.01                        | `#D4183D` — 4.68 / 4.27                       | 3.01 (bar on active) |
| default · dark  | `#F2994A` | `#1E1C1D`      | `#352A22`       | `#F2994A` — 8.70 / 6.26                                   | `#F87171` (decision 2026-10-02) — 7.00 / 5.04 | 5.04 (dot on active) |
| navy · light    | `#FA9819` | `#E8E3DF`      | `#E9DFD2`       | `#B96D00` (adjusted) — 3.31 / 3.03                        | `#D4183D` — 4.35 / 3.99                       | 3.03 (bar on active) |
| navy · dark     | `#E88A0F` | `#27282B`      | `#3C3328`       | `#E88A0F` — 6.51 / 4.75                                   | `#EA3732` (adjusted) — 4.10 / 3.00            | 3.00 (dot on active) |
| ocean · light   | `#288086` | `#E0EEF2`      | `#D4E7EB`       | `#288086` — 4.31 / 3.63                                   | `#D4183D` — 4.88 / 4.10                       | 3.63 (bar on active) |
| ocean · dark    | `#3EBDC6` | `#0D343F`      | `#13434E`       | `#3EBDC6` — 7.05 / 4.79                                   | `#F6453E` (adjusted) — 4.43 / 3.00            | 3.00 (dot on active) |
| slate · light   | `#5E61F1` | `#E5E9F8`      | `#DCE0F8`       | `#5E61F1` — 4.30 / 3.60                                   | `#D4183D` — 4.79 / 4.01                       | 3.60 (bar on active) |
| slate · dark    | `#818CF8` | `#28334E`      | `#323D61`       | `#818CF8` — 4.90 / 3.56                                   | `#F8463F` (adjusted) — 4.13 / 3.00            | 3.00 (dot on active) |

Text on the tints passes on every palette: `nav-fg` on `nav-hover-bg` ≥ 5.94:1 and on `nav-active-bg` ≥ 5.52:1 (both lowest on ocean light).

**(3) Ocean light `--ring` is raised in the palette itself** (decision 2026-10-04, app-wide, lands with Story 87.1). The live `#3EBDC6` is 2.09:1 on the ocean sidebar `#F0F8FB` and fails the 3:1 focus floor before any shell rule applies. The `[data-palette="ocean"]` light `--ring` becomes **`#009EA7`** — the same OKLCH-lightness method, the smallest darkening (ΔL −0.097) that reaches ≥ 3:1 on both the ocean `--sidebar` and `--background`: **3.02:1 on `#F0F8FB`, 3.22:1 on `#FEFEFE`**. This fixes focus visibility across the whole app on that palette, not only in the shell; `--shell-focus-ring` still references `var(--ring)`. Ocean dark keeps `#3EBDC6` (7.05:1). With the fix, the lowest `focus-ring` on `sidebar-bg` across palettes is 3.02:1 (ocean light), then 3.27:1 (slate dark).

**(4) The live `--sidebar-accent` is not used by the shell.** In `ocean` and `slate` it is seeded from the `--ring` colours (light: `#3EBDC6` and `#6366F1`, while `--action-primary` is `#288086` and `#5E61F1`), not from `--action-primary`. The shell's hover and active tints derive from `--action-primary` on every palette (table 2); `--sidebar-accent` stays as it is for any non-shell consumer.

**(5) Brand mark gradient per palette** (decision 2026-10-05). The mark follows the palette accent like the rest of the shell accent. Its 135° gradient runs from the accent to a deeper stop derived the same way on every palette: OKLCH lightness lowered by 0.0809 (the step from `#F2994A` to `#E07740`), hue and chroma kept (chroma reduced only to stay inside sRGB). `default` keeps the shipped brand pair, which also shifts hue slightly. Tokens `{colors.brand-mark-from}` / `{colors.brand-mark-to}` hold the `default` values; each palette defines `--shell-brand-mark-from` / `--shell-brand-mark-to` in `globals.css` (AD-114). The glow is the from-stop at 35% alpha on every palette (decision 2026-10-05). The white glyph is a non-text brand mark, named by `role="img"` and not needed to understand content, so SC 1.4.11 does not bind; its lowest white-on-stop ratio is 2.19:1 (navy light).

| Palette · mode           | From (accent) | To (derived)                   |
| ------------------------ | ------------- | ------------------------------ |
| default · light and dark | `#F2994A`     | `#E07740` (shipped brand pair) |
| navy · light             | `#FA9819`     | `#D98100`                      |
| navy · dark              | `#E88A0F`     | `#C77403`                      |
| ocean · light            | `#288086`     | `#03686E`                      |
| ocean · dark             | `#3EBDC6`     | `#11A3AC`                      |
| slate · light            | `#5E61F1`     | `#4A46D5`                      |
| slate · dark             | `#818CF8`     | `#6A73DC`                      |

## Typography

The shell uses one family, Rethink Sans (globals.css truth), in seven roles. The serif display family exists in the product and is not used anywhere in the shell.

| Role             | Token                                                                                   | Where                                                                                                                                                                                   |
| ---------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nav label        | `{typography.nav-label}` / `{typography.nav-label-active}`                              | Flyout and pinned rows. Rest 500, active 700 — weight is part of the active state.                                                                                                      |
| Section label    | `{typography.nav-section}`                                                              | VIEWS · SMART LISTS · LIBRARY, uppercase, 0.08em tracking. Collapses to a divider on the rail.                                                                                          |
| Tooltip          | `{typography.tooltip}` + `{typography.tooltip-kbd}`                                     | Pin, Menu button, top-bar button, Enrich, icon-only contact header action and LinkedIn column close tooltips, and the first-run hint; the kbd part is the shortcut hint at 70% opacity. |
| Badge            | `{typography.badge}` (rail) / `{typography.badge-flyout}`                               | Count badges. Tabular digits; "99+" cap.                                                                                                                                                |
| Status / offline | `{typography.status-row}` / `{typography.status-row-strong}`                            | "2 running" is strong, "41%" is regular.                                                                                                                                                |
| Brand wordmark   | `{typography.brand-wordmark}` + `{typography.brand-wordmark-prefix}`                    | "Personal" (prefix, 50% opacity) over "FLOW" (orange, 800).                                                                                                                             |
| Toggle / pill    | `{typography.toggle-label}` / `{typography.toggle-label-on}` / `{typography.pill-text}` | Top-bar segmented control (off 500, on 600 — weight is a non-colour cue for the checked segment); "Search or create…" pill text.                                                        |

The app root is **14px** (`html { font-size: var(--font-size) }`, `--font-size: 14px`), so shell sizes are authored in px — 1rem is 14px here, not 16px, and an implementer must not re-author these tokens in rem without recomputing against 14 (10px = 0.714rem, 12px = 0.857rem, 14px = 1rem). The floor is **10px**: no token may render below it; only `nav-section`, `badge` (rail) and `tooltip-kbd` / `brand-wordmark-prefix` sit below 12px. No shell text is all-caps except the section labels.

## Layout & Spacing

Spacing scale is the 4px product scale (`{spacing.1}` · `{spacing.2}` · `{spacing.3}` · `{spacing.4}` · `{spacing.5}` · `{spacing.6}` · `{spacing.8}`); inside the shell, `{spacing.nav-icon-gap}` (10px) is the gap between icon and label and `{spacing.section-gap}` (12px) the space above each section label. The shell adds named geometry tokens so that the push transition is computable.

| Token                               | Value | Rule                                                                                                                                                                                                                                                                                      |
| ----------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `{spacing.shell-inset}`             | 6px   | Window edge → inset rounded container, all four sides.                                                                                                                                                                                                                                    |
| `{spacing.shell-gap}`               | 6px   | Gap between sidebar column and content column (and AI chat panel when open).                                                                                                                                                                                                              |
| `{spacing.topbar-height}`           | 52px  | Full-width, above sidebar + content. Drag region.                                                                                                                                                                                                                                         |
| `{spacing.traffic-light-clearance}` | 80px  | Left offset of the Menu button so it clears macOS traffic lights.                                                                                                                                                                                                                         |
| `{spacing.rail-width}`              | 64px  | The in-flow width of the sidebar in `rail` state; icons are centred in `{spacing.rail-item}`-wide × `{spacing.nav-item-height}` rows (invariant: §Components).                                                                                                                            |
| `{spacing.flyout-width}`            | 200px | The flyout revealed beside the rail. Rail + flyout = `{spacing.pinned-width}`.                                                                                                                                                                                                            |
| `{spacing.pinned-width}`            | 264px | In-flow width in `hover-expanded` and `pinned` states. Content column is pushed to `window − inset×2 − 264 − gap`.                                                                                                                                                                        |
| `{spacing.edge-hotzone}`            | 6px   | Invisible strip on the window's left edge that also triggers hover-expand (see EXPERIENCE.md).                                                                                                                                                                                            |
| `{spacing.nav-item-height}`         | 36px  | Flyout/pinned rows (`h-9`, matches live `--sidebar-item-height`). The live `spacious` density variant (44px, never visibly applied) is **retired** by decision (2026-10-02): one density, 36px.                                                                                           |
| `{spacing.pill-max-width}`          | 420px | Command pill in the top bar, immediately left of the view-mode toggle; it shrinks before the toggle does. Drag-region opt-out (`WebkitAppRegion: no-drag`).                                                                                                                               |
| `{spacing.rail-item}`               | 40px  | Rail row width (64 − 2 × `{spacing.rail-padding-x}`); height is `{spacing.nav-item-height}`, the same row as the flyout. The pointer hit area is the full 64px rail width (the 12px padding belongs to the target); hit-target minimums are owned by EXPERIENCE.md › Accessibility Floor. |
| `{spacing.nav-item-gap}`            | 2px   | Vertical gap between rows.                                                                                                                                                                                                                                                                |
| `{spacing.section-gap}`             | 12px  | Space above each section label.                                                                                                                                                                                                                                                           |

**The push transition.** Expanding changes the sidebar's in-flow width from `{spacing.rail-width}` to `{spacing.pinned-width}` and the content column reflows by 200px; the sidebar is the only element whose width transitions (timing and reflow rules: EXPERIENCE.md › Interaction Primitives › Push transition). In `hover-expanded` the flyout carries elevation (below); in `pinned` it does not.

**Column order** (left → right): sidebar · content · optional contextual drawer · optional AI chat panel. The top bar spans all columns.

Below 1024px the sidebar is forced to `rail`; hover-expand still pushes (no overlay fallback — decision 2026-10-02) and the pin is unavailable. Breakpoints and the no-op rules: EXPERIENCE.md › Responsive & Platform.

Key-screen reference: [key-screen-app-shell.html](./mockups/key-screen-app-shell.html) — seven frames: rail idle → the push transition (animated), hover-expanded, pinned, graph parity, dark, narrow 1000px, keyboard/reduced-motion. The spines win on any conflict with the mock.

## Elevation & Depth

The shell is flat by default: sidebar, top bar and content are distinguished by tone (light) or by hairline + inset radius (dark). Elevation is used for exactly one thing — telling the user "this panel is temporary".

| Surface                                                                                         | Light shadow                                                                                | Dark shadow                                              | When                                                                                   |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Flyout (`hover-expanded`)                                                                       | `1px 0 3px rgba(0,0,0,0.04), 4px 0 16px rgba(0,0,0,0.04)`                                   | `1px 0 4px rgba(0,0,0,0.3), 6px 0 20px rgba(0,0,0,0.25)` | Only while hover-expanded. Values are the live `SIDEBAR_SHADOW_LIGHT/DARK` constants.  |
| Sidebar (`rail`, `pinned`)                                                                      | none                                                                                        | none                                                     | Pinned is in-flow furniture, not a popover; the shadow is removed on pin.              |
| Shell tooltip (pin / Menu button / top bar / first-run hint / contact header / LinkedIn column) | none                                                                                        | none                                                     | Inverted fill carries it.                                                              |
| Segmented-control thumb                                                                         | `0 1px 2px rgba(9,44,76,0.12)`                                                              | `0 1px 2px rgba(0,0,0,0.4)`                              | Always (it is the live `shadow-sm`).                                                   |
| Command pill                                                                                    | none at rest; `0 1px 2px rgba(9,44,76,0.06)` on hover `[ASSUMPTION]`                        | none                                                     | Hover affordance only.                                                                 |
| Activity popover                                                                                | shadcn `shadow-md`                                                                          | same                                                     | While open; anchored to the status row, opens to the right. Product `shadow-md` token. |
| Brand mark                                                                                      | `0 2px 8px` in `{colors.brand-mark-from}` at 35% alpha (`default`: `rgba(242,153,74,0.35)`) | same                                                     | Always — the one decorative glow, on the brand only.                                   |

The shadow colour is pure black (`{colors.overlay-shadow}`) at low alpha, not navy — navy-tinted shadows read as colour on the light sidebar. The flyout's right edge gets `{rounded.lg}` on its top-right and bottom-right corners while elevated; the radius goes to 0 when pinned so the panel joins the top bar.

## Shapes

| Radius           | Value | Used for                                                                                                                                   |
| ---------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `{rounded.sm}`   | 6px   | Tooltip, active bar end-caps, pin control, Menu button pressed square, brand-lockup small mark, kbd chips.                                 |
| `{rounded.md}`   | 8px   | Top-bar icon buttons, segmented-control thumb, command pill, offline row.                                                                  |
| `{rounded.lg}`   | 10px  | Nav rows (flyout/pinned), rail items, segmented-control track, flyout right edge (§Elevation & Depth). = `--radius` = `{rounded.DEFAULT}`. |
| `{rounded.xl}`   | 16px  | Inset shell container; sidebar bottom corners (`rounded-b-2xl`).                                                                           |
| `{rounded.full}` | pill  | Count badge, rail badge dot, status dot, progress bar.                                                                                     |

Rows are 10px-rounded rather than 6px because they sit on a tinted sidebar and need to read as soft "chips" rather than table cells; the 2px active bar has `{rounded.sm}` end-caps so it never reads as a border artefact. Nothing in the shell is a sharp rectangle except the top bar.

## Components

Every component below exists in both modes; "dark" values are the `-dark` tokens. States listed: rest · hover · active · focus-visible · disabled.

**Vocabulary.** The **rail** is the 64px icon column, always present. The **flyout** is the 200px label panel that opens beside it. The **expanded panel** is rail + flyout at `{spacing.pinned-width}` (264px) — the sidebar's shape in the `hover-expanded` and `pinned` states; the third state is `rail`. To **hover-expand** is to enter `hover-expanded` by pointer or keyboard focus; **the push transition** is the width animation that moves content when the panel opens or closes. The **LinkedIn column** is the contact-detail right column opened by "Enrich" (`linkedin-column`).

**Shell-wide invariant — one geometry, one DOM.** The rail never changes width; in `hover-expanded` and `pinned` the same rail is the left 64px of the expanded panel, every row keeps the same `{spacing.rail-item}` × `{spacing.nav-item-height}` geometry, and icons never shift, scale or re-centre. The flyout and the pinned panel are the same DOM with labels toggled visible.

Index: sidebar-rail · sidebar-flyout · sidebar-pinned · nav-item · nav-item-active · nav-badge · nav-section-label · brand-mark · brand-lockup · activity-status-row · activity-popover · offline-row · sidebar-pin · topbar-menu-button · topbar · topbar-icon-button · view-mode-toggle · command-pill · tooltip · graph-rail (parity) · contact-enrich-button · linkedin-column · skip-link.

### sidebar-rail

Anatomy: brand mark (34px) at top, VIEWS items, divider, SMART LISTS items, divider, LIBRARY items, flexible spacer, status row (dot only), offline row (dot only), Settings. Width `{spacing.rail-width}`, horizontal padding `{spacing.rail-padding-x}`, bottom corners `{rounded.xl}`.

- Rail item: `{spacing.rail-item}` wide × `{spacing.nav-item-height}` tall (the shell-wide invariant above), icon `{spacing.icon-size}` centred; `{components.nav-item}` colours. Section labels collapse visually to a 1px `{colors.sidebar-border}` divider with 4px vertical margin; the label text stays in the DOM as `sr-only` so the group keeps its name in every state.
- **Dot-collapse rule:** any item with a count badge shows a `{spacing.badge-dot}` `{colors.badge-dot}` dot 6px from the right edge and 7px from the top, with a 1.5px ring in the row's own background (`{colors.sidebar-bg}` at rest, `{colors.nav-active-bg}` when the item is active) so the dot stays legible over the icon. The number is never shown on the rail. The dot disappears the moment the flyout opens (the full badge takes over). Contrast: §Colors › `badge-dot`.
- **Rail-content error** (decision 2026-10-05, evening; behaviour: EXPERIENCE.md › State Patterns › Rail content fails to load): the area between the brand mark and the footer shows a RotateCw "Retry" row and, in Graph mode, a "Back to Classic" row, both in `{components.nav-item}` geometry (icon only on the rail); in the expanded panel the message in `{typography.status-row}` / `{colors.nav-fg-muted}` sits above them. No new tokens.

### sidebar-flyout

The flyout: the right 200px of the expanded panel. Background `{colors.sidebar-bg}`; shadow and right-corner radius per §Elevation & Depth. Contents: brand lockup wordmark + pin control in the header row (40px), section labels, row labels, count badges, status-row text and progress bar, offline label, Settings label. Labels fade and slide in (opacity 0→1, translateX −8px→0) over the push transition. Its `pinned` form is `sidebar-pinned`.

### sidebar-pinned

The expanded panel in the `pinned` state: in-flow at `{spacing.pinned-width}`, `{colors.sidebar-bg}` fill, 1px `{colors.sidebar-border}` right edge, no shadow, right radius 0 so it joins the top bar. Identical contents to `sidebar-flyout`; the pin control shows its pressed state. Pinning only removes elevation; it never moves anything.

### nav-item

| State         | Background              | Foreground / icon                      | Extra                                                               |
| ------------- | ----------------------- | -------------------------------------- | ------------------------------------------------------------------- |
| rest          | transparent             | `{colors.nav-fg}`, icon 70% opacity    | label `{typography.nav-label}`                                      |
| hover         | `{colors.nav-hover-bg}` | `{colors.nav-fg}`, icon 100%           | 200ms colour transition                                             |
| active        | see nav-item-active     |                                        |                                                                     |
| focus-visible | as rest/hover           | as rest/hover                          | 2px `{colors.focus-ring}` ring, 2px offset, inside the row's radius |
| disabled      | transparent             | `{colors.nav-fg-muted}` at 50% opacity | Not used today; reserved for feature-flagged items `[ASSUMPTION]`   |

Geometry: height `{spacing.nav-item-height}`, radius `{rounded.lg}`, padding-x `{spacing.nav-item-padding-x}`, icon `{spacing.icon-size}`, icon→label gap `{spacing.nav-icon-gap}`, label truncates with ellipsis, badge pinned right.

### nav-item-active

Row background `{colors.nav-active-bg}`; a `{spacing.active-bar-width}` × (row height − 2 × `{spacing.active-bar-inset-y}`) bar in `{colors.nav-active-bar}` flush to the row's left edge, `{rounded.sm}` end-caps; label switches to `{typography.nav-label-active}`; icon 100% opacity. Hover on an active row does not change its background (the active tint is stronger than hover). The bar is the ≥3:1 non-text indicator in both modes (contrast: §Colors › `nav-active-bar`). On the rail the same row carries tint + left bar + full-opacity icon; bold does not exist there, which is exactly why the bar must pass on its own.

### nav-badge

Pill, `{colors.badge-bg}` / `{colors.badge-fg}`, `{rounded.full}`. Rail: min-width `{spacing.badge-min-width}`, height `{spacing.badge-height}`, `{typography.badge}` — but on the rail the count is replaced by the `{colors.badge-dot}` dot (dot-collapse rule: see sidebar-rail; contrast: §Colors › `badge-dot`). Flyout/pinned: height `{spacing.badge-flyout-height}`, `{typography.badge-flyout}`, right-aligned in the row. Cap: counts above 99 render as `99+`. Zero hides the badge entirely (no empty pill).

### nav-section-label

`{typography.nav-section}` in `{colors.nav-fg-muted}`, uppercase, padding-top `{spacing.section-gap}`, left-aligned to the label column. On the rail it collapses visually to a 1px divider (`{colors.sidebar-border}`, `aria-hidden`) — the label text is not rendered at 0px font; it becomes `sr-only` and stays in the DOM so the `<ul aria-labelledby>` keeps its name in every state.

### brand-mark

34px square, 9px radius, 135° gradient `{colors.brand-mark-from}` → `{colors.brand-mark-to}` (`default` values; the other palettes per §Colors › Palette derivation, note (5)), white symbol glyph 22px, glow shadow. Top of the rail, centred, 12px top margin. Non-interactive (`role="img"`).

### brand-lockup

Appears in the flyout header: 22px mark (`{rounded.sm}`, same gradient, 14px glyph) + two-line wordmark "Personal" (`{typography.brand-wordmark-prefix}`, 50% `{colors.nav-fg}`) over "FLOW" (`{typography.brand-wordmark}`, `{colors.accent-orange}`). The pin control sits at the far right of the same 40px header row. The 22px mark is hidden on the rail (the 34px mark is the rail's).

### activity-status-row

Replaces the sidebar activity card. One row, `{spacing.status-row-height}`: `{colors.status-progress}` 8px dot · "N running" (`{typography.status-row-strong}`, `{colors.nav-fg}`) · "NN%" right-aligned (`{typography.status-row}`, `{colors.nav-fg-muted}`); beneath it a `{spacing.status-bar-height}` bar, track `{colors.status-track}`, fill `{colors.status-progress}`, `{rounded.full}`. On the rail only the mark remains, centred. Hover `{colors.nav-hover-bg}` (a plain button that opens `activity-popover`; **not** a live region — semantics in EXPERIENCE.md › Component Patterns › activity-status-row). The three marks differ by **shape**, not colour alone (NFR-A5, decision 2026-10-05, evening), on the row and on the rail, all 8px:

| State    | Mark (row and rail)                                                                                                                                                                                                                                                                               | Strong text  | Bar                                                |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | -------------------------------------------------- |
| running  | Filled dot, `{colors.status-progress}` (dark `{colors.status-progress-dark}`) — as today                                                                                                                                                                                                          | "N running"  | Running progress                                   |
| failed   | Filled dot, `{colors.badge-dot}` (dark `{colors.badge-dot-dark}`), with a "!" glyph centred: `{colors.badge-fg}` white in light, `{colors.sidebar-bg-dark}` in dark (decision 2026-10-05, evening: white on `#F87171` is 2.76:1, under the 3:1 shape-cue floor) (contrast: §Colors › `badge-dot`) | "1 failed"   | Running progress if anything still runs, else none |
| finished | Hollow ring, `{colors.nav-fg-muted}` (dark `{colors.nav-fg-muted-dark}`), 1.5px stroke `[ASSUMPTION]`, transparent centre — target ≥ 3:1 against the sidebar: 5.04:1 on `sidebar-bg`, 4.78:1 on the `nav-hover-bg` row hover; dark 7.22:1 / 6.32:1 (floored)                                      | "N finished" | None                                               |

The finished row stays a visible, focusable mark on the rail: the ring is drawn there and the row remains a button. Empty state: no mark, "No background activity" in `{colors.nav-fg-muted}`, no bar — hidden entirely on the rail. Which card statuses map to which state: EXPERIENCE.md › Component Patterns › activity-status-row.

### activity-popover

Anchored to the status row and opens **to the right** of the sidebar in every state, its bottom edge aligned to the row's bottom. Surface — `{colors.content-bg}` fill, 1px `{colors.sidebar-border}`, `{rounded.lg}`, 320px wide, shadcn `shadow-md`; up to five activity cards (existing card styling, unchanged) and a "View all activity" text link (`activity.viewAll`; `{colors.nav-fg-muted}`, hover `{colors.nav-fg}`) in the footer. No dedicated route behind it (decision 2026-10-02). Dark: `{colors.content-bg-dark}` / `{colors.sidebar-border-dark}`. Placement rules, card actions, focus and the implementation constraint: `EXPERIENCE.md › Component Patterns › activity-popover`. Reference: [extras-activity-popover-first-run-winlinux.html](./mockups/extras-activity-popover-first-run-winlinux.html) frame A (its upward placement is superseded).

### offline-row

`{spacing.offline-row-height}` row, `{rounded.md}`, `{colors.offline-bg}` fill, `{colors.offline-fg}` text + WifiOff 14px icon. Rail: an 8px `{colors.offline-fg}` dot, no fill. Absent entirely when online (no placeholder space). Purely visual (`aria-hidden`) — the announcement comes from the sidebar's always-mounted status region (EXPERIENCE › Shell status region).

### sidebar-pin

26px square icon button in the flyout header, `{rounded.sm}`. Rest `{colors.nav-fg-muted}`; hover `{colors.nav-hover-bg}` + `{colors.nav-fg}`; **pressed (pinned)**: filled pin glyph on the tinted square — the treatment owned by §Colors › `nav-active-bar` as pressed pin / Menu button; focus-visible 2px `{colors.focus-ring}` ring; whenever it is `aria-disabled` (below 1024px, or while the LinkedIn column holds the rail) the disabled look is 50% opacity. Only visible while the panel is expanded (`hover-expanded` or `pinned`) — hidden with `visibility: hidden` on the rail (never removed, so the tab order is stable). Names, `aria-pressed`, tooltip and the pin-unavailable rule: `EXPERIENCE.md › Component Patterns › sidebar-pin`.

### topbar-menu-button

The pin's twin in the top bar, at left `{spacing.traffic-light-clearance}` (macOS) or 16px (Windows/Linux). Visually a `topbar-icon-button` (32px, `{rounded.md}`, 16px PanelLeft icon, rest `{colors.nav-fg-muted}`, hover `{colors.nav-hover-bg}` + `{colors.nav-fg}`); while the sidebar is pinned it takes the **same pressed treatment as the pin** (§Colors › `nav-active-bar` as pressed pin / Menu button); whenever it is `aria-disabled` (below 1024px, or while the LinkedIn column holds the rail) the disabled look is 50% opacity. Names, tooltip and the pin-unavailable rule: `EXPERIENCE.md › Component Patterns › topbar-menu-button`.

### topbar

`{spacing.topbar-height}` tall, `{colors.topbar-bg}`, full width above all columns; a drag region on macOS only (Windows/Linux use the native frame — no drag region, no window controls in the bar). Zones: `topbar-menu-button` at left `{spacing.traffic-light-clearance}` on macOS (clears traffic lights) / 16px on Windows/Linux; centred cluster = `command-pill` (both modes, decision 2026-10-03) immediately left of `view-mode-toggle`, 8px gap; right cluster of `topbar-icon-button`s — theme, notifications, AI chat panel toggle — with 4px gaps and 16px right padding. No border-bottom in light (tone does it) `[ASSUMPTION]`; 1px `{colors.sidebar-border-dark}` border-bottom in dark.

### topbar-icon-button

`{spacing.topbar-icon}` square, `{rounded.md}`, icon `{spacing.icon-size}`. Rest `{colors.nav-fg-muted}`; hover `{colors.nav-hover-bg}` + `{colors.nav-fg}`; pressed/open state (AI chat panel open) uses the product's blue accent pair, unchanged from the live app; focus-visible 2px `{colors.focus-ring}`. Each has a Radix tooltip and `aria-label`.

### view-mode-toggle

Segmented control, track `{colors.toggle-track}` `{rounded.lg}` with 2px padding; sliding thumb `{colors.toggle-thumb}` `{rounded.md}` with the thumb shadow; two segments "Classic" / "Graph" with 14px icon; on-segment `{typography.toggle-label-on}` (600) in `{colors.nav-fg}` with `aria-checked="true"`, off-segment `{typography.toggle-label}` (500) in `{colors.nav-fg-muted}` (hover → `{colors.nav-fg}`) — weight is the non-colour cue, the 1.18:1 thumb is not relied upon. In Graph mode the checked Graph segment **is** the location indicator (rule owned by EXPERIENCE.md › Component Patterns › nav-item-active). Thumb slides 200ms ease-out; under reduced motion it jumps (no slide).

### command-pill

Lives **in the top bar**, immediately left of `view-mode-toggle` (decision 2026-10-02; the content-column trigger is removed). Rendered in Classic and Graph mode (decision 2026-10-03), opening the same palette in both. `WebkitAppRegion: no-drag` (see topbar). `{spacing.pill-height}` tall, max-width `{spacing.pill-max-width}` (420px), `{rounded.md}`, 1px `{colors.pill-border}`, `{colors.pill-bg}` fill; Search icon 14px · "Search or create…" (`{typography.pill-text}`, `{colors.nav-fg-muted}`) · kbd chip "⌘K" / "Ctrl+K" (`{typography.tooltip-kbd}`, 1px `{colors.pill-border}`, `{colors.topbar-bg}` / `{colors.topbar-bg-dark}` fill). Hover: text → `{colors.nav-fg}`, fill → `{colors.toggle-track}`; focus-visible 2px `{colors.focus-ring}`.

### tooltip

Shell tooltip variant (`variant="inverted"` on `ui/Tooltip.tsx`): `{colors.tooltip-bg}` fill, `{colors.tooltip-fg}` text, `{rounded.sm}`, padding 4px 8px, `{typography.tooltip}`; optional trailing kbd in `{typography.tooltip-kbd}` at 70% opacity. Used by the pin (to the right, `{spacing.tooltip-offset}`); the Menu button and top-bar icon buttons (below); the icon-only contact header actions (below) and the LinkedIn column's close button (to the left, so it never opens over the native profile view); the first-run hint (to the right of the rail's first item); and the graph view-mode descriptions (to the right of the row, only while the panel is `pinned` or `hover-expanded`). **Not used to name rail nav items** — their label appears on hover/focus, so a naming tooltip would never get to show (rule owned by EXPERIENCE.md › Component Patterns › tooltip). Fades 120ms; no scale animation (keeps the first-run hint steady beside the rail); no fade under reduced motion. Dark mode inverts to `{colors.tooltip-bg-dark}` / `{colors.tooltip-fg-dark}`.

### graph-rail (parity)

Graph mode reuses `sidebar-rail`, `sidebar-flyout`, `sidebar-pin`, `nav-item`, `nav-item-active`, `brand-mark`, `brand-lockup` and the **same footer** (activity status row, offline row, Settings) with identical tokens. Two visual differences: (1) the graph rail has **no Network item and no classic nav groups** — its rail items are the two graph view modes (Work Relationships / Tag Linked — the live `graphMode.sidebar.*` key values, title case) styled as nav-items whose checked state uses the `nav-item-active` treatment (replacing the live `action-primary/20` square); the Duplicates badge/dot is absent (no Duplicates item), the status dot and offline dot remain. (2) The two view-mode descriptions are not rendered as visible rows — the rows stay `{spacing.nav-item-height}` — but as `sr-only` text plus a `{components.tooltip}` to the right of the row while the panel is `pinned` or `hover-expanded` (decision 2026-10-02; this is the one tooltip on a nav row, and it describes rather than names). Stats tiles: the Network-stats card appears in the flyout only, as two `{colors.status-track}` tiles with `{colors.nav-fg}` numerals in light and `{colors.accent-orange}` in dark (contrast: §Colors › graph stats row). Location indicator, `aria-*`, the one-`AppShell` constraint and the canvas resize rule: `EXPERIENCE.md › Component Patterns › graph-rail`.

### contact-enrich-button

In the contact header's action row, with the existing actions: shadcn `Button` `variant="outline"` `size="sm"` like Add tag and its neighbours — LinkedIn icon + visible label "Enrich" (`linkedinTab.column.open`). While the column is open (`aria-expanded="true"`) it shows the shadcn accent background (`bg-accent`), no new colour. When the contact-details pane (the content column minus the LinkedIn column) is narrower than `{spacing.header-icon-only-threshold}` every header action, Enrich included, renders icon-only at the same height (decision 2026-10-05), each with its `aria-label` and the shell tooltip below.

### linkedin-column

In-flow right-hand column of `/contacts/:id`: `{spacing.linkedin-column-width}` wide (`{spacing.linkedin-column-width-compact}` below 1400px), full content height, `{colors.content-bg}` fill, separated from the contact details by a 1px shadcn `border` on its left edge; no shadow, no radius (it is page furniture like the pinned sidebar, not a popover). Header row: title "LinkedIn" (`linkedinTab.column.title`) in the contact card title style, and a ghost icon close button (`X`, `size="sm"`) at the right end, its tooltip opening to the left. Offline, the profile area shows the offline message in `{colors.nav-fg-muted}` on `{colors.content-bg}` `[ASSUMPTION]`. Decision mock (option 1): [contact-enrich-options.html](./mockups/contact-enrich-options.html); spines win on conflict. The body hosts the former LinkedIn tab content unchanged; while the suggestions review is shown it fills the body in place of the native profile view. Width animates over 180ms ease-out like the push transition, instant under reduced motion (decision 2026-10-05). `[ASSUMPTION]` Header row height and padding match the contact card header; no other new tokens.

### skip-link

"Skip to content" (`shell.skipToContent`), the window's first focusable element: hidden (`sr-only`) until focused, then shown over the top bar, top 8px; left `{spacing.traffic-light-clearance}` (80px) on macOS so it clears the traffic lights, 8px on Windows/Linux (decision 2026-10-05, evening); `-webkit-app-region: no-drag` so it stays clickable inside the macOS drag region. Inverted tooltip colours (`{colors.tooltip-bg}` / `{colors.tooltip-fg}`, 14.23:1 light, §Colors › `tooltip-bg`), `{rounded.sm}`, padding 4px 8px, `{typography.tooltip}`, focus-visible 2px `{colors.focus-ring}`. It overlays the top bar and never shifts layout.

## Do's and Don'ts

| Do                                                                                                                                                                                                                                                 | Don't                                                                                                                                |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Mark the active nav row with the tinted row + 2px accent bar + bold label (three cues, one state).                                                                                                                                                 | Use a solid orange pill (or any solid fill) behind an active nav label.                                                              |
| Give every icon-only control an accessible name (`aria-label`), and a visible tooltip when no label ever appears on hover/focus (pin, Menu button, top-bar buttons). Rail nav items reveal their label on hover/focus and carry `aria-label` only. | Rely on `title=`, or add per-item tooltips to rail nav items (the 150ms flyout and focus-expand always pre-empt them).               |
| Use the separate `-dark` tokens for every surface, text and badge colour.                                                                                                                                                                          | Produce dark-mode colours by lowering the opacity of light values, or reuse the light active tint in dark.                           |
| Keep the rail at exactly `{spacing.rail-width}`; grow the panel to the right only.                                                                                                                                                                 | Shift, scale or re-centre rail icons when the flyout opens.                                                                          |
| Elevate the flyout only while it is hover-expanded; drop the shadow and radius when pinned.                                                                                                                                                        | Leave a popover shadow on a pinned sidebar, or add shadows to the rail or top bar.                                                   |
| Collapse count badges to a `{colors.badge-dot}` dot on the rail (ring = the row's own background); show the number in the flyout; cap at `99+`.                                                                                                    | Show numerals on the 64px rail, or an empty pill at zero.                                                                            |
| Keep the palette's one accent (its action colour — orange in `default` and `navy`) to the same three places: the active bar/tint, the pressed pin / Menu button and the brand mark.                                                                | Use the accent as a fill behind nav text, or for hover, status, progress, offline or any top-bar state.                              |
| Draw focus as a 2px `{colors.focus-ring}` ring with 2px offset.                                                                                                                                                                                    | Replace the focus ring with the hover tint, or clip it with `overflow:hidden` on the rail.                                           |
| Transition only the sidebar's and the LinkedIn column's width (180ms ease-out), tooltip opacity and the activity popover's open/close (shadcn fade and zoom).                                                                                      | Animate content-column layout, icon positions, or anything under `prefers-reduced-motion`.                                           |
| Keep section labels at 10px/600/0.08em uppercase — the one all-caps role in the shell.                                                                                                                                                             | Add more uppercase roles, or render any shell token below the 10px floor (the root is 14px — never assume 16px when converting rem). |
