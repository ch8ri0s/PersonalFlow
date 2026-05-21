---
name: facts-first-html-renderer
description: >
  This skill should be used when a markdown report produced by any of the
  Facts-First skills (contract-check audit, PR DoD checklist, drift
  detection, squad digest) needs to be rendered as a Softcom-branded,
  human-scannable HTML view. Trigger phrases include "render as HTML",
  "make a scannable view", "Softcom-branded HTML report", "render
  contract-check as HTML", "PR dashboard HTML", "drift report HTML",
  "give me the wall view", "show this to the squad". Produces a single
  self-contained HTML file conforming to Softcom CI/CD v1 (off-white
  background, Softcom Red accent or per-Tribe accent, small-caps titles,
  inline CSS, no external dependencies). The HTML is always the
  *generated companion* of a canonical markdown source — never a
  replacement.
metadata:
  version: '0.2.0'
  author: 'Softcom Technologies'
---

# Facts-First — HTML Renderer

This skill renders Facts-First markdown reports as Softcom-branded HTML views.

## Why this skill exists

Markdown is the canonical, machine-consumable, git-diffable source of truth for the Facts-First charter — fed to BMAD, spec-kit, superpowers, and to the next slice's `contract-check` pass. HTML is the _generated view_ optimized for human scanning: color-coded badges, collapsible sections, summary panel at top, sortable tables. As the volume of reports grows, the human becomes the bottleneck — HTML solves that without sacrificing the canonical MD.

## Hard rules

1. **HTML is generated, never authored.** The MD source remains canonical. The HTML is a re-runnable view. If someone edits the HTML directly, they have created drift — fix the MD and re-render.
2. **Single self-contained file.** Inline CSS. Inline SVG logo. No external scripts, no CDN, no remote webfonts. The file must open offline from a cantonal client workstation, an energy ops console, or a mobility partner laptop.
3. **Conforms to Softcom CI/CD v1.** Palette, typography, layout, and Tribe accents as defined in `references/design-tokens.md`. Generous whitespace. One red accent per page, max.
4. **Accessibility AA.** The output respects WCAG AA — sufficient contrast, semantic HTML, focusable controls. (The plugin enforces accessibility as a no-go category; the renderer must not violate it.)
5. **MD source linked at the top.** Every rendered HTML report carries a visible link to its canonical MD source plus the renderer version and a generation timestamp.

## What this skill can render

The skill ships with three patterns covering the most common Facts-First outputs. Additional patterns can be added without changing the base template.

| Report type                 | Pattern file                           | Triggered by                                                                                          |
| --------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Contract-check audit report | `references/contract-check-pattern.md` | After running the `contract-check` skill                                                              |
| PR DoD checklist (rendered) | `references/pr-dod-pattern.md`         | When a squad wants to share a PR's facts dashboard outside review tools                               |
| Drift detection report      | `references/contract-check-pattern.md` | After running `contract-check` in drift-detection mode (reuses the same pattern with a "drift" badge) |
| Generic (any MD)            | `references/base-template.html`        | When no specific pattern fits — the base shell only                                                   |

## When triggered, do this — in order

1. **Identify the input.** Ask which MD file or pasted content should be rendered. If a Facts-First skill has just produced an output, use that directly.
2. **Identify the report type.** Pick the matching pattern from the table above. If nothing fits, use the base template only.
3. **Identify the Tribe.** Defaults to corporate (Softcom Red `#e83834`). Override per Tribe — eGov `#746d69`, Energy `#476146`, Mobility/Transport `#142850`, Personal CRM / Local-first Desktop `#3b5bdb` (calm indigo). The accent swap is a single CSS variable change (set the `data-tribe` attribute on `<html>`).
4. **Render the HTML.** Load `references/base-template.html` and the relevant pattern file. Substitute the content blocks from the MD into the template structure. Apply the Tribe accent.
5. **Save both files together.** Output path convention:
   - Canonical MD: `docs/slices/<slice>/<report-name>.md`
   - Generated HTML: `docs/slices/<slice>/<report-name>.html`

   The HTML's title header shows: report name · slice · Tribe · generation timestamp · link to the MD.

6. **Offer a Cowork artifact.** When operating inside Cowork, also offer to persist the HTML as a Cowork artifact (via `mcp__cowork__create_artifact`) so the squad can re-open it without regenerating.

## Composition pattern

The base template (`references/base-template.html`) defines:

- The HTML shell (head, font stack, palette CSS variables).
- The header (Softcom mark, report title in small caps, Tribe accent bar, metadata strip).
- An empty `<main>` content well.
- The footer (`softcom.pro`, version, generation timestamp).

Each report-type pattern (`references/<type>-pattern.md`) defines:

- The set of HTML components to fill the `<main>` well.
- The mapping from MD sections to those components.
- Any pattern-specific summary panel.

Reusable components — badges, checklist rows, sortable tables, collapsibles, the red-flag summary card — are defined once in `references/components.md` and used by every pattern.

## Color coding

The contract-check pattern uses three tag badges, each with a defined CSS class:

- `.tag-fact` — `→ fact` — green (`#476146`, the Energy accent doubled as "go") with a check icon.
- `.tag-commentary` — `→ commentary` — neutral grey (`#717276`) with an italic style.
- `.tag-delete` — `→ delete` — Softcom Red `#e83834` with a strike-through styling.

The PR DoD pattern uses:

- `.fact-green` — `[x]` — green check.
- `.fact-red` — `[ ]` — red ring.
- `.fact-na` — `N/A` — grey dash.

Color is never the only carrier of meaning — icons and text labels accompany every badge.

## Output expectations

A single HTML file, typically 30-100 KB depending on report length. Opens in any modern browser. Renders correctly in Chrome, Firefox, Safari, and Edge. Prints reasonably (one A4 / Letter page per section).

The user gets a `computer://` link to the saved file. If running in Cowork, additionally a button to open the persisted artifact.

## What this skill does NOT do

- It does **not** parse MD with an external library — it reads the MD content and constructs the HTML directly using the patterns. (No `marked.js`, no `markdown-it`, no remark.)
- It does **not** generate brand-new content. It only renders content that exists in the canonical MD source. If the MD is empty, the HTML is empty.
- It does **not** edit the canonical MD. If the MD has issues, the user fixes the MD and re-renders.
- It does **not** add interactivity that requires JS frameworks. Light vanilla-JS interactivity (collapsibles, table sort) is allowed and is embedded inline. The HTML must remain readable with JS disabled.

## Versioning

`0.2.0` — adds the Personal CRM / Local-first Desktop accent (`--accent-personalflow`, calm indigo `#3b5bdb`) and the matching `[data-tribe="personalflow"]` rule. Drift-detection now reuses the contract-check pattern with a "drift" mode badge instead of a separate file. Bundled with `softcom-facts-first-squad` v0.5.0.

`0.1.0` — initial release. Bundled with `softcom-facts-first-squad` v0.4.0. Brand assets follow Softcom CI/CD v1.
