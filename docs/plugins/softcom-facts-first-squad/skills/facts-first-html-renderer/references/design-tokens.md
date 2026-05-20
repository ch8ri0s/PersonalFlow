# Design tokens — Softcom CI/CD v1

All renderer output uses these tokens. They are exposed as CSS variables in `base-template.html`. Override the `--accent` variable to switch to a Tribe accent.

## Palette

| Token                   | Hex        | Use                                                       |
| ----------------------- | ---------- | --------------------------------------------------------- |
| `--bg`                  | `#FFFCF5`  | Page background (off-white)                               |
| `--surface`             | `#FFFFFF`  | Cards, panels                                             |
| `--surface-border`      | `#e8e9eb`  | 1 px border on cards                                      |
| `--text`                | `#000000`  | Body text                                                 |
| `--text-secondary`      | `#717276`  | Secondary / meta text                                     |
| `--accent`              | `#e83834`  | **Softcom Red** — default accent, swap per Tribe          |
| `--accent-egov`         | `#746d69`  | eGov Tribe accent                                         |
| `--accent-energy`       | `#476146`  | Energy Tribe accent                                       |
| `--accent-mobility`     | `#142850`  | Mobility / Transport Tribe accent                         |
| `--accent-personalflow` | `#3b5bdb`  | Personal CRM / Local-first Desktop accent (calm indigo)   |
| `--tag-fact-bg`         | `#e7efe7`  | Pale-green tint for `→ fact` badges                       |
| `--tag-fact-fg`         | `#2e4a2e`  | Dark green for `→ fact` text                              |
| `--tag-commentary-bg`   | `#eeeeef`  | Grey tint for `→ commentary` badges                       |
| `--tag-commentary-fg`   | `#3d3d3f`  | Dark grey for `→ commentary` text                         |
| `--tag-delete-bg`       | `#fde9e8`  | Pale-red tint for `→ delete` badges                       |
| `--tag-delete-fg`       | `#8b1c19`  | Dark red for `→ delete` text                              |
| `--ok`                  | `#476146`  | Green for `[x]` / pass states (Energy accent doubled)     |
| `--warn`                | `#9a6b00`  | Amber for warnings                                        |
| `--err`                 | `#e83834`  | Softcom Red — failure / red flag                          |
| `--dim`                 | `#bcbcbf`  | Dimmed borders / dividers                                 |
| `--code-bg`             | `#1a1a1a`  | Dark code background (per CI/CD v1)                       |
| `--code-fg`             | `#FFFCF5`  | Off-white code foreground                                 |

## Typography

| Token              | Value                                                                | Use                            |
| ------------------ | -------------------------------------------------------------------- | ------------------------------ |
| `--font-sans`      | `'Alright Sans', 'Inter', 'Helvetica Neue', Arial, sans-serif`       | Body                           |
| `--font-mono`      | `'JetBrains Mono', 'SF Mono', Menlo, Consolas, monospace`            | Code                           |
| `--fs-title`       | `clamp(28px, 4vw, 44px)`                                             | Page title (small caps)        |
| `--fs-section`     | `clamp(20px, 2.4vw, 26px)`                                           | Section heading (small caps)   |
| `--fs-body`        | `clamp(15px, 1.5vw, 18px)`                                           | Body                           |
| `--fs-meta`        | `13px`                                                               | Meta / footer                  |
| `--ls-smallcaps`   | `0.06em`                                                             | Letter-spacing for small caps  |
| `--lh-body`        | `1.55`                                                               | Line height for body           |
| `--weight-regular` | `400`                                                                | Body weight                    |
| `--weight-medium`  | `500`                                                                | Headings, emphasized data      |
| `--weight-light`   | `300`                                                                | Subtitles (per CI/CD v1)       |

**Small caps** (CI/CD v1 signature): applied via `font-variant: small-caps` + `letter-spacing: var(--ls-smallcaps)`. Always on titles and section headings, never on body.

## Layout

| Token              | Value                  | Use                                       |
| ------------------ | ---------------------- | ----------------------------------------- |
| `--page-max-w`     | `1100px`               | Max content width                         |
| `--page-pad-x`     | `clamp(20px, 5vw, 80px)` | Horizontal padding (matches deck builder)|
| `--page-pad-y`     | `clamp(32px, 6vh, 80px)` | Vertical padding                          |
| `--card-pad`       | `24px`                 | Card internal padding                     |
| `--card-radius`    | `6px`                  | Card border radius                        |
| `--gap-sm`         | `8px`                  | Small gap                                 |
| `--gap-md`         | `16px`                 | Medium gap                                |
| `--gap-lg`         | `32px`                 | Large gap                                 |
| `--gap-xl`         | `64px`                 | Section gap                               |

## Motion

Subtle, never decorative.

- Hover state on interactive elements: `transition: background-color 150ms ease, color 150ms ease, border-color 150ms ease`.
- Collapsible toggle: `transition: max-height 200ms ease, opacity 150ms ease`.
- No parallax, no autoplay, no marquee, no fade-in-on-scroll.

## Print

Reports must print cleanly. The base template includes:

- `@media print` strips background colors except where carrying meaning (badges).
- Tag badges keep their color on print (forced via `print-color-adjust: exact`).
- Page breaks suggested between major sections.
- Footer reduced to one line.

## Accent override

To switch to a Tribe accent:

```css
:root {
  --accent: var(--accent-energy);  /* or --accent-egov, --accent-mobility */
}
```

Or override at the document root via a `data-tribe` attribute:

```css
[data-tribe="energy"]       { --accent: var(--accent-energy); }
[data-tribe="egov"]         { --accent: var(--accent-egov); }
[data-tribe="mobility"]     { --accent: var(--accent-mobility); }
[data-tribe="personalflow"] { --accent: var(--accent-personalflow); }
```

The Softcom Red `--accent-red` token remains reserved for the small logo mark in the header and the "red flag" panel only.
