---
name: PersonalFLOW Onboarding and Setup
description: First-run onboarding and setup screens of PersonalFLOW (privacy-first desktop CRM). Same colours and type as the app shell, with a more generous two-pane first-run layout; this file specifies only the delta over the 2026-10-02 shell spine and the product design system.
status: draft
created: 2026-11-26
updated: 2026-12-07
sources:
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-11-25/prd.md
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-11-25/addendum.md
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-10-02/DESIGN.md
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-09-08/prd.md
  - docs/04-specification/design-system.md
  - ./mockups/directions-onboarding.html
  - ./.working/graph-colour-proposal.md
  - ./mockups/key-step2-assistant.html
  - ./mockups/key-local-ai-summary.html
colors:
  # Only the values these components use. Names match the shell spine where the value is the same; everything else is inherited by reference.
  # Dark rule: a token `x` resolves to `x-dark` in dark mode when that twin exists; a token with no twin keeps its value in dark.
  content-bg: '#FBFBFF'
  content-bg-dark: '#060E18'
  nav-fg: '#092C4C'
  nav-fg-dark: '#E4E9EE'
  nav-fg-muted: '#2F6B9D'
  nav-fg-muted-dark: '#6BA3D6'
  accent-orange: '#F2994A'
  accent-orange-fg: '#092C4C'
  nav-active-bar: '#C56F13'
  nav-active-bar-dark: '#F2994A'
  status-track: '#E4E9EE'
  status-track-dark: '#122338'
  # Row and dialog border: app `--border` (rgba(9,44,76,.15)) flattened on content-bg; same value as the shell's pill-border
  pill-border: '#D7DCE4'
  pill-border-dark: '#092C4C'
  focus-ring: '#3F88C5' # same in dark
  offline-fg: '#92400E'
  offline-bg: '#FFFBEB'
  offline-fg-dark: '#FBBF24'
  offline-bg-dark: '#301D15'
  badge-bg: '#D4183D'
  badge-dot-dark: '#F87171'
  # Failed status colour: aliases of badge-bg (light) and badge-dot-dark (dark), so the dark rule resolves
  failed-fg: '#D4183D'
  failed-fg-dark: '#F87171'
  # New in this file (app tokens `--card`, `--accent`, `--color-success-*`, `--chart-3/4`, `--gradient-hero` end stops)
  card: '#FBFBFF'
  card-dark: '#0B1A2B'
  icon-tile-bg: '#D6E8F5'
  icon-tile-bg-dark: '#122338'
  success-fg: '#15803D'
  success-bg: '#DCFCE7'
  success-fg-dark: '#4ADE80'
  success-bg-dark: '#0B2A1A'
  hero-from: '#C6DFF0'
  hero-to: '#FBFBFF'
  hero-from-dark: '#122338'
  hero-to-dark: '#060E18'
  hero-mid: '#EAF2FB' # the gradient's 55% stop; dark is '#0B1722'
  hero-mid-dark: '#0B1722'
  # Graph marks: values approved by the product owner on 2026-11-27 (record in ./.working/graph-colour-proposal.md).
  graph-node: '#3980BC'
  graph-node-dark: '#6BA3D6'
  graph-node-organisation: '#328978'
  graph-node-organisation-dark: '#44BBA4'
  graph-ring: '#092C4C' # light only: the ring is not drawn in dark
  # Edges, placeholder outlines and dashed edges. Drawn at 55% opacity in light and 40% in dark (opacity is not a token: see Colors).
  graph-edge: '#092C4C'
  graph-edge-dark: '#E4E9EE'
  # Brand mark: the shell spine's two gradient stops, same names and values (inherited; the same in dark)
  brand-mark-from: '#F2994A'
  brand-mark-to: '#E07740'
typography:
  # Family is the app's Rethink Sans for every role (inherited, not restated); no display serif. Sizes in px (app root is 14px, so 1rem = 14px).
  step-title: { fontSize: 28px, fontWeight: '600', lineHeight: '1.2' }
  step-lede: { fontSize: 15px, fontWeight: '400', lineHeight: '1.45' }
  step-count:
    {
      fontSize: 12px,
      fontWeight: '600',
      lineHeight: '1.35',
      letterSpacing: 0.08em,
    }
  row-title: { fontSize: 15px, fontWeight: '600', lineHeight: '1.35' }
  row-detail: { fontSize: 13px, fontWeight: '400', lineHeight: '1.45' }
  privacy: { fontSize: 14px, fontWeight: '500', lineHeight: '1.45' }
  status-label: { fontSize: 12px, fontWeight: '600', lineHeight: '1' }
  graph-label: { fontSize: 11px, fontWeight: '500', lineHeight: '1.2' }
  graph-legend-count: { fontSize: 15px, fontWeight: '700', lineHeight: '1.35' }
  graph-legend: { fontSize: 13px, fontWeight: '400', lineHeight: '1.45' }
  graph-header: { fontSize: 13px, fontWeight: '400', lineHeight: '1.45' }
rounded: { sm: 2px, md: 10px, lg: 12px, xl: 14px, full: 9999px, DEFAULT: 10px }
spacing:
  pane-width: 480px
  pane-padding-x: 44px
  min-window-width: 1024px
  dialog-margin: 48px # a dialog is never wider than the viewport minus this
  link-min-height: 24px # hit height of a standalone text link
components:
  # 15 keys, the same as EXPERIENCE.md "Component Patterns". Every value is a hex-backed token reference or a dimension.
  onboarding-pane:
    width: '{spacing.pane-width}'
    paddingX: '{spacing.pane-padding-x}'
    background: '{colors.content-bg}'
    title: '{typography.step-title}'
    lede: '{typography.step-lede}'
    footerDivider: '{colors.status-track}'
    brandMarkFrom: '{colors.brand-mark-from}'
    brandMarkTo: '{colors.brand-mark-to}'
  graph-pane:
    # background is the app token --gradient-hero, a radial gradient at top left through these three stops
    backgroundFrom: '{colors.hero-from}'
    backgroundMid: '{colors.hero-mid}'
    backgroundTo: '{colors.hero-to}'
    text: '{colors.nav-fg}'
    header: '{typography.graph-header}'
    label: '{typography.graph-label}'
    legendCount: '{typography.graph-legend-count}'
    legend: '{typography.graph-legend}'
    # Mark colours approved 2026-11-27. Edge opacity (55% light, 40% dark) is stated in prose under Colors and graph-pane.
    node: '{colors.graph-node}'
    nodeOrganisation: '{colors.graph-node-organisation}'
    nodeSelf: '{colors.accent-orange}'
    nodeSelfLabel: '{colors.accent-orange-fg}'
    helperFill: '{colors.card}'
    helperStroke: '{colors.accent-orange}'
    helperRadius: '{rounded.full}'
    ring: '{colors.graph-ring}'
    ringWidth: 2px
    edge: '{colors.graph-edge}'
    edgeWidth: 1px
  step-indicator:
    label: '{typography.step-count}'
    segmentCurrent: '{colors.nav-active-bar}'
    segmentDone: '{colors.nav-fg}'
    segmentUpcomingBorder: '{colors.nav-fg-muted}'
    segmentRadius: '{rounded.sm}'
  choice-row:
    background: '{colors.card}'
    border: '{colors.pill-border}'
    borderHover: '{colors.nav-fg-muted}'
    backgroundPressed: '{colors.status-track}'
    focusRing: '{colors.focus-ring}'
    radius: '{rounded.xl}'
    iconTile: '{colors.icon-tile-bg}'
    iconTileFg: '{colors.nav-fg}'
    title: '{typography.row-title}'
    detail: '{typography.row-detail}'
    detailFg: '{colors.nav-fg-muted}'
    note: '{typography.row-detail}'
    noteFg: '{colors.nav-fg-muted}'
    unavailableTitleFg: '{colors.nav-fg-muted}'
  privacy-line:
    text: '{typography.privacy}'
    foreground: '{colors.nav-fg}'
    icon: '{colors.nav-active-bar}'
  setup-row:
    divider: '{colors.status-track}'
    title: '{typography.row-title}'
    detail: '{typography.row-detail}'
    detailFg: '{colors.nav-fg-muted}'
    linkFg: '{colors.nav-fg}'
    linkMinHeight: '{spacing.link-min-height}'
  status-mark:
    radius: '{rounded.full}'
    label: '{typography.status-label}'
    doneFg: '{colors.success-fg}'
    doneBg: '{colors.success-bg}'
    inProgressFg: '{colors.content-bg}'
    inProgressBg: '{colors.nav-fg}'
    waitingFg: '{colors.nav-fg-muted}'
    waitingBorder: '{colors.pill-border}'
    needsAttentionFg: '{colors.offline-fg}'
    needsAttentionBg: '{colors.offline-bg}'
    failedFg: '{colors.failed-fg}'
    notAvailableFg: '{colors.nav-fg-muted}'
    notAvailableBg: '{colors.status-track}'
  summary-tile:
    iconTile: '{colors.icon-tile-bg}'
    title: '{typography.row-title}'
    detail: '{typography.row-detail}'
    detailFg: '{colors.nav-fg-muted}'
  import-dialog:
    {
      background: '{colors.card}',
      radius: '{rounded.lg}',
      maxWidth: 'min(880px, 100vw - 48px)',
    }
  upgrade-dialog:
    {
      background: '{colors.card}',
      radius: '{rounded.lg}',
      maxWidth: 'min(520px, 100vw - 48px)',
    }
  empty-choices:
    rowBackground: '{colors.card}'
    rowBorder: '{colors.pill-border}'
    rowRadius: '{rounded.xl}'
    maxWidth: '{spacing.pane-width}'
  assistant-picker:
    # entries reuse the choice-row slots and states
    rowBackground: '{colors.card}'
    rowBorder: '{colors.pill-border}'
    rowRadius: '{rounded.xl}'
    title: '{typography.row-title}'
    detail: '{typography.row-detail}'
    detailFg: '{colors.nav-fg-muted}'
    unavailableTitleFg: '{colors.nav-fg-muted}'
    focusRing: '{colors.focus-ring}'
  confirm-dialog:
    {
      background: '{colors.card}',
      radius: '{rounded.lg}',
      maxWidth: 'min(480px, 100vw - 48px)',
    }
  copyable-setup:
    # reuses CopyableSnippet (MCPSettingsSection.parts.tsx) unchanged; these are the parts this file adds around it
    title: '{typography.row-title}'
    detail: '{typography.row-detail}'
    detailFg: '{colors.nav-fg-muted}'
    stepsFg: '{colors.nav-fg}'
    noticeIcon: '{colors.offline-fg}'
    linkFg: '{colors.nav-fg}'
    linkMinHeight: '{spacing.link-min-height}'
  contact-form:
    label: '{typography.row-detail}'
    labelFg: '{colors.nav-fg}'
    fieldBorder: '{colors.nav-fg-muted}'
    errorFg: '{colors.failed-fg}'
    error: '{typography.row-detail}'
---

## Brand & Style

The first-run screens are the same family as the app, with more polish: the same colours and the same type as the app shell, in a more generous, focused layout. In the first ten seconds a new user should feel that PersonalFLOW is calm and private, and smart and modern. Calm comes from one decision per screen, wide margins and a single accent. Private comes from a plain privacy statement that is in view on every step. Smart and modern comes from the graph beside the choices, which turns from placeholders into the user's own contacts and organisations.

This file inherits the 2026-10-02 shell spine and the product design system by reference. It restates only the hex values these components use and specifies the delta. There is no separate palette and no separate type family.

Two words used here. "Organisation" is the PRD's word and the word used in this file's tokens (`graph-node-organisation`, `nodeOrganisation`); the app's code says "company" for the same thing. "Helper" means the assistant or the local AI (Ollama) that the user set up on step 2; it is the name of a graph node, not a term shown to users.

Three rendered mocks are references. Where any of them disagrees with this file or with EXPERIENCE.md, the spines win.

- [`./mockups/directions-onboarding.html`](./mockups/directions-onboarding.html), section B "Graph alongside": the base composition (contacts step, AI step, summary, "Ollama installed but not running", and the contacts step in dark).
- [`./mockups/key-step2-assistant.html`](./mockups/key-step2-assistant.html) (mock 2026-12-06, eleven frames): step 2 at rest, step 2 with the unavailable Ollama row, the assistant picker in a 716px window with the pinned footer, the ChatGPT desktop app labelled "Manual setup", the confirmation with agent access off, step 2 with "Not connected yet" and "Needs your approval", the approval dialog opened by "Approve", the result with skills added, the retryable failure, the result in dark, and the copyable setup for "Other assistant". It illustrates `choice-row`, `privacy-line` on step 2, `assistant-picker`, `confirm-dialog`, `copyable-setup`, the assistant rows of `setup-row` and the helper node. Measured at 716px (system fonts): the footer stays in view; the list scrolls by 6px because the can't-connect line wraps to two lines.
- [`./mockups/key-local-ai-summary.html`](./mockups/key-local-ai-summary.html) (mock 2026-11-27, seven frames): the local AI guide in four states (not installed; installed, not running; running, model missing; ready), the summary with one item not set up, the summary with everything skipped, and the summary in dark. It illustrates the local AI rows of `setup-row`, `status-mark` and `summary-tile`.

Mock coverage: step 1 with the real graph, the import dialog, the upgrade dialog, the empty screens and the contact form are not drawn in any key-screen mock and stay specified in words only, by the product owner's choice of 2026-11-27.

On 2026-11-28 the product owner asked that the gaps found while drawing the two key-screen mocks be folded back into the spines. He did not rule on each one, so every rule below that cites "mock 2026-11-27" and is tagged [ASSUMPTION] is taken from the mock and is not a decision. All wording in the mocks is sample copy (EXPERIENCE.md, Voice and Tone).

Known differences from the direction B mock:

- The mock draws the graph as an illustration with sample counts and names. The shipped graph pane draws the user's real graph (decision 2026-11-27).
- The mock puts the step-2 privacy sentence in the footer and leaves out that what an assistant reads goes to its provider. Here the full statement sits on the assistant row (decision 2026-11-27).
- The mock draws the current step segment in brand orange and upcoming segments as a pale fill. Here the current segment is amber and upcoming segments are outlined.

Where the key-screen mocks lose to this file:

- The local AI and summary mock (2026-11-27) draws Continue on the guide as an outline button in every state, two identical "Set it up now" buttons on the all-skipped summary, and the brand mark as a solid orange tile with a navy glyph. Here Continue becomes the primary button once the path has a result, each button has its own label, and the brand mark is the shell's (`onboarding-pane`, `summary-tile`).
- The step 2 mock (2026-12-06) draws the picker after the height fix, with the pinned footer (frame 3), and the copyable setup (frame 11). Three points lose: its step 2 row in frame 6 does not name the assistant; its approval dialog keeps a "not tested" notice; and frame 4 puts "You set it up by copying the setup in" in the note slot, where here it is part of the detail line (`assistant-picker`). EXPERIENCE.md governs all three.

## Colors

- **Surfaces.** The left pane sits on `{colors.content-bg}`. Rows, tiles and dialogs use `{colors.card}`. The graph pane uses the app's hero gradient, a radial gradient from `{colors.hero-from}` at the top left through `{colors.hero-mid}` to `{colors.hero-to}`.
- **Text.** `{colors.nav-fg}` for titles and row titles. `{colors.nav-fg-muted}` for ledes, row details and the step count, on `content-bg` and `card` only. All text on the graph gradient (header, legend, note, node labels) uses `{colors.nav-fg}`, never the muted colour, because muted text is under 4.5:1 on the darker part of the light gradient. [ASSUMPTION]
- **Orange is the single accent.** `{colors.accent-orange}` fills the primary button (text `{colors.accent-orange-fg}`). In the graph it fills the "You" node (label `{colors.accent-orange-fg}`, 6.39 on the fill) and is the helper node's stroke, in both themes (decision 2026-11-27). On the light gradient orange is under 3:1 (1.61 / 2.16), so in light both nodes also carry a 2px `{colors.graph-ring}` ring, and the ring is what reaches 3:1 (10.31 / 13.78). In dark, orange passes on its own (7.13 / 8.70) and no ring is drawn. No edge is orange. It is not used for body text or for status.
- **Graph marks.** Values approved on 2026-11-27. Contact nodes are `{colors.graph-node}`, organisation nodes `{colors.graph-node-organisation}`. Edges, placeholder outlines and dashed edges are `{colors.graph-edge}` at 55% opacity in light and 40% in dark, 1px wide. The opacity is part of the value: the frontmatter holds only the hex colour, because a colour token is a hex string.
- **Derived amber.** `{colors.nav-active-bar}` is used where orange alone would fall under 3:1 on a light surface: the privacy icon and the current step segment. In dark mode it resolves to brand orange.
- **Status.** Done uses the success pair, In progress uses `{colors.content-bg}` on `{colors.nav-fg}`, Needs attention uses the shell's offline pair, Failed uses `{colors.failed-fg}`, and Not available uses `{colors.nav-fg-muted}` on `{colors.status-track}`. Status never relies on colour alone; see `status-mark`.
- **Dark mode.** A token `x` resolves to `x-dark` when that twin exists. Tokens without a twin keep their value in dark: `accent-orange`, `accent-orange-fg` and `focus-ring`. `graph-ring` has no twin either, because the ring is not drawn in dark. `failed-fg` and `failed-fg-dark` are aliases of the shell's `badge-bg` and `badge-dot-dark`; the shell's `badge-bg-dark` is not used for text.
- **What has to reach 3:1.** Anything a user needs in order to find a control or read a state: icons, status marks, the focus ring, form field borders, step segments and every graph mark. Two graph fills are accepted exceptions in light (decision 2026-11-27): the orange fill of the "You" node (1.61 / 2.16) and the `card` fill of the helper node (1.34 / 1.00) are under 3:1, and the navy ring around each node marks its boundary instead. Two borders are decorative and stay under 3:1 by design: the `choice-row` border (`pill-border`, 1.33 light, 1.36 and 1.23 dark), because the icon tile, title and chevron identify the row, and the outline of the Waiting status circle, because the number inside carries it.
- **Palettes.** Hex values are the default palette. The app's other palettes swap in through the same app tokens. A palette ships on these screens only once it passes the same table below. [ASSUMPTION]

Contrast checked (WCAG 2.x ratio, light then dark). Text targets 4.5:1; marks, icons and borders target 3:1.

| Pair                                                                                           | Light         | Dark          |
| ---------------------------------------------------------------------------------------------- | ------------- | ------------- |
| `nav-fg` on `content-bg` / `card`                                                              | 13.78         | 15.86 / 14.36 |
| `nav-fg-muted` on `content-bg` / `card`                                                        | 5.48          | 7.23 / 6.55   |
| `nav-fg` on the darkest hero stop (`hero-from`): all graph text                                | 10.31         | 12.99         |
| `nav-fg-muted` on `hero-from` (not used: see Text)                                             | 4.10          | 5.92          |
| `nav-fg-muted` on `icon-tile-bg` (not used for text; thin margin)                              | 4.51          | 5.92          |
| `accent-orange-fg` on `accent-orange` (primary button)                                         | 6.39          | 6.39          |
| `accent-orange` on `content-bg` (button fill; the label identifies it)                         | 2.16          | 8.70          |
| `nav-active-bar` on `content-bg` (icon, current segment; 3:1)                                  | 3.60          | 8.70          |
| `nav-fg-muted` on `content-bg` (upcoming segment outline, field border)                        | 5.48          | 7.23          |
| `success-fg` on `success-bg`                                                                   | 4.57          | 8.86          |
| `offline-fg` on `offline-bg`                                                                   | 6.84          | 9.59          |
| `failed-fg` on `card` / `content-bg` (text, icon, chip border)                                 | 5.09          | 6.34 / 7.01   |
| `nav-fg` on `status-track` (pressed row title)                                                 | 11.64         | 12.99         |
| `nav-fg-muted` on `status-track` (Not available chip, pressed row detail)                      | 4.63          | 5.92          |
| `focus-ring` on `content-bg` / `card` (3:1)                                                    | 3.67          | 5.11 / 4.63   |
| `focus-ring` on `status-track` / `icon-tile-bg` (3:1; thin margin)                             | 3.10 / 3.02   | 4.19          |
| In progress status-mark: `content-bg` on `nav-fg`                                              | 13.78         | 15.86         |
| `pill-border` on `content-bg` / `card` (decorative)                                            | 1.33          | 1.36 / 1.23   |
| `graph-node` on the hero gradient, `hero-from` / `hero-to` (3:1)                               | 3.05 / 4.08   | 5.92 / 7.23   |
| `graph-node-organisation` on the hero gradient (3:1)                                           | 3.05 / 4.08   | 6.72 / 8.20   |
| `graph-edge` at 55% (light) and 40% (dark), flattened on the gradient (3:1)                    | 3.14 / 3.49   | 3.24 / 3.33   |
| `graph-ring` on the hero gradient (3:1; light only)                                            | 10.31 / 13.78 | not drawn     |
| `accent-orange` on the hero gradient ("You" fill, helper stroke; the ring carries it in light) | 1.61 / 2.16   | 7.13 / 8.70   |
| `card` on the hero gradient (helper fill; the ring carries it in light, the stroke in dark)    | 1.34 / 1.00   | 1.11 / 1.10   |
| `accent-orange` on `card` (helper stroke against its fill)                                     | 2.16          | 7.88          |

Not checked: non-default palettes.

## Typography

One family, Rethink Sans, as in the shell. No display serif on these screens. Sizes are lifted from the chosen mock and are overridable. [ASSUMPTION]

- `step-title` (28px, 600): one per screen, the only large type ("Bring in contacts", "Ask your contacts", "Setup complete"). `step-lede` (15px) sits under it in muted colour, one or two lines.
- `step-count` (12px, 600, 0.08em): the "Step 1 of 3" label. It is shown in uppercase by styling; the string itself is in sentence case.
- `row-title` (15px, 600) and `row-detail` (13px): choice rows, setup rows, assistant rows, summary tiles, form labels and error text.
- `privacy` (14px, 500): the privacy line; body colour, not muted.
- `status-label` (12px, 600): status chips and the words beside a status mark.
- `graph-label` (11px, 500), `graph-legend-count` (15px, 700) and `graph-legend` (13px): node labels and the legend. Nothing renders below 11px.
- `graph-header` (13px, 400): the one-line header of the graph pane, in `{colors.nav-fg}` (mock 2026-11-27). [ASSUMPTION]

Sizes are the values at 100% zoom and scale with the app's zoom. Text wraps and is never truncated: titles, row text, chips and button labels all grow in height when a string is longer, as French strings are. Chips and rows therefore use minimum heights, not fixed heights.

## Layout & Spacing

First run is a full-window, two-pane layout with no navbar and no top bar.

- **Left: `onboarding-pane`**, fixed at `{spacing.pane-width}` (480px), with 44px side padding (392px of content). Top to bottom: brand mark and name, step indicator, title, lede, the choices or setup rows, then a footer holding the privacy line (steps 1 and 3 only; step 2 and both guides have none) above a divider and the navigation row.
- **Footer controls.** Back sits at the bottom left, Skip at the bottom right. Skip exists only on steps 1 and 2 and its label is "Skip"; the guides and the summary have none. Step 1 has no footer Back, including while the contact form is open. On step 1, once contacts have been added, a Continue button showing the count of contacts added appears (decision 2026-11-27); it replaces Skip at the bottom right. [ASSUMPTION for the position] On step 2, Continue replaces Skip once a row on the step shows a status (decision 2026-12-07). Continue lives in the footer only; no form or row repeats it.
- **Right: `graph-pane`**, the rest of the window, separated by a 1px left border.
- Vertical rhythm in the left pane: 24px between title block and choices, 12px between rows.
- **At the `{spacing.min-window-width}` (1024px) minimum window width** the left pane keeps its 480px and the graph pane takes the remaining 544px. The panes never stack and the left pane never narrows at 100% zoom. [ASSUMPTION] The graph pane then has to show the user's real graph in 544px; the label rule under `graph-pane` applies, and whether it holds is an open visual item.
- **Footer height rule.** There is one rule. When the pane's content fits in the window height, the footer sits at the bottom of the pane. When it does not fit, the footer follows the content and the whole pane scrolls. The footer never floats over scrolling content, so a focused control cannot be hidden under it. No minimum window height is needed for this rule to hold. One exception: on the assistant picker screen the footer is pinned to the bottom of the pane and the list scrolls above it, with a focused entry always scrolled into view above the footer (decision 2026-12-05; `assistant-picker`).
- **At 200% zoom** everything stays available. Heights follow the footer rule above. In width, a 1024px window is 512px wide at 200%: the left pane is `min(480px, 100vw)` wide, and a graph pane that would be narrower than 320px is not drawn. Its text (header, legend and caption) then moves to the end of the left column. This is the zoom fallback only; it is not a stacked layout.
- **Dialogs** are never wider or taller than the viewport: width is `min(value, 100vw - 48px)` and height at most `100vh - 48px`, with the body scrolling inside.
- **Motion.** Step changes have no transition. The only animation these screens add is the graph fill, specified under `graph-pane`.
- **Inside the app shell** (the setup screens reopened from Settings), the pane keeps its 480px column in the shell content area, without the brand mark and without the graph pane. [ASSUMPTION]

## Elevation & Depth

Depth is tonal first. Choice rows carry one soft two-layer shadow (`0 1px 2px` at 6% and `0 8px 24px` at 7% of `{colors.nav-fg}`; in dark, `0 1px 2px` black at 40%). [ASSUMPTION] Entries of the `assistant-picker` carry no shadow (mock 2026-11-27). [ASSUMPTION] Nothing else on the panes is raised. The three dialogs use the shadcn Dialog overlay and shadow unchanged.

## Shapes

The app radius is 10px (`{rounded.md}`): buttons, form fields and small icon tiles. Choice rows and the assistant list are slightly rounder at 14px (`{rounded.xl}`), large icon tiles and dialogs 12px (`{rounded.lg}`). [ASSUMPTION] Step segments are 2px. Status marks and chips are fully round. Graph nodes are circles, with one exception: the helper node is a pill, a rectangle with fully rounded ends (`{rounded.full}`) that holds the helper's name (mock 2026-11-27; see `graph-pane`). [ASSUMPTION]

## Components

Fifteen components, with the same names as EXPERIENCE.md "Component Patterns". Buttons (primary, outline, ghost), text links, form controls and the Dialog are the app's shadcn components, used unchanged except where a component below says otherwise. Three rules apply to all of them:

- **Focus.** Every control shows a 2px `{colors.focus-ring}` ring with a 2px offset, including the primary button and controls inside dialogs. The offset keeps the ring on `content-bg` or `card`, where it reaches 3:1.
- **Text links.** A standalone text link has a hit height of at least `{spacing.link-min-height}` (24px), given by padding, not by a larger font.
- **Decoration.** Icon tiles, chevrons, step segments and the brand mark repeat what the text says. They carry no information of their own.

### onboarding-pane

The left column described under Layout. Background `{colors.content-bg}`. Holds exactly one `step-title`. The footer divider is 1px `{colors.status-track}`. Back is a ghost button with a left chevron; Skip is an underlined text link in `{colors.nav-fg-muted}` with a 24px hit height, present on steps 1 and 2 only. The footer carries the `privacy-line` on steps 1 and 3 only. Step 2 and both guides have no footer privacy line: on step 2 the statement is on the assistant row, and in the assistant guide the `confirm-dialog` states what the assistant reads (mock 2026-11-27). [ASSUMPTION]

**Brand mark.** The brand mark at the top of the pane is the shell's `brand-mark`, inherited: a 135° gradient from `{colors.brand-mark-from}` to `{colors.brand-mark-to}` with the white symbol glyph, followed by the product name. Its size in the pane is the mock's, 22px with a 6px radius (mock 2026-11-27). [ASSUMPTION]

Only one primary (orange) button appears per screen, and only where the screen has one main action: step 1's Continue once contacts have been added, a guide's Continue once its path has a result, and the summary's "Open the graph" (the secondary "Open contacts" is an outline button). A dialog counts as its own screen for this rule. Step 1's Continue carries the count in its label, for example "Continue with 512 contacts" (sample wording).

**Continue on a guide.** A screen whose main action is Continue has it as the primary button. On a guide, Continue is the primary (orange) button once the path has a result: the assistant registration worked, or local AI is ready. Before that, and when the path failed or still needs attention, it is an outline button, because the main action of the screen is then in the rows. This applies to the guides in onboarding; a guide reopened from Settings has no Continue. When registration has failed, the footer button is labelled "Continue without AI" (sample wording) and stays an outline button. [ASSUMPTION]

On step 1 the `contact-form` replaces the choice rows in the same content column (decision 2026-11-27).

### graph-pane

The user's real graph on the hero gradient: once contacts are in, the pane draws their actual contacts and organisations; before that, dashed placeholders. It is not an illustration and not a reduced sample (decision 2026-11-27).

- **Text.** A short header, a legend and a one-line caption. They are text laid over the pane, outside the graph canvas. The header is one line in `graph-header` (13px), at the top right of the pane in the mock (mock 2026-11-27; the sample string is in EXPERIENCE.md) [ASSUMPTION]. The legend shows each count in `graph-legend-count` with its label in `graph-legend`. All of it is `{colors.nav-fg}`, so it passes anywhere on the gradient and needs no fixed position. EXPERIENCE.md states how this text serves as the graph's text equivalent.
- **Contrast requirement.** The graph is real content. Every node, edge, placeholder outline and helper stroke has to reach 3:1 against both the lightest and the darkest point of the gradient, in light and in dark. The values below were approved on 2026-11-27 and meet this (table under Colors; record in [`./.working/graph-colour-proposal.md`](./.working/graph-colour-proposal.md)). Two fills are accepted exceptions in light: the orange fill of the "You" node and the `card` fill of the helper node are under 3:1, and the navy ring around each carries the requirement.
- **Edges.** Every edge is a 1px line of `{colors.graph-edge}` at 55% opacity in light and 40% in dark (3.14 / 3.49 and 3.24 / 3.33). Where edges cross, the crossing is darker; the ratios are for a single edge.
- **Placeholder.** Before any contact exists: the "You" node is solid `{colors.accent-orange}` with its label in `{colors.accent-orange-fg}`; in light it has a 2px `{colors.graph-ring}` ring around the fill, in dark no ring. Every other node is an empty circle with a 1px dashed outline [ASSUMPTION for the outline width], joined by 1px dashed edges; outline and dashed edges use the edge colour and opacity. A placeholder differs from a real mark by its dashes and its empty circle, not by being fainter. The legend reads zero.
- **Filling.** As contacts arrive, the placeholders give way to the real nodes and edges. This is the moment the product should feel worth installing, so it is the one animation on these screens. Each batch of new nodes and edges appears with a single transition of at most 300ms. Nothing loops, pulses or repeats. If a sync or import is still running 5 seconds after its first contact appeared, later batches appear without transition, so no motion that starts by itself lasts longer than 5 seconds (WCAG 2.2.2; decision 2026-12-07, the same rule as EXPERIENCE.md). The pane is redrawn at most three times a second. With reduced motion there is no transition at all: the drawing is replaced in one step. [ASSUMPTION for the two durations]
- **Filled.** Every contact and organisation the user has is drawn. Contact nodes are solid `{colors.graph-node}`; organisation nodes are solid `{colors.graph-node-organisation}`. Edges are as stated under Edges. The legend shows the real counts of contacts and organisations.
- **Telling the nodes apart.** Colour does not separate the node kinds (contact against organisation fill is 1.00:1 in light and 1.13:1 in dark). The rule is size and label: an organisation node is at least 1.5 times the diameter of a contact node [ASSUMPTION for the factor] and is the only kind that carries a name label; the "You" node is identified by its label, and the helper node by its pill shape and the name inside it. The sizes the key-screen mocks use are recorded under Open visual item 2.
- **Labels.** [ASSUMPTION] Contact nodes carry no label in this pane. Organisation nodes carry a `graph-label` beneath, in `{colors.nav-fg}`, shown only where it does not overlap another label or node; when labels compete, the organisations with the most contacts keep theirs and the rest are dropped. A label is never truncated and never drawn below 11px. The same rule applies at every window width, so at 1024px (a 544px pane) and with about 500 contacts fewer labels show; nodes, edges and the legend always stay. Whether this stays readable with real data is an open visual item.
- **Helper node.** The helper appears as a node only once its path is set up: the assistant when registration has worked or, for an assistant set up by hand, once it is approved; Ollama when it is ready. Before that there is no node; the caption says in words what is being set up (EXPERIENCE.md). The node is a pill, not a circle: a rectangle with fully rounded ends, with the helper's name (the assistant's name, or "Ollama") inside it. It is the one exception to "graph nodes are circles" (mock 2026-11-27) [ASSUMPTION]. In the mock the pill is 76 by 36px; it grows with the name, which is never truncated. It is joined to the "You" node by a normal edge, as the mock draws it; what it joins when the "You" node is not drawn is open (Open visual item 3). Its position in the pane is not fixed. The pill is filled with `{colors.card}`, has a 2px `{colors.accent-orange}` stroke and a 600-weight label in `{colors.nav-fg}`, in both themes. In light a `{colors.graph-ring}` ring sits outside the orange stroke, following the pill's outline, 2px wide [ASSUMPTION for the width], and carries the contrast (10.31 / 13.78), because neither the fill nor the orange stroke reaches 3:1 on the light gradient. In dark there is no ring: the orange stroke passes on its own (7.13 / 8.70 on the gradient, 7.88 on the fill). The helper's edge is drawn like every other edge, not in orange (decision 2026-11-27).
- If step 1 is skipped, the pane stays in the placeholder state; it never shows sample people as if they were the user's (decision 2026-11-27).
- The pane is not interactive during onboarding. [ASSUMPTION] It is not drawn when it would be narrower than 320px; its text then moves to the end of the left column (see Layout).

### step-indicator

The `step-count` label ("Step 2 of 3") above a row of three equal segments, 4px tall, 6px apart, spanning the content width. Done segments are filled `{colors.nav-fg}`. The current segment is filled `{colors.nav-active-bar}`; the mock draws it in brand orange, and amber is used here so it clears 3:1 on the light surface. An upcoming segment is hollow, with a 1px `{colors.nav-fg-muted}` outline (5.48 light, 7.23 dark), so it is visible and differs from the other two by shape, not only by colour. [ASSUMPTION] This replaces the pale `status-track` fill, which was 1.18:1. The text label carries the position; the segments are a visual echo. A guide does not add a step: it shows the step it returns to, "Step 2 of 3" when opened from step 2 and "Step 3 of 3" when opened from a step 3 tile (decision 2026-12-07).

### choice-row

A choice row is a container, not a button. It is a full-width box (`{colors.card}`, 1px `{colors.pill-border}`, `{rounded.xl}`, the row shadow) with four slots, in this order:

1. **Primary control.** A button that fills the top of the row: a 44px icon tile (`{colors.icon-tile-bg}`, icon in `{colors.nav-fg}`), then title and one-line detail, then a right chevron in muted colour. It is the only part that makes the choice. Minimum height 72px; the detail wraps when it is long. [ASSUMPTION]
2. **Status slot.** A line under the primary control, aligned with the title: a 20px `status-mark` followed by its words in `status-label` type and `{colors.nav-fg}`. Empty until the row has something to report.
3. **Action slot.** At most one action per row: a 32px outline button such as "Open System Settings", "Try again" or "Approve", beside the status line or under it when it does not fit. It is a sibling of the primary control, outside it, never inside the button.
4. **Note slot.** Short text at the bottom of the row, under a 1px `{colors.status-track}` divider, in `row-detail`, `{colors.nav-fg-muted}`: the one-line reason on an unavailable row, or the Windows export pointer under "Import a file".

One exception to the order: on the step-2 assistant row, the privacy statement is the note and it comes first, above the primary control, drawn with the `privacy-line` look (icon and `privacy` type) with the divider under it. It is the row's note, not the footer privacy line (decision 2026-12-07). It is the only content that ever precedes a primary control, so that it is seen and read before the row is chosen (decision 2026-11-27).

All rows on a step have the same width and the same primary control; none is pre-selected or highlighted as recommended. The first step shows three rows (sync Apple Contacts, import a file, create a contact); the AI step shows two (an assistant you already have, fully local with Ollama). Only one row is ever left out: "Sync Apple Contacts" on Windows, where the feature does not exist.

| State               | Primary control                                               | Status slot                                                                   | Action slot                           | Box                                                  |
| ------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------- | ---------------------------------------------------- |
| Default             | Icon tile, title, detail, chevron                             | Empty                                                                         | Empty                                 | `pill-border`, shadow                                |
| Hover               | Unchanged                                                     | Unchanged                                                                     | Unchanged                             | Border `nav-fg-muted`                                |
| Focus               | 2px `focus-ring`, 2px offset, around the primary control      | Unchanged                                                                     | The button takes its own ring         | Unchanged                                            |
| Pressed             | Background `status-track`                                     | Unchanged                                                                     | Unchanged                             | Unchanged                                            |
| In progress         | Chevron removed; no hover or pressed change                   | In progress mark and the count so far ("212 of 512 contacts", sample)         | Empty                                 | Default                                              |
| Done                | Chevron kept; hover and pressed as Default                    | Done mark and the count ("512 contacts added", sample)                        | Empty                                 | Default                                              |
| Failed              | Chevron kept; hover and pressed as Default                    | Failed mark, or Needs attention mark when the user has to act, and the reason | "Try again" or "Open System Settings" | Default; the border does not turn red                |
| Unavailable         | Chevron removed; title `nav-fg-muted` at 500 weight; no hover | Not available mark and its words                                              | Empty                                 | Reason in the note slot; dashed border and no shadow |
| Not connected yet   | Icon tile, title, a detail naming the assistant, chevron kept | Needs attention mark and "Not connected yet"                                  | Empty                                 | Default                                              |
| Needs your approval | Icon tile, title, a detail naming the assistant, chevron kept | Needs attention mark and "Needs your approval"                                | "Approve"                             | Default                                              |

- The four working states (in progress, done, failed, unavailable) are each marked by an icon and by words. None relies on colour.
- **The chevron means the primary control can be activated** (decision 2026-12-07). Done and Failed rows keep it, with hover and pressed feedback, because activating them runs the path again; only In progress and Unavailable rows lose it.
- **Unavailable** is a row that exists but cannot be picked (decision 2026-11-27). The case is "Fully local with Ollama" on a system too old for Ollama. It keeps its place, size and icon tile. Three things mark it without colour: the chevron is gone, the status says "Not available", and the note slot says why. The dashed border and the missing shadow are extra and are not relied on, because the border is under 3:1. The reason line stays readable (`nav-fg-muted` on `card`: 5.48 light, 6.55 dark), and so does the chip (4.63 light, 5.92 dark). The primary control keeps its focus ring so the reason can be reached by keyboard. [ASSUMPTION for the visual treatment]
- Which situation maps to which state, and what activating the primary control does in each, is in EXPERIENCE.md.

### privacy-line

A 20px shield or lock icon in `{colors.nav-active-bar}`, then the sentence in `{colors.nav-fg}` at `privacy` size. It is plain text, with no box, tint or banner styling. It may wrap; it is never truncated and never a tooltip.

- **Steps 1 and 3:** in the pane footer, above the navigation row. It states where the contacts are stored (on this computer), which is true whatever the user sets up. It never says "Nothing is uploaded" or makes any other absolute claim. On step 3, when an assistant has been connected, the line names that assistant and says that what it reads goes to its provider. [ASSUMPTION for the content rule; wording is in EXPERIENCE.md]
- **Step 2:** no footer privacy line. The statement sits at the top of the assistant `choice-row`, before its primary control (decision 2026-11-27): contacts stay on this computer unless an assistant reads them, and what it reads goes to that assistant's provider. It borrows this component's look (icon and type) but is the row's note slot, not an instance of the footer line (decision 2026-12-07).
- **Guides** (the assistant and local AI setups, in onboarding and from Settings) carry no footer privacy line; the `confirm-dialog` states what the assistant can read. EXPERIENCE.md says the same (mock 2026-11-27). [ASSUMPTION]

### setup-row

A row in a guided list (install Ollama, start it, choose a model; the assistant registration result). Left: a 26px `status-mark`. Right: title, an optional status chip beside the title, a detail line in muted colour, and at most one small outline button (32px high) under the detail. Rows are separated by a 1px divider and have no card or shadow. A Waiting row sets its title in muted colour at 500 weight. Rows change state in place as PersonalFLOW detects each step; the list does not reorder.

**State words on a setup row** (mock 2026-11-27). [ASSUMPTION] Only a Needs attention row shows a visible status word: a chip beside the title, with the warning triangle and words (the mock's chip reads "Not running", sample). Done, In progress, Waiting and Failed rows show no state word: the state is carried by the shape of the mark (check, filled circle with the number, outlined circle with the number, cross), by the detail text, and by the state name as visually hidden text before the title ("Done:", "Waiting:"). This satisfies the rule that status never relies on colour alone: shape and text carry it, and colour is extra. The visible-words rule of `status-mark` still holds in the other three places it is used.

**Install row.** The "where to get it" detail is text only and names ollama.com as plain text; the row has no action in the mock (mock 2026-11-27). Whether it becomes a link that opens the browser is an Open Question in EXPERIENCE.md. [ASSUMPTION]

**Model row.** The row names the model by its Ollama tag (decision 2026-12-07; AD-29): the model to get is the default `qwen3.5:4b-q4_K_M`; once local AI is ready, the model in use. The tag is set in the same `row-detail` type as the rest of the line, comes from code rather than from a translation, and wraps rather than truncating. The dashed tag around "the recommended model" in the mock marked a placeholder and is not a style to build.

Marks of the three local AI rows in each state (the states are the PRD's, FR-L18; behaviour is in EXPERIENCE.md):

| State                    | Install         | Start           | Choose a model                                        |
| ------------------------ | --------------- | --------------- | ----------------------------------------------------- |
| Not installed            | In progress     | Waiting         | Waiting                                               |
| Installed, not running   | Done            | Needs attention | Waiting                                               |
| Ollama outdated          | Needs attention | Done            | Waiting                                               |
| Running, model missing   | Done            | Done            | In progress                                           |
| Another model is present | Done            | Done            | Needs attention, with the one action "Use this model" |
| Ready                    | Done            | Done            | Done                                                  |

"Check again" is one 32px outline button under the list, for the whole list. It is absent when the state is Ready. On a system too old for Ollama or below the memory floor (AD-29 `os_unsupported`, `below_memory_floor`) the three rows are replaced by one sentence (EXPERIENCE.md). The offline hint on the install and model rows is one more line of `row-detail` text in the row's detail, with no new mark (EXPERIENCE.md, "Offline").

**Registration failure** (mock 2026-11-27). [ASSUMPTION] When a self-registered assistant could not be registered, the guide shows one setup row in the Failed state: the Failed mark, a title saying what could not be done, a detail giving the reason in plain words and what still works, and "Try again" as the row's single action, a 32px outline button in the action position. Under the list, in the position "Check again" uses, the other path ("Set up local AI with Ollama instead", sample) is an underlined text link in `{colors.nav-fg}` with a 24px hit height, not a button. The footer button is labelled "Continue without AI" (sample) and is an outline button. No manual steps are shown and the row is not tinted red.

The assistant registration result is two rows in this same list: a "connected" row and a "skills added" row, each with a Done mark when it worked. The "skills added" row states the result in its title and names what was added in its detail. The link that opens the skill sits under that detail, in the action position, as an underlined text link in `{colors.nav-fg}` at `row-detail` size with a small "open" icon before the words and a 24px hit height; it is a link, not a button, because it opens something to read. [ASSUMPTION for the link styling] If adding the skills failed, the same row takes the Failed mark and the action position holds the "Try again" outline button.

### status-mark

A round mark that shows a state. It has six states with fixed names: Done, In progress, Waiting, Needs attention, Failed and Not available. The name is text, always present: visible beside the mark, or visually hidden where the shape and the surrounding text are enough for sighted users (the case on a `setup-row`, see there). The drawn mark is decorative. It is used in four places: the status slot of a `choice-row`, the start of a `setup-row`, an `assistant-picker` entry and a `summary-tile`. It has two forms: a circle (26px on setup rows, where it can hold the step number; 20px elsewhere, icon only) and a pill chip (minimum height 24px) that holds an icon and words.

| State           | Shape                                                             | Colour                                                      |
| --------------- | ----------------------------------------------------------------- | ----------------------------------------------------------- |
| Done            | Check icon in a filled circle                                     | `success-fg` on `success-bg`                                |
| In progress     | Filled circle: step number on a setup row, turning ring elsewhere | `content-bg` on `nav-fg`                                    |
| Waiting         | Step number in an outlined circle                                 | `nav-fg-muted`; 1.5px `pill-border` outline (decorative)    |
| Needs attention | Warning triangle, in a circle or a chip                           | `offline-fg` on `offline-bg`                                |
| Failed          | Cross icon in an outlined circle, or a chip with a cross          | `failed-fg`; the chip has a 1px `failed-fg` border, no fill |
| Not available   | Slash-circle icon, in a circle or a chip                          | `nav-fg-muted` on `status-track`                            |

- Every state differs from the others by shape or icon, so it reads without colour. Chips always contain an icon and words.
- The words beside a mark can say more than the state name: a count ("512 contacts added"), or a label owned by EXPERIENCE.md such as "Connected", "Supported", "Ready", "Not verified", "Manual setup", "Not connected yet", "Needs your approval" or "Not set up". Each such label is drawn with the mark of the state it belongs to. [ASSUMPTION] "Done", "Connected", "Supported" and "Ready" use Done; "Not verified", "Manual setup", "Not connected yet" and "Needs your approval" use Needs attention (the last three added 2026-12-05; the mark of the last two is decided); "Not set up" uses Not available. Not-supported assistants are no longer listed (decision 2026-12-05), so "Not supported" is not drawn. EXPERIENCE.md's assistant picker and step 3 tables use the same words (checked against mock 2026-11-27).
- The In progress ring turns while the work runs. With reduced motion it does not turn; the mark and the words stay.
- The Failed chip has no tinted background: its text, icon and border are `failed-fg` on the surface it sits on (5.09 light; 6.34 on `card` and 7.01 on `content-bg` in dark).
- Two fills are too faint to see as shapes and are not relied on: the Done circle's `success-bg` and the Needs attention chip's `offline-bg` against the pane. The check, the triangle and the words carry the state.
- The key-screen mocks draw all six states. The turning In progress ring is not drawn in any mock. [ASSUMPTION]

### summary-tile

One line of the "Setup complete" screen per thing imported or set up: a 36px icon tile, a title stating the result, a muted detail line, and a 20px `status-mark` with words. The mark and its word sit at the right end of the title line; the detail line and the button, when there is one, follow under the title (mock 2026-11-27). [ASSUMPTION] Tiles stack with 12px gaps in a single column and are drawn without a border, a card background or a shadow. Set-up tiles report only; a tile for something that is not finished carries at most one 32px outline button under the detail; what it opens is in the table (decision 2026-11-27). No tile is styled as an error.

| Tile state                                                              | Mark            | Words beside the mark | Button                                                             |
| ----------------------------------------------------------------------- | --------------- | --------------------- | ------------------------------------------------------------------ |
| Contacts added                                                          | Done            | "Done"                | None                                                               |
| Local AI ready                                                          | Done            | "Ready"               | None                                                               |
| Assistant connected                                                     | Done            | "Connected"           | None                                                               |
| Not set up (no contacts yet, assistant not set up, local AI not set up) | Not available   | "Not set up"          | Assistant and local AI tiles: opens the guide. Contacts tile: none |
| Started, not finished                                                   | In progress     | "In progress"         | Opens the guide                                                    |
| Connected, skills not added                                             | Needs attention | "Needs attention"     | Opens the guide                                                    |
| Assistant set up by hand, not connected yet                             | Needs attention | "Not connected yet"   | None; a line points to Settings                                    |
| Assistant set up by hand, connected, not approved                       | Needs attention | "Needs your approval" | "Approve": opens the `confirm-dialog`                              |
| Not available on this system                                            | Not available   | "Not available"       | None; reason in the detail line                                    |

The words "Done", "Ready" and "Not set up" are the ones the mock draws (mock 2026-11-27); the other six rows were not drawn. [ASSUMPTION for every word, and for the mark and the button of the last five rows; the words, mark and button of the two rows for an assistant set up by hand are decided 2026-12-05 (EXPERIENCE.md); EXPERIENCE.md, "Step 3 summary", has the same words per tile]

**Button labels.** Two buttons on one screen never share a label. The mock draws "Set it up now" on both the assistant tile and the local AI tile of the all-skipped summary; that is a defect, fixed here: the assistant tile's button reads "Connect an assistant" and the local AI tile's button reads "Set up local AI" (sample strings; proposed keys in EXPERIENCE.md). Each label names the guide it opens, so it also makes sense when read out of context.

Two buttons follow the tiles: primary "Open the graph" and outline "Open contacts". The buttons on tiles are outline buttons, so the screen still has one primary button.

### import-dialog

The file import flow in a large shadcn Dialog over the onboarding step; the step and graph stay visible, dimmed, behind the standard overlay. Width `min(880px, 100vw - 48px)` and height up to 80% of the window height, never more than `100vh - 48px`, with the body scrolling inside. [ASSUMPTION for 880px and 80%] At the top of the dialog, before the file is chosen, the per-source export steps are shown as a compact set of labelled sections in `row-detail` type. Background `{colors.card}`, radius `{rounded.lg}`.

### upgrade-dialog

One shadcn Dialog on first launch after upgrade. Width `min(520px, 100vw - 48px)`. [ASSUMPTION for 520px] A title, then a short list of what changed for this user, one `summary-tile`-style line per item (icon tile, title, detail), then links to the two setups as text links with a 24px hit height, and one primary button to dismiss. There is no "remind me later" button (decision 2026-12-05). It is not a banner and not a full onboarding screen. Changes that removed something use neutral styling, not the failed colour. [ASSUMPTION]

### empty-choices

The compact form of the first-step choices, shown on the empty contacts list and the empty graph: the same rows as `choice-row`, with the same four slots and states, a 36px icon tile, no shadow, and a maximum width of `{spacing.pane-width}`, centred in the content area. [ASSUMPTION]

The empty Suggestions screen is the third empty screen but is not an `empty-choices` instance, because it offers no choices: it is a muted icon, a `row-title` line and a `row-detail` explanation, centred.

### assistant-picker

The list the user picks an assistant from, in the pane's content column. Each entry reuses the `choice-row` slots and states, in compact form: no icon tile and no row shadow, 12px gaps, minimum primary control height 56px (mock 2026-11-27). [ASSUMPTION for the compact form and its sizes]

- **Primary control:** the assistant's name in `row-title`, a "what it needs" line in `row-detail`, muted, and a right chevron when the entry can be picked. The "Other assistant" detail is one line; its examples move to `copyable-setup` (decision 2026-12-05). A "Manual setup" entry's detail also says it is set up by copying the setup in. The ChatGPT desktop app's line says the Free plan works on macOS (AD-30, verified 2026-12-07); on Windows it states no plan requirement until the Q3 checklist runs there.
- **Status slot:** a `status-mark` with words: "Supported", "Not verified", "Manual setup" or "Connected".
- **Action slot:** at most one action, as on any choice row.
- **Note slot:** the "not tested" line and nothing else, for an assistant that has not been tested whatever label its entry shows, drawn only on the entry that has focus or was picked (decisions 2026-12-05 and 2026-12-07).

Entries:

- **Supported** and **Not verified** entries can be picked (decision 2026-11-27). A "Not verified" entry says in its note slot that it has not been tested.
- **Not-supported assistants** have no entry (decision 2026-12-05). Under the last entry, one line of plain text in the note-slot style (`row-detail`, `{colors.nav-fg-muted}`) reads "ChatGPT on the web and on mobile can't connect to PersonalFLOW." (sample, mock 2026-12-06). It has no mark, no icon and no chevron. If PRD Q3 fails, its variant also names the ChatGPT desktop app, in the same style (decision 2026-12-05). [ASSUMPTION for the style]
- **Manual setup** entry: a named assistant known not to support self-registration (decision 2026-12-05). A name, its "what it needs" line and a chevron, with the Needs attention mark and the words "Manual setup", the same mark as "Not verified". It opens the copyable setup. "Manual setup" wins over "Not verified" when both apply (decision 2026-12-05). [ASSUMPTION for the mark]
- **Already connected** entry: the Done mark with the word "Connected". What picking it does is in EXPERIENCE.md.
- **Other assistant** is the last entry: a name, a one-line detail and a chevron, with the status "Not verified" (the Needs attention mark) and the same "not tested" line in its note slot as any other "Not verified" entry (mock 2026-11-27; EXPERIENCE.md says the same) [ASSUMPTION]. It opens the copyable setup (decision 2026-11-27).

**Height.** The picker screen is the one exception to the pane's height rule (decision 2026-12-05): the footer is pinned to the bottom of the pane, with its divider, and the list scrolls above it; a focused entry is scrolled into view above the footer. The unfixed screen overflowed a 716px window by 101px (mock 2026-12-06, Playwright, system fonts). The fix also keeps the lede to one line, the "Other assistant" detail to one line and the "not tested" note to one entry at most.

### confirm-dialog

The one dialog for connecting a named assistant (connect mode) and for every approval: "Approve" on step 2 or step 3, and Enable in Settings (approval mode) (decisions 2026-11-27 and 2026-12-05). It is the app's AlertDialog, built with the same primitives as `RevokeHostDialog` in `AgentHostMatrix.parts.tsx`, width `min(480px, 100vw - 48px)`. [ASSUMPTION for 480px] Background `{colors.card}`, radius `{rounded.lg}`. Top to bottom:

- a title;
- the description: one container (`AlertDialogDescription` with `asChild`) that holds a lede paragraph in `step-lede` size and `{colors.nav-fg}` and then the list below, shown in full: never truncated and never hidden, and the dialog body scrolls when it is long;
- the list, one line per item with a 16px icon in `{colors.nav-fg}` and text in `row-detail` size, `{colors.nav-fg}`. Connect mode: what the assistant can read and its default rights, what PersonalFLOW will change, that the skills are added, and, when the global agent-access switch is off, that confirming turns it on. Approval mode: what the assistant can read and its default rights, and the global-switch item when it applies; no configuration item and no skills item. A notice that applies to the chosen assistant (another application gains the same access; in connect mode, it has not been tested) is an item in the same list with the warning triangle in `{colors.offline-fg}`; [ASSUMPTION for the notice styling]
- two buttons at the bottom right: an outline cancel button, then the primary button, labelled "Connect" (sample) in connect mode and "Approve" in approval mode. It is the only primary button in the dialog. The dialog opens with the focus ring on cancel.

The content of the description and the list is in EXPERIENCE.md.

### copyable-setup

The view the copyable setup opens in the pane's content column, in place of the picker (decision 2026-12-05). It reuses today's snippet panel of the AI Agent Access settings, `CopyableSnippet` in `MCPSettingsSection.parts.tsx`, unchanged: per snippet, a muted title, a ghost "Copy" button with a copy icon that turns to a check and "Copied" for two seconds, a muted hint, and the snippet in a monospaced block on the app's muted background that scrolls sideways when long. No token is added. Around it, top to bottom:

- the title block, as on any guide screen;
- for the ChatGPT desktop app, the Codex sentence as one notice item in the `confirm-dialog` notice style (warning triangle in `{colors.offline-fg}`, text in `row-detail`, `{colors.nav-fg}`);
- for an assistant that has not been tested (a "Not verified" entry, or a "Manual setup" entry over an untested assistant), the "not tested" line as one notice item in the same style (decision 2026-12-07);
- the per-assistant steps, a numbered list in `row-detail`, `{colors.nav-fg}`;
- the configuration snippet and the Skill Pack install command, each a `CopyableSnippet`;
- the link that opens the skills, a standalone text link with a 24px hit height, as on the skills `setup-row`;
- the status line: a 20px `status-mark` with words, as in a `choice-row` status slot. The Needs attention mark with "Not connected yet"; later "Needs your approval" with the 32px outline "Approve" beside it.

The footer follows the pane's height rule.

### contact-form

The create-a-contact form that replaces the choice rows on step 1 (decision 2026-11-27). It uses the app's standard form controls in the 392px content column, one field per line, under the same title block.

- **Back control.** "Back to choices", a ghost button with a left chevron at the top of the form. The footer has no Back on step 1, with or without the form.
- **Labels.** Every field has a visible label above it, in `row-detail` size at 500 weight, `{colors.nav-fg}`. A placeholder never stands in for a label.
- **Required fields** are marked with the word "required" beside the label, not by an asterisk or a colour alone.
- **Field border.** 1px `{colors.nav-fg-muted}` (5.48 light, 7.23 dark). This is a change from the app's standard field border (`--border`, 1.33:1): on this pane the border is the only thing that shows where to type, so it has to reach 3:1. [ASSUMPTION]
- **Field error.** The field's border becomes 2px `{colors.failed-fg}` and one line of error text appears under the field: a 16px alert icon, then the message in `row-detail` size, `{colors.failed-fg}` (5.09 light, 7.01 dark). The icon and the text carry the error; the border colour is extra.
- **Save failure.** A message of the same form (icon and text) sits above the action buttons; the typed values stay.
- **Actions.** Before saving: one primary button that saves. After saving: an "Add another" outline button and "Back to choices". Continue with the count stays in the pane footer only, as the screen's one primary button; the form never repeats it (decision 2026-12-07).

## Do's and Don'ts

- Do keep one title, one decision and at most one orange button per screen, and give every choice on a step the same visual weight.
- Do keep a privacy statement in view on every step, in body colour: in the footer on steps 1 and 3, on the assistant row on step 2. Don't add a footer privacy line to step 2 or to a guide.
- Don't give two buttons on one screen the same label.
- Do make Continue the primary button on a guide once its path has a result; before that it is an outline button.
- Don't write a privacy line that stops being true once an assistant is connected.
- Do pair every status colour with an icon or number and with words; on a setup row the words may be visually hidden, except for Needs attention.
- Do keep the action of a choice row ("Try again", "Open System Settings") outside its primary button, and keep it to one per row.
- Do show a choice that exists but cannot be used as an unavailable row with its reason; don't hide it, and don't mark it by dimming alone.
- Do let the whole pane scroll when its content does not fit; the footer then follows the content. The assistant picker is the one exception: its footer is pinned and the list scrolls.
- Do keep every dialog inside the viewport: `min(value, 100vw - 48px)`.
- Don't introduce a new colour, gradient or type family for these screens (the brand mark's gradient is the shell's, inherited), and don't use orange for text, status or decoration beyond the uses listed under Colors.
- Don't place muted text on the hero gradient; text there is `nav-fg`.
- Don't treat the graph as the only carrier of information: counts and status always appear as text. Don't treat that text as a reason to accept low-contrast marks either; the graph is real content.
- Do draw the navy ring around the "You" node and the helper node in light; without it the orange fill and the `card` fill are under 3:1. Don't darken the orange instead, and don't draw any edge in orange.
- Don't draw edges wider than 1px or at a lower opacity than 55% in light and 40% in dark.
- Don't rely on colour to tell contacts from organisations; size and the organisation label do that.
- Don't loop or repeat the graph fill, don't animate it at all under reduced motion, and don't add a transition to step changes.
- Don't rely on the row border to mark a choice row or on the outline of the Waiting circle: both are decorative and under 3:1 by design. Form field borders are not decorative and use `nav-fg-muted`.

## Open visual items

These need a decision or a check before the look is final. The numbered items set no values.

Decided 2026-11-27: graph mark contrast. The product owner approved the graph colours after seeing them rendered. Light: contact node `#3980BC`, organisation node `#328978`, edges and placeholders `#092C4C` at 55%, graph text `#092C4C`; the "You" node keeps brand orange with a navy label and gains a 2px navy ring; the helper node keeps its `card` fill and orange stroke and gains a navy ring outside the stroke. Dark: node fills and orange unchanged, no ring, edges and placeholders `#E4E9EE` at 40%, graph text `#E4E9EE`. Edges are 1px in both themes and the helper's edge is drawn like the others. Two exceptions are accepted: in light, the orange fill of the "You" node (1.61 / 2.16) and the `card` fill of the helper node (1.34 / 1.00) are under 3:1 and rely on the ring. The values are in the tokens above; the ratios are in the table under Colors.

1. **Ring in dark.** The navy ring is drawn in light only, because orange passes on the dark gradient. Open: whether a ring is also drawn in dark so that both themes look the same, and in which colour, since navy would not show on the dark gradient.
2. **Density and labels with about 500 contacts and at 1024px.** Edges are now 1px at 55% (light) or 40% (dark), and crossings add up. Neither the edge density nor the label rule under `graph-pane` (an assumption) has been tried with real data in a 544px pane. Open: whether about 500 contacts stay readable, how many organisation labels survive, whether nodes need a minimum size, and whether the existing graph component's own label behaviour replaces this rule. Evidence from the key-screen mocks (mock 2026-11-27, sample data: 512 contacts, 38 organisations, a pane about 620px wide), recorded as the mock's values and not as rules [ASSUMPTION]: contact nodes have a 3px radius and organisation nodes a 5.5px radius at this density (a factor of 1.83, inside the "at least 1.5 times" rule, which stays); six organisation labels are kept; and the "You" node is linked to every organisation and to every contact with no organisation, which at 38 organisations draws a starburst of edges around it.
3. **"You" node on the real graph.** The helper node is decided (2026-11-27). The mock also draws a "You" node, which is not a contact or an organisation. Whether it is drawn on the real graph follows the matching open question in EXPERIENCE.md (Open Question 6); its colour and ring are decided (above). What the key-screen mocks show (mock 2026-11-27): "You" joined by an edge to every organisation and to every unaffiliated contact, and the helper pill joined to "You". At 38 organisations this is the starburst noted in item 2, and it is the main evidence for the question. Not decided here.
4. **Dark contact node value.** This file gives `graph-node-dark` as `#6BA3D6` and attributes it to the app's `--chart-3`. On `origin/dev` the dark `--chart-3` is `#60A5FA`. Both pass on the dark gradient; which one the pane uses is still open; the approved value is the one in this file.
5. **Screens that have not been drawn.** The key-screen mocks (2026-11-27, and the step 2 mock re-rendered 2026-12-06) now cover the "Manual setup" entry, the picker with its pinned footer, the copyable setup, "Not connected yet" and "Needs your approval" on step 2, the approval dialog, step 2, the unavailable row, the assistant picker, the confirmation, the result rows, the registration failure, the local AI guide and both summaries. Spine-only by the product owner's choice of 2026-11-27: step 1 with the real graph, the import dialog, the upgrade dialog, the empty screens (`empty-choices`) and the contact form. Also not drawn: a choice row in progress, done and failed; step 1's Continue button; the real graph at 544px; the layout at 200% zoom; the `ollama_outdated`, below-memory-floor and offline states.
6. **Other palettes.** Only the default light and dark palette has been checked, including the graph values approved on 2026-11-27.
7. **Length of the assistant picker.** Closed 2026-12-05: the list overflowed a 716px window by 101px (mock 2026-12-06). The footer is pinned and the list scrolls, with a one-line lede and detail and one "not tested" note at most (`assistant-picker`, Height).
